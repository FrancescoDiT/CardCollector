"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { Failed, known } from "@/components/app/later.tsx";
import { whenThere } from "@/lib/reread.ts";

/** In place of a page that failed before its blocks. The navigation stays. */
export default function PageFailed({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const words = useSearchParams().toString();
  const [failed] = useState(words);
  useEffect(() => { if (words !== failed) startTransition(reset); }, [words, failed, reset]); // Next.js leaves the error only with another path, not with another filter
  // Both, also when the connection comes back later.
  const again = () => whenThere(() => startTransition(() => { router.refresh(); reset(); }), "error");
  return <Failed {...known(error)} again={again} />;
}
