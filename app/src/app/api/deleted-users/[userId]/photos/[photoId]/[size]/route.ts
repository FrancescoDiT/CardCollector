import { serve } from "@/server/next.ts";
import { photo } from "@/server/deleted-users/deleted-users.ts";

export const GET = serve(photo);
