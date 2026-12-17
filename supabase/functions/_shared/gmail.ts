export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];
export const OFFICIAL_EMAIL = "hellolivingstoneacademy@gmail.com";
export const ALLOWED_GMAIL_ACCOUNTS = [
  "hellolivingstoneacademy@gmail.com",
  "livingstonmwaki12@gmail.com",
  (Deno.env.get("GMAIL_SENDER_EMAIL") || "").toLowerCase(),
].filter((email, index, all) => email && all.indexOf(email) === index);
export function allowedGmailAccount(email: string) {
  return ALLOWED_GMAIL_ACCOUNTS.includes(String(email || "").toLowerCase());
}
export const ALLOWED_ORIGIN = "https://nildaproduction.github.io";

export function corsHeaders(origin = "") {
  return {
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  };
}

export async function authorizedRequest(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("Authentication required.");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) throw new Error("Supabase configuration unavailable.");
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
  });
  if (!response.ok) throw new Error("Invalid or expired session.");
  const user = await response.json();
  if (!user?.id) throw new Error("Invalid session.");
  if (!isVerifiedSupabaseIdentity(user)) throw new Error("Verify your email address before using administrative operations.");
  return { user, token };
}

export function isVerifiedSupabaseIdentity(user: any) {
  return Boolean(user?.email_confirmed_at || user?.confirmed_at);
}

export async function isAuthorizedStaff(supabaseAdmin: any, user: any, sessionToken?: string) {
  const { data, error } = await supabaseAdmin
    .from("la_user_roles")
    .select("role")
    .eq("user_id", user.id)
    .in("role", ["administrator", "teacher"])
    .maybeSingle();
  if (error) throw error;
  if (data) return true;
  if (!sessionToken) return false;
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) throw new Error("Supabase configuration unavailable.");
  const profileResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/la_portal`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_action: "profile", p_data: {} }),
  });
  if (!profileResponse.ok) throw new Error("Could not verify teacher permissions.");
  const profile = await profileResponse.json();
  return profile?.teacher === true;
}

export function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req.headers.get("origin") || ""), "Content-Type": "application/json" },
  });
}

export async function getAdminClient() {
  const { createClient } = await import("npm:@supabase/supabase-js@2.49.4");
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRole) throw new Error("Server configuration unavailable.");
  return createClient(url, serviceRole, { auth: { persistSession: false } });
}

export async function encryptSecret(value: string) {
  const keyMaterial = Deno.env.get("GMAIL_TOKEN_ENCRYPTION_KEY") || Deno.env.get("GMAIL_CLIENT_SECRET");
  if (!keyMaterial) throw new Error("Gmail credential encryption is not configured.");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyMaterial));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return `${btoa(String.fromCharCode(...iv))}.${btoa(String.fromCharCode(...new Uint8Array(ciphertext)))}`;
}

export async function decryptSecret(value: string) {
  const keyMaterial = Deno.env.get("GMAIL_TOKEN_ENCRYPTION_KEY") || Deno.env.get("GMAIL_CLIENT_SECRET");
  if (!keyMaterial) throw new Error("Gmail credential encryption is not configured.");
  const [ivText, cipherText] = value.split(".");
  if (!ivText || !cipherText) throw new Error("Invalid stored credential.");
  const decode = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyMaterial));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(ivText) }, key, decode(cipherText));
  return new TextDecoder().decode(plaintext);
}

export async function getValidGmailAccessToken(admin: any, userId: string) {
  const { data: credential, error } = await admin
    .from("la_gmail_credentials")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!credential || credential.status !== "connected") throw new Error("Gmail is not connected. Reconnect the official account.");
  if (!allowedGmailAccount(credential.gmail_email)) throw new Error("This Gmail account is not authorized.");

  let accessToken = credential.encrypted_access_token ? await decryptSecret(credential.encrypted_access_token) : "";
  const expiry = credential.access_token_expires_at ? Date.parse(credential.access_token_expires_at) : 0;
  if (!accessToken || expiry <= Date.now() + 60_000) {
    if (!credential.encrypted_refresh_token) throw new Error("Gmail authorization has expired. Reconnect.");
    const refreshToken = await decryptSecret(credential.encrypted_refresh_token);
    const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: Deno.env.get("GMAIL_CLIENT_ID") || "",
        client_secret: Deno.env.get("GMAIL_CLIENT_SECRET") || "",
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok) {
      const revoked = tokenResponse.status === 400 || tokenResponse.status === 401;
      await admin.from("la_gmail_credentials").update({
        status: revoked ? "revoked" : "needs_reconnect",
        refresh_needs_reconnect: true,
        sync_error: "Gmail authorization is invalid or expired. Reconnect the official account.",
        updated_at: new Date().toISOString(),
      }).eq("user_id", userId);
      throw new Error("Gmail authorization is invalid or expired. Reconnect the official account.");
    }
    accessToken = tokens.access_token;
    const expiresAt = new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString();
    await admin.from("la_gmail_credentials").update({
      encrypted_access_token: await encryptSecret(accessToken),
      access_token_expires_at: expiresAt,
      refresh_needs_reconnect: false,
      status: "connected",
      updated_at: new Date().toISOString(),
    }).eq("user_id", userId);
  }
  return accessToken;
}
