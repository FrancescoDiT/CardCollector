import * as deletedUsers from "@/server/deleted-users/deleted-users.ts";
import { PASSWORD } from "../../database/people.ts";
import { samples, thingsOf } from "../every.ts";
import { close } from "../help.ts";
import { completePerson } from "../tables.ts";
import { withFiles } from "./photos.ts";

/** Somebody who has just closed the account. A new one each time, because one that was given back or erased is not in the panel any more. */
async function closed() {
  const who = await completePerson();
  const [photoId] = await withFiles(await thingsOf(who));
  await close(who);
  return { userId: who.userId, photoId };
}
const one = async () => [{ userId: (await closed()).userId }];

export default samples(deletedUsers, {
  list: { inputs: async () => (await closed(), [{}]) },
  user: { inputs: one },
  cards: { inputs: async () => (await one()).flatMap((user) => [user, { ...user, search: "mago nero" }, { ...user, page: 2 }]) },
  collections: { inputs: one },
  customSets: { inputs: one },
  movements: { inputs: one },
  photo: {
    inputs: async () => {
      const mine = await closed();
      return [{ ...mine, size: "small" }, { ...mine, size: "large" }];
    },
  },
  exportAll: { inputs: one },
  exportCards: { inputs: one },
  reactivate: { inputs: one },
  erase: { inputs: async () => (await one()).map((user) => ({ ...user, password: PASSWORD })) },
});
