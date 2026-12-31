"use client";
import { useRouter } from "next/navigation";
import { ChartFollows } from "@/features/copies/index.ts";
import { reread } from "@/lib/reread.ts";

/** The same line as everywhere, for blocks that the server draws. */
export function Follows({ from }: { from: string | null }) {
  const router = useRouter();
  return <ChartFollows from={from} again={() => void reread(router)} />;
}
