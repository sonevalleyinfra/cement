import { ArrowLeftRight, Building2, ChevronRight, PackagePlus, Truck } from "lucide-react";
import Link from "next/link";
import { BigBags, CementTag } from "@/components/app/cement-tag";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { getProducts } from "@/lib/catalogue";
import { backFor } from "@/lib/nav-rules";
import { can, rolesFor } from "@/lib/permissions";
import { hasRole, isAdmin } from "@/lib/roles";
import { getSendBoard } from "@/lib/send-goods";
import { cementLabel, cementTone } from "@/lib/send-goods-rules";
import { requireRole } from "@/lib/session";
import { getBalances } from "@/lib/stock";
import { godownLists, stockTab, stockTotals } from "@/lib/stock-list-rules";
import { cn } from "@/lib/utils";
import { bagsText, formatCount } from "@/lib/words";

const CARD = "flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5";
const TAB = "flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors";
const ACTION =
  "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary/10 px-3 text-sm font-semibold text-primary ring-1 ring-primary/20 transition-transform active:scale-[0.98]";

/** Stock in two tabs: what is on each truck (opens first), and what is in the godown. */
export default async function StockPage({ searchParams }: { searchParams?: Promise<{ tab?: string }> }) {
  const { user } = await requireRole(...rolesFor("viewStock"));
  const sp = searchParams ? await searchParams : {};
  const tab = stockTab(sp.tab);
  const [products, balances, board] = await Promise.all([getProducts({ activeOnly: false }), getBalances(), getSendBoard()]);

  const look = new Map(products.map((p) => [p.id, { label: cementLabel(p), tone: cementTone(p.id) }]));
  const totals = stockTotals(balances);
  const godowns = godownLists(
    balances.map((b) => ({ productId: b.productId, placeKey: b.placeKey, placeName: b.placeName, kind: b.kind, bags: b.bags })),
    board.godowns.map((g) => ({ key: g.key, name: g.name })),
    look,
  );
  // The truck page (and the emptied trucks list) is for the people who handle trucks and their money.
  const seesTrucks = isAdmin(user.role) || hasRole(user.role, "logistics") || hasRole(user.role, "accounts");
  const canBuy = can(user.role, "recordPurchase");
  const canMove = can(user.role, "transferStock");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Stock" back={backFor(user.role, "/stock")} />

      <nav aria-label="Where the stock is" className="flex gap-1 rounded-2xl bg-muted p-1">
        <Link href="/stock" aria-current={tab === "trucks" ? "page" : undefined} className={cn(TAB, tab === "trucks" ? "bg-card shadow-sm" : "text-muted-foreground")}>
          <Truck aria-hidden className="size-4" />
          {`Trucks · ${formatCount(totals.trucks)}`}
        </Link>
        <Link href="/stock?tab=godown" aria-current={tab === "godown" ? "page" : undefined} className={cn(TAB, tab === "godown" ? "bg-card shadow-sm" : "text-muted-foreground")}>
          <Building2 aria-hidden className="size-4" />
          {`Godown · ${formatCount(totals.godown)}`}
        </Link>
      </nav>

      {tab === "godown" &&
        (godowns.length === 0 ? (
          <EmptyState title="No godown yet" icon={Building2} tone="blue" />
        ) : (
          godowns.map((g) => (
            <section key={g.key} className={CARD}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="min-w-0 truncate text-base font-bold">{g.name}</h2>
                <BigBags bags={g.bags} />
              </div>
              {g.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">No bags here now.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border/60">
                  {g.items.map((i) => (
                    <li key={i.productId} className="flex items-center justify-between gap-3 py-2.5">
                      <CementTag label={i.label} tone={i.tone} className="min-w-0" />
                      <span className="tabular shrink-0 text-base font-semibold">{formatCount(i.bags)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))
        ))}

      {tab === "trucks" &&
        (board.trucks.length === 0 ? (
          <EmptyState title="No truck has bags now" icon={Truck} tone="blue" />
        ) : (
          board.trucks.map((t) => {
            const body = (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-base font-bold">{t.number}</span>
                    {t.driverName && <span className="truncate text-sm text-muted-foreground">{t.driverName}</span>}
                  </span>
                  <BigBags bags={t.bags} />
                </div>
                <ul className="flex flex-col divide-y divide-border/60">
                  {t.loads.map((l) => (
                    <li key={l.productId} className="flex items-center justify-between gap-3 py-2.5">
                      <CementTag label={l.label} tone={l.tone} className="min-w-0" />
                      <span className="tabular shrink-0 text-base font-semibold">{formatCount(l.bags)}</span>
                    </li>
                  ))}
                </ul>
              </>
            );
            return seesTrucks ? (
              <Link key={t.id} href={`/trucks/${t.id}`} aria-label={`${t.number}, ${bagsText(t.bags)}`} className={cn(CARD, "transition-transform active:scale-[0.99]")}>
                {body}
              </Link>
            ) : (
              <section key={t.id} className={CARD}>
                {body}
              </section>
            );
          })
        ))}

      {tab === "trucks" && seesTrucks && (
        <Link href="/trucks" className="flex min-h-11 items-center justify-center gap-1 text-sm font-semibold text-primary">
          Emptied trucks
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      )}

      {(canBuy || canMove) && (
        <div className="flex gap-2">
          {canBuy && (
            <Link href="/stock/purchase" className={ACTION}>
              <PackagePlus aria-hidden className="size-4" />
              New purchase
            </Link>
          )}
          {canMove && (
            <Link href="/stock/transfer" className={ACTION}>
              <ArrowLeftRight aria-hidden className="size-4" />
              Move stock
            </Link>
          )}
        </div>
      )}

      {isAdmin(user.role) && (
        <p className="flex justify-center gap-6 text-sm font-medium text-muted-foreground">
          <Link href="/stock/opening" className="underline underline-offset-2">
            Opening stock
          </Link>
          <Link href="/stock/adjust" className="underline underline-offset-2">
            Correct stock
          </Link>
        </p>
      )}
    </div>
  );
}
