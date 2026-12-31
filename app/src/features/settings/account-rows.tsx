"use client";
// What the administrator has more than the others in the section of the account: the switch of the registration, the open accounts and the way to the closed ones.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/app/app-link.tsx";
import { RowBones } from "@/components/app/bones.tsx";
import { Form, PasswordField } from "@/components/app/form.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { useDayOf } from "@/components/app/moment.tsx";
import { Window, WindowFoot } from "@/components/app/window.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { close, list, setRegistration } from "@/contracts/accounts.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { UNSURE, useSender, type Action } from "@/lib/calls.ts";
import { reread } from "@/lib/reread.ts";
import { Row } from "./controls.tsx";

type Account = OutputOf<typeof list>["accounts"][number];
export type AccountActions = { onRegistration: Action<typeof setRegistration>; onClose: Action<typeof close> };

export function AccountRows({ open, accounts, onRegistration, onClose }: AccountActions & { open: boolean; accounts: readonly Account[] }) {
  const t = useT("settings.account");
  return (
    <div className="divide-y">
      <RegistrationRow open={open} onChange={onRegistration} />
      <AccountList accounts={accounts} onClose={onClose} />
      <Row name={t("deletedUsers")} hint={t("deletedUsersHint")}><AppLink href="/deleted-users" className={buttonVariants({ variant: "outline" })}>{t("openDeletedUsers")}</AppLink></Row>
    </div>
  );
}
export const AccountRowsBones = () => <RowBones rows={4} columns={2} />;

function RegistrationRow({ open, onChange }: { open: boolean; onChange: AccountActions["onRegistration"] }) {
  const t = useT("settings.account");
  const router = useRouter();
  const send = useSender(onChange);
  const [change, off] = useOnce(async () => {
    const answer = await send({ open: !open });
    if (!answer.ok) {
      sayRefused(answer.error);
      if (UNSURE.includes(answer.error.code)) void reread(router);
    }
    return answer;
  }, useBlock());
  const shown = off ? !open : open; // at once, before the page is drawn again
  return (
    <Row name={t("registration")} hint={t(shown ? "registrationOpen" : "registrationClosed")}>
      <Switch aria-label={t("registration")} checked={shown} aria-disabled={off || undefined} onCheckedChange={() => void change()} />
    </Row>
  );
}

function AccountList({ accounts, onClose }: { accounts: readonly Account[]; onClose: AccountActions["onClose"] }) {
  const t = useT("settings.account");
  const { dayLong } = useFormat();
  const dayOf = useDayOf();
  // Here and not in the row, which goes away with its account. The name stays while the window closes.
  const [asked, setAsked] = useState<{ account: Account; open: boolean } | null>(null);
  const leave = () => setAsked((was) => was && { ...was, open: false });
  const name = asked?.account.name ?? "";
  return (
    <div className="py-3.5">
      <h3 className="text-sm">{t("list")}</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{t("listHint")}</p>
      <ul className="mt-2 divide-y">
        {accounts.map((account) => (
          <li key={account.userId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 last:pb-0">
            <span className="min-w-0">
              <span className="block text-sm font-medium wrap-anywhere">{account.name}</span>
              <span className="block text-xs text-muted-foreground">{t(account.administrator ? "administrator" : "since", { day: dayLong(dayOf(account.registeredAt)) })}</span>
            </span>
            {!account.administrator && <Button variant="outline" size="sm" aria-label={t("closeOf", { name: account.name })} onClick={() => setAsked({ account, open: true })}>{t("close")}</Button>}
          </li>
        ))}
      </ul>
      <Window open={asked?.open ?? false} onOpenChange={leave} title={t("question", { name })} description={t("lost", { name })} onlyAsks className="sm:max-w-md">
        <p className="text-sm">{t("kept")}</p>
        {asked && <CloseForm account={asked.account} onClose={onClose} onEnd={leave} />}
      </Window>
    </div>
  );
}

function CloseForm({ account: { userId, name }, onClose, onEnd }: { account: Account; onClose: AccountActions["onClose"]; onEnd: () => void }) {
  const t = useT("settings.account");
  const words = useT("accounts.password");
  const send = useSender(onClose);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const close = async () => {
    setTried(true);
    if (!password) return undefined;
    const answer = await send({ userId, password });
    if (!answer.ok && answer.error.code !== "notFound") return answer;
    if (answer.ok) toast.success(t("closed", { name }));
    else sayRefused(answer.error); // closed meanwhile, and the page has already been drawn again without it
    onEnd();
    return undefined;
  };
  return (
    <Form onSend={close} at={{ wrongPassword: "close-password", mustWait: "close-password" }}>
      <PasswordField id="close-password" label={words("current")} value={password} onChange={setPassword} autoComplete="current-password" error={tried && !password ? words("currentRequired") : undefined} />
      <WindowFoot send={t("close")} destructive />
    </Form>
  );
}
