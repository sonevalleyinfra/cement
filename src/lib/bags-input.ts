/**
 * Bags boxes: what is kept as the person types, and how it is read.
 *
 * A decimal point is KEPT on screen and refused, never dropped: dropping it turned "10.5" into 105 bags
 * (beta test, Dec 2026). Commas and spaces are dropped ("1,500" → 1500); anything else is ignored.
 */

/** Shown when a bags box holds something that is not a whole number of bags. */
export const NOT_WHOLE_BAGS = "Bags must be a whole number";

/** The text a bags box keeps: digits and any "." typed. At most `maxDigits` digits. */
export function cleanBagsText(raw: string, maxDigits = 6): string {
  let digits = 0;
  let out = "";
  for (const ch of raw) {
    if (ch === ".") out += ch;
    else if (ch >= "0" && ch <= "9" && digits < maxDigits) {
      out += ch;
      digits += 1;
    }
  }
  return out;
}

/** The bags in a box's text: 0 when empty, the whole number typed, or null when it is not whole bags. */
export function readBags(text: string): number | null {
  if (text === "") return 0;
  return /^\d+$/.test(text) ? Number(text) : null;
}
