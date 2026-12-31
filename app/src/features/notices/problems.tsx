"use client";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { MomentText } from "@/components/app/moment.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { problems } from "@/contracts/health.ts";
import { useT } from "@/i18n/use-t.ts";

type Problem = OutputOf<typeof problems>["problems"][number];

const LOGS: Partial<Record<Problem["part"], string>> = { prices: "docker compose logs prices jobs", backup: "docker compose logs backup", restoreTest: "docker compose logs backup" };
const FIRST_IMPORT = "docker compose exec jobs node jobs.js status";

/** What does not work on the server: what it means, when it worked the last time and where to look. A line goes away by itself, so it cannot be read. */
export function ProblemLines({ all, onOpen }: { all: readonly Problem[]; onOpen: () => void }) {
  return <ul className="mt-1">{all.map((problem) => <li key={`${problem.part} ${problem.game}`} className="flex items-start gap-3 px-2 py-1.5"><Line problem={problem} onOpen={onOpen} /></li>)}</ul>;
}

function Line({ problem: { part, game, lastGood }, onOpen }: { problem: Problem; onOpen: () => void }) {
  const t = useT("notices.problem");
  const words = useT("common.game");
  const named = { game: game ? words(game) : "" };
  const first = part === "catalogue" && lastGood === null; // it was started by hand, so the log of the daily work has nothing
  return (
    <>
      <span className="flex w-9 shrink-0 justify-center"><TriangleAlertIcon aria-hidden className="mt-0.5 size-4 text-negative" /></span>
      <div className="min-w-0 flex-1 space-y-1 text-xs text-muted-foreground">
        <p className="text-sm font-medium text-foreground">{t(!first ? part : game === "yugioh" ? "yugipediaNever" : "catalogueNever", named)}</p>
        {part !== "disk" && !first && <p>{lastGood ? <Worked at={lastGood} /> : t("never")}</p>}
        <p>{t(part === "disk" ? "lookDisk" : first ? "lookImport" : "look")} <Code>{part === "disk" ? "DATA_DIR/photos" : first ? FIRST_IMPORT : (LOGS[part] ?? "docker compose logs jobs")}</Code></p>
        {game && !first && <p><AppLink prefetch={false} href="/settings#prices" onClick={onOpen} className="rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">{t("sources")}</AppLink></p>}
      </div>
    </>
  );
}

/** Stands for the moment in the sentence. No text has it. */
const HOLE = "\u0000";
function Worked({ at }: { at: string }) {
  const [before, after] = useT("notices.problem")("worked", { date: HOLE }).split(HOLE);
  return <>{before}<MomentText value={at} />{after}</>;
}

const Code = ({ children }: { children: ReactNode }) => <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[11px] break-words text-foreground">{children}</code>;
