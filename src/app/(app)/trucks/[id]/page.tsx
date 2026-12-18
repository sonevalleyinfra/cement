import { Building2, PackagePlus, SlidersHorizontal, Store, Truck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CallButton } from "@/components/app/call-button";
import { BigBags, CementTag } from "@/components/app/cement-tag";
import { PageHeader } from "@/components/app/page-header";
import { formatDateTime } from "@/lib/datetime";
import { isUuid } from "@/lib/ids";
import { can } from "@/lib/permissions";
import { requireRole } from "@/lib/session";
import type { TruckPastKind } from "@/lib/truck-history-rules";
import { getTruckPage } from "@/lib/truck-page";
import { TruckEdit } from "./truck-edit";

const ACTION =
  "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary/10 px-3 text-sm font-semibold text-primary ring-1 ring-primary/20 transition-transform active:scale-[0.98]";

const ICONS: Record<TruckPastKind, LucideIcon> = { in: PackagePlus, shop: Store, godown: Building2, truck: Truck, fix: SlidersHorizontal };

/** One truck: what is on it now, and a plain list of where its bags came from and went. */
export default async function TruckPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireRole("admin", "logistics", "accounts");
  const { id } = await params;
  const truck = isUuid(id) ? await getTruckPage(id) : null;
  if (!truck) notFound();
  const loaded = truck.bags > 0;
  const canSend = loaded && can(user.role, "dispatch");
  const canMove = loaded && can(user.role, "transferStock");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={truck.number} back={loaded ? "/stock" : "/trucks"} />

      <section className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-4">
        {loaded ? (
          truck.loads.map((l) => (
            <div key={l.productId} className="flex items-center justify-between gap-3">
              <CementTag label={l.label} tone={l.tone} className="min-w-0" />
              <BigBags bags={l.bags} />
            </div>
          ))
        ) : (
          <p className="text-base font-semibold">Empty now</p>
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {[truck.driverName, truck.driverPhone].filter(Boolean).join(" · ") || "No driver saved"}
          </p>
          <span className="flex shrink-0 items-center">
            <CallButton phone={truck.driverPhone} label={`Call ${truck.driverName || truck.number}`} />
            {can(user.role, "dispatch") && <TruckEdit truck={truck} />}
          </span>
        </div>
      </section>

      {(canSend || canMove) && (
        <div className="flex gap-2">
          {canSend && (
            <Link href={`/dispatch/truck/${truck.id}`} className={ACTION}>
              <Truck aria-hidden className="size-4" />
              Send goods
            </Link>
          )}
          {canMove && (
            <Link href={`/stock/transfer?from=vehicle:${truck.id}`} className={ACTION}>
              <Building2 aria-hidden className="size-4" />
              Unload
            </Link>
          )}
        </div>
      )}

      <section className="flex flex-col gap-2.5">
        <h2 className="px-1 text-xs font-semibold text-muted-foreground">Where its bags went</h2>
        {truck.past.length === 0 ? (
          <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground ring-1 ring-foreground/5">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border/60 rounded-2xl bg-card px-4 shadow-sm ring-1 ring-foreground/5">
            {truck.past.map((p) => {
              const Icon = ICONS[p.kind];
              return (
                <li key={p.id} className="flex items-start gap-3 py-3">
                  <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-base font-medium [overflow-wrap:anywhere]">{p.text}</span>
                    <span className="text-sm text-muted-foreground">{[formatDateTime(p.at), p.by].filter(Boolean).join(" · ")}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
