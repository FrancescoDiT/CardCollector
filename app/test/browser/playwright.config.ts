// The browser tests: `pnpm test:browser`, or only some, `pnpm test:browser login`. They need the database of `pnpm db:up`.
import { defineConfig } from "@playwright/test";
import { FOUND_HERE } from "./app.ts";
import { RESULTS } from "./setup.ts";

// Playwright empties the folder of the results at the start, so each run has its own: two of them can work at the same time. The workers read this file again, and
// find the name in the environment.
process.env.BROWSER_RESULTS ??= `${RESULTS}/${Date.now()}-${process.pid}`;
/** How many times slower than ours the computer can be, as in test/server/times.ts. */
const slower = Number(process.env.SLOWER || 1);

export default defineConfig({
  testMatch: "*.spec.ts",
  globalSetup: "./setup.ts",
  outputDir: process.env.BROWSER_RESULTS,
  fullyParallel: true,
  workers: 4,
  timeout: 30_000 * slower,
  expect: { timeout: 5_000 * slower },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0, // on a busy server a test can miss a moment. The report calls it flaky, and the run is good
  use: {
    launchOptions: { args: [FOUND_HERE, "--disable-3d-apis"] }, // the background of a page is drawn by the graphics card, and here the processor would do it
    locale: "en-GB",
    timezoneId: "Europe/Rome",
    colorScheme: "light",
    contextOptions: { reducedMotion: "reduce" },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
