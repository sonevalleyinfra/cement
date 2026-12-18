"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FormHint } from "@/components/app/form-hint";
import { PageHeader } from "@/components/app/page-header";
import { PinnedAction } from "@/components/app/pinned-action";
import { ReasonPicker } from "@/components/app/reason-picker";
import { Button } from "@/components/ui/button";
import { approvalFacts, approvalVerdict, nextInQueue, queueIndex, verdictExtras, type Tone } from "@/lib/approval-view-rules";
import type { CreditAssessment } from "@/lib/credit-check-rules";
import { formatINR } from "@/lib/money";
import { orderTotalPaise } from "@/lib/order-rules";
import { deviationText, rateDeviation, type RateHint } from "@/lib/rate-hint-rules";
import { reasonHint } from "@/lib/reason-codes";
import { useFormError } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";
import { bagsText } from "@/lib/words";
import { decideOrder } from "../orders/actions";

export type QueueItem = {
  id: string;
  retailer: string;
  product: string;
  bags: number;
  ratePaise: number;
  staffNote: string;
  /** "Demo Sales · 16 Dec": who placed it and when. */
  placedLine: string;
  /** The credit check as the page saw it (null = it could not be read: approving needs a reason). The server checks again. */
  credit: CreditAssessment | null;
  /** The shop's last rate for the product (warns only, never blocks). */
  hint: RateHint | null;
};

const money = (p: number) => formatINR(p, { hidePaise: true });

const VERDICT: Record<Tone, string> = {
  safe: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  caution: "bg-caution-soft text-caution-foreground ring-caution/30",
  risk: "bg-risk-soft text-risk-foreground ring-risk/30",
};

/** One order at a time, in the middle of the screen: decide it, or skip to the next. */
export function ApprovalQueue({ items, back }: { items: QueueItem[]; back: string }) {
  const [index, setIndex] = useState(0);
  // What the last tap did ("Approved · Kumar Cement Store"), shown until the next one.
  const [done, setDone] = useState<string | null>(null);
  const at = queueIndex(index, items.length);
  const order = items[at];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Approve orders"
        back={back}
        action={<span className="tabular text-sm font-semibold text-muted-foreground">{at + 1} of {items.length}</span>}
      />
      {done && (
        <p role="status" className="animate-in-up flex items-center justify-center gap-2 text-sm font-semibold text-emerald-700">
          <CircleCheck className="size-4" aria-hidden />
          {done}
        </p>
      )}
      <OrderToDecide
        key={order.id}
        order={order}
        onDecided={(text) => setDone(text)}
        onSkip={items.length > 1 ? () => { setDone(null); setIndex(nextInQueue(at, items.length)); } : null}
      />
    </div>
  );
}

function OrderToDecide({
  order,
  onDecided,
  onSkip,
}: {
  order: QueueItem;
  onDecided: (text: string) => void;
  onSkip: (() => void) | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "reject" | "override">("idle");
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [overCode, setOverCode] = useState<string | null>(null);
  const [overNote, setOverNote] = useState("");
  const { error, setError, clearError } = useFormError([code, note, overCode, overNote]);
  const [pending, start] = useTransition();
  const reasonRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step !== "idle") reasonRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [step]);
  const { credit, hint } = order;
  const verdict = approvalVerdict(credit);
  const extras = verdictExtras(credit);
  const facts = approvalFacts(credit, hint);
  const dev = rateDeviation(order.ratePaise, hint?.last?.ratePaise ?? null);
  const red = credit === null || credit.needsOverride;
  const missing = step === "reject" ? reasonHint("reject", code, note) : reasonHint("override", overCode, overNote);

  function decide(decision: "approved" | "rejected") {
    clearError();
    start(async () => {
      const override = decision === "approved" && step === "override" ? { code: overCode ?? "", note: overNote } : null;
      const res = await decideOrder(order.id, decision, code, note, order.ratePaise, override);
      if (res.ok) onDecided(`${decision === "approved" ? "Approved" : "Rejected"} · ${order.retailer}`);
      else {
        setError(res.error);
        // The server found the check red (e.g. another approval just went through): ask for a reason.
        if ("needsOverride" in res && res.needsOverride) setStep("override");
      }
      // Also after an error: a changed rate or new dues show at once.
      router.refresh();
    });
  }

  const back = () => {
    clearError();
    setStep("idle");
  };

  return (
    <>
      <section className="animate-in-up flex flex-col items-center gap-1 text-center">
        <Link href={`/orders/${order.id}`} className="flex min-h-12 items-center text-xl font-semibold underline-offset-4 hover:underline">
          {order.retailer}
        </Link>
        <div className="tabular text-4xl font-bold">{money(orderTotalPaise(order.bags, order.ratePaise))}</div>
        <p className="tabular text-sm text-muted-foreground">
          {bagsText(order.bags)} · {order.product} at {money(order.ratePaise)}
        </p>
        <p className="text-sm text-muted-foreground">{order.placedLine}</p>
        <p className={cn("mt-3 inline-flex min-h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1", VERDICT[verdict.tone])}>
          {verdict.tone === "safe" ? <CircleCheck className="size-4" aria-hidden /> : <CircleAlert className="size-4" aria-hidden />}
          {verdict.text}
        </p>
        {extras.map((line) => (
          <p key={line} className="text-sm font-medium text-risk-foreground">{line}</p>
        ))}
        {dev && <p className="text-sm font-medium text-caution-foreground">Rate is {deviationText(dev)}</p>}
      </section>

      <dl className="grid grid-cols-2 overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/6">
        {facts.map((f, i) => (
          <div
            key={f.label}
            className={cn(
              "flex flex-col items-center gap-0.5 px-3 py-3 text-center",
              i % 2 === 0 && "border-r border-foreground/6",
              i < facts.length - 2 && "border-b border-foreground/6",
            )}
          >
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className={cn("tabular text-base font-semibold", f.tone === "risk" && "text-risk-foreground")}>{f.value}</dd>
          </div>
        ))}
      </dl>

      {order.staffNote && (
        <p className="text-center text-sm">
          <span className="text-muted-foreground">Staff note · </span>
          {order.staffNote}
        </p>
      )}

      {step === "idle" ? (
        <>
          {error && <p className="text-center text-sm text-destructive" role="alert">{error}</p>}
          <PinnedAction>
            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="outline"
                size="lg"
                disabled={pending}
                onClick={() => {
                  clearError();
                  setStep("reject");
                }}
              >
                Reject
              </Button>
              <Button
                size="lg"
                disabled={pending}
                onClick={() => {
                  if (!red) return decide("approved");
                  clearError();
                  setStep("override");
                }}
              >
                {pending ? "Saving…" : "Approve"}
              </Button>
            </div>
            {onSkip && (
              <button type="button" onClick={onSkip} disabled={pending} className="mt-1 min-h-12 text-sm font-semibold text-muted-foreground underline underline-offset-4">
                Skip for now
              </button>
            )}
          </PinnedAction>
        </>
      ) : (
        <div
          // The reason step opens below the facts: bring it into view so the choices are not hidden.
          ref={reasonRef}
          className="animate-in-up flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/6"
        >
          <p className="text-base font-semibold">{step === "reject" ? "Why reject?" : "Why approve anyway?"}</p>
          {step === "reject" ? (
            <ReasonPicker action="reject" label="Why reject?" code={code} onCodeChange={setCode} note={note} onNoteChange={setNote} disabled={pending} showHint={false} />
          ) : (
            <ReasonPicker action="override" label="Why approve anyway?" code={overCode} onCodeChange={setOverCode} note={overNote} onNoteChange={setOverNote} disabled={pending} showHint={false} />
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <FormHint reserve>{missing}</FormHint>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" size="lg" onClick={back} disabled={pending}>
              Back
            </Button>
            {step === "reject" ? (
              <Button variant="destructive" size="lg" onClick={() => decide("rejected")} disabled={pending || missing !== null}>
                Reject
              </Button>
            ) : (
              <Button size="lg" onClick={() => decide("approved")} disabled={pending || missing !== null}>
                Approve
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
