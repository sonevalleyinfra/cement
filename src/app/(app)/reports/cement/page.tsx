import { CementBar } from "@/components/app/cement-bar";
import { EmptyState } from "@/components/app/empty-state";
import { FilterTabs } from "@/components/app/filter-tabs";
import { roundedRupees } from "@/lib/business-overview-rules";
import { CEMENT_VIEW_LABELS, CEMENT_VIEWS, type CementRow, cementView } from "@/lib/cement-report-rules";
import { formatINR } from "@/lib/money";
import { rolesFor } from "@/lib/permissions";
import { param, reportRange } from "@/lib/report-range";
import { getCementReport } from "@/lib/reports";
import { requireRole } from "@/lib/session";
import { bagsText, formatCount } from "@/lib/words";
import { ReportFrame } from "../report-frame";

const rupees = (p: number) => formatINR(p, { hidePaise: true });

function soldLine(r: CementRow): string {
  if (r.soldBags === 0) return "Not sold in these dates";
  const profit = r.profitPerBagPaise === null ? "cost not known" : `profit ${roundedRupees(r.profitPerBagPaise)} a bag`;
  return `Sold ${rupees(r.salesPaise)} · ${profit}`;
}

function Line({ r, total }: { r: CementRow; total?: boolean }) {
  return (
    <li className="flex flex-col px-4 py-3">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">{r.label}</span>
        <span className="tabular shrink-0 text-base font-bold">{bagsText(r.soldBags)}</span>
      </span>
      <span className="text-xs text-muted-foreground">{soldLine(r)}</span>
      <span className="text-xs text-muted-foreground">
        Bought {formatCount(r.boughtBags)} · in stock {formatCount(r.stockBags)}
      </span>
      {!total && <CementBar share={r.share} />}
    </li>
  );
}

/** Cement-wise numbers for the dates picked: each cement, or added up by brand or by type. */
export default async function CementReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(...rolesFor("viewReports"));
  const sp = await searchParams;
  const range = reportRange({ from: param(sp.from), to: param(sp.to) });
  const view = cementView(sp.view);
  const { rows, total } = await getCementReport(range, view);
  return (
    <ReportFrame title="Cement" range={range} keep={view === "cement" ? undefined : { view }}>
      <FilterTabs
        path="/reports/cement"
        param="view"
        value={view === "cement" ? "" : view}
        label="Group by"
        extra={{ from: range.from, to: range.to }}
        tabs={CEMENT_VIEWS.map((v) => ({ value: v === "cement" ? "" : v, label: CEMENT_VIEW_LABELS[v] }))}
      />
      {rows.length === 0 ? (
        <EmptyState title="No cement yet" />
      ) : (
        <ul className="flex flex-col divide-y divide-foreground/8 overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/6">
          {rows.map((r) => (
            <Line key={r.key} r={r} />
          ))}
          {rows.length > 1 && <Line r={total} total />}
        </ul>
      )}
    </ReportFrame>
  );
}
