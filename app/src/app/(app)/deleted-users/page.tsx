import { Later } from "@/components/app/later.tsx";
import { UnknownYet } from "@/features/deleted-users/index.ts";
import { Users } from "@/features/deleted-users/server.ts";

export default function DeletedUsersPage() {
  return <Later block={Users()} fallback={<UnknownYet />} />;
}
