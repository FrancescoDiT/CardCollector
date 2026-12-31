import { Bone, CardBone } from "@/components/app/bones.tsx";

/** The form of a wish on its way. */
export function FormBones() {
  return (
    <div aria-hidden className="flex flex-col gap-5">
      <div className="flex items-start gap-4">
        <CardBone className="w-20 shrink-0 sm:w-24" />
        <div className="flex flex-1 flex-col gap-2.5"><Bone className="h-5 w-48 max-w-full" /><Bone className="h-3 w-64 max-w-full" /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((field) => <div key={field} className="flex flex-col gap-1.5"><Bone className="h-3 w-20" /><Bone className="h-8" /></div>)}
      </div>
      <Bone className="ml-auto h-9 w-32" />
    </div>
  );
}
