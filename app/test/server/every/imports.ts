import { db, sql } from "@/server/db.ts";
import * as imports from "@/server/imports/imports.ts";
import { version } from "../cards.ts";
import { samples, type Things } from "../every.ts";

/** The draft of test/database/people.ts after its import, with its rows 3, 4 and 5 left out. */
async function closed({ ImportDraftId: [draftId], ImportId: [importId] }: Things) {
  await sql`UPDATE portfolio.import_draft SET import_batch_id = ${importId} WHERE import_draft_id = ${draftId}`.execute(db);
  return draftId;
}
const columns = { separator: ";" as const, header: true, fields: ["code" as const, "quantity" as const], kind: "purchase" as const };

export default samples(imports, {
  upload: {
    inputs: ({ ImportDraftId: [corrects] }) => [{ fileName: "cards.csv", corrects: null }, { fileName: null, corrects }],
    body: () => "code;copies\nMRD-127;2\nBLCR-EN015;1\nLOB-005;3\n",
  },
  draft: { inputs: () => [{}] },
  text: { inputs: ({ ImportDraftId: [draftId] }) => [{ draftId }] },
  setColumns: {
    inputs: ({ who: { today: day }, ImportDraftId: [draftId] }) => [{ draftId, day, ...columns }, { draftId, day: "2024-02-29", ...columns, separator: ",", header: null, fields: null }],
  },
  rows: { inputs: ({ ImportDraftId: [draftId] }) => [...(["all", "ready", "choose", "missing", "bad", "leftOut"] as const).map((show) => ({ draftId, show, page: 1 })), { draftId, show: "all" as const, page: 9 }] },
  chooseCard: {
    inputs: async ({ ImportDraftId: [draftId] }) => [{ draftId, line: 3, printingId: (await version("BLCR-EN015", null, { name: "Crystal Beast Rainbow Dragon" })).printingId }, { draftId, line: 3, printingId: null }],
  },
  confirm: { inputs: ({ ImportDraftId: [draftId] }) => [{ draftId, turn: 1 }] },
  openLeftOut: { inputs: async (mine) => [{ draftId: await closed(mine) }] },
  discard: { inputs: ({ ImportDraftId: [draftId] }) => [{ draftId }] },
});
