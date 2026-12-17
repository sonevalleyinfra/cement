import { redirect } from "next/navigation";
import { rolesFor } from "@/lib/permissions";
import { getSendBoard } from "@/lib/send-goods";
import { requireRole } from "@/lib/session";
import { OrderSend, type Source } from "./order-send";

/** One order: take the bags from a loaded truck (first) or a godown, pick the truck, send. */
export default async function OrderSendPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(...rolesFor("dispatch"));
  const { id } = await params;
  const board = await getSendBoard();
  const order = board.orders.find((o) => o.id === id);
  if (!order) redirect("/dispatch");
  // Loaded trucks first, fullest first; then godowns, fullest first.
  const sources: Source[] = [
    ...board.trucks
      .map((t) => ({
        key: `vehicle:${t.id}`,
        kind: "truck" as const,
        name: t.number,
        bags: t.loads.find((l) => l.productId === order.productId)?.bags ?? 0,
        driverName: t.driverName,
        driverPhone: t.driverPhone,
      }))
      .filter((s) => s.bags > 0)
      .sort((a, b) => b.bags - a.bags),
    ...board.godowns
      .map((g) => ({ key: g.key, kind: "godown" as const, name: g.name, bags: g.stock[order.productId] ?? 0, driverName: "", driverPhone: "" }))
      .filter((s) => s.bags > 0)
      .sort((a, b) => b.bags - a.bags),
  ];
  return <OrderSend order={order} sources={sources} spareTrucks={board.spareTrucks} />;
}
