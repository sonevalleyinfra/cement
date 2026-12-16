import { and, desc, eq, or } from "drizzle-orm";
import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { PinnedAction } from "@/components/app/pinned-action";
import { TextLink } from "@/components/app/text-link";
import { buttonVariants } from "@/components/ui/button";
import { orders, retailers } from "@/db/schema";
import { buildOrdersHref, ORDER_PAGE_SIZE, type OrdersListState, type OrderScope } from "@/lib/order-filter-rules";
import { cn } from "@/lib/utils";
import { getOrderLoads, OrderRows, orderSearchWhere, PlacedNote, selectOrderCards } from "./order-list";
import { OrdersTop } from "./orders-top";

/**
 * The orders list of a sales person: their own orders and shops, newest first. Everyone's orders
 * stay reachable with `?scope=all` (the "Search all" link when a search finds nothing).
 */
export async function ScopedOrders({
  userId,
  userRole,
  state,
  scope,
  showPrice,
  canPlace,
  placed,
}: {
  userId: string;
  userRole?: string | null | undefined;
  state: OrdersListState;
  scope: OrderScope;
  showPrice: boolean;
  canPlace: boolean;
  /** An order was just placed. */
  placed: boolean;
}) {
  const { q } = state;
  const scopeWhere = scope === "mine" ? or(eq(orders.salesRepId, userId), eq(retailers.salesRepId, userId)) : undefined;
  const shown = state.n * ORDER_PAGE_SIZE;
  const found = await selectOrderCards()
    .where(and(scopeWhere, ...orderSearchWhere(q)))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    // One extra row tells whether there is more to load.
    .limit(shown + 1);
  const rows = found.slice(0, shown);
  const loads = await getOrderLoads(rows.map((o) => o.id));

  return (
    <>
      <OrdersTop
        title={scope === "mine" ? "My orders" : "All orders"}
        back="/dashboard"
        q={q}
        canSearch
        keep={scope === "all" ? { scope: "all" } : {}}
        clearHref={buildOrdersHref({ scope })}
      />
      {placed && <PlacedNote />}
      {rows.length === 0 ? (
        q ? (
          <EmptyState
            title="No match"
            action={scope === "mine" && <TextLink href={buildOrdersHref({ scope: "all", q })}>Search all</TextLink>}
          />
        ) : (
          <EmptyState title={scope === "mine" ? "No orders yet" : "No orders"} />
        )
      ) : (
        <OrderRows
          rows={rows}
          loads={loads}
          state={state}
          showPrice={showPrice}
          viewer={{ id: userId, role: userRole }}
          moreHref={found.length > shown ? buildOrdersHref({ ...state, n: state.n + 1 }) : undefined}
        />
      )}
      {canPlace && (
        <PinnedAction>
          <Link href="/orders/new" className={cn(buttonVariants(), "w-full")}>
            New order
          </Link>
        </PinnedAction>
      )}
    </>
  );
}
