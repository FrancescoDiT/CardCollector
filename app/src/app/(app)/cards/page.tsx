import { Later } from "@/components/app/later.tsx";
import { readAddress } from "@/contracts/cards.ts";
import { CardsBones, CardsScreen } from "@/features/cards/index.ts";
import { firstAnswer, FirstCards, FirstSaved, firstTotals } from "@/features/cards/server.ts";
import { savedNames } from "@/server/cards/saved.ts";
import { settingsNow } from "@/server/look.ts";
import { createPlace } from "../places/actions.ts";
import { changeFilter, putAway, putIn, removeFilter, renameFilter, saveFilter } from "./actions.ts";

export default async function CardsPage({ searchParams }: PageProps<"/cards">) {
  const address = readAddress(await searchParams);
  const view = address.view ?? (await settingsNow()).cardView; // the layout has read them already
  const first = firstAnswer(address, view);
  return (
    <CardsScreen
      first={firstTotals(first)}
      saved={FirstSaved(address)}
      savedNames={await savedNames()}
      onSave={saveFilter}
      onRename={renameFilter}
      onChange={changeFilter}
      onRemove={removeFilter}
      onPutIn={putIn}
      onPutAway={putAway}
      onNewPlace={createPlace}
    >
      <Later block={FirstCards(first)} fallback={<CardsBones view={view} />} />
    </CardsScreen>
  );
}
