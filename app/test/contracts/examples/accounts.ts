import type * as accounts from "../../../src/contracts/accounts.ts";
import type { Examples } from "./example.ts";

const thisBrowser = "3f0a5c1d9e8b7a6f5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b";
const phone = "b71e0c9d8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b10";

export const examples: Examples<typeof accounts> = {
  registration: { input: {}, output: { open: true } },
  register: {
    input: { name: "mario.rossi", password: "three foils under the desk" },
    output: {},
    refusals: { passwordRefused: { reason: "tooShort" } },
  },
  signIn: { input: { name: "Mario.Rossi", password: "three foils under the desk" }, output: {} },
  signOut: { input: {}, output: {} },
  profile: { input: {}, output: { registeredAt: "2026-12-23T18:04:11.250Z", copies: 342, collections: 6, empty: false } },
  sessions: {
    input: {},
    output: {
      sessions: [
        { sessionId: thisBrowser, current: true, browser: "Chrome", system: "Mac", signedInAt: "2026-12-24T07:12:40.118Z", endsAt: "2027-01-23T07:12:40.118Z" },
        { sessionId: phone, current: false, browser: "Safari", system: "iPhone", signedInAt: "2026-12-23T20:14:02.901Z", endsAt: "2027-01-22T20:14:02.901Z" },
      ],
    },
  },
  endSession: { input: { sessionId: phone }, output: {} },
  changeName: {
    input: { name: "mario", password: "three foils under the desk" },
    output: {},
    refusals: { mustWait: { until: "2026-12-24T07:31:30.000Z" } },
  },
  changePassword: {
    input: { current: "three foils under the desk", next: "a binder with nine pockets" },
    output: {},
    refusals: { mustWait: { until: null }, passwordRefused: { reason: "common" } },
  },
  deleteAccount: {
    input: { password: "a binder with nine pockets" },
    output: {},
    refusals: { mustWait: { until: "2026-12-24T08:15:00.000Z" } },
  },
  list: {
    input: {},
    output: {
      accounts: [
        { userId: "3", name: "luca", registeredAt: "2026-12-25T09:12:40.118Z", administrator: false },
        { userId: "1", name: "mario.rossi", registeredAt: "2026-12-23T18:04:11.250Z", administrator: true },
      ],
    },
  },
  close: {
    input: { userId: "3", password: "a binder with nine pockets" },
    output: {},
    refusals: { mustWait: { until: "2026-12-25T10:31:30.000Z" } },
  },
  setRegistration: { input: { open: false }, output: {} },
};
