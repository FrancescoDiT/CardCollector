"use client";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { WordBone } from "@/components/app/bones.tsx";
import { Form, PasswordField, Refused, SendButton } from "@/components/app/form.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { useDayOf } from "@/components/app/moment.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { UserMark } from "@/components/app/user-mark.tsx";
import type { changeName, profile } from "@/contracts/accounts.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";
import { NameField, useNameProblem } from "./fields.tsx";

/** `facts` is the block with the day and the two numbers. */
export function Profile({ facts, onChange }: { facts: ReactNode; onChange: Action<typeof changeName> }) {
  const t = useT("accounts");
  const save = useT("common.action")("save");
  const { userName } = useFrame();
  const send = useSender(onChange);
  const problemOf = useNameProblem();
  const [draft, setDraft] = useState<string | null>(null); // null until it is being changed
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const name = draft ?? userName;
  const changed = name.trim() !== userName;
  const problem = problemOf(name);
  const rename = async () => {
    setTried(true);
    if (problem || !password) return undefined;
    const answer = await send({ name, password });
    if (answer.ok) {
      setDraft(null);
      setPassword("");
      setTried(false);
      toast.success(t("profile.saved"));
    }
    return answer;
  };
  return (
    <Panel title={t("profile.title")}>
      <div className="mb-5 flex items-center gap-4 border-b pb-4"><UserMark name={userName} size="lg" />{facts}</div>
      <Form onSend={rename} at={{ nameTaken: "account-name", wrongPassword: "account-password", mustWait: "account-password" }}>
        <NameField id="account-name" value={name} onChange={setDraft} error={tried ? problem : undefined} />
        {/* Asked again, so a browser left open is not enough to take the account. */}
        {changed && (
          <PasswordField id="account-password" label={t("password.current")} value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? t("password.currentRequired") : undefined} />
        )}
        <Refused />
        <SendButton off={!changed} className="self-start">{save}</SendButton>
      </Form>
    </Panel>
  );
}

function FactList({ values }: { values: readonly [since: ReactNode, copies: ReactNode, collections: ReactNode] }) {
  const t = useT("accounts.profile");
  return (
    <dl className="flex flex-wrap gap-x-7 gap-y-2">
      {(["since", "copies", "collections"] as const).map((name, i) => (
        <div key={name}>
          <dt className="text-xs text-muted-foreground">{t(name)}</dt>
          <dd className="mt-0.5 font-semibold">{values[i]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Of every game: the account does not follow the one chosen in the header. */
export function ProfileFacts({ registeredAt, copies, collections }: Pick<OutputOf<typeof profile>, "registeredAt" | "copies" | "collections">) {
  const { dayMedium, integer } = useFormat();
  return <FactList values={[dayMedium(useDayOf()(registeredAt)), integer(copies), integer(collections)]} />;
}

export const FactsBones = () => <FactList values={[<WordBone key="since" chars={11} />, <WordBone key="copies" chars={3} />, <WordBone key="collections" chars={2} />]} />;
