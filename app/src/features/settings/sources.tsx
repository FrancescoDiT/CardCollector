import "server-only";
import { sources } from "@/server/health/health.ts";
import { pageData } from "@/server/next.ts";
import { SourcesTable } from "./sources-table.tsx";

export async function Sources() {
  return <SourcesTable known={await pageData((viewer) => sources(viewer, {}))} />;
}
