import { operations } from "@/server/all.ts";
import { readRoute } from "@/server/next.ts";
export const GET = readRoute(operations);
