"use client";
import { LogOutIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { signOut } from "@/contracts/accounts.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { useIsMobile } from "@/lib/use-mobile.ts";
import { AppLink } from "./app-link.tsx";
import { useFrame } from "./frame.tsx";
import { MENU, PAGES, type Entry } from "./pages.ts";
import { useSignOut } from "./use-sign-out.ts";
import { UserMark } from "./user-mark.tsx";

const NOT_ON_PHONE = PAGES.filter((page) => !page.phone && !MENU.includes(page));

/** The account, the settings and the sign out, and on a phone the pages that have no room in its bar. */
export function UserMenu({ onSignOut }: { onSignOut: Action<typeof signOut> }) {
  const t = useT("common.nav");
  const shell = useT("shell");
  const { userName, administrator } = useFrame();
  const phone = useIsMobile();
  const [leave, leaving] = useSignOut(onSignOut);
  const link = ({ href, name, icon: Icon }: Entry) => (
    <DropdownMenuItem key={href} className="gap-2.5 py-1.5" render={<AppLink href={href} />}><Icon />{t(name)}</DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="rounded-full" aria-label={shell("menuOf", { name: userName })} title={userName} />}>
        <UserMark name={userName} size="sm" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2.5 py-1.5">
            <UserMark name={userName} />
            <span className="min-w-0 truncate text-sm text-foreground">{userName}</span>
          </DropdownMenuLabel>
          {MENU.filter((page) => administrator || !page.administrator).map(link)}
        </DropdownMenuGroup>
        {phone && <><DropdownMenuSeparator />{NOT_ON_PHONE.map(link)}</>}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="gap-2.5 py-1.5" aria-disabled={leaving || undefined} onClick={() => void leave()}><LogOutIcon />{shell("signOut")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
