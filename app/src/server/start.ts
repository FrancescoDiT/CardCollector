// What has to be right before the first request. A mistake here stops the start, so it is seen at once and not by the first person who presses a button.
import "server-only";
import { access, constants } from "node:fs/promises";
import { join } from "node:path";
import { PUBLIC } from "./address.ts";

/** The folders of `DATA_DIR`, and whether the app writes in them. They are the volumes of `app` in compose.yaml. */
const FOLDERS: Readonly<Record<string, "reads" | "writes">> = { images: "writes", photos: "writes", "photos/small": "writes", prices: "reads" };

const missing = ["DATABASE_URL", "DATA_DIR"].filter((name) => !process.env[name]);
if (missing.length > 0) stop(`missing in the environment: ${missing.join(", ")}`);

// `URL.parse` takes a comma or a star as a part of the name. A list with commas would start, and then every change would be refused.
for (const address of PUBLIC) if (URL.parse(address)?.origin !== address || !/^https?:\/\/[\w.:[\]-]+$/.test(address)) stop(`APP_ORIGIN has "${address}", which is not an address like https://cards.example.com`);

// It never makes a folder that is missing: without its volume it would be inside the container, and lost with it at the next update.
for (const [folder, use] of Object.entries(FOLDERS)) {
  const path = join(process.env.DATA_DIR!, folder);
  const rights = constants.R_OK | constants.X_OK | (use === "writes" ? constants.W_OK : 0);
  await access(path, rights).catch(() => stop(`the app ${use} in ${path}, and it cannot`));
}

// Loading every operation finds a contract and a code that disagree about the undo.
await import("./changes/changes.ts").catch(stop);

// The only work that the app does without a request.
const { keepFilling } = await import("./images/fill.ts").catch(stop);
keepFilling();

/** An error alone would not be enough: Next.js writes it in the log and leaves the server running, with a 500 for every request (tried). */
function stop(reason: unknown): never {
  console.error("The app does not start:", reason);
  process.exit(1);
}
