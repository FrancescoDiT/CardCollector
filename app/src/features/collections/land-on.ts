import { calm } from "@/lib/calm.ts";

/** Shows a card that has just come in and gives it the focus, unless the person is already doing something else. Never to a link or a button inside: one Enter too many would press it. */
export function landOn(area: HTMLElement | null, place: string) {
  const { activeElement } = document;
  const free = activeElement === null || activeElement === document.body || activeElement.contains(area) || area?.contains(activeElement);
  const card = area?.querySelector<HTMLElement>(place);
  if (!card || !free) return;
  card.scrollIntoView({ block: "nearest", behavior: calm() ? "instant" : "smooth" });
  card.focus({ preventScroll: true });
}
