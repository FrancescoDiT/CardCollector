import { cleanup } from "./cleanup.ts";
import { magicCatalogue, magicSetNames } from "./catalogue/magic/import.ts";
import { pokemonCatalogue } from "./catalogue/pokemon/import.ts";
import { yugiohCatalogue } from "./catalogue/yugioh/import.ts";
import { importYgojson } from "./catalogue/yugioh/italian/ygojson.ts";
import { readYugipedia } from "./catalogue/yugioh/italian/yugipedia.ts";
import { alerts } from "./alerts/alerts.ts";
import type { Context } from "./context.ts";
import { notices } from "./notices/notices.ts";
import { prices } from "./prices/prices.ts";
import { rates } from "./rates/rates.ts";
import { value } from "./value/value.ts";

/**
 * Does its work and writes its rows with `record`. `words` is what follows the name of the part in the command.
 * The service gives words only to `prices cardmarket`: the files that are due, as "2026-12-24/magic", from the oldest. A file that failed waits its hour, and
 * one that is broken for good is left out. By hand, without words, the part loads every file that has no good row.
 */
export type Part = (context: Context, words: string[]) => Promise<unknown>;

/**
 * By job and source, as in `node jobs.js run sets tcgdex`, or by job alone for what reads no source.
 * The names, their order and when each one is due are in due.ts. A part that is not here yet is never due.
 */
export const parts: Readonly<Record<string, Part>> = {
  "rates ecb": rates,
  "prices cardmarket": prices,
  value,
  alerts,
  notices,
  "sets ygoprodeck": yugiohCatalogue,
  "cards yugipedia": readYugipedia,
  "sets tcgdex": pokemonCatalogue,
  "sets scryfall": magicCatalogue,
  "sets mtgjson": magicSetNames,
  cleanup,
};

/** What only a person starts, once, so it is never due: `node jobs.js import ygojson`. */
export const imports: Readonly<Record<string, Part>> = { ygojson: importYgojson };
