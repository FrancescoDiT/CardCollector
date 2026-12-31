// Accounts and sessions. Server: WU-13. Screens: WU-22.
// Who is signed in is never a field here: the server reads it from the cookie, and no answer contains the token of the cookie. The only `userId` in
// an input is the one of `accounts.close`, which takes it from the administrator.
// The user name and the role are in the frame of the app, see settings.ts.

import { z } from "zod";
import { reading, writing } from "./core.ts";
import { nameTaken, notFound, nothing } from "./errors.ts";
import { Count, Moment, UserId } from "./values.ts";

// ---------- name and password ----------

/** The rule of `app_user.username`: 3 to 30 letters without accents, digits, ".", "_" and "-", with a letter or a digit first. */
export const UserName = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$/);

/**
 * A password as it was typed, spaces included. What makes a new one good is in `passwordProblem`.
 * This limit is wider on purpose: it only stops a request that would keep the server busy.
 */
export const TypedPassword = z.string().min(1).max(1000);

/** In characters, counted as `passwordProblem` does. */
export const PASSWORD_LENGTH = { min: 15, max: 128 } as const;

/** Why a new password is not accepted. */
export const PasswordProblem = z.enum([
  "tooShort",
  "tooLong",
  /** Made only of the user name or of the name of the app, also repeated or with digits and signs between. */
  "onlyNames",
  /** In the list of the common passwords. Only the server has the list, so the form cannot say it before sending. */
  "common",
  /** Equal to the password in use. It comes only from a change, never from a registration. */
  "same",
]);

/**
 * The rules that need no list. The form uses them while the person types, and the server uses them again.
 * A character is a code point after the NFC normalisation, because an accented letter can be typed in two ways.
 */
export function passwordProblem(password: string, userName: string): "tooShort" | "tooLong" | "onlyNames" | null {
  const text = password.normalize("NFC").toLowerCase();
  const length = [...password.normalize("NFC")].length;
  if (length < PASSWORD_LENGTH.min) return "tooShort";
  if (length > PASSWORD_LENGTH.max) return "tooLong";
  const names = ["cardcollector", userName.trim().toLowerCase()];
  // In both orders: a user called "card" is inside the name of the app, one called "cardcollector.fan" contains it.
  const rests = [names, names.toReversed()].map((order) => order.reduce((rest, name) => rest.replaceAll(name, ""), text));
  return rests.some((rest) => rest !== text && !/\p{L}/u.test(rest)) ? "onlyNames" : null;
}

// ---------- refusals ----------

/**
 * The only answer of a sign in that did not work: the name does not exist, its account was deleted, the password is wrong,
 * or the account has to wait after some wrong passwords. To say which one would tell who has an account here.
 */
export const wrongCredentials = nothing;
/** The current password typed to confirm is wrong. It counts like a wrong password at the login. */
export const wrongPassword = nothing;
/**
 * Too many wrong passwords in a row, here or at the login. This one was not even looked at, so it can be the right one.
 * Only who is already signed in reads it. `until` is null after 100 of them: then only whoever runs the
 * server can take the block away, with `unblock`, or with `password` when the password is forgotten too (WU-13, step 8).
 */
export const mustWait = z.strictObject({ until: Moment.nullable() });
export const passwordRefused = z.strictObject({ reason: PasswordProblem });
/** The administrator closed the registration, maybe while the form was open. */
export const registrationClosed = nothing;
/** The account of the administrator cannot be deleted. The page offers no button, so only a request sent by hand reads it. */
export const administratorStays = nothing;

// ---------- without a session ----------

/** Says whether a new person can register. The login, the registration page and the switch of the administrator need it. */
export const registration = reading({
  name: "accounts.registration",
  who: "guest",
  input: z.strictObject({}),
  output: z.strictObject({ open: z.boolean() }),
});

/** Makes an account and signs in. The first person who registers becomes the administrator. */
export const register = writing({
  name: "accounts.register",
  who: "guest",
  redraws: false,
  input: z.strictObject({ name: UserName, password: TypedPassword }),
  output: z.strictObject({}),
  // `nameTaken` also for the name of a deleted user, which stays taken until the data are erased for good.
  errors: { registrationClosed, nameTaken, passwordRefused },
});

/** Signs in on this browser for 30 days. When it does not work the answer never says what was wrong. */
export const signIn = writing({
  name: "accounts.signIn",
  who: "guest",
  redraws: false,
  // Wider than the rules of a new account. A name that cannot exist is an unknown name, and gets the same answer.
  input: z.strictObject({ name: z.string().trim().min(1).max(100), password: TypedPassword }),
  output: z.strictObject({}),
  errors: { wrongCredentials },
});

/** Signs out this browser. It works also when the session has already ended. */
export const signOut = writing({
  name: "accounts.signOut",
  who: "guest",
  redraws: false,
  input: z.strictObject({}),
  output: z.strictObject({}),
});

// ---------- the account page ----------

/** What the account page says of the person, and what the window of the deletion says that stays. */
export const profile = reading({
  name: "accounts.profile",
  input: z.strictObject({}),
  output: z.strictObject({
    registeredAt: Moment,
    /** Of every game, whatever is chosen in the header. */
    copies: Count,
    collections: Count,
    /** True when nothing was ever recorded: no movement, collection, custom set, wish, place, alert or saved filter. */
    empty: z.boolean(),
  }),
});

/**
 * SHA-256 of the token in the cookie, as text. It names a session and opens nothing:
 * the token cannot be found from it, and the server never takes it in place of the cookie.
 */
export const SessionId = z.string().regex(/^[0-9a-f]{64}$/).brand<"SessionId">();

/** A person has at most so many. One more sign in ends the oldest. */
export const MAX_SESSIONS = 50;

/**
 * The browsers where the person is signed in: this one first, then the others from the last sign in.
 * `browser` and `system` are the names that the browser gave of itself at the sign in, "Safari" and "iPhone". Null when they are not among the known ones.
 */
export const sessions = reading({
  name: "accounts.sessions",
  input: z.strictObject({}),
  output: z.strictObject({
    sessions: z
      .array(
        z.strictObject({
          sessionId: SessionId,
          current: z.boolean(),
          browser: z.string().max(40).nullable(),
          system: z.string().max(40).nullable(),
          signedInAt: Moment,
          endsAt: Moment,
        }),
      )
      .min(1)
      .max(MAX_SESSIONS),
  }),
});

/** Signs out one of the other browsers. It stops at its next request. */
export const endSession = writing({
  name: "accounts.endSession",
  input: z.strictObject({ sessionId: SessionId }),
  output: z.strictObject({}),
  errors: { notFound },
});

/** Changes the user name. It asks for the current password. */
export const changeName = writing({
  name: "accounts.changeName",
  input: z.strictObject({ name: UserName, password: TypedPassword }),
  output: z.strictObject({}),
  errors: { wrongPassword, mustWait, nameTaken },
});

/** Changes the password. Every other browser is signed out, this one stays signed in. */
export const changePassword = writing({
  name: "accounts.changePassword",
  input: z.strictObject({ current: TypedPassword, next: TypedPassword }),
  output: z.strictObject({}),
  errors: { wrongPassword, mustWait, passwordRefused },
});

/** Closes the account and signs out every browser. The data stay, and only the administrator can see them, give the account back or erase them. */
export const deleteAccount = writing({
  name: "accounts.deleteAccount",
  redraws: false,
  input: z.strictObject({ password: TypedPassword }),
  output: z.strictObject({}),
  errors: { wrongPassword, mustWait, administratorStays },
});

// ---------- the administrator ----------

/**
 * Who has an account that is open, the newest first, beside the switch of the registration. Only a name and a day: what is inside an open account
 * is never shown to the administrator. There are few, so there are no pages.
 */
export const list = reading({
  name: "accounts.list",
  who: "administrator",
  input: z.strictObject({}),
  output: z.strictObject({
    accounts: z
      .array(
        z.strictObject({
          userId: UserId,
          name: z.string(),
          registeredAt: Moment,
          /** The one of who is looking. It cannot be closed. */
          administrator: z.boolean(),
        }),
      )
      .min(1),
  }),
  errors: { notFound },
});

/**
 * Closes the account of somebody else, as if that person had deleted it: every browser is signed out and the data stay. From then on it is in the
 * panel of the deleted users, where it can be given back or erased. It asks for the password of the administrator. Their own account, one that is
 * already closed and an id of nobody are `notFound`.
 */
export const close = writing({
  name: "accounts.close",
  who: "administrator",
  input: z.strictObject({ userId: UserId, password: TypedPassword }),
  output: z.strictObject({}),
  errors: { wrongPassword, mustWait, notFound },
});

/** Opens or closes the registration of new people. Who already has an account goes on signing in. */
export const setRegistration = writing({
  name: "accounts.setRegistration",
  who: "administrator",
  input: z.strictObject({ open: z.boolean() }),
  output: z.strictObject({}),
  errors: { notFound },
});
