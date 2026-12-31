"use client";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Form, TextField } from "@/components/app/form.tsx";
import { Window, WindowFoot } from "@/components/app/window.tsx";
import type { Filters, savedFilters } from "@/contracts/cards.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { NAME_LENGTH } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { useSender } from "@/lib/calls.ts";
import { useLabels } from "./labels.tsx";
import type { SavedFilter } from "./saved-filters.tsx";
import { useScreen } from "./screen.ts";

type Inside = { saved: SavedFilter | null; filters: Filters; all: OutputOf<typeof savedFilters> };

/** The name of the filters in use, to save them, or another name for `saved`. */
export function NameWindow({ open, onOpenChange, ...inside }: Inside & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT("cards.saved");
  const { textsOf } = useLabels();
  const { totals } = useScreen();
  const { saved, filters, all } = inside;
  const texts = saved ? textsOf(saved.filters, all.names) : totals ? textsOf(filters, totals.names) : [];
  return (
    <Window open={open} onOpenChange={onOpenChange} title={t(saved ? "renameTitle" : "save")} description={<span className="line-clamp-4">{texts.join(", ")}</span>} className="sm:max-w-md">
      <NameForm {...inside} texts={texts} done={() => onOpenChange(false)} />
    </Window>
  );
}

/** As many filters as fit in a name, with a number when the name is taken. */
function nameFrom(texts: readonly string[], taken: readonly string[]) {
  const room = NAME_LENGTH - 3;
  let name = "";
  for (const text of texts) {
    const longer = name ? `${name}, ${text}` : text.slice(0, room).trim();
    if (longer.length > room) break;
    name = longer;
  }
  const used = new Set(taken.map((one) => one.toLowerCase()));
  for (let n = 1; ; n++) {
    const free = n === 1 ? name : `${name} ${n}`;
    if (!used.has(free.toLowerCase())) return free;
  }
}

function NameForm({ saved, filters, all, texts, done }: Inside & { texts: readonly string[]; done: () => void }) {
  const t = useT("cards.saved");
  const id = useId();
  const { list: { game }, doors: { onSave, onRename } } = useScreen();
  const save = useSender(onSave);
  const rename = useSender(onRename);
  const [name, setName] = useState(() => saved?.name ?? nameFrom(texts, all.savedFilters.map((one) => one.name)));
  const [tried, setTried] = useState(false);
  const first = useRef(true);
  const clean = name.trim();
  const send = async () => {
    setTried(true);
    if (!clean) return;
    const answer = saved ? await rename({ savedFilterId: saved.savedFilterId, name: clean }) : await save({ name: clean, filters });
    if (answer.ok) {
      toast(t(saved ? "renamed" : "done", { name: clean }));
      done();
    }
    return answer;
  };
  return (
    <Form onSend={send} at={{ nameTaken: id }}>
      <TextField
        id={id}
        label={t("name")}
        value={name}
        onChange={setName}
        error={tried && !clean ? t("required") : undefined}
        hint={!saved && game ? t("noGame") : undefined}
        maxLength={NAME_LENGTH}
        autoComplete="off"
        // The proposed name is chosen whole, so the first letter takes its place.
        onFocus={(event) => { if (first.current) event.target.select(); first.current = false; }}
      />
      <WindowFoot send={t(saved ? "renameSubmit" : "submit")} />
    </Form>
  );
}
