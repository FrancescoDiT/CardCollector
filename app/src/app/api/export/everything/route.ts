import { serve } from "@/server/next.ts";
import { everything } from "@/server/exports/exports.ts";

export const GET = serve(everything);
