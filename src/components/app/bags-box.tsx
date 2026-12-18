"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cleanBagsText, readBags } from "@/lib/bags-input";

/**
 * The bags number between − and + buttons. Shows what is typed: "10.5" stays on screen and is
 * reported as null (not whole bags) so the form can refuse it, instead of being read as 105.
 * `notWhole` = the form holds a null for this box; then the typed text is shown, else `value`.
 */
export function BagsBox({
  value,
  notWhole,
  onBags,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number;
  notWhole: boolean;
  onBags: (bags: number | null) => void;
}) {
  const [draft, setDraft] = useState("");
  return (
    <Input
      inputMode="numeric"
      {...props}
      aria-invalid={notWhole || undefined}
      value={notWhole ? draft : String(value)}
      onChange={(e) => {
        const text = cleanBagsText(e.target.value);
        setDraft(text);
        onBags(readBags(text));
      }}
    />
  );
}
