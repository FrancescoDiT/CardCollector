"use client";
import { LostCollection } from "@/features/collections/index.ts";
import { useLostPage } from "@/lib/use-lost-page.ts";

export default function NotFound() {
  useLostPage();
  return <LostCollection />;
}
