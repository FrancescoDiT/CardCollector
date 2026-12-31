import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";
import { fileURLToPath } from "node:url";
/** How many times slower than ours the computer can be, as in test/server/times.ts. */
const slower = Number(process.env.SLOWER || 1);
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Every file of these folders works on its own copy of a database (test/database/template.ts).
const WITH_DATABASE = ["test/server/**/*.test.ts", "test/jobs/**/*.test.ts"];
const LARGE = "test/**/*.large.test.ts";
const database = { globalSetup: "test/database/global.ts", setupFiles: "test/database/setup.ts" };

/** Without the results of an earlier run Vitest starts from the largest files. The one that takes the longest is small, and as the last one it would work alone. */
class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const isLongest = ({ moduleId }: TestSpecification) => moduleId.endsWith("/every-operation.test.ts");
    return (await super.sort(files)).sort((a, b) => Number(isLongest(b)) - Number(isLongest(a)));
  }
}

export default defineConfig({
  resolve: { preserveSymlinks: true, alias: { "@": at("./src"), "server-only": at("./test/empty.ts") } },
  test: {
    maxWorkers: 4, // more people can run the tests at the same moment, on the same database server
    testTimeout: 60_000 * slower, // the random sequences take some seconds
    hookTimeout: 60_000 * slower,
    sequence: { sequencer: LongestFirst },
    projects: [
      { extends: true, test: { name: "plain", include: ["test/**/*.test.ts"], exclude: ["test/contracts/**", ...WITH_DATABASE] } }, // the contracts are of Node.js
      { extends: true, test: { name: "small", include: WITH_DATABASE, exclude: [LARGE], ...database } },
      // After all the others and one file at a time, because they measure how long things take
      { extends: true, test: { name: "large", include: [LARGE], maxWorkers: 1, sequence: { groupOrder: 1 }, testTimeout: 300_000 * slower, hookTimeout: 300_000 * slower, ...database } },
    ],
  },
});
