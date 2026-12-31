// Writes public/licences/packages.txt: the licence of every package that ends up in the app. Everybody can download the image, and most licences ask for their
// text beside the program. `pnpm build` starts it, so the file always says what is inside. What we have copied by hand is in notice.txt, in the same folder.
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
/** Packages of the development whose styles are in the CSS of the app. */
const STYLES = ["tailwindcss", "tw-animate-css"];
const isLicence = (path: string) => /^(licen[cs]e|copying|notice|third.?party)/i.test(basename(path)) && !/\.(js|ts|json)$/.test(path);

type Package = { name: string; versions: string[]; paths: string[]; license: string; homepage?: string };
const listed = JSON.parse(execSync("pnpm licenses list --prod --json", { cwd: app, encoding: "utf8", maxBuffer: 1e8 })) as Record<string, Package[]>;
const styles = STYLES.map((name): Package => {
  const path = join(app, "node_modules", name);
  const { version, license, homepage } = JSON.parse(readFileSync(join(path, "package.json"), "utf8")) as { version: string; license: string; homepage?: string };
  return { name, versions: [version], paths: [path], license, homepage };
});

/** The names of the packages with each text: many have the same one. */
const texts = new Map<string, string[]>();
const add = (name: string, text: string) => void texts.set(text, [...(texts.get(text) ?? []), name]);

/** Some packages have their licence only at the end of the README, and some nowhere. */
function withoutFile(path: string, { license, homepage }: Package): string {
  const readme = readdirSync(path).find((file) => /^readme/i.test(file));
  const found = readme && /^#+ *licen[cs].*/ims.exec(readFileSync(join(path, readme), "utf8"));
  return found ? found[0].trim() : `Its package names the licence ${license} and has no copy of it. ${homepage ?? ""}`.trim();
}

const packages = [...Object.values(listed).flat(), ...styles].sort((a, b) => (a.name < b.name ? -1 : 1));
for (const one of packages) {
  for (const [i, path] of one.paths.entries()) {
    const name = `${one.name} ${one.versions[i]}`;
    const files = readdirSync(path).filter(isLicence);
    for (const file of files) add(name, readFileSync(join(path, file), "utf8").trim());
    if (files.length === 0) add(name, withoutFile(path, one));
    // Next.js brings many others inside itself
    if (one.name === "next") for (const file of readdirSync(join(path, "dist/compiled"), { recursive: true, encoding: "utf8" }).filter(isLicence)) add(`${dirname(file)}, in ${name}`, readFileSync(join(path, "dist/compiled", file), "utf8").trim());
  }
}

const line = "=".repeat(100);
writeFileSync(join(app, "public/licences/packages.txt"), [...texts].map(([text, names]) => `${line}\n${names.join("\n")}\n${line}\n\n${text}\n`).join("\n"));
console.log(`public/licences/packages.txt has the licences of ${packages.length} packages`);
