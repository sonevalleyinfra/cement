"use client";

import { ChevronDown, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { chipClass } from "@/components/app/chip";
import { FormHint } from "@/components/app/form-hint";
import { GroupCaption } from "@/components/app/group-caption";
import { MoreDetails } from "@/components/app/more-details";
import { PageHeader } from "@/components/app/page-header";
import { PinnedAction } from "@/components/app/pinned-action";
import { RateField } from "@/components/app/rate-field";
import { RateHints, StockHintLine } from "@/components/app/rate-hints";
import { SelectField } from "@/components/app/select-field";
import { Sheet } from "@/components/app/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cleanBagsText, NOT_WHOLE_BAGS, readBags } from "@/lib/bags-input";
import { productGroups } from "@/lib/catalogue-rules";
import { firstMissing } from "@/lib/form-rules";
import {
  addDaysToKey,
  DELIVER_TO,
  DELIVER_TO_LABELS,
  MAX_ORDER_NOTE,
  MAX_RECEIVER_NAME,
  MAX_REQUIRED_BY_DAYS,
  MAX_SITE_ADDRESS,
  ORDER_SOURCE_LABELS,
  STAFF_ORDER_SOURCES,
  type DeliverTo,
} from "@/lib/order-delivery-rules";
import { orderSumText } from "@/lib/order-rules";
import { checkRateInput } from "@/lib/rate-rules";
import { groupPickerRetailers } from "@/lib/retailer-rules";
import { useFormError } from "@/lib/use-form-error";
import { useSubmit } from "@/lib/use-submit";
import { placeOrder } from "../actions";
import { getOrderHints, type OrderHints } from "../hints-actions";

type Retailer = {
  id: string;
  name: string;
  place: string;
  phone?: string | null;
  address?: string | null;
  pincode?: string | null;
  mine?: boolean;
};
type Product = { id: string; name: string; channel: string; brand: string };

/** Equal-width chips, 2 per row, where exactly one is picked (Source, Deliver to). */
function ChipChoice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label id={id}>{label}</Label>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={chipClass(o.value === value, "w-full")}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
    </div>
  );
}

export function NewOrderForm({
  retailers,
  products,
  fixedRetailerId,
  initialRetailerId = null,
  askRate,
  defaultSource,
  todayKey,
  groupMine = false,
}: {
  retailers: Retailer[];
  products: Product[];
  fixedRetailerId: string | null;
  /** From `?retailer=`, already checked against `retailers` on the server. */
  initialRetailerId?: string | null;
  /** Staff type the rate per bag; a retailer never sees it. */
  askRate: boolean;
  /** Staff: the Source chip picked first (by role). Null for a shop's own login (always "Shop app"). */
  defaultSource: string | null;
  /** Today in India ("YYYY-MM-DD"): the first day "Needed by" allows. */
  todayKey: string;
  /** A sales person's picker: "My retailers", then "Other retailers". */
  groupMine?: boolean;
}) {
  const router = useRouter();
  const [retailerId, setRetailerId] = useState<string | null>(fixedRetailerId ?? initialRetailerId);
  const [productId, setProductId] = useState<string | null>(null);
  const [bags, setBags] = useState("");
  const [rate, setRate] = useState("");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [source, setSource] = useState(defaultSource ?? "");
  const [deliverTo, setDeliverTo] = useState<DeliverTo>("shop");
  const [siteAddress, setSiteAddress] = useState("");
  const [receiverName, setReceiverName] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [requiredBy, setRequiredBy] = useState("");
  const [shopNote, setShopNote] = useState("");
  const [staffNote, setStaffNote] = useState("");
  // The error goes away as soon as any field is changed.
  const { error, setError, clearError } = useFormError([
    retailerId,
    productId,
    bags,
    rate,
    source,
    deliverTo,
    siteAddress,
    receiverName,
    receiverPhone,
    requiredBy,
    shopNote,
    staffNote,
  ]);
  const staff = defaultSource !== null;
  const { pending, run } = useSubmit();
  // Staff only: the shop's last rate, this week's range and the stock, for the picked shop and product.
  const [hints, setHints] = useState<{ key: string; data: OrderHints | null } | null>(null);
  const hintKey = `${retailerId ?? ""}:${productId ?? ""}`;

  useEffect(() => {
    if (!askRate || !productId) return;
    let stale = false;
    getOrderHints({ retailerId, productId })
      .then((data) => {
        if (!stale) setHints({ key: `${retailerId ?? ""}:${productId}`, data });
      })
      .catch(() => {
        if (!stale) setHints({ key: `${retailerId ?? ""}:${productId}`, data: null });
      });
    return () => {
      stale = true;
    };
  }, [askRate, retailerId, productId]);
  // Hints for another shop or product are never shown while the new ones load.
  const current = hints?.key === hintKey ? hints.data : null;

  const retailer = retailers.find((r) => r.id === retailerId);
  const q = search.trim().toLowerCase();
  const shown = q
    ? retailers.filter((r) => `${r.name} ${r.place}`.toLowerCase().includes(q))
    : retailers;
  const groups = groupMine ? groupPickerRetailers(retailers, search) : null;

  const shopRow = (r: Retailer) => (
    <li key={r.id}>
      <button
        type="button"
        onClick={() => {
          setRetailerId(r.id);
          setOpen(false);
          setSearch("");
        }}
        className="flex min-h-12 w-full flex-col items-start rounded-2xl bg-card px-4 py-2.5 text-left shadow-card ring-1 ring-foreground/6"
      >
        <span className="font-semibold">{r.name}</span>
        {r.place && <span className="text-xs text-muted-foreground">{r.place}</span>}
      </button>
    </li>
  );

  const site = deliverTo === "site";
  // "10.5" is refused, never read as 105 (bags-input.ts).
  const bagCount = readBags(bags) ?? 0;
  const hint = firstMissing([
    [!retailerId, "Pick a shop"],
    [!productId, "Pick the cement"],
    [readBags(bags) === null, NOT_WHOLE_BAGS],
    [bagCount <= 0, "Enter the bags"],
    [site && !siteAddress.trim(), "Enter the site address"],
    [site && !receiverPhone.trim(), "Enter the receiver's phone"],
  ]);

  // "25 bags × ₹350 = ₹8,750" above the button, to catch a typing slip before the order is placed.
  const typedRate = askRate ? checkRateInput(rate) : null;
  const sum = typedRate?.ok ? orderSumText(bagCount, typedRate.paise) : null;

  function submit() {
    clearError();
    run(
      (requestId) =>
        placeOrder({
          retailerId,
          productId,
          bags: bagCount,
          rateRupees: askRate ? rate : undefined,
          deliverTo,
          siteAddress: site ? siteAddress : "",
          receiverName,
          receiverPhone,
          requiredBy,
          source: staff ? source : undefined,
          shopNote,
          staffNote: staff ? staffNote : undefined,
          requestId,
        }),
      (res) => {
        if (res.ok) router.push("/orders?placed=1");
        else setError(res.error);
      },
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="New order" back="/orders" />

      {fixedRetailerId ? (
        <div className="rounded-2xl bg-card p-4 text-base font-semibold shadow-card ring-1 ring-foreground/6">
          {retailer?.name}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Label>Shop</Label>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex h-14 items-center justify-between gap-2 rounded-2xl bg-card px-4 text-left text-base font-semibold shadow-card ring-1 ring-foreground/6"
          >
            {retailer ? retailer.name : <span className="text-muted-foreground">Pick shop</span>}
            <ChevronDown className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <SelectField label="Cement" value={productId ?? ""} onChange={setProductId} groups={productGroups(products)} placeholder="Pick cement" />
        {askRate && productId && <StockHintLine stockBags={current?.stockBags ?? null} bags={bagCount} />}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="order-bags" className="text-sm font-semibold">Bags</Label>
        <Input
          id="order-bags"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="Enter number of bags"
          value={bags}
          onChange={(e) => setBags(cleanBagsText(e.target.value))}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="h-12 text-lg font-semibold"
        />
      </div>

      {askRate && (
        <RateField value={rate} onChange={setRate} placeholder="Leave empty if not decided">
          {productId && <RateHints hint={current?.rate ?? null} rateText={rate} />}
        </RateField>
      )}

      {/* Most orders need only the four fields above (owner decision, 18 Nov 2026). */}
      <MoreDetails>
      <ChipChoice
        label="Deliver to"
        options={DELIVER_TO.map((v) => ({ value: v, label: DELIVER_TO_LABELS[v] }))}
        value={deliverTo}
        onChange={setDeliverTo}
      />
      {!site && retailer && (
        <div className="flex items-start gap-2 rounded-2xl bg-muted/50 p-4 text-xs text-muted-foreground ring-1 ring-foreground/6">
          <MapPin className="size-4 shrink-0 text-primary mt-0.5" aria-hidden />
          <div className="min-w-0">
            <span className="font-semibold text-foreground">Delivery to Shop: </span>
            {[retailer.address, retailer.place, retailer.pincode].filter(Boolean).join(", ") || "Shop address not set"}
          </div>
        </div>
      )}
      {site && (
        <div className="animate-in-up flex flex-col gap-4">
          <Field label="Site address">
            {(id) => (
              <Input
                id={id}
                value={siteAddress}
                onChange={(e) => setSiteAddress(e.target.value)}
                maxLength={MAX_SITE_ADDRESS}
                autoComplete="off"
              />
            )}
          </Field>
          <Field label="Receiver name (optional)">
            {(id) => (
              <Input
                id={id}
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                maxLength={MAX_RECEIVER_NAME}
                autoComplete="off"
              />
            )}
          </Field>
          <Field label="Receiver phone">
            {(id) => (
              <Input
                id={id}
                type="tel"
                inputMode="numeric"
                value={receiverPhone}
                onChange={(e) => setReceiverPhone(e.target.value)}
                maxLength={16}
                autoComplete="off"
              />
            )}
          </Field>
        </div>
      )}

      <Field label="Needed by (optional)">
        {(id) => (
          <Input
            id={id}
            type="date"
            value={requiredBy}
            min={todayKey}
            max={addDaysToKey(todayKey, MAX_REQUIRED_BY_DAYS)}
            onChange={(e) => setRequiredBy(e.target.value)}
          />
        )}
      </Field>

      {staff && (
        <ChipChoice
          label="How the order came"
          options={STAFF_ORDER_SOURCES.map((v) => ({ value: v, label: ORDER_SOURCE_LABELS[v] }))}
          value={source}
          onChange={setSource}
        />
      )}

      <Field label={staff ? "Note for shop (optional)" : "Note (optional)"}>
        {(id) => (
          <Input
            id={id}
            value={shopNote}
            onChange={(e) => setShopNote(e.target.value)}
            maxLength={MAX_ORDER_NOTE}
            autoComplete="off"
          />
        )}
      </Field>
      {staff && (
        <Field label="Staff note (optional)">
          {(id) => (
            <Input
              id={id}
              value={staffNote}
              onChange={(e) => setStaffNote(e.target.value)}
              maxLength={MAX_ORDER_NOTE}
              autoComplete="off"
            />
          )}
        </Field>
      )}

      </MoreDetails>

      <PinnedAction>
        {error ? <p role="alert" className="mb-2 text-center text-sm font-medium text-destructive">{error}</p> : <FormHint>{hint ?? sum}</FormHint>}
        <Button onClick={submit} disabled={pending || hint !== null}>
          Place order
        </Button>
      </PinnedAction>

      <Sheet open={open} onOpenChange={setOpen} title="Shop">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search"
          autoComplete="off"
          className="mb-3"
        />
        {groups ? (
          <div className="flex flex-col gap-6">
            {[
              { label: "My shops", rows: groups.mine },
              { label: "Other shops", rows: groups.other },
            ]
              .filter((g) => g.rows.length > 0)
              .map((g) => (
                <section key={g.label} className="flex flex-col gap-2">
                  <GroupCaption as="h3" label={g.label} />
                  <ul className="flex flex-col gap-2">{g.rows.map(shopRow)}</ul>
                </section>
              ))}
            {groups.mine.length + groups.other.length === 0 && <p className="py-6 text-center text-muted-foreground">No match</p>}
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map(shopRow)}
            {shown.length === 0 && <li className="py-6 text-center text-muted-foreground">No match</li>}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
