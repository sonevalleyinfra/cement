import { Factory } from "lucide-react";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app/empty-state";
import { IconTile } from "@/components/app/icon-tile";
import { ListCard } from "@/components/app/list-card";
import { PageHeader } from "@/components/app/page-header";
import { rolesFor } from "@/lib/permissions";
import { requireRole } from "@/lib/session";
import { supplierOwesText } from "@/lib/supplier-rules";
import { getSuppliers } from "@/lib/suppliers";

/**
 * Suppliers: one account per brand, each with what we owe it. Tap one to open its account.
 * With only one supplier (Prism today) this page goes straight to its account. Admin only.
 */
export default async function SuppliersPage() {
  await requireRole(...rolesFor("viewSuppliers"));
  const suppliers = await getSuppliers();
  if (suppliers.length === 1) redirect(`/suppliers/${suppliers[0].id}`);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Suppliers" back="/more" />
      {suppliers.length === 0 ? (
        <EmptyState title="Add a brand in Catalogue" icon={Factory} tone="amber" />
      ) : (
        <div className="flex flex-col gap-3">
          {suppliers.map((s, i) => (
            <ListCard
                key={s.id}
                href={`/suppliers/${s.id}`}
                index={i}
                title={s.active ? s.name : `${s.name} (off)`}
                icon={<IconTile icon={Factory} tone="amber" />}
                bottom={<span className="tabular text-base font-bold">{supplierOwesText(s.balancePaise)}</span>}
              />
          ))}
        </div>
      )}
    </div>
  );
}
