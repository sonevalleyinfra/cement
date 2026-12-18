"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { grades, products, purchases, stockMovements, vehicles } from "@/db/schema";
import { toISTDateKey } from "@/lib/datetime";
import { formatINR } from "@/lib/money";
import { postSupplierEntry } from "@/lib/suppliers";
import { checkCostPerBag, purchaseEntry } from "@/lib/supplier-rules";
import { writeAudit } from "@/lib/audit";
import { DEFAULT_BAG_KG, isProductChannel, resolveProduct } from "@/lib/catalogue-rules";
import { saveOnce } from "@/lib/form-submissions";
import { checkRequestId } from "@/lib/request-rules";
import {
  adjustmentMovement,
  canSetOpening,
  checkTransferPlaces,
  inMovement,
  NEW_TRUCK_PLACE,
  parsePlaceKey,
  placeColumns,
  placeKey,
  type Movement,
  type PlaceRef,
  type StockKey,
} from "@/lib/stock-rules";
import { isUuid } from "@/lib/ids";
import { rolesFor } from "@/lib/permissions";
import { requireRole } from "@/lib/session";
import { atPlace, bagsAtPlace, keepDriver, lockPlace, truckByNumber, type Tx } from "@/lib/stock-places";
import {
  checkClaimChange,
  checkPurchaseDetails,
  checkPurchaseProductCount,
  claimValuePaise,
  loadedTruckError,
  type PurchaseDetails,
} from "@/lib/purchase-rules";
import { checkDriver, checkTruck, truckNote, type Truck } from "@/lib/vehicle-rules";
import { generateTrackingId } from "@/lib/tracking-id";
import { notifyPurchase } from "@/lib/notify";
import { moveBagsInTx } from "@/lib/stock-moves";
import { checkTruckMove, type MoveToInput } from "@/lib/move-stock-rules";

export type StockResult = { ok: true; trackingId?: string } | { ok: false; error: string };

export type PurchaseItemInput = {
  brandId: string;
  channel: string;
  typeId: string;
  gradeId: string;
  productId?: string;
  bags: number;
  costPerBagPaise: number;
  shortBags?: number;
  burstBags?: number;
};

export type StockInput = {
  /** The product, picked as its parts: brand, trade-type (channel), cement type and grade. */
  brandId: string;
  channel: string;
  typeId: string;
  gradeId: string;
  /** Multi-product purchase (up to 2 products in one truckload). When present, items take precedence for purchase. */
  items?: PurchaseItemInput[];
  /**
   * The godown or truck, as a place key from the drop-down ("godown:<id>" / "vehicle:<id>"),
   * or `NEW_TRUCK_PLACE` for a purchase into a truck typed in `truck`.
   */
  place: string;
  /**
   * Purchase only (required): the truck and driver. A new truck or a godown uses the typed number;
   * an existing truck place keeps its own number (the typed one is ignored).
   */
  truck?: { number: string; driverName: string; driverPhone: string };
  /** Signed for an adjustment; the BILLED bags for a purchase. */
  bags: number;
  /** Supplier / note for a purchase, or the optional note with an adjustment. */
  note: string;
  /** Adjustment only: the reason code (stock list in reason-codes.ts). */
  reason?: string;
  /** Purchase only (required): what one bag cost, in paise. */
  costPerBagPaise?: number;
  /** Purchase only (required): the supplier's invoice number and date ("YYYY-MM-DD"). */
  invoiceNo?: string;
  invoiceDate?: string;
  /** Purchase only: billed bags that never arrived / arrived burst (empty = 0). */
  shortBags?: number;
  burstBags?: number;
  /** Purchase only: freight and unloading we paid, in paise (empty = 0). */
  freightPaise?: number;
  unloadingPaise?: number;
  /** The form's one-time id: a second tap saves nothing more (request-rules.ts). */
  requestId: string;
};

/** Admin only. Only a purchase may use a typed-in truck. */
async function prepare(
  input: StockInput,
  action: "manageStock" | "recordPurchase" = "manageStock",
  allowNewTruck = false,
) {
  const session = await requireRole(...rolesFor(action));
  const request = checkRequestId(input.requestId);
  if (!request.ok) return { error: request.error, session: null, place: null, requestId: null } as const;
  const place = allowNewTruck && input.place === NEW_TRUCK_PLACE ? NEW_TRUCK_PLACE : parsePlaceKey(input.place);
  const partsOk =
    isUuid(input.brandId) && isProductChannel(input.channel) && isUuid(input.typeId) && isUuid(input.gradeId);
  if (!partsOk || !place) {
    return { error: "Pick a product and a place.", session: null, place: null, requestId: null } as const;
  }
  return { error: null, session, place, requestId: request.id } as const;
}

/**
 * The product the drop-downs (brand, trade-type, type, grade) point to. It must already exist
 * (products are added in Catalogue), so a switched brand never makes a new product by mistake.
 */
async function pickProduct(
  tx: Tx,
  input: { brandId: string; channel: string; typeId: string; gradeId: string },
): Promise<{ ok: true; productId: string } | { ok: false; error: string }> {
  const [g, p] = await Promise.all([
    tx.select({ id: grades.id, typeId: grades.typeId }).from(grades),
    tx
      .select({
        id: products.id,
        brandId: products.brandId,
        channel: products.channel,
        gradeId: products.gradeId,
        bagKg: products.bagKg,
        active: products.active,
      })
      .from(products),
  ]);
  const parts = {
    brandId: input.brandId,
    channel: input.channel,
    typeId: input.typeId,
    gradeId: input.gradeId,
    bagKg: DEFAULT_BAG_KG,
  };
  const r = resolveProduct(parts, { grades: g, products: p });
  return r.ok ? { ok: true, productId: r.id } : r;
}

/** Locks the place (it must be active), and the product must be active. Returns the stock key. */
async function locate(tx: Tx, productId: string, place: PlaceRef) {
  const locked = await lockPlace(tx, place);
  if (!locked.ok) return locked;
  // Share-locked so the product cannot be switched off while its bags arrive.
  const [product] = await tx.select().from(products).where(eq(products.id, productId)).for("share");
  if (!product || !product.active) return { ok: false, error: "Pick an active product." } as const;
  return { ok: true, key: { productId, placeKey: placeKey(place) } } as const;
}

async function currentMovements(tx: Tx, key: StockKey): Promise<Movement[]> {
  // Only the rows for this exact product + place, as plain movements for the rules.
  const place = parsePlaceKey(key.placeKey);
  if (!place) return [];
  const rows = await tx
    .select({ type: stockMovements.type, bags: stockMovements.bags })
    .from(stockMovements)
    .where(and(eq(stockMovements.productId, key.productId), atPlace(place)));
  return rows.map((r) => ({ ...key, type: r.type as Movement["type"], bags: r.bags }));
}

/** A movement from the rules as a database row. */
function toRow(m: Movement, actorId: string) {
  return {
    productId: m.productId,
    ...placeColumns(m.placeKey),
    type: m.type,
    bags: m.bags,
    orderId: m.orderId ?? null,
    reason: m.reason ?? "",
    reasonCode: m.reasonCode ?? null,
    actorId,
  };
}

/** The facts every stock row in the activity log carries. */
function movementFacts(m: Movement) {
  return { productId: m.productId, bags: m.bags, place: m.placeKey };
}

function done(): StockResult {
  revalidatePath("/stock");
  revalidatePath("/dispatch");
  revalidatePath("/dashboard");
  return { ok: true };
}

/**
 * A purchase adds the BILLED bags AND what we now owe the supplier of the product's brand (billed x cost per bag,
 * dated on the invoice date), in one transaction: either all is saved or nothing. Short and burst bags are taken
 * out again by linked adjustments (transit_short / transit_burst), so the stock is what was received. The header
 * row (`purchases`) keeps the invoice, truck, driver, bags, freight + unloading and the landed cost per good bag.
 */
export async function recordPurchase(input: StockInput): Promise<StockResult> {
  const p = await prepare(input, "recordPurchase", true);
  if (p.error !== null) return { ok: false, error: p.error };

  const chosen = p.place;
  if (chosen !== NEW_TRUCK_PLACE && chosen.kind !== "vehicle") {
    return { ok: false, error: "Purchases must be received directly into a truck." };
  }

  // Multi-product purchase (up to 2 products in one truckload)
  const items: PurchaseItemInput[] =
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            brandId: input.brandId,
            channel: input.channel,
            typeId: input.typeId,
            gradeId: input.gradeId,
            bags: input.bags,
            costPerBagPaise: input.costPerBagPaise ?? 0,
            shortBags: input.shortBags,
            burstBags: input.burstBags,
          },
        ];

  const count = checkPurchaseProductCount(items.length);
  if (!count.ok) return count;

  // Validate each item's cost and purchase details
  const todayKey = toISTDateKey(new Date());
  type ValidatedItem = {
    item: PurchaseItemInput;
    details: PurchaseDetails;
    costPaise: number;
  };
  const validatedItems: ValidatedItem[] = [];

  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const cost = checkCostPerBag(it.costPerBagPaise);
    if (!cost.ok) return cost;
    const details = checkPurchaseDetails(
      {
        invoiceNo: input.invoiceNo,
        invoiceDate: input.invoiceDate,
        billedBags: it.bags,
        shortBags: it.shortBags,
        burstBags: it.burstBags,
        freightPaise: idx === 0 ? input.freightPaise : 0,
        unloadingPaise: idx === 0 ? input.unloadingPaise : 0,
        costPerBagPaise: cost.costPaise,
      },
      todayKey,
    );
    if (!details.ok) return details;
    validatedItems.push({ item: it, details: details.value, costPaise: cost.costPaise });
  }

  // The truck: an existing truck place keeps its own number (read below), else the typed one is needed.
  const typed = input.truck ?? {};
  let truck: Truck;
  if (chosen !== NEW_TRUCK_PLACE && chosen.kind === "vehicle") {
    const driver = checkDriver(typed);
    if (!driver.ok) return driver;
    truck = { number: "", ...driver.value };
  } else {
    const check = checkTruck(typed);
    if (!check.ok) return check;
    truck = check.value;
  }

  const note = String(input.note ?? "").trim().slice(0, 200);
  const actorId = p.session.user.id;

  const res = await saveOnce({ id: p.requestId, kind: "purchase", actorId }, async (tx) => {
    // A typed-in truck is found (or made) by its number, so the same truck always has the same stock.
    const place: PlaceRef =
      chosen === NEW_TRUCK_PLACE
        ? { kind: "vehicle", id: await truckByNumber(tx, truck.number, actorId, { name: truck.driverName, phone: truck.driverPhone }) }
        : chosen;

    // The truck must be empty. It is locked first, so two purchases saved at the same moment
    // cannot both find it empty: the second waits, then sees the first one's bags. A refusal
    // undoes everything above (saveOnce rolls the transaction back).
    const locked = await lockPlace(tx, place);
    if (!locked.ok) return locked;
    const busy = loadedTruckError(locked.name, await bagsAtPlace(tx, place));
    if (busy) return { ok: false, error: busy };

    if (chosen !== NEW_TRUCK_PLACE && chosen.kind === "vehicle") {
      const [v] = await tx
        .select({ id: vehicles.id, number: vehicles.number, driverName: vehicles.driverName, driverPhone: vehicles.driverPhone })
        .from(vehicles)
        .where(eq(vehicles.id, chosen.id));
      if (!v) return { ok: false, error: "Pick an active place." };
      truck = { ...truck, number: v.number };
      await keepDriver(tx, v, { name: truck.driverName, phone: truck.driverPhone }, actorId);
    } else if (truck.number) {
      await truckByNumber(tx, truck.number, actorId, { name: truck.driverName, phone: truck.driverPhone });
    }

    const trackingIds: string[] = [];
    const savedProductNames: string[] = [];

    for (const vItem of validatedItems) {
      const { item, details: d, costPaise } = vItem;
      const picked = await pickProduct(tx, item);
      if (!picked.ok) return picked;

      const loc = await locate(tx, picked.productId, place);
      if (!loc.ok) return loc;

      const m = inMovement("purchase", loc.key, d.billedBags, note);
      if (!m.ok) return m;

      const [product] = await tx
        .select({ name: products.name, brandId: products.brandId })
        .from(products)
        .where(eq(products.id, picked.productId));
      if (!product) return { ok: false, error: "Pick an active product." };
      savedProductNames.push(product.name);

      // The amount is owed to the supplier of this product's brand, on the invoice date.
      const owed = purchaseEntry(product, d.billedBags, costPaise, d.invoiceDate, {
        reference: d.invoiceNo,
        description: `${d.billedBags} bags ${product.name} at ${formatINR(costPaise)}`.replace(/\s+/g, " "),
      });
      if (!owed.ok) return owed;

      const [moved] = await tx
        .insert(stockMovements)
        .values({ ...toRow(m.movement, actorId), unitCostPaise: costPaise })
        .returning({ id: stockMovements.id });

      // Short and burst bags leave again right after
      const linked: { movement: Movement; id: string }[] = [];
      const losses = [
        { bags: d.shortBags, code: "transit_short", reason: `Short on invoice ${d.invoiceNo}` },
        { bags: d.burstBags, code: "transit_burst", reason: `Burst on invoice ${d.invoiceNo}` },
      ] as const;
      for (const [i, loss] of losses.entries()) {
        if (loss.bags === 0) continue;
        const movement: Movement = { ...loc.key, type: "adjustment", bags: -loss.bags, reason: loss.reason, reasonCode: loss.code };
        const [row] = await tx
          .insert(stockMovements)
          .values({ ...toRow(movement, actorId), createdAt: sql`now() + make_interval(secs => ${(i + 1) / 1000})` })
          .returning({ id: stockMovements.id });
        linked.push({ movement, id: row.id });
      }
      const shortId = linked.find((l) => l.movement.reasonCode === "transit_short")?.id ?? null;
      const burstId = linked.find((l) => l.movement.reasonCode === "transit_burst")?.id ?? null;

      await postSupplierEntry(tx, owed.entry, actorId, moved.id, { audit: false });

      let trackingId = generateTrackingId("TRK");
      for (let attempt = 0; attempt < 5; attempt++) {
        const [taken] = await tx.select({ id: purchases.id }).from(purchases).where(eq(purchases.trackingId, trackingId)).limit(1);
        if (!taken) break;
        trackingId = generateTrackingId("TRK");
      }
      trackingIds.push(trackingId);

      const [header] = await tx
        .insert(purchases)
        .values({
          stockMovementId: moved.id,
          trackingId,
          invoiceNo: d.invoiceNo,
          invoiceDate: d.invoiceDate,
          truckNumber: truck.number,
          driverName: truck.driverName,
          driverPhone: truck.driverPhone,
          billedBags: d.billedBags,
          shortBags: d.shortBags,
          burstBags: d.burstBags,
          receivedBags: d.receivedBags,
          freightPaise: d.freightPaise,
          unloadingPaise: d.unloadingPaise,
          landedUnitCostPaise: d.landedUnitCostPaise,
          shortMovementId: shortId,
          burstMovementId: burstId,
          claimStatus: d.claimStatus,
          actorId,
        })
        .returning({ id: purchases.id });

      await writeAudit(tx, {
        actorId,
        entity: "stock",
        entityId: moved.id,
        action: "purchase",
        details: {
          ...movementFacts(m.movement),
          unitCostPaise: costPaise,
          amountPaise: owed.entry.amountPaise,
          brandId: owed.entry.brandId,
          invoiceNo: d.invoiceNo,
          trackingId,
          invoiceDate: d.invoiceDate,
          truck: truck.number,
          driverName: truck.driverName,
          billedBags: d.billedBags,
          shortBags: d.shortBags,
          burstBags: d.burstBags,
          receivedBags: d.receivedBags,
          freightPaise: d.freightPaise,
          unloadingPaise: d.unloadingPaise,
          landedUnitCostPaise: d.landedUnitCostPaise,
          purchaseId: header.id,
        },
      });

      for (const l of linked) {
        await writeAudit(tx, {
          actorId,
          entity: "stock",
          entityId: l.id,
          action: "adjustment",
          details: { ...movementFacts(l.movement), reasonCode: l.movement.reasonCode, reason: l.movement.reason ?? "", purchaseId: header.id },
        });
      }
    }

    const totalBilledBags = validatedItems.reduce((acc, it) => acc + it.details.billedBags, 0);
    await notifyPurchase(tx, {
      bags: totalBilledBags,
      productName: savedProductNames.join(" + "),
      truckNumber: truck.number,
      actorId,
    });

    return { ok: true, resultId: trackingIds[0], trackingId: trackingIds[0] };
  });

  if (!res.ok) return res;
  revalidatePath("/suppliers", "layout");
  revalidatePath("/stock/purchases");
  const dRes = done();
  return dRes.ok ? { ok: true, trackingId: (res as { trackingId?: string }).trackingId } : dRes;
}

/**
 * Moves the claim on a purchase's short / burst bags forward (open → claimed → credited). Admin only.
 * It posts no supplier credit: the money is recorded with a supplier Credit entry.
 */
export async function setPurchaseClaim(input: { purchaseId: string; status: string; requestId: string }): Promise<StockResult> {
  const session = await requireRole(...rolesFor("recordPurchase"));
  const request = checkRequestId(input.requestId);
  if (!request.ok) return request;
  if (!isUuid(input.purchaseId)) return { ok: false, error: "That purchase was not found." };
  const res = await saveOnce({ id: request.id, kind: "purchase_claim", actorId: session.user.id }, async (tx) => {
    const [row] = await tx
      .select({
        id: purchases.id,
        claimStatus: purchases.claimStatus,
        invoiceNo: purchases.invoiceNo,
        shortBags: purchases.shortBags,
        burstBags: purchases.burstBags,
        unitCostPaise: stockMovements.unitCostPaise,
      })
      .from(purchases)
      .innerJoin(stockMovements, eq(stockMovements.id, purchases.stockMovementId))
      .where(eq(purchases.id, input.purchaseId))
      .for("update", { of: purchases });
    if (!row) return { ok: false, error: "That purchase was not found." };
    const change = checkClaimChange(row.claimStatus, input.status);
    if (!change.ok) return change;
    await tx
      .update(purchases)
      .set({ claimStatus: change.status, claimUpdatedAt: new Date(), claimUpdatedBy: session.user.id })
      .where(eq(purchases.id, row.id));
    const bags = row.shortBags + row.burstBags;
    await writeAudit(tx, {
      actorId: session.user.id,
      entity: "stock",
      entityId: row.id,
      action: "claim",
      details: {
        from: row.claimStatus,
        to: change.status,
        purchaseId: row.id,
        invoiceNo: row.invoiceNo,
        bags,
        claimValuePaise: claimValuePaise(bags, row.unitCostPaise ?? 0),
      },
    });
    return { ok: true, resultId: row.id };
  });
  if (!res.ok) return res;
  revalidatePath("/stock/purchases");
  return { ok: true };
}

export async function recordOpening(input: StockInput): Promise<StockResult> {
  const p = await prepare(input);
  if (p.error !== null) return { ok: false, error: p.error };
  const place = p.place;
  const requestId = p.requestId;
  if (place === NEW_TRUCK_PLACE) return { ok: false, error: "Pick a product and a place." };
  const res = await saveOnce({ id: requestId, kind: "opening_stock", actorId: p.session.user.id }, async (tx) => {
    const picked = await pickProduct(tx, input);
    if (!picked.ok) return picked;
    const loc = await locate(tx, picked.productId, place);
    if (!loc.ok) return loc;
    const m = inMovement("opening", loc.key, input.bags, "Opening stock");
    if (!m.ok) return m;
    const once = canSetOpening(await currentMovements(tx, loc.key), loc.key);
    if (!once.ok) return once;
    const [row] = await tx
      .insert(stockMovements)
      .values(toRow(m.movement, p.session.user.id))
      .returning({ id: stockMovements.id });
    await writeAudit(tx, {
      actorId: p.session.user.id,
      entity: "stock",
      entityId: row.id,
      action: "opening",
      details: movementFacts(m.movement),
    });
    return { ok: true, resultId: row.id };
  });
  return res.ok ? done() : res;
}

/** A stock correction. `bags` is signed here: negative removes bags. `reason` = a stock reason code, `note` optional ("other" needs one). */
export async function recordAdjustment(input: StockInput): Promise<StockResult> {
  const p = await prepare(input);
  if (p.error !== null) return { ok: false, error: p.error };
  const place = p.place;
  const requestId = p.requestId;
  if (place === NEW_TRUCK_PLACE) return { ok: false, error: "Pick a product and a place." };
  const res = await saveOnce({ id: requestId, kind: "stock_adjustment", actorId: p.session.user.id }, async (tx) => {
    const picked = await pickProduct(tx, input);
    if (!picked.ok) return picked;
    const loc = await locate(tx, picked.productId, place);
    if (!loc.ok) return loc;
    const m = adjustmentMovement(
      await currentMovements(tx, loc.key),
      loc.key,
      input.bags,
      input.reason,
      String(input.note ?? ""),
      p.session.user.role,
    );
    if (!m.ok) return m;
    const [row] = await tx
      .insert(stockMovements)
      .values(toRow(m.movement, p.session.user.id))
      .returning({ id: stockMovements.id });
    await writeAudit(tx, {
      actorId: p.session.user.id,
      entity: "stock",
      entityId: row.id,
      action: "adjustment",
      details: { ...movementFacts(m.movement), reasonCode: m.movement.reasonCode, reason: m.movement.reason ?? "" },
    });
    return { ok: true, resultId: row.id };
  });
  return res.ok ? done() : res;
}

export type TransferInput = {
  productId: string;
  /** Place keys, as in StockInput. `to` may be `NEW_TRUCK_PLACE` (a hired truck typed in `truck`). */
  from: string;
  to: string;
  /** The quick truck form, used when `to` is `NEW_TRUCK_PLACE`. */
  truck?: { number: string; driverName: string; driverPhone: string };
  bags: number;
  note: string;
  /** The form's one-time id: a second tap moves nothing more (request-rules.ts). */
  requestId: string;
};

/**
 * Moves bags between two places (leftovers to the godown, loading a truck). Logistics or admin.
 * The bags may go onto a hired truck typed in the form (found or made by its number, like a purchase).
 */
export async function transferStock(input: TransferInput): Promise<StockResult> {
  const session = await requireRole(...rolesFor("transferStock"));
  const request = checkRequestId(input.requestId);
  if (!request.ok) return request;
  const places = checkTransferPlaces(input.from, input.to);
  if (!places.ok) return places;
  if (!isUuid(input.productId)) return { ok: false, error: "Pick a product." };
  let note = String(input.note ?? "").trim().slice(0, 200);
  let truck: Truck | null = null;
  if (places.to === NEW_TRUCK_PLACE) {
    // Out of scope for the A6 rule: the phone stays optional when moving bags onto a hired truck.
    const check = checkTruck(input.truck ?? {}, { phoneRequired: false });
    if (!check.ok) return check;
    truck = check.value;
    note = truckNote(note, truck);
  }
  const res = await saveOnce({ id: request.id, kind: "stock_transfer", actorId: session.user.id }, async (tx) => {
    const from = places.from;
    const to: PlaceRef =
      places.to === NEW_TRUCK_PLACE
        ? { kind: "vehicle", id: await truckByNumber(tx, truck?.number ?? "", session.user.id, { name: truck?.driverName, phone: truck?.driverPhone }) }
        : places.to;
    return moveBagsInTx(tx, session.user.id, {
      productId: input.productId,
      from,
      to,
      bags: input.bags,
      note,
      truckNumber: truck?.number,
    });
  });
  return res.ok ? done() : res;
}

/**
 * Move stock screen: bags leave one loaded truck for a godown or another truck, cement by cement, in one save.
 * Part of a cement can move while the rest stays on the truck.
 */
export async function moveTruckStock(input: {
  vehicleId: string;
  lines: { productId: string; bags: number }[];
  to: MoveToInput;
  requestId: string;
}): Promise<StockResult> {
  const session = await requireRole(...rolesFor("transferStock"));
  const request = checkRequestId(input.requestId);
  if (!request.ok) return request;
  if (!isUuid(input.vehicleId)) return { ok: false, error: "Truck not found." };
  const asked = Array.isArray(input.lines) ? input.lines.slice(0, 20) : [];
  const lines = asked.map((l) => ({ productId: String(l?.productId ?? ""), bags: Number(l?.bags) }));
  if (lines.some((l) => !isUuid(l.productId))) return { ok: false, error: "Pick a cement." };
  const toInput: MoveToInput =
    input.to?.kind === "truck"
      ? {
          kind: "truck",
          number: String(input.to.number ?? ""),
          driverName: String(input.to.driverName ?? ""),
          driverPhone: String(input.to.driverPhone ?? ""),
        }
      : { kind: "godown", placeKey: String(input.to?.placeKey ?? "") };
  const from: PlaceRef = { kind: "vehicle", id: input.vehicleId };

  const res = await saveOnce({ id: request.id, kind: "stock_transfer", actorId: session.user.id }, async (tx) => {
    const [truck] = await tx.select({ number: vehicles.number }).from(vehicles).where(eq(vehicles.id, input.vehicleId));
    if (!truck) return { ok: false, error: "Truck not found." };
    // Nobody else takes the same bags while this is saved.
    const place = await lockPlace(tx, from);
    if (!place.ok) return { ok: false, error: "This truck is switched off." };
    const loads = await tx
      .select({ productId: stockMovements.productId, bags: sql<number>`coalesce(sum(${stockMovements.bags}), 0)`.mapWith(Number) })
      .from(stockMovements)
      .where(atPlace(from))
      .groupBy(stockMovements.productId);
    const plan = checkTruckMove({ loads, lines, to: toInput, truckNumber: truck.number });
    if (!plan.ok) return plan;

    let to: PlaceRef | null;
    let truckNumber: string | undefined;
    let note = `From truck ${truck.number}`;
    if (plan.to.kind === "godown") {
      to = parsePlaceKey(plan.to.placeKey);
    } else {
      truckNumber = plan.to.truck.number;
      note = truckNote(note, plan.to.truck);
      const id = await truckByNumber(tx, truckNumber, session.user.id, { name: plan.to.truck.driverName, phone: plan.to.truck.driverPhone });
      to = { kind: "vehicle", id };
    }
    if (!to) return { ok: false, error: "Pick a godown." };
    let resultId: string | null = null;
    for (const line of plan.lines) {
      const moved = await moveBagsInTx(tx, session.user.id, { productId: line.productId, from, to, bags: line.bags, note, truckNumber });
      if (!moved.ok) return moved;
      resultId ??= moved.resultId;
    }
    return resultId ? { ok: true, resultId } : { ok: false, error: "Enter the bags." };
  });
  return res.ok ? done() : res;
}
