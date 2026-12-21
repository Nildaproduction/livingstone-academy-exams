# Livingstone Pay — test environment and payment acknowledgments

The standalone `livingstone-pay-sandbox.html` is linked from the teacher Finance Centre. It uses fictional TC balances, mock cards, family and partner allocations, library purchases, and simulated receipts. It has no real payment provider, database connection, actual email sends or personal data. Local browser storage is only for demonstration, not a secure financial ledger.

## Existing Academy Finance Centre

The additive database migration in payment-ack.sql was applied to the Academy database. Starting at midnight 23 December 2026 Europe/Paris, actual new teacher-confirmed payments produce numbered payment acknowledgments. No retroactive acknowledgments or emails. Confirm one class or up to 50 unpaid reserved/completed lessons for the same student, using the exact stored amount and actual received date. Partial and excess payments are not accepted by this flow. No funds move.

The student can download their own confirmation PDF. The official Academy Gmail template sends the French acknowledgment and attachment to the registered account email using the existing authorized Gmail connection. An offline or expired connection leaves a pending email; reconnect in Communication Centre and send it from Finance Centre. Ambiguous deliveries require checking Gmail Sent before retry; no automatic retry. Corrections invalidate old acknowledgments. Monthly numbered receipts for completed and paid lessons are unchanged and reviewed before emailing; they are not new payments.

## Review and tests

- [x] Sandbox balance conservation, integer ledger, insufficient funds, spending limits, freeze/unfreeze, local storage, library purchases and mock statements.
- [x] Database rollback fixtures: exact batch payment, permissions, cutoff, duplicate confirmation/claim prevention, pending/review/sent states, void invalidation.
- [x] Mock email tests: disconnected Gmail, date gate, content, duplicate claim, prepare failure, ambiguous acceptance and log failure.
- [ ] Real Gmail acceptance on the first eligible real payment; no actual emails sent in testing.
- [ ] Production server-side test ledger/identity and parent/guardian permissions, partner tenant isolation, future payment-provider integration.

No banking or withdrawal service is implemented. Keep the test wallets separate from production finance.
