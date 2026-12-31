"use client";
import { LogOutIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Page, PageHeader, Panel } from "@/components/app/panel.tsx";
import { useSignOut } from "@/components/app/use-sign-out.ts";
import { Button } from "@/components/ui/button";
import type { changeName, changePassword, signIn, signOut } from "@/contracts/accounts.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { ChangePassword } from "./change-password.tsx";
import { DeletePanel } from "./delete-account.tsx";
import { Profile } from "./profile.tsx";

type Actions = { onName: Action<typeof changeName>; onPassword: Action<typeof changePassword>; onSignIn: Action<typeof signIn>; onSignOut: Action<typeof signOut> };
/** The parts that the server draws. */
type Blocks = { facts: ReactNode; sessions: ReactNode; deletion: ReactNode };

export function AccountScreen({ facts, sessions, deletion, onName, onPassword, onSignIn, onSignOut }: Actions & Blocks) {
  const t = useT("common.nav");
  const devices = useT("accounts.sessions");
  const shell = useT("shell");
  const [signOut, leaving] = useSignOut(onSignOut);
  return (
    <Page>
      <PageHeader title={t("account")}><Button variant="outline" aria-disabled={leaving || undefined} onClick={() => void signOut()}><LogOutIcon />{shell("signOut")}</Button></PageHeader>
      <div className="grid items-start gap-(--space-gap) lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-(--space-gap)">
          <Profile facts={facts} onChange={onName} />
          <Panel title={devices("title")}>{sessions}</Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-(--space-gap)">
          <ChangePassword onChange={onPassword} onSignIn={onSignIn} />
          <DeletePanel button={deletion} />
        </div>
      </div>
    </Page>
  );
}
