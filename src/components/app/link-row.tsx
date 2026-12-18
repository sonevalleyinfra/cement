import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** One tappable line inside a `RowCard`: words on the left, one number on the right. `risk` shows it in red. */
export function LinkRow({ href, text, sub, value, risk }: { href: string; text: string; sub?: string; value?: string; risk?: boolean }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-muted">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base font-semibold [overflow-wrap:anywhere]">{text}</span>
        {sub && <span className={cn("text-xs", risk ? "font-medium text-rose-600" : "text-muted-foreground")}>{sub}</span>}
      </span>
      {value && <span className={cn("tabular shrink-0 text-base font-bold", risk && "text-rose-600")}>{value}</span>}
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground/60" />
    </Link>
  );
}
