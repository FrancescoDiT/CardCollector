// The only file of src/server that knows Next.js: it joins the operations to the pages, to the actions and to the routes.
import "server-only";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import type { Call, FileRoute, Operation, Reading, Result, Writing } from "@/contracts/core.ts";
import { ASKED, BUILD, DRAWN_FOR } from "@/lib/asked.ts";
import { fromHere, openedAt } from "./address.ts";
import { db, sql } from "./db.ts";
import { line, unexpected, type Guest, type KeepSession } from "./operation.ts";
import { sessionNow, viewerNow, writeCookie, type Viewer } from "./session.ts";

type Refused = { ok: false; error: { code: string; details: unknown } };
const refused = (code: string): Refused => ({ ok: false, error: { code, details: {} } });

/** The log says with which address the app was opened, because with one that has to be in `APP_ORIGIN` every change is refused and the app looks healthy. */
function wrongOrigin({ name }: Operation, headers: Headers) {
  line({ operation: name, result: "wrongOrigin", origin: headers.get("origin"), openedAt: openedAt(headers)?.origin ?? null });
  return refused("wrongOrigin");
}

/**
 * Who is asking. Nobody also when somebody else has signed in from another tab: what a page sends belongs to the person for whom it was drawn.
 * A picture does not say it, because its address is in the page. After a registration the browser says nobody: it saves the language of the new account.
 */
async function asking(drawnFor: string | null) {
  const viewer = await viewerNow();
  return drawnFor === null || drawnFor === viewer?.userId ? viewer : null;
}

// ---------- pages ----------

/** The error of a block. In production React sends the browser only its digest, so the code and the reference go there: `known` of later.tsx reads them. */
function failed({ code, details }: { code: string; details: unknown }) {
  const { reference } = details as { reference?: string };
  return Object.assign(new Error(code), { digest: reference ? `${code}:${reference}` : code });
}

/** To the login, with the page that was asked for, so the person comes back to it. */
async function toLogin(): Promise<never> {
  const asked = (await headers()).get(ASKED);
  redirect(asked && asked !== "/" ? `/login?${new URLSearchParams({ to: asked })}` : "/login");
}

/** The build that is running. In development there is none. */
const build = (() => {
  try {
    return readFileSync(join(/* turbopackIgnore: true */ process.cwd(), ".next", "BUILD_ID"), "utf8").trim();
  } catch {
    return "development";
  }
})();

/**
 * What the root layout gives to the browser: `<Fresh {...(await drawing())}>{children}</Fresh>` (src/lib/live.tsx). A number for each time that the
 * server draws the page, because with another one the browser reads again what it had read by itself. The build that drew it, and the person for whom.
 */
export async function drawing() {
  await connection();
  return { drawing: randomUUID(), build, drawnFor: (await viewerNow())?.userId ?? null };
}

/** What a page shows. A refusal never reaches it: "not found" and the login are pages of their own, the rest is an error of the block. */
export async function pageData<Op extends Reading>(read: (viewer: Viewer) => Promise<Result<Op>>) {
  await connection(); // without it a page that reads nothing of the request is made once by the build, and is the same for everybody
  const viewer = await viewerNow();
  if (!viewer) return toLogin();
  const result = await read(viewer);
  if (result.ok) return result.data;
  const error = result.error as Refused["error"];
  const { code } = error;
  // In a page the input comes from the address, so a wrong one is an address that does not exist.
  if (code === "notFound" || code === "invalidInput") notFound();
  if (code === "signedOut") return toLogin();
  throw failed(error);
}

/** The same for the pages without a session: the login and the registration. */
export async function guestData<Op extends Reading>(read: () => Promise<Result<Op>>) {
  await connection();
  const result = await read();
  if (result.ok) return result.data;
  throw failed(result.error as Refused["error"]);
}

// ---------- Server Actions ----------

/** The refusals of a page that was already old. It is drawn again in the same answer, so no screen has to ask for it. */
const OLD_PAGE = new Set(["alreadyUndone", "changedMeanwhile", "notEnoughFree", "notFound"]);

/** Makes a Server Action. What fails before the operation starts, for example without a database, is an answer too. */
function serverAction<Op extends Writing>(contract: Op, write: (call: Call<Op>, keepSession: KeepSession, drawnFor: string | null) => Promise<Result<Op> | Refused>) {
  return async (call: Call<Op>, drawnFor: string | null): Promise<Result<Op>> => {
    try {
      if (!fromHere(await headers())) return wrongOrigin(contract, await headers()) as Result<Op>;
      let session: string | null | undefined;
      const result = await write(call, (token) => (session = token), drawnFor);
      if (result.ok && session !== undefined) await writeCookie(session);
      if (result.ok ? contract.redraws : OLD_PAGE.has(result.error.code)) refresh();
      return result as Result<Op>;
    } catch (error) {
      return unexpected({ operation: contract.name }, error) as Result<Op>;
    }
  };
}

type Write<Op extends Writing, Who> = ((who: Who, call: Call<Op>, keepSession?: KeepSession) => Promise<Result<Op>>) & { contract: Op };

export const action = <Op extends Writing>(write: Write<Op, Viewer>) =>
  serverAction(write.contract, async (call, keepSession, drawnFor) => {
    const viewer = await asking(drawnFor);
    return viewer ? write(viewer, call, keepSession) : refused("signedOut");
  });

export const guestAction = <Op extends Writing>(write: Write<Op, Guest>) =>
  serverAction(write.contract, async (call, keepSession) => write({ sessionId: await sessionNow(), userAgent: (await headers()).get("user-agent") }, call, keepSession));

// ---------- routes ----------

const STATUS: Readonly<Record<string, number>> = {
  invalidInput: 400, signedOut: 401, wrongOrigin: 403, notFound: 404, tooManyPhotos: 409, fileTooLarge: 413, notAPicture: 415, notText: 415,
  emptyFile: 422, tooManyRows: 422, tooManyColumns: 422, unexpected: 500, busy: 503, sourceNotAnswering: 503,
};
const send = (body: { ok: true } | Refused) => guarded(Response.json(body, { status: body.ok ? 200 : (STATUS[body.error.code] ?? 409) }));

/** Nothing on the way keeps a copy, unless the operation says so, and no browser takes the bytes for something else. */
function guarded(answer: Response) {
  if (!answer.headers.has("Cache-Control")) answer.headers.set("Cache-Control", "private, no-store");
  answer.headers.set("X-Content-Type-Options", "nosniff");
  return answer;
}

/**
 * `GET /api/health`. "ok" when the app can read its database, and 503 without it. Docker asks it without a session. An open page asks it before it reads
 * itself again (src/lib/reread.ts) and says for whom it was drawn: 401 when the session is not of that person any more. Every answer has the build.
 */
export async function health(request: Request) {
  const drawnFor = request.headers.get(DRAWN_FOR);
  const [status, word] = await sql`SELECT 1`.execute(db)
    .then(async () => (drawnFor === null || (await asking(drawnFor)) ? ([200, "ok"] as const) : ([401, "signed out"] as const)))
    .catch(() => [503, "no database"] as const);
  return guarded(new Response(word, { status, headers: { [BUILD]: build } }));
}

type Params = { params: Promise<Record<string, string>> };
type Answer = { ok: true; data: unknown } | Refused;

/** The same steps for every route: what fails before the operation starts is an answer too. */
const route = (operation: (params: Record<string, string>) => string, work: (request: Request, params: Record<string, string>) => Promise<Response>) =>
  async (request: Request, { params }: Params) => {
    const words = await params;
    try {
      return await work(request, words);
    } catch (error) {
      return send(unexpected({ operation: operation(words) }, error));
    }
  };

/** GET /api/read/<name>?input=<json>, for the live readings of a list. A writing has no address here, and neither has a reading that is not live. */
export function readRoute(operations: readonly { contract: Operation }[]) {
  type Live = ((viewer: Viewer, input: unknown) => Promise<Answer>) & { contract: Reading };
  const live = new Map(
    operations.filter((one): one is Live => one.contract.kind === "reading" && one.contract.live).map((read) => [read.contract.name, read]),
  );
  return route(() => "api/read", async (request, { operation = "" }) => {
    const viewer = await asking(request.headers.get(DRAWN_FOR));
    if (!viewer) return send(refused("signedOut"));
    const read = live.get(operation);
    if (!read) return send(refused("notFound"));
    let input: unknown = null; // refused by every contract
    try {
      input = JSON.parse(new URL(request.url).searchParams.get("input") ?? "{}");
    } catch {}
    return send(await read(viewer, input));
  });
}

const REST = 12 * 1024 * 1024; // a little more than the largest file that a route takes
const SILENCE = 2_000; // milliseconds without a byte: who has stopped sending waits only for the answer

/** Reads and throws away what is left of a refused file. A connection that closes while the file is still arriving can lose the answer, and the page would not know why. */
async function readRest({ body, bodyUsed }: Request) {
  if (!body || bodyUsed || body.locked) return;
  const reader = body.getReader();
  for (let read = 0; read < REST; ) {
    const silence = Promise.withResolvers<null>();
    const timer = setTimeout(silence.resolve, SILENCE, null);
    const next = await Promise.race([reader.read(), silence.promise]);
    clearTimeout(timer);
    if (next?.done) return;
    if (!next) break;
    read += next.value.length;
  }
  void reader.cancel().catch(() => {});
}

type FileOf<Who> = ((who: Who, input: unknown, request: Request) => Promise<Answer>) & { contract: FileRoute };

/** The route of a file: `export const GET = serve(photos.picture)`. The input is made of the pieces of the address and of what is after the question mark. */
export const serve = (file: FileOf<Viewer> | FileOf<null>) =>
  route(() => file.contract.name, async (request, params) => {
    const { method, who, output } = file.contract;
    const refuse = async (answer: Refused) => {
      await readRest(request).catch(() => {});
      return send(answer);
    };
    if (method === "POST" && !fromHere(request.headers)) return refuse(wrongOrigin(file.contract, request.headers));
    const viewer = who === "guest" ? null : await asking(request.headers.get(DRAWN_FOR));
    if (who !== "guest" && !viewer) return refuse(refused("signedOut"));
    const input = { ...Object.fromEntries(new URL(request.url).searchParams), ...params };
    const result = await (file as FileOf<Viewer | null>)(viewer, input, request);
    if (result.ok) return output ? send(result) : guarded(result.data as Response);
    // An address that is badly written is an address that does not exist.
    return refuse(method === "GET" && result.error.code === "invalidInput" ? refused("notFound") : result);
  });
