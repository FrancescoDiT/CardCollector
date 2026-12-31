import "server-only";
import * as exports from "@/server/exports/exports.ts";
import { pageData } from "@/server/next.ts";
import { DataRows } from "./data-rows.tsx";

export async function YourData() {
  return <DataRows known={await pageData((viewer) => exports.summary(viewer, {}))} />;
}
