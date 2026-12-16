# Livingstone Academy Gmail setup

Official sender: livingstonmwaki12@gmail.com.
The teacher portal uses Google Identity Services' browser token model. No Google password, client secret, refresh token or access token is stored in the repository or database. The public OAuth client ID is saved locally in the teacher's browser, and access tokens are held in memory for the current session.

1. Create or select a project in Google Cloud Console.
2. Enable the Gmail API: https://console.cloud.google.com/apis/library/gmail.googleapis.com
3. Configure Google Auth Platform branding and External audience (Testing), and add the official sender as a test user.
4. Configure scopes: https://www.googleapis.com/auth/gmail.send and https://www.googleapis.com/auth/userinfo.email.
5. Create a Web application OAuth client at https://console.cloud.google.com/auth/clients. Add exactly https://nildaproduction.github.io to Authorized JavaScript origins (no path or trailing slash). No redirect URI is necessary for this popup token flow.
6. In the authenticated teacher portal, open Communication Centre, expand Google OAuth setup, paste only the public client ID, save, then click Connect Gmail. Authorise the official sender.
7. Review a message and its attachments and click Send via Gmail. Confirm the recipient and subject. Gmail acceptance is displayed with a message ID. Acceptance is not proof of delivery.
8. If authorisation expires, reconnect. Disconnect Gmail or log out when finished.

No reading or modification of existing Gmail messages is requested. Draft export remains available without Google authorisation. The application's sender verification checks the Google userinfo email against the official sender. Test the integration with a non-sensitive message before emailing student records. Google verification may be required to move beyond testing. Persistent communication history and protected welcome PDFs are separate features not yet implemented.

Official documentation: https://developers.google.com/identity/oauth2/web/guides/use-token-model and https://developers.google.com/workspace/gmail/api/guides/sending.
