"use client";
import { useEffect, useId, useState } from "react";
import { EstimateTag } from "@/components/app/amount.tsx";
import { Bone, CardBone } from "@/components/app/bones.tsx";
import { FormField, PickOne } from "@/components/app/fields.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Window } from "@/components/app/window.tsx";
import { CardSearch } from "@/components/cards/card-search.tsx";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { alertForm } from "@/contracts/wishes.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { useLive } from "@/lib/live.tsx";
import { versionWords } from "@/lib/version-words.ts";
import { AlertForm } from "./alert-form.tsx";
import { ChosenCard } from "./chosen-card.tsx";
import type { AlertDoors } from "./doors.ts";

type Opens = { open: boolean; onOpenChange: (open: boolean) => void; doors: AlertDoors };

/** The alert of one version of a card. */
export function AlertWindow({ printingId, variantId, open, onOpenChange, doors }: Opens & { printingId: string; variantId: string }) {
  const t = useT("wishlist.alert");
  return (
    <Window open={open} onOpenChange={onOpenChange} title={t("title")} className="sm:max-w-md">
      <CardAlert printingId={printingId} variantId={variantId} doors={doors} onDone={() => onOpenChange(false)} />
    </Window>
  );
}

/** The same, from the choice of the card and of its version. */
export function NewAlertWindow({ open, onOpenChange, doors }: Opens) {
  const t = useT("wishlist.alert");
  return <Window open={open} onOpenChange={onOpenChange} title={t("new")} className="sm:max-w-lg"><NewAlert doors={doors} onDone={() => onOpenChange(false)} /></Window>;
}

type Inside = { doors: AlertDoors; onDone: () => void };

function NewAlert(inside: Inside) {
  const t = useT("wishlist.alert");
  const has = useT("wishlist.found")("alert");
  const close = useT("common.action")("close");
  const [card, setCard] = useState<string | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  if (card) return <CardAlert {...inside} printingId={card} variantId={version} onVersion={setVersion} onAnother={() => { setCard(null); setVersion(null); }} />;
  return (
    <>
      <DialogDescription className="-mt-3 pr-8">{t("pick")}</DialogDescription>
      <CardSearch inWindow onChoose={({ printingId }) => setCard(printingId)} note={({ alert }) => (alert ? has : null)} className="max-h-[min(24rem,45vh)]" />
      <DialogFooter><DialogClose render={<Button variant="outline" />}>{close}</DialogClose></DialogFooter>
    </>
  );
}

/** `variantId` null is the first version. With `onVersion` another one can be chosen. */
function CardAlert({ printingId, variantId, onVersion, onAnother, doors, onDone }: Inside & {
  printingId: string;
  variantId: string | null;
  onVersion?: (variantId: string) => void;
  onAnother?: () => void;
}) {
  const t = useT("wishlist.alert");
  const language = useLanguage();
  const id = useId();
  const { data, error, again } = useLive(alertForm, { printingId });
  const here = data !== null;
  useEffect(() => { if (here && !pressedWithFinger()) document.getElementById(`${id}-price`)?.focus(); }, [here, id]);
  if (!data) return error ? <Failed code={error.code} again={again} /> : <Waiting><FormBones /></Waiting>;
  const { printing, versions } = data;
  const version = versions.find((one) => one.variantId === variantId) ?? versions[0]!;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <ChosenCard card={printing} line={<span>{versionWords(version, language)}</span>} label={t("today")} price={version.price} mark={version.price !== null && <EstimateTag />} />
      {/* Outside the form, which is another one for each version: this list keeps the keyboard. */}
      {onVersion && versions.length > 1 && (
        <FormField id={`${id}-version`} label={t("version")}>
          <PickOne id={`${id}-version`} value={version.variantId as string} onChange={onVersion} options={versions.map((one) => ({ value: one.variantId as string, label: versionWords(one, language) }))} />
        </FormField>
      )}
      <AlertForm
        key={`${version.variantId} ${version.alert?.alertId}`}
        version={version}
        name={printing.name.text}
        priceId={`${id}-price`}
        doors={doors}
        again={again}
        onAnother={onAnother}
        onDone={onDone}
      />
    </div>
  );
}

const FormBones = () => (
  <div aria-hidden className="flex flex-col gap-5">
    <div className="flex gap-3"><CardBone className="w-14" /><div className="flex flex-1 flex-col gap-2 py-1"><Bone className="h-4 w-1/2" /><Bone className="h-3 w-1/3" /><Bone className="h-4 w-2/5" /></div></div>
    <Bone className="h-8 w-44" />
    <Bone className="h-8" />
  </div>
);
