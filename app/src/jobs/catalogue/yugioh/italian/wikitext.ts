// The little of the text of a wiki page that is needed here: a template with its values.

/** The values of a template by name. The ones without a name have a number, from 1. */
export type Template = ReadonlyMap<string, string>;

/** Splits at the bars that are not inside another template or a link. */
function split(text: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const token of text.match(/\{\{|\}\}|\[\[|\]\]|\||[^{}[\]|]+|[{}[\]]/g) ?? []) {
    if (token === "{{" || token === "[[") depth++;
    if (token === "}}" || token === "]]") depth--;
    if (token === "|" && depth === 0) parts.push("");
    else parts[parts.length - 1] += token;
  }
  return parts;
}

export function templatesOf(page: string, name: string): Template[] {
  const text = page.replace(/<!--[\s\S]*?-->/g, "");
  const found: Template[] = [];
  for (const start of text.matchAll(/\{\{/g)) {
    let depth = 0;
    const end = [...text.slice(start.index).matchAll(/\{\{|\}\}/g)].find(({ 0: token }) => (depth += token === "{{" ? 1 : -1) === 0);
    if (!end) continue;
    const [title, ...parts] = split(text.slice(start.index + 2, start.index + end.index));
    if (title!.trim().toLowerCase() !== name) continue;
    let number = 0;
    const values = parts.map((part): [string, string] => {
      const [, key, value] = /^\s*([\w /-]+?)\s*=([\s\S]*)$/.exec(part) ?? [];
      return key === undefined ? [String(++number), part.trim()] : [key.toLowerCase(), value!.trim()];
    });
    found.push(new Map(values));
  }
  return found;
}

/** What a person reads: the words of a link, and nothing of the notes. */
export const readable = (text: string) =>
  text.replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, "").replace(/\{\{ruby\|([^|}]*)\|[^}]*\}\}/gi, "$1").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>|'{2,}/g, "").replace(/\s+/g, " ").trim();
