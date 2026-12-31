import type { InputOf } from "@/contracts/core.ts";
import { ImportState, type rows } from "@/contracts/imports.ts";

/** Which rows the preview shows, `?show=choose` in the address. */
export const SHOWS = ["all", ...ImportState.options] as const;
export type Show = (typeof SHOWS)[number];
export const showIn = (word: unknown): Show => SHOWS.find((show) => show === word) ?? "all";

export type Question = Pick<InputOf<typeof rows>, "draftId" | "show">;
/** Written in the same way by the server and by the browser, which compares the two. */
export const questionOf = ({ draftId, show }: Question, page: number): InputOf<typeof rows> => ({ draftId, show, page });
