import { PageHeader } from "@/components/app/page-header";
import { formatDayMonth } from "@/lib/datetime";
import { requireRole } from "@/lib/session";
import { getEmptiedTrucks } from "@/lib/truck-page";
import { EmptiedList } from "./emptied-list";

/** Emptied trucks: loaded trucks are on Stock; this keeps the past of trucks that have no bags now. */
export default async function EmptiedTrucksPage() {
  await requireRole("admin", "logistics", "accounts");
  const trucks = await getEmptiedTrucks();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Emptied trucks" back="/stock" />
      <EmptiedList rows={trucks.map((t) => ({ id: t.id, number: t.number, driverName: t.driverName, lastUsed: t.lastUsed ? formatDayMonth(t.lastUsed) : "" }))} />
    </div>
  );
}
