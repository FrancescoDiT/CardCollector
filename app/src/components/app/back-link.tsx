import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils.ts";
import { AppLink } from "./app-link.tsx";

/** Goes from the page of one thing to its list. The same for cards, collections and sets. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return <AppLink href={href} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2.5 self-start text-muted-foreground")}><ArrowLeftIcon />{children}</AppLink>;
}
