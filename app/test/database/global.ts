// Runs once before the test files of a project, and only when it has some to run.
import type { TestProject } from "vitest/node";
import { prepare, type Prepared } from "./template.ts";
import { tableOf } from "./times.ts";

declare module "vitest" {
  interface ProvidedContext {
    database: Pick<Prepared, "template" | "run">;
  }
}

export default async function setup(project: TestProject) {
  const large = project.name === "large";
  const { template, run, ready, end } = await prepare(large ? "large" : "small");
  // The large one is filled while the other tests run. The first copy of it waits
  if (large) ready.catch((error: unknown) => console.error("The large database of the tests could not be filled.", error));
  else await ready;
  project.provide("database", { template, run });
  return async () => {
    if (large) process.stdout.write(await tableOf(run));
    await end();
  };
}
