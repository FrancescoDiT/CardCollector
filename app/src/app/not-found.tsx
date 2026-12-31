import { Suspense } from "react";
import { NotFoundText } from "@/components/app/not-found.tsx";

/** For an address that does not exist at all, also without a session. */
export default function NotFound() {
  return <main className="grid min-h-svh place-items-center p-4"><Suspense><NotFoundText /></Suspense></main>;
}
