"use client";

import { Building2, Minus, Plus, Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BagsBox } from "@/components/app/bags-box";
import { FormHint } from "@/components/app/form-hint";
import { PageHeader } from "@/components/app/page-header";
import { PinnedAction } from "@/components/app/pinned-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NOT_WHOLE_BAGS } from "@/lib/bags-input";
import { firstMissing } from "@/lib/form-rules";
import { isValidIndianMobile, normalizePhone } from "@/lib/phone-rules";
import type { BoardOrder } from "@/lib/send-goods";
import { stepBags } from "@/lib/send-goods-rules";
import { useFormError } from "@/lib/use-form-error";
import { useSubmit } from "@/lib/use-submit";
import { cn } from "@/lib/utils";
import { isValidVehicleNumber, normalizeVehicleNumber } from "@/lib/vehicle-rules";
import { bagsText } from "@/lib/words";
import { dispatchOrder } from "../../actions";
import { BigBags, CementTag } from "@/components/app/cement-tag";

const STEP = 10;

/** A place holding this order's cement: a loaded truck or a godown. */
export type Source = {
  key: string;
  kind: "truck" | "godown";
  name: string;
  bags: number;
  driverName: string;
  driverPhone: string;
};

const PICK = "flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 text-left ring-1 ring-foreground/10 transition-colors";
const PICKED = "ring-2 ring-primary";

/** One order in three small steps: take from, the truck that carries it, bags. */
export function OrderSend({ order, sources }: { order: BoardOrder; sources: Source[] }) {
  const router = useRouter();
  const submit = useSubmit();
  const [fromKey, setFromKey] = useState(sources[0]?.key ?? "");
  const from = sources.find((s) => s.key === fromKey) ?? null;
  const [bags, setBagsNumber] = useState(() => Math.min(order.left, sources[0]?.bags ?? 0));
  // True while the bags box holds something that is not whole bags ("10.5"): refused, never read as 105.
  const [bagsNotWhole, setBagsNotWhole] = useState(false);
  function setBags(n: number) {
    setBagsNotWhole(false);
    setBagsNumber(n);
  }
  // The truck that carries bags taken from a godown: typed in (trucks are not fixed).
  const [carrier, setCarrier] = useState({ number: "", driverName: "", driverPhone: "" });
  const { error, setError } = useFormError([fromKey, bags, carrier]);

  const most = Math.min(order.left, from?.bags ?? 0);
  // Bags on a truck leave on that truck; bags from a godown need a truck.
  const truck = from?.kind === "truck" ? { number: from.name, driverName: from.driverName, driverPhone: from.driverPhone } : carrier;
  const driverKnown = from?.kind === "truck" && Boolean(from.driverName.trim()) && isValidIndianMobile(normalizePhone(from.driverPhone));
  const [driver, setDriver] = useState({ name: "", phone: "" });
  const driverName = from?.kind === "truck" && !driverKnown ? driver.name : truck.driverName;
  const driverPhone = from?.kind === "truck" && !driverKnown ? driver.phone : truck.driverPhone;

  const hint = firstMissing([
    [!from, "No stock of this cement"],
    [bagsNotWhole, NOT_WHOLE_BAGS],
    [bags < 1, "Enter the bags"],
    [bags > most, `Only ${bagsText(most)} here`],
    [!isValidVehicleNumber(normalizeVehicleNumber(truck.number)), "Enter the truck number"],
    [!driverName.trim(), "Enter the driver name"],
    [!isValidIndianMobile(normalizePhone(driverPhone)), "Enter the driver mobile (10 digits)"],
  ]);

  function pickFrom(s: Source) {
    setFromKey(s.key);
    setBags(Math.min(order.left, s.bags));
  }

  function save() {
    if (hint) return setError(hint);
    submit.run(
      (requestId) =>
        dispatchOrder({
          orderId: order.id,
          bags,
          vehicleNumber: truck.number,
          fromPlace: fromKey,
          driverName: driverName.trim(),
          driverPhone: normalizePhone(driverPhone),
          requestId,
        }),
      (res) => {
        if (!res.ok) return setError(res.error);
        router.push(`/dispatch?sent=${bags}&shops=1`);
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={order.shop} back="/dispatch" />

      <section className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-4">
        <div className="flex items-center justify-between gap-3">
          <CementTag label={order.label} tone={order.tone} />
          <BigBags bags={order.left} />
        </div>
        <p className={cn("text-sm [overflow-wrap:anywhere]", order.late ? "font-medium text-risk-foreground" : "text-muted-foreground")}>
          {[order.place, order.neededBy ? `needed ${order.neededBy}` : ""].filter(Boolean).join(" · ")}
        </p>
        {order.blocked && <p className="text-sm font-medium text-risk-foreground">Shop is blocked · owner will be told</p>}
      </section>

      <Step n={1} title="Take from">
        {sources.length === 0 && <p className="px-1 text-sm font-medium text-risk-foreground">No stock of this cement on any truck or godown.</p>}
        {sources.map((s) => {
          const Icon = s.kind === "truck" ? Truck : Building2;
          return (
            <button key={s.key} type="button" aria-pressed={s.key === fromKey} onClick={() => pickFrom(s)} className={cn(PICK, s.key === fromKey && PICKED)}>
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-base font-semibold">{s.name}</span>
                  {s.kind === "truck" && s.driverName && <span className="truncate text-sm text-muted-foreground">{s.driverName}</span>}
                </span>
              </span>
              <span className="tabular shrink-0 text-sm font-medium text-muted-foreground">{bagsText(s.bags)}</span>
            </button>
          );
        })}
      </Step>

      {from?.kind === "godown" && (
        <Step n={2} title="Truck that carries it">
          <Input
            aria-label="Truck number"
            placeholder="Truck number"
            value={carrier.number}
            onChange={(e) => setCarrier({ ...carrier, number: e.target.value.toUpperCase() })}
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={14}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input aria-label="Driver name" placeholder="Driver name" value={carrier.driverName} onChange={(e) => setCarrier({ ...carrier, driverName: e.target.value })} />
            <Input
              aria-label="Driver mobile"
              placeholder="Driver mobile"
              inputMode="numeric"
              value={carrier.driverPhone}
              onChange={(e) => setCarrier({ ...carrier, driverPhone: e.target.value })}
            />
          </div>
        </Step>
      )}

      {from?.kind === "truck" && !driverKnown && (
        <Step n={2} title="Driver of this truck">
          <Input aria-label="Driver name" placeholder="Driver name" value={driver.name} onChange={(e) => setDriver({ ...driver, name: e.target.value })} />
          <Input
            aria-label="Driver mobile"
            placeholder="Driver mobile"
            inputMode="numeric"
            value={driver.phone}
            onChange={(e) => setDriver({ ...driver, phone: e.target.value })}
          />
        </Step>
      )}

      {from && (
        <Step n={from.kind === "godown" || !driverKnown ? 3 : 2} title="Bags">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-card p-3 ring-1 ring-foreground/10">
            <StepButton label="Fewer bags" onClick={() => setBags(stepBags(bags, -STEP, most))}>
              <Minus aria-hidden className="size-5" />
            </StepButton>
            <BagsBox
              aria-label="Bags"
              value={bags}
              notWhole={bagsNotWhole}
              onBags={(n) => (n === null ? setBagsNotWhole(true) : setBags(stepBags(n, 0, most)))}
              className="tabular h-12 w-24 border-0 text-center text-2xl font-bold"
            />
            <StepButton label="More bags" onClick={() => setBags(stepBags(bags, STEP, most))}>
              <Plus aria-hidden className="size-5" />
            </StepButton>
          </div>
          {!bagsNotWhole && bags < order.left && bags > 0 && <p className="px-1 text-sm text-muted-foreground">{`${bagsText(order.left - bags)} stay to send later`}</p>}
        </Step>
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
            {bags > 0 && !bagsNotWhole ? `Send ${bagsText(bags)}` : "Send"}
          </Button>
        </div>
      </PinnedAction>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="px-1 text-xs font-semibold text-muted-foreground">{`${n} · ${title}`}</h2>
      {children}
    </section>
  );
}

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-12 items-center justify-center rounded-xl bg-muted transition-transform active:scale-95"
    >
      {children}
    </button>
  );
}
