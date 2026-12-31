import { serve } from "@/server/next.ts";
import { picture } from "@/server/photos/photos.ts";

export const GET = serve(picture);
