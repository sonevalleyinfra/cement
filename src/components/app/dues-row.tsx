import Link from "next/link";
import { CallButton } from "@/components/app/call-button";
import { formatINR } from "@/lib/money";
import type { OverdueRow } from "@/lib/overdue-rules";
import { cn } from "@/lib/utils";
import { daysText } from "@/lib/words";

/**
 * One shop on the Shop dues list: name, how late it is, what it owes, and a call button. The whole
 * row is a link (`href`); the call button sits above it, so tapping it dials instead of opening the link.
 */
export function DuesRow({ row, href }: { row: OverdueRow; href: string }) {
  const late = row.overduePaise > 0;
  return (
    <div className={cn("relative flex min-h-16 items-center gap-2 py-2 pr-2 pl-4", !row.active && "opacity-60")}>
      <div className="flex min-w-0 flex-1 flex-col">
        <Link
          href={href}
          className="truncate text-base font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          {row.name}
        </Link>
        <span className={cn("text-xs font-medium", late ? "text-rose-600" : "text-muted-foreground")}>
          {late ? `Late by ${daysText(row.daysPastTerms)}` : "Not late"}
        </span>
      </div>
      <span className="tabular shrink-0 text-lg font-bold">{formatINR(row.duePaise, { hidePaise: true })}</span>
      <CallButton phone={row.phone} shop={row.name} className="relative z-10 size-12 text-emerald-700" />
    </div>
  );
}
