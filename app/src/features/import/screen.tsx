"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { BackLink } from "@/components/app/back-link.tsx";
import { Waiting } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import { useT } from "@/i18n/use-t.ts";
import { reread } from "@/lib/reread.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { StepBones } from "./bones.tsx";
import { Around, type Actions } from "./context.ts";
import { keepDraft } from "./keeper.ts";
import { SourcePanel } from "./source-panel.tsx";

/** The import of a file. The box and what this window knows of the draft are around the block of the server, so they stay also when that one fails. */
export function ImportScreen({ children, ...actions }: Actions & { children: ReactNode }) {
  const t = useT("importFile");
  const words = useT("common");
  const router = useRouter();
  const area = useKeptFocus<HTMLDivElement>();
  const [keeper] = useState(() => keepDraft(actions, () => reread(router), sayRefused));
  const seen = useSyncExternalStore(keeper.listen, keeper.seen, keeper.seen);
  const saidRef = useRef<string | number>(undefined);
  const [correcting, setCorrecting] = useState(false); // the box opens with the cursor in it
  useEffect(() => () => keeper.leave(), [keeper]);
  const { draft, text, problem } = seen;
  return (
    <Around value={{ keeper, seen, actions, correct: () => setCorrecting(true), saidRef }}>
      <div ref={area} tabIndex={-1} className="outline-none">
        <Page>
          <BackLink href="/cards/add">{words("action.add")}</BackLink>
          <PageHeader title={words("nav.import")} description={t("text")} />
          {!draft?.done && <SourcePanel correcting={correcting} onFocus={() => setCorrecting(false)} />}
          {children}
          {draft === null && !problem && (text === null || text.trim() !== "" || seen.opening !== null) && <Waiting><StepBones /></Waiting>}
          <PricesNote />
        </Page>
      </div>
    </Around>
  );
}
