"use client";

import { Building2, CircleCheck, Minus, Plus, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BagsBox } from "@/components/app/bags-box";
import { CementTag } from "@/components/app/cement-tag";
import { FormHint } from "@/components/app/form-hint";
import { PinnedAction } from "@/components/app/pinned-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NOT_WHOLE_BAGS } from "@/lib/bags-input";
import { firstMissing } from "@/lib/form-rules";
import { moveButtonLabel, staysOnTruck, type MoveToInput } from "@/lib/move-stock-rules";
import type { BoardTruck } from "@/lib/send-goods";
import { stepBags, totalBags } from "@/lib/send-goods-rules";
import { useFormError } from "@/lib/use-form-error";
import { useSubmit } from "@/lib/use-submit";
import { cn } from "@/lib/utils";
import { isValidVehicleNumber, normalizeVehicleNumber } from "@/lib/vehicle-rules";
import { bagsText } from "@/lib/words";
import { moveTruckStock } from "../actions";

const STEP = 10;
const OTHER_TRUCK = "other-truck";

const PICK = "flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 text-left ring-1 ring-foreground/10 transition-colors";
const PICKED = "ring-2 ring-primary";
const TILE = "flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-card px-2 py-3 text-center text-sm font-medium ring-1 ring-foreground/10 transition-colors";

/** Bags off a loaded truck: pick the truck, set the bags for each cement, pick the godown or another truck. */
export function MoveForm({
  trucks,
  godowns,
  initialTruckId,
  initialGodownKey,
}: {
  trucks: BoardTruck[];
  godowns: { key: string; name: string }[];
  initialTruckId: string;
  initialGodownKey: string;
}) {
  const router = useRouter();
  const { pending, run } = useSubmit();
  const [truckId, setTruckId] = useState(initialTruckId);
  // With one loaded truck there is nothing to pick.
  const truck = trucks.find((t) => t.id === truckId) ?? (trucks.length === 1 ? trucks[0] : null);
  // Bags typed for a cement; a cement not touched yet moves all its bags.
  const [typed, setTyped] = useState<Record<string, number>>({});
  // Cements whose bags box holds something that is not whole bags ("10.5"): refused, never read as 105.
  const [notWhole, setNotWhole] = useState<Record<string, boolean>>({});
  const [toKey, setToKey] = useState(initialGodownKey || godowns[0]?.key || OTHER_TRUCK);
  const [other, setOther] = useState({ number: "", driverName: "" });
  const [done, setDone] = useState("");
  const { error, setError } = useFormError([truckId, typed, toKey, other]);

  const loads = truck?.loads ?? [];
  const lines = loads.map((l) => ({ productId: l.productId, bags: Math.min(typed[l.productId] ?? l.bags, l.bags) }));
  const moving = totalBags(lines);
  const stays = staysOnTruck(loads, lines);
  const toTruck = toKey === OTHER_TRUCK;
  const godown = godowns.find((g) => g.key === toKey);
  const otherNumber = normalizeVehicleNumber(other.number);

  const hint = firstMissing([
    [!truck, trucks.length === 0 ? "No loaded truck" : "Pick the truck"],
    [loads.some((l) => notWhole[l.productId]), NOT_WHOLE_BAGS],
    [moving < 1, "Enter the bags"],
    [toTruck && !isValidVehicleNumber(otherNumber), "Enter the other truck number"],
    [toTruck && otherNumber === truck?.number, "Pick a different truck"],
    [toTruck && !other.driverName.trim(), "Enter the driver name"],
  ]);

  function pickTruck(id: string) {
    setTruckId(id);
    setTyped({});
    setNotWhole({});
    setDone("");
  }

  function save() {
    if (hint || !truck) return setError(hint ?? "Pick the truck");
    const to: MoveToInput = toTruck
      ? { kind: "truck", number: other.number, driverName: other.driverName.trim(), driverPhone: "" }
      : { kind: "godown", placeKey: toKey };
    const place = toTruck ? otherNumber : (godown?.name ?? "godown");
    run(
      (requestId) => moveTruckStock({ vehicleId: truck.id, lines, to, requestId }),
      (res) => {
        if (!res.ok) return setError(res.error);
        setDone(`${toTruck ? "Moved" : "Unloaded"} ${bagsText(moving)} from ${truck.number} to ${place}`);
        setTyped({});
        setTruckId("");
        setOther({ number: "", driverName: "" });
        router.refresh();
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {done && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-2xl bg-good-soft px-4 py-3 text-sm font-medium text-good-foreground">
          <span className="flex min-w-0 items-center gap-2">
            <CircleCheck aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{done}</span>
          </span>
          <Link href="/stock" className="shrink-0 font-semibold underline underline-offset-2">
            Stock
          </Link>
        </div>
      )}

      {trucks.length === 0 && !done && <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">No truck has bags on it now.</p>}

      {trucks.length > 0 && (
        <Section title="From">
          {trucks.map((t) => (
            <button key={t.id} type="button" aria-pressed={t.id === truck?.id} onClick={() => pickTruck(t.id)} className={cn(PICK, t.id === truck?.id && PICKED)}>
              <span className="flex min-w-0 items-center gap-2.5">
                <Truck aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-base font-semibold">{t.number}</span>
                  {t.driverName && <span className="truncate text-sm text-muted-foreground">{t.driverName}</span>}
                </span>
              </span>
              <span className="tabular shrink-0 text-sm font-medium text-muted-foreground">{bagsText(t.bags)}</span>
            </button>
          ))}
        </Section>
      )}

      {truck && (
        <Section title="Bags to move">
          {loads.map((l) => {
            const bags = lines.find((x) => x.productId === l.productId)?.bags ?? 0;
            const set = (n: number) => {
              setNotWhole({ ...notWhole, [l.productId]: false });
              setTyped({ ...typed, [l.productId]: n });
            };
            return (
              <div key={l.productId} className="flex flex-col gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
                <div className="flex items-center justify-between gap-3">
                  <CementTag label={l.label} tone={l.tone} />
                  <span className="tabular shrink-0 text-sm text-muted-foreground">{`${l.bags.toLocaleString("en-IN")} on truck`}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <StepButton label={`Fewer bags of ${l.label}`} onClick={() => set(stepBags(bags, -STEP, l.bags))}>
                    <Minus aria-hidden className="size-5" />
                  </StepButton>
                  <BagsBox
                    aria-label={`Bags of ${l.label}`}
                    value={bags}
                    notWhole={Boolean(notWhole[l.productId])}
                    onBags={(n) => (n === null ? setNotWhole({ ...notWhole, [l.productId]: true }) : set(stepBags(n, 0, l.bags)))}
                    className="tabular h-12 w-28 border-0 text-center text-2xl font-bold"
                  />
                  <StepButton label={`More bags of ${l.label}`} onClick={() => set(stepBags(bags, STEP, l.bags))}>
                    <Plus aria-hidden className="size-5" />
                  </StepButton>
                </div>
              </div>
            );
          })}
          {moving > 0 && <p className="px-1 text-sm text-muted-foreground">{stays > 0 ? `${bagsText(stays)} stay on the truck` : "The truck will be empty"}</p>}
        </Section>
      )}

      {truck && (
        <Section title="Move to">
          <div className="grid grid-cols-2 gap-2">
            {godowns.map((g) => (
              <button key={g.key} type="button" aria-pressed={g.key === toKey} onClick={() => setToKey(g.key)} className={cn(TILE, g.key === toKey && PICKED)}>
                <Building2 aria-hidden className="size-5 text-muted-foreground" />
                <span className="[overflow-wrap:anywhere]">{g.name}</span>
              </button>
            ))}
            <button type="button" aria-pressed={toTruck} onClick={() => setToKey(OTHER_TRUCK)} className={cn(TILE, toTruck && PICKED)}>
              <Truck aria-hidden className="size-5 text-muted-foreground" />
              <span>Other truck</span>
            </button>
          </div>
          {toTruck && (
            <div className="grid grid-cols-2 gap-2">
              <Input
                aria-label="Other truck number"
                placeholder="Truck number"
                value={other.number}
                onChange={(e) => setOther({ ...other, number: e.target.value.toUpperCase() })}
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={14}
              />
              <Input aria-label="Driver name" placeholder="Driver name" value={other.driverName} onChange={(e) => setOther({ ...other, driverName: e.target.value })} />
            </div>
          )}
        </Section>
      )}

      <PinnedAction>
        <div>
          {error ? (
            <p role="alert" className="mb-2 text-center text-sm font-medium text-risk-foreground">
              {error}
            </p>
          ) : (
            <FormHint>{hint}</FormHint>
          )}
          <Button size="lg" className="w-full" disabled={pending || Boolean(hint)} onClick={save}>
            {moveButtonLabel(moving, toTruck ? "truck" : "godown")}
          </Button>
        </div>
      </PinnedAction>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="px-1 text-xs font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-12 items-center justify-center rounded-xl bg-muted transition-transform active:scale-95">
      {children}
    </button>
  );
}
