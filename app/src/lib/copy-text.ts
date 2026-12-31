/** Copies a text, also on a plain `http://` address and inside another page, where the browser gives no clipboard: there the old command still works. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    // An open window keeps the focus inside, so the text to select must be there.
    const focused = document.activeElement as HTMLElement | null;
    (focused?.closest("[role=dialog]") ?? document.body).append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    focused?.focus();
    return done;
  }
}
