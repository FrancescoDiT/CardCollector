// The sentences of what a person reads when something was refused, and of what an undo did not bring back. The contracts give only codes.
// Without one of them `writers` or `notes` does not compile.
import type { z } from "zod";
import { PASSWORD_LENGTH } from "@/contracts/accounts.ts";
import type { UndoNote } from "@/contracts/changes.ts";
import type { ErrorOf, Operation } from "@/contracts/core.ts";
import type { domains } from "@/contracts/index.ts";
import { formatIn } from "@/lib/format.ts";
import { textsIn, type Language } from "./texts.ts";

type Contracts = typeof domains;
type Every = { [Domain in keyof Contracts]: Extract<Contracts[Domain][keyof Contracts[Domain]], Operation> }[keyof Contracts];
type RefusalOf<Op> = Op extends Operation ? ErrorOf<Op> : never;
/** Every refusal of the contracts, and the two that only the browser gives (`calls.ts`). */
export type Refusal = RefusalOf<Every> | { code: "noAnswer" | "oldPage"; details: Record<never, never> };
type Details<Code extends Refusal["code"]> = Extract<Refusal, { code: Code }>["details"];
type Note = z.output<typeof UndoNote>;
type Takes = Extract<Note, { kind: "copiesSentBack" }>["takes"];

/** A name of the person goes between quotes, because it can be any word. */
const quoted = (things: readonly { name: string }[]) => things.map(({ name }) => `"${name}"`);

function writers(language: Language): { [Code in Refusal["code"]]: (details: Details<Code>) => string } {
  const t = textsIn(language, "errors");
  const { dayLong, integer, list, size, time } = formatIn(language);
  const collections = (some: readonly { name: string }[]) => (some.length > 0 ? list(quoted(some)) : t("aCollection"));
  return {
    signedOut: () => t("signedOut"),
    wrongOrigin: () => t("wrongOrigin", { address: globalThis.location?.origin ?? "" }),
    invalidInput: () => t("invalidInput"),
    busy: () => t("busy"),
    unexpected: ({ reference }) => (reference ? t("unexpectedWith", { reference }) : t("unexpected")),
    noAnswer: () => t("noAnswer"),
    oldPage: () => t("oldPage"),
    notFound: () => t("notFound"),
    nameTaken: () => t("nameTaken"),
    futureDate: () => t("futureDate"),
    changedMeanwhile: () => t("changedMeanwhile"),
    fileTooLarge: ({ maxBytes }) => t("fileTooLarge", { size: size(maxBytes) }),
    notEnoughFree: ({ free, collections: some }) => (some.length > 0 ? t("notEnoughFreeIn", { free, collections: collections(some) }) : t("notEnoughFree", { free })),
    notEnoughOnDay: ({ day, available }) => t("notEnoughOnDay", { day: dayLong(day), available }),
    copiesAssigned: ({ copies, collections: some }) => t("copiesAssigned", { copies, collections: collections(some) }),
    leftLater: ({ day }) => t("leftLater", { day: dayLong(day) }),
    cardNotAccepted: ({ name, limit }) => t("cardNotAccepted", { name, limit }),
    cardsDoNotFit: ({ copies, collections: some }) => t("cardsDoNotFit", { copies, collections: collections(some) }),
    wishGone: () => t("wishGone"),
    importInUse: ({ cards, total }) => t("importInUse", { total, names: list([...cards.slice(0, 3).map(({ name }) => name.text), ...(total > 3 ? ["…"] : [])]) }),
    wrongCredentials: () => t("wrongCredentials"),
    wrongPassword: () => t("wrongPassword"),
    mustWait: ({ until }) => (until ? t("mustWait", { time: time(until) }) : t("mustWaitForHelp")),
    passwordRefused: ({ reason }) => t("passwordRefused", { reason, min: integer(PASSWORD_LENGTH.min), max: integer(PASSWORD_LENGTH.max) }),
    registrationClosed: () => t("registrationClosed"),
    administratorStays: () => t("administratorStays"),
    tooManySaved: () => t("tooManySaved"),
    noPrice: () => t("noPrice"),
    alertExists: () => t("alertExists"),
    alreadyReleased: () => t("alreadyReleased"),
    notAPicture: () => t("notAPicture"),
    tooManyPhotos: ({ limit }) => t("tooManyPhotos", { limit: integer(limit) }),
    sourceNotAnswering: () => t("sourceNotAnswering"),
    notText: () => t("notText"),
    emptyFile: () => t("emptyFile"),
    tooManyRows: ({ limit }) => t("tooManyRows", { limit: integer(limit) }),
    tooManyColumns: ({ limit }) => t("tooManyColumns", { limit: integer(limit) }),
    alreadyUndone: () => t("alreadyUndone"),
    undoRefused: ({ reason, copies, collections: some }) => {
      if (copies === null && some.length > 0) return t("undoRefused.completes", { n: some.length, collections: collections(some) });
      if (reason === "copiesAssigned" || reason === "copiesGone") return t(`undoRefused.${reason}`, { copies: copies ?? 1, collections: collections(some) });
      return t(`undoRefused.${reason}`);
    },
  };
}

/**
 * `sentenceOf(answer.error, language)`, in a component `useSentence()(answer.error)`. A block that failed knows only the code and the reference of its
 * error: a reading has no refusal with other details (a test says it). A code that nobody knows is `unexpected`.
 */
export function sentenceOf(error: Refusal | { code: string; reference?: string }, language: Language): string {
  const all = writers(language) as Record<string, (details: never) => string>;
  return (all[error.code] ?? all.unexpected!)(("details" in error ? error.details : { reference: error.reference }) as never);
}

function takesIn(language: Language, takes: Takes | null): string | null {
  const t = textsIn(language, "errors.takes");
  if (takes?.kind === "game") return t("game", { game: textsIn(language, "common.game")(takes.game) });
  if (takes?.kind === "set") return t("set", { set: takes.set.name.text });
  if (takes?.kind === "customSet") return t("set", { set: takes.customSet.name });
  return null;
}

function notes(language: Language): { [Kind in Note["kind"]]: (note: Extract<Note, { kind: Kind }>) => string } {
  const t = textsIn(language, "errors.note");
  const { list } = formatIn(language);
  return {
    copiesLeftOut: ({ copies, because, takes }) => {
      if (because === "used") return t("copiesUsed", { copies });
      const words = takesIn(language, takes);
      return words ? t("copiesNotAccepted", { copies, takes: words }) : t("copiesNotAcceptedNow", { copies });
    },
    copiesSentBack: ({ copies, takes }) => {
      const words = takesIn(language, takes);
      return words ? t("copiesSentBack", { copies, takes: words }) : t("copiesSentBackNow", { copies });
    },
    pocketTaken: ({ copies }) => t("pocketTaken", { copies }),
    collectionsLeftOut: ({ names }) => t("collectionsLeftOut", { n: names.length, collections: list(quoted(names.map((name) => ({ name })))) }),
    collectionMissing: () => t("collectionMissing"),
    renamed: ({ name }) => t("renamed", { name }),
  };
}

export const sentenceOfNote = (note: Note, language: Language) => (notes(language)[note.kind] as (note: Note) => string)(note);
