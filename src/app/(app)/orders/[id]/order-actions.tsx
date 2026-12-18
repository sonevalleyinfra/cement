"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormHint } from "@/components/app/form-hint";
import { PinnedAction } from "@/components/app/pinned-action";
import { ReasonPicker } from "@/components/app/reason-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import type { RateHint } from "@/lib/rate-hint-rules";
import { reasonHint } from "@/lib/reason-codes";
import { useFormError } from "@/lib/use-form-error";
import { cn } from "@/lib/utils";
import { bagsText } from "@/lib/words";
import { decideOrder } from "../actions";
import { CancelForm } from "./cancel-form";
import { EditBagsForm } from "./edit-bags-form";
import { RateForm } from "./rate-form";

type Open = null | "bags" | "rate" | "reject" | "cancel";

const linkClass = "inline-flex min-h-12 items-center px-2 text-sm text-muted-foreground underline underline-offset-2";

/**
 * Everything a person may do to an order, in one place at the bottom of its screen: one big button for
 * their own job (Approve, Send goods) and small links for the rest. A link opens its short form in place
 * of the buttons; "Back" closes it. The page decides what is allowed; every action checks again on the server.
 */
export function OrderActions({
  orderId,
  retailerId,
  status,
  role,
  bags,
  sentBags,
  notSent,
  ratePaise,
  billedPaise,
  rateHint,
  stockBags,
  may,
}: {
  orderId: string;
  retailerId: string;
  status: string;
  role: string | null | undefined;
  bags: number;
  sentBags: number;
  notSent: number;
  ratePaise: number | null;
  billedPaise: number;
  rateHint: RateHint | null;
  stockBags: number | null;
  may: {
    approve: boolean;
    send: boolean;
    changeBags: boolean;
    /** Change a rate that is set ("fill" = the sales person's own, "change" = with a reason). */
    changeRate: "fill" | "change" | null;
    cancel: boolean;
    collect: boolean;
  };
}) {
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  if (open === "bags") return <EditBagsForm orderId={orderId} currentBags={bags} sentBags={sentBags} role={role} status={status} onClose={close} />;
  if (open === "rate" && may.changeRate) {
    return (
      <RateForm
        orderId={orderId}
        bags={notSent}
        billedPaise={billedPaise}
        mode={may.changeRate}
        rateHint={rateHint}
        stockBags={stockBags}
        onClose={close}
      />
    );
  }
  if (open === "reject" && ratePaise !== null) return <RejectForm orderId={orderId} ratePaise={ratePaise} onClose={close} />;
  if (open === "cancel") return <CancelForm orderId={orderId} notSent={notSent} sent={sentBags} onClose={close} />;

  const links = (
    <div className="flex flex-wrap items-center justify-center gap-x-4">
      {may.changeBags && (
        <button type="button" className={linkClass} onClick={() => setOpen("bags")}>
          Change bags
        </button>
      )}
      {may.changeRate && (
        <button type="button" className={linkClass} onClick={() => setOpen("rate")}>
          Change rate
        </button>
      )}
      {may.collect && (
        <Link href={`/receipts/new?retailer=${retailerId}`} className={linkClass}>
          Collect payment
        </Link>
      )}
      {may.approve && (
        <button type="button" className={cn(linkClass, "text-destructive")} onClick={() => setOpen("reject")}>
          Reject
        </button>
      )}
      {may.cancel && (
        <button type="button" className={cn(linkClass, "text-destructive")} onClick={() => setOpen("cancel")}>
          {sentBags > 0 ? `Cancel ${bagsText(notSent)} not sent` : "Cancel order"}
        </button>
      )}
    </div>
  );

  // No wrapper: the pinned button must sit straight in the page's column to stay above the bottom bar.
  return (
    <>
      {may.approve && ratePaise !== null ? (
        <Approve orderId={orderId} ratePaise={ratePaise} />
      ) : (
        may.send && (
          <PinnedAction>
            <Link href={`/dispatch?orderId=${orderId}`} className={cn(buttonVariants(), "w-full")}>
              Send goods · {bagsText(notSent)} left
            </Link>
          </PinnedAction>
        )
      )}
      {links}
    </>
  );
}

/** The accountant's one button. When the shop is over its limit or late, the server asks for a reason first. */
function Approve({ orderId, ratePaise }: { orderId: string; ratePaise: number }) {
  const router = useRouter();
  const [overriding, setOverriding] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const { error, setError, clearError } = useFormError([code, note]);
  const [pending, start] = useTransition();
  const missing = overriding ? reasonHint("override", code, note) : null;

  function approve() {
    clearError();
    start(async () => {
      const res = await decideOrder(orderId, "approved", null, null, ratePaise, overriding ? { code: code ?? "", note } : null);
      if (!res.ok) {
        setError(res.error);
        if ("needsOverride" in res && res.needsOverride) setOverriding(true);
      }
      // Also after an error: a changed rate or new dues show at once.
      router.refresh();
    });
  }

  return (
    <>
      {overriding && (
        <div className="flex flex-col gap-2 rounded-2xl bg-amber-500/10 p-4 ring-1 ring-amber-500/30">
          <p className="text-sm font-semibold text-amber-900">This shop is over its limit or late in paying. Pick a reason to approve anyway.</p>
          <ReasonPicker
            action="override"
            label="Reason to approve anyway"
            code={code}
            onCodeChange={setCode}
            note={note}
            onNoteChange={setNote}
            disabled={pending}
            showHint={false}
          />
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <PinnedAction>
        <div className="flex flex-col gap-1">
          <FormHint reserve>{missing}</FormHint>
          <Button onClick={approve} disabled={pending || missing !== null}>
            {overriding ? "Approve anyway" : "Approve"}
          </Button>
        </div>
      </PinnedAction>
    </>
  );
}

function RejectForm({ orderId, ratePaise, onClose }: { orderId: string; ratePaise: number; onClose: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const { error, setError, clearError } = useFormError([code, note]);
  const [pending, start] = useTransition();
  const missing = reasonHint("reject", code, note);

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/6">
      <p className="text-base font-semibold">Reject order?</p>
      <ReasonPicker
        action="reject"
        label="Reject order?"
        code={code}
        onCodeChange={setCode}
        note={note}
        onNoteChange={setNote}
        disabled={pending}
        showHint={false}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <FormHint reserve>{missing}</FormHint>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Back
        </Button>
        <Button
          variant="destructive"
          disabled={pending || missing !== null}
          onClick={() => {
            clearError();
            start(async () => {
              const res = await decideOrder(orderId, "rejected", code, note, ratePaise);
              if (res.ok) onClose();
              else setError(res.error);
              router.refresh();
            });
          }}
        >
          Reject
        </Button>
      </div>
    </div>
  );
}
