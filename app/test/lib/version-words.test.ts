import { expect, test } from "vitest";
import { detailWords, versionWords } from "@/lib/version-words.ts";

test("a stamp and a pattern in words, in both languages, and never as the source writes them", () => {
  expect(detailWords("", "en")).toEqual([]);
  expect(detailWords("set-logo|cosmos", "en")).toEqual(["Set logo", "Cosmos"]);
  expect(detailWords("set-logo|cosmos", "it")).toEqual(["Logo dell'espansione", "Cosmos"]);
  expect(detailWords("masterball|pokeball", "en")).toEqual(["Master Ball", "Poké Ball"]);
  expect(detailWords("staff+worlds-2007", "it")).toEqual(["Staff", "worlds 2007"]);
  expect(detailWords("winner|constructor", "en")).toEqual(["winner", "constructor"]);
});

test("a version in words, where normal is written only alone", () => {
  const plain = { finish: "normal", edition: "none", detail: "", size: "standard" } as const;
  expect(versionWords(plain, "it")).toBe("Normale");
  expect(versionWords({ ...plain, edition: "first" }, "en")).toBe("1st Edition");
  expect(versionWords({ ...plain, detail: "staff" }, "it")).toBe("Staff");
  expect(versionWords({ ...plain, finish: "reverse", detail: "pokeball", size: "jumbo" }, "en")).toBe("Reverse · Poké Ball · Jumbo");
});
