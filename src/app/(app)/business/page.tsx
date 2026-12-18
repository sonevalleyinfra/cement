import { Suspense } from "react";
import { FilterTabs } from "@/components/app/filter-tabs";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/app/skeleton";
import { overviewPeriod } from "@/lib/business-overview-rules";
import { requireAdmin } from "@/lib/session";
import { Overview } from "./overview";

/** The owner's detail screen behind Home: today or this month, what to watch, and the balances. */
export default async function BusinessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const period = overviewPeriod((await searchParams).period);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Business overview" back="/dashboard" />
      <FilterTabs
        path="/business"
        param="period"
        value={period === "today" ? "today" : ""}
        label="Period"
        tabs={[
          { value: "today", label: "Today" },
          { value: "", label: "This month" },
        ]}
      />
      <Suspense key={period} fallback={<Skeleton className="h-64 rounded-3xl" />}>
        <Overview period={period} />
      </Suspense>
    </div>
  );
}
