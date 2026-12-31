"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { SECTIONS } from "./sections.tsx";

const IDS = SECTIONS.map(({ id }) => id);

/** The section that the person reads: the last one that has reached the top. */
function useCurrentSection() {
  const [current, setCurrent] = useState(IDS[0]!);
  useEffect(() => {
    const stop = new AbortController();
    let asked = IDS.find((id) => `#${id}` === location.hash); // with a link: the last sections are short and may never reach the top
    const look = () => {
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      if (!atEnd) asked = undefined;
      const reached = IDS.filter((id) => {
        const section = document.getElementById(id);
        return section && section.getBoundingClientRect().top <= parseFloat(getComputedStyle(section).scrollMarginTop) + 8;
      });
      setCurrent(asked ?? (atEnd ? IDS.at(-1) : reached.at(-1)) ?? IDS[0]!);
    };
    look();
    addEventListener("scroll", look, { signal: stop.signal, passive: true });
    addEventListener("resize", look, { signal: stop.signal });
    addEventListener("hashchange", () => {
      asked = IDS.find((id) => `#${id}` === location.hash);
      look();
    }, { signal: stop.signal });
    return () => stop.abort();
  }, []);
  return current;
}

/** The links to the sections: a column beside the page, or one row over it that scrolls when there is no room. */
export function SectionIndex() {
  const t = useT("settings");
  const current = useCurrentSection();
  const list = useRef<HTMLUListElement>(null);
  // In the row the current one stays in sight, and the page does not move.
  useEffect(() => {
    const link = list.current?.querySelector<HTMLElement>("[aria-current]");
    if (link) list.current!.scrollTo({ left: link.offsetLeft - (list.current!.clientWidth - link.offsetWidth) / 2 });
  }, [current]);
  return (
    <nav
      aria-label={t("index")}
      className="sticky top-(--header) z-20 -mx-4 border-b bg-background/90 backdrop-blur-md sm:-mx-6 lg:top-[calc(var(--header)+1.5rem)] lg:mx-0 lg:w-52 lg:shrink-0 lg:self-start lg:rounded-xl lg:border lg:bg-card lg:backdrop-blur-none"
    >
      <ul ref={list} className="relative flex gap-0.5 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:px-6 lg:flex-col lg:p-2">
        {IDS.map((id) => (
          <li key={id} className="shrink-0">
            <a
              href={`#${id}`}
              aria-current={current === id ? "true" : undefined}
              className={cn(
                "flex h-8 items-center rounded-lg px-2.5 text-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                current === id && "bg-accent font-medium text-foreground",
              )}
            >
              {t(`section.${id}`)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
