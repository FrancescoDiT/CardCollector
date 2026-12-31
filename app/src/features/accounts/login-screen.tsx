"use client";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Form, PasswordField, Refused, SendButton, TextField } from "@/components/app/form.tsx";
import { Button } from "@/components/ui/button";
import type { signIn } from "@/contracts/accounts.ts";
import { useT } from "@/i18n/use-t.ts";
import { pageAfterLogin } from "@/lib/asked.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { Door, DoorTitle, type DoorCard } from "./door.tsx";

/** After a deletion. "maybe" when its answer was lost, and the password that was typed does not open the account any more. */
export type Closed = "yes" | "maybe" | null;

export function LoginScreen({ cards, closed, registration, onSignIn }: { cards: readonly DoorCard[]; closed: Closed; registration: ReactNode; onSignIn: Action<typeof signIn> }) {
  const t = useT("accounts");
  const action = useT("common.action");
  const [forgot, setForgot] = useState(false);
  const [name, setName] = useState(""); // here, so it is still written after reading how to get a new password
  return (
    <Door cards={cards} footer={registration}>
      <DoorTitle title={forgot ? t("forgot.title") : action("signIn")} />
      {forgot ? (
        <>
          <div role="status" className="flex flex-col gap-2 text-sm">
            <p>{t("forgot.text")}</p>
            <p className="text-muted-foreground">{t("forgot.after")}</p>
          </div>
          <Button variant="ghost" className="-my-1 -ml-2.5 self-start text-muted-foreground" onClick={() => setForgot(false)}><ArrowLeftIcon />{t("forgot.back")}</Button>
        </>
      ) : (
        <>
          {closed && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">{t(closed === "yes" ? "login.closed" : "login.maybeClosed")}</p>}
          <LoginForm name={name} onName={setName} onForgot={() => setForgot(true)} onSignIn={onSignIn} />
        </>
      )}
    </Door>
  );
}

function LoginForm({ name, onName, onForgot, onSignIn }: { name: string; onName: (name: string) => void; onForgot: () => void; onSignIn: Action<typeof signIn> }) {
  const t = useT("accounts");
  const common = useT("common");
  const send = useSender(onSignIn);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const enter = async () => {
    setTried(true);
    if (!name.trim() || !password) return undefined;
    const answer = await send({ name, password });
    if (answer.ok) location.assign(pageAfterLogin(new URLSearchParams(location.search).get("to"), location.origin));
    return answer;
  };
  return (
    <Form onSend={enter}>
      <TextField id="login-name" label={t("name.label")} value={name} onChange={onName} autoComplete="username" autoCapitalize="none" spellCheck={false} error={tried && !name.trim() ? t("name.required") : undefined} />
      <div className="flex flex-col gap-2">
        <PasswordField id="login-password" label={common("password.label")} value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? common("password.required") : undefined} />
        <Button type="button" variant="link" size="sm" className="self-end px-0 text-muted-foreground" onClick={onForgot}>{t("forgot.title")}</Button>
      </div>
      <Refused />
      <SendButton size="lg">{common("action.signIn")}</SendButton>
    </Form>
  );
}

/** Under the login, only when somebody new can register. */
export function RegisterLink() {
  const t = useT("accounts.login");
  return <><span className="text-muted-foreground">{t("new")}</span> <Link href="/register" className="font-medium underline underline-offset-4">{t("toRegister")}</Link></>;
}
