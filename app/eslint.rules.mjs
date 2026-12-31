// The rules of this project, which close the ways around the server layer (WU-40, step 6). Where each one counts is in eslint.config.mjs, and
// test/lint.test.ts has an example that each one refuses.
import { dirname, join, relative, resolve, sep } from "node:path";

const SRC = join(import.meta.dirname, "src");

/** The file of an import, seen from `src/`: "@/lib/calls.ts" and "../lib/calls.ts" are both "lib/calls.ts". Null for a package. */
function fileOf(from, source) {
  if (source.startsWith("@/")) return source.slice(2);
  return source.startsWith(".") ? relative(SRC, resolve(dirname(from), source)).split(sep).join("/") : null;
}

/** Calls `look(source, node)` for every way to name a module: import, export from, `import()` and the type `import("…")`. */
function eachImport(look) {
  const see = (node) => {
    const source = node.source?.value;
    if (typeof source === "string") look(source, node);
  };
  return { ImportDeclaration: see, ExportNamedDeclaration: see, ExportAllDeclaration: see, ImportExpression: see, TSImportType: see };
}

const isOf = (packages, source) => packages.some((name) => source === name || source.startsWith(`${name}/`));
const problem = (create) => ({ meta: { type: "problem", schema: [] }, create });

const packagesOnlyThere = (packages, message) =>
  problem((context) => eachImport((source, node) => { if (isOf(packages, source)) context.report({ node, message }); }));

const ENVIRONMENT = "Only src/server and src/jobs read the environment. A screen receives what it needs from an operation.";

/** `process` in any form, because `const { env } = process` is the same thing. */
const environmentInServer = problem((context) => ({
  ...eachImport((source, node) => { if (isOf(["process", "node:process"], source)) context.report({ node, message: ENVIRONMENT }); }),
  "Program:exit"() {
    const { set, through } = context.sourceCode.scopeManager.globalScope;
    const uses = [...(set.get("process")?.references ?? []), ...through.filter(({ identifier }) => identifier.name === "process")];
    for (const { identifier } of uses) context.report({ node: identifier, message: ENVIRONMENT });
  },
}));

/** index.ts has what works in the browser too, and server.ts the blocks that the server draws: in one file, a component of the browser would load both. */
const DOORS = /^features\/([^/]+)(\/(index|server)(\.tsx?)?)?$/;
const featureDoor = problem((context) => {
  const own = /^features\/([^/]+)\//.exec(relative(SRC, context.filename).split(sep).join("/"))?.[1];
  return eachImport((source, node) => {
    const file = fileOf(context.filename, source);
    const other = file && /^features\/([^/]+)/.exec(file)?.[1];
    if (!own || !other || other === own || DOORS.test(file)) return;
    context.report({ node, message: `Import from the public files of the feature, @/features/${other}/index.ts or server.ts, and not from its inside.` });
  });
});

/** Every value that the file exports is `export const name = maker(…)`, with one of the makers of src/server/next.ts. */
const onlyMadeBy = (makers, concerns, message) =>
  problem((context) => ({
    Program(program) {
      if (!concerns(program)) return;
      const known = new Set();
      for (const node of program.body) {
        if (node.type !== "ImportDeclaration" || !/^server\/next(\.ts)?$/.test(fileOf(context.filename, node.source.value) ?? "")) continue;
        for (const { imported, local } of node.specifiers) if (makers.includes(imported?.name)) known.add(local.name);
      }
      for (const node of program.body) {
        if (!node.type.startsWith("Export") || node.exportKind === "type") continue;
        const made = node.type === "ExportNamedDeclaration" && node.declaration?.type === "VariableDeclaration" ? node.declaration.declarations : [null];
        for (const one of made) if (one?.init?.type !== "CallExpression" || !known.has(one.init.callee.name)) context.report({ node: one ?? node, message });
      }
    },
  }));

const actionsMadeByAction = onlyMadeBy(
  ["action", "guestAction"],
  ({ body }) => body.some(({ directive }) => directive === "use server"),
  "Everybody can call what this file exports. Export only `action(…)` or `guestAction(…)` of src/server/next.ts, which check who is asking.",
);
const routesMadeByServe = onlyMadeBy(["serve", "readRoute"], () => true, "A route exports only `serve(…)` or `readRoute(…)` of src/server/next.ts, which check who is asking.");

const noInlineAction = problem((context) => ({
  ExpressionStatement(node) {
    if (node.directive !== "use server" || node.parent.type === "Program") return;
    context.report({ node, message: "What such a function takes with it goes to the browser, with a key that is in the public image. Write the action in a file with \"use server\"." });
  },
}));

const HTTPS_ONLY = {
  crypto: ["randomUUID", "subtle"],
  navigator: ["clipboard", "share", "canShare", "serviceWorker", "mediaDevices", "geolocation", "credentials", "wakeLock", "locks", "storage"],
};
const HTTPS_GLOBALS = ["Notification", "caches", "cookieStore"];
const nameOf = (node) => (node.type === "ChainExpression" ? nameOf(node.expression) : node.type === "Identifier" ? node.name : node.type === "MemberExpression" ? keyOf(node) : undefined);
const keyOf = ({ property, computed }) => (computed ? property.value : property.name);

const worksOnHttp = problem((context) => {
  const report = (node, name) => context.report({ node, message: `The app is opened on a plain http:// address too, where the browser has no ${name}. Use newId() or copyText() of src/lib, or a function there that has another way.` });
  return {
    MemberExpression(node) {
      const owner = nameOf(node.object);
      if (HTTPS_ONLY[owner]?.includes(keyOf(node))) report(node, `${owner}.${keyOf(node)}`);
    },
    VariableDeclarator({ id, init }) {
      const owner = init && nameOf(init);
      if (id.type !== "ObjectPattern" || !HTTPS_ONLY[owner]) return;
      for (const property of id.properties) if (HTTPS_ONLY[owner].includes(property.key?.name)) report(property, `${owner}.${property.key.name}`);
    },
    "Program:exit"() {
      const { set, through } = context.sourceCode.scopeManager.globalScope;
      const uses = [...HTTPS_GLOBALS.flatMap((name) => set.get(name)?.references ?? []), ...through.filter(({ identifier }) => HTTPS_GLOBALS.includes(identifier.name))];
      for (const { identifier } of uses) report(identifier, identifier.name);
    },
  };
});

const isRouter = (node) => node?.type === "CallExpression" && node.callee.name === "useRouter";
const rereadOnly = problem((context) => {
  const message = "Without an answer of the server, router.refresh() loses what is on the screen. Call reread(router) of src/lib/reread.ts.";
  const holdsRouter = (node) =>
    isRouter(node) || (node.type === "Identifier" && (node.name === "router" || context.sourceCode.getScope(node).references.find(({ identifier }) => identifier === node)?.resolved?.defs.some(({ node: { init } }) => isRouter(init))));
  return {
    MemberExpression(node) {
      if (keyOf(node) === "refresh" && holdsRouter(node.object)) context.report({ node, message });
    },
    VariableDeclarator({ id, init }) {
      if (id.type !== "ObjectPattern" || !init || !holdsRouter(init)) return;
      for (const property of id.properties) if (property.key?.name === "refresh") context.report({ node: property, message });
    },
  };
});

const serverOnly = problem((context) => ({
  Program(node) {
    if (node.body.some(({ type, source }) => type === "ImportDeclaration" && source.value === "server-only")) return;
    context.report({ node, loc: { line: 1, column: 0 }, message: "Write `import \"server-only\"` at the top, so the build stops when the browser would receive this file." });
  },
}));

/** Whoever has it reads the rows of another person. The whole file is refused too, because then the name is not in the import. */
const onlyThePanel = problem((context) => {
  const message = "Only the panel of the deleted users reads the rows of another person. Here whose rows they are comes from the session: `subject`.";
  const look = (node) => {
    if (!/^server\/subject(\.ts)?$/.test(fileOf(context.filename, node.source?.value ?? "") ?? "")) return;
    const names = node.specifiers?.map(({ imported, local }) => (imported ?? (node.type === "ExportNamedDeclaration" ? local : undefined))?.name);
    if (!names || names.some((name) => name === undefined || name === "deletedAccount")) context.report({ node, message });
  };
  return { ImportDeclaration: look, ExportNamedDeclaration: look, ExportAllDeclaration: look, ImportExpression: look };
});

const project = {
  rules: {
    "database-in-server": packagesOnlyThere(["kysely", "pg"], "Only src/server and src/jobs talk to the database. Call an operation."),
    "environment-in-server": environmentInServer,
    "texts-through-i18n": packagesOnlyThere(["use-intl", "next-intl"], "The texts come from useT, getT or textsIn of src/i18n, which also write the Italian articles."),
    "feature-door": featureDoor,
    "actions-made-by-action": actionsMadeByAction,
    "routes-made-by-serve": routesMadeByServe,
    "no-inline-action": noInlineAction,
    "works-on-http": worksOnHttp,
    "reread-only": rereadOnly,
    "server-only": serverOnly,
    "only-the-panel": onlyThePanel,
  },
};
export default project;
