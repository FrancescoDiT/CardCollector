// The text of a calendar in the format of RFC 5545, which every calendar program reads (WU-49, step 10).
import "server-only";
import type { z } from "zod";
import type { InterfaceLanguage } from "@/contracts/values.ts";
import { textsIn } from "@/i18n/texts.ts";
import type { Release } from "./releases.ts";

/** Commas, semicolons, backslashes and new lines have a meaning in the format (3.3.11). */
const escaped = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** A line has 75 bytes. The rest goes on the next line after a space (3.1). A letter is never cut. */
function folded(line: string): string {
  const parts: string[] = [];
  let part = "";
  let size = 0;
  for (const letter of line) {
    const bytes = Buffer.byteLength(letter);
    if (size + bytes > 75) {
      parts.push(part);
      part = " ";
      size = 1;
    }
    part += letter;
    size += bytes;
  }
  return [...parts, part].join("\r\n");
}

/**
 * One event of a whole day for each release. The identifier of an event never changes and `DTSTAMP` is the last change of the set, so a program that reads the address again moves
 * the day that has moved. `address` is the one with which the calendar was asked: whoever reads it can open the pages there too. Without one the events have no link.
 */
export function calendarText(releases: readonly Release[], language: z.output<typeof InterfaceLanguage>, address: string | null): string {
  const t = textsIn(language, "calendar");
  const games = textsIn(language, "common.game");

  const events = releases.flatMap(({ setId, game, code, name, day, dayAfter, out, cards, changedAt }) => {
    const about = [code ? t("set", { game: games(game), code }) : t("setWithoutCode", { game: games(game) })];
    if (cards > 0) about.push(t(out ? "cards" : "cardsSoFar", { n: cards }));
    return [
      "BEGIN:VEVENT",
      `UID:set-${setId}@cardcollector`,
      `DTSTAMP:${changedAt}`,
      `DTSTART;VALUE=DATE:${day}`,
      `DTEND;VALUE=DATE:${dayAfter}`,
      `SUMMARY:${escaped(`${name} (${games(game)})`)}`,
      `DESCRIPTION:${escaped(about.join(" "))}`,
      ...(address ? [`URL:${address}/sets/${setId}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ];
  });

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CardCollector//Set releases//EN",
    "CALSCALE:GREGORIAN",
    `NAME:${escaped(t("name"))}`,
    `X-WR-CALNAME:${escaped(t("name"))}`,
    "REFRESH-INTERVAL;VALUE=DURATION:P1D",
    "X-PUBLISHED-TTL:P1D",
    ...events,
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${folded(line)}\r\n`).join("");
}
