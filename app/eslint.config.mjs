import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import project from "./eslint.rules.mjs";

const SERVER = ["src/server/**", "src/jobs/**"];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    linterOptions: { reportUnusedDisableDirectives: "error" },
    plugins: { project },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // The pictures come from a route of ours, already in the size of the screen (WU-25).
      "@next/next/no-img-element": "off",
      // Around the login the page is loaded from the start on purpose: the memory of the page would survive ("The cookie" in 01-architecture.md).
      "@next/next/no-location-assign-relative-destination": "off",
    },
  },
  // Copied from React Bits. They keep the last properties in a ref while they draw, and their WebGL code has no strict types.
  { files: ["src/components/bits/**"], rules: { "react-hooks/refs": "off", "@typescript-eslint/ban-ts-comment": "off" } },
  {
    files: ["src/**"],
    rules: {
      // A feature is a folder of src/features. The others see only its public files: index.ts, and server.ts for the blocks that the server draws.
      "project/feature-door": "error",
      "project/actions-made-by-action": "error",
      "project/no-inline-action": "error",
    },
  },
  { files: ["src/**", "scripts/**"], ignores: SERVER, rules: { "project/database-in-server": "error" } },
  { files: ["src/**"], ignores: [...SERVER, "src/instrumentation.ts"], rules: { "project/environment-in-server": "error" } },
  { files: ["src/server/**"], ignores: ["src/server/db-types.ts"], rules: { "project/server-only": "error" } },
  { files: ["src/**"], ignores: ["src/server/deleted-users/**"], rules: { "project/only-the-panel": "error" } },
  { files: ["src/app/**/route.{ts,tsx}"], ignores: ["src/app/api/health/route.ts"], rules: { "project/routes-made-by-serve": "error" } },
  // copy-text.ts has another way for a plain address.
  { files: ["src/**"], ignores: [...SERVER, "src/lib/copy-text.ts"], rules: { "project/works-on-http": "error" } },
  // The three places where it is always inside `whenThere`.
  { files: ["src/**"], ignores: ["src/lib/reread.ts", "src/lib/back.ts", "src/app/**/error.tsx"], rules: { "project/reread-only": "error" } },
  { files: ["src/**"], ignores: ["src/i18n/**"], rules: { "project/texts-through-i18n": "error" } },
  globalIgnores([".next/**", "next-env.d.ts", "jobs.js", "playwright-report/**", "test-results/**"]),
]);
