/**
 * Move stock rules as plain functions (no database, no request).
 * Bags leave a loaded truck for a godown or for another truck, cement by cement:
 * part of one cement can be unloaded while the rest stays on the truck.
 */
import { parsePlaceKey } from "./stock-rules";
import { checkTruck, type Truck } from "./vehicle-rules";

/** Bags of one cement to move. */
export type MoveLine = { productId: string; bags: number };

/** Where the bags go, as typed on the screen. */
export type MoveToInput =
  | { kind: "godown"; placeKey: string }
  | { kind: "truck"; number: string; driverName: string; driverPhone: string };

export type MoveTo = { kind: "godown"; placeKey: string } | { kind: "truck"; truck: Truck };

export type TruckMovePlan =
  | {
      ok: true;
      /** The lines to save (only cements with bags), in a fixed order so two saves never wait on each other. */
      lines: MoveLine[];
      to: MoveTo;
    }
  | { ok: false; error: string };

/** The screen starts with every bag of every cement picked: unloading the whole truck is the usual job. */
export function startLines(loads: readonly MoveLine[]): MoveLine[] {
  return loads.filter((l) => l.bags > 0).map((l) => ({ productId: l.productId, bags: l.bags }));
}

/**
 * Checks a move off one truck: whole bags, each cement once, never more than the truck holds,
 * and a real godown or a different truck to take them.
 */
export function checkTruckMove(input: {
  /** What the truck holds now. */
  loads: readonly MoveLine[];
  lines: readonly MoveLine[];
  to: MoveToInput;
  /** The truck's own number: bags cannot move onto the truck they are on. */
  truckNumber?: string;
}): TruckMovePlan {
  const onTruck = new Map<string, number>();
  for (const l of input.loads) onTruck.set(l.productId, (onTruck.get(l.productId) ?? 0) + Math.max(l.bags, 0));
  const seen = new Set<string>();
  const lines: MoveLine[] = [];
  for (const line of input.lines) {
    if (!Number.isInteger(line.bags) || line.bags < 0) return { ok: false, error: "Enter whole bags." };
    if (seen.has(line.productId)) return { ok: false, error: "Pick each cement once." };
    seen.add(line.productId);
    if (line.bags === 0) continue;
    const have = onTruck.get(line.productId) ?? 0;
    if (line.bags > have) return { ok: false, error: `Only ${have} ${have === 1 ? "bag" : "bags"} on this truck.` };
    lines.push({ productId: line.productId, bags: line.bags });
  }
  if (lines.length === 0) return { ok: false, error: "Enter the bags." };

  let to: MoveTo;
  if (input.to.kind === "godown") {
    const place = parsePlaceKey(input.to.placeKey);
    if (!place || place.kind !== "godown") return { ok: false, error: "Pick a godown." };
    to = { kind: "godown", placeKey: input.to.placeKey };
  } else {
    const truck = checkTruck(
      { number: input.to.number, driverName: input.to.driverName, driverPhone: input.to.driverPhone },
      { phoneRequired: false },
    );
    if (!truck.ok) return truck;
    if (input.truckNumber && truck.value.number === input.truckNumber) return { ok: false, error: "Pick a different truck." };
    to = { kind: "truck", truck: truck.value };
  }
  lines.sort((a, b) => a.productId.localeCompare(b.productId));
  return { ok: true, lines, to };
}

/** The button on the Move stock screen: it says what it will do. */
export function moveButtonLabel(bags: number, to: MoveToInput["kind"]): string {
  if (!Number.isInteger(bags) || bags < 1) return to === "godown" ? "Unload" : "Move";
  const text = `${bags} ${bags === 1 ? "bag" : "bags"}`;
  return to === "godown" ? `Unload ${text}` : `Move ${text}`;
}

/** What stays on the truck after the move, per cement (only cements with bags left). */
export function staysOnTruck(loads: readonly MoveLine[], lines: readonly MoveLine[]): number {
  const moving = new Map(lines.map((l) => [l.productId, l.bags]));
  return loads.reduce((sum, l) => sum + Math.max(l.bags - (moving.get(l.productId) ?? 0), 0), 0);
}
