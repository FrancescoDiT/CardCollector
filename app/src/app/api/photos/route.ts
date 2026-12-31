import { serve } from "@/server/next.ts";
import { add } from "@/server/photos/photos.ts";

export const POST = serve(add);
