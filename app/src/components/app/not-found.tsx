"use client";
import { SearchXIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/i18n/use-t.ts";
import { AppLink } from "./app-link.tsx";

/** What an address that does not exist shows, with the way back. */
export function NotFoundText() {
  const t = useT("shell.notFound");
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon"><SearchXIcon /></EmptyMedia>
        <EmptyTitle><h1>{t("title")}</h1></EmptyTitle>
        <EmptyDescription>{t("text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><AppLink href="/" className={buttonVariants()}>{t("back")}</AppLink></EmptyContent>
    </Empty>
  );
}
