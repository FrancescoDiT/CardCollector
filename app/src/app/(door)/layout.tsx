import type { ReactNode } from "react";
import { DoorFrame } from "@/features/accounts/index.ts";
import { settingsNow } from "@/server/look.ts";

/** Around the pages without a session. Who is signed in can open them too, to sign in as somebody else. */
export default async function AtTheDoor({ children }: { children: ReactNode }) {
  const { backdrop, palette, accentHue, cardHover, uiLang } = await settingsNow();
  return <DoorFrame look={{ backdrop, palette, accentHue, cardHover, uiLang }}>{children}</DoorFrame>;
}
