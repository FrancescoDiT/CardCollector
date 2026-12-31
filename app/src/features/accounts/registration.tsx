import "server-only";
import { registration } from "@/server/accounts/accounts.ts";
import { DOOR } from "@/server/images/door.ts";
import { guestData } from "@/server/next.ts";
import { RegisterLink } from "./login-screen.tsx";
import { RegisterForm, type RegisterActions } from "./register-screen.tsx";

/** The nine cards of the login, without the addresses of their pictures. */
export const CARDS = DOOR.map(({ game, set, number, name }, i) => ({ place: i + 1, game, set, number, name }));

const isOpen = async () => (await guestData(() => registration({}))).open;

/** The form, or the sentence that says that the registration is closed. */
export async function Register(actions: RegisterActions) {
  return <RegisterForm open={await isOpen()} {...actions} />;
}

/** The link under the login. */
export async function ToRegister() {
  return (await isOpen()) && <RegisterLink />;
}
