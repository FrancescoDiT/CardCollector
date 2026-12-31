"use client";
import { SearchIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { useFrame } from "@/components/app/frame.tsx";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { useT } from "@/i18n/use-t.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { cn } from "@/lib/utils.ts";
import { SearchPanel } from "./search-panel.tsx";

const never = () => () => {};
const useIsApple = () => useSyncExternalStore(never, () => /Mac|iPhone|iPad/.test(navigator.platform), () => true);

/** An open window or side panel. One that is closing does not count. */
const OPEN_WINDOW = "[data-slot=dialog-content][data-open], [data-slot=sheet-content][data-open]";
/** Places where a letter already does something. */
const TYPING = "input, textarea, select, [contenteditable=true], [role=menu], [role=listbox]";

/** The search button of the header, with the search of everything behind it. Command K or Control K opens and closes it, and the slash opens it. */
export function SearchButton() {
  const t = useT("search");
  const apple = useIsApple();
  const { settings: { nav } } = useFrame();
  const roomy = nav !== "top"; // the bar with every page in a row has no room for more than the icon
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey) return;
    const control = event.metaKey || event.ctrlKey;
    const combination = control && !event.shiftKey && event.key.toLowerCase() === "k";
    // Shift can be down: on an Italian keyboard the slash is Shift and 7.
    const slash = !control && event.key === "/" && !(event.target as Element).closest(TYPING);
    if (!combination && !slash) return;
    event.preventDefault();
    if (event.repeat) return;
    if (open) setOpen(false);
    else if (!document.querySelector(OPEN_WINDOW)) setOpen(true);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    const goneBack = () => setOpen(false); // it would stay over another page
    addEventListener("keydown", listen);
    addEventListener("popstate", goneBack);
    return () => {
      removeEventListener("keydown", listen);
      removeEventListener("popstate", goneBack);
    };
  }, []);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={t("title")}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        title={t("title")}
        onClick={() => setOpen(true)}
        className={cn("max-lg:size-7 max-lg:px-0", roomy ? "lg:bg-card lg:pr-1.5 lg:text-muted-foreground" : "size-7 px-0")}
      >
        <SearchIcon />
        {roomy && (
          <>
            <span className="hidden font-normal lg:inline lg:pr-6">{t("button")}</span>
            {/* Drawn by the style, because they are not a part of the button's name. `aria-keyshortcuts` says them. */}
            <Kbd aria-hidden data-keys={apple ? "⌘K" : "Ctrl K"} className="hidden before:content-[attr(data-keys)] lg:inline-flex" />
          </>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          ref={panel}
          showCloseButton={false}
          initialFocus={() => (pressedWithFinger() ? panel.current : field.current)}
          className="top-4 translate-y-0 overflow-hidden p-0 sm:top-[12vh] sm:max-w-xl"
        >
          <SearchPanel field={field} shown={open} close={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
