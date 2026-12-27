"use client";

import { useState } from "react";

export type SearchableOption = {
  id: number;
  label: string;
  detail?: string;
};

export function SearchableSelect({
  id,
  name,
  value,
  options,
  onChange,
  placeholder,
  required = false,
  disabled = false,
}: {
  id: string;
  name: string;
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  placeholder: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const selected = options.find((option) => String(option.id) === value);
  const [draft, setDraft] = useState<{ value: string; query: string } | null>(null);
  const query = draft?.value === value ? draft.query : selected?.label ?? "";

  return (
    <>
      <input
        id={id}
        type="search"
        list={`${id}-options`}
        value={query}
        onChange={(event) => {
          const nextQuery = event.target.value;
          const match = options.find((option) => option.label.toLocaleLowerCase() === nextQuery.trim().toLocaleLowerCase());
          const nextValue = match ? String(match.id) : "";
          setDraft({ value: nextValue, query: nextQuery });
          onChange(nextValue);
        }}
        placeholder={placeholder}
        required={required && !value}
        disabled={disabled}
        autoComplete="off"
        className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
      />
      <input type="hidden" name={name} value={value} />
      <datalist id={`${id}-options`}>
        {options.map((option) => (
          <option key={option.id} value={option.label} label={option.detail ?? option.label} />
        ))}
      </datalist>
    </>
  );
}
