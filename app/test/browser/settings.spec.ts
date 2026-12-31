// Every value of every setting is tried once, some of all the settings at a time, because all the combinations are too many (WU-35, step 5).
import { z } from "zod";
import { SETTINGS } from "../../src/contracts/settings.ts";
import { expect, signedIn, test } from "./app.ts";

/** The values of a setting. A number has its two ends, and the starting value is there too when it is null. */
function valuesOf(schema: z.ZodType): unknown[] {
  if (schema instanceof z.ZodNullable) return [null, ...valuesOf(schema.unwrap() as z.ZodType)];
  if (schema instanceof z.ZodEnum) return schema.options;
  if (schema instanceof z.ZodLiteral) return [...schema.values];
  if (schema instanceof z.ZodBoolean) return [false, true];
  if (schema instanceof z.ZodNumber) return [schema.minValue, schema.maxValue];
  throw new Error("a kind of setting that this test does not know");
}
const VALUES = Object.entries(SETTINGS).map(([name, { schema, rest }]) => ({ name, column: "column" in rest ? rest.column : undefined, values: valuesOf(schema) }));
const TIMES = Math.max(...VALUES.map(({ values }) => values.length));

test("every value of every setting opens the pages without a mistake", async ({ page, app }) => {
  test.slow();
  const mistakes: string[] = [];
  let tried = "";
  page.on("pageerror", (error) => mistakes.push(`${tried}\n${error}`));
  page.on("console", (message) => { if (message.type() === "error" && !/\/api\/images\/|\/photos\//.test(message.location().url)) mistakes.push(`${tried}\n${message.text()}`); });
  await signedIn(page.context(), app, "mario");
  for (let n = 0; n < TIMES; n++) {
    // Each round has the next value of all the settings together.
    const round = VALUES.map(({ name, column, values }) => ({ name, column, value: values[n % values.length] }));
    const settings = Object.fromEntries(round.filter(({ column }) => !column).map(({ name, value }) => [name, value]));
    const columns = round.filter(({ column }) => column);
    await app.sql(`UPDATE portfolio.app_user SET ui_settings = $1, ${columns.map(({ column }, i) => `${column} = $${i + 2}`).join(", ")} WHERE username = 'mario'`, [settings, ...columns.map(({ value }) => value)]);
    for (const address of ["/", "/cards", "/collections/60002"]) {
      tried = `${address} with ${JSON.stringify(Object.fromEntries(round.map(({ name, value }) => [name, value])))}`;
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    }
  }
  expect(mistakes).toEqual([]);
});
