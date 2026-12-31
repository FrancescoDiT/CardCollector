"use client";
import { BellIcon, TriangleAlertIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useFrame } from "@/components/app/frame.tsx";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { problems } from "@/contracts/health.ts";
import { unread } from "@/contracts/notices.ts";
import { useT } from "@/i18n/use-t.ts";
import { useGame } from "@/lib/game.ts";
import { useLive } from "@/lib/live.tsx";
import { NoticeList } from "./notice-list.tsx";
import { useCounting } from "./read-lines.ts";

/** The news, in the header of every page. Who runs the server also sees here what does not work on it. */
export function Bell() {
  const t = useT("notices");
  const game = useGame();
  const { administrator } = useFrame();
  const number = useLive(unread, { game });
  const server = useLive(problems, administrator ? {} : null);
  const path = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null); // the page where it was opened. On another one, from the search of everything, it is closed
  if (openAt !== null && openAt !== path) setOpenAt(null); // for good: Back does not open it again
  const ask = () => { number.again(); server.again(); };
  useCounting(ask);
  const n = number.data?.unread ?? 0;
  const wrong = server.data?.problems ?? [];
  const label = t("open", { n, problems: wrong.length });
  // The number can be older than the list that opens, so it is asked again with it.
  return (
    <Popover open={openAt === path} onOpenChange={(next) => { setOpenAt(next ? path : null); if (next) ask(); }}>
      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" className="relative" aria-label={label} title={label} />}>
        <BellIcon />
        {n > 0 && (
          <span aria-hidden className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums">
            {n > 99 ? "99+" : n}
          </span>
        )}
        {wrong.length > 0 && <TriangleAlertIcon aria-hidden data-problem className="absolute -top-1 -left-1 size-3.5 fill-background text-negative" />}
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(38rem,80vh)] w-[min(23rem,calc(100vw-1.5rem))] gap-0 overflow-y-auto p-2">
        <NoticeList game={game} problems={wrong} close={() => setOpenAt(null)} />
      </PopoverContent>
    </Popover>
  );
}
