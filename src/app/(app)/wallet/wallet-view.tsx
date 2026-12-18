"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { ConfirmStep } from "@/components/app/confirm-step";
import { FormHint } from "@/components/app/form-hint";
import { ListCard } from "@/components/app/list-card";
import { PageHeader } from "@/components/app/page-header";
import { Sheet } from "@/components/app/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { firstMissing } from "@/lib/form-rules";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import { stagger } from "@/lib/motion";
import { MAX_REASON } from "@/lib/receipt-rules";
import { useFormError } from "@/lib/use-form-error";
import { useSubmit } from "@/lib/use-submit";
import { cashFromStaffSummary, fromShopsText, planNotReceived, shopCountText, stillHeldPaise } from "@/lib/wallet-rules";
import { answerHandover, requestHandover } from "./actions";

type Mine = { balancePaise: number; pendingPaise: number; availablePaise: number };
type HeldRetailer = { retailerId: string | null; retailerName: string; amountPaise: number; receiptCount: number };
type Holder = { id: string; name: string; balancePaise: number; pendingPaise: number; byRetailer: HeldRetailer[] };
type Request = { id: string; collector: string; amountPaise: number; own: boolean; day: string; note?: string; fromRetailers?: HeldRetailer[] };
type Collection = { id: string; receiptNo: number; amountPaise: number; retailerName: string; createdAt: Date };

const rupees = (paise: number) => (paise / 100).toFixed(2);
const money = (paise: number) => formatINR(paise, { hidePaise: true });

export function WalletView({
  mine,
  holders,
  requests,
  collections = [],
  isAccounts,
  back = "/more",
}: {
  mine: Mine;
  holders: Holder[];
  requests: Request[];
  collections?: Collection[];
  isAccounts: boolean;
  /** Where the back arrow goes: Home for a role that opens this from Home. */
  back?: string;
}) {
  const router = useRouter();
  const [handOpen, setHandOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [recipientName, setRecipientName] = useState("");
  // The handover request accounts are answering (null = sheet closed).
  const [answering, setAnswering] = useState<Request | null>(null);
  // The handover whose "Received" was tapped: asked once more, since it cannot be undone (beta test, Dec 2026).
  const [receiving, setReceiving] = useState<string | null>(null);
  const [received, setReceived] = useState("0");
  const [reason, setReason] = useState("");
  // Handing cash over asks "are you sure?" first (confirming = that question is on screen).
  const [confirming, setConfirming] = useState(false);
  const { error, setError, clearError } = useFormError([handOpen, amount, recipientName, answering?.id, received, reason]);
  const [pending, start] = useTransition();
  const handover = useSubmit();

  const handoverPaise = parseRupeesToPaise(amount);
  const handoverHint = firstMissing([
    [handoverPaise === null || handoverPaise <= 0, "Enter the amount"],
    // Said before the tap, not after the confirm step (the server refuses it too).
    [handoverPaise !== null && handoverPaise > mine.availablePaise, `You hold ${formatINR(mine.availablePaise, { hidePaise: true })}`],
  ]);
  // The "Not received" sheet: how much really came (0 = none), and why.
  const notReceived = planNotReceived(received.trim() === "" ? 0 : parseRupeesToPaise(received), reason, answering?.amountPaise ?? 0);
  const summary = cashFromStaffSummary(holders, requests);
  const stillHolding = holders.filter((h) => stillHeldPaise(h) > 0);
  // Accounts only see their own cash card when they hold cash themselves.
  const showMine = !isAccounts || mine.balancePaise > 0 || mine.pendingPaise > 0;

  function handOver() {
    if (handoverPaise === null || handoverPaise <= 0) return;
    clearError();
    handover.run(
      (requestId) => requestHandover({ amountPaise: handoverPaise, recipientName, requestId }),
      (res) => {
        if (res.ok) {
          clearError();
          setConfirming(false);
          setHandOpen(false);
          setAmount("");
          setRecipientName("");
          router.refresh();
        } else {
          // Back to the amount, with what went wrong.
          setConfirming(false);
          setError(res.error);
        }
      },
    );
  }

  /** "Received" on the card, then "Received" again on the question: the full amount. */
  function receiveAll(r: Request) {
    clearError();
    start(async () => {
      const res = await answerHandover(r.id, { action: "confirm", amountPaise: r.amountPaise });
      setReceiving(null);
      if (res.ok) clearError();
      else setError(res.error);
      router.refresh();
    });
  }

  /** The "Not received" sheet: nothing came (with a reason), or only a part did. */
  function saveNotReceived() {
    if (!answering || !notReceived.ok) return;
    clearError();
    start(async () => {
      const res = await answerHandover(answering.id, notReceived.answer);
      if (res.ok) {
        clearError();
        setAnswering(null);
        router.refresh();
      } else setError(res.error);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={isAccounts ? "Cash from staff" : "Cash"} back={back} />
      {showMine && (
      <ListCard
        index={0}
        title="My cash held"
        top={
          mine.pendingPaise > 0 ? (
            <span className="text-xs text-muted-foreground">{formatINR(mine.pendingPaise, { hidePaise: true })} waiting for accounts</span>
          ) : undefined
        }
        bottom={
          <>
            <span className="tabular text-2xl font-bold">{formatINR(mine.balancePaise, { hidePaise: true })}</span>
            <Button
              variant="outline"
              disabled={mine.availablePaise <= 0}
              onClick={() => {
                clearError();
                setConfirming(false);
                setAmount(rupees(mine.availablePaise));
                setRecipientName("");
                setHandOpen(true);
              }}
            >
              Hand over
            </Button>
          </>
        }
      />
      )}

      {showMine && collections && collections.length > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground">Cash from shops</h3>
            <span className="text-xs text-muted-foreground">{collections.length} recent</span>
          </div>
          <ul className="flex flex-col gap-2 divide-y divide-border/30">
            {collections.map((c) => (
              <li key={c.id} className="flex items-center justify-between pt-2 first:pt-0">
                <div>
                  <span className="text-sm font-semibold text-foreground">{c.retailerName}</span>
                  <span className="block text-[11px] text-muted-foreground">Receipt #{c.receiptNo}</span>
                </div>
                <span className="tabular text-sm font-bold text-emerald-600">
                  {money(c.amountPaise)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isAccounts && (
        <>
          {requests.length > 0 && (
            <section className="flex flex-col gap-3" aria-label="Cash to receive">
              <h2 className="tabular px-1 text-sm font-semibold text-amber-700">
                To receive · {summary.toReceiveCount} · {money(summary.toReceivePaise)}
              </h2>
              {requests.map((r, i) => (
                <div
                  key={r.id}
                  className="animate-in-up flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/6"
                  style={stagger(i)}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-base font-semibold">{r.collector}</span>
                    <span className="tabular shrink-0 text-lg font-bold">{money(r.amountPaise)}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
                    <span className="min-w-0">{fromShopsText(r.fromRetailers ?? [])}</span>
                    <span className="shrink-0">{r.day}</span>
                  </div>
                  {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}
                  {r.own ? (
                    <p className="text-sm text-muted-foreground">Another person receives yours</p>
                  ) : receiving === r.id ? (
                    <ConfirmStep
                      question={`Received ${money(r.amountPaise)} from ${r.collector}?`}
                      confirmLabel="Received"
                      onBack={() => setReceiving(null)}
                      onConfirm={() => receiveAll(r)}
                      pending={pending}
                    />
                  ) : (
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        disabled={pending}
                        onClick={() => {
                          clearError();
                          setReceived("0");
                          setReason("");
                          setAnswering(r);
                        }}
                      >
                        Not received
                      </Button>
                      <Button
                        disabled={pending}
                        onClick={() => {
                          clearError();
                          setReceiving(r.id);
                        }}
                      >
                        Received
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {error && answering === null && !handOpen && <p className="text-sm text-destructive" role="alert">{error}</p>}
            </section>
          )}
          {stillHolding.length > 0 && (
            <section className="flex flex-col gap-3" aria-label="Cash still with staff">
              <h2 className="tabular px-1 text-sm font-semibold text-muted-foreground">
                Still with staff · {money(summary.withStaffPaise)}
              </h2>
              <ul className="animate-in-up divide-y divide-foreground/6 overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/6">
                {stillHolding.map((h) => (
                  <li key={h.id}>
                    <details className="group">
                      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-base font-semibold">{h.name}</span>
                          <span className="text-xs font-medium text-muted-foreground">{shopCountText(h.byRetailer.length)}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="tabular text-lg font-bold">{money(stillHeldPaise(h))}</span>
                          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                        </span>
                      </summary>
                      <ul className="flex flex-col gap-1 px-4 pb-3">
                        {h.byRetailer.map((b) => (
                          <li key={b.retailerId ?? b.retailerName} className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 text-muted-foreground">{b.retailerName}</span>
                            <span className="tabular font-semibold">{money(b.amountPaise)}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {requests.length === 0 && stillHolding.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">No cash with staff</p>
          )}
        </>
      )}

      <Sheet open={handOpen} onOpenChange={setHandOpen} title="Hand over cash">
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            <span className="tabular">{money(mine.availablePaise)}</span> available
          </p>
          {confirming && handoverPaise !== null ? (
            <ConfirmStep
              question={`Hand over ${money(handoverPaise)} to the office?`}
              confirmLabel="Hand over"
              onBack={() => setConfirming(false)}
              onConfirm={handOver}
              pending={handover.pending}
            />
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="handover">Amount (₹)</Label>
                <Input id="handover" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="recipient">Handed over to (Office Person Name)</Label>
                <Input
                  id="recipient"
                  placeholder="e.g. Ramesh (Cashier / Office staff)"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  maxLength={100}
                />
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div>
                <FormHint>{handoverHint}</FormHint>
                <Button className="w-full" disabled={handoverHint !== null} onClick={() => setConfirming(true)}>
                  Hand over
                </Button>
              </div>
            </>
          )}
        </div>
      </Sheet>

      <Sheet open={answering !== null} onOpenChange={(o) => !o && setAnswering(null)} title="Not received">
        <div className="flex flex-col gap-3">
          {answering && (
            <p className="text-sm text-muted-foreground">
              {answering.collector} is handing over <span className="tabular">{money(answering.amountPaise)}</span>
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="received">How much did you get? (₹)</Label>
            <Input id="received" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="reject-reason">Reason</Label>
            <Input id="reject-reason" maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div>
            <FormHint>{notReceived.ok ? null : notReceived.hint}</FormHint>
            <Button
              className="w-full"
              variant={notReceived.ok && notReceived.answer.action === "confirm" ? "default" : "destructive"}
              disabled={pending || !notReceived.ok}
              onClick={saveNotReceived}
            >
              {pending ? "Saving…" : notReceived.ok ? notReceived.label : "Not received"}
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
