// The order of what the import sends and shows, with a server that answers when the test wants. The screen itself is in test/browser/import.spec.ts.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keepDraft, type Draft, type Row } from "@/features/import/keeper.ts";

const STILL = 1_000;
const counts = { rows: 1, ready: 1, copies: 1, choose: 0, missing: 0, bad: 0, alreadyThere: 0 };
const ok = <Data,>(data: Data) => ({ ok: true as const, data, changeId: null });

/** One draft on a server that needs `wait` for each answer, and a window that shows it. */
function start(text = "LOB-005") {
  const server = { draftId: 1, turn: 1, text, day: "2026-01-01", wait: 10, sent: [] as string[] };
  const later = () => new Promise((done) => setTimeout(done, server.wait));
  const draft = () => ({ draftId: String(server.draftId), turn: server.turn, separator: ";", header: false, columns: [{ title: null, field: "code", values: [] }], day: server.day, kind: "pack", counts, done: null }) as unknown as Draft;
  const refused = (code: string) => Response.json({ ok: false, error: { code, details: {} } });
  vi.stubGlobal("fetch", async (address: string, { method, body }: { method?: string; body?: Blob } = {}) => {
    if (method !== "POST") {
      const now = server.text;
      await later();
      return new Response(now);
    }
    const corrects = new URL(address, "http://app").searchParams.get("corrects");
    const words = await body!.text();
    server.sent.push(`${corrects}: ${words}`);
    const known = corrects === null || corrects === String(server.draftId);
    if (known) Object.assign(server, corrects === null ? { draftId: server.draftId + 1, turn: 1 } : { turn: server.turn + 1 }, { text: words });
    const answer = known ? Response.json(ok(draft())) : refused("notFound");
    await later();
    return answer;
  });
  const asked = vi.fn(async () => { const next = draft(); await later(); keeper.show(next); });
  const yes = vi.fn(async () => ok({ rows: 1, copies: 1 }));
  const keeper = keepDraft({
    onColumns: async ({ input }) => { server.day = input.day; server.turn++; const data = draft(); await later(); return ok(data) as never; },
    onChoose: async ({ input }) => { const turn = ++server.turn; await later(); return ok({ row: { line: input.line } as Row, counts, turn }) as never; },
    onConfirm: yes as never,
  }, asked, () => {});
  keeper.show(draft());
  return { server, keeper, asked, yes, box: () => keeper.seen().text, settled: () => keeper.seen().settled };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("the box waits for the text of the draft, and then the yes is on", async () => {
  const { box, settled } = start();
  expect([box(), settled()]).toEqual([null, false]);
  await pass(100);
  expect([box(), settled()]).toEqual(["LOB-005", true]);
});

test("one text at a time: the newest one waits, and the ones in between never leave", async () => {
  const { server, keeper, yes, settled } = start();
  await pass(100);
  server.wait = 5_000;
  keeper.type("one");
  await pass(STILL);
  keeper.type("two");
  await pass(STILL);
  keeper.type("three");
  await pass(STILL);
  expect(server.sent).toEqual(["1: one"]);
  expect(settled()).toBe(false);
  const pressed = keeper.bringIn(); // in the line after the text, before its page
  await pass(30_000);
  expect(await pressed).toBeNull();
  expect(yes).not.toHaveBeenCalled();
  expect(server.sent).toEqual(["1: one", "1: three"]);
  expect([keeper.seen().text, settled()]).toEqual(["three", true]);
});

test("an answer never writes in a box whose text has not left", async () => {
  const { server, keeper, box, asked } = start();
  await pass(100);
  Object.assign(server, { turn: 2, text: "of another window", wait: 500 });
  void asked();
  await pass(600); // the new page is there, and its text is on the way
  keeper.type("mine");
  await pass(500);
  expect(box()).toBe("mine");
  await pass(5_000);
  expect([server.text, box()]).toEqual(["mine", "mine"]);
});

test("when another window has opened another draft, the text goes again to that one", async () => {
  const { server, keeper, settled } = start();
  await pass(100);
  Object.assign(server, { draftId: 7, turn: 1, text: "of another window" });
  keeper.type("mine");
  await pass(STILL + 500);
  expect(server.sent).toEqual(["1: mine", "7: mine"]);
  expect([keeper.seen().text, keeper.seen().problem, settled()]).toEqual(["mine", null, true]);
});

test("after a choice whose number is not the next one, the yes waits for the page of the other change", async () => {
  const { server, keeper, yes, settled } = start();
  await pass(100);
  Object.assign(server, { turn: 2, day: "2026-02-02", wait: 300 });
  void keeper.choose(1, "9");
  await pass(350); // the answer has come, and the page has not
  expect(settled()).toBe(false);
  await pass(0);
  const pressed = keeper.bringIn();
  await pass(100);
  expect(await pressed).toBeNull();
  expect(yes).not.toHaveBeenCalled();
  await pass(2_000);
  expect([keeper.seen().draft?.day, settled()]).toEqual(["2026-02-02", true]);
  void keeper.bringIn();
  await pass(100);
  expect(yes).toHaveBeenCalledOnce();
});

test("a column and a card one after the other are both kept, and an old page does not take them back", async () => {
  const { server, keeper, asked, settled } = start();
  await pass(100);
  server.wait = 200;
  void asked(); // it has read the draft before the two changes
  keeper.setColumns({ day: "2026-03-03" }, true);
  await pass(250);
  expect([keeper.seen().wish?.day, settled()]).toEqual(["2026-03-03", false]);
  void asked();
  await pass(500);
  expect([keeper.seen().draft?.day, keeper.seen().wish, settled()]).toEqual(["2026-03-03", null, true]);
  void keeper.choose(1, "9");
  await pass(250);
  expect([keeper.seen().rows.size, settled()]).toEqual([1, true]);
});

test("who leaves while it waits does not lose the last words", async () => {
  const { server, keeper } = start();
  await pass(100);
  keeper.type("last words");
  keeper.leave();
  await pass(100);
  expect(server.sent).toEqual(["1: last words"]);
});
