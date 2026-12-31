import { Later } from "@/components/app/later.tsx";
import { AccountScreen, DeletionBones, FactsBones, SessionsBones } from "@/features/accounts/index.ts";
import { Deletion, Facts, Sessions } from "@/features/accounts/server.ts";
import { signIn, signOut } from "../../actions.ts";
import { changeName, changePassword, deleteAccount, endSession } from "./actions.ts";

export default function AccountPage() {
  return (
    <AccountScreen
      facts={<Later block={Facts()} fallback={<FactsBones />} />}
      sessions={<Later block={Sessions({ onEnd: endSession })} fallback={<SessionsBones />} />}
      deletion={<Later block={Deletion({ onDelete: deleteAccount, onSignIn: signIn })} fallback={<DeletionBones />} />}
      onName={changeName}
      onPassword={changePassword}
      onSignIn={signIn}
      onSignOut={signOut}
    />
  );
}
