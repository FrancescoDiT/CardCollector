"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Bone } from "@/components/app/bones.tsx";
import { Form, Refused, SendButton } from "@/components/app/form.tsx";
import type { register, signIn } from "@/contracts/accounts.ts";
import { startingSettings, type change } from "@/contracts/settings.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { Door, DoorTitle, type DoorCard } from "./door.tsx";
import { NameField, NewPasswordField, useNameProblem, useNewPasswordProblem } from "./fields.tsx";

/** One card in the middle, as in the mark of the app. */
export function RegisterScreen({ card, children }: { card: DoorCard; children: ReactNode }) {
  const t = useT("accounts.register");
  const action = useT("common.action");
  return (
    <Door
      cards={Array.from({ length: 9 }, (_, i) => (i === 4 ? card : null))}
      footer={<><span className="text-muted-foreground">{t("have")}</span> <Link href="/login" className="font-medium underline underline-offset-4">{action("signIn")}</Link></>}
    >
      {children}
    </Door>
  );
}

export type RegisterActions = { onRegister: Action<typeof register>; onSignIn: Action<typeof signIn>; onSettings: Action<typeof change> };

export function RegisterForm({ open, onRegister, onSignIn, onSettings }: RegisterActions & { open: boolean }) {
  const t = useT("accounts");
  const common = useT("common");
  const language = useLanguage();
  const [register, signIn, save] = [useSender(onRegister), useSender(onSignIn), useSender(onSettings)];
  const nameProblem = useNameProblem();
  const passwordProblem = useNewPasswordProblem();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const wrong = { name: nameProblem(name), password: passwordProblem(password, name) };

  const make = async () => {
    setTried(true);
    if (wrong.name || wrong.password) return undefined;
    const made = await register({ name, password });
    // With a connection that falls the browser can send it twice by itself, so the name can be the one just made. Then this password opens it.
    const taken = !made.ok && made.error.code === "nameTaken";
    const entered = taken ? await signIn({ name, password }) : made;
    if (!entered.ok) return entered.error.code === "wrongCredentials" ? made : entered;
    // A new account starts in English. When this is not saved the person still has the account, and chooses the language again in the settings.
    if (language !== startingSettings.uiLang) await save({ uiLang: language });
    location.assign("/");
    return entered;
  };

  if (!open) return <DoorTitle title={t("register.closed")} text={t("register.closedText")} />;
  return (
    <>
      <DoorTitle title={t("register.title")} text={t("register.text")} />
      <Form onSend={make} at={{ nameTaken: "register-name", passwordRefused: "register-password" }}>
        <NameField id="register-name" value={name} onChange={setName} error={tried ? wrong.name : undefined} />
        <NewPasswordField id="register-password" label={common("password.label")} value={password} onChange={setPassword} error={tried ? wrong.password : undefined} />
        <Refused />
        <SendButton size="lg">{t("register.send")}</SendButton>
      </Form>
    </>
  );
}

export function RegisterBones() {
  const t = useT("accounts.register");
  return (
    <div className="flex flex-col gap-5">
      <DoorTitle title={t("title")} text={t("text")} />
      <Bone className="h-60" />
    </div>
  );
}
