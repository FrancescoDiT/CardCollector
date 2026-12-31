import { serve } from "@/server/next.ts";
import { upload } from "@/server/imports/imports.ts";

export const POST = serve(upload);
