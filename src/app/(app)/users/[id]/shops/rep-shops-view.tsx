"use client";

import { Search, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RowCard } from "@/components/app/action-tile";
import { ConfirmStep } from "@/components/app/confirm-step";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { SectionCaption } from "@/components/app/section-caption";
import { StatusChip } from "@/components/app/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addNeedsConfirm, type RepShopChange, type RepShopRow, splitRepShops } from "@/lib/rep-shops-rules";
import { changeRepShop } from "./actions";

type Shop = RepShopRow & { repName: string };

export function RepShopsView({
  rep,
  shops,
}: {
  rep: { id: string; name: string; canGetShops: boolean };
  shops: Shop[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { mine, other } = splitRepShops(shops, rep.id, query);

  function run(shopId: string, change: RepShopChange) {
    setError(null);
    setBusyId(shopId);
    start(async () => {
      const res = await changeRepShop(rep.id, shopId, change);
      if (res.ok) {
        setConfirming(null);
        router.refresh();
      } else setError({ id: shopId, text: res.error });
      setBusyId(null);
    });
  }

  function row(s: Shop, change: RepShopChange) {
    const sub = [
      s.place,
      change === "add" ? (s.salesRepId ? `with ${s.repName || "someone"}` : "nobody") : "",
    ].filter(Boolean);
    const busy = pending && busyId === s.id;
    return (
      <div key={s.id} className={s.active ? "px-4 py-2" : "px-4 py-2 opacity-60"}>
        <div className="flex min-h-12 items-center gap-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-base font-semibold [overflow-wrap:anywhere]">{s.name}</span>
            {sub.length > 0 && <span className="text-xs text-muted-foreground">{sub.join(" · ")}</span>}
          </span>
          {!s.active && <StatusChip status="cancelled" label="Off" className="shrink-0" />}
          {confirming !== s.id && (
            <Button
              size="sm"
              variant={change === "add" ? "outline" : "ghost"}
              className={change === "remove" ? "text-destructive" : undefined}
              disabled={pending}
              onClick={() => {
                setError(null);
                if (change === "add" && addNeedsConfirm(s.salesRepId, rep.id)) setConfirming(s.id);
                else run(s.id, change);
              }}
            >
              {busy ? "Saving" : change === "add" ? "Add" : "Remove"}
            </Button>
          )}
        </div>
        {confirming === s.id && (
          <div className="pt-2 pb-1">
            <ConfirmStep
              question={`Move from ${s.repName || "them"}?`}
              confirmLabel="Move"
              pending={busy}
              onBack={() => setConfirming(null)}
              onConfirm={() => run(s.id, "add")}
            />
          </div>
        )}
        {error?.id === s.id && <p className="pb-1 text-sm text-destructive">{error.text}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={`${rep.name}'s shops`} back="/users" />
      <div className="flex flex-col gap-2">
        <SectionCaption>With {rep.name} · {mine.length}</SectionCaption>
        {mine.length === 0 ? (
          <p className="px-1 text-sm text-muted-foreground">No shops yet</p>
        ) : (
          <RowCard>{mine.map((s) => row(s, "remove"))}</RowCard>
        )}
      </div>
      {rep.canGetShops ? (
        <div className="flex flex-col gap-2">
          <SectionCaption>Other shops</SectionCaption>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search shops"
              className="pl-10"
              autoComplete="off"
            />
          </div>
          {other.length === 0 ? (
            <EmptyState title={query.trim() ? "No shops match" : "No other shops"} icon={Store} />
          ) : (
            <RowCard>{other.map((s) => row(s, "add"))}</RowCard>
          )}
        </div>
      ) : (
        <p className="px-1 text-sm text-muted-foreground">Only an active Sales user can get shops.</p>
      )}
    </div>
  );
}
