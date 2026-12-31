// The panel of the deleted users. Nobody else than the administrator reads the rows of another person, and only when that account is deleted.
import "server-only";
import type { z } from "zod";
import type { Reading } from "@/contracts/core.ts";
import * as contracts from "@/contracts/deleted-users.ts";
import type { notFound } from "@/contracts/errors.ts";
import type { UserId } from "@/contracts/values.ts";
import { confirmPassword, isStill } from "../accounts/tries.ts";
import { sql } from "../db.ts";
import { cardsFile } from "../exports/cards-file.ts";
import { everythingFile } from "../exports/everything-file.ts";
import { defineFile, defineReading, defineWriting, type DataOf, type Refuse } from "../operation.ts";
import { eraseFiles } from "../photos/files.ts";
import { namesOf } from "../photos/rows.ts";
import { photoFile } from "../photos/shown.ts";
import type { Looks, Viewer } from "../session.ts";
import { deletedAccount, type Subject } from "../subject.ts";
import { deletedUsers, headOf, nameOf } from "./accounts.ts";
import { cardsPage, collectionsPage, customSetsPage, movementsPage } from "./views.ts";

// ---------- readings ----------

export const list = defineReading(contracts.list, async ({ viewer, refuse }) => ({ users: (await deletedUsers(viewer)) ?? refuse("notFound") }));

type NotFound = { notFound: typeof notFound };
type OfOneUser = Reading<z.ZodType<{ userId: z.output<typeof UserId> }>, z.ZodType, NotFound>;

/**
 * A reading about one deleted account. It receives the account as its subject, and only the looks of the viewer. With `defineReading` alone a forgotten check would show
 * the binder of the administrator.
 */
const about = <Op extends OfOneUser>(contract: Op, read: (viewer: Looks, owner: Subject, input: z.output<Op["input"]>, refuse: Refuse<NotFound>) => Promise<DataOf<Op>>) =>
  defineReading(contract, async ({ viewer, refuse }, input) => {
    const no = refuse as Refuse<NotFound>; // the compiler cannot see the refusals of every `Op`
    const owner = await deletedAccount(viewer, input.userId);
    return owner ? read(viewer, owner, input, no) : no("notFound");
  });

export const user = about(contracts.user, async (viewer, owner, _, refuse) => (await headOf(owner, viewer)) ?? refuse("notFound"));
export const cards = about(contracts.cards, (viewer, owner, asked) => cardsPage(owner, viewer, asked));
export const collections = about(contracts.collections, (viewer, owner, { page }) => collectionsPage(owner, viewer, page));
export const customSets = about(contracts.customSets, (viewer, owner, { page }) => customSetsPage(owner, viewer, page));
export const movements = about(contracts.movements, (viewer, owner, { page }) => movementsPage(owner, viewer, page));

// ---------- files ----------

/** Not kept by the browser, as `serve` says for every file without other headers: after an erasure nothing is left there. */
export const photo = defineFile(contracts.photo, async ({ viewer, refuse }, { userId, ...asked }) => {
  const owner = (await deletedAccount(viewer, userId)) ?? refuse("notFound");
  const { bytes } = (await photoFile(owner, asked)) ?? refuse("notFound");
  return new Response(bytes, { headers: { "Content-Type": "image/jpeg" } });
});

/** The same file that the person could download, in the language and in the currency of the administrator, with the user name in its name. */
const fileOf = (contract: typeof contracts.exportAll | typeof contracts.exportCards, write: typeof everythingFile) =>
  defineFile(contract, async ({ viewer, refuse, signal }, { userId }) => {
    const owner = (await deletedAccount(viewer, userId)) ?? refuse("notFound");
    const name = `cardcollector-${(await nameOf(owner)) ?? refuse("notFound")}-${viewer.today}`;
    return (await write(owner, viewer, { name, day: viewer.today, signal })) ?? refuse("busy");
  });

export const exportAll = fileOf(contracts.exportAll, everythingFile);
export const exportCards = fileOf(contracts.exportCards, cardsFile);

// ---------- the two changes ----------

/** The conditions of `deletedAccount` again, inside the transaction. */
const isDeleted = ({ userId: administrator }: Viewer, userId: string) => sql`
  user_id = ${userId} AND deleted_at IS NOT NULL AND EXISTS (SELECT 1 FROM portfolio.app_user a WHERE a.user_id = ${administrator} AND a.is_admin)`;

export const reactivate = defineWriting(contracts.reactivate, async ({ viewer, trx, refuse }, { userId }) => {
  const { numAffectedRows } = await sql`UPDATE portfolio.app_user SET deleted_at = NULL WHERE ${isDeleted(viewer, userId)}`.execute(trx);
  if (!numAffectedRows) refuse("notFound");
  return { data: {} };
});

export const erase = defineWriting<typeof contracts.erase, never, { owner: Subject; hash: string | null }>(
  contracts.erase,
  async ({ viewer, trx, after, ready: { owner, hash }, refuse }) => {
    if (!(await isStill(trx, viewer, hash))) refuse("wrongPassword");
    const { rows } = await sql`SELECT 1 FROM portfolio.app_user WHERE ${isDeleted(viewer, owner.userId)} FOR UPDATE`.execute(trx);
    if (rows.length === 0) refuse("notFound"); // given back or erased meanwhile
    const names = await namesOf(trx, owner);
    await sql`DELETE FROM portfolio.app_user WHERE user_id = ${owner.userId}`.execute(trx); // the database deletes the rest
    after(() => eraseFiles(names));
    return { data: {} };
  },
  {
    prepare: async ({ viewer, refuse }, { userId, password }) => {
      const owner = (await deletedAccount(viewer, userId)) ?? refuse("notFound"); // a wrong id costs no try
      return { owner, hash: await confirmPassword(viewer, password, refuse) };
    },
  },
);
