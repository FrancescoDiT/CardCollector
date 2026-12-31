import type { NextConfig } from "next";

// `cacheComponents` stays out on purpose: every page is made at each request ("Speed" in docs/backend/01-architecture.md).
const nextConfig: NextConfig = {
  output: "standalone",
  // The decoder of the HEIC photos runs in a thread of its own (src/server/photos/heic.ts), which loads it from node_modules.
  serverExternalPackages: ["heic-decode", "libheif-js"],
  // Otherwise `next dev` writes the input of every Server Action in the terminal, a password too.
  logging: { serverFunctions: false },
  // With each of these two, `next dev` would write an AGENTS.md in this folder, which is public.
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
