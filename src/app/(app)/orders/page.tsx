import { and, desc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import Link from "next/link";
import { DateFilter } from "@/components/app/date-filter";
import { EmptyState } from "@/components/app/empty-state";
import { FilterTabs } from "@/components/app/filter-tabs";
import { PinnedAction } from "@/components/app/pinned-action";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { orders, retailers } from "@/db/schema";
import { canPlaceOrder, canSeePrice, orderListScope } from "@/lib/order-access";
import {
  buildOrdersHref,
  hasScopeTabs,
  ORDER_PAGE_SIZE,
  ORDER_FILTER_EMPTY,
  ORDER_FILTER_LABELS,
  orderDateBounds,
  orderDateKeep,
  orderFilterSpec,
  orderFilterTabs,
  orderFilterValue,
  parseOrderFilter,
  parseOrdersListState,
  rateFilterOwnShopsOnly,
} from "@/lib/order-filter-rules";
import { isStaff } from "@/lib/permissions";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { getOrderLoads, OrderRows, orderSearchWhere, PlacedNote, selectOrderCards } from "./order-list";
import { OrdersTop } from "./orders-top";
import { ScopedOrders } from "./scoped-orders";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireUser();
  const params = await searchParams;
  const state = parseOrdersListState(params, user.role);
  // The new order form sends people here with ?placed=1.
  const placed = params.placed === "1";
  const showPrice = canSeePrice(user.role);
  const canPlace = canPlaceOrder(user.role);
  // A sales person gets their own orders in one list, except the focused "Rate to fill" list Home opens.
  if (hasScopeTabs(user.role) && state.show !== "rate") {
    return <ScopedOrders userId={user.id} userRole={user.role} state={state} scope={state.scope ?? "mine"} showPrice={showPrice} canPlace={canPlace} placed={placed} />;
  }
  const focused = hasScopeTabs(user.role);
  // The tab is in the address (?show=rate), so Home cards can open the matching list.
  const { show, q } = state;
  const { start, end } = orderDateBounds(state);
  const dated = Boolean(state.from || state.to);
  const filter = parseOrderFilter(show, user.role);
  const spec = orderFilterSpec(filter);
  const pages = state.n;
  const shownCount = pages * ORDER_PAGE_SIZE;

  const [own] = await db
    .select({ id: retailers.id })
    .from(retailers)
    .where(eq(retailers.userId, user.id))
    .limit(1);
  const scope = orderListScope(user.role, own?.id ?? null);

  const found =
    scope.kind === "none"
      ? []
      : await selectOrderCards()
          .where(
            and(
              scope.kind === "retailer" ? eq(orders.retailerId, scope.retailerId) : undefined,
              spec.statuses ? inArray(orders.status, spec.statuses) : undefined,
              spec.rate === "missing" ? isNull(orders.ratePaise) : spec.rate === "filled" ? isNotNull(orders.ratePaise) : undefined,
              // "Rate to fill" is the sales person's own shops, the same number Home shows.
              rateFilterOwnShopsOnly(user.role, filter) ? eq(orders.salesRepId, user.id) : undefined,
              start ? gte(orders.createdAt, start) : undefined,
              end ? lt(orders.createdAt, end) : undefined,
              ...orderSearchWhere(q),
            ),
          )
          .orderBy(desc(orders.createdAt), desc(orders.id))
          // One extra row tells whether there is more to load.
          .limit(shownCount + 1);
  const hasMore = found.length > shownCount;
  const rows = found.slice(0, shownCount);
  const loads = await getOrderLoads(rows.map((r) => r.id));

  const tabs = orderFilterTabs(user.role).map((f) => ({ value: orderFilterValue(f, user.role), label: ORDER_FILTER_LABELS[f] }));

  return (
    <>
      <OrdersTop
        title={focused ? ORDER_FILTER_LABELS.rate : "Orders"}
        back={focused ? "/orders" : "/dashboard"}
        q={q}
        canSearch={showPrice && !focused}
        keep={{ ...(show ? { show } : {}), ...orderDateKeep(state) }}
        clearHref={buildOrdersHref({ show, from: state.from, to: state.to })}
      />
      {placed && <PlacedNote />}
      {!focused && (
        <div className="mb-4">
          <FilterTabs path="/orders" param="show" value={show} tabs={tabs} label="Show orders" extra={{ q, ...orderDateKeep(state) }} />
        </div>
      )}
      {!focused && isStaff(user.role) && (
        <div className="mb-4">
          <DateFilter
            from={state.from ?? ""}
            to={state.to ?? ""}
            keep={{ ...(show ? { show } : {}), ...(q ? { q } : {}) }}
            clearHref={buildOrdersHref({ show, q })}
          />
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState title={q ? "No match" : dated ? "No orders in these dates" : ORDER_FILTER_EMPTY[filter]} />
      ) : (
        <OrderRows
          rows={rows}
          loads={loads}
          state={state}
          showPrice={showPrice}
          viewer={user}
          moreHref={hasMore ? buildOrdersHref({ ...state, n: pages + 1 }) : undefined}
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
