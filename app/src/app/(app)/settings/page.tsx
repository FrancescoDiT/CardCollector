import { Later } from "@/components/app/later.tsx";
import { WordBone } from "@/components/app/bones.tsx";
import { NewPlaceButton, PlacesBones } from "@/features/places/index.ts";
import { PhotoSpace, Places } from "@/features/places/server.ts";
import { AccountRowsBones, DataRows, SettingsScreen, SourcesTable } from "@/features/settings/index.ts";
import { Accounts, Sources, YourData } from "@/features/settings/server.ts";
import { createPlace, removePlace, updatePlace } from "../places/actions.ts";
import { closeAccount, resetSettings, setRegistration } from "./actions.ts";

export default function SettingsPage() {
  return (
    <SettingsScreen
      onReset={resetSettings}
      sources={<Later block={Sources()} fallback={<SourcesTable />} />}
      newPlace={<NewPlaceButton onCreate={createPlace} />}
      places={<Later block={Places({ onUpdate: updatePlace, onRemove: removePlace })} fallback={<PlacesBones />} />}
      photoSpace={<Later block={PhotoSpace()} fallback={<WordBone chars={18} />} />}
      data={<Later block={YourData()} fallback={<DataRows />} />}
      accounts={<Later block={Accounts({ onRegistration: setRegistration, onClose: closeAccount })} fallback={<AccountRowsBones />} />}
    />
  );
}
