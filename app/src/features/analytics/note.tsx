import type { ReactNode } from "react";

/** Why a place has no numbers. */
export const Note = ({ children }: { children: ReactNode }) => <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{children}</p>;
