# Progress

One line per merged PR: date · PR · what changed · kanban task.

- 2026-10-17 · PR #34 · ADR 0001: books and activity log audit (append-only triggers, Books check, no nightly check) · t_182bf909
- 2026-10-18 · PR #35 · docs: PLAN-v1 (v1 completion plan and task graph) · t_ae1694d7
- 2026-10-18 · PR #36 · DB enforces append-only books (triggers on ledger/stock/wallet/supplier/dispatch/order-event/activity-log tables, no delete on orders/receipts) + stock_movements actor check · t_49d4386e
- 2026-10-18 · PR #38 · Admin Books check report (invariants I1–I9, I11, I12, read-only) · t_b5101da1
- 2026-10-18 · PR #37 · Role nav and default tabs: per-role Orders default tab, Stock/Payments tab, one-shop ledger redirect · t_a20b5f83
- 2026-10-18 · PR #40 · seed:demo writes activity-log rows for everything it creates (Books check all ✓ on demo data) · t_a18ea377
- 2026-10-18 · PR #39 · Sales shortcuts: Home Record payment, retailer sheet Record payment/New order with ?retailer prefill, picker overlay fix, order retailer label · t_dae52ece
- 2026-10-18 · PR #41 · Polish: payment form retailer picker matches order form (label + chevron), retailer details re-indent · t_10ee41ab
- 2026-10-18 · PR #43 · Deactivating a sales person who has shops is refused; shops whose rep is inactive count in Home's Without sales person card and notify admin · t_661eff2f
- 2026-10-18 · PR #42 · Decision cards: dispatch card opens sheet + truck chips + take-from only places with enough bags; one Reject/Confirm layout on approvals, receipts verify, wallet; Verify/Confirm verbs, Cash recorded chip, handover pending error · t_15362fe7
- 2026-10-18 · PR #45 · Admin Home To do/Overview captions, More grouped (Money, Goods, People, Records, Account) + Books check row, Stock action tiles 2×2 · t_cc4e3a09
- 2026-10-18 · PR #46 · Polish: Verify online reject form inline in the card, wallet sheets use the Dispatch header rhythm, one "Reason for rejecting" label · t_e5e891d9
- 2026-10-18 · PR #47 · PageHeader on every screen (Home excepted), 48px back chevron on sub-screens replacing right-side back links, status chip on order/receipt title row, Account one Save per card, /admin kit page removed · t_aff01680
- 2026-10-18 · PR #44 · Rate box takes paise exactly (335.50; stray dot/comma never 100× a rate); rate change shows Unsent bags + Order total; rate-fill notification titled Ready to approve · t_05bc3877
- 2026-10-18 · PR #48 · Admin forms and row actions: purchase order with RateField cost, adjust reasons 2×2, labelled truck fields, Godowns/Catalogue/Users rows open one sheet with ConfirmStep, Users All tab + count badges + masked password, Off chip only on switched-off rows · t_45b3f658
- 2026-10-18 · PR #49 · Tokens, formats, motion: Approvals moss / Users+Staff slate (no violet), true minus and ₹0.00 for zero, hidePaise in lists, bag separators + "1 day", scrollbars hidden with edge fade, supplier statement stacked, 200ms fades with 30ms × 6 stagger and no card fade on first paint · t_598b6c73
- 2026-10-18 · PR #50 · Stock report "± moved" column shows bags moved in / out of places (godown↔truck), not the always-0 net · t_deda7253
- 2026-10-20 · PR #51 · Launch QA cement v1: master 94ad6bd deployed and CI green; local click-through at 390px for all 5 roles, 8 reports, Books check 11/11 OK, QA and design audit items confirmed fixed or parked in PLAN-v1; prod Books check left to the owner (no admin login for bots) · t_172b7a02
- 2026-10-24 · PR #52 · Order form shows stock and the shop's last rate with a ₹10 warning (also on fill rate and approval), orders search and Load more past 100, searchable statement shop picker, error / offline / not-found pages, static skeleton, no extra "Ready to approve" ping, ledger list shows .00 · t_d6c8855b
- 2026-10-24 · PR #54 · v2 A1+A2: shop master (owner, alt phone, address, area list, pincode, GPS, category, opened on, GSTIN stored only) + credit limit/days/status with append-only credit history; idea.md v2, PLAN-v2 · t_ef984cd2
- 2026-10-24 · PR #53 · Reports: CSV export (BOM, formula guard, admin-only, audit row) for Sales/Dues/Statement/Cash/Supplier, date presets (IST, FY Apr–Mar), previous-period compare on Sales and Cash totals · t_c8cc8042
- 2026-10-24 · PR #55 · v2 A3+A4: order deliver to shop/site, site address, receiver, needed-by date, source; staff_note (never sent to a shop) / shop_note split with backfill; reason codes + optional note on reject, cancel, rate change, payment reject/reversal, stock correction (ReasonPicker); receipt_reversal ledger kind · t_447fcc4c
- 2026-10-24 · PR #56 · v2 C3+C4: Dues screen is the overdue call list (tap to call, per-shop credit days, FIFO, switched-off shops stay, sales see own shops only), Sales Home My numbers + Collect today, Accounts/Logistics Home show age of oldest pending item, godown days-of-cover · t_d1d97536
- 2026-10-24 · PR #57 · v2 C8: Stock report by place for the dates (opening, in, out, closing, CSV) and Damage and loss ₹ report by reason and place (average purchase cost, integer paise, CSV) · t_bddc7c20
- 2026-10-24 · PR #58 · v2 A5+A6: purchase invoice no + date (supplier entry date), truck/driver/phone on every purchase, billed vs received with linked transit short/burst adjustments + claim status, freight + unloading → landed cost per bag (profit report), driver phone required on purchase + dispatch with tap-to-call · t_8e4e3f32
- 2026-10-24 · PR #59 · v2 B3+B5: deactivate/delete/role-drop and new cash or handover requests lock the staff row (ban written in the same transaction, switched-off people refused, books check I9 flags cash with a switched-off person, DB race test), turning off a shop that owes needs a reason (dues + reason in the activity row), shops that still owe stay in the payment picker, a sales person change logs the dues handed over · t_d7094f25
- 2026-10-24 · PR #60 · v2 C1+C2: owner Home — today/MTD sales, margin per bag at landed cost, collections by mode, outstanding, overdue %, DSO, stock value, top 10 overdue, cash with staff + age, pending ages, supplier balances, shops with no limit · t_54ca8104
- 2026-10-24 · PR #61 · v2 A7: online payment method (UPI/NEFT/RTGS/IMPS), received-into bank account (admin list /bank-accounts), payer name, note on cash too; received_on (staff ≤ 2 days back, admin any with reason) used by ledger, statement, aging and last payment · t_2427d074
- 2026-10-24 · PR #63 · fix: /reports and dues aging crashed since PR #61 (range end Date sent raw to postgres-js against the ledger-moment sql); now bound as timestamptz, DB test for the aging query · t_893f39dd
- 2026-10-24 · PR #62 · v2 B1: credit check at approval — exposure (dues + not sent + this order) vs limit, oldest overdue, last payment on the approval card; over limit / overdue / hold / blocked = red, approve only with an override reason (checked in the transaction after locking the shop, DB race test), credit_overrides table (append-only), admins told, Reports → Credit overrides, owner Home overrides row · t_98a4e855
- 2026-10-24 · PR #64 · v2 polish: payment shop picker marks switched-off shops that still owe as "Shop · Place · Off" (sheet + selected button, long names wrap at 390px) · t_bb32d5a5
- 2026-10-24 · PR #65 · v2 B2: admin-only reversals with a reason code — reverse a load in full or take back returned bags into a godown/truck (minus-bags dispatch row + return stock movement + dispatch_reversal ledger credit at the load's rate, order status worked out again, cancelled stays cancelled), reverse a purchase in full or part (purchase_reversal movement + supplier credit at invoice cost, ≤ received and ≤ stock at the place); DB guard triggers + locks (concurrency DB test), FIFO aging cancels the reversed load's own debit, books check I2/I3/I4/I6/I12 cover reversals, landed-cost average nets reversals, Reverse sheets on the order page and Purchases list · t_6d306041
- 2026-10-24 · docs · v2 launch QA: click-through at 390px as admin, accounts, sales, logistics and retailer on a seed:demo stack (credit override, reversals, hints, overdue list, owner Home v2, reports + CSV, retailer never sees staff notes); Books check 11/11, prod /api/health ok, master CI green; no FAILs · t_0a5e3925
- 2026-10-26 · PR #67 · deps: weekly same-major bumps (next 16.4.3, better-auth/auth/@better-auth/drizzle-adapter 1.7.12, lucide-react, shadcn, dotenv, eslint-config-next); lint/typecheck/test/build green on Node 24, sign-in + session checked · t_cf0f0fd5
- 2026-10-28 · PR #70 · Trucks list (add truck + driver, switch on/off with audit, a loaded truck can't be switched off, loaded/standing counts on switched-on trucks), purchase source chips saved in the note (Direct Site mode dropped), truck pick list on purchase, Stock counters (godown bags, standing, loaded, sent today from 00:00 IST), Retailer/Contractor filter tabs on shops (all 5 categories kept); by dhiru2, fixes t_06531fc5
- 2026-11-03 · PR #71 · deps: weekly same-major bumps (better-auth/auth/@better-auth/drizzle-adapter 1.7.15, lucide-react 1.66, resend 6.37.0, shadcn 4.23); lint/typecheck/test/build green on Node 24 (no CI checks on bot branch) · t_2fd03592
- 2026-11-11 · ops · lint: silence react-hooks/set-state-in-effect on the one-shot ?order= deep link in dispatch-view (CI lint error since eslint-config-next bump); lint/typecheck/test/build green on Node 24
- 2026-11 · direct commits (not logged one by one) · simplified role homes, Stock on Wheels, purchase with up to two products per truck, order quantity edit with re-approval, cheques and payment proof, TRK/DSP tracking IDs, purchase/transfer/dispatch alerts with live bell, post-action dialog, back arrow hidden, accountant opens reports, Android wrapper. Reviewed on 2026-11-16; follow-ups are in PLAN-v3.
- 2026-11-16 · docs · PLAN-v3 agreed with the owner (decisions, stages 0–4, how we work); idea.md brought in line with the code
- 2026-11-16 · v3 Stage 1.1 · Purchase: truck is locked then checked empty for every purchase (typed or picked), 2-product and loaded-truck rules in purchase-rules with tests, loaded-truck warning under Truck number in plain English, success pop-up in plain English with 48px buttons and no "!"
- 2026-11-16 · v3 Stage 1.2 · Order quantity edit: permission in the matrix (editOrderBags), more bags on an approved order always go back for approval and the approvers are told, partly dispatched orders only go down and become Dispatched when cut to the bags sent, upper bag limit, note checked, status change in the activity row; an order can hold more than one credit override (migration 0050); stale cancel comments fixed
- 2026-11-16 · v3 Stage 1.3 · No acting as others: the sign-in library's 15 admin web addresses (act as a user, set role, set password, remove user...) and the direct name / password / email addresses are switched off (auth-closed-paths, with a test that fails if a library update adds a new admin address); own password change, Forgot password and admin temporary passwords each write an activity row; an admin cannot set another admin's password or email
- 2026-11-16 · v3 Stage 1.4 · Blocked shop at dispatch: red "Blocked" chip on the dispatch list and a red "Shop is blocked" box in the dispatch sheet (dispatch still allowed, no extra step); the activity row says "while the shop is blocked"; admins, accounts and the shop's sales person get "Dispatched to blocked shop"; On hold does not warn

## v3 checklist (see `docs/PLAN-v3.md`)

A fresh session starts here: read `docs/PLAN-v3.md`, then this list, and continue at **Next up**.

**Next up:** Stage 2, short forms with "More details"; show the owner picture options before building.

- [x] Stage 0: plan and spec documented
- [x] Stage 1: safety and accountability
  - [x] 1 Empty-truck check on purchase
  - [x] 2 Quantity edit rules
  - [x] 3 No acting as other users
  - [x] 4 Blocked shop warning at dispatch
  - [x] 5 Accountant and reports: owner decided the accountant sees every report, no change needed
  - [x] 6 Shop dues for sales and logistics: owner decided to keep as today, no change needed
  - [x] 7 Logging gaps (driver changes typed on a purchase, dispatch or move are logged with old and new driver)
  - [x] 8 Database protection: shops and trucks cannot be deleted, a user with history cannot be deleted (migration 0051; purchases were already covered by 0040)
  - [x] 9 Database tests run on GitHub (`.github/workflows/db-tests.yml`, own file so kit-update keeps it; tests migrate the database themselves)
  - [x] 9b Database tests for the main saves: the real actions run against the test database (`src/test/save-actions.db.test.ts`; sign-in and database swapped by `src/test/save-kit.ts`)
  - [x] 10 Bell checks every 20 seconds (not in the background) and counts all unread; stale cheque test titles fixed
- [ ] Stage 2: simple staff screens (back arrow, homes, short forms, plain words, one success pattern)
  - [x] Back arrow on every inner screen (More screens go back to More, Notifications to Home, Home-button screens to Home)
  - [x] Home screens for all five roles (coloured job buttons, "Waiting for you", bottom bar is Home and More only, owner detail on `/business`)
  - [ ] Short forms with "More details" (new order done; shop, payment, purchase, dispatch still to do)
  - [ ] Screen-by-screen walk-through with the owner (one screen at a time, picture options before layout changes)
    - [x] Sign in (heading, tab name), Home (no refresh icon; a shop under "Collect from" opens its ledger)
    - [x] Shop ledger as a passbook: amount owed, Collect, one line per entry
    - [x] New order: pick cement, rate hint, total line
    - [x] Orders list: one short row per order, newest first, one status tag that says whose turn it is
    - [x] Single order: order card, send-to card with tap-to-call, history folded, one main button (Approve or Send goods), small links for Change bags, Change rate, Collect payment, Reject, Cancel
    - [x] Collect payment, shop dues, accountant, logistics and shop owner screens
    - [x] Owner screens: Business overview (four tiles, Watch list, balances, cement strip), Reports as a grouped list with one-tap dates, new Cement report (by cement, brand, type), Activity and Users tidied
    - [x] Shops as rows with a call button (late shops in red), Godowns as rows that open their own page, small fixes on Suppliers, Bank accounts, Areas, Catalogue
  - [ ] Plain words (no jargon, no Hindi or Hinglish)
  - [ ] One success pattern
- [ ] Stage 3: owner Dashboard, charts, new reports, Exceptions report, Excel and PDF
- [ ] Stage 4: day book, WhatsApp statement, sales targets, proof of delivery, instant alerts (push instead of the 20-second check)
