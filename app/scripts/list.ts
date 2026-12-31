// Writes docs/backend/03-operations.md from the contracts, so the list cannot be different from the code.
// With --check it only says whether the file is up to date.

import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
import { domains, operationsIn } from "../src/contracts/index.ts";

const target = new URL(process.env.OPERATIONS_FILE ?? "../../docs/backend/03-operations.md", import.meta.url);
const kinds = { reading: "Reading", writing: "Writing", file: "File" };

/** The comment above each export of a file, on one line. */
function comments(file: string): { title: string; units: string; of: Map<string, string> } {
  const text = readFileSync(new URL(`../src/contracts/${file}.ts`, import.meta.url), "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const of = new Map<string, string>();
  source.forEachChild((node) => {
    if (!ts.isVariableStatement(node)) return;
    const doc = ts.getJSDocCommentsAndTags(node).find(ts.isJSDoc);
    const words = ts.getTextOfJSDocComment(doc?.comment)?.replace(/\s+/g, " ").trim() ?? "";
    for (const { name } of node.declarationList.declarations) of.set(name.getText(), words);
  });
  const [, title = file, units = ""] = /^\/\/ (.+?)\. (Server: .+)$/m.exec(text) ?? [];
  return { title, units, of };
}

const blocks = Object.entries(domains).map(([file, domain]) => {
  const { title, units, of } = comments(file);
  const found = new Map(operationsIn(domain));
  // In the order of the file, which goes from the first screen to the last.
  const rows = [...of].flatMap(([key, words]) => {
    const operation = found.get(key);
    if (!operation) return [];
    if (!words) throw new Error(`${operation.name} has no comment above it`);
    const notes = [
      operation.kind === "reading" && operation.live && "live",
      operation.kind === "writing" && operation.undo && "undo",
      operation.kind === "file" && `\`${operation.method} ${operation.path}\``,
      operation.who !== "user" && operation.who,
    ].filter(Boolean);
    const errors = Object.keys(operation.errors).map((code) => `\`${code}\``).join(", ");
    return [`| \`${operation.name}\` | ${[kinds[operation.kind], ...notes].join(", ")} | ${words.replaceAll("|", "\\|")} | ${errors || "–"} |`];
  });
  return [`## ${title}`, "", `File \`${file}.ts\`. ${units}`, "", "| Operation | Kind | What it does | Refusals |", "|---|---|---|---|", ...rows, ""].join("\n");
});

const count = Object.values(domains).flatMap(operationsIn).length;
const page = `# Operations

This page is written by \`pnpm run list\` from the files in \`app/src/contracts/\`. Do not change it by hand. It has ${count} operations.

How to read it:

- **Reading** is called by a page on the server. *Live* means that the browser can call it too.
- **Writing** changes something. *Undo* means that \`changes.undo\` can take it back.
- **File** is an address that receives or gives bytes.
- Who can call is the signed in user, unless the kind says *guest* or *administrator*.
- Every operation can also answer with the refusals that are always possible, in \`errors.ts\`.

${blocks.join("\n")}`;

if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== page) {
    console.error("docs/backend/03-operations.md is old: run `pnpm run list`");
    process.exit(1);
  }
} else writeFileSync(target, page);
console.log(`${count} operations`);
