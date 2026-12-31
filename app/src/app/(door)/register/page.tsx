import { Later } from "@/components/app/later.tsx";
import { RegisterBones, RegisterScreen } from "@/features/accounts/index.ts";
import { CARDS, Register } from "@/features/accounts/server.ts";
import { changeSettings, signIn } from "../../actions.ts";
import { register } from "./actions.ts";

export default function RegisterPage() {
  return (
    <RegisterScreen card={CARDS.at(-1)!}>
      <Later className="flex flex-col gap-5" block={Register({ onRegister: register, onSignIn: signIn, onSettings: changeSettings })} fallback={<RegisterBones />} />
    </RegisterScreen>
  );
}
