"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import type { InputOf } from "@/contracts/core.ts";
import type { add as adding } from "@/contracts/wishes.ts";
import { useT } from "@/i18n/use-t.ts";
import { useSender } from "@/lib/calls.ts";
import type { WishDoors } from "./doors.ts";
import type { Wish } from "./wish-name.ts";
import { EditWishWindow } from "./wish-window.tsx";

type Editing = { open: boolean; wishId: string; wish?: Wish };

/**
 * What can be done with a wish, with its messages: the same in the wishlist, in the page of a card and in the list of a set. `window` goes in the page once.
 * `add` and `remove` are for one card, so they say its name: `wishes.add({ printingId, variantId, collectionId }, name)`.
 */
export function useWishes(doors: WishDoors) {
  const t = useT("wishlist.wish");
  const words = useT("common.action");
  const sendAdd = useSender(doors.onAdd);
  const sendMore = useSender(doors.onOneMore);
  const sendRemove = useSender(doors.onRemove);
  const [editing, setEditing] = useState<Editing | null>(null);
  const edit = (wishId: string, wish?: Wish) => setEditing({ open: true, wishId, wish });

  // "Edit" in a message opens a window of this page, so the message leaves with the page.
  const shown = useRef<string[]>([]);
  useEffect(() => {
    const messages = shown.current;
    return () => messages.forEach((id) => toast.dismiss(id));
  }, []);
  const say = (text: string, changeId: string, wishId: string) =>
    shown.current.push(sayWithUndo(text, changeId, undefined, { label: words("edit"), onClick: () => edit(wishId) }));

  return {
    edit,
    add: async (wish: InputOf<typeof adding>, name: string) => {
      const answer = await sendAdd(wish);
      if (answer.ok) say(t("added", { n: 1, name }), answer.changeId!, answer.data.wishIds[0]!);
      else sayRefused(answer.error);
      return answer;
    },
    /** One more wish with the same data. */
    oneMore: async ({ wishId, printing }: Wish) => {
      const answer = await sendMore({ wishId });
      if (answer.ok) say(t("copied", { name: printing.name.text }), answer.changeId!, answer.data.wishId);
      else sayRefused(answer.error);
      return answer;
    },
    remove: async (wishIds: string[], name: string) => {
      const answer = await sendRemove({ wishIds });
      if (answer.ok) sayWithUndo(t("removed", { n: answer.data.removed, name }), answer.changeId!);
      else sayRefused(answer.error);
      return answer;
    },
    window: editing && <EditWishWindow {...editing} onOpenChange={(open) => setEditing({ ...editing, open })} onChange={doors.onChange} />,
  };
}
export type Wishes = ReturnType<typeof useWishes>;
