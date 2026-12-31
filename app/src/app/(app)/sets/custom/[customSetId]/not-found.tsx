"use client";
import { LostSet } from "@/features/sets/index.ts";
import { useLostPage } from "@/lib/use-lost-page.ts";

export default function NotFound() {
  useLostPage();
  return <LostSet />;
}
