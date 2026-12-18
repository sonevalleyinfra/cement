import Link from "next/link";
import { HomeHeading, RowCard } from "@/components/app/action-tile";
import { chipClass } from "@/components/app/chip";
import { LinkRow } from "@/components/app/link-row";
import { PageHeader } from "@/components/app/page-header";
import { RangeForm } from "@/components/app/range-form";
import { roundedRupees, supplierLine } from "@/lib/business-overview-rules";
import { getOverrideTotals } from "@/lib/credit-check";
import { formatINR, formatINRCompact } from "@/lib/money";
import { getOwnerPeriod } from "@/lib/owner-home";
import { rolesFor } from "@/lib/permissions";
import { matchPreset, presetRange } from "@/lib/report-presets";
import { param, rangeQuery, reportRange } from "@/lib/report-range";
import { getCementReport, getDuesAging, getLossReport } from "@/lib/reports";
import { requireRole } from "@/lib/session";
import { getSuppliers } from "@/lib/suppliers";
import { bagsText } from "@/lib/words";

const rupees = (p: number) => (Math.abs(p) >= 1_00_000_00 ? formatINRCompact(p) : formatINR(p, { hidePaise: true }));

const QUICK = [
  { id: "today", label: "Today" },
  { id: "this_week", label: "Week" },
  { id: "mtd", label: "Month" },
] as const;

/** Every report as one line with its main number, in three groups. The dates carry into each report. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(...rolesFor("viewReports"));
  const sp = await searchParams;
  const range = reportRange({ from: param(sp.from), to: param(sp.to) });
  const now = new Date();
  const preset = matchPreset(range, now);
  const quick = QUICK.find((c) => c.id === preset);
  // "Dates" opens the two date boxes; it is also on when the dates match none of the three buttons.
  const picking = param(sp.pick) === "1" || !quick;
  const [p, dues, losses, overrides, suppliers, cement] = await Promise.all([
    getOwnerPeriod(range),
    getDuesAging(range),
    getLossReport(range),
    getOverrideTotals(range),
    getSuppliers(),
    getCementReport(range, "cement"),
  ]);
  const q = rangeQuery(range);
  const owed = supplierLine(suppliers.reduce((n, s) => n + s.balancePaise, 0));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Reports" back="/more" />
      <nav aria-label="Dates" className="grid grid-cols-4 gap-2">
        {QUICK.map((c) => (
          <Link key={c.id} href={`/reports?${rangeQuery(presetRange(c.id, now))}`} replace scroll={false} className={chipClass(!picking && c.id === preset, "px-2")}>
            {c.label}
          </Link>
        ))}
        <Link href={`/reports?${q}&pick=1`} replace scroll={false} className={chipClass(picking, "px-2")}>
          Dates
        </Link>
      </nav>
      {picking && <RangeForm from={range.from} to={range.to} keep={{ pick: "1" }} />}

      <section className="flex flex-col gap-2">
        <HomeHeading>Money</HomeHeading>
        <RowCard>
          <LinkRow href={`/reports/sales?${q}`} text="Sales" value={rupees(p.sales.paise)} />
          <LinkRow href={`/reports/profit?${q}`} text="Profit" value={roundedRupees(p.profit.paise)} />
          <LinkRow href={`/reports/cash?${q}`} text="Payments received" value={rupees(p.collected.totalPaise)} />
          <LinkRow href={`/reports/dues?${q}`} text="Shop dues" value={rupees(dues.total.duePaise)} />
        </RowCard>
      </section>

      <section className="flex flex-col gap-2">
        <HomeHeading>Goods</HomeHeading>
        <RowCard>
          <LinkRow href={`/reports/cement?${q}`} text="Cement" sub="By cement, brand and type" value={`${bagsText(cement.total.soldBags)} sold`} />
          <LinkRow href={`/reports/purchases?${q}`} text="Purchases" value={bagsText(p.purchase.bags)} />
          <LinkRow href={`/reports/stock?${q}`} text="Stock" value={bagsText(cement.total.stockBags)} />
          <LinkRow href={`/reports/losses?${q}`} text="Damage and loss" value={bagsText(losses.total.bags)} />
        </RowCard>
      </section>

      <section className="flex flex-col gap-2">
        <HomeHeading>People</HomeHeading>
        <RowCard>
          <LinkRow href={`/reports/staff?${q}`} text="Staff work" />
          <LinkRow href={`/reports/statement?${q}`} text="Shop statement" />
          <LinkRow href={`/reports/suppliers?${q}`} text="Supplier statement" sub={owed.label} value={rupees(owed.amountPaise)} />
          <LinkRow href={`/reports/overrides?${q}`} text="Over-limit orders" value={String(overrides.count)} />
        </RowCard>
      </section>
    </div>
  );
}
