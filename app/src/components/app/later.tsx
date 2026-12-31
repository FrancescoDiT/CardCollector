"use client";
// A block that the server draws, and what is seen when one fails.
import { TriangleAlertIcon } from "lucide-react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Component, startTransition, Suspense, use, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSentence, useT } from "@/i18n/use-t.ts";
import { Around } from "@/lib/block.tsx";
import { loadAgain, reread } from "@/lib/reread.ts";
import { askToSignIn } from "@/lib/session-ended.ts";
import { cn } from "@/lib/utils.ts";

/** What the browser knows of an error of the server: the code, and the reference that is written in the log too (`failed` in src/server/next.ts). */
export function known(error: unknown): { code: string; reference?: string } {
  const { digest = "", name } = error as { digest?: string; name?: string };
  if (name === "ChunkLoadError") return { code: "oldPage" }; // the app was updated and a file of the old one is gone
  const [code = "", reference] = digest.split(":");
  return /^[a-z]+([A-Z][a-z]+)*$/.test(code) ? { code, reference } : { code: "unexpected", reference: digest || undefined };
}

/**
 * The sentence of a failure, with a button that asks once more. Also for a live block: `<Failed code={error.code} again={again} />`. When the button finds
 * another reason, for example that there is no connection, the sentence becomes the one of that reason. `gone` hears whether the button had the keyboard
 * when it went away.
 */
export function Failed({ code, reference, again, gone }: { code: string; reference?: string; again: () => unknown; gone?: (focused: boolean) => void }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const tell = useRef(gone);
  useLayoutEffect(() => () => tell.current?.(button.current === document.activeElement), []);
  const t = useT("common.action");
  const sentence = useSentence();
  const now = reason ?? code;
  const old = code === "oldPage" || now === "oldPage";
  const press = async () => {
    if (asking) return;
    if (now === "signedOut") return askToSignIn(); // after the sign in the page is read again
    setAsking(true);
    const found = await (old ? loadAgain() : again());
    if (found === "here") return; // this button goes away with the old answer
    setAsking(false); // the `again` of a live block says nothing, and its next answer can be the same sentence
    if (typeof found === "string") setReason(found);
  };
  return (
    <div role="alert" data-failed={now} className="flex flex-col items-start gap-3 py-2 text-sm">
      <p className="flex max-w-prose items-start gap-2">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-negative" />
        {sentence({ code: now, reference: reason === null ? reference : undefined })}
      </p>
      <Button ref={button} variant="outline" aria-disabled={asking || undefined} onClick={press}>{t(now === "signedOut" ? "signIn" : old ? "loadAgain" : "tryAgain")}</Button>
    </div>
  );
}

/** Shows `failed` in place of what fails, until `of` is another one. What is not an error, like `redirect()`, goes on. */
export class Fails extends Component<{ of?: unknown; failed: (error: Error) => ReactNode; children: ReactNode }, { error: Error | null; of: unknown }> {
  state = { error: null as Error | null, of: this.props.of };
  static getDerivedStateFromError(error: Error) {
    unstable_rethrow(error);
    return { error };
  }
  static getDerivedStateFromProps({ of }: { of?: unknown }, was: { of: unknown }) {
    return of === was.of ? null : { error: null, of };
  }
  render() {
    return this.state.error ? this.props.failed(this.state.error) : this.props.children;
  }
}

/**
 * The placeholder of a block until its first content is there. It takes its space at once, and is seen only when the wait is long (globals.css). A screen
 * reader hears "loading" once for each block. Without shapes it leaves no gap between its neighbours. `Later` has it already. A live block puts it around its own: `{data ? … : <Waiting><RowBones /></Waiting>}`.
 */
export function Waiting({ children }: { children: ReactNode }) {
  const t = useT("common");
  return (
    <div aria-busy className={cn("waiting", !children && "absolute")}>
      <span role="status" className="sr-only">{t("loading")}</span>
      {children}
    </div>
  );
}

const Shown = ({ block }: { block: Promise<ReactNode> }) => use(block);

/**
 * `<Later block={Copies({ game })} fallback={<CopiesBones />} />`, in a page. `Copies` is an async function of the server, and the page does not wait for it.
 * The placeholder is seen only the first time. With another game the old content stays, dimmed (`data-old`), until the new one is ready, each block at its
 * own time. A block directly in `Suspense` would hold the whole page back until the slowest one.
 */
export function Later({ block, fallback, className }: { block: Promise<ReactNode>; fallback: ReactNode; className?: string }) {
  const router = useRouter();
  const [shown, setShown] = useState(block);
  const focused = useRef(false); // the button "Try again" had the keyboard when it went away with its block, so what takes its place gets it
  const area = useRef<HTMLDivElement>(null);
  const first = useRef(block);
  useEffect(() => {
    let on = true;
    // When the line is cut while the first page arrives nobody tells it, neither the browser nor Next.js, and the placeholder would stay for ever.
    // No block needs more than the 15 seconds of a statement.
    const late = block === first.current && document.readyState === "loading" ? setTimeout(() => void reread(router), 20_000) : undefined;
    const show = () => { clearTimeout(late); if (on) startTransition(() => setShown(block)); };
    void block.then(show, show);
    return () => { on = false; clearTimeout(late); };
  }, [block, router]);
  useEffect(() => {
    if (focused.current) area.current?.focus();
    focused.current = false;
  }, [shown]);
  const old = block !== shown;
  return (
    <div ref={area} tabIndex={-1} data-old={old || undefined} aria-busy={old || undefined} className={cn("later min-w-0 outline-none", className)}>
      <Around value={{ asked: block, old }}>
        <Fails of={shown} failed={(error) => <Failed {...known(error)} again={() => reread(router)} gone={(had) => { focused.current = had; }} />}>
          <Suspense fallback={<Waiting>{fallback}</Waiting>}><Shown block={shown} /></Suspense>
        </Fails>
      </Around>
    </div>
  );
}
