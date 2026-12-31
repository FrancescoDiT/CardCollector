"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Form, PasswordField, Refused, SendButton } from "@/components/app/form.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Panel } from "@/components/app/panel.tsx";
import type { changePassword, signIn } from "@/contracts/accounts.ts";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { UNSURE, useSender, type Action } from "@/lib/calls.ts";
import { askToSignIn } from "@/lib/session-ended.ts";
import { NewPasswordField, useNewPasswordProblem } from "./fields.tsx";

type Actions = { onChange: Action<typeof changePassword>; onSignIn: Action<typeof signIn> };

/**
 * Changes the password, also when the answer gets lost. The change ends the session of this browser and opens a new one, so after a lost answer the next
 * press finds that the session has ended, or that the current password is wrong. The new password says which one is true: when it opens the account, it
 * was changed.
 */
function useChange({ onChange, onSignIn }: Actions) {
  const { userName } = useFrame();
  const change = useSender(onChange, { asksToSignIn: false });
  const enter = useSender(onSignIn);
  const unsure = useRef(false);
  return async (current: string, next: string) => {
    const answer = await change({ current, next });
    const code = answer.ok ? null : answer.error.code;
    const lost = unsure.current;
    unsure.current = code !== null && UNSURE.includes(code);
    if (code !== "signedOut" && !(code === "wrongPassword" && lost)) return answer;
    const entered = await enter({ name: userName, password: next });
    if (entered.ok) return entered;
    if (entered.error.code !== "wrongCredentials") {
      unsure.current = true;
      return entered; // nobody knows yet, so the next press asks both again
    }
    if (code === "signedOut") askToSignIn();
    return answer;
  };
}

export function ChangePassword(actions: Actions) {
  const t = useT("accounts");
  const sentence = useSentence();
  const { userName } = useFrame();
  const change = useChange(actions);
  const problemOf = useNewPasswordProblem();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [tried, setTried] = useState(false);
  const problem = problemOf(next, userName) ?? (next === current ? sentence({ code: "passwordRefused", details: { reason: "same" } }) : undefined);
  const send = async () => {
    setTried(true);
    if (!current || problem) return undefined;
    const answer = await change(current, next);
    if (answer.ok) {
      setCurrent("");
      setNext("");
      setTried(false);
      toast.success(t("changePassword.done"));
    }
    return answer;
  };
  return (
    <Panel title={t("changePassword.title")}>
      <Form onSend={send} at={{ wrongPassword: "password-current", mustWait: "password-current", passwordRefused: "password-next" }}>
        {/* For a password manager, which has to know whose password it is. */}
        <input type="text" autoComplete="username" value={userName} readOnly hidden />
        <PasswordField id="password-current" label={t("password.current")} value={current} onChange={setCurrent} autoComplete="current-password" error={tried && !current ? t("password.currentRequired") : undefined} />
        <NewPasswordField id="password-next" label={t("password.next")} value={next} onChange={setNext} error={tried ? problem : undefined} />
        <Refused />
        <SendButton className="self-start">{t("changePassword.send")}</SendButton>
      </Form>
    </Panel>
  );
}
