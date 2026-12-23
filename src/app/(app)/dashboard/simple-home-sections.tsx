import {
  BadgeCheck,
  ChevronRight,
  ClipboardList,
  IndianRupee,
  Package,
  PackagePlus,
  Phone,
  ReceiptIndianRupee,
  ShoppingCart,
  Store,
  Tag,
  TrendingUp,
  TriangleAlert,
  Truck,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { ActionTile, HomeHeading, HomeStat, RowCard, TodoRow } from "@/components/app/action-tile";
import { CallButton } from "@/components/app/call-button";
import { EmptyState } from "@/components/app/empty-state";
import { StatusChip } from "@/components/app/status-chip";
import { isOrderStatus } from "@/lib/order-rules";
import {
  getAccountsHome,
  getAdminHome,
  getLogisticsHome,
  getMyCash,
  getRetailerHome,
  getSalesHome,
} from "@/lib/home-stats";
import { NO_LIMIT_FILTER, NO_REP_FILTER } from "@/lib/home-rules";
import { formatINR, formatINRCompact } from "@/lib/money";
import { getCashWithStaff, getMoneyToday, getOwnerRisk, getOwnerToday } from "@/lib/owner-home";
import { homeWindows } from "@/lib/owner-home-rules";
import { daysText } from "@/lib/words";

const num = (v: number) => new Intl.NumberFormat("en-IN").format(v);
const money = (p: number) => formatINR(p, { hidePaise: true });
const short = (p: number) => (Math.abs(p) >= 1_00_000_00 ? formatINRCompact(p) : money(p));

/* =========================================================================
   1. SALES SCREEN (Exact Match to Image 2)
   ========================================================================= */

export async function SimpleSalesHome({ userId }: { userId: string }) {
  const [s, cash] = await Promise.all([getSalesHome(userId), getMyCash(userId)]);
  const collect = (s.collect ?? []).slice(0, 3);
  const moreShops = s.retailersWithDues - collect.length;

  return (
    <div className="flex flex-col gap-6">
      {/* Every daily job is a button here (owner rule: never only in the bottom bar). */}
      <div className="grid grid-cols-2 gap-3">
        <ActionTile href="/orders/new" title="New order" icon={ShoppingCart} color="blue" />
        <ActionTile href="/receipts/new" title="Collect payment" icon={IndianRupee} color="green" />
        <ActionTile href="/orders" title="My orders" icon={ClipboardList} color="violet" />
        <ActionTile href="/ledger" title="Shop dues" icon={Store} color="rose" />
      </div>

      {/* Only while there is something to do. */}
      <RowCard>
        {s.pendingRate > 0 && (
          <TodoRow
            href="/orders?show=rate"
            icon={Tag}
            color="amber"
            title={s.pendingRate === 1 ? "1 order needs a rate" : `${num(s.pendingRate)} orders need a rate`}
          />
        )}
        {cash.toHandOverPaise > 0 && <TodoRow href="/wallet" icon={Wallet} color="green" title="Cash to hand over" value={money(cash.toHandOverPaise)} />}
      </RowCard>

      {/* Who to collect from: most overdue first. Tap the shop to take a payment, the phone to call. */}
      {collect.length > 0 && (
        <div className="flex flex-col gap-2">
          <HomeHeading>Collect from</HomeHeading>
          <RowCard>
            {collect.map((r) => (
              <CollectRow key={r.retailerId} row={r} />
            ))}
            {moreShops > 0 && (
              <Link href="/ledger" className="flex min-h-12 items-center justify-center text-sm font-semibold text-primary active:bg-muted">
                {num(moreShops)} more {moreShops === 1 ? "shop" : "shops"}
              </Link>
            )}
          </RowCard>
        </div>
      )}
    </div>
  );
}

/** One shop that owes money. The row opens the shop account; the phone dials the shop. */
function CollectRow({ row }: { row: { retailerId: string; name: string; phone: string; duePaise: number; overduePaise: number; daysPastTerms?: number } }) {
  const late = row.overduePaise > 0;
  return (
    <div className="relative flex min-h-16 items-center gap-2 py-2 pr-2 pl-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <Link
          href={`/ledger/${row.retailerId}`}
          className="truncate text-base font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          {row.name}
        </Link>
        {late && <span className="text-xs font-medium text-rose-600">Late by {daysText(row.daysPastTerms ?? 0)}</span>}
      </div>
      <span className="tabular shrink-0 text-lg font-bold">{money(row.duePaise)}</span>
      <CallButton phone={row.phone} shop={row.name} className="relative z-10 size-12 text-emerald-700" />
    </div>
  );
}

/* Words for a count: "1 order to send", "3 orders to send". */
const orderWord = (n: number, rest: string) => `${num(n)} ${n === 1 ? "order" : "orders"} ${rest}`;

/* =========================================================================
   2. LOGISTICS HOME
   ========================================================================= */

export async function SimpleLogisticsHome({ userId }: { userId: string }) {
  const [s, cash] = await Promise.all([getLogisticsHome(), getMyCash(userId)]);
  const toSend = s.ready + s.partly;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3">
        <ActionTile href="/dispatch" title="Send goods" icon={Truck} color="blue" />
        <ActionTile href="/stock/purchase" title="New purchase" icon={PackagePlus} color="amber" />
        <ActionTile href="/stock" title="Stock" icon={Package} color="violet" />
        <ActionTile href="/stock/transfer" title="Move stock" icon={Warehouse} color="slate" />
        <ActionTile href="/receipts/new" title="Collect payment" icon={IndianRupee} color="green" />
        <ActionTile href="/orders" title="Orders" icon={ClipboardList} color="rose" />
      </div>

      <Waiting>
        {toSend > 0 && <TodoRow href="/dispatch" icon={Truck} color="blue" title={orderWord(toSend, "to send")} />}
        {s.trucks.length > 0 && (
          <TodoRow
            href="/stock"
            icon={Warehouse}
            color="slate"
            title={s.trucks.length === 1 ? "1 truck is loaded" : `${num(s.trucks.length)} trucks are loaded`}
          />
        )}
        {cash.toHandOverPaise > 0 && <TodoRow href="/wallet" icon={Wallet} color="green" title="Cash to hand over" value={money(cash.toHandOverPaise)} />}
      </Waiting>
    </div>
  );
}

/** The "Waiting for you" card. Shows nothing at all when no row is given. */
function Waiting({ title = "Waiting for you", children }: { title?: string; children: React.ReactNode }) {
  const rows = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <HomeHeading>{title}</HomeHeading>
      <RowCard>{rows}</RowCard>
    </div>
  );
}

/* =========================================================================
   3. ACCOUNTS HOME
   ========================================================================= */

export async function SimpleAccountsHome() {
  const [s, today] = await Promise.all([getAccountsHome(), getMoneyToday(homeWindows(new Date())).catch(() => null)]);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3">
        <ActionTile href="/approvals" title="Approve orders" icon={BadgeCheck} color="blue" />
        <ActionTile href="/receipts" title="Payments" icon={ReceiptIndianRupee} color="green" />
        <ActionTile href="/wallet" title="Cash from staff" icon={Wallet} color="amber" />
        <ActionTile href="/ledger" title="Shop dues" icon={Store} color="rose" />
      </div>

      <Waiting>
        {s.approvals > 0 && <TodoRow href="/approvals" icon={BadgeCheck} color="blue" title={orderWord(s.approvals, "to approve")} />}
        {s.unverifiedOnline > 0 && (
          <TodoRow
            href="/receipts"
            icon={ReceiptIndianRupee}
            color="green"
            title={s.unverifiedOnline === 1 ? "1 online payment to check" : `${num(s.unverifiedOnline)} online payments to check`}
          />
        )}
        {s.handoversToConfirm > 0 && (
          <TodoRow
            href="/wallet"
            icon={Wallet}
            color="amber"
            title={s.handoversToConfirm === 1 ? "1 cash handover to receive" : `${num(s.handoversToConfirm)} cash handovers to receive`}
            value={money(s.cashToConfirmPaise)}
          />
        )}
      </Waiting>

      {today && (
        <div className="flex flex-col gap-2">
          <HomeHeading>Today</HomeHeading>
          <div className="grid grid-cols-2 gap-3">
            <HomeStat label="Collected" value={short(today.collectedPaise)} href="/receipts" />
            <HomeStat label="Total dues" value={short(today.duesPaise)} href="/ledger" />
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   4. SHOP (RETAILER) HOME
   ========================================================================= */

export async function SimpleRetailerHome({ userId }: { userId: string }) {
  const s = await getRetailerHome(userId);
  if (!s) return <EmptyState title="No shop is linked to this login" />;
  const owes = s.balancePaise > 0;
  const repPhone = s.salesRep && /^\d{10}$/.test(s.salesRep.phone) ? s.salesRep.phone : null;
  const o = s.lastOrder;
  const left = o ? Math.max(o.bags - o.sentBags, 0) : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* What the shop owes comes first: it is the one number they open the app for. */}
      <Link href="/ledger" className="flex flex-col rounded-2xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/6 active:bg-muted">
        <span className="text-sm text-muted-foreground">{owes ? "You have to pay" : s.balancePaise < 0 ? "Paid in advance" : "Nothing to pay"}</span>
        {s.balancePaise !== 0 && <span className="tabular text-3xl leading-tight font-bold">{money(Math.abs(s.balancePaise))}</span>}
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <ActionTile href="/orders/new" title="New order" icon={ShoppingCart} color="blue" />
        <ActionTile href="/orders" title="My orders" icon={ClipboardList} color="violet" />
        <ActionTile href="/ledger" title="My account" icon={Store} color="rose" />
        {repPhone && <ActionTile href={`tel:+91${repPhone}`} title="Call sales person" icon={Phone} color="green" />}
      </div>

      {o && (
        <div className="flex flex-col gap-2">
          <HomeHeading>Your last order</HomeHeading>
          <RowCard>
            <Link href={`/orders/${o.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2 active:bg-muted">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-base font-semibold">
                  {num(o.bags)} bags {o.productName}
                </span>
                {o.sentBags > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {num(o.sentBags)} sent{left > 0 ? `, ${num(left)} to come` : ""}
                  </span>
                )}
              </span>
              {isOrderStatus(o.status) && <StatusChip status={o.status} />}
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground/60" />
            </Link>
          </RowCard>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   5. OWNER HOME: today's numbers, what needs attention, then the daily screens.
   The detail (month, risk, top overdue, cash with staff, suppliers) is on /business.
   ========================================================================= */

export async function SimpleAdminHome() {
  const now = new Date();
  const w = homeWindows(now);
  const [today, risk, cashStaff, todo] = await Promise.all([
    getOwnerToday(w).catch(() => null),
    getOwnerRisk(w, now).catch(() => null),
    getCashWithStaff(now).catch(() => null),
    getAdminHome().catch(() => null),
  ]);
  const dash = "\u2014";
  const staffCash = cashStaff ? cashStaff.reduce((acc, p) => acc + p.heldPaise, 0) : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <HomeHeading>Today</HomeHeading>
        <div className="grid grid-cols-2 gap-3">
          <HomeStat label="Sold" value={today ? `${num(today.bags)} bags` : dash} href="/reports" />
          <HomeStat label="Collected" value={today ? short(today.collected.totalPaise) : dash} href="/receipts" />
          <HomeStat label="Total dues" value={risk ? short(risk.outstandingPaise) : dash} href="/ledger" />
          <HomeStat label="Cash with staff" value={staffCash === null ? dash : short(staffCash)} href="/wallet" />
        </div>
      </div>

      <Waiting title="Needs your attention">
        {todo && todo.approvals > 0 && <TodoRow href="/approvals" icon={BadgeCheck} color="blue" title={orderWord(todo.approvals, "to approve")} />}
        {todo && todo.toDispatch > 0 && <TodoRow href="/dispatch" icon={Truck} color="blue" title={orderWord(todo.toDispatch, "to send")} />}
        {todo && todo.unverifiedOnline > 0 && (
          <TodoRow
            href="/receipts"
            icon={ReceiptIndianRupee}
            color="green"
            title={todo.unverifiedOnline === 1 ? "1 online payment to check" : `${num(todo.unverifiedOnline)} online payments to check`}
          />
        )}
        {risk && risk.overdueShops > 0 && (
          <TodoRow
            href="/ledger"
            icon={TriangleAlert}
            color="rose"
            title={risk.overdueShops === 1 ? "1 shop is late paying" : `${num(risk.overdueShops)} shops are late paying`}
            value={short(risk.overduePaise)}
          />
        )}
        {todo && todo.shopsWithoutSalesRep > 0 && (
          <TodoRow
            href={`/retailers?filter=${NO_REP_FILTER}`}
            icon={Users}
            color="amber"
            title={todo.shopsWithoutSalesRep === 1 ? "1 shop has no sales person" : `${num(todo.shopsWithoutSalesRep)} shops have no sales person`}
          />
        )}
        {risk && risk.noLimitShops > 0 && (
          <TodoRow
            href={`/retailers?filter=${NO_LIMIT_FILTER}`}
            icon={Store}
            color="amber"
            title={risk.noLimitShops === 1 ? "1 shop has no credit limit" : `${num(risk.noLimitShops)} shops have no credit limit`}
          />
        )}
      </Waiting>

      <div className="grid grid-cols-2 gap-3">
        <ActionTile href="/business" title="Business overview" icon={TrendingUp} color="blue" />
        <ActionTile href="/orders" title="Orders" icon={ClipboardList} color="violet" />
        <ActionTile href="/retailers" title="Shops" icon={Store} color="rose" />
        <ActionTile href="/stock" title="Stock" icon={Truck} color="slate" />
      </div>
    </div>
  );
}
