// React draws a large page in pieces, and a press can come between two of them. It has to be counted from what the person sees (src/lib/steady-state.ts).
import { test as base, expect } from "@playwright/test";
import { build } from "esbuild";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");

/** Four copies, a minus, and beside it a page that takes a third of a second to draw. */
const PAGE = `
  import { startTransition, useState } from "react";
  import { createRoot } from "react-dom/client";
  import { Around, useBlock, useCounter } from "@/lib/block.tsx";

  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const Slow = () => { const end = performance.now() + 10; while (performance.now() < end); return null; };
  const answers = [];
  const action = () => new Promise((done) => answers.push(() => done({ ok: true, data: {}, changeId: "1" })));
  function Counter({ count }) {
    const { value, press } = useCounter(count, useBlock());
    return <button onClick={() => void press(-1, action, {})}>{value}</button>;
  }
  let arrive;
  function App() {
    const [block, setBlock] = useState({ asked: 0, old: false, count: 4 });
    arrive = setBlock;
    return <Around value={block}><Counter count={block.count} />{Array.from({ length: 30 }, (_, i) => <Slow key={i + "-" + block.asked} />)}</Around>;
  }
  createRoot(document.getElementById("root")).render(<App />);

  /** What the button says after each of two presses, the second one \`wait\` ms after the page with the first one has begun to be drawn. */
  window.twoPresses = async (wait) => {
    while (!document.querySelector("button")) await pause(20);
    const button = document.querySelector("button");
    button.click();
    await pause(50);
    const first = button.textContent;
    answers.shift()();
    await pause(50);
    startTransition(() => arrive({ asked: 1, old: false, count: 3 }));
    await pause(wait);
    button.click();
    await pause(0);
    return [first, button.textContent];
  };`;

const test = base.extend<object, { code: string }>({
  code: [async ({}, run) => {
    const next = "export const useRouter = () => ({}); export const usePathname = () => '/'; export const useSearchParams = () => new URLSearchParams(); export const unstable_isUnrecognizedActionError = () => false; export const unstable_rethrow = () => {};";
    const { outputFiles: [file] } = await build({
      stdin: { contents: PAGE, loader: "tsx", resolveDir: root }, bundle: true, write: false, jsx: "automatic", alias: { "@": join(root, "src") }, define: { "process.env.NODE_ENV": '"production"' },
      plugins: [{ name: "next", setup: (at) => { at.onResolve({ filter: /^next\// }, ({ path }) => ({ path, namespace: "next" })); at.onLoad({ filter: /.*/, namespace: "next" }, () => ({ contents: next })); } }],
    });
    await run(file!.text);
  }, { scope: "worker" }],
});

for (const wait of [40, 100, 160, 220]) {
  test(`a press ${wait} ms after the page has begun to be drawn takes one more copy`, async ({ page, code }) => {
    await page.setContent('<div id="root"></div>');
    await page.addScriptTag({ content: code });
    expect(await page.evaluate((ms) => (window as unknown as { twoPresses: (wait: number) => Promise<string[]> }).twoPresses(ms), wait)).toEqual(["3", "2"]);
  });
}
