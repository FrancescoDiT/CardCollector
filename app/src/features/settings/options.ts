import { z } from "zod";
import { SETTINGS, type SettingName, type Settings } from "@/contracts/settings.ts";
import { useT } from "@/i18n/use-t.ts";

/** The settings with a short list of values. The others are switches, and the accent has a slider. */
export type ListName = Exclude<{ [Name in SettingName]: Settings[Name] extends boolean ? never : Name }[SettingName], "accentHue">;

/** The values that the contract allows. The server checks with the same list, so the page never offers one that is refused. */
export function valuesOf<Name extends ListName>(name: Name) {
  const { schema }: { schema: z.ZodType } = SETTINGS[name];
  const values =
    schema instanceof z.ZodEnum ? schema.options
    : schema instanceof z.ZodLiteral ? [...schema.values]
    : schema instanceof z.ZodNumber ? Array.from({ length: schema.maxValue! - schema.minValue! + 1 }, (_, i) => schema.minValue! + i)
    : [];
  return values as Settings[Name][];
}

/** The name of a value: `nameOf("backdrop", "silk")`. */
export function useOptionName() {
  const t = useT("settings.option");
  const common = useT("common");
  return <Name extends ListName>(name: Name, value: Settings[Name]): string => {
    if (name === "keepCopies") return String(value);
    if (name === "defaultRange") return common(`range.${value as Settings["defaultRange"]}`);
    if (name === "defaultCondition") return common(`condition.${value as Settings["defaultCondition"]}`);
    if (name === "defaultCardLang") return common(`language.${value as Settings["defaultCardLang"]}`);
    return (t as (key: string) => string)(`${name}.${value}`); // en/settings.ts has a name for each value, or it does not compile
  };
}
