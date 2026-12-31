import { set } from "@/server/images/images.ts";
import { serve } from "@/server/next.ts";
export const GET = serve(set);
