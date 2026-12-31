import "server-only";
import { cache } from "react";
import type { deleteAccount, endSession, signIn } from "@/contracts/accounts.ts";
import type { Action } from "@/lib/calls.ts";
import { profile, sessions } from "@/server/accounts/accounts.ts";
import { pageData } from "@/server/next.ts";
import { DeleteAccount } from "./delete-account.tsx";
import { ProfileFacts } from "./profile.tsx";
import { SessionList } from "./sessions.tsx";

/** Two blocks of the page show it. */
const profileNow = cache(() => pageData((viewer) => profile(viewer, {})));

export async function Facts() {
  const { registeredAt, copies, collections } = await profileNow();
  return <ProfileFacts registeredAt={registeredAt} copies={copies} collections={collections} />;
}

export async function Sessions({ onEnd }: { onEnd: Action<typeof endSession> }) {
  return <SessionList {...await pageData((viewer) => sessions(viewer, {}))} onEnd={onEnd} />;
}

export async function Deletion(actions: { onDelete: Action<typeof deleteAccount>; onSignIn: Action<typeof signIn> }) {
  const { copies, collections, empty } = await profileNow();
  return <DeleteAccount copies={copies} collections={collections} empty={empty} {...actions} />;
}
