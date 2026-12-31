// What TCGdex answers, and how it is asked. Finishes, rarities and products come from the English answers, because the Italian ones translate them too.
import { z } from "zod";
import { sql } from "@/server/db.ts";
import type { Context } from "../../context.ts";
import { source, SourceError } from "../../http.ts";
import type { ListedSet } from "./due.ts";

/**
 * Requests in a second. TCGdex asks for moderation and publishes no limit. The first import makes about 36,500 of them: when this number changes, write the new
 * time in the README of the app. Over 8 it would not go faster, because only the two languages of a card are asked at the same moment.
 */
const PER_SECOND = 2;

const Name = z.string().trim(); // "Dominio Delta " arrives with a space at the end
const Text = z.string().nullish();
/** Only saved, as it arrives. */
const Unread = z.unknown().optional();
const Products = z.object({ cardmarket: z.int().nullish(), tcgplayer: z.int().nullish() }).nullish();

const SetShape = z.object({
  id: z.string(),
  name: Name,
  serie: z.object({ id: z.string(), name: Name }).nullish(),
  abbreviation: z.object({ official: Text }).nullish(),
  releaseDate: Text,
  cardCount: z.object({ total: z.int(), official: z.int().nullish() }),
  symbol: Text,
  logo: Text,
  cards: z.array(z.object({ id: z.string() })),
});

const ListShape = z.array(SetShape.pick({ id: true, cardCount: true }));

const CardShape = z.object({
  id: z.string(),
  localId: z.string(),
  name: Name,
  category: Text,
  rarity: Text,
  illustrator: Text,
  image: Text,
  effect: Text,
  description: Unread,
  attacks: Unread,
  abilities: Unread,
  hp: Unread,
  types: Unread,
  stage: Unread,
  dexId: Unread,
  weaknesses: Unread,
  resistances: Unread,
  retreat: Unread,
  regulationMark: Unread,
  trainerType: Unread,
  energyType: Unread,
  suffix: Unread,
  evolveFrom: Unread,
  thirdParty: Products,
  variants_detailed: z
    .array(z.object({ type: z.string(), subtype: Text, stamp: z.array(z.string()).nullish(), foil: Text, size: Text, variantId: Text, thirdParty: Products }))
    .nullish(),
  pricing: z.object({ tcgplayer: z.record(z.string(), z.unknown()).nullish() }).nullish(),
});

export type SourceSet = z.output<typeof SetShape>;
export type SourceCard = z.output<typeof CardShape>;
/** The Italian answer is null when there is none. */
export type SetAnswer = { en: SourceSet; it: SourceSet | null; isDigital: boolean };
export type CardAnswer = { en: SourceCard; it: SourceCard | null };

export type Tcgdex = Awaited<ReturnType<typeof tcgdex>>;

/** Make one for each run. The address is the one of `ingest.source`. */
export async function tcgdex({ db, signal }: Context, perSecond = PER_SECOND) {
  const { rows: [row] } = await sql<{ address: string }>`SELECT base_url AS address FROM ingest.source WHERE code = 'tcgdex'`.execute(db);
  const from = source({ perSecond, signal });

  /** Null when it is not there. An id can have a `%` of its own: `exu-%3F` is asked as `exu-%253F`. */
  async function read<Shape extends z.ZodType>(shape: Shape, language: "en" | "it", what: "sets" | "cards", id?: string): Promise<z.output<Shape> | null> {
    const address = `${row!.address}/${language}/${what}${id === undefined ? "" : `/${encodeURIComponent(id)}`}`;
    const answer = await from.jsonIfThere(address);
    if (answer === null) return null;
    const { data, error } = shape.safeParse(answer);
    if (error) throw new SourceError(address, z.prettifyError(error).replaceAll("\n", " "));
    return data!;
  }

  const sets = new Map<string, SetAnswer>();
  return {
    /** All of them, the digital ones too: only the whole set says its series. */
    async sets(): Promise<ListedSet[]> {
      const [english, italian] = [await read(ListShape, "en", "sets"), await read(ListShape, "it", "sets")];
      if (!english?.length || !italian?.length) throw new Error("TCGdex has no list of the sets");
      const names = new Set(italian.map(({ id }) => id));
      return english.map(({ id, cardCount }) => ({ id, cards: cardCount.total, isItalian: names.has(id) }));
    },

    /** The answer is kept, because the cards need it again. */
    async set(id: string): Promise<SetAnswer> {
      const known = sets.get(id);
      if (known) return known;
      const en = await read(SetShape, "en", "sets", id);
      if (!en) throw new Error("TCGdex does not have it");
      const isDigital = en.serie?.id === "tcgp"; // Pokémon TCG Pocket
      const answer = { en, isDigital, it: isDigital ? null : await read(SetShape, "it", "sets", id) };
      sets.set(id, answer);
      return answer;
    },

    /** The cards of a set, and the ids that are in its list but have no answer. The Italian set lists only the cards that exist in Italian: the others are not asked. */
    async cards({ en, it }: SetAnswer): Promise<{ cards: CardAnswer[]; without: string[] }> {
      const italian = new Set(it?.cards.map(({ id }) => id));
      const cards: CardAnswer[] = [];
      const without: string[] = [];
      for (const { id } of en.cards) {
        const [english, translated] = await Promise.all([read(CardShape, "en", "cards", id), italian.has(id) ? read(CardShape, "it", "cards", id) : null]);
        if (english) cards.push({ en: english, it: translated });
        else without.push(id);
      }
      return { cards, without };
    },
  };
}
