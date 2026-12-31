import { Later } from "@/components/app/later.tsx";
import { CustomSetsBones, filtersIn, ProgressBones, ReleasesBones, SetsScreen, type CalendarDoors } from "@/features/sets/index.ts";
import { CustomSets, Progress, Releases } from "@/features/sets/server.ts";
import { gameIn } from "@/lib/game.ts";
import { createCalendar, remind, removeCalendar, replaceCalendar } from "./actions.ts";
import { setDoors } from "./custom/doors.ts";

const calendarDoors: CalendarDoors = { onCreate: createCalendar, onReplace: replaceCalendar, onRemove: removeCalendar };

export default async function SetsPage({ searchParams }: PageProps<"/sets">) {
  const words = await searchParams;
  const game = gameIn(words);
  const filters = filtersIn(words);
  return (
    <SetsScreen calendarDoors={calendarDoors} progress={<Later block={Progress({ game })} fallback={<ProgressBones />} />}>
      <Later block={CustomSets({ game, filters, setDoors })} fallback={<CustomSetsBones />} />
      <Later block={Releases({ game, filters, onRemind: remind })} fallback={<ReleasesBones part={filters.part} />} />
    </SetsScreen>
  );
}
