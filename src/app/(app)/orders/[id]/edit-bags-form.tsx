"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormHint } from "@/components/app/form-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cleanBagsText, NOT_WHOLE_BAGS, readBags } from "@/lib/bags-input";
import { firstMissing } from "@/lib/form-rules";
import { BAGS_ON_THE_WAY, needsReapprovalOnBagEdit } from "@/lib/order-rules";
import { useFormError } from "@/lib/use-form-error";
import { bagsText } from "@/lib/words";
import { updateOrderBags } from "../actions";

/** Change how many bags an order is for: one number and an optional reason. The server checks every limit again. */
export function EditBagsForm({
  orderId,
  currentBags,
  sentBags,
  role,
  status,
  onClose,
}: {
  orderId: string;
  currentBags: number;
  sentBags: number;
  role: string | null | undefined;
  status: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [text, setText] = useState(String(currentBags));
  const [note, setNote] = useState("");
  const { error, setError, clearError } = useFormError([text, note]);
  const [pending, start] = useTransition();

  const typed = /^\d+$/.test(text) ? Number(text) : 0;
  /** Once bags are on the way the order can only go down: extra bags are a new order. */
  const noMore = status === "partly_dispatched";
  const hint = firstMissing([
    [readBags(text) === null, NOT_WHOLE_BAGS],
    [typed <= 0, "Enter the bags"],
    [typed < sentBags, `${bagsText(sentBags)} already sent`],
    [noMore && typed > currentBags, BAGS_ON_THE_WAY],
    [typed === currentBags, `It is ${bagsText(currentBags)} now`],
  ]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/6">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="order-edit-bags">Bags</Label>
        <Input
          id="order-edit-bags"
          inputMode="numeric"
          value={text}
          onChange={(e) => setText(cleanBagsText(e.target.value))}
          className="tabular text-lg font-semibold"
          disabled={pending}
          autoFocus
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="order-edit-note">Why? (optional)</Label>
        <Input id="order-edit-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={pending} />
      </div>
      {hint === null && needsReapprovalOnBagEdit(role, status, currentBags, typed) && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">This sends the order back for approval.</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <FormHint>{hint}</FormHint>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Back
        </Button>
        <Button
          disabled={pending || hint !== null}
          onClick={() => {
            clearError();
            start(async () => {
              const res = await updateOrderBags(orderId, typed, note);
              if (!res.ok) return setError(res.error);
              onClose();
              router.refresh();
            });
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
