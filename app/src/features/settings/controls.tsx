"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useFrame } from "@/components/app/frame.tsx";
import { PALETTES } from "@/components/app/palettes.ts";
import { Segmented } from "@/components/app/segmented.tsx";
import { useSave } from "@/components/app/use-save.ts";
import { Switch } from "@/components/ui/switch";
import type { Settings } from "@/contracts/settings.ts";
import { useT } from "@/i18n/use-t.ts";
import { showAccent } from "@/lib/look.ts";
import { useOptionName, valuesOf, type ListName } from "./options.ts";

type Hinted = { hint?: ReactNode };

function Name({ children, hint, className }: Hinted & { children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="text-sm">{children}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** The name on the left and the control on the right, or under it when there is no room. */
export function Row({ name, hint, children }: Hinted & { name: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5">
      <Name hint={hint} className="max-w-md min-w-0">{name}</Name>
      {children}
    </div>
  );
}

/** A setting chosen from its words. */
export function PickerRow({ name, hint }: Hinted & { name: ListName }) {
  const t = useT("settings.name");
  const nameOf = useOptionName();
  const { settings } = useFrame();
  const save = useSave();
  return (
    <Row name={t(name)} hint={hint}>
      <Segmented wrap label={t(name)} value={settings[name]} options={valuesOf(name).map((value) => ({ value, label: nameOf(name, value) }))} onChange={(value) => { if (value !== settings[name]) void save({ [name]: value }); }} />
    </Row>
  );
}

/** A setting that is on or off. */
export function SwitchRow({ name, hint }: Hinted & { name: "animatedNumbers" | "hideValues" }) {
  const t = useT("settings.name");
  const { settings } = useFrame();
  const save = useSave();
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-3 py-3.5">
      <Name hint={hint && <span id={`${id}-hint`}>{hint}</span>}><label htmlFor={id}>{t(name)}</label></Name>
      <Switch id={id} aria-describedby={hint ? `${id}-hint` : undefined} checked={settings[name]} onCheckedChange={(on) => void save({ [name]: on })} />
    </div>
  );
}

/** A setting chosen by looking at it: one drawing for each value. */
export function DrawnRow<Name extends ListName>({ name, hint, drawing }: Hinted & { name: Name; drawing: (value: Settings[Name]) => ReactNode }) {
  const title = useT("settings.name")(name as ListName);
  const nameOf = useOptionName();
  const { settings } = useFrame();
  const save = useSave();
  const values = valuesOf(name);
  const columns = { "--narrow": values.length % 3 === 0 ? 3 : 2, "--wide": values.length > 4 ? 3 : values.length } as CSSProperties;
  return (
    <div className="@container min-w-0">
      <div className="flex flex-col gap-x-6 gap-y-2.5 py-3.5 @lg:flex-row @lg:justify-between">
        <Name hint={hint} className="max-w-md min-w-0 @lg:w-40 @lg:shrink-0 @2xl:w-52">{title}</Name>
        <div
          role="radiogroup"
          aria-label={title}
          style={columns}
          className="grid min-w-0 flex-1 grid-cols-[repeat(var(--narrow),minmax(0,1fr))] gap-2 @lg:grid-cols-[repeat(var(--wide),minmax(0,8rem))] @lg:justify-end"
        >
          {values.map((value) => (
            <label
              key={value}
              className="relative cursor-pointer rounded-lg border p-1.5 transition-colors hover:border-foreground/30 has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input type="radio" name={name} checked={settings[name] === value} onChange={() => void save({ [name]: value })} className="sr-only" />
              <span aria-hidden className="block h-16 overflow-hidden rounded-md bg-background">{drawing(value)}</span>
              <span className="mt-1.5 block truncate text-center text-xs">{nameOf(name, value)}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

const STILL = 500;

/** The accent, free on the whole wheel of the colours or taken from the palette. The page follows the slider, and the server gets one change when it has been still for a moment. */
export function AccentRow() {
  const t = useT("settings");
  const { settings: { accentHue, palette } } = useFrame();
  const save = useSave();
  const [moved, setMoved] = useState<number | null>(null);
  const waiting = useRef<{ hue: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const send = (hue: number | null) => {
    clearTimeout(waiting.current?.timer);
    waiting.current = null;
    setMoved(null);
    void save({ accentHue: hue });
  };
  const move = (hue: number) => {
    setMoved(hue);
    showAccent(hue);
    clearTimeout(waiting.current?.timer);
    waiting.current = { hue, timer: setTimeout(() => send(hue), STILL) };
  };
  // Who leaves the page while it waits keeps the last colour too.
  const leave = useRef(send);
  useEffect(() => { leave.current = send; });
  useEffect(() => () => { if (waiting.current) leave.current(waiting.current.hue); }, []);
  const hue = moved ?? accentHue;
  return (
    <Row name={t("name.accentHue")} hint={t("hint.accentHue")}>
      <div className="flex w-full flex-col gap-1.5 sm:w-72">
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={359}
            aria-label={t("name.accentHue")}
            value={hue ?? PALETTES[palette].ah}
            onChange={(event) => move(Number(event.target.value))}
            className="hue-slider h-3 min-w-0 flex-1 cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            style={{ background: "linear-gradient(to right in oklch longer hue, oklch(0.72 0.13 0), oklch(0.72 0.13 359))" }}
          />
          <span aria-hidden className="size-6 rounded-full bg-primary" />
        </div>
        {/* It keeps its place, so nothing moves under the pointer. */}
        <button
          type="button"
          aria-disabled={hue === null || undefined}
          onClick={() => { if (hue !== null) send(null); }}
          className="self-start rounded-sm text-xs underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t("accentAuto")}
        </button>
      </div>
    </Row>
  );
}
