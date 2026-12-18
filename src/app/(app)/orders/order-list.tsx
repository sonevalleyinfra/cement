import { eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Check } from "lucide-react";
import Link from "next/link";
import { GroupCaption } from "@/components/app/group-caption";
import { StatusChip } from "@/components/app/status-chip";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { dispatches, orders, products, retailers } from "@/db/schema";
import { formatDate } from "@/lib/datetime";
import { formatINR } from "@/lib/money";
import { cancelledNote, orderCardActions } from "@/lib/order-access";
import {
  escapeLike,
  isOrderIdTerm,
  orderDetailHref,
  orderRowTag,
  orderSearchTerms,
  type OrdersListState,
  splitByToday,
} from "@/lib/order-filter-rules";
import { orderValuePaise } from "@/lib/order-rules";
import { isStaff } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { bagsText } from "@/lib/words";

const orderCardColumns = {
  id: orders.id,
  bags: orders.bags,
  ratePaise: orders.ratePaise,
  status: orders.status,
  salesRepId: orders.salesRepId,
  createdAt: orders.createdAt,
  retailer: retailers.name,
  product: products.name,
};

export type OrderCardRow = {
  id: string;
  bags: number;
  ratePaise: number | null;
  status: string;
  salesRepId: string | null;
  createdAt: Date;
  retailer: string;
  product: string;
};

/** Every word must match the shop name, place, phone, or the start of the order number. */
export function orderSearchWhere(q: string) {
  return orderSearchTerms(q).map((term) => {
    const like = `%${escapeLike(term)}%`;
    return or(
      ilike(retailers.name, like),
      ilike(retailers.place, like),
      ilike(retailers.phone, like),
      isOrderIdTerm(term) ? ilike(sql`${orders.id}::text`, `${term}%`) : undefined,
    );
  });
}

export type OrderLoad = { orderId: string; bags: number; ratePaise: number };

/**
 * Truck loads: the amount counts each load at its own rate (staff only), and a cancelled
 * order shows how many bags went out.
 */
export async function getOrderLoads(orderIds: string[]): Promise<OrderLoad[]> {
  if (orderIds.length === 0) return [];
  return db
    .select({ orderId: dispatches.orderId, bags: dispatches.bags, ratePaise: dispatches.ratePaise })
    .from(dispatches)
    .where(inArray(dispatches.orderId, orderIds));
}

/** Order rows' data: orders joined to their shop and product. Add the where, order and limit. */
export function selectOrderCards() {
  return db
    .select(orderCardColumns)
    .from(orders)
    .innerJoin(retailers, eq(orders.retailerId, retailers.id))
    .innerJoin(products, eq(orders.productId, products.id));
}

type Viewer = { id: string; role?: string | null | undefined };

/** The green line at the top right after an order is placed. */
export function PlacedNote() {
  return (
    <p role="status" className="mb-4 flex min-h-12 items-center gap-2 rounded-2xl bg-emerald-100 px-4 text-sm font-semibold text-emerald-800">
      <Check aria-hidden className="size-5" />
      Order placed
    </p>
  );
}

/**
 * The orders as one list, newest first, under "Today" and "Earlier": one short row per order with a
 * coloured tag. A row opens the order; every action (rate, approve, send) is on the order's own screen.
 */
export function OrderRows({
  rows,
  loads,
  state,
  showPrice,
  viewer,
  moreHref,
}: {
  rows: OrderCardRow[];
  loads: OrderLoad[];
  state: Partial<OrdersListState>;
  showPrice: boolean;
  viewer: Viewer;
  /** The address that loads the next page, when there is one. */
  moreHref?: string | undefined;
}) {
  const parts = splitByToday(rows, new Date());
  return (
    <div className="flex flex-col gap-4">
      {parts.map((part) => (
        <section key={part.label} aria-labelledby={`orders-${part.label}`} className="flex flex-col gap-2">
          <GroupCaption id={`orders-${part.label}`} label={part.label} />
          <ul className="flex flex-col divide-y divide-border/60 rounded-3xl bg-card shadow-card ring-1 ring-foreground/6">
            {part.rows.map((o) => (
              <li key={o.id}>
                <OrderRow
                  order={o}
                  loads={loads}
                  href={orderDetailHref(o.id, state)}
                  showPrice={showPrice}
                  showDate={part.label === "Earlier"}
                  viewer={viewer}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {moreHref && (
        <Link href={moreHref} replace scroll={false} className={cn(buttonVariants({ variant: "outline" }), "h-12 w-full")}>
          Load more
        </Link>
      )}
    </div>
  );
}

function OrderRow({
  order: o,
  loads,
  href,
  showPrice,
  showDate,
  viewer,
}: {
  order: OrderCardRow;
  loads: OrderLoad[];
  href: string;
  showPrice: boolean;
  showDate: boolean;
  viewer: Viewer;
}) {
  const own = loads.filter((l) => l.orderId === o.id);
  const sentBags = own.reduce((n, l) => n + l.bags, 0);
  const remaining = Math.max(0, o.bags - sentBags);
  const value = showPrice ? orderValuePaise({ ...o, loads: own }) : null;
  const note = cancelledNote(o.status, o.bags, sentBags);
  const tag = orderRowTag(o.status, o.ratePaise, orderCardActions({ role: viewer.role, userId: viewer.id }, o, remaining), sentBags);
  const what = [bagsText(o.bags), o.product, value !== null ? formatINR(value, { hidePaise: true }) : null].filter(Boolean).join(" · ");
  // A shop's own login sees only its own orders, so its name on every row says nothing: the order leads.
  const staff = isStaff(viewer.role);

  return (
    <Link
      href={href}
      className="flex min-h-16 items-center justify-between gap-3 px-4 py-2.5 transition-colors duration-150 outline-none first:rounded-t-3xl last:rounded-b-3xl hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring active:bg-muted/60"
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-base font-semibold">{staff ? o.retailer : what}</span>
        <span className="truncate text-sm text-muted-foreground">{staff ? what : formatDate(o.createdAt)}</span>
        {note && <span className="text-xs font-medium text-rose-700">{note}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <StatusChip status={tag.tone} label={tag.label} />
        {showDate && staff && <span className="text-xs text-muted-foreground">{formatDate(o.createdAt)}</span>}
      </span>
    </Link>
  );
}
