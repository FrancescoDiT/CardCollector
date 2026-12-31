import { toast } from "sonner";
import { textsIn } from "@/i18n/texts.ts";
import { copyText } from "@/lib/copy-text.ts";
import { languageHere } from "./messages.ts";

/**
 * Copies a text that was asked for with a press and has just arrived, and says it: `await copyArrived("missing", text, { done: "5 copied", fields: "…" })`.
 * Some browsers copy only during a press, and by now it has ended. Then the message has a button, which is another press.
 */
export async function copyArrived(id: string, text: string, { done, fields }: { done: string; fields: string }) {
  const t = textsIn(languageHere(), "common.copy");
  const said = () => toast.success(done, { id, description: fields, duration: undefined, closeButton: undefined, action: null });
  if (await copyText(text)) return void said();
  const again = async () => ((await copyText(text)) ? said() : toast.error(t("failed"), { id, action: null }));
  toast(t("ready"), { id, duration: Infinity, closeButton: true, action: { label: t("now"), onClick: (event) => { event.preventDefault(); void again(); } } });
}
