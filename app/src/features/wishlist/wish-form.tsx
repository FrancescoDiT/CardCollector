"use client";
import { useId, useState, type ReactNode } from "react";
import type { z } from "zod";
import { useMoney } from "@/components/app/amount.tsx";
import { Bone } from "@/components/app/bones.tsx";
import { FormField, MoneyInput, PickOne, Stepper } from "@/components/app/fields.tsx";
import { Form, type Sent } from "@/components/app/form.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed } from "@/components/app/later.tsx";
import { ShowValues } from "@/components/app/show-values.tsx";
import { WindowFoot } from "@/components/app/window.tsx";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";
import { versions as versionsOf } from "@/contracts/catalogue.ts";
import { takingCard } from "@/contracts/collections.ts";
import { ArrivalKind, CardLanguage, Condition } from "@/contracts/values.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useLive } from "@/lib/live.tsx";
import { amountText, moneyFrom, typedAgain } from "@/lib/typed-money.ts";
import { versionWords } from "@/lib/version-words.ts";
import { ChosenCard } from "./chosen-card.tsx";
import { detailsFrom, hasPrice, versionIn, type Draft } from "./draft.ts";
import { isLimit } from "./limits.ts";

export type Card = z.output<typeof PrintingBrief>;
/** The value of "any" and of "not chosen" in a list. */
const OPEN = "open";
const orNull = <Value extends string>(value: Value | typeof OPEN) => (value === OPEN ? null : value);

/** Everything of a wish. Only the card is needed. `isNew` asks how many copies too. A `key` for each card: what it reads belongs to one. */
export function WishForm({ card, draft, isNew, focusOnCard, onDraft, onChangeCard, onSend }: {
  card: Card;
  draft: Draft;
  isNew: boolean;
  /** Another card was just chosen, and the search that had the keyboard is gone. */
  focusOnCard: boolean;
  onDraft: (some: Partial<Draft>) => void;
  onChangeCard: () => void;
  onSend: (details: ReturnType<typeof detailsFrom>) => Promise<Sent>;
}) {
  const t = useT("wishlist.form");
  const words = useT("common");
  const wishWords = useT("wishlist.wish");
  const wrongLimitText = useT("wishlist.limit")("wrong", { example: amountText("3.50", useLanguage()) });
  const id = useId();
  const language = useLanguage();
  const { settings: { currency } } = useFrame();
  const { hidden, full } = useMoney();
  const { printingId } = card;
  const found = useLive(versionsOf, { printingId });
  const taking = useLive(takingCard, { printingId });
  const [tried, setTried] = useState(false);

  const versions = found.data?.versions;
  const version = versions ? versionIn(versions, draft.version) : null;
  const collections = taking.data?.collections;
  const collectionId = collections ? (collections.find((one) => one.collectionId === draft.collectionId)?.collectionId ?? null) : draft.collectionId;
  // What was chosen before is sent only when it is known whether this card has it.
  const waits = (draft.version !== null && !versions) || (draft.collectionId !== null && !collections);
  const limit = moneyFrom(draft.limit);
  const badLimit = draft.limit.text.trim() !== "" && (limit === null || !isLimit(limit));
  const badPaid = hasPrice(draft.kind) && draft.paid.text.trim() !== "" && moneyFrom(draft.paid) === null;

  const submit = async () => {
    setTried(true);
    if (badLimit || badPaid || waits || draft.copies < 1) return;
    return onSend(detailsFrom(draft, version?.variantId ?? null, collectionId));
  };
  const cheapest = version === null && versions !== undefined && versions.length > 1 && found.data!.card.lowest !== null;
  const field = (name: string, label: string, control: ReactNode, rest?: { hint?: ReactNode; error?: string | null; className?: string }) => (
    <FormField id={`${id}-${name}`} label={label} {...rest}>{control}</FormField>
  );

  return (
    <Form onSend={submit} className="gap-5">
      <ChosenCard card={card} line={card.rarity && <span>{card.rarity.name}</span>} label={wishWords(cheapest ? "todayFrom" : "today")} price={found.data ? (version ? version.price : found.data.card.lowest) : undefined}>
        <Button variant="outline" size="xs" autoFocus={focusOnCard} onClick={onChangeCard}>{t("change")}</Button>
      </ChosenCard>
      {(found.error ?? taking.error) && <Failed code={(found.error ?? taking.error)!.code} again={() => { found.again(); taking.again(); }} />}

      <div className="grid items-start gap-4 sm:grid-cols-2">
        {isNew && field("copies", t("copies"), (
          <Stepper id={`${id}-copies`} autoFocus max={99} value={draft.copies} onChange={(copies) => onDraft({ copies })} labels={{ less: t("less"), more: t("more") }} />
        ), { hint: draft.copies > 1 ? t("copiesHint") : undefined })}
        {!versions ? !found.error && field("version", t("version"), <Bone className="h-8 w-full" />) : versions.length > 1 && field("version", t("version"), (
          <PickOne
            id={`${id}-version`}
            value={(version?.variantId ?? OPEN) as string}
            onChange={(next) => onDraft({ version: versions.find(({ variantId }) => variantId === next) ?? null })}
            options={[{ value: OPEN, label: t("anyVersion") }, ...versions.map((one) => ({ value: one.variantId as string, label: `${versionWords(one, language)}, ${one.price === null ? words("price.none") : full(one.price)}` }))]}
          />
        ))}
        {field("lang", t("lang"), (
          <PickOne
            id={`${id}-lang`}
            value={draft.lang ?? OPEN}
            onChange={(next) => onDraft({ lang: orNull(next) })}
            options={[{ value: OPEN, label: t("anyLang") }, ...CardLanguage.options.map((value) => ({ value, label: words(`language.${value}`) }))]}
          />
        ))}
        {field("condition", t("condition"), (
          <PickOne
            id={`${id}-condition`}
            value={draft.condition ?? OPEN}
            onChange={(next) => onDraft({ condition: orNull(next) })}
            options={[{ value: OPEN, label: t("anyCondition") }, ...Condition.options.map((value) => ({ value, label: `${value} · ${words(`condition.${value}`)}` }))]}
          />
        ))}
        {!hidden && field("limit", t("limit"), (
          <MoneyInput id={`${id}-limit`} value={draft.limit.text} currency={draft.limit.currency} wrong={tried && badLimit} onChange={(text) => onDraft({ limit: typedAgain(draft.limit, text, currency) })} />
        ), { hint: t("limitHint"), error: tried && badLimit ? wrongLimitText : null })}
      </div>

      {hidden && <ShowValues text={t("hidden")} className="rounded-lg border border-dashed p-3" />}

      <fieldset aria-describedby={`${id}-later`} className="min-w-0 border-t pt-4">
        <legend className="float-left w-full text-sm font-semibold">{t("later")}</legend>
        <p id={`${id}-later`} className="clear-both pt-0.5 text-xs text-muted-foreground">{t("laterText")}</p>
        <div className="mt-4 grid items-start gap-4 sm:grid-cols-2">
          {field("kind", t("kind"), (
            <PickOne
              id={`${id}-kind`}
              value={draft.kind ?? OPEN}
              onChange={(next) => onDraft({ kind: orNull(next) })}
              options={[{ value: OPEN, label: t("noKind") }, ...ArrivalKind.options.map((value) => ({ value, label: words(`kind.${value}`) }))]}
            />
          ))}
          {hasPrice(draft.kind) && !hidden && field("paid", t("paid"), (
            <MoneyInput id={`${id}-paid`} value={draft.paid.text} currency={draft.paid.currency} wrong={tried && badPaid} onChange={(text) => onDraft({ paid: typedAgain(draft.paid, text, currency) })} />
          ), { hint: t("paidHint"), error: tried && badPaid ? t("wrongPaid", { example: amountText("3.50", language) }) : null })}
          {!collections ? !taking.error && field("collection", t("collection"), <Bone className="h-8 w-full" />) : collections.length > 0 && field("collection", t("collection"), (
            <PickOne
              id={`${id}-collection`}
              value={(collectionId ?? OPEN) as string}
              onChange={(next) => onDraft({ collectionId: orNull(next) })}
              options={[{ value: OPEN, label: t("noCollection") }, ...collections.map((one) => ({ value: one.collectionId as string, label: one.name }))]}
            />
          ))}
          {field("note", t("note"), (
            <Textarea id={`${id}-note`} value={draft.note} maxLength={160} placeholder={t("noteExample")} onChange={(event) => onDraft({ note: event.target.value })} />
          ), { className: "sm:col-span-2" })}
        </div>
      </fieldset>
      <WindowFoot send={isNew ? t("submit", { n: draft.copies }) : words("action.save")} off={waits || draft.copies < 1} />
    </Form>
  );
}
