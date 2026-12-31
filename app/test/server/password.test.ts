// The two functions of the password, and which new passwords are good.
import { expect, test } from "vitest";
import { isCommon } from "@/server/accounts/common-passwords.ts";
import { hashPassword, isPassword, newPasswordProblem } from "@/server/accounts/password.ts";
import { db } from "@/server/db.ts";
import { newPerson } from "./help.ts";

const GOOD = "three foils under the desk";

test("a right password, a wrong one, and what the table accepts", async () => {
  const saved = await hashPassword(GOOD);
  expect(saved).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
  expect(await hashPassword(GOOD)).not.toBe(saved); // another salt
  expect([await isPassword(GOOD, saved), await isPassword(`${GOOD} `, saved), await isPassword(GOOD, null)]).toEqual([true, false, false]);
  const { userId } = await newPerson();
  await db.insertInto("auth.credential").values({ user_id: userId, password_hash: saved }).execute();
  await expect(db.updateTable("auth.credential").set({ password_hash: GOOD }).where("user_id", "=", userId).execute()).rejects.toThrow("password_hash");
});

test("an accented letter typed in the two ways is the same letter", async () => {
  const [one, two] = ["caffè e perché no", "caffè e perché no"].map((text, i) => text.normalize(i === 0 ? "NFC" : "NFD")) as [string, string];
  expect(one).not.toBe(two);
  expect(await isPassword(two, await hashPassword(one))).toBe(true);
});

test("a hash made with other numbers is still good after they change", async () => {
  const lighter = "$argon2id$v=19$m=8192,t=1,p=1$"; // made below, with another salt and a shorter result
  const { argon2Sync } = await import("node:crypto");
  const nonce = Buffer.from("sixteen bytes ok");
  const tag = argon2Sync("argon2id", { message: GOOD, nonce, parallelism: 1, tagLength: 16, memory: 8192, passes: 1 });
  const bare = (bytes: Buffer) => bytes.toString("base64").replaceAll("=", "");
  expect(await isPassword(GOOD, `${lighter}${bare(nonce)}$${bare(tag)}`)).toBe(true);
  expect(await isPassword("another one", `${lighter}${bare(nonce)}$${bare(tag)}`)).toBe(false);
});

test("many at the same moment: two are computed together, the others wait, and each one ends", async () => {
  const { hashes } = globalThis as unknown as { hashes: { free: number; waiting: unknown[] } };
  const all = Promise.all(Array.from({ length: 12 }, () => hashPassword(GOOD)));
  expect([hashes.free, hashes.waiting.length]).toEqual([0, 10]);
  expect(new Set(await all).size).toBe(12);
  expect([hashes.free, hashes.waiting.length]).toEqual([2, 0]);
  await expect(hashPassword(undefined as never)).rejects.toThrow(); // an error gives the place back too
  expect(hashes.free).toBe(2);
});

test("a new password: length, names and common ones, each with its reason", () => {
  const problem = (password: string, name = "mario.rossi") => newPasswordProblem(password, name);
  expect(problem("fourteen chars")).toBe("tooShort");
  expect(problem("èèèèèèèèèèèèèè".normalize("NFD"))).toBe("tooShort"); // 14 letters, whatever `length` says
  expect(problem("nine pockets on")).toBeNull();
  expect(problem("x y".repeat(43))).toBe("tooLong"); // 129
  expect(problem("card binder of my sister ".repeat(5) + "abc")).toBeNull(); // 128
  for (const password of ["Mario.RossiMario.Rossi", "mario.rossi12345", "CardCollector 2026", "cardcollector mario.rossi!"]) expect(problem(password), password).toBe("onlyNames");
  expect(problem("mario.rossi has nine binders")).toBeNull();
  expect(problem("Password12345678")).toBe("common");
});

test("the common passwords", () => {
  const common = [
    "aaaaaaaaaaaaaaa", "abcabcabcabcabc", "Password Password", "123456789012345", "987654321098765", "111222333444555", "qwertyuiopasdfghjkl", "1q2w3e4r5t6y7u8i", "zxcvbnmasdfghjkl",
    "abcdefghijklmnop", "password1234567", "Pass-word-2026-Password", "iloveyou iloveyou!", "Pokemon Pikachu 1999", "The quick brown fox", "CorrectHorseBatteryStaple", "gotta catch 'em all!",
    "Nel mezzo del cammin di nostra vita", "La mia password", "Questa e la mia password".replace(" e ", " è "), "...............", "- - - - - - - -",
  ];
  for (const password of common) expect(isCommon(password), password).toBe(true);
  const good = [
    GOOD, "a binder with nine pockets", "sample password", "the password of my sister is long", "blue eyes and a grey cat", "482915730486215", "correct donkey battery staple",
    "vivaldi 4 stagioni in cucina", "tre carte sotto il tavolo",
  ];
  for (const password of good) expect(isCommon(password), password).toBe(false);
  const start = performance.now();
  expect(isCommon(`${"abcdefghijklmnopqrstuvwxyz".repeat(5).slice(0, 127)}é`)).toBe(false); // many ways to cut it, and none that works
  expect(performance.now() - start).toBeLessThan(50);
});
