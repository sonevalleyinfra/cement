"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { Sheet } from "@/components/app/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFormError } from "@/lib/use-form-error";
import { editTruck } from "../actions";

/** "Change": fix the truck's number, driver name or driver mobile. */
export function TruckEdit({ truck }: { truck: { id: string; number: string; driverName: string; driverPhone: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState(truck.number);
  const [driverName, setDriverName] = useState(truck.driverName);
  const [driverPhone, setDriverPhone] = useState(truck.driverPhone);
  const { error, setError, clearError } = useFormError([number, driverName, driverPhone]);
  const [pending, start] = useTransition();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clearError();
    start(async () => {
      const res = await editTruck(truck.id, { number, driverName, driverPhone });
      if (!res.ok) return setError(res.error);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-primary">
        Change
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Truck and driver">
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Input
            aria-label="Truck number"
            placeholder="Truck number"
            value={number}
            onChange={(e) => setNumber(e.target.value.toUpperCase().replace(/\s+/g, ""))}
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={14}
          />
          <Input aria-label="Driver name" placeholder="Driver name" value={driverName} onChange={(e) => setDriverName(e.target.value)} maxLength={80} autoComplete="off" />
          <Input
            aria-label="Driver mobile"
            placeholder="Driver mobile"
            inputMode="numeric"
            value={driverPhone}
            onChange={(e) => setDriverPhone(e.target.value)}
            maxLength={14}
            autoComplete="off"
          />
          {error && (
            <p role="alert" className="text-sm font-medium text-risk-foreground">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={pending || !number.trim() || !driverName.trim()}>
            Save
          </Button>
        </form>
      </Sheet>
    </>
  );
}
