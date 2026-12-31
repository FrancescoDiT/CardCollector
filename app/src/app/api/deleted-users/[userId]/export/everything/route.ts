import { serve } from "@/server/next.ts";
import { exportAll } from "@/server/deleted-users/deleted-users.ts";

export const GET = serve(exportAll);
