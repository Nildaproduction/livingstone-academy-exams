# Livingstone Identity — Google Wallet

The original print/PDF card remains the canonical identity. Google Wallet displays a Generic membership pass with the academy crest, an opaque QR and expiry; no name, email, birthdate, grade, address or raw Academy user ID goes to Google. The QR opens the existing signed-in identity verification route. The pass alone does not certify membership. One Google account may save the object, across its devices; an authorised guardian can save it for a child. No wallet object is issued automatically.

Edge function `wallet-identity`: existing Supabase Auth validates bearer sessions and the `la_identity` RPC authorizes the caller's own active card. `test_specimen` accepts only the project operator secret and creates a fictional specimen. `sync` authorizes the existing admin RPC and updates an existing Google object following identity renew/revoke in the portal. API failures leave authoritative Academy verification intact; an old offline wallet display is not proof of identity. Expiration is provided to Google. Membership changes outside the identity administration page may leave a cached pass display until it is refreshed; the protected verification route remains authoritative.

Google service account credentials remain in Supabase secrets. The function validates the identity of the configured signer; no service key is required by the browser. The Generic membership class is distinct from the historical specimen class. Revocation and renewal preserve the stable hashed card identifier and update the QR on Google when the card is synchronized.

Verified locally: endpoint authorization, privacy-minimized payload, signature, idempotency, expired/revoked refusal, renewal/revocation, phone-size preview and mock save navigation.
Verified live: Google OAuth, class creation, object creation and read-back, signed link accepted by Google Wallet, fictional specimen saved to the Academy account. No student's personal information was sent or real pass created in the test.

Rollback: revert the identity page and JS commit together; the separate server function can be disabled. Existing Academy identity verification and print/PDF cards remain usable; saved passes should always be verified through the portal.
