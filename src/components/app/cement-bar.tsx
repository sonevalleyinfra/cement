/** A thin bar: this cement's sold bags against the best seller (`share` is 0 to 100). */
export function CementBar({ share }: { share: number }) {
  if (share <= 0) return null;
  return (
    <span aria-hidden className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
    </span>
  );
}
