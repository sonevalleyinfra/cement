import { MoreDetails } from "@/components/app/more-details";
import { RangeForm } from "@/components/app/range-form";
import { TextLink } from "@/components/app/text-link";

/**
 * "Filter by date" on a list (a shop's ledger, My orders): closed and unused by default, so the list
 * looks as it always did. Open, it has one-tap ranges (Today, This week, ...) and From / To days.
 * It starts open while dates are picked, with "Show all" to drop them.
 * `keep` = address values to carry along (search, Mine / All); `clearHref` = the same list without dates.
 */
export function DateFilter({
  from,
  to,
  keep,
  clearHref,
}: {
  from: string;
  to: string;
  keep?: Record<string, string>;
  clearHref: string;
}) {
  const on = Boolean(from || to);
  return (
    <MoreDetails label="Filter by date" open={on}>
      <RangeForm from={from} to={to} keep={keep} presets />
      {on && (
        <TextLink href={clearHref} strong className="self-center">
          Show all
        </TextLink>
      )}
    </MoreDetails>
  );
}
