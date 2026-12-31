"use client";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { useScreen } from "./screen.ts";

/** A button that opens the window of the custom set that the collection completes. */
export function EditSet({ customSetId, ...look }: { customSetId: string } & ComponentProps<typeof Button>) {
  const { editSet } = useScreen();
  return <Button aria-haspopup="dialog" onClick={() => editSet(customSetId)} {...look} />;
}
