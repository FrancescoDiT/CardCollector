"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { signIn } from "@/contracts/accounts.ts";
import { useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { reread } from "@/lib/reread.ts";
import { stopAsking, useSignInAsked } from "@/lib/session-ended.ts";
import { useFrame } from "./frame.tsx";
import { Form, PasswordField, TextField } from "./form.tsx";
import { Window, WindowFoot } from "./window.tsx";

/**
 * Over the page when a press finds that the session has ended. The same person signs in again, what was typed is still on the page, and the same press
 * works. Somebody else goes to the login. When the person signed in from another tab, closing it is enough.
 */
export function SessionWindow({ onSignIn }: { onSignIn: Action<typeof signIn> }) {
  const t = useT("shell.sessionEnded");
  const open = useSignInAsked();
  return (
    <Window open={open} onOpenChange={(next) => { if (!next) stopAsking(); }} title={t("title")} description={t("text")} onlyAsks>
      <SignIn onSignIn={onSignIn} />
    </Window>
  );
}

function SignIn({ onSignIn }: { onSignIn: Action<typeof signIn> }) {
  const t = useT("shell.sessionEnded");
  const common = useT("common");
  const router = useRouter();
  const { userName } = useFrame();
  const send = useSender(onSignIn);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const enter = async () => {
    setTried(true);
    if (!password) return undefined;
    const answer = await send({ name: userName, password });
    if (answer.ok) {
      stopAsking();
      void reread(router);
    }
    return answer;
  };
  const elsewhere = () => location.assign(`/login?${new URLSearchParams({ to: location.pathname + location.search })}`);
  return (
    <Form onSend={enter} at={{ wrongCredentials: "session-password" }}>
      <TextField id="session-name" label={t("userName")} value={userName} onChange={() => {}} readOnly tabIndex={-1} autoComplete="username" className="bg-muted text-muted-foreground" />
      <PasswordField id="session-password" label={common("password.label")} value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? common("password.required") : undefined} />
      <WindowFoot send={common("action.signIn")}>
        <Button type="button" variant="link" className="px-0 sm:mr-auto" onClick={elsewhere}>{t("other")}</Button>
      </WindowFoot>
    </Form>
  );
}
