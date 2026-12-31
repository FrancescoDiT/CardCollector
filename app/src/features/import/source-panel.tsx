"use client";
import { DownloadIcon, FileUpIcon, FlaskConicalIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { TextBones } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage, useSentence, useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import { keepFile } from "@/lib/keep-file.ts";
import { cn } from "@/lib/utils.ts";
import { useImport } from "./context.ts";
import type { Seen } from "./keeper.ts";
import { linesIn, sampleIn, templateIn } from "./sample.ts";

const BOX = "min-h-32 flex-1";

/** The file, or its text in the box, where it is also corrected. */
export function SourcePanel({ correcting, onFocus }: { correcting: boolean; onFocus: () => void }) {
  const t = useT("importFile.source");
  const language = useLanguage();
  const { today } = useFrame();
  const { keeper, seen: { draft, text, opening, problem } } = useImport();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const open = (file: Blob, name: string) => {
    changeAddress({ show: null, page: null });
    void keeper.open(file, name);
  };
  const over = useDrop((file) => open(file, file.name));
  const template = () => keepFile(new Blob(["\uFEFF", templateIn(language)], { type: "text/csv" }), t("templateName")); // without the mark Excel reads the accents wrong
  const name = opening ?? draft?.fileName;
  return (
    <Panel
      title={t("title")}
      description={t("hint")}
      action={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => open(new Blob([sampleIn(language, today)]), t("sampleName"))}><FlaskConicalIcon />{t("sample")}</Button>
          <Button variant="outline" size="sm" onClick={template}><DownloadIcon />{t("template")}</Button>
        </div>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className={cn("flex min-h-36 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-4 text-center transition-colors", over && "border-primary bg-muted")}>
          <p className="text-sm text-muted-foreground pointer-coarse:hidden">{t("drop")}</p>
          <Button onClick={() => input.current?.click()}><FileUpIcon />{t("choose")}</Button>
          <input
            ref={input}
            type="file"
            accept=".csv,.tsv,.txt,text/csv"
            aria-label={t("choose")}
            tabIndex={-1}
            className="hidden"
            onChange={({ target }) => {
              const file = target.files?.[0];
              if (file) open(file, file.name);
              target.value = ""; // so the same file can be chosen again after a correction
            }}
          />
          <p role="status" className="max-w-full truncate text-xs font-medium empty:hidden">{name && t(opening === null ? "file" : "opening", { name })}</p>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={id} className="text-xs text-muted-foreground">{t("paste")}</Label>
          {text === null ? <div className={cn("rounded-lg border p-3", BOX)}><Waiting><TextBones lines={5} /></Waiting></div> : (
            <Textarea
              id={id}
              autoFocus={correcting}
              onFocus={onFocus}
              aria-label={t("rows")}
              aria-invalid={problem !== null || undefined}
              aria-describedby={problem ? `${id}-problem` : undefined}
              spellCheck={false}
              autoComplete="off"
              wrap="off"
              readOnly={opening !== null}
              value={text}
              placeholder={linesIn(language)}
              onChange={(event) => keeper.type(event.target.value)}
              className={cn("field-sizing-fixed resize-y font-mono md:text-xs", BOX)}
            />
          )}
        </div>
      </div>
      {problem && <div id={`${id}-problem`} className="mt-3"><Problem {...problem} /></div>}
    </Panel>
  );
}

function Problem({ error, again }: NonNullable<Seen["problem"]>) {
  const t = useT("importFile.source");
  const sentence = useSentence();
  if (error && again) return <Failed code={error.code} again={again} />;
  return <p role="alert" className="text-sm text-negative">{error ? sentence(error) : t("noText")}</p>;
}

/** A file can be dropped anywhere: beside the panel the browser would open it in place of the app. A text that is dragged in the box stays a text. */
function useDrop(open: (file: File) => void) {
  const [over, setOver] = useState(false);
  const drop = useRef(open);
  useEffect(() => { drop.current = open; });
  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    const on = (name: "dragover" | "dragleave" | "drop", work: (event: DragEvent) => void) =>
      addEventListener(name, (event) => { if (event.dataTransfer?.types.includes("Files")) work(event); }, { signal });
    on("dragover", (event) => { event.preventDefault(); setOver(true); });
    on("dragleave", ({ relatedTarget }) => { if (relatedTarget === null) setOver(false); });
    on("drop", (event) => {
      event.preventDefault();
      setOver(false);
      const file = event.dataTransfer!.files[0];
      if (file) drop.current(file);
    });
    return () => stop.abort();
  }, []);
  return over;
}
