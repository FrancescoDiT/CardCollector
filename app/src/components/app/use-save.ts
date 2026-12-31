import { toast } from "sonner";
import type { Settings } from "@/contracts/settings.ts";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { UNSURE } from "@/lib/calls.ts";
import { useFrame } from "./frame.tsx";
import { sayRefused } from "./messages.ts";

/** For the control of a setting: `const save = useSave()`, then `save({ mode: "dark" })`. The app has it at once. When it is refused the control goes back, and a message says why. */
export function useSave() {
  const { change } = useFrame();
  const t = useT("settings");
  const sentence = useSentence();
  return async (settings: Partial<Settings>) => {
    const answer = await change(settings);
    if (answer.ok) return;
    const { error } = answer;
    // Without a sure answer nobody knows whether it was saved, and the sentence of the code says only that.
    if ([...UNSURE, "signedOut", "oldPage"].includes(error.code)) sayRefused(error);
    else toast.error(t("notSaved", { why: sentence(error) }));
  };
}
