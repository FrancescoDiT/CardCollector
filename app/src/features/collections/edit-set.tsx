"use client";
import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { CustomSetWindow } from "@/features/custom-sets/index.ts";
import { useScreen } from "./screen.ts";

/** A button that opens the window of the custom set that the collection completes. */
export function EditSet({ customSetId, ...look }: { customSetId: string } & ComponentProps<typeof Button>) {
  const { doors: { setDoors } } = useScreen();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)} {...look} />
      <CustomSetWindow open={open} onOpenChange={setOpen} from={{ kind: "customSet", customSetId }} doors={setDoors} />
    </>
  );
}
