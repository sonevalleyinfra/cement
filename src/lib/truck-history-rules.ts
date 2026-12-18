/**
 * Truck page rules as plain functions (no database, no request).
 * "Where its bags went": every time bags came onto a truck or left it, as one plain line.
 */

/** One row of a truck's past, as the loader reads it. */
export type TruckPastRow = {
  id: string;
  at: Date;
  /**
   * `delivery`: bags the truck took to a shop (from its own load or from a godown).
   * The others are stock ledger types on the truck itself.
   */
  type: "delivery" | "purchase" | "transfer" | "adjustment" | "opening" | "return" | "purchase_reversal" | "dispatch";
  /** Stock rows: plus = came onto the truck, minus = left it. Deliveries: bags sent (minus = a cancelled delivery). */
  bags: number;
  shop?: string | null;
  /** Purchases: where the truck was loaded ("RLJ Chunar"). */
  source?: string | null;
  /** Moves and godown deliveries: the godown on the other side. */
  godown?: string | null;
  /** Moves: the truck on the other side. */
  otherTruck?: string | null;
  by?: string | null;
};

export type TruckPastKind = "in" | "shop" | "godown" | "truck" | "fix";
export type TruckPastLine = { id: string; at: Date; kind: TruckPastKind; text: string; by: string };

function bagsWord(bags: number): string {
  const n = Math.abs(bags);
  return `${n.toLocaleString("en-IN")} ${n === 1 ? "bag" : "bags"}`;
}

/** One row as a plain line, or null for a row that says nothing new (a shop delivery is told by its `delivery` row). */
export function truckPastLine(row: TruckPastRow): TruckPastLine | null {
  const n = bagsWord(row.bags);
  const base = { id: row.id, at: row.at, by: row.by?.trim() ?? "" };
  switch (row.type) {
    case "dispatch":
      return null;
    case "delivery": {
      const shop = row.shop?.trim() || "a shop";
      if (row.bags < 0) return { ...base, kind: "fix", text: `${n} to ${shop} cancelled` };
      return { ...base, kind: "shop", text: row.godown?.trim() ? `${n} to ${shop}, from ${row.godown.trim()}` : `${n} to ${shop}` };
    }
    case "purchase":
      return { ...base, kind: "in", text: row.source?.trim() ? `${n} came from ${row.source.trim()}` : `${n} came on a purchase` };
    case "transfer": {
      const truck = row.otherTruck?.trim();
      const godown = row.godown?.trim();
      if (row.bags < 0) {
        if (truck) return { ...base, kind: "truck", text: `${n} to truck ${truck}` };
        return { ...base, kind: "godown", text: `${n} to ${godown || "the godown"}` };
      }
      if (truck) return { ...base, kind: "in", text: `${n} came from truck ${truck}` };
      return { ...base, kind: "in", text: `${n} came from ${godown || "the godown"}` };
    }
    case "return":
      return { ...base, kind: "fix", text: `${n} came back from a shop` };
    case "purchase_reversal":
      return { ...base, kind: "fix", text: `${n} taken off: purchase cancelled` };
    case "opening":
      return { ...base, kind: "in", text: `${n} opening stock` };
    default:
      return { ...base, kind: "fix", text: row.bags < 0 ? `${n} taken off (correction)` : `${n} added (correction)` };
  }
}

/** The whole list, newest first. */
export function truckPastLines(rows: readonly TruckPastRow[]): TruckPastLine[] {
  return rows
    .map(truckPastLine)
    .filter((l): l is TruckPastLine => l !== null)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Search on the emptied trucks list: part of the number (spaces and dashes ignored) or of the driver's name. */
export function truckMatches(truck: { number: string; driverName: string }, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const plate = q.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (plate && truck.number.toUpperCase().includes(plate)) return true;
  return truck.driverName.toLowerCase().includes(q.toLowerCase());
}
