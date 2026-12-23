"use client";

import { Camera, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { chipClass } from "@/components/app/chip";
import { FormHint } from "@/components/app/form-hint";
import { GroupCaption } from "@/components/app/group-caption";
import { PageHeader } from "@/components/app/page-header";
import { PinnedAction } from "@/components/app/pinned-action";
import { ReasonPicker } from "@/components/app/reason-picker";
import { Sheet } from "@/components/app/sheet";
import { TextLink } from "@/components/app/text-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { firstMissing } from "@/lib/form-rules";
import { formatDate, formatDayMonth } from "@/lib/datetime";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import { groupPickerRetailers, retailerMeta } from "@/lib/retailer-rules";
import { useFormError } from "@/lib/use-form-error";
import { useSubmit } from "@/lib/use-submit";
import {
  BAD_PROOF_IMAGE,
  checkOnlineDetails,
  checkReceivedOn,
  earliestReceivedOn,
  isSafeProofImage,
  MAX_PAYER_NAME,
  MAX_REASON,
  MAX_UTR,
  PAID_BY,
  PAID_BY_LABELS,
  paidByDetails,
  rupeeInputFor,
  STAFF_BACKDATE_DAYS,
  validateModeDetails,
  type PaidBy,
} from "@/lib/receipt-rules";
import { daysBetween, isDateKey, istStartOf } from "@/lib/report-range";
import { loadDues, saveReceipt } from "../actions";

type RetailerRow = { id: string; name: string; place: string; phone?: string | null; active: boolean; mine?: boolean };
type AccountRow = { id: string; label: string };

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1200;
        let width = img.width;
        let height = img.height;
        if (width > height && width > MAX_DIM) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else if (height > MAX_DIM) {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = reject;
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function ReceiptForm({
  retailers,
  initialRetailerId = null,
  accounts,
  admin,
  today,
  groupMine = false,
}: {
  retailers: RetailerRow[];
  /** From `?retailer=`, already checked against `retailers` on the server. */
  initialRetailerId?: string | null;
  /** Switched-on bank accounts an online payment can come into. */
  accounts: AccountRow[];
  /** Admin may pick an older day (with a reason); staff today or up to 2 days back. */
  admin: boolean;
  /** Today in India, "YYYY-MM-DD" (from the server). */
  today: string;
  /** A sales person's picker: "My shops", then "Other shops" (same as New order). */
  groupMine?: boolean;
}) {
  const router = useRouter();
  const [retailer, setRetailer] = useState<RetailerRow | null>(retailers.find((r) => r.id === initialRetailerId) ?? null);
  const [pickOpen, setPickOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [digits, setDigits] = useState("");
  const [paidBy, setPaidBy] = useState<PaidBy>("cash");
  const [utr, setUtr] = useState("");
  const [note, setNote] = useState("");
  // Picked for you when there is only one account.
  const [accountId, setAccountId] = useState<string | null>(accounts.length === 1 ? accounts[0].id : null);
  const [payer, setPayer] = useState("");
  const [chequeDate, setChequeDate] = useState(today);
  const [chequeBank, setChequeBank] = useState("");
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [receivedOn, setReceivedOn] = useState(today);
  const [dateOpen, setDateOpen] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [backdateCode, setBackdateCode] = useState<string | null>(null);
  const [backdateNote, setBackdateNote] = useState("");
  // What the picked shop owes right now (null until loaded).
  const [duesPaise, setDuesPaise] = useState<number | null>(null);
  // Goes away as soon as anything on the form is changed.
  const watched = [
    retailer?.id,
    digits,
    paidBy,
    utr,
    note,
    accountId,
    payer,
    chequeDate,
    chequeBank,
    proofImage,
    receivedOn,
    backdateCode,
    backdateNote,
  ];
  const { error, setError, clearError } = useFormError(watched);
  const [loading, start] = useTransition();
  const { pending: saving, run } = useSubmit();
  const pending = loading || saving;

  // Paise are allowed ("9023.45"); a point typed with nothing after it yet counts as whole rupees.
  const totalPaise = parseRupeesToPaise(digits.replace(/\.$/, "") || "0") ?? 0;
  // Paying more than the dues is fine: the rest stays with the shop as an advance.
  const advancePaise = duesPaise !== null && totalPaise > duesPaise ? totalPaise - Math.max(duesPaise, 0) : 0;

  const { mode, onlineMethod: method } = paidByDetails(paidBy);
  const online = mode === "online";
  const cheque = paidBy === "cheque";
  const onlineError = online ? checkOnlineDetails({ onlineMethod: method, bankAccountId: accountId, payerName: payer }) : null;
  const modeError = validateModeDetails(mode, { utr, method });
  // Admin going further back than staff may: a reason is required.
  const older = admin && isDateKey(receivedOn) && daysBetween(receivedOn, today) > STAFF_BACKDATE_DAYS;
  const date = checkReceivedOn(admin ? "admin" : null, receivedOn, today, { code: backdateCode, note: backdateNote });
  const hint = firstMissing([
    [!retailer, "Pick a shop"],
    [totalPaise <= 0, "Enter the amount"],
    [onlineError !== null, onlineError ?? ""],
    [modeError !== null, modeError ?? ""],
    [!date.ok, date.ok ? "" : date.error],
  ]);
  const canSave = hint === null && !pending;

  function pickRetailer(r: RetailerRow) {
    setRetailer(r);
    setPickOpen(false);
    setDuesPaise(null);
    clearError();
    start(async () => {
      const res = await loadDues(r.id);
      if (res.ok) setDuesPaise(res.duesPaise);
      else setError(res.error, [r.id, ...watched.slice(1)]);
    });
  }

  // A prefilled shop loads its dues once, as if it had just been picked.
  useEffect(() => {
    if (!initialRetailerId) return;
    start(async () => {
      const res = await loadDues(initialRetailerId);
      if (res.ok) setDuesPaise(res.duesPaise);
    });
    // Once on open: later picks load their own dues.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      if (isSafeProofImage(compressed)) setProofImage(compressed);
      else setError(BAD_PROOF_IMAGE);
    } catch {
      setError("Could not use that photo. Try another.");
    }
  }

  function submit() {
    if (!retailer) return;
    clearError();
    run(
      (requestId) =>
        saveReceipt({
          retailerId: retailer.id,
          mode,
          totalPaise,
          utr: online ? utr : "",
          note,
          receivedOn,
          onlineMethod: method,
          bankAccountId: online ? accountId : null,
          payerName: online ? payer : "",
          proofImage: proofImage ?? null,
          chequeDate: cheque ? chequeDate : null,
          chequeBank: cheque ? chequeBank : null,
          backdateReasonCode: older ? backdateCode : null,
          backdateNote: older ? backdateNote : "",
          requestId,
        }),
      (res) => {
        if (res.ok) router.push(`/receipts/${res.id}`);
        else setError(res.error);
      },
    );
  }

  const matches = retailers.filter((r) => `${r.name} ${r.place}`.toLowerCase().includes(search.trim().toLowerCase()));
  const groups = groupMine ? groupPickerRetailers(retailers, search) : null;
  const shopRow = (r: RetailerRow) => (
    <li key={r.id}>
      <button
        type="button"
        onClick={() => pickRetailer(r)}
        className="min-h-12 w-full rounded-xl bg-card p-3 text-left text-base font-medium shadow-card ring-1 ring-foreground/6"
      >
        {r.name}
        {retailerMeta(r) && <span className="text-muted-foreground"> · {retailerMeta(r)}</span>}
      </button>
    </li>
  );
  const linkClass = "min-h-12 self-start text-sm font-semibold text-primary underline underline-offset-4";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Collect payment" back="/receipts" />

      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          aria-label="Shop"
          onClick={() => setPickOpen(true)}
          className="flex min-h-14 items-center justify-between gap-2 rounded-2xl bg-card px-4 py-3 text-left text-base font-semibold shadow-card ring-1 ring-foreground/6"
        >
          {retailer ? (
            <span className="min-w-0 break-words">
              {retailerMeta(retailer) ? `${retailer.name} · ${retailerMeta(retailer)}` : retailer.name}
            </span>
          ) : (
            <span className="text-muted-foreground">Pick shop</span>
          )}
          <ChevronDown className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
        {retailer && duesPaise !== null && (
          <p className="tabular px-1 text-sm text-muted-foreground">
            {duesPaise > 0 ? `Owes ${formatINR(duesPaise, { hidePaise: true })}` : "Nothing due"}
          </p>
        )}
      </div>
      <Sheet open={pickOpen} onOpenChange={setPickOpen} title="Shop">
        <Input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="mb-3" />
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
            {matches.map(shopRow)}
            {matches.length === 0 && <li className="py-6 text-center text-muted-foreground">No match</li>}
          </ul>
        )}
      </Sheet>

      <section className="flex flex-col gap-2">
        <Label htmlFor="receipt-amount">Amount</Label>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-muted-foreground" aria-hidden>
            ₹
          </span>
          <Input
            id="receipt-amount"
            type="text"
            inputMode="decimal"
            placeholder="0"
            value={digits}
            onChange={(e) => {
              const val = e.target.value.replace(/[^0-9.]/g, "");
              const parts = val.split(".");
              if (parts.length > 2) return;
              if (parts[1] && parts[1].length > 2) return;
              setDigits(val);
            }}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="tabular h-16 pl-10 text-2xl font-bold"
          />
        </div>
        {duesPaise !== null && duesPaise > 0 && totalPaise !== duesPaise && (
          <button type="button" className={chipClass(false, "self-start")} onClick={() => setDigits(rupeeInputFor(duesPaise))}>
            Full {formatINR(duesPaise, { hidePaise: true })}
          </button>
        )}
        {advancePaise > 0 && (
          <p className="text-sm text-muted-foreground">
            {formatINR(advancePaise, { hidePaise: true })} more than the shop owes. It stays as advance.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <Label id="paid-by-label">Paid by</Label>
        <div role="radiogroup" aria-labelledby="paid-by-label" className="flex flex-wrap gap-2">
          {PAID_BY.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={paidBy === p}
              className={chipClass(paidBy === p)}
              onClick={() => setPaidBy(p)}
            >
              {PAID_BY_LABELS[p]}
            </button>
          ))}
        </div>

        {online && (
          <>
            {accounts.length === 0 ? (
              <div className="flex min-h-12 items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">No bank account added yet</span>
                {admin && (
                  <TextLink href="/bank-accounts" strong>
                    Add
                  </TextLink>
                )}
              </div>
            ) : (
              accounts.length > 1 && (
                <div className="flex flex-col gap-2">
                  <Label id="account-label">Into which account</Label>
                  <div role="radiogroup" aria-labelledby="account-label" className="flex flex-wrap gap-2">
                    {accounts.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        role="radio"
                        aria-checked={accountId === a.id}
                        className={chipClass(accountId === a.id)}
                        onClick={() => setAccountId(a.id)}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="utr">{cheque ? "Cheque no." : "Bank reference no."}</Label>
              <Input
                id="utr"
                inputMode={cheque ? "numeric" : "text"}
                value={utr}
                maxLength={MAX_UTR}
                autoComplete="off"
                onChange={(e) => setUtr(e.target.value)}
              />
            </div>
            {cheque && (
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="cheque-date">Cheque date</Label>
                  <Input id="cheque-date" type="date" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="cheque-bank">Cheque&apos;s bank</Label>
                  <Input
                    id="cheque-bank"
                    placeholder="SBI"
                    value={chequeBank}
                    maxLength={80}
                    autoComplete="off"
                    onChange={(e) => setChequeBank(e.target.value)}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="flex flex-col gap-2">
        {dateOpen ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="received-on">Received on</Label>
            <Input
              id="received-on"
              type="date"
              value={receivedOn}
              max={today}
              min={admin ? undefined : earliestReceivedOn(today)}
              onChange={(e) => setReceivedOn(e.target.value)}
            />
          </div>
        ) : (
          <p className="flex min-h-12 items-center gap-2 text-sm text-muted-foreground">
            <span>
              {isDateKey(receivedOn)
                ? receivedOn === today
                  ? `Today, ${formatDayMonth(istStartOf(receivedOn))}`
                  : `Received ${formatDate(istStartOf(receivedOn))}`
                : "Pick the date"}
            </span>
            <button type="button" className="min-h-12 font-semibold text-primary underline underline-offset-4" onClick={() => setDateOpen(true)}>
              Change
            </button>
          </p>
        )}
        {older && (
          <div className="animate-in-up flex flex-col gap-2">
            <Label>Why the older date?</Label>
            <ReasonPicker
              action="backdate"
              label="Why the older date?"
              code={backdateCode}
              onCodeChange={setBackdateCode}
              note={backdateNote}
              onNoteChange={setBackdateNote}
              showHint={false}
            />
          </div>
        )}

        {extraOpen ? (
          <div className="animate-in-up flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="note">Note</Label>
              <Input id="note" value={note} maxLength={MAX_REASON} onChange={(e) => setNote(e.target.value)} />
            </div>
            {online && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="payer">Who paid, if not the shop owner</Label>
                <Input id="payer" value={payer} maxLength={MAX_PAYER_NAME} autoComplete="off" onChange={(e) => setPayer(e.target.value)} />
              </div>
            )}
            {proofImage ? (
              <div className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card ring-1 ring-foreground/6">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={proofImage} alt="Photo of the payment" className="size-16 rounded-xl object-cover ring-1 ring-border" />
                <span className="flex-1 text-sm font-semibold">Photo added</span>
                <button type="button" onClick={() => setProofImage(null)} className="min-h-12 text-sm font-semibold text-destructive underline underline-offset-4">
                  Remove
                </button>
              </div>
            ) : (
              <label
                htmlFor="proof-image-input"
                className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-muted-foreground/25 px-4 text-sm font-medium text-muted-foreground"
              >
                <Camera className="size-5 shrink-0" aria-hidden />
                <span>{cheque ? "Add cheque photo" : online ? "Add payment screenshot" : "Add photo"}</span>
                <input id="proof-image-input" type="file" accept="image/*" className="sr-only" onChange={handleFileSelect} />
              </label>
            )}
          </div>
        ) : (
          <button type="button" className={linkClass} onClick={() => setExtraOpen(true)}>
            Add note or photo
          </button>
        )}
      </section>

      <PinnedAction>
        {error ? <p role="alert" className="mb-2 text-center text-sm font-medium text-destructive">{error}</p> : <FormHint>{hint}</FormHint>}
        <Button type="button" size="lg" disabled={!canSave} onClick={submit}>
          {saving
            ? "Saving…"
            : totalPaise > 0
              ? `Save ${formatINR(totalPaise, { hidePaise: true })} · ${PAID_BY_LABELS[paidBy]}`
              : "Save payment"}
        </Button>
      </PinnedAction>
    </div>
  );
}
