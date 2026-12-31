// What a contract is. A contract says what an operation receives, what it gives back and how it can refuse.
// It is read by the server, by the browser and by the tests, so nothing here may touch the database or the session.

import { z } from "zod";
import { always } from "./errors.ts";

/** Who can call an operation. The server checks it at every call, see docs/backend/01-architecture.md. */
export type Who = "guest" | "user" | "administrator";

/** The refusals of an operation: the code, and what is known about it. */
export type Refusals = Readonly<Record<string, z.ZodType>>;

type Fields<Input extends z.ZodType, Output extends z.ZodType, Errors extends Refusals> = {
  /** Unique, "<domain>.<verb or thing>". It is also the name in the log. */
  name: string;
  /** Default: "user". */
  who?: Who;
  input: Input;
  output: Output;
  /** Only the refusals that belong to this operation. The ones in `always` can come from any of them. */
  errors?: Errors;
};

/**
 * Reads, and never changes anything.
 * A page calls it on the server. With `live` the browser can call it too, with GET /api/read/<name>.
 */
export type Reading<Input extends z.ZodType = z.ZodType, Output extends z.ZodType = z.ZodType, Errors extends Refusals = Refusals> = {
  kind: "reading";
  live: boolean;
  name: string;
  who: Who;
  input: Input;
  output: Output;
  errors: Errors;
};

/** Changes something. It is a Server Action, one transaction, and it is done completely or not at all. */
export type Writing<Input extends z.ZodType = z.ZodType, Output extends z.ZodType = z.ZodType, Errors extends Refusals = Refusals> = {
  kind: "writing";
  /** True when the answer has a `changeId` that `changes.undo` accepts. The same call sent twice is then saved once, and has the same answer twice. */
  undo: boolean;
  /** True when the page behind is read again in the same answer. */
  redraws: boolean;
  name: string;
  who: Who;
  input: Input;
  output: Output;
  errors: Errors;
};

/** Moves bytes, so it is a route with its own address: pictures, photos, files to import or to download. */
export type FileRoute<Input extends z.ZodType = z.ZodType, Output extends z.ZodType | null = z.ZodType | null, Errors extends Refusals = Refusals> = {
  kind: "file";
  method: "GET" | "POST";
  /** The parts in braces are fields of `input`. The other fields go after the question mark. */
  path: string;
  /** What the browser sends as body, only with POST. */
  sends: { types: readonly string[]; maxBytes: number } | null;
  /** The types of what comes back, or null when it is the JSON of `output`. */
  returns: readonly string[] | null;
  name: string;
  who: Who;
  input: Input;
  output: Output;
  errors: Errors;
};

export type Operation = Reading | Writing | FileRoute;

type None = Record<never, never>;

export function reading<Input extends z.ZodType, Output extends z.ZodType, Errors extends Refusals = None>(
  fields: Fields<Input, Output, Errors> & { live?: boolean },
): Reading<Input, Output, Errors> {
  return { kind: "reading", live: false, who: "user", errors: {} as Errors, ...fields };
}

export function writing<Input extends z.ZodType, Output extends z.ZodType, Errors extends Refusals = None>(
  fields: Fields<Input, Output, Errors> & { undo?: boolean; redraws?: boolean },
): Writing<Input, Output, Errors> {
  return { kind: "writing", undo: false, redraws: true, who: "user", errors: {} as Errors, ...fields };
}

export function fileRoute<Input extends z.ZodType, Output extends z.ZodType | null = null, Errors extends Refusals = None>(
  fields: Omit<Fields<Input, z.ZodType, Errors>, "output"> & { output?: Output } & Pick<FileRoute, "method" | "path"> &
    Partial<Pick<FileRoute, "sends" | "returns">>,
): FileRoute<Input, Output, Errors> {
  return { kind: "file", sends: null, returns: null, who: "user", errors: {} as Errors, output: null as Output, ...fields };
}

// ---------- what goes over the wire ----------

/** What the caller writes. */
export type InputOf<Op extends Operation> = z.input<Op["input"]>;
/** What the operation gives back. */
export type OutputOf<Op extends Operation> = Op["output"] extends z.ZodType ? z.output<Op["output"]> : null;

type AllErrors<Op extends Operation> = Op["errors"] & typeof always;
/** Every refusal of an operation, with the details of each one. */
export type ErrorOf<Op extends Operation> = {
  [Code in keyof AllErrors<Op> & string]: { code: Code; details: AllErrors<Op>[Code] extends z.ZodType ? z.output<AllErrors<Op>[Code]> : never };
}[keyof AllErrors<Op> & string];

/** The only shape of an answer. A refusal is a value and never an exception, so no screen can forget it. */
export type Result<Op extends Operation> =
  | { ok: true; data: OutputOf<Op>; changeId: string | null }
  | { ok: false; error: ErrorOf<Op> };

/**
 * What the browser sends to a Server Action. It makes `changeId` at the first press and keeps it, with its input, until an answer arrives.
 * Without an answer, or with `busy` or `unexpected`, the next press sends the same two again: what was saved the first time is not saved twice.
 * An input that has changed gets a new one. Beside it goes the person for whom the page was drawn (docs/backend/01-architecture.md, "What stays right on
 * the screen").
 */
export type Call<Op extends Writing> = { changeId: string; input: InputOf<Op> };

/** The schema of an answer, for the tests and for the browser when it reads JSON. */
export function resultOf(operation: Operation): z.ZodType {
  const refusals = Object.entries({ ...always, ...operation.errors }).map(([code, details]) =>
    z.strictObject({ ok: z.literal(false), error: z.strictObject({ code: z.literal(code), details }) }),
  );
  const done = z.strictObject({ ok: z.literal(true), data: operation.output ?? z.null(), changeId: z.uuid().nullable() });
  return z.union([done, ...refusals]);
}
