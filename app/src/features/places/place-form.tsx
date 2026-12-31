"use client";
import { BookIcon, BoxIcon, Rows3Icon, type LucideIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { z } from "zod";
import { FormField } from "@/components/app/fields.tsx";
import { Form, TextField, type Sent } from "@/components/app/form.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { PlaceKind } from "@/contracts/places.ts";
import { NAME_LENGTH } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

type Kind = z.output<typeof PlaceKind>;
const ICONS: Readonly<Record<Kind, LucideIcon>> = { box: BoxIcon, binder: BookIcon, display: Rows3Icon };

export function PlaceIcon({ kind, className }: { kind: Kind; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", className)} />;
}

/**
 * The name and the kind of a place, a new one or the one that is given. The buttons are the children, with `Refused` for what is not about the name. In a
 * `Window` without `autoFocus`: the window finds the first field by itself, and could not give the keyboard back.
 */
export function PlaceForm({ place, autoFocus = true, onSend, children }: { place?: { name: string; kind: Kind }; autoFocus?: boolean; onSend: (place: { name: string; kind: Kind }) => Promise<Sent>; children: ReactNode }) {
  const t = useT("places");
  const id = useId();
  const [name, setName] = useState(place?.name ?? "");
  const [kind, setKind] = useState(place?.kind ?? "box");
  const [tried, setTried] = useState(false);
  const send = async () => {
    setTried(true);
    return name.trim() ? onSend({ name: name.trim(), kind }) : undefined;
  };
  return (
    <Form onSend={send} at={{ nameTaken: id }}>
      <TextField
        id={id}
        label={t("form.name")}
        value={name}
        onChange={setName}
        error={tried && !name.trim() ? t("form.required") : undefined}
        placeholder={t("form.example")}
        maxLength={NAME_LENGTH}
        autoComplete="off"
        autoFocus={autoFocus}
      />
      <FormField label={t("kind.title")}>
        <Segmented
          wrap
          label={t("kind.title")}
          value={kind}
          onChange={setKind}
          options={PlaceKind.options.map((value) => ({ value, label: <><PlaceIcon kind={value} className="size-3.5" />{t(`kind.${value}`)}</> }))}
        />
      </FormField>
      {children}
    </Form>
  );
}
