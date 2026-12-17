import { allowedGmailAccount, authorizedRequest, corsHeaders, encryptSecret, getAdminClient, GMAIL_SCOPES, GOOGLE_AUTH_URL, GOOGLE_TOKEN_URL, isAuthorizedStaff, json, OFFICIAL_EMAIL } from "../_shared/gmail.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(origin) });

  try {
    const admin = await getAdminClient();

    if (req.method === "GET") {
      const url = new URL(req.url);
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const oauthError = url.searchParams.get("error");
      if (!state) throw new Error("Missing OAuth state.");
      const now = new Date();
      const { data: stateRow, error } = await admin
        .from("la_gmail_oauth_state").select("*").eq("state", state).is("used_at", null)
        .gt("expires_at", now.toISOString()).maybeSingle();
      if (error || !stateRow) throw new Error("Invalid or expired OAuth state.");
      const mark = await admin.from("la_gmail_oauth_state").update({ used_at: now.toISOString() }).eq("state", state).is("used_at", null).select("state").maybeSingle();
      if (mark.error || !mark.data) throw new Error("OAuth state was already used or could not be consumed.");
      if (oauthError) throw new Error(`Google authorization failed: ${oauthError}`);
      if (!code) throw new Error("Missing authorization code.");

      const clientId = Deno.env.get("GMAIL_CLIENT_ID");
      const clientSecret = Deno.env.get("GMAIL_CLIENT_SECRET");
      if (!clientId || !clientSecret) throw new Error("Gmail OAuth configuration unavailable.");
      const redirectUri = `${Deno.env.get("SUPABASE_URL")}/functions/v1/gmail-auth`;
      const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
      });
      const tokens = await tokenResponse.json();
      if (!tokenResponse.ok) throw new Error("Google rejected the authorization code.");
      if (!tokens.refresh_token) throw new Error("No refresh token was returned. Revoke prior access and reconnect.");

      const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (!profileResponse.ok) throw new Error("Could not verify the Gmail account.");
      const profile = await profileResponse.json();
      if (!allowedGmailAccount(profile.email)) throw new Error("Only an authorized Livingstone Academy Gmail account may be connected.");

      const expiresAt = new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString();
      const { error: credentialError } = await admin.from("la_gmail_credentials").upsert({
        user_id: stateRow.user_id,
        gmail_email: String(profile.email).toLowerCase(),
        encrypted_refresh_token: await encryptSecret(tokens.refresh_token),
        encrypted_access_token: await encryptSecret(tokens.access_token),
        access_token_expires_at: expiresAt,
        refresh_needs_reconnect: false,
        status: "connected",
        sync_error: null,
        updated_at: new Date().toISOString(),
      });
      if (credentialError) throw new Error("Could not store Gmail authorization.");
      return new Response(`<!doctype html><meta charset="utf-8"><title>Gmail connected</title><p>Livingstone Academy Gmail connected securely. You can close this window.</p><script>if(window.opener)window.opener.postMessage({type:'la-gmail-connected'},'https://nildaproduction.github.io');window.close()</script>`, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    if (req.method !== "POST") return json(req, { error: "Method not allowed." }, 405);
    const { user, token } = await authorizedRequest(req);
    if (!(await isAuthorizedStaff(admin, user, token))) return json(req, { error: "Forbidden." }, 403);
    const body = await req.json().catch(() => ({}));

    if (body.action === "status") {
      const { data } = await admin.from("la_gmail_credentials").select("gmail_email,status,refresh_needs_reconnect,last_sync_at,sync_error,access_token_expires_at").eq("user_id", user.id).maybeSingle();
      return json(req, { connected: !!data && data.status === "connected", ...data });
    }
    if (body.action === "disconnect") {
      await admin.from("la_gmail_credentials").delete().eq("user_id", user.id);
      return json(req, { connected: false });
    }
    if (body.action !== "authorize") return json(req, { error: "Unknown action." }, 400);

    const stateBytes = crypto.getRandomValues(new Uint8Array(32));
    const state = Array.from(stateBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { error: stateError } = await admin.from("la_gmail_oauth_state").insert({ state, user_id: user.id, expires_at: expiresAt });
    if (stateError) throw new Error("Could not create OAuth state.");
    const clientId = Deno.env.get("GMAIL_CLIENT_ID");
    if (!clientId) throw new Error("Gmail OAuth configuration unavailable.");
    const redirectUri = `${Deno.env.get("SUPABASE_URL")}/functions/v1/gmail-auth`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      login_hint: Deno.env.get("GMAIL_SENDER_EMAIL") || OFFICIAL_EMAIL,
      state,
      scope: GMAIL_SCOPES.join(" "),
    });
    return json(req, { authorizationUrl: `${GOOGLE_AUTH_URL}?${params}` });
  } catch (error) {
    return json(req, { error: error instanceof Error ? error.message : "Gmail authorization failed." }, 400);
  }
});
