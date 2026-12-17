"use client";

import { CircleCheck, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CementTag } from "@/components/app/cement-tag";
import { FormHint } from "@/components/app/form-hint";
import { PinnedAction } from "@/components/app/pinned-action";
import { Sheet } from "@/components/app/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toISTDateKey } from "@/lib/datetime";
import { firstMissing } from "@/lib/form-rules";
import { parseRupeesToPaise } from "@/lib/money";
import { isValidIndianMobile, normalizePhone } from "@/lib/phone-rules";
import type { PurchaseCement } from "@/lib/purchase-form";
import { purchaseButtonLabel, rupeesBoxText, shortSources, splitSource, type PurchaseDefaults } from "@/lib/purchase-form-rules";
import { DEFAULT_PURCHASE_SOURCES, loadedTruckError, purchaseNote } from "@/lib/purchase-rules";
import { NEW_TRUCK_PLACE } from "@/lib/stock-rules";
import { useFormError } from "@/lib/use-form-error";
import { useSubmit } from "@/lib/use-submit";
import { cn } from "@/lib/utils";
import { isValidVehicleNumber, normalizeVehicleNumber } from "@/lib/vehicle-rules";
import { recordPurchase } from "../actions";

type KnownTruck = { number: string; driverName: string; driverPhone: string; bags: number };
type Line = { productId: string; bags: string; cost: string };

const CARD = "flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/6";
const CAPTION = "text-xs font-semibold text-muted-foreground";
const CHIP = "min-h-11 rounded-full bg-card px-3.5 text-sm font-medium ring-1 ring-foreground/10 transition-colors";
const CHIP_ON = "text-primary ring-2 ring-primary";
const LINK = "min-h-11 shrink-0 text-sm font-semibold text-primary";

/** New purchase in three cards: truck, cement on it, bill. What was used last time is filled in already. */
export function PurchaseForm({ cements, trucks, defaults }: { cements: PurchaseCement[]; trucks: KnownTruck[]; defaults: PurchaseDefaults }) {
  const router = useRouter();
  const { pending, run } = useSubmit();
  const [today] = useState(() => toISTDateKey(new Date()));
  const firstId = cements.some((c) => c.id === defaults.productId) ? defaults.productId! : "";
  const blank = (productId: string): Line => ({ productId, bags: "", cost: rupeesBoxText(defaults.costByProduct[productId]) });

  const [truck, setTruck] = useState({ number: "", driverName: "", driverPhone: "" });
  const [editDriver, setEditDriver] = useState(false);
  const [lines, setLines] = useState<Line[]>(() => [blank(firstId)]);
  const [picking, setPicking] = useState<number | null>(null);
  const [from, setFrom] = useState(() => splitSource(defaults.source));
  const [allSources, setAllSources] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [done, setDone] = useState<{ bags: number; truck: string; trackingId: string } | null>(null);
  const { error, setError } = useFormError([truck, lines, from, invoiceNo, invoiceDate]);

  const number = normalizeVehicleNumber(truck.number);
  const known = trucks.find((t) => normalizeVehicleNumber(t.number) === number) ?? null;
  const busy = known ? loadedTruckError(known.number, known.bags) : null;
  const driverOk = Boolean(truck.driverName.trim()) && isValidIndianMobile(normalizePhone(truck.driverPhone));
  const showDriverBoxes = isValidVehicleNumber(number) && (editDriver || !known || !driverOk);
  const spare = trucks.filter((t) => t.bags === 0).slice(0, 4);

  const items = lines.map((l) => ({
    cement: cements.find((c) => c.id === l.productId) ?? null,
    bags: Number(l.bags || 0),
    costPaise: parseRupeesToPaise(l.cost),
  }));
  const totalBags = items.reduce((sum, i) => sum + i.bags, 0);
  const sources = allSources || from.source === "Other" ? [...DEFAULT_PURCHASE_SOURCES] : [...shortSources(from.source), "More"];

  const hint = firstMissing([
    [!isValidVehicleNumber(number), "Enter the truck number"],
    [busy !== null, "Empty this truck first"],
    [!truck.driverName.trim(), "Enter the driver name"],
    [!isValidIndianMobile(normalizePhone(truck.driverPhone)), "Enter the driver mobile"],
    [items.some((i) => !i.cement), "Pick the cement"],
    [items.length === 2 && items[0].cement?.id === items[1].cement?.id, "Pick two different cements"],
    [items.some((i) => i.bags < 1), "Enter the bags"],
    [items.some((i) => i.costPaise === null || i.costPaise < 1), "Enter the cost of one bag"],
    [from.source === "Other" && !from.otherSource.trim(), "Enter where it came from"],
    [!invoiceNo.trim(), "Enter the invoice no."],
    [!invoiceDate, "Pick the invoice date"],
  ]);

  function typeNumber(value: string) {
    const next = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const match = trucks.find((t) => normalizeVehicleNumber(t.number) === next);
    setEditDriver(false);
    setTruck(match ? { number: next, driverName: match.driverName, driverPhone: match.driverPhone } : { ...truck, number: next });
  }
  function setLine(index: number, change: Partial<Line>) {
    setLines((now) => now.map((l, i) => (i === index ? { ...l, ...change } : l)));
  }
  function pickCement(productId: string) {
    if (picking === null) return;
    // A cement bought before brings its last cost; the bags typed so far stay.
    setLine(picking, { productId, cost: rupeesBoxText(defaults.costByProduct[productId]) });
    setPicking(null);
  }

  function save() {
    if (hint) return setError(hint);
    const first = items[0].cement!;
    const sent = { bags: totalBags, truck: number };
    run(
      (requestId) =>
        recordPurchase({
          brandId: first.brandId,
          channel: first.channel,
          typeId: first.typeId,
          gradeId: first.gradeId,
          place: NEW_TRUCK_PLACE,
          truck: { number, driverName: truck.driverName.trim(), driverPhone: normalizePhone(truck.driverPhone) },
          bags: items[0].bags,
          costPerBagPaise: items[0].costPaise ?? undefined,
          note: purchaseNote({ source: from.source, otherSource: from.otherSource, note: "" }),
          invoiceNo: invoiceNo.trim(),
          invoiceDate,
          shortBags: 0,
          burstBags: 0,
          items: items.map((i) => ({
            brandId: i.cement!.brandId,
            channel: i.cement!.channel,
            typeId: i.cement!.typeId,
            gradeId: i.cement!.gradeId,
            productId: i.cement!.id,
            bags: i.bags,
            costPerBagPaise: i.costPaise!,
            shortBags: 0,
            burstBags: 0,
          })),
          requestId,
        }),
      (res) => {
        if (!res.ok) return setError(res.error);
        setDone({ ...sent, trackingId: res.trackingId ?? "" });
        setTruck({ number: "", driverName: "", driverPhone: "" });
        setEditDriver(false);
        setLines((now) => [{ ...now[0], bags: "" }]);
        setInvoiceNo("");
        setInvoiceDate(today);
        window.scrollTo({ top: 0 });
        router.refresh();
      },
    );
  }

  if (cements.length === 0) {
    return <p className={cn(CARD, "text-sm")}>No cement in the catalogue yet. Ask the owner to add one.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {done && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-2xl bg-good-soft px-4 py-3 text-sm font-medium text-good-foreground">
          <span className="flex min-w-0 items-center gap-2">
            <CircleCheck aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {`Added ${done.bags.toLocaleString("en-IN")} bags on ${done.truck}`}
              {done.trackingId && <span className="font-normal">{` · ${done.trackingId}`}</span>}
            </span>
          </span>
          <Link href="/dispatch" className="shrink-0 font-semibold underline underline-offset-2">
            Send goods
          </Link>
        </div>
      )}

      <section className={CARD}>
        <h2 className={CAPTION}>1 · Truck</h2>
        {spare.length > 0 && !truck.number && (
          <div className="flex flex-wrap gap-2">
            {spare.map((t) => (
              <button key={t.number} type="button" onClick={() => typeNumber(t.number)} className={CHIP}>
                {t.number}
              </button>
            ))}
          </div>
        )}
        <Input
          aria-label="Truck number"
          placeholder="Truck number"
          value={truck.number}
          onChange={(e) => typeNumber(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={14}
          className="tabular text-base font-semibold"
        />
        {busy && <p className="text-sm font-medium text-risk-foreground">{busy}</p>}
        {known && driverOk && !editDriver && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{`${truck.driverName} · ${truck.driverPhone}`}</span>
            <button type="button" onClick={() => setEditDriver(true)} className={LINK}>
              Change
            </button>
          </div>
        )}
        {showDriverBoxes && (
          <div className="grid grid-cols-2 gap-2">
            <Input
              aria-label="Driver name"
              placeholder="Driver name"
              value={truck.driverName}
              onChange={(e) => setTruck({ ...truck, driverName: e.target.value })}
              autoComplete="off"
              maxLength={80}
            />
            <Input
              aria-label="Driver mobile"
              placeholder="Driver mobile"
              value={truck.driverPhone}
              onChange={(e) => setTruck({ ...truck, driverPhone: e.target.value })}
              type="tel"
              inputMode="numeric"
              autoComplete="off"
              maxLength={14}
            />
          </div>
        )}
      </section>

      <section className={CARD}>
        <h2 className={CAPTION}>2 · Cement on it</h2>
        {lines.map((line, index) => {
          const cement = items[index].cement;
          return (
            <div key={index} className={cn("flex flex-col gap-2", index > 0 && "border-t border-foreground/8 pt-3")}>
              <div className="flex items-center justify-between gap-3">
                {cement ? (
                  <CementTag label={cement.label} tone={cement.tone} className="py-1" />
                ) : (
                  <button type="button" onClick={() => setPicking(index)} className={cn(CHIP, "text-primary")}>
                    Pick cement
                  </button>
                )}
                <span className="flex shrink-0 items-center gap-3">
                  {cement && (
                    <button type="button" onClick={() => setPicking(index)} className={LINK}>
                      Change
                    </button>
                  )}
                  {index > 0 && (
                    <button
                      type="button"
                      aria-label="Remove second cement"
                      onClick={() => setLines((now) => now.slice(0, 1))}
                      className="flex size-11 items-center justify-center text-muted-foreground"
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  )}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Unit unit="bags">
                  <Input
                    aria-label={index === 0 ? "Bags" : "Bags of second cement"}
                    placeholder="Bags"
                    inputMode="numeric"
                    value={line.bags}
                    onChange={(e) => setLine(index, { bags: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                    className="tabular pr-12 text-base font-semibold"
                  />
                </Unit>
                <Unit unit="₹ a bag">
                  <Input
                    aria-label={index === 0 ? "Cost of one bag in rupees" : "Cost of one bag of second cement in rupees"}
                    placeholder="Cost"
                    inputMode="decimal"
                    value={line.cost}
                    onChange={(e) => setLine(index, { cost: e.target.value.replace(/[^\d.]/g, "").slice(0, 8) })}
                    className="tabular pr-16 text-base font-semibold"
                  />
                </Unit>
              </div>
            </div>
          );
        })}
        {lines.length === 1 && (
          <button
            type="button"
            onClick={() => {
              setLines((now) => [...now, blank("")]);
              setPicking(1);
            }}
            className={cn(LINK, "flex items-center gap-1.5 self-start")}
          >
            <Plus aria-hidden className="size-4" />
            Second cement
          </button>
        )}
      </section>

      <section className={CARD}>
        <h2 className={CAPTION}>3 · Bill</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Came from">
          {sources.map((s) =>
            s === "More" ? (
              <button key={s} type="button" onClick={() => setAllSources(true)} className={cn(CHIP, "text-primary")}>
                More
              </button>
            ) : (
              <button
                key={s}
                type="button"
                aria-pressed={from.source === s}
                onClick={() => setFrom({ source: s, otherSource: s === "Other" ? from.otherSource : "" })}
                className={cn(CHIP, from.source === s && CHIP_ON)}
              >
                {s}
              </button>
            ),
          )}
        </div>
        {from.source === "Other" && (
          <Input
            aria-label="Came from"
            placeholder="Came from"
            value={from.otherSource}
            onChange={(e) => setFrom({ source: "Other", otherSource: e.target.value })}
            maxLength={60}
          />
        )}
        <div className="grid grid-cols-2 gap-2">
          <Input
            aria-label="Invoice no."
            placeholder="Invoice no."
            value={invoiceNo}
            onChange={(e) => setInvoiceNo(e.target.value)}
            autoComplete="off"
            maxLength={60}
          />
          <Input aria-label="Invoice date" type="date" value={invoiceDate} max={today} onChange={(e) => setInvoiceDate(e.target.value)} />
        </div>
      </section>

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
            {purchaseButtonLabel(totalBags)}
          </Button>
        </div>
      </PinnedAction>

      <Sheet
        open={picking !== null}
        onOpenChange={(open) => {
          if (open) return;
          setPicking(null);
          // A second cement that was never picked is taken away again.
          setLines((now) => (now.length === 2 && !now[1].productId ? now.slice(0, 1) : now));
        }}
        title="Pick cement"
      >
        <div className="flex flex-col gap-2 pt-1">
          {cements.map((c) => {
            const taken = picking !== null && lines.some((l, i) => i !== picking && l.productId === c.id);
            return (
              <button
                key={c.id}
                type="button"
                disabled={taken}
                onClick={() => pickCement(c.id)}
                className="flex min-h-12 items-center rounded-2xl bg-card px-3 text-left ring-1 ring-foreground/10 disabled:opacity-50"
              >
                <CementTag label={c.label} tone={c.tone} className="py-1" />
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}

/** A box with its unit written inside on the right: "600 bags", "310 ₹ a bag". */
function Unit({ unit, children }: { unit: string; children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
        {unit}
      </span>
    </div>
  );
}
