import { describe, expect, it } from "vitest";
import {
  checkChequeDate,
  checkReason,
  checkReceiptAmount,
  isSafeProofImage,
  isUtrTaken,
  MAX_PROOF_IMAGE_CHARS,
  MAX_RECEIPT_PAISE,
  normaliseUtr,
  PAYMENT_MODES,
  checkReceivedOn,
  earliestReceivedOn,
  ONLINE_METHODS,
  PAID_BY,
  PAID_BY_LABELS,
  paidByDetails,
  rupeeInputFor,
  paymentMoment,
  planReceipt,
  planReject,
  planVerify,
  RECEIPT_STATUSES,
  receiptChip,
  paidByLabel,
  paymentRowLine,
  toCheckExtras,
  toCheckTotal,
  validateModeDetails,
  UTR_FREED_STATUSES,
  type ReceiptRequest,
} from "./receipt-rules";

describe("modes and statuses", () => {
  it("has two modes only: cash and online", () => expect(PAYMENT_MODES).toEqual(["cash", "online"]));
  it("has no status of its own for cheques (a cheque is an online payment)", () => {
    expect(RECEIPT_STATUSES).toEqual(["received", "unverified", "verified", "rejected", "reversed"]);
  });
});

describe("validateModeDetails", () => {
  it("cash needs nothing", () => expect(validateModeDetails("cash", {})).toBeNull());
  it("online needs a bank reference no.", () => {
    expect(validateModeDetails("online", {})).toMatch(/reference no/);
    expect(validateModeDetails("online", { utr: "  " })).toMatch(/reference no/);
    expect(validateModeDetails("online", { utr: "X1" })).toBeNull();
    expect(validateModeDetails("online", { utr: "1".repeat(41) })).toMatch(/too long/);
  });
  it("refuses cheque as a mode (it is a method of an online payment) and unknown modes", () => {
    expect(validateModeDetails("cheque", {})).not.toBeNull();
    expect(validateModeDetails("upi", {})).not.toBeNull();
  });
});

describe("checkReceiptAmount", () => {
  it("accepts whole paise above zero", () => {
    expect(checkReceiptAmount(1)).toBeNull();
    expect(checkReceiptAmount(500000)).toBeNull();
    expect(checkReceiptAmount(MAX_RECEIPT_PAISE)).toBeNull();
  });
  it("refuses zero, negative, fractions and huge amounts", () => {
    for (const n of [0, -100, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2]) expect(checkReceiptAmount(n)).not.toBeNull();
    expect(checkReceiptAmount(MAX_RECEIPT_PAISE + 1)).toMatch(/too large/);
  });
});

describe("checkReason", () => {
  it("needs some words, trims them, and caps the length", () => {
    expect(checkReason("  Wrong shop ")).toEqual({ ok: true, reason: "Wrong shop" });
    expect(checkReason("   ").ok).toBe(false);
    expect(checkReason(undefined).ok).toBe(false);
    expect(checkReason("x".repeat(301)).ok).toBe(false);
  });
});

describe("UTR", () => {
  it("is stored without spaces and in capitals", () => expect(normaliseUtr(" a b\tc ")).toBe("ABC"));

  const existing = [
    { mode: "online", status: "verified", utr: "UTR1" },
    { mode: "online", status: "unverified", utr: "UTR2" },
    { mode: "online", status: "reversed", utr: "UTR3" },
    { mode: "online", status: "rejected", utr: "UTR4" },
    { mode: "cash", status: "received", utr: null },
  ];
  it("cannot be recorded twice (any case or spacing)", () => {
    expect(isUtrTaken("utr1", existing)).toBe(true);
    expect(isUtrTaken(" U T R 2 ", existing)).toBe(true);
  });
  it("a rejected payment frees its UTR", () => expect(isUtrTaken("UTR4", existing)).toBe(false));
  it("a reversed payment frees its UTR too", () => expect(isUtrTaken("utr3", existing)).toBe(false));
  it("UTR_FREED_STATUSES are exactly rejected and reversed", () => expect(UTR_FREED_STATUSES).toEqual(["rejected", "reversed"]));
  it("a new UTR is free", () => {
    expect(isUtrTaken("UTR9", existing)).toBe(false);
    expect(isUtrTaken("", existing)).toBe(false);
  });
});

describe("planReceipt", () => {
  const TODAY = "2026-10-24";
  const ACCOUNT = "0b7c6f1e-2a3d-4c5b-8e9f-1a2b3c4d5e6f";
  const base: ReceiptRequest = { retailerId: "R", mode: "cash", totalPaise: 10000000, role: "sales", today: TODAY, receivedOn: TODAY };
  const online: ReceiptRequest = { ...base, mode: "online", utr: "U1", onlineMethod: "upi", bankAccountId: ACCOUNT };

  it("cash is received: the dues go down now and the recorder holds the cash", () => {
    expect(planReceipt(base)).toEqual({
      ok: true,
      status: "received",
      utr: null,
      note: "",
      onlineMethod: null,
      bankAccountId: null,
      payerName: "",
      proofImage: null,
      chequeDate: null,
      chequeBank: null,
      receivedOn: TODAY,
      backdate: null,
      ledger: { retailerId: "R", kind: "receipt_credit", amountPaise: -10000000 },
      walletPaise: 10000000,
    });
  });
  it("cash ignores a UTR", () => {
    const p = planReceipt({ ...base, utr: "X" });
    expect(p.ok && p.utr).toBeNull();
  });
  it("cash keeps its note and drops the online fields", () => {
    const p = planReceipt({ ...base, note: " left at shop ", onlineMethod: "neft", bankAccountId: ACCOUNT, payerName: "Son" });
    expect(p).toMatchObject({ ok: true, note: "left at shop", onlineMethod: null, bankAccountId: null, payerName: "" });
  });
  it("online is unverified: no ledger change, no cash held, UTR stored cleanly with the note and details", () => {
    expect(planReceipt({ ...online, utr: " ab 12 ", note: " paid by son ", payerName: "  Ravi   Kumar " })).toEqual({
      ok: true,
      status: "unverified",
      utr: "AB12",
      note: "paid by son",
      onlineMethod: "upi",
      bankAccountId: ACCOUNT,
      payerName: "Ravi Kumar",
      proofImage: null,
      chequeDate: null,
      chequeBank: null,
      receivedOn: TODAY,
      backdate: null,
      ledger: null,
      walletPaise: 0,
    });
  });
  it("online needs a UTR", () => expect(planReceipt({ ...online, utr: "" }).ok).toBe(false));
  it("online needs a method and the account it came into", () => {
    expect(planReceipt({ ...online, onlineMethod: undefined })).toEqual({ ok: false, error: "Pick UPI, Bank or Cheque." });
    expect(planReceipt({ ...online, onlineMethod: "cheque" }).ok).toBe(true);
    expect(planReceipt({ ...online, bankAccountId: null })).toEqual({ ok: false, error: "Pick the account it came into." });
    expect(planReceipt({ ...online, bankAccountId: "sbi" })).toEqual({ ok: false, error: "Pick the account it came into." });
    for (const m of ONLINE_METHODS) expect(planReceipt({ ...online, onlineMethod: m }).ok).toBe(true);
  });
  it("the payer name is optional, 80 characters at most", () => {
    expect(planReceipt({ ...online, payerName: "x".repeat(80) }).ok).toBe(true);
    expect(planReceipt({ ...online, payerName: "x".repeat(81) })).toEqual({
      ok: false,
      error: "Keep the payer name under 80 characters.",
    });
  });
  it("refuses a bad amount, cheque as a mode and unknown modes", () => {
    for (const totalPaise of [0, -5, 1.5]) expect(planReceipt({ ...base, totalPaise }).ok).toBe(false);
    expect(planReceipt({ ...base, mode: "cheque" }).ok).toBe(false);
    expect(planReceipt({ ...base, mode: "upi" }).ok).toBe(false);
  });
  it("refuses a very long note", () => expect(planReceipt({ ...base, note: "x".repeat(301) }).ok).toBe(false));
  it("checks the received day and keeps an admin's backdate reason", () => {
    expect(planReceipt({ ...base, receivedOn: "2026-10-21" })).toEqual({ ok: false, error: "Pick today or up to 2 days back." });
    expect(planReceipt({ ...base, receivedOn: undefined })).toEqual({ ok: false, error: "Pick a date." });
    const p = planReceipt({ ...base, role: "admin", receivedOn: "2026-10-14", backdateReasonCode: "late_entry", backdateNote: " " });
    expect(p).toMatchObject({ ok: true, receivedOn: "2026-10-14", backdate: { code: "late_entry", note: "" } });
  });
  it("keeps only a small inline JPEG / PNG / WebP proof photo, for cash and online", () => {
    for (const img of ["data:image/jpeg;base64,/9j/4AAQ", "data:image/png;base64,iVBORw0KGgo=", "data:image/webp;base64,UklGRg=="]) {
      expect(planReceipt({ ...base, proofImage: img })).toMatchObject({ ok: true, proofImage: img });
      expect(planReceipt({ ...online, proofImage: ` ${img} ` })).toMatchObject({ ok: true, proofImage: img });
    }
    for (const blank of [null, undefined, "", "   "]) expect(planReceipt({ ...base, proofImage: blank })).toMatchObject({ ok: true, proofImage: null });
  });
  it("refuses links and anything that is not a small inline photo", () => {
    const error = { ok: false, error: "Attach the photo again (JPEG, PNG or WebP, under 450 KB)." };
    for (const bad of [
      "https://evil.example/x.jpg",
      "http://evil.example/x.jpg",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "javascript:alert(1)",
      "data:image/jpeg;base64,abc def",
      "data:text/html;base64,PGgxPg==",
      "data:image/jpeg;base64," + "A".repeat(MAX_PROOF_IMAGE_CHARS),
      42,
    ]) {
      expect(planReceipt({ ...base, proofImage: bad })).toEqual(error);
      expect(planReceipt({ ...online, proofImage: bad })).toEqual(error);
    }
  });
  it("checks the cheque date for cheques only", () => {
    const cheque: ReceiptRequest = { ...online, onlineMethod: "cheque" };
    for (const d of [TODAY, "2025-10-24", "2027-04-22"]) expect(planReceipt({ ...cheque, chequeDate: d })).toMatchObject({ ok: true, chequeDate: d });
    for (const blank of [null, undefined, "", " "]) expect(planReceipt({ ...cheque, chequeDate: blank })).toMatchObject({ ok: true, chequeDate: null });
    for (const bad of ["2026-13-01", "2026-02-30", "29/10/2026", "2026-10-29T00:00", "2025-10-23", "2027-04-23", 12345]) {
      expect(planReceipt({ ...cheque, chequeDate: bad })).toEqual({
        ok: false,
        error: "Pick a cheque date within the last year or the next 6 months.",
      });
    }
    expect(planReceipt({ ...online, chequeDate: "nonsense" })).toMatchObject({ ok: true, chequeDate: null });
    expect(planReceipt({ ...base, chequeDate: 12345 })).toMatchObject({ ok: true, chequeDate: null });
  });
});

describe("isSafeProofImage", () => {
  it("accepts small inline JPEG, PNG and WebP photos", () => {
    expect(isSafeProofImage("data:image/jpeg;base64,/9j/4AAQ")).toBe(true);
    expect(isSafeProofImage("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isSafeProofImage("data:image/webp;base64,UklGRg==")).toBe(true);
    expect(isSafeProofImage("data:image/jpeg;base64," + "A".repeat(MAX_PROOF_IMAGE_CHARS - 23))).toBe(true);
  });
  it("refuses links, other types, bad characters, huge strings and non-strings", () => {
    for (const bad of [
      "https://evil.example/x.jpg",
      "http://evil.example/x.jpg",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:image/gif;base64,R0lGOD==",
      "javascript:alert(1)",
      "data:image/jpeg;base64,abc def",
      "data:image/jpeg;base64,",
      "data:text/html;base64,PGgxPg==",
      "data:image/jpeg;base64," + "A".repeat(MAX_PROOF_IMAGE_CHARS),
      null,
      undefined,
      42,
    ]) {
      expect(isSafeProofImage(bad)).toBe(false);
    }
  });
});

describe("checkChequeDate", () => {
  const TODAY = "2026-10-29";
  const error = { ok: false, error: "Pick a cheque date within the last year or the next 6 months." };
  it("allows a year back to 6 months ahead (post-dated cheques), edges included", () => {
    for (const d of [TODAY, "2025-10-29", "2027-04-27"]) expect(checkChequeDate(d, TODAY)).toEqual({ ok: true, date: d });
    expect(checkChequeDate(" 2026-10-01 ", TODAY)).toEqual({ ok: true, date: "2026-10-01" });
  });
  it("empty means no date", () => {
    for (const blank of [null, undefined, "", "  "]) expect(checkChequeDate(blank, TODAY)).toEqual({ ok: true, date: null });
  });
  it("refuses bad or out-of-range dates", () => {
    for (const bad of ["2026-13-01", "2026-02-30", "29/10/2026", "2026-10-29T00:00", "2025-10-28", "2027-04-28", 12345, {}]) {
      expect(checkChequeDate(bad, TODAY)).toEqual(error);
    }
  });
});

describe("checkReceivedOn", () => {
  const TODAY = "2026-10-24";

  it("staff may pick today or up to 2 days back", () => {
    for (const day of ["2026-10-24", "2026-10-23", "2026-10-22"]) {
      expect(checkReceivedOn("sales", day, TODAY)).toEqual({ ok: true, receivedOn: day, backdate: null });
    }
    expect(earliestReceivedOn(TODAY)).toBe("2026-10-22");
  });
  it("staff cannot go 3 days back, even with a reason", () => {
    expect(checkReceivedOn("accounts", "2026-10-21", TODAY, { code: "late_entry" })).toEqual({
      ok: false,
      error: "Pick today or up to 2 days back.",
    });
  });
  it("nobody may pick a future day", () => {
    for (const role of ["sales", "admin"]) {
      expect(checkReceivedOn(role, "2026-10-25", TODAY, { code: "late_entry" })).toEqual({
        ok: false,
        error: "The date cannot be in the future.",
      });
    }
  });
  it("admin 3 days back needs a reason", () => {
    expect(checkReceivedOn("admin", "2026-10-21", TODAY)).toEqual({ ok: false, error: "Pick a reason for the older date." });
    expect(checkReceivedOn("admin", "2026-10-21", TODAY, { code: "bounced" })).toEqual({
      ok: false,
      error: "Pick a reason for the older date.",
    });
    expect(checkReceivedOn("admin", "2026-10-21", TODAY, { code: "bank_delay", note: " slow  bank " })).toEqual({
      ok: true,
      receivedOn: "2026-10-21",
      backdate: { code: "bank_delay", note: "slow bank" },
    });
    expect(checkReceivedOn("sales,admin", "2025-01-01", TODAY, { code: "owner_said" }).ok).toBe(true);
  });
  it("admin with Other needs a note", () => {
    expect(checkReceivedOn("admin", "2026-10-21", TODAY, { code: "other", note: "" })).toEqual({ ok: false, error: "Add a note" });
    expect(checkReceivedOn("admin", "2026-10-21", TODAY, { code: "other", note: "found later" })).toMatchObject({ ok: true });
  });
  it("admin 2 days back needs no reason (a reason sent is ignored)", () => {
    expect(checkReceivedOn("admin", "2026-10-22", TODAY, { code: "late_entry" })).toEqual({
      ok: true,
      receivedOn: "2026-10-22",
      backdate: null,
    });
  });
  it("refuses missing and bad dates", () => {
    expect(checkReceivedOn("sales", "", TODAY)).toEqual({ ok: false, error: "Pick a date." });
    expect(checkReceivedOn("sales", undefined, TODAY)).toEqual({ ok: false, error: "Pick a date." });
    expect(checkReceivedOn("sales", "24-10-2026", TODAY)).toEqual({ ok: false, error: "Pick a date." });
    expect(checkReceivedOn("admin", "2026-02-30", TODAY)).toEqual({ ok: false, error: "Pick a real date." });
    expect(checkReceivedOn("admin", "1999-12-31", TODAY)).toEqual({ ok: false, error: "Pick a real date." });
  });
  it("crosses a month end", () => {
    expect(checkReceivedOn("sales", "2026-10-30", "2026-11-01").ok).toBe(true);
    expect(checkReceivedOn("sales", "2026-10-29", "2026-11-01").ok).toBe(false);
  });
});

describe("paymentMoment", () => {
  it("a payment received on the day it was saved counts when it was saved", () => {
    const at = new Date("2026-10-24T06:00:00Z");
    expect(paymentMoment("2026-10-24", at)).toBe(at);
  });
  it("an earlier received day counts at the last millisecond of that day in India", () => {
    expect(paymentMoment("2026-10-22", new Date("2026-10-24T06:00:00Z")).toISOString()).toBe("2026-10-22T18:29:59.999Z");
  });
  it("uses the India day of the save, not the UTC day", () => {
    // 18:40 UTC on 24 Oct is 00:10 on 25 Oct in India: a payment received on 24 Oct is backdated by one day.
    const late = new Date("2026-10-24T18:40:00Z");
    expect(paymentMoment("2026-10-24", late).toISOString()).toBe("2026-10-24T18:29:59.999Z");
    expect(paymentMoment("2026-10-25", late)).toBe(late);
    // 18:20 UTC on 24 Oct is still 24 Oct in India (23:50).
    const before = new Date("2026-10-24T18:20:00Z");
    expect(paymentMoment("2026-10-24", before)).toBe(before);
  });
});

describe("planVerify", () => {
  const online = { mode: "online", status: "unverified", retailerId: "R", totalPaise: 5000 };

  it("accounts or admin verify: the credit is posted now", () => {
    for (const role of ["accounts", "admin", "sales,accounts"]) {
      expect(planVerify(role, online)).toEqual({
        ok: true,
        ledger: { retailerId: "R", kind: "receipt_credit", amountPaise: -5000 },
      });
    }
  });
  it("refuses sales, logistics, retailers and no role", () => {
    for (const role of ["sales", "logistics", "retailer", null]) expect(planVerify(role, online).ok).toBe(false);
  });
  it("only an unverified online payment, only once", () => {
    for (const status of ["verified", "rejected", "reversed"]) expect(planVerify("accounts", { ...online, status }).ok).toBe(false);
    expect(planVerify("accounts", { ...online, mode: "cash", status: "received" }).ok).toBe(false);
  });
});

describe("planReject", () => {
  const online = { mode: "online", status: "unverified" };
  it("needs a reason code from the payment list", () => {
    expect(planReject("accounts", online, "not_in_bank", " Not in  statement ")).toEqual({
      ok: true,
      code: "not_in_bank",
      note: "Not in statement",
    });
    expect(planReject("accounts", online, "wrong_amount", "")).toEqual({ ok: true, code: "wrong_amount", note: "" });
    expect(planReject("accounts", online, null, "Not in statement")).toEqual({ ok: false, error: "Pick a reason" });
    expect(planReject("accounts", online, "rate_dispute", "")).toEqual({ ok: false, error: "Pick a reason" });
    expect(planReject("accounts", online, "other", " ")).toEqual({ ok: false, error: "Add a note" });
  });
  it("only accounts or admin, only unverified online", () => {
    expect(planReject("sales", online, "bounced", "").ok).toBe(false);
    expect(planReject("accounts", { ...online, status: "verified" }, "bounced", "").ok).toBe(false);
    expect(planReject("accounts", { mode: "cash", status: "received" }, "bounced", "").ok).toBe(false);
  });
});

describe("receiptChip", () => {
  it("has a label for every status", () => {
    for (const s of RECEIPT_STATUSES) expect(receiptChip(s).label).not.toBe(s);
  });
  it("rejected is red, reversed grey, unverified waiting", () => {
    expect(receiptChip("received").label).toBe("Cash");
    expect(receiptChip("unverified").label).toBe("To check");
    expect(receiptChip("verified").label).toBe("Confirmed");
    expect(receiptChip("rejected").label).toBe("Not received");
    expect(receiptChip("rejected").status).toBe("rejected");
    expect(receiptChip("reversed").status).toBe("cancelled");
    expect(receiptChip("unverified").status).toBe("placed");
    expect(receiptChip("verified").status).toBe("approved");
  });
});

describe("payments list lines", () => {
  it("says how it was paid in one short word", () => {
    expect(paidByLabel("cash", null)).toBe("Cash");
    expect(paidByLabel("online", "upi")).toBe("UPI");
    expect(paidByLabel("online", "bank")).toBe("Bank");
    expect(paidByLabel("online", "cheque")).toBe("Cheque");
    expect(paidByLabel("online", "neft")).toBe("NEFT");
    expect(paidByLabel("online", null)).toBe("Online");
  });
  it("cash shows the day, other payments show where they stand", () => {
    expect(paymentRowLine({ mode: "cash", status: "received" }, "16 Dec")).toEqual({ text: "Cash · 16 Dec", tone: "muted" });
    expect(paymentRowLine({ mode: "online", onlineMethod: "bank", status: "unverified" }, "17 Dec")).toEqual({ text: "Bank · 17 Dec · To check", tone: "wait" });
    expect(paymentRowLine({ mode: "online", onlineMethod: "upi", status: "verified" }, "6 Nov")).toEqual({ text: "UPI · 6 Nov · Confirmed", tone: "good" });
    expect(paymentRowLine({ mode: "online", onlineMethod: "upi", status: "rejected" }, "6 Nov")).toEqual({ text: "UPI · 6 Nov · Not received", tone: "bad" });
    expect(paymentRowLine({ mode: "cash", status: "reversed" }, "6 Nov")).toEqual({ text: "Cash · 6 Nov · Reversed", tone: "bad" });
  });
  it("has a line for every status", () => {
    for (const s of RECEIPT_STATUSES) expect(paymentRowLine({ mode: "online", onlineMethod: "upi", status: s }, "1 Jan").text).toMatch(/^UPI · /);
  });
  it("the extra line leaves out what is empty", () => {
    expect(toCheckExtras({ account: "HDFC UPI", payerName: "Ravi Yadav" })).toBe("Into HDFC UPI · Paid by Ravi Yadav");
    expect(toCheckExtras({ account: "SBI Current ··4521", chequeBank: "PNB", chequeDay: "12 Dec" })).toBe("Into SBI Current ··4521 · PNB cheque dated 12 Dec");
    expect(toCheckExtras({ chequeDay: "12 Dec" })).toBe("Dated 12 Dec");
    expect(toCheckExtras({})).toBe("");
  });
  it("adds up what is waiting", () => {
    expect(toCheckTotal([{ totalPaise: 7_000_00 }, { totalPaise: 900_00 }])).toEqual({ count: 2, paise: 7_900_00 });
    expect(toCheckTotal([])).toEqual({ count: 0, paise: 0 });
  });
});

describe("paid by", () => {
  it("cash saves as cash with no method", () => {
    expect(paidByDetails("cash")).toEqual({ mode: "cash", onlineMethod: null });
  });
  it("UPI, bank and cheque save as online with that method", () => {
    expect(paidByDetails("upi")).toEqual({ mode: "online", onlineMethod: "upi" });
    expect(paidByDetails("bank")).toEqual({ mode: "online", onlineMethod: "bank" });
    expect(paidByDetails("cheque")).toEqual({ mode: "online", onlineMethod: "cheque" });
  });
  it("every choice has a label and a method the database accepts", () => {
    for (const p of PAID_BY) {
      expect(PAID_BY_LABELS[p]).toBeTruthy();
      const { onlineMethod } = paidByDetails(p);
      if (onlineMethod) expect(ONLINE_METHODS).toContain(onlineMethod);
    }
  });
  it("old payments saved as NEFT, RTGS or IMPS stay valid", () => {
    for (const m of ["neft", "rtgs", "imps"]) expect(ONLINE_METHODS).toContain(m);
  });
});

describe("rupeeInputFor", () => {
  it("whole rupees have no decimals", () => {
    expect(rupeeInputFor(2090000)).toBe("20900");
  });
  it("paise keep two digits", () => {
    expect(rupeeInputFor(2090050)).toBe("20900.50");
    expect(rupeeInputFor(105)).toBe("1.05");
  });
});
