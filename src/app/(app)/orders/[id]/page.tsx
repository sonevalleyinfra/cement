import { and, asc, eq, inArray } from "drizzle-orm";
import { ChevronDown, Phone } from "lucide-react";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { GroupCaption } from "@/components/app/group-caption";
import { isRetailerOnly } from "@/lib/roles";
import { PageHeader } from "@/components/app/page-header";
import { ReverseSheet } from "@/components/app/reverse-sheet";
import { StatusChip } from "@/components/app/status-chip";
import { db } from "@/db";
import { dispatches, orderEvents, orders, products, retailers, user as users, vehicles } from "@/db/schema";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { formatINR } from "@/lib/money";
import { getBalance } from "@/lib/ledger";
import { duesFrom } from "@/lib/ledger-rules";
import { isUuid } from "@/lib/ids";
import { getRateHints, getStockAvailable } from "@/lib/order-hints";
import {
  canSeePrice,
  showsDeliveryPlace,
  cancelledNote,
  historyForViewer,
  historyRateLine,
  historyReason,
  historyStepLabel,
  orderAmountSummary,
} from "@/lib/order-access";
import { DELIVER_TO_LABELS, notesForViewer, orderSourceLabel } from "@/lib/order-delivery-rules";
import { orderBackHref, orderRowTag } from "@/lib/order-filter-rules";
import { canCancelOrder, canEditOrderBags, orderTotalPaise, remainingBags } from "@/lib/order-rules";
import { canChangeRate, canFillRate } from "@/lib/rate-rules";
import { reasonLabel } from "@/lib/reason-codes";
import { isReversibleOrderStatus, reversedByLoad } from "@/lib/reversal-rules";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { requireUser } from "@/lib/session";
import { getPlaces } from "@/lib/stock-places";
import { placeKey } from "@/lib/stock-rules";
import { bagsText } from "@/lib/words";
import { OrderActions } from "./order-actions";
import { RateForm } from "./rate-form";

const cardClass = "flex flex-col gap-1 rounded-3xl bg-card p-4 shadow-card ring-1 ring-foreground/6";

/** A small grey label over its value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-base break-words">{children}</span>
    </div>
  );
}

/** A phone number to tap and call, 48px tall. */
function CallLink({ phone, name }: { phone: string; name?: string | null }) {
  return (
    <a href={`tel:${phone}`} className="tabular -my-1 inline-flex min-h-12 items-center gap-2 self-start text-base font-semibold">
      <Phone aria-hidden className="size-4 text-emerald-700" />
      {name ? `${name} · ${phone}` : phone}
    </a>
  );
}

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { user } = await requireUser();
  if (!isUuid(id)) notFound();
  // Back to the list as it was left (rebuilt from checked values, see orderBackHref).
  const back = orderBackHref((await searchParams).from, user.role);
  // Staff see prices, every order and the staff note. The staff note is not even selected for anyone else.
  const showPrice = canSeePrice(user.role);

  const columns = {
    id: orders.id,
    retailerId: orders.retailerId,
    productId: orders.productId,
    bags: orders.bags,
    ratePaise: orders.ratePaise,
    status: orders.status,
    deliverTo: orders.deliverTo,
    siteAddress: orders.siteAddress,
    receiverName: orders.receiverName,
    receiverPhone: orders.receiverPhone,
    requiredBy: orders.requiredBy,
    source: orders.source,
    shopNote: orders.shopNote,
    salesRepId: orders.salesRepId,
    placedBy: orders.placedBy,
    retailer: retailers.name,
    retailerAddress: retailers.address,
    retailerPlace: retailers.place,
    retailerPincode: retailers.pincode,
    retailerPhone: retailers.phone,
    product: products.name,
  };
  const [o] = await db
    .select(showPrice ? { ...columns, staffNote: orders.staffNote } : columns)
    .from(orders)
    .innerJoin(retailers, eq(orders.retailerId, retailers.id))
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.id, id))
    .limit(1);
  if (!o) notFound();

  // Staff see every order; anyone else (a retailer) only their own shop's orders.
  if (!showPrice) {
    const [own] = await db
      .select({ id: retailers.id })
      .from(retailers)
      .where(eq(retailers.userId, user.id))
      .limit(1);
    if (own?.id !== o.retailerId) notFound();
  }

  const [allEvents, loads] = await Promise.all([
    db
      .select({
        id: orderEvents.id,
        toStatus: orderEvents.toStatus,
        reason: orderEvents.reason,
        reasonCode: orderEvents.reasonCode,
        fromRatePaise: orderEvents.fromRatePaise,
        toRatePaise: orderEvents.toRatePaise,
        createdAt: orderEvents.createdAt,
        actor: users.name,
      })
      .from(orderEvents)
      .innerJoin(users, eq(orderEvents.actorId, users.id))
      .where(eq(orderEvents.orderId, o.id))
      .orderBy(asc(orderEvents.createdAt)),
    // Truck loads: shown to everyone who may see the order; the rate to staff only.
    db
      .select({
        id: dispatches.id,
        trackingId: dispatches.trackingId,
        bags: dispatches.bags,
        ratePaise: dispatches.ratePaise,
        driverName: dispatches.driverName,
        driverPhone: dispatches.driverPhone,
        createdAt: dispatches.createdAt,
        vehicle: vehicles.number,
        reversesDispatchId: dispatches.reversesDispatchId,
        reasonCode: dispatches.reasonCode,
        fromGodownId: dispatches.fromGodownId,
        fromVehicleId: dispatches.fromVehicleId,
      })
      .from(dispatches)
      .innerJoin(vehicles, eq(dispatches.vehicleId, vehicles.id))
      .where(eq(dispatches.orderId, o.id))
      .orderBy(asc(dispatches.createdAt)),
  ]);
  // A retailer never sees rate rows or staff reasons about money; staff see old → new rate.
  const events = historyForViewer(user.role, allEvents);
  const sentBags = loads.reduce((n, l) => n + l.bags, 0);
  const notSent = remainingBags(o.bags, sentBags);
  const billedPaise = loads.reduce((n, l) => n + orderTotalPaise(l.bags, l.ratePaise), 0);
  // Staff only. Never one rate that was not billed: see orderAmountSummary.
  const amount = showPrice ? orderAmountSummary({ status: o.status, bags: o.bags, ratePaise: o.ratePaise, loads }) : null;
  const cancelled = cancelledNote(o.status, o.bags, sentBags);
  const notes = notesForViewer(user.role, { shopNote: o.shopNote, staffNote: "staffNote" in o ? o.staffNote : null });
  const site = o.deliverTo === "site";
  // A shop owner knows their own shop: no shop name as the title, and no own address unless it goes to a site.
  const ownShop = isRetailerOnly(user.role);
  const showPlace = showsDeliveryPlace(user.role, o.deliverTo);

  const canCancel = canCancelOrder(user.role, o.status);
  const canEditBags = canEditOrderBags(user.role, o.status);
  const canApprove = can(user.role, "decideOrder") && o.status === "placed" && o.ratePaise !== null;
  const canDispatchOrder = can(user.role, "dispatch") && (o.status === "approved" || o.status === "partly_dispatched") && notSent > 0;
  // Admin only (v2 B2): loads with bags left to reverse get a "Reverse" link; places are read only then.
  const reversed = reversedByLoad(loads);
  const leftOf = (l: (typeof loads)[number]) => (l.bags > 0 ? l.bags - (reversed.get(l.id) ?? 0) : 0);
  const canReverse = can(user.role, "reverseStock") && isReversibleOrderStatus(o.status) && loads.some((l) => leftOf(l) > 0);
  const backPlaces = canReverse ? await reversePlaces(loads) : [];
  const rateMode = canFillRate(user.role, user.id, o) ? "fill" : canChangeRate(user.role, o) ? "change" : null;
  const canCollect = can(user.role, "recordReceipt");
  const isDispatched = o.status === "dispatched" || o.status === "partly_dispatched";
  const duesPaise = canCollect && isDispatched ? duesFrom(await getBalance(o.retailerId)) : 0;
  // Staff only (never a retailer): last rate, this week's range and stock under the rate form.
  const [rateHint, stockBags] =
    rateMode && showPrice
      ? await Promise.all([
          getRateHints({ retailerId: o.retailerId, productId: o.productId, excludeOrderId: o.id }),
          getStockAvailable(o.productId),
        ])
      : [null, null];

  // An order with no rate shows the rate box itself; a rate that is set is changed from the links.
  const fillNow = rateMode === "fill" && o.ratePaise === null;
  const tag = orderRowTag(o.status, o.ratePaise, { canFillRate: fillNow, canApprove, canDispatch: canDispatchOrder }, sentBags);
  const address = site ? o.siteAddress : [o.retailerAddress, o.retailerPlace, o.retailerPincode].filter(Boolean).join(", ");
  const phone = o.receiverPhone || (!site ? o.retailerPhone : null);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={ownShop ? "Your order" : o.retailer} back={back} action={<StatusChip status={tag.tone} label={tag.label} />} />
      <div className={cardClass}>
        <p className={ownShop ? "text-lg font-semibold" : "text-sm text-muted-foreground"}>
          <span className="tabular">{bagsText(o.bags)}</span> · {o.product}
        </p>
        {amount ? (
          <>
            <p className="tabular text-2xl font-bold">{formatINR(amount.totalPaise, { hidePaise: true })}</p>
            {amount.lines.map((line) => (
              <p key={line} className="tabular text-sm text-muted-foreground">
                {line}
              </p>
            ))}
          </>
        ) : (
          showPrice && o.ratePaise === null && o.status === "placed" && <p className="text-base font-semibold">Waiting for rate</p>
        )}
        {cancelled && <p className="text-sm text-muted-foreground">{cancelled}</p>}
      </div>
      {(showPlace || o.requiredBy || notes.shopNote || notes.staffNote) && (
        <div className={cn(cardClass, "gap-3")}>
          {showPlace && (
            <>
              <Fact label={`Send to ${site ? DELIVER_TO_LABELS.site.toLowerCase() : DELIVER_TO_LABELS.shop.toLowerCase()}`}>{address || o.retailer}</Fact>
              {phone ? <CallLink phone={phone} name={o.receiverName} /> : o.receiverName && <Fact label="Receiver">{o.receiverName}</Fact>}
            </>
          )}
          {o.requiredBy && <Fact label="Needed by">{formatDate(o.requiredBy)}</Fact>}
          {notes.shopNote && <Fact label={showPrice ? "Shop's note" : "Your note"}>{notes.shopNote}</Fact>}
          {notes.staffNote && <Fact label="Staff note">{notes.staffNote}</Fact>}
        </div>
      )}
      {loads.length > 0 && (
        <section aria-labelledby="order-sent" className="flex flex-col gap-2">
          <GroupCaption id="order-sent" label="Sent" />
          <ul className="flex flex-col divide-y divide-border/60 rounded-3xl bg-card shadow-card ring-1 ring-foreground/6">
            {loads.map((l) =>
              l.bags < 0 ? (
                <li key={l.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
                  <span className="text-base font-semibold">
                    <span className="tabular">{bagsText(-l.bags)}</span> returned
                    {showPrice && l.reasonCode && l.reasonCode !== "returned" && (
                      <span className="font-normal text-muted-foreground"> · {reasonLabel(l.reasonCode, "reversal")}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDate(l.createdAt)}</span>
                </li>
              ) : (
                <li key={l.id} className="flex flex-col px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-base font-semibold">
                      <span className="tabular">{bagsText(l.bags)}</span> · {l.vehicle}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDate(l.createdAt)}</span>
                  </div>
                  {showPrice && (
                    <span className="tabular text-sm text-muted-foreground">
                      {formatINR(l.ratePaise, { hidePaise: true })} per bag · {formatINR(l.bags * l.ratePaise, { hidePaise: true })}
                    </span>
                  )}
                  {l.driverPhone ? (
                    <CallLink phone={l.driverPhone} name={l.driverName} />
                  ) : (
                    l.driverName && <span className="text-sm text-muted-foreground">{l.driverName}</span>
                  )}
                  {showPrice && l.trackingId && <span className="text-xs text-muted-foreground">Trip no. {l.trackingId}</span>}
                  {canReverse && leftOf(l) > 0 ? (
                    <div className="flex justify-end">
                      <ReverseSheet
                        left={leftOf(l)}
                        target={{
                          kind: "dispatch",
                          id: l.id,
                          places: backPlaces,
                          defaultPlace: defaultBackPlace(l, backPlaces),
                        }}
                      />
                    </div>
                  ) : (
                    showPrice && leftOf(l) === 0 && <span className="text-xs font-semibold text-muted-foreground">Taken back</span>
                  )}
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      {fillNow && (
        <RateForm orderId={o.id} bags={notSent} billedPaise={billedPaise} mode="fill" rateHint={rateHint} stockBags={stockBags} />
      )}
      <details className="group rounded-3xl bg-card shadow-card ring-1 ring-foreground/6">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-base font-semibold [&::-webkit-details-marker]:hidden">
          History
          <ChevronDown aria-hidden className="size-5 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <ol className="flex flex-col gap-3 px-4 pb-4">
          {showPrice && o.source && <li className="text-sm text-muted-foreground">Order came by: {orderSourceLabel(o.source)}</li>}
          {events.map((e) => (
            <li key={e.id}>
              <div className="text-sm font-semibold">{historyStepLabel(e)}</div>
              <div className="text-xs text-muted-foreground">
                {e.actor} · {formatDateTime(e.createdAt)}
              </div>
              {historyRateLine(user.role, e) && <div className="tabular text-sm font-semibold">{historyRateLine(user.role, e)}</div>}
              {historyReason(e) && <div className="text-sm">{historyReason(e)}</div>}
            </li>
          ))}
        </ol>
      </details>
      <OrderActions
        orderId={o.id}
        retailerId={o.retailerId}
        status={o.status}
        role={user.role}
        bags={o.bags}
        sentBags={sentBags}
        notSent={notSent}
        ratePaise={o.ratePaise}
        billedPaise={billedPaise}
        rateHint={rateHint}
        stockBags={stockBags}
        may={{
          approve: canApprove,
          send: canDispatchOrder,
          changeBags: canEditBags,
          changeRate: fillNow ? null : rateMode,
          cancel: canCancel,
          collect: canCollect && duesPaise > 0,
        }}
      />
    </div>
  );
}

/** Where reversed bags may go: active godowns, trucks holding bags, and the active trucks these loads came from. */
async function reversePlaces(
  loads: readonly { fromVehicleId: string | null }[],
): Promise<{ value: string; label: string }[]> {
  const sourceTrucks = [...new Set(loads.map((l) => l.fromVehicleId).filter((v): v is string => v !== null))];
  const [places, trucks] = await Promise.all([
    getPlaces(),
    sourceTrucks.length
      ? db
          .select({ id: vehicles.id, number: vehicles.number })
          .from(vehicles)
          .where(and(inArray(vehicles.id, sourceTrucks), eq(vehicles.active, true)))
      : Promise.resolve([]),
  ]);
  const out = places.map((p) => ({ value: p.key, label: p.name }));
  for (const t of trucks) {
    const key = placeKey({ kind: "vehicle", id: t.id });
    if (!out.some((p) => p.value === key)) out.push({ value: key, label: t.number });
  }
  return out;
}

/** The load's own source place when it is still a choice, else nothing (the admin picks). */
function defaultBackPlace(
  load: { fromGodownId: string | null; fromVehicleId: string | null },
  places: readonly { value: string }[],
): string {
  const key = load.fromGodownId
    ? placeKey({ kind: "godown", id: load.fromGodownId })
    : load.fromVehicleId
      ? placeKey({ kind: "vehicle", id: load.fromVehicleId })
      : "";
  return places.some((p) => p.value === key) ? key : "";
}
