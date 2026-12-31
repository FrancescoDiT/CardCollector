import { serve } from "@/server/next.ts";
import { text } from "@/server/imports/imports.ts";

export const GET = serve(text);
