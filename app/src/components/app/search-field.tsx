"use client";
import { SearchIcon, XIcon } from "lucide-react";
import { useRef } from "react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { useT } from "@/i18n/use-t.ts";

/** A search with a button that empties it. The button goes away with its own press, so the keyboard goes back to the field. */
export function SearchField({ value, onChange, label, className }: { value: string; onChange: (value: string) => void; label: string; className?: string }) {
  const t = useT("common.action");
  const field = useRef<HTMLInputElement>(null);
  return (
    <InputGroup className={className}>
      <InputGroupAddon><SearchIcon /></InputGroupAddon>
      <InputGroupInput
        ref={field}
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        maxLength={100}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="scroll-mt-32 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label={t("clearSearch")}
            title={t("clearSearch")}
            onClick={() => {
              onChange("");
              field.current?.focus();
            }}
          >
            <XIcon />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
