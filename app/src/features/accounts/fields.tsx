"use client";
// A user name and a new password, for the registration and for the account page.
import { PasswordField, TextField } from "@/components/app/form.tsx";
import { PASSWORD_LENGTH, passwordProblem, UserName } from "@/contracts/accounts.ts";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

type Typed = { id: string; value: string; onChange: (value: string) => void; error?: string };

/** What is wrong with a new name, or undefined. */
export function useNameProblem() {
  const t = useT("accounts.name");
  return (name: string) => (!name.trim() ? t("required") : UserName.safeParse(name).success ? undefined : t("invalid"));
}

/** What is wrong with a new password. The server also looks for it among the common ones. */
export function useNewPasswordProblem() {
  const sentence = useSentence();
  return (password: string, userName: string) => {
    const reason = passwordProblem(password, userName);
    return reason ? sentence({ code: "passwordRefused", details: { reason } }) : undefined;
  };
}

export function NameField(props: Typed) {
  const t = useT("accounts.name");
  return <TextField label={t("label")} hint={t("hint")} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} {...props} />;
}

export function NewPasswordField({ label, ...props }: Typed & { label: string }) {
  const t = useT("accounts.password");
  return (
    <PasswordField label={label} hint={t("hint", { min: String(PASSWORD_LENGTH.min) })} autoComplete="new-password" {...props}>
      <LengthMeter length={[...props.value.normalize("NFC")].length} />
    </PasswordField>
  );
}

/** One mark for each character that is needed. */
function LengthMeter({ length }: { length: number }) {
  const t = useT("accounts.password");
  const { min } = PASSWORD_LENGTH;
  const enough = length >= min;
  const text = enough ? t("enough") : t("count", { n: length, min: String(min) });
  return (
    <div className="flex items-center gap-3">
      <div role="meter" aria-label={t("meter")} aria-valuemin={0} aria-valuemax={min} aria-valuenow={Math.min(length, min)} aria-valuetext={text} className="flex flex-1 gap-0.5">
        {Array.from({ length: min }, (_, i) => <span key={i} className={cn("h-1.5 flex-1 rounded-[2px] bg-muted transition-colors", i < length && (enough ? "bg-positive" : "bg-primary"))} />)}
      </div>
      <span aria-hidden className={cn("min-w-32 text-right text-xs text-muted-foreground tabular-nums", enough && "text-positive")}>{text}</span>
    </div>
  );
}
