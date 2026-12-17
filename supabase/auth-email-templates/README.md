# Livingstone Academy — hosted authentication email templates

These templates reproduce the existing official Academy template (navy/gold heading, Academy logo, cream body, French instructions, official email and founder signature). The project uses native Supabase Auth email delivery. The invitation from Register student still uses the existing Gmail communication template and its single-use activation link.

## Apply to hosted project
1. Open [Authentication → Email Templates](https://supabase.com/dashboard/project/gvufphsasaalzzhfjaqt/auth/templates) in the Academy project. Copy each HTML file into the corresponding template and use the subject from `config-patch.json`. Enable **Password changed** notifications. The password notification selects activation or reset wording using a cosmetic metadata value; the invitation authorization is enforced independently by the server/database. Do not turn off email verification for public signups.
2. Alternatively apply the included JSON using the documented Supabase Management API PATCH `https://api.supabase.com/v1/projects/gvufphsasaalzzhfjaqt/config/auth`, authenticated with a project administrator's Supabase access token. Do not store that token in the repository.
3. Ensure the redirect URL allowlist contains both `https://nildaproduction.github.io/livingstone-academy-exams/student.html` and `https://nildaproduction.github.io/livingstone-academy-exams/teacher.html`. Keep any pre-existing redirect URLs used by other Academy applications.
4. Configure and verify custom SMTP from Livingstone Academy if not already configured. The built-in testing sender restricts recipients and cannot be used for production student delivery. A custom SMTP provider must authenticate the official sender address; set the display name to Livingstone Academy. Do not place app passwords or SMTP credentials in GitHub or in messages. If using Gmail, use an appropriate authorised SMTP credential, not the ordinary Gmail password. Disable link tracking.
5. Test password recovery with an authorised student/test mailbox: request link, open it, set a different password, see the portal and receive the native security notification. Test a new invited student too: the initial password-set notification should say the account is activated. The Auth notification is dispatched only when enabled and transport succeeds; the application never claims inbox delivery based merely on a successful password update.

Supabase references: https://supabase.com/docs/guides/auth/auth-email-templates and https://supabase.com/docs/guides/auth/auth-smtp.

No password is included in a native recovery or activation-success email. The manually generated one-use temporary activation password is included only in the teacher's invitation as previously requested.
