import { WordBone } from "@/components/app/bones.tsx";

const LENGTHS = [17, 12, 20, 14, 18];

/** A name with a smaller line under it, as tall as the texts it stands for. `i` is the row, so that not all are equally long. */
export function NameBones({ i }: { i: number }) {
  return (
    <span aria-hidden className="block min-w-0 flex-1">
      <span className="block text-sm"><WordBone chars={LENGTHS[i % LENGTHS.length]} /></span>
      <span className="block text-xs"><WordBone chars={LENGTHS[(i + 2) % LENGTHS.length]! - 4} /></span>
    </span>
  );
}
