"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { useUpdated } from "@/lib/build.ts";
import { loadAgain } from "@/lib/reread.ts";

const ID = "old-page";

/** Once the app was updated: one sentence with a button, over everything, also over a window. The page never loads itself, because what was typed would be lost. */
export function OldPage() {
  const updated = useUpdated();
  const t = useT("common.action");
  const sentence = useSentence();
  useEffect(() => {
    if (!updated) return;
    const show = (code: string) =>
      void toast.warning(sentence({ code }), { id: ID, duration: Infinity, dismissible: false, action: { label: t("loadAgain"), onClick: press } });
    const press = async (event: { preventDefault: () => void }) => {
      event.preventDefault(); // the message stays until the new page is there
      const there = await loadAgain();
      if (there === "noAnswer") show(there);
    };
    show("oldPage");
  }, [updated, sentence, t]);
  return null;
}
