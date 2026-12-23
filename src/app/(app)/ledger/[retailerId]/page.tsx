import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { CallButton } from "@/components/app/call-button";
import { EmptyState } from "@/components/app/empty-state";
import { DateFilter } from "@/components/app/date-filter";
import { Stat } from "@/components/app/stat";
import { PageHeader } from "@/components/app/page-header";
import { db } from "@/db";
import { receipts, retailers, user as users } from "@/db/schema";
import { formatDate, formatDateTime, formatDayMonth } from "@/lib/datetime";
import { isUuid } from "@/lib/ids";
import { getEntries } from "@/lib/ledger";
import { newestFirstWithBalance } from "@/lib/ledger-rules";
import { balanceLine, ledgerRowsForViewer, passbookTitle } from "@/lib/ledger-view-rules";
import { formatINR } from "@/lib/money";
import { isRetailerOnly } from "@/lib/order-access";
import { getOverdueRows } from "@/lib/overdue";
import { optionalRange } from "@/lib/report-range";
import { buildStatement, byOptionalMoment, retailerEntrySide } from "@/lib/statement-rules";
import { can, isStaff } from "@/lib/permissions";
import { hasAnyRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { shopAccount } from "@/lib/shop-account-rules";
import { cn } from "@/lib/utils";
import { daysText } from "@/lib/words";
import { mayViewLedger } from "../access";
import { LedgerActions } from "./ledger-actions";

const money = (p: number) => formatINR(p, { hidePaise: true });

function ShopList({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-xs font-semibold text-muted-foreground">{title}</h2>
      <ul className="flex flex-col divide-y divide-border/60 rounded-3xl bg-card shadow-card ring-1 ring-foreground/6">{children}</ul>
    </section>
  );
}

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function RetailerLedgerPage({
  params,
  searchParams,
}: {
  params: Promise<{ retailerId: string }>;
  searchParams?: Search;
}) {
  const { user } = await requireUser();
  if (!can(user.role, "viewLedger")) redirect("/dashboard");
  const { retailerId } = await params;
  if (!isUuid(retailerId)) notFound();
  if (!(await mayViewLedger(user, retailerId))) notFound();

  const [retailer] = await db.select().from(retailers).where(eq(retailers.id, retailerId)).limit(1);
  if (!retailer) notFound();

  const staff = hasAnyRole(user.role, ["accounts", "sales"]);

  const [rows, unverifiedList] = await Promise.all([
    getEntries(retailerId),
    db
      .select({
        id: receipts.id,
        receiptNo: receipts.receiptNo,
        totalPaise: receipts.totalPaise,
        mode: receipts.mode,
        utr: receipts.utr,
        note: receipts.note,
        createdAt: receipts.createdAt,
        receivedBy: receipts.receivedBy,
      })
      .from(receipts)
      .where(and(eq(receipts.retailerId, retailerId), eq(receipts.status, "unverified"))),
  ]);
  const actors = new Map(
    (await db.select({ id: users.id, name: users.name }).from(users)).map((u) => [u.id, u.name]),
  );

  // Newest first; each row keeps its running balance.
  const withBalance = newestFirstWithBalance(rows);
  const balance = withBalance[0]?.balancePaise ?? 0;
  const sourceById = new Map(withBalance.map((r) => [r.id, r]));

  // A shop's own login sees no dispatch amounts and no running balance (owner's rule, ledger-view-rules).
  const entries = ledgerRowsForViewer(user.role, withBalance);
  const hasOpening = rows.some((r) => r.kind === "opening");

  const anyStaff = isStaff(user.role);
  // "Filter by date" (any staff, sales included): no dates = every entry, as before. With dates, only those
  // days' entries, and the balance at the start and end of them (statement-rules).
  const sp = (await searchParams) ?? {};
  const range = anyStaff ? optionalRange({ from: sp.from, to: sp.to }) : optionalRange({});
  const dated = Boolean(range.from || range.to);
  const where = byOptionalMoment(range);
  const shown = dated ? entries.filter((e) => where(e.createdAt) === "in") : entries;
  const period = dated ? buildStatement(rows, (r) => where(r.createdAt), retailerEntrySide) : null;
  const owes = balanceLine(balance);
  const heading = anyStaff
    ? owes.label === "Advance" ? "Paid in advance" : "Has to pay"
    : owes.label === "Advance" ? "You paid in advance" : "You have to pay";
  // The shop's own login gets two plain lists (payments, goods received) instead of the staff passbook.
  const own = isRetailerOnly(user.role) ? shopAccount(withBalance) : null;
  const late = anyStaff ? (await getOverdueRows()).find((r) => r.retailerId === retailerId) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={own ? "My account" : retailer.name}
        back={staff ? "/ledger" : "/dashboard"}
      />

      <div className="flex items-center gap-3 rounded-3xl bg-card p-5 shadow-card ring-1 ring-foreground/6">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm text-muted-foreground">{heading}</span>
          <span className={cn("tabular text-4xl font-bold", owes.label === "Advance" && "text-emerald-700")}>{money(owes.amountPaise)}</span>
          {late && late.overduePaise > 0 && (
            <span className="mt-1 text-sm font-medium text-rose-600">Late by {daysText(late.daysPastTerms)}</span>
          )}
          {own?.lastPaid && (
            <span className="mt-1 text-sm text-muted-foreground">
              Last paid <span className="tabular">{money(own.lastPaid.amountPaise)}</span> · {formatDayMonth(own.lastPaid.at)}
            </span>
          )}
        </div>
        {anyStaff && <CallButton phone={retailer.phone} shop={retailer.name} className="size-12 text-emerald-700" />}
      </div>

      <LedgerActions
        retailerId={retailerId}
        canOpen={can(user.role, "setOpeningBalance") && !hasOpening}
        canAdjust={can(user.role, "adjustLedger")}
        canCollect={can(user.role, "recordReceipt")}
        duesPaise={balance > 0 ? balance : 0}
      />

      {unverifiedList.length > 0 && (
        <ul className="flex flex-col divide-y divide-amber-500/20 rounded-3xl bg-amber-500/10 px-4 ring-1 ring-amber-500/30">
          {unverifiedList.map((u) => (
            <li key={u.id} className="flex min-h-14 items-center justify-between gap-3 py-2 text-amber-900">
              <div className="flex min-w-0 flex-col">
                <span className="text-base font-semibold">Paid online, being checked</span>
                <span className="text-xs">{formatDate(u.createdAt)}</span>
              </div>
              <span className="tabular shrink-0 text-base font-bold">{money(u.totalPaise)}</span>
            </li>
          ))}
        </ul>
      )}

      {anyStaff && !own && <DateFilter from={range.from} to={range.to} clearHref={`/ledger/${retailerId}`} />}

      {period && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 rounded-3xl bg-card p-5 shadow-card ring-1 ring-foreground/6">
          <Stat label={`${balanceLine(period.openingPaise).label} at start`} value={money(balanceLine(period.openingPaise).amountPaise)} />
          <Stat label={`${balanceLine(period.closingPaise).label} at end`} value={money(balanceLine(period.closingPaise).amountPaise)} />
          <Stat label="Goods billed" value={money(period.debitsPaise)} />
          <Stat label="Paid" value={money(-period.creditsPaise)} />
        </div>
      )}

      {own ? (
        own.payments.length + own.goods.length + own.other.length === 0 ? (
          <EmptyState title="No entries yet" />
        ) : (
          <>
            {own.payments.length > 0 && (
              <ShopList title="Payments">
                {own.payments.map((p) => (
                  <li key={p.id} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2">
                    <div className="flex min-w-0 flex-col">
                      <span className={cn("truncate text-base font-semibold", p.cancelled && "text-muted-foreground line-through")}>{p.how}</span>
                      <span className="text-xs text-muted-foreground">{[formatDate(p.at), p.cancelled && p.how !== "Payment cancelled" ? "cancelled" : null].filter(Boolean).join(" · ")}</span>
                    </div>
                    <span className={cn("tabular shrink-0 text-lg font-bold", p.cancelled ? "text-muted-foreground line-through" : "text-emerald-700")}>
                      {money(p.amountPaise)}
                    </span>
                  </li>
                ))}
              </ShopList>
            )}
            {own.goods.length > 0 && (
              <ShopList title="Goods received">
                {own.goods.map((g) => (
                  <li key={g.id} className="flex min-h-16 flex-col justify-center px-4 py-2">
                    <span className="text-base font-semibold [overflow-wrap:anywhere]">{g.text}</span>
                    <span className="text-xs text-muted-foreground">{[formatDate(g.at), g.truck].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ShopList>
            )}
            {own.other.length > 0 && (
              <ShopList title="Other">
                {own.other.map((o) => (
                  <li key={o.id} className="flex min-h-14 flex-col justify-center px-4 py-2">
                    <span className="text-base font-semibold">{o.text}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(o.at)}</span>
                  </li>
                ))}
              </ShopList>
            )}
          </>
        )
      ) : shown.length === 0 ? (
        <EmptyState title={dated ? "Nothing in these dates" : "No entries yet"} />
      ) : (
        <ul className="flex flex-col divide-y divide-border/60 rounded-3xl bg-card shadow-card ring-1 ring-foreground/6">
          {shown.map((e) => {
            const src = sourceById.get(e.id);
            const paid = e.amountPaise !== null && e.amountPaise < 0;
            const details = [
              e.what,
              e.backdated ? null : formatDateTime(e.createdAt),
              e.note,
              e.actorId ? actors.get(e.actorId) : null,
              e.balancePaise !== null ? `${heading} after this: ${money(balanceLine(e.balancePaise).amountPaise)}` : null,
            ].filter(Boolean);
            return (
              <li key={e.id}>
                <details className="group">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-base font-semibold">{src ? passbookTitle(src, anyStaff) : e.label}</span>
                      <span className="text-xs text-muted-foreground">{formatDate(e.createdAt)}</span>
                    </div>
                    {e.amountPaise !== null && (
                      <span className={cn("tabular shrink-0 text-lg font-bold", paid ? "text-emerald-700" : "text-rose-600")}>
                        {paid ? money(e.amountPaise) : `+${money(e.amountPaise)}`}
                      </span>
                    )}
                  </summary>
                  {details.length > 0 && (
                    <div className="flex flex-col gap-0.5 px-4 pb-3 text-sm text-muted-foreground">
                      {details.map((d, i) => (
                        <span key={i}>{d}</span>
                      ))}
                    </div>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
