import { PageHeader } from "@/components/app/page-header";
import { rolesFor } from "@/lib/permissions";
import { getSendBoard } from "@/lib/send-goods";
import { requireRole } from "@/lib/session";
import { parsePlaceKey } from "@/lib/stock-rules";
import { MoveForm } from "./move-form";

/** Move stock: bags leave a loaded truck for a godown or another truck, cement by cement. */
export default async function Page({ searchParams }: { searchParams?: Promise<{ from?: string; to?: string }> }) {
  await requireRole(...rolesFor("transferStock"));
  const sp = searchParams ? await searchParams : {};
  const board = await getSendBoard();
  const from = parsePlaceKey(sp.from);
  const godowns = board.godowns.map((g) => ({ key: g.key, name: g.name }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Move stock" back="/stock" />
      <MoveForm
        trucks={board.trucks}
        godowns={godowns}
        initialTruckId={from?.kind === "vehicle" ? from.id : ""}
        initialGodownKey={godowns.some((g) => g.key === sp.to) ? (sp.to ?? "") : ""}
      />
    </div>
  );
}
