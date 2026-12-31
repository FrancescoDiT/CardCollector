import "server-only";
import * as imports from "@/server/imports/imports.ts";
import { pageData } from "@/server/next.ts";
import { DraftSteps } from "./draft-steps.tsx";
import { questionOf, type Show } from "./show.ts";

/** The import that the person has started, also on another device, with its first rows. */
export async function OpenDraft({ show }: { show: Show }) {
  const { draft } = await pageData((viewer) => imports.draft(viewer, {}));
  if (!draft || (draft.done ? draft.done.leftOut === 0 : !draft.counts?.rows)) return <DraftSteps draft={draft} />;
  const input = questionOf({ draftId: draft.draftId, show: draft.done ? "leftOut" : show }, 1);
  return <DraftSteps draft={draft} rows={{ input, data: await pageData((viewer) => imports.rows(viewer, input)) }} />;
}
