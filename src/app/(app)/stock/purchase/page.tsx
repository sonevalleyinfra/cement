import { PageHeader } from "@/components/app/page-header";
import { TextLink } from "@/components/app/text-link";
import { rolesFor } from "@/lib/permissions";
import { getPurchaseForm } from "@/lib/purchase-form";
import { requireRole } from "@/lib/session";
import { PurchaseForm } from "./purchase-form";

export default async function Page() {
  await requireRole(...rolesFor("recordPurchase"));
  const data = await getPurchaseForm();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="New purchase"
        back="/stock"
        action={
          <TextLink href="/stock/purchases" strong>
            Purchases
          </TextLink>
        }
      />
      <PurchaseForm {...data} />
    </div>
  );
}
