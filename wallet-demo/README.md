# Livingstone Identity — Google Wallet specimen

This branch is an **offline draft only**. It does not enable Google Wallet on Digital Campus and contains no student records or credentials. The proposed Generic test payload is not a claim that this is the right production pass type; Google must confirm classification before any real issuance.

Run with Node.js: `GOOGLE_WALLET_ISSUER_ID='YOUR_ISSUER_ID' node wallet-demo/specimen.mjs`. The output comprises unsigned GenericClass and GenericObject JSON. It does not send anything to Google. The QR points to the existing fictional preview, not an active verification token. The class is designed to restrict saving an object to one Google account across its devices; actual behavior must be tested in Wallet.

## Remaining prerequisites

- Google confirms appropriate Generic or Generic Private pass category, eligibility and privacy requirements for institutional IDs including minors.
- Enable Google Wallet API in a dedicated Cloud project; set up a service account and authorize it as Wallet Developer (never grant broad project roles unnecessarily). Store signing credentials only in approved server-side secrets.
- Create the test class/object only under the Academy issuer and in demo mode; use an authorized adult test account. Confirm the appearance, save behavior, and screenshot specimens for publishing review.
- Implement authenticated server-side issuance from `la_identity('mine')`; do not trust client identity fields. Check active card and expiry, restrict access to the requesting user, use opaque verification reference and minimize transmitted fields.
- Revoke or update Wallet objects when the underlying ID expires, is revoked or is renewed. Verify sharing and access checks and test the actual mobile app.
- Request publishing only following testing and applicable Google approval. Do not issue to real students before approval, privacy checks and any required consent.
- Do not paste private keys in chat or commit them to GitHub.

References: https://developers.google.com/wallet/generic/use-cases/create ; https://developers.google.com/wallet/generic-private-pass ; https://developers.google.com/wallet/generic/getting-started/auth/rest ; https://developers.google.com/wallet/reference/rest/v1/genericobject ; https://developers.google.com/wallet/reference/rest/v1/genericclass .
