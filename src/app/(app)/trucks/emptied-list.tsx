"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { truckMatches } from "@/lib/truck-history-rules";

type Row = { id: string; number: string; driverName: string; lastUsed: string };

/** Trucks that are empty now, the one used last first, with a search by number or driver. */
export function EmptiedList({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const shown = rows.filter((r) => truckMatches(r, query));
  return (
    <div className="flex flex-col gap-3">
      <Input aria-label="Search trucks" placeholder="Truck number or driver" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
      {shown.length === 0 ? (
        <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">{rows.length === 0 ? "No emptied truck yet." : "No truck found."}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/60 rounded-2xl bg-card px-4 shadow-sm ring-1 ring-foreground/5">
          {shown.map((r) => (
            <li key={r.id}>
              <Link href={`/trucks/${r.id}`} className="flex min-h-14 items-center justify-between gap-3 py-3">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-base font-semibold">{r.number}</span>
                  <span className="truncate text-sm text-muted-foreground">{[r.driverName, r.lastUsed].filter(Boolean).join(" · ")}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
