import type { ReactNode } from "react";
import { cn } from "@/lib/utils.ts";

/** The distance between the blocks of a page. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-(--space-gap)", className)}>{children}</div>;
}

/** The title of a page, with its buttons on the right. */
export function PageHeader({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="title-wide text-2xl font-semibold text-balance sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** The only surface of a page. One is never inside another. */
export function Panel({ title, description, action, children, className, bodyClassName }: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border bg-card text-card-foreground", className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-(--space-pad) pt-(--space-pad)">
          {/* It grows from 8rem, so a wide action goes under the title and not over it. */}
          <div className="min-w-0 flex-1 basis-32">
            {title && <h2 className="text-sm font-semibold wrap-anywhere">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cn("min-w-0 flex-1 p-(--space-pad)", bodyClassName)}>{children}</div>
    </section>
  );
}
