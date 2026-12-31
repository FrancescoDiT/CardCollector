import { readAgain } from "@/server/images/images.ts";
import { serve } from "@/server/next.ts";
export const POST = serve(readAgain);
