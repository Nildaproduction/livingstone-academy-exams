# Livingstone Academy Gmail setup

Authorized Academy Gmail accounts:

- `hellolivingstoneacademy@gmail.com`
- `livingstonmwaki12@gmail.com`

Either account may be connected and used by authorized staff. The connected Gmail address becomes the From address for messages sent through the dashboard.

Required Edge Function secrets:

- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_SENDER_EMAIL` — preferred login hint, set to `hellolivingstoneacademy@gmail.com`
- `GMAIL_TOKEN_ENCRYPTION_KEY` — optional dedicated encryption key; if omitted, `GMAIL_CLIENT_SECRET` is used as key material

The Google OAuth redirect URI must be:

`https://gvufphsasaalzzhfjaqt.supabase.co/functions/v1/gmail-auth`

Add this exact Authorized JavaScript origin:

`https://nildaproduction.github.io`

Required scopes:

- `https://www.googleapis.com/auth/gmail.send`
- `https://www.googleapis.com/auth/gmail.readonly`

Deploy:

```bash
supabase link --project-ref gvufphsasaalzzhfjaqt
supabase db push
supabase functions deploy gmail-auth --no-verify-jwt
supabase functions deploy gmail-send
supabase functions deploy gmail-sync
supabase functions deploy student-registration
```

Set secrets with the Supabase CLI and never place them in repository files:

```bash
supabase secrets set GMAIL_CLIENT_ID="..." GMAIL_CLIENT_SECRET="..." GMAIL_SENDER_EMAIL="hellolivingstoneacademy@gmail.com"
```

After deployment, sign in with either authorized Academy account, open the Communication Centre, and choose **Connect Gmail**. The OAuth state is time-limited and single-use. The refresh token is encrypted in `la_gmail_credentials`; the browser never receives Gmail credentials.

Use **Refresh** or leave the dashboard open for automatic mailbox synchronization. External testing OAuth refresh tokens may expire after seven days and require reconnection.

## Student invitations

The teacher dashboard's **Register student** form creates the Auth invitation through `student-registration`, writes the Academy roster through the authenticated `la_portal` invite action (`name`, `email`, `country`, and `level`), stores the admission number in the server-only invitation table, and sends the activation URL from the connected official Gmail account. This repository does not contain the remote RPC definition, so admission-number support in that RPC cannot be asserted; the integration does not send an unverified `admission_number` argument.

Students follow the single-use link on `student.html`, confirm a new password, and are redirected to their student dashboard. Invitation status becomes **Active** only after Auth reports a confirmed email and a non-empty password hash. The administrator identities receive the administrator role only after Auth confirms their email; staff operations also require server-side staff authorization.

Invitation expiry is taken from expiry metadata returned with the generated Auth link when available; the application does not assume a one-hour lifetime. If Auth does not expose an expiry, it is stored as unknown, the Auth endpoint remains authoritative for link validity, and teachers can resend the invitation. Invitation rows are server-only (RLS enabled and browser grants revoked). Teachers can resend failed or expired invitations from the status list.


## Teacher-created student activation (17 December 2026)
The registration screen can create or generate a temporary activation password. Connect the official Gmail sender in the form; registration uses the existing Academy branded mail template and the browser Gmail OAuth session to send the single-use invitation and temporary activation password. Gmail's response is logged as acceptance, not guaranteed inbox delivery. The Edge Function authenticates the teacher using the existing portal role, generates a Supabase Auth invite/recovery link, and creates the Academy roster record. The student opens the secure link, sees the verified email, enters the temporary activation password and sets their private password. New invitations are gated until the server validates their one-time activation password and the Auth password changes; the student profile is created automatically with the stored country and level. Only a bcrypt hash of the temporary password is held in the Academy database. Invitations can be renewed; the new temporary password replaces the old. The 24-hour activation password lifetime and eight-attempt limit are independent of Supabase's shorter configured OTP expiry. No permanent password is emailed. This workflow does not require the unrelated server-side Gmail OAuth credential tables or secrets; it uses the established browser sender.


## Native Supabase Auth branded email and password recovery
The portal has a dedicated forgot-password request and new-password view, supports the native PASSWORD_RECOVERY redirect and verified invite/recovery token hashes, and activates invited students using the authenticated Supabase Auth password update after server-side validation of their temporary password. The Supabase password-changed notification can use different wording for activation vs reset. The `supabase/auth-email-templates/` directory contains all 13 Academy-branded templates, a Management API configuration patch and hosted setup instructions. Hosted template configuration, custom SMTP and delivery require administrator dashboard access and actual test email delivery. Do not disable verification on public self-signups; teacher-created invitations verify the email inside the single-use link without a separate confirmation email.
