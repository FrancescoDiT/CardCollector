import "server-only";
import * as deletedUsers from "@/server/deleted-users/deleted-users.ts";
import { pageData } from "@/server/next.ts";
import type { UserActions } from "./user-actions.tsx";
import { UserScreen } from "./user-screen.tsx";
import { UsersScreen } from "./users-screen.tsx";

// Each one is a whole page and not a part of it, because for everybody else than the administrator nothing here exists, not even the title.
export async function Users() {
  return <UsersScreen {...(await pageData((viewer) => deletedUsers.list(viewer, {})))} />;
}

export async function OneUser({ userId, ...actions }: UserActions & { userId: string }) {
  return <UserScreen user={await pageData((viewer) => deletedUsers.user(viewer, { userId }))} {...actions} />;
}
