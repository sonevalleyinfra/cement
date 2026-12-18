import type { ReactNode } from "react";

/**
 * Says what is missing when a primary button is switched off ("Enter the amount"). Put it just above
 * the button. Renders nothing when there is no hint. Find the hint with `firstMissing` (lib/form-rules.ts).
 * `reserve` keeps the line's space when there is no hint, so the button below does not jump up the
 * moment a reason is picked (an easy mis-tap on a phone, beta test Dec 2026).
 */
export function FormHint({ children, reserve = false }: { children?: ReactNode; reserve?: boolean }) {
  if (!children) return reserve ? <p aria-hidden className="mb-2 min-h-5" /> : null;
  return (
    <p role="status" className="mb-2 min-h-5 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}
