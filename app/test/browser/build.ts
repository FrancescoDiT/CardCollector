// The production build that the browser tests open. It is made in a copy outside this folder, so nobody who is working here finds another `.next`, and is
// kept until a file of the app changes.
import { exec } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, cp, mkdir, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const MADE_OF = ["next.config.ts", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "public", "src", "tsconfig.json"];
const KEPT = join(tmpdir(), "cardcollector-browser");
const DAY = 86_400_000;
const run = promisify(exec);

async function filesOf(path: string): Promise<string[]> {
  const found = await stat(join(APP, path)).catch(() => null);
  if (!found) return []; // Git does not keep an empty `public`
  if (found.isFile()) return [path];
  const names = await readdir(join(APP, path));
  return (await Promise.all(names.filter((name) => name !== ".DS_Store").sort().map((name) => filesOf(join(path, name))))).flat();
}

/** The folder of the server, whose program is `server.js`. */
export async function build(): Promise<string> {
  const files = (await Promise.all(MADE_OF.map(filesOf))).flat();
  const hash = createHash("sha256");
  for (const file of files) hash.update(`${file}\n`).update(await readFile(join(APP, file)));
  const name = hash.digest("hex").slice(0, 12);
  const server = join(KEPT, name);
  if (await stat(server).catch(() => null)) return server;

  console.log("Building the app for the browser tests. It takes some seconds, and only when the app has changed.");
  const copy = join(KEPT, `${name}-${process.pid}`);
  await mkdir(copy, { recursive: true });
  try {
    for (const file of files) await cp(join(APP, file), join(copy, file));
    // `pnpm typecheck` is another check. Here a file that somebody is still writing would stop every test.
    await appendFile(join(copy, "next.config.ts"), "\nnextConfig.typescript = { ignoreBuildErrors: true };\n");
    const { stdout: store } = await run("pnpm store path", { cwd: APP }); // on another disk pnpm would look for the packages in another place
    for (const command of [`pnpm install --offline --frozen-lockfile --store-dir "${store.trim()}"`, "pnpm exec next build"]) {
      await run(command, { cwd: copy, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, maxBuffer: 1e8 }).catch(({ stdout, stderr }: { stdout: string; stderr: string }) => { throw new Error(`${command}\n${stdout}\n${stderr}`); });
    }
    const made = join(copy, ".next/standalone");
    await mkdir(join(copy, "public"), { recursive: true });
    await cp(join(copy, "public"), join(made, "public"), { recursive: true });
    await cp(join(copy, ".next/static"), join(made, ".next/static"), { recursive: true });
    await rename(made, server).catch(async (error: unknown) => { if (!(await stat(server).catch(() => null))) throw error; }); // another run was faster
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
  for (const old of await readdir(KEPT)) {
    if (old !== name && Date.now() - (await stat(join(KEPT, old))).mtimeMs > DAY) await rm(join(KEPT, old), { recursive: true, force: true });
  }
  return server;
}
