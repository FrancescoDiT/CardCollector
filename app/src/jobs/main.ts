// The programs that run on the server every day, `node jobs.js <command>` in the image of the app.
import { parts } from "./parts.ts";
import { program } from "./program.ts";

process.exit(await program(process.argv.slice(2), parts));
