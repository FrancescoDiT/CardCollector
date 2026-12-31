import { Later } from "@/components/app/later.tsx";
import { ImportScreen, showIn } from "@/features/import/index.ts";
import { OpenDraft } from "@/features/import/server.ts";
import { cancelImport } from "../../history/actions.ts";
import { chooseCard, confirmImport, discardImport, openLeftOut, setColumns } from "./actions.ts";

export default async function ImportPage({ searchParams }: PageProps<"/cards/import">) {
  const { show } = await searchParams;
  return (
    <ImportScreen onColumns={setColumns} onChoose={chooseCard} onConfirm={confirmImport} onOpenLeftOut={openLeftOut} onDiscard={discardImport} onCancel={cancelImport}>
      <Later block={OpenDraft({ show: showIn(show) })} fallback={null} />
    </ImportScreen>
  );
}
