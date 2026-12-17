import { redirect } from "next/navigation";
import { can, rolesFor } from "@/lib/permissions";
import { getSendBoard } from "@/lib/send-goods";
import { ordersForTruck } from "@/lib/send-goods-rules";
import { requireRole } from "@/lib/session";
import { TruckSend } from "./truck-send";

/** One loaded truck: where its bags go (one shop or several), and what happens to the bags left. */
export default async function TruckSendPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireRole(...rolesFor("dispatch"));
  const { id } = await params;
  const board = await getSendBoard();
  const truck = board.trucks.find((t) => t.id === id);
  if (!truck) redirect("/dispatch");
  const onTruck = new Set(truck.loads.map((l) => l.productId));
  return (
    <TruckSend
      truck={truck}
      orders={ordersForTruck(truck.loads, board.orders)}
      waiting={board.waiting.filter((w) => onTruck.has(w.productId))}
      godowns={board.godowns.map((g) => ({ key: g.key, name: g.name }))}
      spareTrucks={board.spareTrucks}
      canPlaceOrder={can(user.role, "placeOrder")}
    />
  );
}
