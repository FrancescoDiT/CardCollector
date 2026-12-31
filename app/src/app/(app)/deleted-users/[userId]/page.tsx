import { Later } from "@/components/app/later.tsx";
import { UnknownYet } from "@/features/deleted-users/index.ts";
import { OneUser } from "@/features/deleted-users/server.ts";
import { eraseUser, reactivateUser } from "../actions.ts";

export default async function DeletedUserPage({ params }: PageProps<"/deleted-users/[userId]">) {
  const { userId } = await params;
  return <Later key={userId} block={OneUser({ userId, onReactivate: reactivateUser, onErase: eraseUser })} fallback={<UnknownYet />} />;
}
