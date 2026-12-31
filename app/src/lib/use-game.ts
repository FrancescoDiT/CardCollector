"use client";
import { useSearchParams } from "next/navigation";
import { gameIn } from "./game.ts";

/** The game chosen in the shell, in the browser. Import it from game.ts. */
export const useGame = () => gameIn({ game: useSearchParams().getAll("game") });
