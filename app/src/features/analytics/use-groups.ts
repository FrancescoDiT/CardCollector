import type { OutputOf } from "@/contracts/core.ts";
import type { mix } from "@/contracts/analytics.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";

export type Mix = OutputOf<typeof mix>;
export type Way = "game" | "set" | "rarity" | "lang" | "condition";
export type Measure = "copies" | "value";
/** What a row is. `lang` is there for a name that is in another language than the page. */
type Named = { key: string; name: string; lang?: string; game?: NonNullable<Scope> };
/** `amount` is a count of copies, or an amount of money. */
export type Group = Named & { amount: number | string; share: number };
type Rest = { groups: number; amount: number | string; share: number };

type Row<What> = { what: What; share: number };
type Ranking<What> = {
  byCopies: { groups: (Row<What> & { copies: number })[]; rest: { groups: number; copies: number; share: number } | null };
  byValue: { groups: (Row<What> & { value: string })[]; rest: { groups: number; value: string; share: number } | null };
};

/** The rows of one of the five rankings, with the names in the language of the page. */
export function useGroups(answer: Mix, way: Way, measure: Measure): { groups: Group[]; rest: Rest | null } {
  const t = useT("analytics.mix");
  const words = useT("common");
  const language = useLanguage();

  function rows<What>({ byCopies, byValue }: Ranking<What>, named: (what: What) => Named) {
    if (measure === "copies") {
      const { groups, rest } = byCopies;
      return { groups: groups.map(({ what, copies, share }) => ({ ...named(what), amount: copies, share })), rest: rest && { ...rest, amount: rest.copies } };
    }
    const { groups, rest } = byValue;
    return { groups: groups.map(({ what, value, share }) => ({ ...named(what), amount: value, share })), rest: rest && { ...rest, amount: rest.value } };
  }

  switch (way) {
    case "game": return answer.game ? rows(answer.game, (game) => ({ key: game, name: words(`game.${game}`), game })) : { groups: [], rest: null };
    case "set": return rows(answer.set, ({ setId, name: { text, lang }, game }) => ({ key: setId, name: text, lang: lang === language ? undefined : lang, game }));
    case "rarity": return rows(answer.rarity, ({ game, name }) => ({ key: `${game} ${name}`, name: name ?? t("noRarity"), game }));
    case "lang": return rows(answer.lang, (lang) => ({ key: lang, name: words(`language.${lang}`) }));
    case "condition": return rows(answer.condition, (condition) => ({ key: condition, name: words(`condition.${condition}`) }));
  }
}
