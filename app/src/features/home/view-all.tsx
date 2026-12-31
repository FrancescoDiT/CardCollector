"use client";
import { AppLink } from "@/components/app/app-link.tsx";
import { buttonVariants } from "@/components/ui/button";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

/** From a panel to the page of the same things. */
export function ViewAll({ href }: { href: string }) {
  const t = useT("common.action");
  return <AppLink href={href} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-my-1 -mr-2.5")}>{t("viewAll")}</AppLink>;
}
