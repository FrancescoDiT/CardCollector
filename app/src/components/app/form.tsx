"use client";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import type { Refusal } from "@/i18n/errors.ts";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { cn } from "@/lib/utils.ts";

/** What a form gets from the server, `Answer` of calls.ts. Nothing when the form has nothing to say: a field is wrong and nothing was sent, or its window is closing. */
export type Sent = { ok: true } | { ok: false; error: { code: string } } | undefined;
type State = { off: boolean; field: string | null; sentence: string | null };
const Now = createContext<State>({ off: false, field: null, sentence: null });

/**
 * A form that is sent once, however many times it is pressed: `<Form onSend={() => create({ name })} at={{ nameTaken: "place-name" }}>`, with
 * `TextField`, `Refused` and `SendButton` inside. After a refusal its sentence is under the field that `at` gives for the code, otherwise where
 * `Refused` is, and what was written stays. The keyboard goes to the first field that is wrong. The next letter takes the sentence away.
 */
export function Form({ onSend, at = {}, className, children }: { onSend: () => Promise<Sent>; at?: { [Code in Refusal["code"]]?: string }; className?: string; children: ReactNode }) {
  const sentence = useSentence();
  const form = useRef<HTMLFormElement>(null);
  const [refused, setRefused] = useState<{ code: string } | null>(null);
  const [tries, setTries] = useState(0);
  const [send, off] = useOnce(async () => {
    setRefused(null);
    const answer = await onSend();
    if (answer && !answer.ok) setRefused(answer.error);
    if (!answer?.ok) setTries((n) => n + 1);
    return answer;
  });
  useEffect(() => { if (tries > 0) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(); }, [tries]);
  return (
    <Now value={{ off, field: (refused && at[refused.code as Refusal["code"]]) ?? null, sentence: refused && sentence(refused) }}>
      <form
        ref={form}
        noValidate
        className={cn("flex flex-col gap-4", className)}
        onChange={() => setRefused(null)}
        action={() => form.current?.requestSubmit()} // only for a press that came before the page was ready: React keeps it, instead of a new page without what was typed
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation(); // for React a form in a small list is inside the form that opened the list
          void send();
        }}
      >
        {children}
      </form>
    </Now>
  );
}

/** Sends the form around it. While it waits for the answer it looks off and keeps the focus. */
export function SendButton({ off: limit = false, destructive = false, size, className, children }: { off?: boolean; destructive?: boolean; size?: "sm" | "lg"; className?: string; children: ReactNode }) {
  const { off } = useContext(Now);
  return <Button type="submit" variant={destructive ? "destructive" : "default"} size={size} aria-disabled={off || limit || undefined} onClick={(event) => { if (limit) event.preventDefault(); }} className={className}>{children}</Button>;
}

/** Why the form was refused, when the reason is not of one field. */
export function Refused({ className }: { className?: string }) {
  const { field, sentence } = useContext(Now);
  return sentence && !field ? <p role="alert" className={cn("text-sm text-destructive", className)}>{sentence}</p> : null;
}

type FieldProps = {
  /** The one that `at` of the form names. */
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  /** What is wrong before anything is sent. The refusal of the server comes by itself. */
  error?: string;
  hint?: ReactNode;
};

/** The label, the hint and the sentence around a field, and what the field itself needs to be joined to them. */
function useField({ id, label, error, hint }: Pick<FieldProps, "id" | "label" | "error" | "hint">) {
  const { field, sentence } = useContext(Now);
  const wrong = error ?? (field === id ? sentence : null);
  const joined = { id, "aria-invalid": wrong ? true : undefined, "aria-describedby": wrong ? `${id}-error` : hint ? `${id}-hint` : undefined } as const;
  const around = (control: ReactNode, below?: ReactNode) => (
    <Field data-invalid={wrong ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {control}
      {below}
      {wrong ? <FieldError id={`${id}-error`}>{wrong}</FieldError> : hint && <FieldDescription id={`${id}-hint`} className="text-xs">{hint}</FieldDescription>}
    </Field>
  );
  return { joined, around };
}

/** For the `ref` of a field. A person or a password manager can write in it before the page is ready: without this the next letter would take it away. */
function useWrittenBefore({ value, onChange }: Pick<FieldProps, "value" | "onChange">) {
  const field = useRef<HTMLInputElement>(null);
  const first = useRef({ value, onChange });
  useLayoutEffect(() => { // before the press that `Form` has kept
    const { value, onChange } = first.current;
    if (field.current && field.current.value !== value) onChange(field.current.value);
  }, []);
  return field;
}

/** One line of text. The other properties are those of an `input`: `autoComplete`, `maxLength`, `readOnly`. */
export function TextField({ id, label, value, onChange, error, hint, className, ...props }: FieldProps & Omit<ComponentProps<typeof Input>, keyof FieldProps>) {
  const { joined, around } = useField({ id, label, error, hint });
  const field = useWrittenBefore({ value, onChange });
  return around(<Input ref={field} value={value} onChange={(event) => onChange(event.target.value)} className={cn("h-9", className)} {...joined} {...props} />);
}

/**
 * A password, with the button that shows it. The field has no `name` on purpose: a form sent before the page is ready would write it in the address.
 * `children` goes under it, for example the length of a new one.
 */
export function PasswordField({ id, label, value, onChange, error, hint, autoComplete, children }: FieldProps & { autoComplete: "current-password" | "new-password"; children?: ReactNode }) {
  const t = useT("common.password");
  const { joined, around } = useField({ id, label, error, hint });
  const field = useWrittenBefore({ value, onChange });
  const [shown, setShown] = useState(false);
  const button = t(shown ? "hide" : "show");
  return around(
    <InputGroup className="h-9">
      <InputGroupInput
        ref={field}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        {...joined}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label={button} title={button} onClick={() => setShown(!shown)}>{shown ? <EyeOffIcon /> : <EyeIcon />}</InputGroupButton>
      </InputGroupAddon>
    </InputGroup>,
    children,
  );
}
