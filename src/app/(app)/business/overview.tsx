import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { HomeHeading, RowCard } from "@/components/app/action-tile";
import { collectedSub, type OverviewPeriod, profitSub, roundedRupees, supplierLine, watchRows } from "@/lib/business-overview-rules";
import { overridesMonthText } from "@/lib/credit-check-rules";
import { NO_LIMIT_FILTER } from "@/lib/home-rules";
import { formatINR, formatINRCompact } from "@/lib/money";
import { getCashWithStaff, getOwnerPeriod, getOwnerRisk, getTopOverdue } from "@/lib/owner-home";
import { homeWindows } from "@/lib/owner-home-rules";
import { rangeOf, rangeQuery } from "@/lib/report-range";
import { getSuppliers } from "@/lib/suppliers";
import { cn } from "@/lib/utils";
import { bagsText, formatCount } from "@/lib/words";

const money = (p: number) => formatINR(p, { hidePaise: true });
const short = (p: number) => (Math.abs(p) >= 1_00_000_00 ? formatINRCompact(p) : money(p));

function Tile({ label, value, sub, good }: { label: string; value: string; sub: string; good?: boolean }) {
  return (
    <div className="flex min-h-24 flex-col justify-center rounded-2xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/6">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("tabular text-xl leading-tight font-bold", good && "text-emerald-700")}>{value}</span>
      <span className="min-h-4 text-xs text-muted-foreground">{sub}</span>
    </div>
  );
}

function Row({ href, text, sub, value, risk }: { href: string; text: string; sub?: string; value?: string; risk?: boolean }) {
  return (
    <Link href={href} className="flex min-h-16 items-center gap-3 px-4 py-2 active:bg-muted">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base font-semibold [overflow-wrap:anywhere]">{text}</span>
        {sub && <span className={cn("text-xs", risk ? "font-medium text-rose-600" : "text-muted-foreground")}>{sub}</span>}
      </span>
      {value && <span className={cn("tabular shrink-0 text-base font-bold", risk && "text-rose-600")}>{value}</span>}
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground/60" />
    </Link>
  );
}

/** The owner's overview: four numbers for the period, what needs watching, and three balances. */
export async function Overview({ period }: { period: OverviewPeriod }) {
  const now = new Date();
  const w = homeWindows(now);
  const range = period === "today" ? rangeOf(w.today, w.today) : w.mtd;

  const [p, risk, cashStaff, suppliers, late] = await Promise.all([
    getOwnerPeriod(range),
    getOwnerRisk(w, now),
    getCashWithStaff(now),
    getSuppliers(),
    getTopOverdue(w),
  ]);

  const watch = watchRows({
    overdueShops: risk.overdueShops,
    overduePaise: risk.overduePaise,
    lateShops: late,
    cashStaff,
    noLimitShops: risk.noLimitShops,
    overrides: { count: risk.overrides.count, text: overridesMonthText(risk.overrides), href: `/reports/overrides?${rangeQuery(w.mtd)}` },
    noLimitHref: `/retailers?filter=${NO_LIMIT_FILTER}`,
  });
  const owed = supplierLine(suppliers.reduce((n, s) => n + s.balancePaise, 0));

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Tile label="Sold" value={short(p.sales.paise)} sub={bagsText(p.sales.bags)} />
        <Tile label="Collected" value={short(p.collected.totalPaise)} sub={collectedSub(p.collected)} />
        <Tile label="Bought" value={short(p.purchase.paise)} sub={bagsText(p.purchase.bags)} />
        <Tile label="Profit" value={roundedRupees(p.profit.paise)} sub={profitSub(p.profit.perBagPaise)} good={p.profit.paise > 0} />
      </div>

      <section className="flex flex-col gap-2">
        <HomeHeading>Watch</HomeHeading>
        {watch.length === 0 ? (
          <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground shadow-card ring-1 ring-foreground/6">Nothing needs you now.</p>
        ) : (
          <RowCard>
            {watch.map((r) => (
              <Row key={r.key} href={r.href} text={r.text} sub={r.sub} value={r.amountPaise === null ? undefined : money(r.amountPaise)} risk={r.tone === "risk"} />
            ))}
          </RowCard>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <HomeHeading>Balances</HomeHeading>
        <RowCard>
          <Row href="/ledger" text="Shops owe you" value={short(risk.outstandingPaise)} />
          <Row href="/suppliers" text={owed.label} value={short(owed.amountPaise)} />
          <Row
            href="/stock"
            text="Stock value"
            sub={risk.stock.unvaluedBags > 0 ? `${formatCount(risk.stock.unvaluedBags)} bags have no cost` : undefined}
            value={short(risk.stock.valuePaise)}
          />
        </RowCard>
      </section>
    </>
  );
}
