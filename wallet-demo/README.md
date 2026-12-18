# Livingstone Identity — Google Wallet specimen

This branch does not enable real Google Wallet cards in Digital Campus. It contains no student records or credentials. Google must confirm the applicable production pass category before any real issuance.

## Verified specimen test — 18 December 2026

- Dedicated Academy Cloud service account and Wallet Developer authorization accepted by Google.
- Supabase Edge Function `wallet-specimen` active; Google accepted its signed authentication, created or verified the fixed Generic class and object, and returned a signed save link.
- Google Wallet displayed the fictional specimen as **[TEST ONLY]** and confirmed **Pass added** on the Academy's authorized test account.
- Card reference `LA-SPECIMEN-001`. The QR links only to the fictional Academy preview. No student or employee data was sent.
- The class has the one-user, multiple-device holder restriction; Google may return the documented legacy enum alias.
- The public campus remains unchanged. This test is not production publishing approval.

## Reproducing the restricted test

The deployed Edge Function uses `GOOGLE_WALLET_ISSUER_ID` and `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON` from server secrets. It uses the exact default named Supabase secret key from `SUPABASE_SECRET_KEYS` for service-to-service authorization; public keys, anonymous users and student JWTs cannot call it. Deploy **only this function** with `supabase functions deploy wallet-specimen --no-verify-jwt`; its handler performs its own explicit authorization before making an external call. Do not disable JWT verification for other functions.

From its Supabase Dashboard Test panel, choose POST, add the built-in secret-key header and submit `{"action":"create_specimen"}`. The response is restricted to the fixed fictional specimen and is not a general signing or pass-issuance endpoint. Never copy credentials into chat or GitHub. The test object is single-holder restricted and is already saved by the Academy test account.

For offline review: `GOOGLE_WALLET_ISSUER_ID='YOUR_ISSUER_ID' node wallet-demo/specimen.mjs` outputs unsigned fixture JSON without sending anything to Google.

## Remaining release gates

- Google confirms appropriate Generic or Generic Private pass category, eligibility and privacy requirements for institutional IDs including minors.
- Implement authenticated server-side issuance from the requesting user's active card; do not trust client identity fields. Minimize transmitted fields and use an opaque verification reference.
- Revoke or update Wallet objects when an underlying ID expires, is revoked or is renewed. Verify sharing and access controls and test the mobile app.
- Request publishing only after required testing and Google approval. Do not issue to real students or employees before approval, privacy checks and any required consent.

References: https://developers.google.com/wallet/generic/use-cases/create ; https://developers.google.com/wallet/generic-private-pass ; https://developers.google.com/wallet/generic/getting-started/auth/rest ; https://supabase.com/docs/guides/functions/auth .
