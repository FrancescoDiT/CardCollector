import { toast } from "sonner";
import type { signOut } from "@/contracts/accounts.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { sayRefused } from "./messages.ts";

/** Where the page of a person ends. An undo belongs to the data of this person, so no message stays, and the next page is loaded from the start: otherwise the memory of this one would survive. */
export function leaveTo(address: string) {
  toast.dismiss();
  location.assign(address);
}

/** For the menu of the person and for the account page: `const [signOut, leaving] = useSignOut(onSignOut)`. */
export function useSignOut(onSignOut: Action<typeof signOut>) {
  const send = useSender(onSignOut);
  return useOnce(async () => {
    const answer = await send({});
    if (answer.ok) leaveTo("/login");
    else sayRefused(answer.error);
  });
}
