// In a file of its own, because the blocks that the server draws write the address of a picture too, and calls.ts works only in the browser.
import type { FileRoute, InputOf } from "@/contracts/core.ts";

/** The address of a file: the fields in braces are in the path, the others after the question mark. */
export function addressOf<Op extends FileRoute>({ path }: Op, input: InputOf<Op>) {
  const rest = new URLSearchParams();
  let address: string = path;
  for (const [field, value] of Object.entries(input as Record<string, unknown>)) {
    if (value === undefined) continue;
    const place = `{${field}}`;
    if (address.includes(place)) address = address.replace(place, encodeURIComponent(String(value)));
    else rest.set(field, String(value));
  }
  return rest.size > 0 ? `${address}?${rest}` : address;
}
