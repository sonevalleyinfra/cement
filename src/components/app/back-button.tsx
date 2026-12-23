"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { MouseEvent } from "react";
import { previousScreenIndex } from "@/lib/nav-rules";

/** The parts of the browser's Navigation API used here (not in TypeScript's DOM types yet). */
type NavigationLike = {
  entries(): { key: string; url: string | null }[];
  currentEntry: { index: number } | null;
  traverseTo(key: string): unknown;
};

/**
 * The back arrow in `PageHeader`. It goes back to the screen the person came from, one screen at
 * a time (previousScreenIndex). With nothing to go back to (a link opened fresh, or an old browser),
 * it goes to `href`, the screen's fixed parent. A real link, so it also works before the page is ready.
 */
export function BackButton({ href, className }: { href: string; className?: string }) {
  function goBack(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const nav = (window as unknown as { navigation?: NavigationLike }).navigation;
    if (!nav?.currentEntry || typeof nav.traverseTo !== "function") return;
    const entries = nav.entries();
    const to = previousScreenIndex(
      entries.map((x) => x.url),
      nav.currentEntry.index,
    );
    if (to === null) return;
    e.preventDefault();
    nav.traverseTo(entries[to].key);
  }

  return (
    <Link href={href} aria-label="Back" className={className} onClick={goBack}>
      <ChevronLeft aria-hidden className="size-6" />
    </Link>
  );
}
