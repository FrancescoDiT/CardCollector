import "server-only";
import { list, registration } from "@/server/accounts/accounts.ts";
import { guestData, pageData } from "@/server/next.ts";
import { frame } from "@/server/settings/settings.ts";
import { AccountRows, type AccountActions } from "./account-rows.tsx";

/** Only for the administrator. For everybody else the list does not exist, and asking for it would make the whole page "not found". */
export async function Accounts(actions: AccountActions) {
  const { administrator } = await pageData((viewer) => frame(viewer, {}));
  if (!administrator) return null;
  const [{ open }, { accounts }] = await Promise.all([guestData(() => registration({})), pageData((viewer) => list(viewer, {}))]);
  return <AccountRows open={open} accounts={accounts} {...actions} />;
}
