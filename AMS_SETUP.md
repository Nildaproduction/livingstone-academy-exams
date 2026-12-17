# Livingstone Academy — Academic Management System

The two existing examination portal pages load an additive AMS module. Current authentication, exams, report cards, certificates and communication templates are preserved.

## Teacher workflow

1. Open AMS in the existing teacher portal. In Reservations, choose a registered student, a Paris-local date/time, duration, hourly EUR rate and optional weekly recurrence. Paste a Google Meet room URL (the system does not create the meeting).
2. Mark a held class completed. Confirm each received payment once, with its actual method and optional reference. Finance separates confirmed revenue, completed unpaid classes and reserved unpaid classes.
3. In Receipts, choose the student and lesson month, review completed paid classes and approve issuance. An immutable receipt snapshots individual lesson amounts. A completed paid class can appear on only one receipt. Download a branded PDF or review an email with the PDF attached. Gmail authorization is required to send.
4. Add notes as text or import a TXT file. Review the email with notes and outstanding homework PDFs attached. Assign homework with optional online exact-answer questions and private marking rubric. Students can submit answers and/or PDF, JPG, PNG or TXT (5 MB max). Review suggested marks, uploaded work and feedback; explicitly release grades.
5. Select a published exam, the homework academic period and a homework weight from 1–99%, then review and release a combined result. Existing raw examination marks remain unchanged. The homework average uses equally weighted released assignment percentages. All assignments in the selected period must be graded and released.

## Student workflow

Existing student account -> Mon espace de cours. Calendar and Join class link; notes and homework; payment records and issued receipts; actual examination, attendance and submission progress rings; released term results. No data is displayed as a fictitious percentage.

## Deployment and limitations

Database migrations are applied and the public wrapper RPCs are restricted to verified signed-in accounts. The private schema uses explicit teacher and student authorization. Homework file storage is private. There is no automatic payment collection, refund workflow, Google Meet recording/transcription, OCR of uploads, background email sending, or scheduled monthly receipt issuance in this release. Gmail delivery depends on the existing browser authorization. Do not put real student records in this public repository.

The pre-AMS GitHub backup branch is `backup-before-ams-2026-12-17`. A restricted in-database copy of 12 existing application tables is in `la_backup_20261217`; this is not a complete independent database backup and does not include Auth or object storage.
