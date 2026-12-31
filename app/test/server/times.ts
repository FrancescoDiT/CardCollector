// How long an operation takes, against its limit. The limits are the ones of "Speed" in 01-architecture.md, for a computer where nothing else runs. On a slower
// or a busy one `SLOWER=4` multiplies all of them by four, and `TIMES=1` writes the times at the end (test/database/times.ts).
import { basename } from "node:path";
import { expect, inject } from "vitest";
import { undo } from "@/server/changes/changes.ts";
import { keep } from "../database/times.ts";
import { call, done, mario } from "./help.ts";

const SLOWER = Number(process.env.SLOWER || 1);
/** The first time finds nothing ready, and the middle one of the others counts. With `SLOWER` three are enough: only what has become many times slower is looked for. */
const TURNS = SLOWER > 1 ? 4 : 6;

/** Does the work, and adds its time to the others. */
export async function timed<Answer>(times: number[], work: () => Promise<Answer>): Promise<Answer> {
  const start = performance.now();
  const answer = await work();
  times.push(performance.now() - start);
  return answer;
}

/** Looks at the middle time, without the first one. A time that is alone is taken as it is. Null is for what has no limit. */
export async function within(limit: number | null, what: string, times: number[]) {
  const measured = times.length > 1 ? times.slice(1).sort((a, b) => a - b) : times;
  const ms = measured[Math.floor(measured.length / 2)]!;
  if (process.env.TIMES) await keep(inject("database").run, { file: basename(expect.getState().testPath!, ".large.test.ts"), what, ms, limit });
  if (limit !== null) expect(ms, `${what}, in ms`).toBeLessThan(limit * SLOWER);
}

/** What is done only once, because it takes long. */
export async function once<Answer>(limit: number | null, what: string, work: () => Promise<Answer>): Promise<Answer> {
  const times: number[] = [];
  const answer = await timed(times, work);
  await within(limit, what, times);
  return answer;
}

/** Does the work some times. `prepare` comes before each one, and nobody measures it. */
export async function quick(limit: number, what: string, work: (turn: number) => Promise<unknown>, prepare?: () => Promise<unknown>) {
  const times: number[] = [];
  for (let turn = 0; turn < TURNS; turn++) {
    await prepare?.();
    await timed(times, () => work(turn));
  }
  await within(limit, what, times);
}

type Answer = { ok: true; data: unknown; changeId: string | null } | { ok: false; error: { code: string } };
/** Does a change and takes it back, some times. The undo has a limit of its own when it is another one. */
export async function quickAndBack(limit: number, what: string, change: () => Promise<Answer>, back = limit) {
  const [times, undos]: [number[], number[]] = [[], []];
  for (let turn = 0; turn < TURNS; turn++) {
    const { changeId } = done(await timed(times, change));
    const { data } = done(await timed(undos, () => undo(mario, call({ changeId: changeId! }))));
    expect(data.notes).toEqual([]);
  }
  await within(limit, what, times);
  await within(back, `${what}, and back`, undos);
}
