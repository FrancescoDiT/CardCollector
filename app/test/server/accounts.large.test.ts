// How long the accounts and the settings take with 163,000 cards, 10,000 kinds of copies and three years of prices loaded. The limits are in "Speed" of
// 01-architecture.md: 200 ms to read, 100 ms to write. A change that asks for the password computes one or two hashes before its transaction.
import { beforeAll, expect, test, vi } from "vitest";
import * as accounts from "@/server/accounts/accounts.ts";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import { viewerOf } from "@/server/session.ts";
import * as settings from "@/server/settings/settings.ts";
import { PASSWORD } from "../database/people.ts";
import { asOwner } from "./cards.ts";
import { call, done, mario } from "./help.ts";
import { quick } from "./times.ts";

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await sql`INSERT INTO auth.session (token_hash, user_id, expires_at) SELECT CASE n WHEN 0 THEN decode(${mario.sessionId}, 'hex') ELSE sha256(n::text::bytea) END, ${mario.userId}, now() + interval '1 day' FROM generate_series(0, 49) n`.execute(db);
  await asOwner((owner) => owner.query(`
    INSERT INTO ingest.sync_run (job, source_id, source_version, status, stats, started_at, finished_at)
    SELECT 'prices', (SELECT source_id FROM ingest.source WHERE code = 'cardmarket'), (current_date - n)::text, 'ok', jsonb_build_object('game', game), now() - n * interval '1 day', now() - n * interval '1 day'
      FROM generate_series(0, 1095) n, unnest('{yugioh,pokemon,magic}'::text[]) game`));
  await sql`UPDATE portfolio.app_user SET currency = 'USD' WHERE user_id = ${mario.userId}`.execute(db);
});

test("who is asking, at the start of every request", async () => {
  expect(await viewerOf(mario.sessionId)).toMatchObject({ userName: "mario", pricesDay: mario.today, currency: "USD" });
  await quick(20, "who is asking", () => viewerOf(mario.sessionId));
});

test("the account page and the list of the administrator", async () => {
  expect(done(await accounts.profile(mario, {})).data).toMatchObject({ empty: false });
  await quick(200, "the account page and the list", async () => {
    done(await accounts.profile(mario, {}));
    done(await accounts.sessions(mario, {}));
    done(await accounts.list(mario, {}));
  });
});

test("a change of the settings, back to defaults with its undo, and a sign in", async () => {
  await quick(100, "a change of the settings", async () => done(await settings.change(mario, call({ currency: "USD", palette: "felt" }))));
  await quick(300, "back to defaults, and its undo", async () => {
    done(await settings.change(mario, call({ palette: "foil" })));
    done(await undo(mario, call({ changeId: done(await settings.reset(mario, call({}))).changeId! })));
  });
  await quick(200, "a sign in", async () => done(await accounts.signIn({ sessionId: null, userAgent: null }, call({ name: "mario", password: PASSWORD }), () => {})));
});
