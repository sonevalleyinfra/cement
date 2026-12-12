"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { TextLink } from "@/components/app/text-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * The orders list's title row. Search stays behind a small icon until it is tapped (or a search is on),
 * so the list starts right under the title.
 */
export function OrdersTop({
  title,
  back,
  q,
  canSearch,
  keep,
  clearHref,
}: {
  title: string;
  back: string;
  q: string;
  canSearch: boolean;
  /** Address values the search must keep (the tab, Mine / All). */
  keep: Record<string, string>;
  clearHref: string;
}) {
  const [open, setOpen] = useState(q !== "");
  return (
    <div className="mb-4 flex flex-col gap-3">
      <PageHeader
        title={title}
        back={back}
        action={
          canSearch && (
            <button
              type="button"
              aria-label="Search orders"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="-mr-3 inline-flex size-12 items-center justify-center rounded-full transition-[transform,background-color] duration-150 ease-out hover:bg-muted active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Search aria-hidden className="size-5" />
            </button>
          )
        }
      />
      {canSearch && open && (
        <form method="get" action="/orders" role="search" className="flex flex-col gap-1">
          {Object.entries(keep).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <div className="flex gap-2">
            <Input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Shop, phone or order no."
              aria-label="Search orders"
              autoComplete="off"
              maxLength={60}
              enterKeyHint="search"
              autoFocus={q === ""}
            />
            <Button type="submit" variant="outline" className="h-12">
              Search
            </Button>
          </div>
          {q && (
            <div>
              <TextLink href={clearHref} replace scroll={false}>
                Clear
              </TextLink>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
