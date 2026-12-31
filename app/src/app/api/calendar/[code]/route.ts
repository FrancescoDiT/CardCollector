import { serve } from "@/server/next.ts";
import { calendarFeed } from "@/server/notices/notices.ts";
export const GET = serve(calendarFeed);
