import { expect, test } from "vitest";
import { pageAfterLogin } from "@/lib/asked.ts";

test("after the login only a page of this app is opened", () => {
  const origin = "http://server:3000";
  expect(pageAfterLogin("/cards?game=magic&view=list", origin)).toBe(`${origin}/cards?game=magic&view=list`);
  expect(pageAfterLogin(null, origin)).toBe(`${origin}/`);
  // the browser reads all of these as the address of another site, also the ones with a tab or a line break after the slash
  for (const to of ["//else.example/x", "/\\else.example/x", "/\t/else.example/x", "/\n/else.example/x", "https://else.example/x", "http://server:3001/x", "javascript:alert(1)", "http://["])
    expect(pageAfterLogin(to, origin)).toBe(origin);
});
