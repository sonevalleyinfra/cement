import { desc, eq, sql, type SQL } from "drizzle-orm";
import { Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { TextLink } from "@/components/app/text-link";
import { db } from "@/db";
import { bankAccounts, receipts, retailers } from "@/db/schema";
import { bankAccountLabel } from "@/lib/bank-account-rules";
import { formatDayMonth } from "@/lib/datetime";
import { formatINR } from "@/lib/money";
import { stagger } from "@/lib/motion";
import { backFor } from "@/lib/nav-rules";
import { isRetailerOnly } from "@/lib/order-access";
import { can, isStaff } from "@/lib/permissions";
import { paidByLabel, paymentRowLine, toCheckExtras, toCheckTotal, type PaymentLine } from "@/lib/receipt-rules";
import { istStartOf } from "@/lib/report-range";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { ReasonAction, VerifyButton } from "./payment-actions";

const money = (p: number) => formatINR(p, { hidePaise: true });
const day = (key: string) => formatDayMonth(istStartOf(key));

const TONE: Record<PaymentLine["tone"], string> = {
  muted: "text-muted-foreground",
  wait: "text-amber-700",
  good: "text-emerald-700",
  bad: "text-rose-600",
};

/**
 * Which payments to list: a pure retailer sees their own shop's; staff see all of them.
 * Null = not allowed; "none" = nothing to show; `where` empty = every receipt.
 */
async function receiptFilter(user: { id: string; role?: string | null }): Promise<{ where?: SQL } | "none" | null> {
  if (isRetailerOnly(user.role)) {
    const [own] = await db.select({ id: retailers.id }).from(retailers).where(eq(retailers.userId, user.id)).limit(1);
    return own ? { where: eq(receipts.retailerId, own.id) } : "none";
  }
  if (!can(user.role, "viewReceipts")) return null;
  return {};
}

/**
 * One list for payments. Accounts (and the owner) see the online payments waiting for them on top,
 * each with "Not received" and "Received"; everything else follows as short rows, newest first.
 */
export default async function ReceiptsPage() {
  const { user } = await requireUser();
  const filter = await receiptFilter(user);
  if (filter === null) redirect("/dashboard");
  const staff = isStaff(user.role);
  const canCheck = can(user.role, "verifyPayments");

  // Newest 100 only, picked in the database.
  const rows =
    filter === "none"
      ? []
      : await db
          .select({
            id: receipts.id,
            retailer: retailers.name,
            mode: receipts.mode,
            onlineMethod: receipts.onlineMethod,
            status: receipts.status,
            totalPaise: receipts.totalPaise,
            receivedOn: receipts.receivedOn,
            utr: receipts.utr,
            note: receipts.note,
            payerName: receipts.payerName,
            chequeDate: receipts.chequeDate,
            chequeBank: receipts.chequeBank,
            accountName: bankAccounts.name,
            accountLast4: bankAccounts.last4,
            hasProof: sql<boolean>`${receipts.proofImage} is not null`,
          })
          .from(receipts)
          .innerJoin(retailers, eq(retailers.id, receipts.retailerId))
          .leftJoin(bankAccounts, eq(bankAccounts.id, receipts.bankAccountId))
          .where(filter.where)
          .orderBy(desc(receipts.createdAt))
          .limit(100);

  // Oldest first: the payment that has waited longest is checked first.
  const toCheck = canCheck ? rows.filter((r) => r.status === "unverified").reverse() : [];
  const rest = canCheck ? rows.filter((r) => r.status !== "unverified") : rows;
  const waiting = toCheckTotal(toCheck);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Payments"
        back={backFor(user.role, "/receipts")}
        action={
          staff &&
          can(user.role, "recordReceipt") && (
            <TextLink href="/receipts/new" strong className="gap-1">
              <Plus className="size-4" aria-hidden />
              New
            </TextLink>
          )
        }
      />
      {rows.length === 0 ? (
        <EmptyState title="No payments yet" />
      ) : (
        <>
          {toCheck.length > 0 && (
            <section className="flex flex-col gap-3" aria-label="Payments to check">
              <h2 className="tabular px-1 text-sm font-semibold text-amber-700">
                To check · {waiting.count} · {money(waiting.paise)}
              </h2>
              {toCheck.map((r, i) => {
                const extras = toCheckExtras({
                  account: r.accountName ? bankAccountLabel({ name: r.accountName, last4: r.accountLast4 }) : null,
                  chequeBank: r.chequeBank,
                  chequeDay: r.chequeDate ? day(r.chequeDate) : null,
                  payerName: r.payerName,
                });
                return (
                  <div
                    key={r.id}
                    className="animate-in-up flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/6"
                    style={stagger(i)}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <Link href={`/receipts/${r.id}`} className="min-w-0 truncate text-base font-semibold">
                        {r.retailer}
                      </Link>
                      <span className="tabular shrink-0 text-lg font-bold">{money(r.totalPaise)}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 wrap-anywhere">
                        {paidByLabel(r.mode, r.onlineMethod)} · <span className="tabular font-semibold">{r.utr}</span>
                      </span>
                      <span className="shrink-0 text-muted-foreground">{day(r.receivedOn)}</span>
                    </div>
                    {(extras || r.hasProof) && (
                      <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
                        <span className="min-w-0">{extras}</span>
                        {r.hasProof && (
                          <Link href={`/receipts/${r.id}`} className="shrink-0 font-semibold text-foreground underline underline-offset-4">
                            See photo
                          </Link>
                        )}
                      </div>
                    )}
                    {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}
                    <div className="mt-1">
                      <ReasonAction receiptId={r.id} action="reject" inline primary={<VerifyButton receiptId={r.id} />} />
                    </div>
                  </div>
                );
              })}
            </section>
          )}
          {rest.length > 0 && (
            <section className="flex flex-col gap-3" aria-label="All payments">
              {toCheck.length > 0 && <h2 className="px-1 text-sm font-semibold text-muted-foreground">Earlier</h2>}
              <ul className="animate-in-up divide-y divide-foreground/6 overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/6">
                {rest.map((r) => {
                  const line = paymentRowLine(r, day(r.receivedOn));
                  const off = r.status === "rejected" || r.status === "reversed";
                  return (
                    <li key={r.id}>
                      <Link href={`/receipts/${r.id}`} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2">
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-base font-semibold">{r.retailer}</span>
                          <span className={cn("text-xs font-medium", TONE[line.tone])}>{line.text}</span>
                        </span>
                        <span className={cn("tabular shrink-0 text-lg font-bold", off && "text-muted-foreground line-through")}>
                          {money(r.totalPaise)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
