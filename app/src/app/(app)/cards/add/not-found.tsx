"use client";
import { LostWish } from "@/features/copies/index.ts";
import { useLostPage } from "@/lib/use-lost-page.ts";

/** The only thing that this page can miss is the wish of its address. */
export default function NotFound() {
  useLostPage();
  return <LostWish />;
}
