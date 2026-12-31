import { serve } from "@/server/next.ts";
import { cards } from "@/server/exports/exports.ts";

export const GET = serve(cards);
