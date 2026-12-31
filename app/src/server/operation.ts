// What every operation does before and after its own work: who can call it, the check of the input, the transaction, the refusals, the undo, the log.
import "server-only";
import type { z } from "zod";
import * as changes from "@/contracts/changes.ts";
import type { Call, FileRoute, Operation, Reading, Refusals, Result, Writing } from "@/contracts/core.ts";
import type { always } from "@/contracts/errors.ts";
import { ChangeId } from "@/contracts/values.ts";
import { canStartAgain, db, ruleOf, sql, waitedTooLong, type Trx } from "./db.ts";
import type { Viewer } from "./session.ts";
import { self, type Subject } from "./subject.ts";

type InputOf<Op extends Operation> = z.output<Op["input"]>;
export type DataOf<Op extends Operation> = Op["output"] extends z.ZodType ? z.input<Op["output"]> : null;

// ---------- refusals ----------

/** Stops an operation, and with it its transaction. `answer` turns it into a value, so no caller ever sees it. */
class Refusal extends Error {
  readonly code: string;
  readonly details: unknown;
  constructor(code: string, details: unknown = {}) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

type DetailsOf<Errors, Code extends keyof Errors> = Errors[Code] extends z.ZodType ? z.input<Errors[Code]> : never;
type Arguments<Details> = Record<never, never> extends Details ? [] : [details: Details];

/** Only the codes that the contract lists, each one with its own details. */
export type Refuse<Errors extends Refusals> = <Code extends keyof Errors & string>(code: Code, ...details: Arguments<DetailsOf<Errors, Code>>) => never;

const refuse = (code: string, details?: unknown): never => {
  throw new Refusal(code, details);
};

// ---------- the answer and the log ----------

export const line = (rest: object) => console.log(JSON.stringify({ at: new Date().toISOString(), ...rest }));
const told = (error: unknown) => ({ error: String(error), stack: error instanceof Error ? error.stack : undefined });

type Refused = { ok: false; error: { code: string; details: unknown } };
type Answer = { ok: true; data: unknown; changeId: string | null } | Refused;
type Done = { data: unknown; changeId?: string | null };

/** The log has everything under a reference, the person only the reference. */
export function unexpected(rest: object, error: unknown): Refused {
  const reference = crypto.randomUUID();
  line({ ...rest, result: "unexpected", reference, ...told(error) });
  return { ok: false, error: { code: "unexpected", details: { reference } } };
}

/** Runs an operation and gives back a value in every case. Writes one line in the log, never with the input. */
async function answer(name: string, user: string | null, work: () => Promise<Done>, explain?: (rule: string) => unknown): Promise<Answer> {
  const start = performance.now();
  const about = () => {
    const ms = Math.round(performance.now() - start);
    return { operation: name, user, ms, ...(ms > 500 && { slow: true }) };
  };
  try {
    const { data, changeId = null } = await work();
    line({ ...about(), result: "ok" });
    return { ok: true, data, changeId };
  } catch (error) {
    let thrown = error;
    // The database says only the name of the refused rule. What it means for the person is said by the operation, after the transaction, so it can read.
    const rule = ruleOf(error);
    if (rule && explain) {
      try {
        await explain(rule);
      } catch (explained) {
        thrown = explained;
      }
    }
    if (!(thrown instanceof Refusal)) return unexpected(about(), thrown);
    line({ ...about(), result: thrown.code });
    return { ok: false, error: { code: thrown.code, details: thrown.details } };
  }
}

function checked<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  return refuse("invalidInput", { issues: result.error.issues.map(({ path, code }) => ({ path: path.join("."), issue: code })) });
}

/** For everybody else an operation of the administrator does not exist. */
function allowed({ who }: Operation, viewer: Viewer) {
  if (who === "administrator" && !viewer.administrator) refuse("notFound");
}

// ---------- readings ----------

type Context<Op extends Operation> = {
  /** Who looks: their language and their currency. */
  viewer: Viewer;
  /** Whose rows. It is the same person, except in the panel of the deleted users. */
  subject: Subject;
  refuse: Refuse<Op["errors"]>;
};
const contextOf = <Op extends Operation>(viewer: Viewer): Context<Op> => ({ viewer, subject: self(viewer), refuse: refuse as Context<Op>["refuse"] });

export function defineReading<Op extends Reading>(contract: Op, read: (context: Context<Op>, input: InputOf<Op>) => Promise<DataOf<Op>>) {
  const run = async (viewer: Viewer, input: z.input<Op["input"]>) =>
    (await answer(contract.name, viewer.userId, async () => {
      allowed(contract, viewer);
      return { data: await read(contextOf<Op>(viewer), checked(contract.input, input) as InputOf<Op>) };
    })) as Result<Op>;
  return Object.assign(run, { contract });
}

// ---------- transactions ----------

/** What is outside the database, for example a file. It runs only once the transaction is saved. */
type After = (work: () => Promise<unknown>) => void;

/** One transaction, again from the start when PostgreSQL stops it to let another one go on. `name` is for the log. */
export async function transaction<T>(name: string, work: (trx: Trx, after: After) => Promise<T>): Promise<T> {
  for (let left = 3; ; left--) {
    const later: Parameters<After>[0][] = [];
    let result: T;
    try {
      result = await db.transaction().execute((trx) => work(trx, (next) => later.push(next)));
    } catch (error) {
      if (canStartAgain(error) && left > 0) continue;
      if (canStartAgain(error) || waitedTooLong(error)) return refuse("busy");
      throw error;
    }
    // The change is saved by now, so an error here cannot become a refusal.
    for (const next of later) await next().catch((error: unknown) => line({ operation: name, result: "saved, but not what comes after", ...told(error) }));
    return result;
  }
}

/** The same with the lock on the person, always first: their changes wait for each other, so what is read after it stays true until the end. */
export const withLock = <T>(name: string, { userId }: Viewer, work: (trx: Trx, after: After) => Promise<T>) =>
  transaction(name, async (trx, after) => {
    const { rows } = await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${userId} AND deleted_at IS NULL FOR NO KEY UPDATE`.execute(trx);
    return rows.length === 0 ? refuse("signedOut") : work(trx, after);
  });

// ---------- writings ----------

/** Keeps a new session in the cookie of this browser, or takes the cookie away with null. It counts only when the operation works. The token is never in the answer. */
export type KeepSession = (token: string | null) => void;
const noCookie: KeepSession = () => {
  throw new Error("this call has no browser");
};

type WritingContext<Op extends Writing, Ready> = Context<Op> & {
  trx: Trx;
  /** Of this press of the button. It is also the name of the change in `portfolio.change`. */
  changeId: string;
  after: After;
  /** What `prepare` found. */
  ready: Ready;
  keepSession: KeepSession;
};

type UndoContext<Before> = {
  viewer: Viewer;
  trx: Trx;
  /** The change to take back. Its row already says that it is undone. */
  changeId: string;
  /** What the writing kept. */
  before: Before;
  refuse: Refuse<Pick<typeof changes.undo.errors, "undoRefused">>;
  /** Something that did not come back as it was. */
  note: (note: z.input<typeof changes.UndoNote>) => void;
  after: After;
};

type Undo<Before> = {
  undo: (context: UndoContext<Before>) => Promise<void>;
  /** For each rule that the database can refuse during the undo, what to tell the person. */
  explainUndo?: Record<string, (context: Pick<UndoContext<Before>, "viewer" | "refuse">) => unknown>;
};

type Rest<Op extends Writing, Before, Ready> = Partial<Undo<Before>> & {
  /**
   * Before the transaction and without the lock: for what must stay also when the writing is refused, and for what takes time.
   * When it reads its input, write the three types, `defineWriting<typeof contract, Before, Ready>`. Otherwise TypeScript does not find `Ready`, and says that `ready` can be undefined.
   */
  prepare?: (context: Context<Op>, input: InputOf<Op>) => Promise<Ready>;
  /** For each rule that the database can refuse, what to tell the person. */
  explain?: Record<string, (context: Context<Op>, input: InputOf<Op>) => unknown>;
};

export function defineWriting<Op extends Writing, Before extends object, Ready = undefined>(
  contract: Op,
  /** `before` is what the undo needs. Null says that there was nothing to change, so there is nothing to undo either. */
  write: (context: WritingContext<Op, NoInfer<Ready>>, input: InputOf<Op>) => Promise<{ data: DataOf<Op>; before?: Before | null }>,
  rest: Rest<Op, NoInfer<Before>, Ready> = {},
) {
  const { undo, explainUndo, prepare, explain } = rest;
  if (contract.undo !== Boolean(undo)) throw new Error(`${contract.name}: the contract and the code disagree about the undo`);

  const run = async (viewer: Viewer, call: Call<Op>, keepSession = noCookie) => {
    const context = contextOf<Op>(viewer);
    let input!: InputOf<Op>;
    const work = async (): Promise<Done> => {
      allowed(contract, viewer);
      input = checked(contract.input, call?.input) as InputOf<Op>;
      const changeId = checked(ChangeId, call?.changeId);
      const ready = (await prepare?.(context, input)) as Ready;
      return withLock(contract.name, viewer, async (trx, after) => {
        const isThis = { user_id: viewer.userId, change_id: changeId };
        if (contract.undo) {
          const { numInsertedOrUpdatedRows: written } = await trx
            .insertInto("portfolio.change")
            .values({ ...isThis, operation: contract.name })
            .onConflict((conflict) => conflict.doNothing())
            .executeTakeFirstOrThrow();
          if (!written) {
            // The same call arrived twice, for example because its answer was lost. Nothing is written again, and it gets the answer of the first one.
            const first = { ...isThis, operation: contract.name };
            const { answer: data } = await trx.selectFrom("portfolio.change").select("answer").where((row) => row.and(first)).executeTakeFirstOrThrow();
            return { data, changeId };
          }
        }
        const { data, before } = await write({ ...context, trx, changeId, after, ready, keepSession }, input);
        if (!contract.undo) return { data };
        if (before === null) {
          await trx.deleteFrom("portfolio.change").where((row) => row.and(isThis)).execute();
          return { data };
        }
        await trx.updateTable("portfolio.change").set({ before: JSON.stringify(before ?? {}), answer: JSON.stringify(data) }).where((row) => row.and(isThis)).execute();
        return { data, changeId };
      });
    };
    return (await answer(contract.name, viewer.userId, work, (rule) => explain?.[rule]?.(context, input))) as Result<Op>;
  };
  return Object.assign(run, { contract, takeBack: undo ? { undo, explainUndo } : null });
}

/** Until the end of the day after. An older row is still there only because other undos read it (WU-41, step 6). */
const inTime = sql<boolean>`made_at >= current_date - 1`;

/** `changes.undo`, for all the writings of a list. The browser sends the `changeId` that the writing gave back. */
export function defineUndo(operations: readonly { contract: Operation; takeBack?: unknown }[]) {
  const undos = new Map(operations.flatMap(({ contract, takeBack }) => (takeBack ? [[contract.name, takeBack as Undo<unknown>] as const] : [])));

  const run = async (viewer: Viewer, call: Call<typeof changes.undo>) => {
    let found: Undo<unknown> | undefined;
    const work = async (): Promise<Done> => {
      const { changeId } = checked(changes.undo.input, call?.input);
      const isThis = { user_id: viewer.userId, change_id: changeId };
      return withLock(changes.undo.name, viewer, async (trx, after) => {
        const change = await trx
          .updateTable("portfolio.change")
          .set({ undone_at: sql`clock_timestamp()` })
          .where((row) => row.and(isThis))
          .where(inTime)
          .where("undone_at", "is", null)
          .returning(["operation", "before"])
          .executeTakeFirst();
        if (!change) {
          const known = await trx.selectFrom("portfolio.change").select(sql<object[]>`before -> 'notes'`.as("notes")).where((row) => row.and(isThis)).where(inTime).executeTakeFirst();
          return known ? refuse("alreadyUndone", known) : refuse("notFound");
        }
        found = undos.get(change.operation);
        if (!found) throw new Error(`no undo for ${change.operation}`);
        const notes: z.input<typeof changes.UndoNote>[] = [];
        await found.undo({ viewer, trx, changeId, before: change.before, refuse, note: (note) => notes.push(note), after });
        // For a second call, when the first answer was lost. In `before`, because `answer` is still the one of the change itself.
        await trx.updateTable("portfolio.change").set({ before: sql`before || ${JSON.stringify({ notes })}::jsonb` }).where((row) => row.and(isThis)).execute();
        return { data: { notes } };
      });
    };
    return (await answer(changes.undo.name, viewer.userId, work, (rule) => found?.explainUndo?.[rule]?.({ viewer, refuse }))) as Result<typeof changes.undo>;
  };
  return Object.assign(run, { contract: changes.undo });
}

// ---------- files ----------

type FileContext<Op extends FileRoute> = {
  /** Also `busy`, for example for a second download while the first one goes on. */
  refuse: Refuse<Op["errors"] & Pick<typeof always, "busy">>;
  /** Of the request, for example `If-None-Match`. */
  headers: Headers;
  /** The bytes that the browser sends. It stops reading as soon as they are more than the contract allows. */
  body: () => Promise<Uint8Array<ArrayBuffer>>;
  /** Ends when the person goes away, also before the answer starts. What a long answer keeps open, as a transaction, has to end with it. */
  signal: AbortSignal;
};
/** The JSON of the contract, or the answer itself when the contract gives bytes. */
type Given<Op extends FileRoute> = Op["output"] extends z.ZodType ? DataOf<Op> : Response;

async function bodyOf({ sends }: FileRoute, { body, headers }: Request): Promise<Uint8Array<ArrayBuffer>> {
  if (!sends) throw new Error("the contract says that nothing is sent");
  const { maxBytes } = sends;
  if (Number(headers.get("content-length")) > maxBytes) refuse("fileTooLarge", { maxBytes });
  const parts: Uint8Array[] = [];
  let size = 0;
  // The header can be missing or wrong, so the bytes are counted too.
  if (body) {
    for await (const part of body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > maxBytes) refuse("fileTooLarge", { maxBytes });
      parts.push(part);
    }
  }
  return Buffer.concat(parts);
}

const fileContext = <Op extends FileRoute>(contract: Op, request: Request): FileContext<Op> => ({
  refuse: refuse as FileContext<Op>["refuse"],
  headers: request.headers,
  body: () => bodyOf(contract, request),
  signal: request.signal,
});

export function defineFile<Op extends FileRoute>(contract: Op, work: (context: Omit<Context<Op>, "refuse"> & FileContext<Op>, input: InputOf<Op>) => Promise<Given<Op>>) {
  const run = (viewer: Viewer, input: unknown, request: Request) =>
    answer(contract.name, viewer.userId, async () => {
      allowed(contract, viewer);
      return { data: await work({ ...contextOf<Op>(viewer), ...fileContext(contract, request) }, checked(contract.input, input) as InputOf<Op>) };
    });
  return Object.assign(run, { contract });
}

// ---------- without a session ----------

/** Who calls an operation of a guest: only what came with the request. */
export type Guest = {
  /** The hash of the cookie, valid or not. */
  sessionId: string | null;
  /** The header `User-Agent`, for the name of the browser in the list of the sessions (WU-13, step 5). */
  userAgent: string | null;
};

export function defineGuestReading<Op extends Reading>(contract: Op, read: (input: InputOf<Op>) => Promise<DataOf<Op>>) {
  const run = async (input: z.input<Op["input"]>) =>
    (await answer(contract.name, null, async () => ({ data: await read(checked(contract.input, input) as InputOf<Op>) }))) as Result<Op>;
  return Object.assign(run, { contract });
}

/** There is nobody to lock and nothing to undo, so the operation opens its own transactions. */
export function defineGuestWriting<Op extends Writing>(
  contract: Op,
  /** It can refuse with `busy` too, when more guests ask than the server can answer. */
  write: (context: { guest: Guest; refuse: Refuse<Op["errors"] & Pick<typeof always, "busy">>; keepSession: KeepSession }, input: InputOf<Op>) => Promise<DataOf<Op>>,
  explain: Record<string, (context: { refuse: Refuse<Op["errors"]> }) => unknown> = {},
) {
  const tools = { refuse: refuse as Refuse<Op["errors"] & Pick<typeof always, "busy">> };
  const run = async (guest: Guest, call: Call<Op>, keepSession = noCookie) => {
    const work = async () => ({ data: await write({ guest, ...tools, keepSession }, checked(contract.input, call?.input) as InputOf<Op>) });
    return (await answer(contract.name, null, work, (rule) => explain[rule]?.(tools))) as Result<Op>;
  };
  return Object.assign(run, { contract });
}

export function defineGuestFile<Op extends FileRoute>(contract: Op, work: (context: FileContext<Op>, input: InputOf<Op>) => Promise<Given<Op>>) {
  const run = (_: null, input: unknown, request: Request) =>
    answer(contract.name, null, async () => ({ data: await work(fileContext(contract, request), checked(contract.input, input) as InputOf<Op>) }));
  return Object.assign(run, { contract });
}
