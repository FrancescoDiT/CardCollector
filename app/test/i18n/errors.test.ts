import { expect, test } from "vitest";
import type { z } from "zod";
import type { UndoNote } from "@/contracts/changes.ts";
import { domains, operationsIn } from "@/contracts/index.ts";
import { CollectionId } from "@/contracts/values.ts";
import { sentenceOf, sentenceOfNote } from "@/i18n/errors.ts";
import type { Language } from "@/i18n/texts.ts";
import { examples } from "../contracts/examples/index.ts";

const LANGUAGES: Language[] = ["en", "it"];
/** A text with a missing value gives its key, and one that was put together badly has one of these words inside. */
const isSentence = (text: string) => /^[^a-z].*\.$/s.test(text) && !/undefined|\bnull\b|NaN|\[object|[{}]|errors\./.test(text);

const refusals = Object.entries(domains).flatMap(([file, domain]) =>
  operationsIn(domain).flatMap(([key, operation]) =>
    Object.keys(operation.errors).map((code) => ({ of: operation.name, code, details: (examples[file]?.[key] as { refusals?: Record<string, unknown> } | undefined)?.refusals?.[code] ?? {} })),
  ),
);

test.each(LANGUAGES)("every refusal of the contracts has a sentence: %s", (language) => {
  expect(refusals.length).toBeGreaterThan(50);
  const wrong = refusals.map((refusal) => ({ of: refusal.of, code: refusal.code, text: sentenceOf(refusal, language) })).filter(({ text }) => !isSentence(text));
  expect(wrong).toEqual([]);
});

test("a sentence has the details that its code carries", () => {
  const collections = [{ collectionId: CollectionId.parse("1"), name: "Dragons", copies: 1 }, { collectionId: CollectionId.parse("2"), name: "To trade", copies: 2 }];
  const free = (language: Language, copies: number) => sentenceOf({ code: "notEnoughFree", details: { owned: 4, free: copies, collections } }, language);
  expect(free("it", 0)).toContain('"Dragons" e "To trade"');
  expect(free("en", 1)).toContain('"Dragons" and "To trade"');
  expect(sentenceOf({ code: "fileTooLarge", details: { maxBytes: 10_000_000 } }, "it")).toContain("10 MB");
  expect(sentenceOf({ code: "notEnoughOnDay", details: { day: "2026-12-08", available: 2 } }, "it")).toContain("8 dicembre 2026");
});

test("an error of a block has the reference, and a code that nobody knows is unexpected", () => {
  expect(sentenceOf({ code: "unexpected", reference: "9f1c2a" }, "it")).toContain("9f1c2a");
  expect(sentenceOf({ code: "somethingNew" }, "en")).toBe(sentenceOf({ code: "unexpected" }, "en"));
});

test.each(LANGUAGES)("every note of an undo has a sentence: %s", (language) => {
  const takes = [
    null,
    { kind: "game", game: "magic" },
    { kind: "set", set: { setId: "1", game: "magic", code: "ccd", name: { text: "Paper Set", lang: "en" } } },
    { kind: "customSet", customSet: { customSetId: "1", name: "Dragons" } },
  ];
  const notes = [
    ...["used", "takes"].flatMap((because) => takes.map((one) => ({ kind: "copiesLeftOut", copies: 2, because, takes: one }))),
    ...takes.map((one) => ({ kind: "copiesSentBack", copies: 1, takes: one })),
    { kind: "pocketTaken", copies: 1 },
    { kind: "collectionsLeftOut", names: ["Dragons", "To trade"] },
    { kind: "collectionMissing" },
    { kind: "renamed", name: "Dragons (2)" },
  ] as unknown as z.output<typeof UndoNote>[];
  expect(notes.map((note) => sentenceOfNote(note, language)).filter((text) => !isSentence(text))).toEqual([]);
});
