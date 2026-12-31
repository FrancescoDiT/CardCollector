import { serve } from "@/server/next.ts";
import { exportCards } from "@/server/deleted-users/deleted-users.ts";

export const GET = serve(exportCards);
