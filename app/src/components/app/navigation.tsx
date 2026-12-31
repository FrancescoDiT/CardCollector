"use client";
// The same pages (pages.ts) in the sidebar, in the top bar, in the dock and in the bar of a phone.
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import { useT } from "@/i18n/use-t.ts";
import { useGame, withGame } from "@/lib/game.ts";
import { useLastList } from "@/lib/last-list.ts";
import { useIsDark } from "@/lib/use-is-dark.ts";
import { cn } from "@/lib/utils.ts";
import { AppLink } from "./app-link.tsx";
import { useFrame } from "./frame.tsx";
import { Fails } from "./later.tsx";
import { isCurrent, PAGES } from "./pages.ts";

const Dock = dynamic(() => import("@/components/bits/Dock"));

const PLACES = {
  sidebar: { bar: "flex-col", link: "max-xl:justify-center max-xl:px-0", name: "max-xl:sr-only" },
  top: { bar: "items-center", link: "max-2xl:w-10 max-2xl:justify-center max-2xl:px-0", name: "max-2xl:sr-only" },
  phone: { bar: "w-full items-center justify-around", link: "w-10 justify-center px-0", name: "sr-only" },
};

/** Where there is no room for the names there are only the icons, and the name appears under the mouse. */
export function Links({ place }: { place: keyof typeof PLACES }) {
  const t = useT("common.nav");
  const path = usePathname();
  const lastList = useLastList();
  const { bar, link, name: words } = PLACES[place];
  return (
    <nav aria-label={useT("shell")("pages")} className={cn("flex gap-0.5", bar)}>
      {PAGES.filter(({ phone }) => phone || place !== "phone").map(({ href, name, icon: Icon }) => (
        <AppLink
          key={href}
          href={href === "/cards" ? lastList : href}
          title={t(name)}
          aria-current={isCurrent(href, path) ? "page" : undefined}
          className={cn(
            "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-sidebar-foreground/75 transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50 has-data-pressed:bg-sidebar-accent has-data-pressed:text-sidebar-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-foreground",
            link,
          )}
        >
          <Icon aria-hidden className="size-4 shrink-0" />
          <span className={words}>{t(name)}</span>
        </AppLink>
      ))}
    </nav>
  );
}

/** The dock has colours of its own. These follow the palette and the accent. */
const DOCK_COLORS = {
  "--dock-panel": "color-mix(in oklch, var(--popover) 82%, transparent)",
  "--dock-panel-edge": "var(--border)",
  "--dock-tile": "var(--secondary)",
  "--dock-tile-edge": "var(--border)",
  "--dock-ink": "var(--foreground)",
  "--dock-label": "var(--popover)",
  "--dock-label-ink": "var(--popover-foreground)",
  "--dock-dot": "var(--primary)",
} as CSSProperties;
const DOCK_ROUNDNESS = { square: 0.1, soft: 0.5, round: 1 };

export function DockLinks() {
  const t = useT("common.nav");
  const router = useRouter();
  const path = usePathname();
  const game = useGame();
  const lastList = useLastList();
  const dark = useIsDark();
  const { settings: { radius } } = useFrame();
  return (
    <nav aria-label={useT("shell")("pages")} className="fixed inset-x-0 bottom-3 z-40 hidden justify-center md:flex">
      {/* After an update of the app its file can be gone, and without the links nobody could leave the page. */}
      <Fails failed={() => <div className="rounded-xl border bg-popover p-1.5"><Links place="phone" /></div>}>
        <Dock
          theme={dark ? "dark" : "light"}
          baseItemSize={44}
          magnification={62}
          panelHeight={60}
          accentColor="var(--ring)"
          roundness={DOCK_ROUNDNESS[radius]}
          style={DOCK_COLORS}
          items={PAGES.map(({ href, name, icon: Icon }) => ({
            icon: <Icon className="size-5" />,
            label: t(name),
            active: isCurrent(href, path),
            onClick: () => router.push(withGame(href === "/cards" ? lastList : href, game)),
          }))}
        />
      </Fails>
    </nav>
  );
}
