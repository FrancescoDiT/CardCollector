import type { ReactNode } from "react";
import type { z } from "zod";
import { AppLink } from "@/components/app/app-link.tsx";
import { Name } from "@/components/app/name.tsx";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";
import { cn } from "@/lib/utils.ts";

/** The name of a card, or other words, that opens its page, also on one of its versions. A list has sixty of them, so none is asked for before the press: the server makes each page when it is asked. */
export function CardLink({ card: { printingId, name }, variantId, className, children }: {
  card: Pick<z.output<typeof PrintingBrief>, "printingId" | "name">;
  variantId?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <AppLink prefetch={false} href={`/cards/${printingId}${variantId ? `?variant=${variantId}` : ""}`} className={cn("rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50", className)}>
      {children ?? <Name of={name} />}
    </AppLink>
  );
}
