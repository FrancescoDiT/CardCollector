"use client";
import { useId, useState, type ReactNode } from "react";
import { Amount, EstimateTag, Price, useMoney } from "@/components/app/amount.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { FormField, PickOne, Stepper } from "@/components/app/fields.tsx";
import { Form, Refused, SendButton } from "@/components/app/form.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { Textarea } from "@/components/ui/textarea";
import type { add, form, wishForm } from "@/contracts/copies.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { ArrivalKind, CardLanguage, Condition } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { amountFrom, amountText, timesCopies } from "@/lib/typed-money.ts";
import { versionWords } from "@/lib/version-words.ts";
import { CardHead, type Card } from "./card-head.tsx";
import { ReleaseWarning } from "./day-field.tsx";
import { dayProblem, isPast, type ChosenDay } from "./days.ts";
import { keep, useKept } from "./kept.ts";
import { PaidField, type Paid } from "./paid-field.tsx";
import { tellAdded } from "./tell-added.ts";
import { useDayPrice } from "./use-day-price.ts";

/** What a wish says about its copy, for a form that is about that one only. */
export type Wish = Pick<OutputOf<typeof wishForm>, "start" | "limit"> & { wishId: string };
const POOL = "pool";
const WIDE = "@md:col-span-2 @xl:col-span-3";

/**
 * The copies of one card. What the search already knows of it, `card`, is there at once, and so are the fields that do not wait for `data`. With a wish the
 * form starts from what the wish says, and what stays from one card to the next stays as it was.
 */
export function CopyForm({ card, data, wish, day, onAdd, onAdded }: {
  card: Card | null;
  data: Omit<OutputOf<typeof form>, "start"> | null;
  wish?: Wish;
  day: ChosenDay;
  onAdd: Action<typeof add>;
  onAdded: () => void;
}) {
  const t = useT("copies.form");
  const tDay = useT("copies.day");
  const words = useT("common");
  const id = useId();
  const { today, settings } = useFrame();
  const { dayMedium } = useFormat();
  const { hidden, full } = useMoney();
  const language = useLanguage();
  const send = useSender(onAdd);
  const kept = useKept();

  const [pickedLang, setLang] = useState(wish?.start.lang);
  const [pickedCondition, setCondition] = useState(wish?.start.condition);
  const [pickedVersion, setVersion] = useState<string | undefined>(wish?.start.variantId);
  const [quantity, setQuantity] = useState(1);
  const [paid, setPaid] = useState<Paid>(() => (wish?.start.price ? { text: amountText(wish.start.price.amount, language), currency: wish.start.price.currency } : { text: "", currency: settings.currency }));
  const [note, setNote] = useState(wish?.start.note ?? "");
  const [own, setOwn] = useState(() => wish && { kind: wish.start.kind ?? kept.kind, collectionId: wish.start.collectionId as string | null });
  const [tried, setTried] = useState(false);

  const lang = pickedLang ?? settings.defaultCardLang;
  const condition = pickedCondition ?? settings.defaultCondition;
  const version = data?.versions.find(({ variantId }) => variantId === pickedVersion) ?? data?.versions[0];
  const { kind, collectionId: wanted } = own ?? kept;
  const change = (some: { kind?: typeof kind; collectionId?: string | null }) => (own ? setOwn({ ...own, ...some }) : keep(some));
  const collectionId = data?.collections.find((one) => one.collectionId === wanted)?.collectionId ?? null;

  const n = wish ? 1 : 2; // the texts for one copy, or for more
  const problem = dayProblem(day, today);
  const past = isPast(day, today) ? day : null;
  const dayPrice = useDayPrice(card?.printing.printingId ?? null, version?.variantId, day);
  const amount = amountFrom(paid.text);
  const wrongPrice = kind === "purchase" && paid.text.trim() !== "" && amount === null;
  const offered = past !== null ? (typeof dayPrice === "object" ? dayPrice : null) : version?.price && !problem ? { price: version.price, day: null } : null;

  const submit = async () => {
    setTried(true);
    if (!version || !card || wrongPrice || problem || quantity < 1) return;
    const price = kind === "purchase" && amount !== null ? { amount, currency: paid.currency } : null;
    const answer = await send({ variantId: version.variantId, lang, condition, quantity, kind, day: past, price, note: note.trim() || null, collectionId, wishId: wish?.wishId ?? null });
    if (answer.ok) {
      tellAdded(answer.changeId!, { n: quantity, name: card.printing.name.text, day: past, wish: wish !== undefined });
      onAdded();
    }
    return answer;
  };

  return (
    <Form onSend={submit} className="@container gap-5">
      <CardHead card={card} lang={data?.pictures.find((one) => one === lang)} />
      <div className="grid gap-4 @md:grid-cols-2 @xl:grid-cols-3">
        {(!data || data.versions.length > 1) && (
          <FormField label={t("version")} className={WIDE}>
            {data ? (
              <Segmented
                wrap
                label={t("version")}
                value={version!.variantId as string}
                onChange={setVersion}
                options={data.versions.map((one) => ({
                  value: one.variantId,
                  label: <>{versionWords(one, language)} <span className="font-normal tabular-nums">{one.price === null ? words("price.none") : full(one.price)}</span></>,
                }))}
              />
            ) : <Bone className="h-8 w-56 max-w-full" />}
          </FormField>
        )}
        <FormField id={`${id}-lang`} label={t("lang")}>
          <PickOne id={`${id}-lang`} value={lang} onChange={setLang} options={CardLanguage.options.map((value) => ({ value, label: words(`language.${value}`) }))} />
        </FormField>
        <FormField id={`${id}-condition`} label={t("condition")}>
          <PickOne id={`${id}-condition`} value={condition} onChange={setCondition} options={Condition.options.map((value) => ({ value, label: `${value} · ${words(`condition.${value}`)}` }))} />
        </FormField>
        {!wish && (
          <FormField id={`${id}-quantity`} label={t("quantity")}>
            <Stepper id={`${id}-quantity`} autoFocus value={quantity} onChange={setQuantity} labels={{ less: t("less"), more: t("more") }} />
          </FormField>
        )}
        <FormField label={t("kind", { n })} className={WIDE}>
          <Segmented wrap label={t("kind", { n })} value={kind} onChange={(value) => change({ kind: value })} options={ArrivalKind.options.map((value) => ({ value, label: words(`kind.${value}`) }))} />
        </FormField>
        {kind === "purchase" && (
          <PaidField
            id={`${id}-price`}
            n={n}
            paid={paid}
            onChange={setPaid}
            wrong={wrongPrice && tried}
            limit={wish?.limit ?? null}
            covered={hidden && wish !== undefined && wish.start.price !== null}
            offered={offered}
            day={past}
          />
        )}
        {(!data || data.collections.length > 0) && (
          <FormField id={`${id}-collection`} label={t("collection")}>
            {data ? (
              <PickOne
                id={`${id}-collection`}
                value={collectionId ?? POOL}
                onChange={(value) => change({ collectionId: value === POOL ? null : value })}
                options={[{ value: POOL, label: t("pool") }, ...data.collections.map((one) => ({ value: one.collectionId as string, label: one.name }))]}
              />
            ) : <Bone className="h-8 w-full" />}
          </FormField>
        )}
        <FormField id={`${id}-note`} label={t("note")} hint={t("noteHint")} className={WIDE}>
          <Textarea id={`${id}-note`} value={note} maxLength={160} onChange={(event) => setNote(event.target.value)} className="min-h-9 py-1.5" />
        </FormField>
      </div>

      {card && <ReleaseWarning set={card.printing.set} day={day} />}

      <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
        <dl className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          {past !== null && dayPrice !== null && (
            <Fact label={t("onDay", { date: dayMedium(past) })}>
              {dayPrice === "asking" ? <WordBone chars={7} /> : dayPrice === "unknown" ? <span className="text-muted-foreground">{t("unknown")}</span> : (
                <>
                  <Amount value={dayPrice.price} />
                  {dayPrice.day !== past && <span className="block text-xs text-muted-foreground">{t("ofDay", { date: dayMedium(dayPrice.day) })}</span>}
                </>
              )}
            </Fact>
          )}
          <Fact label={t("now")}>{version ? <Price value={version.price} /> : <WordBone chars={7} />}</Fact>
          {version?.price && !wish && (
            <Fact label={t("total")}>
              <span className="flex items-center gap-2 font-semibold"><Amount value={timesCopies(version.price, quantity)} /><EstimateTag /></span>
            </Fact>
          )}
        </dl>
        <div className="ml-auto flex max-w-full flex-col items-end gap-1.5">
          <Refused className="text-right" />
          <SendButton size="lg" off={!version || quantity < 1 || problem !== null}>{t("submit", { n: quantity })}</SendButton>
          {problem ? <p className="text-xs text-destructive">{tDay(problem)}</p> : past !== null && <p className="text-xs font-medium">{tDay("dated", { date: dayMedium(past) })}</p>}
        </div>
      </div>
    </Form>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-0.5">{children}</dd>
  </div>
);
