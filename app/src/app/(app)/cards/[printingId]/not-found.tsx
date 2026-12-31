"use client";
import { LostCard } from "@/features/card-page/index.ts";
import { useLostPage } from "@/lib/use-lost-page.ts";

export default function NotFound() {
  useLostPage();
  return <LostCard />;
}
