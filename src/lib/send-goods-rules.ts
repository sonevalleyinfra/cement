/**
 * Send goods rules as plain functions (no database, no request).
 * The loaded truck comes first: most trucks from the plant go straight to shops, often to
 * several shops on the way. What is left stays on the truck, or moves to a godown or another truck.
 * Quantity and money rules for one drop stay in dispatch-rules.ts (`planDispatch`).
 */
import { CHANNEL_LABELS, isProductChannel } from "./catalogue-rules";
import { parsePlaceKey } from "./stock-rules";
import { checkTruck, type Truck } from "./vehicle-rules";

/**
 * The cement as shown on trucks and orders: "Prism Champion Plus · PPC · Trade".
 * A part the product name already says ("Prism Trade PPC 43") is not repeated.
 */
export function cementLabel(p: { name: string; typeCode: string; channel: string }): string {
  const words = p.name.toLowerCase().split(/[\s-]+/);
  const parts = [p.name];
  const type = p.typeCode.trim();
  if (type && !words.includes(type.toLowerCase())) parts.push(type);
  if (isProductChannel(p.channel) && !words.includes("trade")) parts.push(CHANNEL_LABELS[p.channel]);
  return parts.join(" · ");
}

/** How many colours cements are shown in. */
export const CEMENT_TONES = 6;

/** The same cement always gets the same colour, on every screen (a number from 0 to CEMENT_TONES - 1). */
export function cementTone(productId: string): number {
  let sum = 0;
  for (const ch of productId) sum = (sum * 31 + ch.charCodeAt(0)) % 9973;
  return sum % CEMENT_TONES;
}

/** Bags of one cement on a truck. */
export type Load = { productId: string; bags: number };
/** An order that can be sent: `left` is what is still to send. */
export type OpenOrder = { id: string; productId: string; left: number };
/** Bags for one order from the truck. */
export type Drop = { orderId: string; bags: number };

/** Total bags in a list of loads or drops. */
export function totalBags(rows: readonly { bags: number }[]): number {
  return rows.reduce((sum, r) => sum + (Number.isFinite(r.bags) ? r.bags : 0), 0);
}

/** The orders a truck can serve: those whose cement is on it. The given order (most urgent first) is kept. */
export function ordersForTruck<T extends OpenOrder>(loads: readonly Load[], orders: readonly T[]): T[] {
  const onTruck = new Set(loads.filter((l) => l.bags > 0).map((l) => l.productId));
  return orders.filter((o) => o.left > 0 && onTruck.has(o.productId));
}

/**
 * The first guess for a truck: fill the most urgent orders first until the truck is empty.
 * `orders` must be most urgent first. The person can change every line afterwards.
 */
export function autoPick(loads: readonly Load[], orders: readonly OpenOrder[]): Drop[] {
  const free = new Map<string, number>();
  for (const l of loads) free.set(l.productId, (free.get(l.productId) ?? 0) + Math.max(l.bags, 0));
  const drops: Drop[] = [];
  for (const o of orders) {
    const bags = Math.min(o.left, free.get(o.productId) ?? 0);
    if (bags < 1) continue;
    free.set(o.productId, (free.get(o.productId) ?? 0) - bags);
    drops.push({ orderId: o.id, bags });
  }
  return drops;
}

/** The line under the list: "80 bags to 2 shops" and "20 bags left". */
export function loadSummary(
  loads: readonly Load[],
  drops: readonly Drop[],
): { going: number; shops: number; left: number; percent: number } {
  const total = totalBags(loads);
  const picked = drops.filter((d) => d.bags > 0);
  const going = totalBags(picked);
  return {
    going,
    shops: picked.length,
    left: Math.max(total - going, 0),
    percent: total > 0 ? Math.min(100, Math.round((going / total) * 100)) : 0,
  };
}

/** Where the bags left on the truck go. */
export type RestInput =
  | { kind: "stay" }
  | { kind: "godown"; placeKey: string }
  | { kind: "truck"; number: string; driverName: string; driverPhone: string };

export type Rest =
  | { kind: "stay" }
  | { kind: "godown"; placeKey: string }
  | { kind: "truck"; truck: Truck };

export type TruckSendPlan =
  | {
      ok: true;
      /** The drops to save, in a fixed order (by order id) so two saves never wait on each other. */
      drops: Drop[];
      /** What is left on the truck after the drops, per cement (only cements with bags left). */
      leftover: Load[];
      rest: Rest;
    }
  | { ok: false; error: string };

/**
 * Checks one truck send before anything is saved: every drop is for a cement on the truck,
 * fits its order and the truck; and the bags left have somewhere to go when they are moved.
 * The server checks each drop again against the live order and stock (`planDispatch`).
 */
export function checkTruckSend(input: {
  loads: readonly Load[];
  orders: readonly OpenOrder[];
  drops: readonly Drop[];
  rest: RestInput;
  /** The truck's own number: bags cannot be "moved" onto the truck they are on. */
  truckNumber?: string;
}): TruckSendPlan {
  const free = new Map<string, number>();
  for (const l of input.loads) free.set(l.productId, (free.get(l.productId) ?? 0) + Math.max(l.bags, 0));
  const byId = new Map(input.orders.map((o) => [o.id, o]));
  const seen = new Set<string>();
  const drops: Drop[] = [];
  for (const d of input.drops) {
    if (!Number.isInteger(d.bags) || d.bags < 1) return { ok: false, error: "Enter the bags for each shop." };
    const order = byId.get(d.orderId);
    if (!order || seen.has(d.orderId)) return { ok: false, error: "Pick each shop once." };
    seen.add(d.orderId);
    if (d.bags > order.left) return { ok: false, error: "That is more than the shop ordered." };
    const here = free.get(order.productId) ?? 0;
    if (d.bags > here) return { ok: false, error: "That is more than the truck holds." };
    free.set(order.productId, here - d.bags);
    drops.push({ orderId: d.orderId, bags: d.bags });
  }
  const leftover = [...free.entries()].filter(([, bags]) => bags > 0).map(([productId, bags]) => ({ productId, bags }));

  let rest: Rest = { kind: "stay" };
  if (input.rest.kind === "godown") {
    const place = parsePlaceKey(input.rest.placeKey);
    if (!place || place.kind !== "godown") return { ok: false, error: "Pick a godown." };
    rest = { kind: "godown", placeKey: input.rest.placeKey };
  } else if (input.rest.kind === "truck") {
    const truck = checkTruck(
      { number: input.rest.number, driverName: input.rest.driverName, driverPhone: input.rest.driverPhone },
      { phoneRequired: false },
    );
    if (!truck.ok) return truck;
    if (input.truckNumber && truck.value.number === input.truckNumber) return { ok: false, error: "Pick a different truck." };
    rest = { kind: "truck", truck: truck.value };
  }
  const moving = rest.kind !== "stay" && leftover.length > 0;
  if (drops.length === 0 && !moving) return { ok: false, error: "Pick a shop." };
  drops.sort((a, b) => a.orderId.localeCompare(b.orderId));
  return { ok: true, drops, leftover, rest };
}

/** The button on the truck screen. */
export function truckSendLabel(going: number, left: number, rest: RestInput["kind"]): string {
  if (going > 0) return `Send ${going} ${going === 1 ? "bag" : "bags"}`;
  if (rest === "stay" || left < 1) return "Pick a shop";
  return rest === "godown" ? `Unload ${left} ${left === 1 ? "bag" : "bags"}` : `Move ${left} ${left === 1 ? "bag" : "bags"}`;
}

/** The line on a truck card: how many waiting orders need its cement. */
export function needText(orders: number): string {
  if (orders < 1) return "No order yet";
  return orders === 1 ? "1 order needs this" : `${orders} orders need this`;
}

/**
 * Where the cement for an order is, loaded trucks first: "On truck" (trucks cover all of it),
 * "50 on truck" (part of it), "Godown", or "No stock".
 */
export function cementPlace(
  left: number,
  onTrucks: number,
  inGodowns: number,
): { text: string; where: "truck" | "godown" | "none" } {
  if (onTrucks >= left && onTrucks > 0) return { text: "On truck", where: "truck" };
  if (onTrucks > 0) return { text: `${onTrucks} on truck`, where: "truck" };
  if (inGodowns > 0) return { text: "Godown", where: "godown" };
  return { text: "No stock", where: "none" };
}

/** The bags box moved by − / +, kept between 0 and `max`. */
export function stepBags(current: number, step: number, max: number): number {
  const now = Number.isFinite(current) ? Math.floor(current) : 0;
  return Math.min(Math.max(now + step, 0), Math.max(max, 0));
}
