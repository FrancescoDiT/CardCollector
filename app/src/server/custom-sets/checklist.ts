// The cards of a custom set one by one: the page with its buttons, and the missing ones for a text (WU-48, step 2).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/custom-sets.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { cardName, setName } from "../sql/name.ts";
import { amount, priceOf } from "../sql/price.ts";
import { codeFor, printingBrief, rarityTells, sameCards, toGet } from "../sql/printing.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { wishesOf } from "../wishes/add-and-remove.ts";
import { cheapestOf, wholeList } from "./owned.ts";

type Checklist = z.input<typeof contracts.checklist.output>;
type Row = Checklist["items"][number];
type Card = { printingId: string; copies: number; wishIds: string[] };

/** The whole list, with copies and wishes. What is missing and not wished for yet is counted by the button, and added by it. */
export async function cardsOf(q: Reader, owner: Subject, customSetId: string): Promise<Card[]> {
  const list = await wholeList(q, owner, customSetId);
  const wishes = Map.groupBy(await wishesOf(q, owner, sql`SELECT printing_id FROM portfolio.custom_set_card WHERE custom_set_id = ${customSetId}`), ({ printingId }) => printingId);
  return list.map((card) => ({ ...card, wishIds: (wishes.get(card.printingId) ?? []).map(({ wishId }) => wishId) }));
}
export const toWish = (cards: readonly Card[]) => cards.filter(({ copies, wishIds }) => copies === 0 && wishIds.length === 0);

/** Prices and versions take the most time, so only the cards on the page have them. */
export async function checklistOf(
  q: Reader, owner: Subject, viewer: Looks, { customSetId, show, page }: z.output<typeof contracts.checklist.input>,
): Promise<Checklist> {
  const all = await cardsOf(q, owner, customSetId);
  const groups = { all, owned: all.filter(({ copies }) => copies > 0), missing: all.filter(({ copies }) => copies === 0) };
  const shown = groups[show];
  return {
    items: await drawn(q, owner, viewer, shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)),
    page, pages: Math.max(1, Math.ceil(shown.length / PAGE_SIZE)), total: shown.length,
    counts: { all: all.length, owned: groups.owned.length, missing: groups.missing.length, toWish: toWish(all).length },
  };
}

/** The version to open is the most precious one that is owned, or the cheapest to buy. */
async function drawn(q: Reader, owner: Subject, viewer: Looks, cards: readonly Card[]): Promise<Row[]> {
  if (cards.length === 0) return [];
  const { rows } = await sql<Omit<Row, "copies" | "wishIds">>`
    SELECT ${printingBrief(viewer, "p", toGet())} AS printing, ${versionBrief("shown")} AS version, ${rarityTells("p")} AS "rarityTells",
           ${amount(viewer, sql`best.value`)} AS value, ${amount(viewer, sql`best.lowest`)} AS lowest,
           o.copies = 0 AND EXISTS (
             SELECT 1 FROM portfolio.holding h WHERE h.user_id = ${owner.userId} AND h.quantity > 0 AND h.variant_id = ANY (ARRAY(
               SELECT v.variant_id FROM catalog.printing other JOIN catalog.printing_variant v USING (printing_id) WHERE other.card_id IN ${sameCards(sql`p.card_id`)}))) AS "otherVersion"
      FROM unnest(${cards.map(({ printingId }) => printingId)}::bigint[], ${cards.map(({ copies }) => copies)}::int[]) WITH ORDINALITY AS o (printing_id, copies, at)
      JOIN catalog.printing p USING (printing_id)
      CROSS JOIN LATERAL (
        SELECT (array_agg(v.variant_id ORDER BY mine.copies IS NULL, mine.highest DESC NULLS LAST, price.eur NULLS LAST, ${versionOrder("v")}))[1] AS variant_id,
               min(price.eur) AS lowest, sum(mine.value) AS value
          FROM catalog.printing_variant v LEFT JOIN LATERAL ${priceOf(owner, sql`v.variant_id`)} price ON true
          CROSS JOIN LATERAL (
            SELECT sum(h.quantity) AS copies, max(worth.eur) AS highest, sum(h.quantity * worth.eur) AS value
              FROM portfolio.holding h LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} worth ON true
             WHERE h.user_id = ${owner.userId} AND h.quantity > 0 AND h.variant_id = v.variant_id) mine
         WHERE v.printing_id = p.printing_id) best
      JOIN catalog.printing_variant shown ON shown.variant_id = best.variant_id
     ORDER BY o.at`.execute(q);
  return rows.map((row, i) => ({ ...row, copies: cards[i]!.copies, wishIds: cards[i]!.wishIds.slice(0, 999) })); // the most that the contract has
}

/** Without a copy anywhere, in the order of the list, with what the cheapest version costs. */
export async function missingCards(q: Reader, owner: Subject, viewer: Looks, customSetId: string): Promise<z.input<typeof contracts.missing.output>["cards"]> {
  const missing = (await wholeList(q, owner, customSetId)).filter(({ copies }) => copies === 0).map(({ printingId }) => printingId);
  const { rows } = await sql<z.input<typeof contracts.missing.output>["cards"][number]>`
    SELECT ${codeFor("p", "s", "g", [sql`${viewer.language}`])} AS code, ${cardName(viewer, "c")} AS name, ${setName(viewer, "s")} AS "setName", r.name AS rarity,
           ${amount(viewer, sql`cheapest.eur`)} AS lowest
      FROM unnest(${missing}::bigint[]) WITH ORDINALITY AS o (printing_id, at) JOIN catalog.printing p USING (printing_id)
      JOIN catalog.card c ON c.card_id = p.card_id JOIN catalog.card_set s ON s.set_id = p.set_id JOIN catalog.game g ON g.game_id = p.game_id
      LEFT JOIN catalog.rarity r ON r.rarity_id = p.rarity_id AND r.code <> 'unknown' CROSS JOIN LATERAL ${cheapestOf(owner, sql`p.printing_id`)} cheapest
     ORDER BY o.at`.execute(q);
  return rows;
}
