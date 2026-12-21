# Livingstone Pay — Phase 1 simulation

Open `livingstone-pay-sandbox.html` in a browser (download the raw HTML; the Academy emblem is embedded). This file is intentionally separate from the real student portal and production Finance Centre. It is not deployed from this branch. The demonstration uses TC (fictional test credits), integer hundredths and fictional account/card IDs. No personal data, genuine financial instrument, live balance, provider credential, email send or production database connection is used. Local browser storage is not a secure ledger or identity system. The browser may reject simultaneous stale-tab writes; it is not transactional across devices.

## Review checklist

- [x] Lesson payment quantities at demo rates 8 and 12 TC per lesson.
- [x] Instant test receipt, simulated acknowledgment email preview, print/save PDF.
- [x] Parent-to-student top-up; relative-to-parent transfer; executive-to-partner test allocation.
- [x] Executive and learner simulated cards, freeze/unfreeze, per-purchase limits.
- [x] Fictional Academy library purchases.
- [x] Monthly wallet statement references original receipts; does not charge twice.
- [x] Integer ledger checks, insufficient funds, same-browser persistence and balance conservation.
- [ ] Full browser layout/interaction acceptance test (the local browser executable was unavailable; automated ledger and mocked DOM tests passed).
- [ ] Teacher approval of receipt wording and deployment of any real Finance Centre feature.
- [ ] Production identity, parent/guardian permissions, academy isolation, audit log and server-side transaction controls.
- [ ] Payment institution/provider integration and applicable legal assessment; beyond the simulation.

## Production receipt design (not implemented)

An authorized teacher verifies an incoming external payment, then records payer, actual amount, currency, received date, unique external reference, intended student, and allocation to one or more lessons. Use the *actual* lesson rates and amounts stored on the reservation records, not a hard-coded assumption. Support partial, split, and advance payments. Unallocated funds are a separate prepaid credit liability, not automatically completed lesson revenue. Preserve existing confirmed records and receipt numbers.

The database transaction records a payment event and allocations with an idempotency key, generates a unique acknowledgment number, and enqueues the Academy-branded French/English email to the authorized payer/contact. The outbox stores send state, error and retry history so a failed email never confirms the money again. Do not send mail during sandbox testing. A completed and paid lesson can be included in the monthly consolidated receipt once; the receipt refers to payment acknowledgments rather than charging again. Corrections/refunds append audit events instead of erasing history. The teacher previews final monthly documents and reviews before sending. No live payment gateway, transfers or cards until the user authorizes a separate release and a suitable regulated provider is selected.

## Roadmap

1. Integrate the payment acknowledgment workflow with the current Finance Centre and approved communication template; keep monthly receipts.
2. Implement server-side sandbox double-entry ledger and authenticated role/tenant boundaries; test virtual accounts and credits without cash.
3. Introduce guardian controls and library ordering with review, stock and delivery.
4. Only after legal and provider review, evaluate real collections (and later card issuance/transfers/withdrawals) with a regulated provider. Academy IDs remain separate from financial credentials.
