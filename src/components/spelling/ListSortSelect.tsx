"use client";

import { Select } from "@noahwright/design";
import { COPY } from "@/content/copy";
import type { SpellingListSortOrder } from "@/lib/spelling/lists";

export default function ListSortSelect({
  value,
  onChange,
}: {
  value: SpellingListSortOrder;
  onChange: (value: SpellingListSortOrder) => void;
}) {
  const copy = COPY.spelling.listSort;
  return (
    <Select label={copy.label.text} value={value} onChange={(e) => onChange(e.target.value === "name" ? "name" : "original")}>
      <option value="original">{copy.original.text}</option>
      <option value="name">{copy.name.text}</option>
    </Select>
  );
}
