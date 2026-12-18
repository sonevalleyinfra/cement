import { asc, eq } from "drizzle-orm";
import { CircleCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { DuesRow } from "@/components/app/dues-row";
import { EmptyState } from "@/components/app/empty-state";
import { FilterTabs } from "@/components/app/filter-tabs";
import { ListCard } from "@/components/app/list-card";
import { PageHeader } from "@/components/app/page-header";
import { SectionCaption } from "@/components/app/section-caption";
import { TextLink } from "@/components/app/text-link";
import { Input } from "@/components/ui/input";
import { db } from "@/db";
import { retailers } from "@/db/schema";
import { getAllBalances } from "@/lib/ledger";
import { balanceLine } from "@/lib/ledger-view-rules";
import { formatINR } from "@/lib/money";
import { getOverdueRows } from "@/lib/overdue";
import {
  DUES_SEARCH_FROM,
  duesList,
  duesSummary,
  OVERDUE_MAX_ROWS,
  OVERDUE_PAGE_SIZE,
  overdueLimitParam,
  shopScope,
} from "@/lib/overdue-rules";
import { can } from "@/lib/permissions";
import { param } from "@/lib/report-range";
import { hasAnyRole } from "@/lib/roles";
import { backFor } from "@/lib/nav-rules";
import { requireUser } from "@/lib/session";
import { shopsText } from "@/lib/words";
import { ownRetailerId } from "./access";

type Search = Promise<Record<string, string | string[] | undefined>>;

const money = (p: number) => formatINR(p, { hidePaise: true });

export default async function LedgerPage({ searchParams }: { searchParams: Search }) {
  const { user } = await requireUser();
  if (!can(user.role, "viewLedger")) redirect("/dashboard");
  const staff = hasAnyRole(user.role, ["accounts", "sales"]);
  const header = <PageHeader title={staff ? "Shop dues" : "Ledger"} back={backFor(user.role, "/ledger")} />;
  const empty = (title: string) => (
    <div className="flex flex-col gap-4">
      {header}
      <EmptyState title={title} />
    </div>
  );

  const sp = await searchParams;
  const scope = staff ? shopScope(user.role, user.id) : null;
  if (scope) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <DuesList sp={sp} scope={scope} userId={user.id} />
      </div>
    );
  }

  const own = await ownRetailerId(user.id);
  if (!own) return empty("Your login is not linked to a shop");

  const balances = await getAllBalances();
  const list = await db
    .select({ id: retailers.id, name: retailers.name, place: retailers.place })
    .from(retailers)
    .where(eq(retailers.id, own))
    .orderBy(asc(retailers.name));

  // A shop with one login sees one ledger: go straight to it.
  if (list.length === 1) redirect(`/ledger/${list[0].id}`);
  if (list.length === 0) return empty("No shops yet");
  return (
    <div className="flex flex-col gap-4">
      {header}
      <ul className="flex flex-col gap-3">
        {list.map((r, i) => {
          const line = balanceLine(balances.find((b) => b.retailerId === r.id)?.balancePaise ?? 0);
          return (
            <li key={r.id}>
              <ListCard
                index={i}
                href={`/ledger/${r.id}`}
                title={r.place ? `${r.name} · ${r.place}` : r.name}
                bottom={
                  <>
                    <span className="text-xs text-muted-foreground">{line.label}</span>
                    <span className={`tabular text-lg font-bold ${line.label === "Advance" ? "text-green-700" : ""}`}>
                      {formatINR(line.amountPaise)}
                    </span>
                  </>
                }
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Who owes, biggest first. Sales people (without admin or accounts) only ever get their own shops:
 * their scope comes from `shopScope`, never from the address. Others pick Mine / All shops.
 */
async function DuesList({
  sp,
  scope,
  userId,
}: {
  sp: Awaited<Search>;
  scope: { repId: string | null; canPickAll: boolean };
  userId: string;
}) {
  const mine = scope.canPickAll && param(sp.scope) === "mine";
  const repId = scope.canPickAll ? (mine ? userId : null) : scope.repId;
  const lateOnly = param(sp.show) === "overdue";
  const search = param(sp.q).slice(0, 60);
  const limit = overdueLimitParam(sp.limit);
  const everyone = duesList(await getOverdueRows(), { repId });
  const total = duesSummary(everyone);
  const rows = duesList(everyone, { lateOnly, search });
  const shown = rows.slice(0, limit);
  const on = shown.filter((r) => r.active);
  const off = shown.filter((r) => !r.active);
  const keep = { scope: mine ? "mine" : "", show: lateOnly ? "overdue" : "", q: search };
  const more = new URLSearchParams({ limit: String(limit + OVERDUE_PAGE_SIZE) });
  for (const [k, v] of Object.entries(keep)) if (v) more.set(k, v);
  const list = (items: typeof shown) => (
    <ul className="divide-y divide-foreground/6 overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/6">
      {items.map((r) => (
        <li key={r.retailerId}>
          <DuesRow row={r} href={`/ledger/${r.retailerId}`} />
        </li>
      ))}
    </ul>
  );

  if (everyone.length === 0) return <EmptyState icon={CircleCheck} tone="green" title="No shop owes anything" />;
  return (
    <>
      <div>
        <div className="tabular text-3xl font-bold">{money(total.duePaise)}</div>
        <p className="tabular text-sm text-muted-foreground">
          {shopsText(total.shops)} {total.shops === 1 ? "owes" : "owe"}
          {total.latePaise > 0 ? ` · ${money(total.latePaise)} is late` : " · nothing is late"}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        {scope.canPickAll && (
          <FilterTabs
            path="/ledger"
            param="scope"
            value={mine ? "mine" : ""}
            label="Shops"
            extra={{ show: keep.show, q: keep.q }}
            tabs={[
              { value: "", label: "All shops" },
              { value: "mine", label: "My shops" },
            ]}
          />
        )}
        <FilterTabs
          path="/ledger"
          param="show"
          value={keep.show}
          label="Show"
          extra={{ scope: keep.scope, q: keep.q }}
          tabs={[
            { value: "", label: "All" },
            { value: "overdue", label: "Late only" },
          ]}
        />
        {everyone.length > DUES_SEARCH_FROM && (
          <form action="/ledger" role="search">
            {keep.scope && <input type="hidden" name="scope" value={keep.scope} />}
            {keep.show && <input type="hidden" name="show" value={keep.show} />}
            <Input type="search" name="q" defaultValue={search} placeholder="Search shop" aria-label="Search shop" enterKeyHint="search" />
          </form>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={CircleCheck} tone="green" title={search ? "No shop matches" : "No late payments"} />
      ) : (
        <>
          {on.length > 0 && list(on)}
          {off.length > 0 && (
            <div className="flex flex-col gap-2">
              <SectionCaption>Shops switched off</SectionCaption>
              {list(off)}
            </div>
          )}
          {rows.length > shown.length && limit < OVERDUE_MAX_ROWS && (
            <TextLink href={`/ledger?${more}`} scroll={false} className="self-center">
              Show more
            </TextLink>
          )}
        </>
      )}
    </>
  );
}
