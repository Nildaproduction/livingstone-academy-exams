# Academy Replay 2026 & Intelligence and Assurance Centre — staged design

## Change report and approval
- Additive CSS/JS mounted after AMS, with teacher dashboard, individual student record and student home entry points. No changes to existing examinations, finance mutations, accounts or reservations.
- Original Academy emblem/navy/gold design; animated slideshow, theme selector, private card PNG download and reduced-motion support.
- Reviewed history enters via private JSON selected by the teacher; all import cards are private. Never commit actual student names, grades, private financial amounts or archive files to this repository.
- Teacher checks target and selected edition, then generates. Student receives a countdown and cannot retrieve cards until server release (25 Dec 2026 00:00 Europe/Paris; 24 Dec 23:00 UTC).
- Portal figures cover recorded calendar-year activity and payments; historical evidence remains separate, overlapping records must not be added. No expense ledger or bank reconciliation, so no claim of complete annual revenue or profit.
- Backend freezes Replay writes after cutoff. A minute job can refresh metrics before cutoff; if the job misses changes, the final snapshot may be stale. No reconstruction after cutoff.
- Audit checks receipts, possible duplicates, receipt totals, past reserved classes and grants; not an independent audit or comprehensive security assessment.
- Incident collector accepts only known asset name, error category and line number after authentication. No raw messages, stack traces, secrets or request bodies. Rate limited. Staff can draft an operational email; background delivery is not enabled.
- Repair requests require fresh authenticator MFA, approval to investigate only. No arbitrary SQL, financial edits, automatic GitHub push or deployment. Export requests to review with ChatGPT or GitHub. No automated AI model connected. A later integration requires least-privilege server worker, secure credentials, protected branches, tests, explicit change approval and audit report.

## Before authorization
1. Take verified database backup including private schemas and attachments as appropriate; record current commit.
2. Apply SQL to a disposable clone, confirm existing types and profile contract. Review grants with non-admin identities. SQL has not been executed against production.
3. Test teacher/student/anonymous access, cross-student requests, inactive account, malicious input, error throttling, MFA timestamps, date cutoff and denied post-cutoff writes. Confirm aal2 token refresh. Never relax failed checks to make UI work.
4. Enable Supabase Cron only after approval; use commented schedule in SQL, check job executions and snapshot freshness before release.
5. Import each reviewed private edition and inspect preview; reconcile historical receipts and balances. Do not include private student/financial material in public exports.
6. Test existing portals, reservations, finance, grading, messaging, classroom and documents on desktop/mobile. Configure secure mail worker separately (deduplication, retry, operational recipient only).
7. Approve migration and merge change separately. Do not merge prior to tests.

## Rollback
Revert UI commit through reviewed PR; disable cron if enabled. Preserve generated records and requests. Revoke authenticated public RPC execution if necessary; do not drop schema or erase records without separate verified backup and authorization.

## Post-change report
Record request ID, approver, time, diff/commit, backup ID, tests, migration and deployment status, limitations and rollback instructions. A staged request is not proof of repair.
