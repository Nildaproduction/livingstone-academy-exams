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

## Reservation update — 17 December 2026
- Reservations support editable Paris-local scheduling, rate and payment due date, separate actual payment timestamp, and audited deletion of unpaid unreceipted lessons. Void only an erroneous payment before deleting its class; this does not initiate a refund. Issued receipts lock underlying financial records.
- The default reservation checkbox sends a branded confirmation to the selected student's registered email through authorised Gmail. The email contains the existing Academy template, schedule, and an "Accéder à votre compte" link to the student's calendar month. No passwords are transmitted. If Gmail is not connected, the reservation is still saved and its email opens for review/authorization. Gmail acceptance is recorded; this is not proof of inbox delivery.
- The Academy classroom opens from the reservation and launches the securely hosted Google Meet call in a separate window/tab. Google Meet does not provide a supported embedded call interface in this portal. Creating a room directly uses the Meet REST API with a separate Google OAuth consent; configure the existing Google Cloud OAuth client and enable Google Meet API, or paste an existing Meet link. The Google token is not stored by the room creator.


## Native virtual classroom — 17 December 2026
The teacher's existing student record now includes that student's class reservations, class management, payment status, and homework. Reserve from the student profile to preselect the account. Students can open upcoming classes from their main portal. Existing examinations and document layouts are unchanged.
- Open a reserved lesson to enter the branded, private, one-teacher/one-student classroom. Click to enable camera/microphone or enter without media. It offers peer-to-peer WebRTC video/audio, screen sharing, chat, participant list, raised hands, fullscreen, shared whiteboard, private file sharing, lesson notes and homework assignment/submission/review.
- The `academy_native_classroom` database migration restricts room access to the signed-in teacher and assigned student. Classroom files have private storage policies. Closing a room as teacher archives its materials; the lesson status and payment remain independently managed. 
- Existing Google Meet links remain available as an external call fallback. Native classroom video is WebRTC, not an embedded Google Meet interface. Screen sharing depends on browser support. TURN relay is optional but required on some restricted networks: configure a private coturn relay using the `la_ams.classroom_relay` server-side configuration. Never expose the shared TURN secret to clients. No relay has been configured. 
- Native media streaming is not recorded. Group calls, breakout rooms, captions and automatic transcription are not included. Database authorization, signaling and test-mocked negotiation passed; a live two-device call has not been verified.
