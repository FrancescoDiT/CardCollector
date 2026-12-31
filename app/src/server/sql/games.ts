import "server-only";
import type { z } from "zod";
import type { Game } from "@/contracts/values.ts";
import { db } from "../db.ts";

type Games = Readonly<Record<z.output<typeof Game>, number>>;
let known: Games | undefined;

/** The ids of the games. The database gives them, so they are read once by their code. */
export async function gameIds(): Promise<Games> {
  return (known ??= Object.fromEntries((await db.selectFrom("catalog.game").select(["code", "game_id"]).execute()).map(({ code, game_id }) => [code, game_id])) as Games);
}
