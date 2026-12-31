// The passwords. The database has only their hash, from which nobody can go back to the password.
import "server-only";
import { argon2, randomBytes, timingSafeEqual, type Argon2Parameters } from "node:crypto";
import { promisify } from "node:util";
import type { z } from "zod";
import { passwordProblem, type PasswordProblem } from "@/contracts/accounts.ts";
import { isCommon } from "./common-passwords.ts";

const derive = promisify(argon2);

/** 19 MiB, 2 passes and 1 thread, the least that OWASP asks for: 33 ms each. An old hash keeps the numbers with which it was made. */
const COST = { memory: 19_456, passes: 2, parallelism: 1 };

/**
 * Two at a time for the whole program, the others wait: each one takes 19 MiB and one of the four threads that Node.js has for this and for the files.
 * On `globalThis`, because Next.js puts this file in more than one bundle.
 */
const kept = globalThis as typeof globalThis & { hashes?: { free: number; waiting: (() => void)[]; guests: number } };
const hashes = (kept.hashes ??= { free: 2, waiting: [], guests: 0 });
async function hash(password: string, parameters: Omit<Argon2Parameters, "message">): Promise<Buffer> {
  if (hashes.free > 0) hashes.free--;
  else await new Promise<void>((go) => hashes.waiting.push(go));
  try {
    return await derive("argon2id", { ...parameters, message: password.normalize("NFC") }); // an accented letter can be typed in two ways
  } finally {
    const next = hashes.waiting.shift();
    if (next) next();
    else hashes.free++;
  }
}

/** So many can ask without a session at the same moment. With more, whoever sends thousands of sign ins would keep everybody waiting, also after they have gone. */
const MOST_GUESTS = 30;

/** What a guest does around a hash, or null when too many are doing it. The count of a try goes inside: one that finds no place must not count. */
export async function asGuest<T>(work: () => Promise<T>): Promise<T | null> {
  if (hashes.guests >= MOST_GUESTS) return null;
  hashes.guests++;
  try {
    return await work();
  } finally {
    hashes.guests--;
  }
}

const written = (bytes: Buffer) => bytes.toString("base64").replace(/=+$/, "");

/** The standard text of Argon2id, with a new salt. It is the only thing that `auth.credential` accepts. */
export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const tag = await hash(password, { ...COST, nonce, tagLength: 32 });
  return `$argon2id$v=19$m=${COST.memory},t=${COST.passes},p=${COST.parallelism}$${written(nonce)}$${written(tag)}`;
}

/** Without a saved hash the answer is no, after the same time: otherwise the login would tell which names exist by how fast it is. */
export async function isPassword(password: string, saved: string | null): Promise<boolean> {
  if (saved === null) {
    await hashPassword(password);
    return false;
  }
  const [, , , cost, salt, tag] = saved.split("$") as [string, string, string, string, string, string];
  const [memory, passes, parallelism] = cost.match(/\d+/g)!.map(Number) as [number, number, number];
  const expected = Buffer.from(tag, "base64");
  return timingSafeEqual(await hash(password, { memory, passes, parallelism, nonce: Buffer.from(salt, "base64"), tagLength: expected.length }), expected);
}

/** Why a new password is refused: the rules that the form knows too, and then the list, which is only here. */
export const newPasswordProblem = (password: string, userName: string): Exclude<z.output<typeof PasswordProblem>, "same"> | null =>
  passwordProblem(password, userName) ?? (isCommon(password) ? "common" : null);
