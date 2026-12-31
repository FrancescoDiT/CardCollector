import type { z } from "zod";
import { Amount, useMoney } from "@/components/app/amount.tsx";
import type { TypedAmount } from "@/contracts/values.ts";

type Typed = z.output<typeof TypedAmount>;

/** An amount that the person typed, inside a sentence. It is in the currency of the person, and in its own when there is no rate of exchange. */
export function useTypedText({ typed, amount }: Typed): string {
  const { full } = useMoney(amount === null ? typed.currency : undefined);
  return full(amount ?? typed.amount);
}

/** The same by itself. */
export function TypedPrice({ value, className }: { value: Typed; className?: string }) {
  const own = useTypedText(value);
  return value.amount === null ? <span className={className}>{own}</span> : <Amount value={value.amount} className={className} />;
}
