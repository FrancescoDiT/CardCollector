import * as accounts from "@/server/accounts/accounts.ts";
import { PASSWORD } from "../../database/people.ts";
import { samples } from "../every.ts";
import { newPerson } from "../help.ts";

export default samples(accounts, {
  registration: { inputs: () => [{}] },
  register: { inputs: () => [{ name: "New.Person", password: "three foils under the desk" }] },
  signIn: { inputs: ({ who }) => [{ name: who.userName.toUpperCase(), password: PASSWORD }] },
  signOut: { inputs: () => [{}] },
  profile: { inputs: () => [{}] },
  sessions: { inputs: () => [{}] },
  endSession: { inputs: ({ SessionId: [sessionId = "0".repeat(64)] }) => [{ sessionId }] }, // a closed account has none
  changeName: { inputs: () => [{ name: "Another.Name", password: PASSWORD }] },
  changePassword: { inputs: () => [{ current: PASSWORD, next: "a binder with nine pockets" }] },
  deleteAccount: { inputs: () => [{ password: PASSWORD }] },
  list: { inputs: () => [{}] },
  close: { inputs: async () => [{ userId: (await newPerson()).userId, password: PASSWORD }] },
  setRegistration: { inputs: () => [{ open: true }] },
});
