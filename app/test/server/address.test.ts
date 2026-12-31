// With which addresses the app can be used. Without a database.
import { expect, test, vi } from "vitest";

vi.hoisted(() => (process.env.APP_ORIGIN = "https://cards.example.com http://server.lan:3000"));
import { cookieOf, fromHere, openedAt } from "@/server/address.ts";

const request = (host: string, more: Record<string, string> = {}) => new Headers({ host, ...more });
const https = { "x-forwarded-proto": "https" };

test("a change is accepted from the address that is open: a number, a name of the house, a public name that is written down", () => {
  for (const host of ["192.168.1.20:3000", "10.20.30.40:3000", "10.20.30.40", "[fd00::1]:3000", "localhost:3000", "server:3000", "server.local", "server.home.arpa", "server.lan:3000"])
    expect(fromHere(request(host, { origin: `http://${host}` })), host).toBe(true);
  for (const host of ["10.20.30.40", "server.local:8443", "cards.example.com"]) expect(fromHere(request(host, { ...https, origin: `https://${host}` })), host).toBe(true);
});

test("a proxy says which address was open, and so do two of them", () => {
  const inside = (host: string, scheme: string) => request("app:3000", { "x-forwarded-host": host, "x-forwarded-proto": scheme, origin: "https://cards.example.com" });
  expect(fromHere(inside("cards.example.com", "https"))).toBe(true);
  expect(fromHere(inside("cards.example.com, 10.20.30.40", "https, http"))).toBe(true);
  expect(fromHere(inside("cards.example.com", "http"))).toBe(false);
  expect(fromHere(request("app:3000", { origin: "https://cards.example.com" }))).toBe(false);
});

test("everything else is refused", () => {
  const number = "10.20.30.40:3000";
  for (const origin of ["null", "http://10.20.30.40", "http://10.20.30.40:8080", `https://${number}`, "http://evil.example.net", `http://${number}/`]) expect(fromHere(request(number, { origin })), origin).toBe(false);
  expect(fromHere(request(number))).toBe(false); // without `Origin`
  // Its owner can make a public name lead to the server of the house.
  for (const host of ["evil.example.net:3000", "local.example.net", "serverlocal.net", "cards.example.com", "server.lan"]) expect(fromHere(request(host, { origin: `http://${host}` })), host).toBe(false);
  expect(openedAt(request("two words"))).toBe(null);
  expect(fromHere(request("two words", { origin: "http://two words" }))).toBe(false);
});

test("HTTPS and a plain address have two cookies, and none reads the one of the other", () => {
  expect(cookieOf(openedAt(request("10.20.30.40:3000")))).toEqual({ name: "cardcollector-session", secure: false });
  expect(cookieOf(openedAt(request("10.20.30.40:3000", https)))).toEqual({ name: "__Host-session", secure: true });
});
