import { cn } from "@/lib/utils";

// One colour per cement (`cementTone`), so an order visibly belongs with the truck carrying it.
const TONES = [
  { tag: "bg-emerald-50 text-emerald-900", dot: "bg-emerald-500" },
  { tag: "bg-violet-50 text-violet-900", dot: "bg-violet-500" },
  { tag: "bg-sky-50 text-sky-900", dot: "bg-sky-500" },
  { tag: "bg-amber-50 text-amber-900", dot: "bg-amber-500" },
  { tag: "bg-rose-50 text-rose-900", dot: "bg-rose-500" },
  { tag: "bg-orange-50 text-orange-900", dot: "bg-orange-500" },
];

/** The cement name and type as a coloured label: "Prism Champion Plus · PPC · Trade". */
export function CementTag({ label, tone, bags, className }: { label: string; tone: number; bags?: number; className?: string }) {
  const t = TONES[tone % TONES.length];
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-[13px] font-medium", t.tag, className)}>
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", t.dot)} />
      <span className="truncate">{label}</span>
      {bags !== undefined && <span className="tabular shrink-0 font-semibold">· {bags}</span>}
    </span>
  );
}

/** Bags in large type with a small "bags" after it. */
export function BigBags({ bags, className }: { bags: number; className?: string }) {
  return (
    <span className={cn("tabular shrink-0 text-xl leading-none font-bold whitespace-nowrap", className)}>
      {bags.toLocaleString("en-IN")} <span className="text-xs font-medium text-muted-foreground">{bags === 1 ? "bag" : "bags"}</span>
    </span>
  );
}
