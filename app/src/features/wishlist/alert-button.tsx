"use client";
import { BellIcon, BellOffIcon, BellRingIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/use-t.ts";
import { isOn, type State } from "./alert-state.ts";
import { AlertWindow } from "./alert-window.tsx";
import type { AlertDoors } from "./doors.ts";

/** In the page of a card: makes or changes the price alert of the version on the screen. `alert` is null when it has none. */
export function AlertButton({ printingId, variantId, alert, doors }: { printingId: string; variantId: string; alert: State | null; doors: AlertDoors }) {
  const t = useT("wishlist.button");
  const [open, setOpen] = useState(false);
  const Icon = alert === null ? BellIcon : isOn(alert) ? BellRingIcon : BellOffIcon;
  return (
    <>
      <Button variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon />{t(alert ?? "none")}</Button>
      <AlertWindow printingId={printingId} variantId={variantId} open={open} onOpenChange={setOpen} doors={doors} />
    </>
  );
}
