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

The teacher dashboard's **Register student** form creates the Auth invitation through `student-registration`, writes the existing Academy roster through the authenticated `la_portal` RPC, records a unique admission number, and sends the activation URL from the connected official Gmail account. Students follow the single-use link on `student.html`, confirm a new password, and are redirected to their student dashboard. Invitation rows are server-only (RLS enabled and browser grants revoked); the Auth confirmation trigger updates status to Active. Teachers can resend failed or expired invitations from the status list.
