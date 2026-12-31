import { WordBone } from "@/components/app/bones.tsx";
import { Later } from "@/components/app/later.tsx";
import { LoginScreen } from "@/features/accounts/index.ts";
import { CARDS, ToRegister } from "@/features/accounts/server.ts";
import { signIn } from "../../actions.ts";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { closed } = await searchParams;
  return (
    <LoginScreen
      cards={CARDS}
      closed={closed === "yes" || closed === "maybe" ? closed : null}
      registration={<Later block={ToRegister()} fallback={<WordBone chars={24} />} />}
      onSignIn={signIn}
    />
  );
}
