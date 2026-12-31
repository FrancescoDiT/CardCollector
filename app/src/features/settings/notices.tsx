import { useId } from "react";
import { useFrame } from "@/components/app/frame.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { useSave } from "@/components/app/use-save.ts";
import { Switch } from "@/components/ui/switch";
import type { Settings } from "@/contracts/settings.ts";
import { Game } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";

type NoticeName = keyof Settings & `notice.${string}`;

/** What arrives in the bell. A reminder for one set is asked for on that set, and it does not depend on these. */
export function Notices() {
  const t = useT("settings");
  const words = useT("common.game");
  return (
    <Panel title={t("section.notices")} description={t("notice.hint")} bodyClassName="py-2">
      <NoticeSwitch name="notice.prices" label={t("notice.prices")} hint={t("notice.pricesHint")} />
      <h3 className="border-t pt-4 text-sm font-medium">{t("notice.sets")}</h3>
      <div className="mt-3 grid gap-x-10 gap-y-4 md:grid-cols-3">
        {Game.options.map((game) => (
          <fieldset key={game} className="min-w-0">
            <legend className="flex items-center gap-2 text-sm"><GameMark game={game} />{words(game)}</legend>
            <div className="divide-y">
              {game !== "pokemon" && <NoticeSwitch name={`notice.${game}.announced`} label={t("notice.announced")} />}
              <NoticeSwitch name={`notice.${game}.released`} label={t("notice.released")} hint={game === "pokemon" ? t("notice.pokemonHint") : undefined} />
            </div>
          </fieldset>
        ))}
      </div>
    </Panel>
  );
}

function NoticeSwitch({ name, label, hint }: { name: NoticeName; label: string; hint?: string }) {
  const { settings } = useFrame();
  const save = useSave();
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-3 py-3 text-sm">
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && <p id={`${id}-hint`} className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} aria-describedby={hint && `${id}-hint`} checked={settings[name]} onCheckedChange={(on) => void save({ [name]: on })} />
    </div>
  );
}
