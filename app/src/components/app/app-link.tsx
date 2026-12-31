"use client";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { useGame, withGame } from "@/lib/game.ts";

/** Every link to a page of the app, in place of the one of Next.js: it carries the chosen game, and is marked from the press until its page is there. */
export function AppLink({ href, children, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return (
    <Link href={withGame(href, useGame())} {...props}>
      {children}
      <Pressed />
    </Link>
  );
}
/** globals.css and the navigation look for it. */
const Pressed = () => (useLinkStatus().pending ? <span hidden data-pressed /> : null);
