"use client";
import { NotFoundText } from "@/components/app/not-found.tsx";
import { useLostPage } from "@/lib/use-lost-page.ts";

/** In place of a page that does not exist, for example a card. The navigation stays. */
export default function NotFound() {
  useLostPage();
  return <NotFoundText />;
}
