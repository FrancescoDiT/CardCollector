import type { ReactNode } from "react";
import { FrameProvider } from "@/components/app/frame.tsx";
import { Shell } from "@/components/app/shell.tsx";
import { Bell } from "@/features/notices/index.ts";
import { SearchButton } from "@/features/search/index.ts";
import { pageData } from "@/server/next.ts";
import { frame } from "@/server/settings/settings.ts";
import { changeSettings, signIn, signOut } from "../actions.ts";

/** Around every page of who is signed in. */
export default async function SignedIn({ children }: { children: ReactNode }) {
  return (
    <FrameProvider frame={await pageData((viewer) => frame(viewer, {}))} save={changeSettings}>
      <Shell onSignIn={signIn} onSignOut={signOut} search={<SearchButton />} bell={<Bell />}>{children}</Shell>
    </FrameProvider>
  );
}
