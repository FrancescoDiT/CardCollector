"use client";
// The windows of the app. A window with something to fill in is `Window` with a `Form` inside, and one that only asks is `Question`.
import { XIcon } from "lucide-react";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/i18n/use-t.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { cn } from "@/lib/utils.ts";
import { Form, Refused, SendButton, type Sent } from "./form.tsx";

type Opens = { open: boolean; onOpenChange: (open: boolean) => void };

/**
 * It closes with its buttons or with Escape. A click outside does nothing, because what was written would be lost. One that asks only for the password
 * closes with it too (`onlyAsks`). The keyboard goes to the first field, or to `first`, and after a finger to the window itself: the keyboard of the phone
 * would cover half of it. What is inside is new each time that it opens.
 */
export function Window({ open, onOpenChange, title, description, first, onlyAsks = false, className, children }: Opens & {
  title: ReactNode;
  description?: ReactNode;
  first?: RefObject<HTMLElement | null>;
  onlyAsks?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = useT("common.action");
  const panel = useRef<HTMLDivElement>(null);
  return (
    // Not `disablePointerDismissal`: with it a click outside takes the focus to the page behind.
    <Dialog open={open} onOpenChange={(next, { reason }) => { if (onlyAsks || reason !== "outside-press") onOpenChange(next); }}>
      <DialogContent
        ref={panel}
        showCloseButton={false}
        initialFocus={() => (pressedWithFinger() ? panel.current : (first?.current ?? true))}
        className={cn("max-h-[calc(100svh-2rem)] overflow-y-auto overscroll-contain", className)}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="leading-snug wrap-anywhere">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        {/* After the rest, so Tab starts from the first field. */}
        <DialogClose render={<Button variant="ghost" size="icon-sm" className="absolute top-3 right-3" aria-label={t("close")} title={t("close")} />}><XIcon /></DialogClose>
      </DialogContent>
    </Dialog>
  );
}

/** The end of a `Form` in a window: why it was refused, then the buttons. `off` for a limit that is reached. */
export function WindowFoot({ send, off, destructive, children }: { send: ReactNode; off?: boolean; destructive?: boolean; children?: ReactNode }) {
  const t = useT("common.action");
  return (
    <>
      <Refused />
      <DialogFooter>
        {children}
        <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
        <SendButton off={off} destructive={destructive}>{send}</SendButton>
      </DialogFooter>
    </>
  );
}

type Asked = {
  title: string;
  text: ReactNode;
  /** What the button does, "Delete the collection", never "OK". */
  yes: string;
  /** What the button that goes back says, when "Cancel" is not clear beside the other one. */
  no?: string;
  /** The answer of the change, `() => remove({ placeId })`. After a yes the window closes, after a refusal it stays with the sentence. */
  onYes: () => Promise<Sent>;
  destructive?: boolean;
  children?: ReactNode;
};
/** A question before what has no undo, or what changes many things. It opens on the button that goes back, and closes also with a click outside. Over another window it covers it. */
export function Question({ open, onOpenChange, ...now }: Opens & Asked) {
  const t = useT("common.action");
  const back = useRef<HTMLButtonElement>(null);
  // After the yes what it asked about can be gone. While it goes away it keeps its words.
  const [asked, setAsked] = useState(now);
  if (open && (asked.title !== now.title || asked.text !== now.text || asked.children !== now.children)) setAsked(now);
  const { title, text, yes, no = t("cancel"), destructive, children } = open ? now : asked;
  const send = async () => {
    const answer = await now.onYes();
    if (answer?.ok) onOpenChange(false);
    return answer;
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent role="alertdialog" showCloseButton={false} initialFocus={back} className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="leading-snug wrap-anywhere">{title}</DialogTitle>
          <DialogDescription className="wrap-anywhere">{text}</DialogDescription>
        </DialogHeader>
        <Form onSend={send} className="contents">
          {children}
          <Refused />
          <DialogFooter>
            <DialogClose ref={back} render={<Button variant="outline" />}>{no}</DialogClose>
            <SendButton destructive={destructive}>{yes}</SendButton>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
