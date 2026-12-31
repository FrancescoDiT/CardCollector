"use client";
import { Trash2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Bone } from "@/components/app/bones.tsx";
import { Form, PasswordField } from "@/components/app/form.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { leaveTo } from "@/components/app/use-sign-out.ts";
import { Window, WindowFoot } from "@/components/app/window.tsx";
import { Button } from "@/components/ui/button";
import type { deleteAccount, profile, signIn } from "@/contracts/accounts.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { ExportButton } from "@/features/exports/index.ts";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { useSender, type Action } from "@/lib/calls.ts";

/** `button` is the block with the window. The administrator reads why there is none. */
export function DeletePanel({ button }: { button: ReactNode }) {
  const t = useT("accounts.delete");
  const sentence = useSentence();
  const { administrator } = useFrame();
  return (
    <Panel title={t("title")} bodyClassName="flex flex-wrap items-center justify-between gap-3 pt-1">
      <p className="text-sm text-muted-foreground">{administrator ? sentence({ code: "administratorStays", details: {} }) : t("text")}</p>
      {!administrator && button}
    </Panel>
  );
}
export const DeletionBones = () => <Bone className="h-8 w-40" />;

type Actions = { onDelete: Action<typeof deleteAccount>; onSignIn: Action<typeof signIn> };
type Kept = Pick<OutputOf<typeof profile>, "copies" | "collections" | "empty">;

export function DeleteAccount({ copies, collections, empty, ...actions }: Actions & Kept) {
  const t = useT("accounts.delete");
  const toKeep = useT("yourData")("beforeDeletion");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}><Trash2Icon />{t("title")}</Button>
      <Window open={open} onOpenChange={setOpen} title={t("question")} description={t("lost")} onlyAsks className="sm:max-w-md">
        <div className="text-sm">
          <p>{t("kept")}</p>
          <ul className="mt-1.5 list-disc pl-5">
            <li>{empty ? t("seeEmpty") : t("see", { copies, collections })}</li>
            <li>{t("back")}</li>
            <li>{t("erase")}</li>
          </ul>
        </div>
        {!empty && (
          <div className="text-sm">
            <p>{toKeep}</p>
            <div className="mt-2 flex flex-wrap gap-2"><ExportButton file="everything" /><ExportButton file="cards" nothing={copies === 0} /></div>
          </div>
        )}
        <DeleteForm {...actions} />
      </Window>
    </>
  );
}

function DeleteForm({ onDelete, onSignIn }: Actions) {
  const t = useT("accounts");
  const { userName } = useFrame();
  const remove = useSender(onDelete, { asksToSignIn: false });
  const enter = useSender(onSignIn);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const send = async () => {
    setTried(true);
    if (!password) return undefined;
    let answer = await remove({ password });
    if (!answer.ok && answer.error.code === "signedOut") {
      // Either only the session has ended, or the deletion was done and its answer got lost. The small window would say that the password of a closed account is wrong.
      const entered = await enter({ name: userName, password });
      if (!entered.ok && entered.error.code === "wrongCredentials") return void leaveTo("/login?closed=maybe");
      if (!entered.ok) return entered;
      answer = await remove({ password });
    }
    if (answer.ok) leaveTo("/login?closed=yes");
    return answer;
  };
  return (
    <Form onSend={send} at={{ wrongPassword: "delete-password", mustWait: "delete-password" }}>
      <PasswordField id="delete-password" label={t("password.current")} value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? t("password.currentRequired") : undefined} />
      <WindowFoot send={t("delete.title")} destructive />
    </Form>
  );
}
