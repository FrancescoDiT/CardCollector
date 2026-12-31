"use client";
// What is around every signed in page: navigation, header, background, messages and the small window of a session that has ended.
import { EyeIcon, EyeOffIcon, PlusIcon } from "lucide-react";
import { useLayoutEffect, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { signIn, signOut } from "@/contracts/accounts.ts";
import { TextProvider } from "@/i18n/provider.tsx";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { useGame } from "@/lib/game.ts";
import { keepLook, showLook } from "@/lib/look.ts";
import { useSteadyClicks } from "@/lib/steady-clicks.ts";
import { cn } from "@/lib/utils.ts";
import { AppLink } from "./app-link.tsx";
import { Backdrop } from "./backdrop.tsx";
import { BrandName } from "./brand-name.tsx";
import { useFrame } from "./frame.tsx";
import { GameList, GameSwitch } from "./game-switch.tsx";
import { DockLinks, Links } from "./navigation.tsx";
import { OldPage } from "./old-page.tsx";
import { SessionWindow } from "./session-window.tsx";
import { useSave } from "./use-save.ts";
import { UserMenu } from "./user-menu.tsx";

type Doors = { onSignIn: Action<typeof signIn>; onSignOut: Action<typeof signOut> };
/** `search` is the button of the search of everything, `bell` has the notices. They come from the layout, because a component does not know the features. */
type Pieces = { search: ReactNode; bell: ReactNode; children: ReactNode };

/** Inside `FrameProvider`. A setting changes the page at once, before the server has it: the look on `html`, and the language here. */
export function Shell({ onSignIn, onSignOut, search, bell, children }: Doors & Pieces) {
  const { settings } = useFrame();
  useSteadyClicks();
  // Again with each frame: React writes on `html` what the server has drawn, which can be from before the last choice.
  useLayoutEffect(() => {
    showLook(settings);
    keepLook(settings);
  }, [settings]);
  return (
    <TextProvider language={settings.uiLang}>
      <TooltipProvider>
        <Backdrop look={settings} game={useGame()} />
        <Around onSignOut={onSignOut} search={search} bell={bell}>{children}</Around>
        <Messages />
        <OldPage />
        <SessionWindow onSignIn={onSignIn} />
      </TooltipProvider>
    </TextProvider>
  );
}

function Around({ onSignOut, search, bell, children }: Pick<Doors, "onSignOut"> & Pieces) {
  const { settings: { nav } } = useFrame();
  return (
    <div className={cn("min-h-svh", nav === "sidebar" && "md:grid md:grid-cols-[4rem_1fr] xl:grid-cols-[14.5rem_1fr]")}>
      {nav === "sidebar" && (
        <aside className="sticky top-0 z-30 hidden h-svh flex-col overflow-y-auto border-r bg-sidebar px-3 py-4 md:flex">
          <div className="flex pb-5 max-xl:justify-center xl:px-1.5 xl:pb-6"><Brand words="max-xl:sr-only" /></div>
          <GameList />
          <hr className="my-4" />
          <Links place="sidebar" />
        </aside>
      )}
      <div className="relative z-10 flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-[90rem] items-center gap-[min(1rem,3vw)] px-4 sm:px-6">
            <div className={cn(nav === "sidebar" && "md:hidden")}><Brand words={nav === "dock" ? undefined : "sr-only"} /></div>
            {nav === "top" && <div className="hidden md:block"><Links place="top" /></div>}
            {nav === "dock" && <GameSwitch short className="hidden md:inline-flex" />}
            <Tools onSignOut={onSignOut} search={search} bell={bell} />
          </div>
          {nav === "top" && <div className="mx-auto hidden max-w-[90rem] px-4 pb-2 sm:px-6 md:block"><GameSwitch /></div>}
          <div className="px-4 pb-2 sm:px-6 md:hidden"><GameSwitch short className="flex w-full" /></div>
        </header>
        {/* A page ends with room for a message, or its last row would stay under it. */}
        <main className={cn("mx-auto w-full max-w-[90rem] flex-1 px-4 pt-6 pb-44 sm:px-6 md:pb-28", nav === "dock" && "md:pb-32")}>{children}</main>
      </div>
      {nav === "dock" && <DockLinks />}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-sidebar px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"><Links place="phone" /></div>
    </div>
  );
}

const Brand = ({ words }: { words?: string }) => (
  <AppLink href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"><BrandName words={words} /></AppLink>
);

/** The buttons of the header. */
function Tools({ onSignOut, search, bell }: Pick<Doors, "onSignOut"> & Omit<Pieces, "children">) {
  const t = useT("common.values");
  const add = useT("common.nav")("add");
  const { settings: { hideValues: hidden } } = useFrame();
  const save = useSave();
  const label = t(hidden ? "show" : "hide");
  return (
    <div className="ml-auto flex items-center gap-1.5">
      {search}
      <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={() => void save({ hideValues: !hidden })}>{hidden ? <EyeOffIcon /> : <EyeIcon />}</Button>
      {bell}
      <AppLink href="/cards/add" className={buttonVariants({ size: "sm" })}><PlusIcon /><span className="sr-only sm:not-sr-only">{add}</span></AppLink>
      <UserMenu onSignOut={onSignOut} />
    </div>
  );
}

/** Over the dock, and on a phone over its bar. */
function Messages() {
  const t = useT("shell");
  const { settings: { nav } } = useFrame();
  return (
    <Toaster
      containerAriaLabel={t("messages")}
      toastOptions={{ closeButtonAriaLabel: t("closeMessage") }}
      offset={{ bottom: nav === "dock" ? "5.75rem" : "1.5rem" }}
      mobileOffset={{ bottom: "4.25rem" }}
    />
  );
}
