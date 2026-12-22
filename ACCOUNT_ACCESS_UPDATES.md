# Account access and Academy updates

## Teacher workflow
- In Communication Centre, select **Account access & password assistance** and choose a registered student. The template uses the registered account address and includes a branded access button, a password recovery button and the optional Student Access Guide PDF.
- The guide is reusable. The reset button opens the existing student portal recovery form; enter the registered email and then follow the one-use recovery message issued by Supabase. An established password is never recovered, displayed or stored by this feature.
- **Academy updates / new features** is a separate editable template. Replace every placeholder with a verified release fact, preview and send to the intended registered contact. Do not send any announcement about an unavailable feature as if it is live.
- No email is sent simply by choosing a template or deploying a website.

## Future work (not enabled by this change)
- Managed Academy email: register an eligible domain owned by the Academy, configure its mail service and aliases, and verify account migration and parent consent. An example format is `firstname.lastname@students.livingstoneacademy.example` (reserved example only; not a real mailbox or sign-in address).
- Automated release notices: add an administrator-approved release record, a verified audience (parents, adult students, staff), per-recipient deduplication, a secure server-side sender and a delivery log. Only announce approved and deployed features; exclude internal security changes and private student data. Do not trigger emails for every GitHub commit.
- Digital library: implement authenticated access to authorized resources under current student accounts, not a new email domain prerequisite.
