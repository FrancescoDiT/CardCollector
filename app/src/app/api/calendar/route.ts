import { serve } from "@/server/next.ts";
import { downloadCalendar } from "@/server/notices/notices.ts";
export const GET = serve(downloadCalendar);
