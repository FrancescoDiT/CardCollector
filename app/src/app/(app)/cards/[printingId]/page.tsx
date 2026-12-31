import { Later } from "@/components/app/later.tsx";
import { CardScreen, CopiesBones, HeadBones, MovementsBones, OthersBones, PictureBones, PriceBones } from "@/features/card-page/index.ts";
import { Copies, Head, Movements, Others, Picture, Prices } from "@/features/card-page/server.ts";
import { cancelMovement } from "../../history/actions.ts";
import { createPlace } from "../../places/actions.ts";
import { alertDoors, wishDoors } from "../../wishlist/doors.ts";
import { putAway, putIn } from "../actions.ts";
import { addCopies } from "../add/actions.ts";
import { removeCopies, removePhoto, takeOut } from "./actions.ts";

const doors = { onAdd: addCopies, onRemove: removeCopies, onPutIn: putIn, onTakeOut: takeOut, onPutAway: putAway, onNewPlace: createPlace, onRemovePhoto: removePhoto };

export default async function CardPage({ params }: PageProps<"/cards/[printingId]">) {
  const { printingId } = await params;
  return (
    <CardScreen
      key={printingId}
      printingId={printingId}
      picture={<Later block={Picture({ printingId })} fallback={<PictureBones />} />}
      head={<Later block={Head({ printingId, wishDoors, alertDoors })} fallback={<HeadBones />} />}
      prices={<Later block={Prices({ printingId })} fallback={<PriceBones />} />}
      copies={<Later block={Copies({ printingId, doors })} fallback={<CopiesBones />} />}
      movements={<Later block={Movements({ printingId, onCancel: cancelMovement })} fallback={<MovementsBones />} />}
      others={<Later block={Others({ printingId })} fallback={<OthersBones />} />}
    />
  );
}
