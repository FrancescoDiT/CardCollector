import { TextBones } from "@/components/app/bones.tsx";
import { Later } from "@/components/app/later.tsx";
import { AddCardsScreen, AddWishScreen, FormBones } from "@/features/copies/index.ts";
import { CountsFrom, WishForm } from "@/features/copies/server.ts";
import { addCopies } from "./actions.ts";

export default async function AddPage({ searchParams }: PageProps<"/cards/add">) {
  const words = await searchParams;
  const [card, wish] = [words.card, words.wish].map((word) => [word].flat()[0] ?? null);
  const counts = <Later block={CountsFrom()} fallback={<TextBones lines={1} className="mt-2" />} />;
  if (wish) return <AddWishScreen key={wish} counts={counts}><Later block={WishForm({ wishId: wish, onAdd: addCopies })} fallback={<FormBones />} /></AddWishScreen>;
  return <AddCardsScreen key={card} card={card ?? null} counts={counts} onAdd={addCopies} />;
}
