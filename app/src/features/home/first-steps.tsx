"use client";
import { ChevronRightIcon, FileUpIcon, PaletteIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { CARD_RATIO } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Page, PageHeader, Panel } from "@/components/app/panel.tsx";
import { buttonVariants } from "@/components/ui/button";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

/** What else a person can do first, after adding the first cards. */
const OTHERS = [{ name: "import", href: "/cards/import", icon: FileUpIcon }, { name: "look", href: "/settings", icon: PaletteIcon }] as const;

/** For who has no cards. `empty` for who has never saved anything. Below there is what is worth a look without cards too. */
export function FirstSteps({ empty, children }: { empty: boolean; children: ReactNode }) {
  const t = useT("home");
  const words = useT("common.action");
  const { userName } = useFrame();
  return (
    <Page>
      <PageHeader title={t("hello", { name: userName })} description={empty && t("empty")} />
      <div className="grid gap-(--space-gap) lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel bodyClassName="flex flex-col items-center gap-x-8 gap-y-5 sm:flex-row">
          <EmptyPockets />
          <div className="flex min-w-0 flex-col items-start gap-4">
            <div>
              <h2 className="text-lg font-semibold">{t("add.title")}</h2>
              <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t("add.text")}</p>
            </div>
            <AppLink href="/cards/add" className={buttonVariants({ size: "lg" })}><PlusIcon />{words("add")}</AppLink>
          </div>
        </Panel>
        <div className="grid gap-(--space-gap)">
          {OTHERS.map(({ name, href, icon: Icon }) => (
            <AppLink key={name} href={href} className="group flex items-center gap-4 rounded-xl border bg-card p-(--space-pad) outline-none hover:border-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><Icon aria-hidden className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{t(`${name}.title`)}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{t(`${name}.text`)}</span>
              </span>
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </AppLink>
          ))}
        </div>
      </div>
      {children}
    </Page>
  );
}

/** A binder page still to fill. */
const EmptyPockets = () => (
  <span aria-hidden className="grid w-36 shrink-0 grid-cols-3 gap-2 rounded-lg bg-background/60 p-2 sm:w-52">
    {Array.from({ length: 9 }, (_, i) => (
      <span key={i} className={cn("flex items-center justify-center rounded-[5px] border border-dashed", i === 0 ? "border-primary text-primary" : "border-muted-foreground/35")} style={{ aspectRatio: CARD_RATIO }}>
        {i === 0 && <PlusIcon className="size-4" />}
      </span>
    ))}
  </span>
);
