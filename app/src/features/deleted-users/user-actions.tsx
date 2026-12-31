"use client";
// The only three things that the page of a closed account can do. None of them changes a card, a collection or a movement.
import { DownloadIcon, FileJsonIcon, FileSpreadsheetIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Form, PasswordField } from "@/components/app/form.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Question, Window, WindowFoot } from "@/components/app/window.tsx";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { OutputOf } from "@/contracts/core.ts";
import { exportAll, exportCards, type erase, type reactivate, type user } from "@/contracts/deleted-users.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { saveFile, useSender, type Action } from "@/lib/calls.ts";
import { useLeave } from "./parts.tsx";

export type User = OutputOf<typeof user>;
export type UserActions = { onReactivate: Action<typeof reactivate>; onErase: Action<typeof erase> };

/** One file at a time: the server refuses the second one of the same person. */
export function ExportMenu({ userId, noCards }: { userId: string; noCards: boolean }) {
  const t = useT("deletedUsers.export");
  const { gone } = useLeave();
  const [save, arriving] = useOnce(async (contract: typeof exportAll | typeof exportCards) => {
    const answer = await saveFile(contract, { userId });
    if (!answer.ok) (answer.error.code === "notFound" ? gone : () => sayRefused(answer.error))();
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" aria-busy={arriving || undefined} />}><DownloadIcon />{t("open")}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem className="gap-2.5 py-1.5" disabled={arriving} onClick={() => void save(exportAll)}><FileJsonIcon />{t("everything")}</DropdownMenuItem>
        <DropdownMenuItem className="gap-2.5 py-1.5" disabled={arriving || noCards} onClick={() => void save(exportCards)}><FileSpreadsheetIcon />{t("cards")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ReactivateButton({ user: { userId, name }, onReactivate }: { user: User } & Pick<UserActions, "onReactivate">) {
  const t = useT("deletedUsers.reactivate");
  const [open, setOpen] = useState(false);
  const { done, gone } = useLeave();
  const send = useSender(onReactivate);
  const giveBack = async () => {
    const answer = await send({ userId });
    if (answer.ok) done(t("done", { name }));
    else if (answer.error.code === "notFound") gone();
    return answer;
  };
  return (
    <>
      <Button variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}><RotateCcwIcon />{t("open")}</Button>
      <Question open={open} onOpenChange={setOpen} title={t("question", { name })} text={t("text", { name })} yes={t("open")} onYes={giveBack} />
    </>
  );
}

export function EraseButton({ user, onErase }: { user: User } & Pick<UserActions, "onErase">) {
  const t = useT("deletedUsers.erase");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="destructive" aria-haspopup="dialog" onClick={() => setOpen(true)}><Trash2Icon />{t("open")}</Button>
      <Window open={open} onOpenChange={setOpen} title={t("question", { name: user.name })} description={t("lost", { copies: user.copies })} onlyAsks className="sm:max-w-md">
        <p className="text-sm">{t("kept")}</p>
        <EraseForm user={user} onErase={onErase} />
      </Window>
    </>
  );
}

/** New each time that the window opens, so the password is typed every time. */
function EraseForm({ user: { userId, name }, onErase }: { user: User } & Pick<UserActions, "onErase">) {
  const t = useT("deletedUsers.erase");
  const words = useT("common.password");
  const { done, gone } = useLeave();
  const send = useSender(onErase);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const erase = async () => {
    setTried(true);
    if (!password) return undefined;
    const answer = await send({ userId, password });
    if (answer.ok) done(t("done", { name }));
    else if (answer.error.code === "notFound") gone();
    return answer;
  };
  return (
    <Form onSend={erase} at={{ wrongPassword: "erase-password", mustWait: "erase-password" }}>
      <PasswordField id="erase-password" label={t("password")} value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? words("required") : undefined} />
      <WindowFoot send={t("open")} destructive />
    </Form>
  );
}
