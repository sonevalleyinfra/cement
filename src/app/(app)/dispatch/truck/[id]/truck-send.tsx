"use client";

import { Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CallButton } from "@/components/app/call-button";
import { FormHint } from "@/components/app/form-hint";
import { PageHeader } from "@/components/app/page-header";
import { PinnedAction } from "@/components/app/pinned-action";
import { SelectField } from "@/components/app/select-field";
import { Sheet } from "@/components/app/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { firstMissing } from "@/lib/form-rules";
import { isValidIndianMobile, normalizePhone } from "@/lib/phone-rules";
import type { BoardOrder, BoardTruck, SpareTruck } from "@/lib/send-goods";
import { autoPick, checkTruckSend, loadSummary, stepBags, truckSendLabel, type RestInput } from "@/lib/send-goods-rules";
import { useFormError } from "@/lib/use-form-error";
import { useSubmit } from "@/lib/use-submit";
import { cn } from "@/lib/utils";
import { bagsText, shopsText } from "@/lib/words";
import { sendTruck } from "../../actions";
import { BigBags, CementTag } from "@/components/app/cement-tag";

const STEP = 10;
type RestKind = RestInput["kind"];
const REST_CHOICES: { kind: RestKind; label: string }[] = [
  { kind: "stay", label: "Stay on truck" },
  { kind: "godown", label: "To godown" },
  { kind: "truck", label: "To other truck" },
];

/** One loaded truck: the shops are picked for you (most urgent first) and every line can be changed. */
export function TruckSend({
  truck,
  orders,
  waiting,
  godowns,
  spareTrucks,
  canPlaceOrder,
}: {
  truck: BoardTruck;
  /** Orders this truck can serve, most urgent first. */
  orders: BoardOrder[];
  /** Orders for this cement still waiting for approval: shown, never sendable. */
  waiting: { id: string; shop: string; bags: number }[];
  godowns: { key: string; name: string }[];
  spareTrucks: SpareTruck[];
  canPlaceOrder: boolean;
}) {
  const router = useRouter();
  const submit = useSubmit();
  // Bags per picked order. Starts with the automatic pick; "Remove" takes a line out.
  const [picks, setPicks] = useState<Record<string, number>>(() =>
    Object.fromEntries(autoPick(truck.loads, orders).map((d) => [d.orderId, d.bags])),
  );
  const [adding, setAdding] = useState(false);
  const [rest, setRest] = useState<RestKind>("stay");
  const [godown, setGodown] = useState(godowns[0]?.key ?? "");
  const [other, setOther] = useState({ number: "", driverName: "", driverPhone: "" });
  const [driver, setDriver] = useState({ name: truck.driverName, phone: truck.driverPhone });
  const { error, setError } = useFormError([picks, rest, godown, other, driver]);

  const picked = orders.filter((o) => o.id in picks);
  const unpicked = orders.filter((o) => !(o.id in picks));
  const drops = picked.map((o) => ({ orderId: o.id, bags: picks[o.id] })).filter((d) => d.bags > 0);
  const sum = loadSummary(truck.loads, drops);
  const needsDriver = !truck.driverName.trim() || !isValidIndianMobile(normalizePhone(truck.driverPhone));
  const restInput: RestInput =
    rest === "godown" ? { kind: "godown", placeKey: godown } : rest === "truck" ? { kind: "truck", ...other } : { kind: "stay" };
  const plan = checkTruckSend({
    loads: truck.loads,
    orders: orders.map((o) => ({ id: o.id, productId: o.productId, left: o.left })),
    drops,
    rest: sum.left > 0 ? restInput : { kind: "stay" },
    truckNumber: truck.number,
  });
  const hint = firstMissing([
    [!plan.ok, plan.ok ? "" : plan.error],
    [drops.length > 0 && needsDriver && !driver.name.trim(), "Enter the driver name"],
    [drops.length > 0 && needsDriver && !isValidIndianMobile(normalizePhone(driver.phone)), "Enter the driver mobile"],
  ]);

  /** How many bags of this order's cement are still free on the truck (not counting this order). */
  function freeFor(o: BoardOrder): number {
    const load = truck.loads.find((l) => l.productId === o.productId)?.bags ?? 0;
    const others = picked.filter((p) => p.id !== o.id && p.productId === o.productId).reduce((s, p) => s + (picks[p.id] ?? 0), 0);
    return Math.max(load - others, 0);
  }
  function setBags(o: BoardOrder, bags: number) {
    setPicks((now) => ({ ...now, [o.id]: stepBags(bags, 0, Math.min(o.left, freeFor(o))) }));
  }
  function add(o: BoardOrder) {
    setPicks((now) => ({ ...now, [o.id]: Math.min(o.left, freeFor(o)) }));
    setAdding(false);
  }
  function remove(id: string) {
    setPicks((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id)));
  }

  function save() {
    if (hint) return setError(hint);
    submit.run(
      (requestId) =>
        sendTruck({
          vehicleId: truck.id,
          drops,
          rest: sum.left > 0 ? restInput : { kind: "stay" },
          driverName: driver.name.trim(),
          driverPhone: normalizePhone(driver.phone),
          requestId,
        }),
      (res) => {
        if (!res.ok) return setError(res.error);
        const moved = rest !== "stay" ? sum.left : 0;
        router.push(`/dispatch?sent=${sum.going}&shops=${sum.shops}&moved=${moved}`);
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={truck.number} back="/dispatch" action={<CallButton phone={truck.driverPhone} label={`Call ${truck.driverName || "driver"}`} />} />

      <section className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-4">
        {truck.loads.map((l) => (
          <div key={l.productId} className="flex items-center justify-between gap-3">
            <CementTag label={l.label} tone={l.tone} />
            <BigBags bags={l.bags} />
          </div>
        ))}
        <p className="text-sm text-muted-foreground">
          {[truck.driverName, truck.loads[0]?.source ? `from ${truck.loads[0].source}` : ""].filter(Boolean).join(" · ") || "No driver saved"}
        </p>
      </section>

      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-1 text-xs font-semibold text-muted-foreground">
          <h2>{picked.length > 0 ? `Going to · ${shopsText(picked.length)}` : "Going to"}</h2>
          {picked.length > 0 && <span>picked for you · change if needed</span>}
        </div>
        {picked.map((o) => (
          <div key={o.id} className="flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-sm ring-2 ring-primary/60">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 text-base leading-snug font-bold [overflow-wrap:anywhere]">{o.shop}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <StepButton label={`Fewer bags for ${o.shop}`} onClick={() => setBags(o, (picks[o.id] ?? 0) - STEP)}>
                  <Minus aria-hidden className="size-4" />
                </StepButton>
                <Input
                  aria-label={`Bags for ${o.shop}`}
                  inputMode="numeric"
                  value={String(picks[o.id] ?? 0)}
                  onChange={(e) => setBags(o, Number(e.target.value.replace(/\D/g, "")) || 0)}
                  className="tabular h-11 w-16 px-1 text-center text-lg font-bold"
                />
                <StepButton label={`More bags for ${o.shop}`} onClick={() => setBags(o, (picks[o.id] ?? 0) + STEP)}>
                  <Plus aria-hidden className="size-4" />
                </StepButton>
              </div>
            </div>
            {truck.loads.length > 1 && (
              <div>
                <CementTag label={o.label} tone={o.tone} />
              </div>
            )}
            <div className="flex items-start justify-between gap-3 text-sm">
              <span className={cn("min-w-0 [overflow-wrap:anywhere]", o.late ? "font-medium text-risk-foreground" : "text-muted-foreground")}>
                {[o.place, o.neededBy ? `needed ${o.neededBy}` : "", `wants ${o.left}`].filter(Boolean).join(" · ")}
              </span>
              <button
                type="button"
                onClick={() => remove(o.id)}
                className="-my-2 flex min-h-11 shrink-0 items-center gap-1 font-medium text-primary"
              >
                <X aria-hidden className="size-4" />
                Remove
              </button>
            </div>
            {o.blocked && <p className="text-sm font-medium text-risk-foreground">Shop is blocked · owner will be told</p>}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/25 text-sm font-semibold text-primary"
        >
          <Plus aria-hidden className="size-4" />
          {picked.length > 0 ? "Add another shop" : "Add a shop"}
        </button>
      </section>

      <section className="flex flex-col gap-2">
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${sum.percent}% of the truck is going to shops`}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out" style={{ width: `${sum.percent}%` }} />
        </div>
        <div className="flex justify-between px-1 text-sm font-medium text-muted-foreground">
          <span>{sum.going > 0 ? `${bagsText(sum.going)} to ${shopsText(sum.shops)}` : "No shop picked"}</span>
          <span>{`${bagsText(sum.left)} left`}</span>
        </div>
      </section>

      {sum.left > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="px-1 text-xs font-semibold text-muted-foreground">{`The ${bagsText(sum.left)} left`}</h2>
          <div className="grid grid-cols-3 gap-2">
            {REST_CHOICES.map((c) => (
              <button
                key={c.kind}
                type="button"
                aria-pressed={rest === c.kind}
                onClick={() => setRest(c.kind)}
                className={cn(
                  "min-h-12 rounded-xl bg-card px-1 text-sm font-semibold ring-1 ring-foreground/10 transition-colors",
                  rest === c.kind && "text-primary ring-2 ring-primary",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
          {rest === "godown" && godowns.length > 1 && (
            <SelectField label="Godown" value={godown} onChange={setGodown} options={godowns.map((g) => ({ value: g.key, label: g.name }))} />
          )}
          {rest === "godown" && godowns.length === 1 && (
            <p className="px-1 text-sm text-muted-foreground">{`${bagsText(sum.left)} go to ${godowns[0].name}`}</p>
          )}
          {rest === "truck" && (
            <div className="flex flex-col gap-2">
              {spareTrucks.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {spareTrucks.slice(0, 6).map((t) => (
                    <button
                      key={t.number}
                      type="button"
                      aria-pressed={other.number === t.number}
                      onClick={() => setOther({ number: t.number, driverName: t.driverName, driverPhone: t.driverPhone })}
                      className={cn(
                        "min-h-11 rounded-full bg-card px-3 text-sm font-medium ring-1 ring-foreground/10",
                        other.number === t.number && "text-primary ring-2 ring-primary",
                      )}
                    >
                      {[t.number, t.driverName].filter(Boolean).join(" · ")}
                    </button>
                  ))}
                </div>
              )}
              <Input
                aria-label="Other truck number"
                placeholder="Truck number"
                value={other.number}
                onChange={(e) => setOther({ ...other, number: e.target.value.toUpperCase() })}
              />
              <Input
                aria-label="Other truck driver name"
                placeholder="Driver name"
                value={other.driverName}
                onChange={(e) => setOther({ ...other, driverName: e.target.value })}
              />
            </div>
          )}
        </section>
      )}

      {needsDriver && drops.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-xs font-semibold text-muted-foreground">Driver of this truck</h2>
          <Input aria-label="Driver name" placeholder="Driver name" value={driver.name} onChange={(e) => setDriver({ ...driver, name: e.target.value })} />
          <Input
            aria-label="Driver mobile"
            placeholder="Driver mobile"
            inputMode="numeric"
            value={driver.phone}
            onChange={(e) => setDriver({ ...driver, phone: e.target.value })}
          />
        </section>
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
          <Button size="lg" className="w-full" disabled={submit.pending || Boolean(hint)} onClick={save}>
            {truckSendLabel(sum.going, sum.left, rest)}
          </Button>
        </div>
      </PinnedAction>

      <Sheet open={adding} onOpenChange={setAdding} title="Add a shop">
        <div className="flex flex-col gap-2.5 pt-1">
          {unpicked.length === 0 && waiting.length === 0 && <p className="py-2 text-sm text-muted-foreground">No other order needs this cement.</p>}
          {unpicked.map((o) => {
            const free = freeFor(o);
            return (
              <button
                key={o.id}
                type="button"
                disabled={free < 1}
                onClick={() => add(o)}
                className="flex flex-col gap-1.5 rounded-2xl bg-card p-4 text-left ring-1 ring-foreground/10 disabled:opacity-60"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-base font-bold">{o.shop}</span>
                  <BigBags bags={o.left} />
                </span>
                <span className="flex items-start justify-between gap-3 text-sm text-muted-foreground">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{o.place}</span>
                  <span className="shrink-0 font-semibold text-primary">{free < 1 ? "Truck is full" : "Add"}</span>
                </span>
              </button>
            );
          })}
          {waiting.map((w) => (
            <div key={w.id} className="flex flex-col gap-1.5 rounded-2xl bg-muted/60 p-4 text-muted-foreground">
              <span className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-base font-semibold">{w.shop}</span>
                <BigBags bags={w.bags} className="text-muted-foreground" />
              </span>
              <span className="text-sm">Waiting for approval</span>
            </div>
          ))}
          {canPlaceOrder ? (
            <Link href="/orders/new" className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/25 text-sm font-semibold text-primary">
              <Plus aria-hidden className="size-4" />
              New order for a shop
            </Link>
          ) : (
            <p className="px-1 pt-1 text-sm text-muted-foreground">Shop has no order? Ask sales to add one. After approval it shows here.</p>
          )}
        </div>
      </Sheet>
    </div>
  );
}

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-11 items-center justify-center rounded-xl bg-card ring-1 ring-foreground/15 transition-transform active:scale-95"
    >
      {children}
    </button>
  );
}
