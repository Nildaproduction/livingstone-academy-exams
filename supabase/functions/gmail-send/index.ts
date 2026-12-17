import { authorizedRequest, corsHeaders, getAdminClient, getValidGmailAccessToken, isAuthorizedStaff, json, OFFICIAL_EMAIL } from "../_shared/gmail.ts";

function validRecipient(value: string) {
  return /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(value);
}

function decodeRawMime(raw: string) {
  const base64 = raw.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - raw.length % 4) % 4);
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req.headers.get("origin") || "") });
  if (req.method !== "POST") return json(req, { error: "Method not allowed." }, 405);
  try {
    const admin = await getAdminClient();
    const { user, token } = await authorizedRequest(req);
    if (!(await isAuthorizedStaff(admin, user, token))) return json(req, { error: "Forbidden." }, 403);
    const body = await req.json();
    const recipient = String(body.recipient || "").trim();
    const subject = String(body.subject || "").trim();
    const raw = String(body.raw || "");
    const threadId = body.threadId ? String(body.threadId).slice(0, 128) : undefined;
    const idempotencyKey = String(body.idempotencyKey || req.headers.get("idempotency-key") || "").trim();
    if (!validRecipient(recipient)) throw new Error("A valid recipient address is required.");
    if (!subject || subject.length > 998 || /[\r\n]/.test(subject)) throw new Error("A valid subject is required.");
    if (!raw || raw.length > 34 * 1024 * 1024) throw new Error("The encoded MIME message is invalid or too large.");
    if (!/^[A-Za-z0-9_-]+={0,2}$/.test(raw)) throw new Error("The MIME message must use URL-safe base64.");
    if (!idempotencyKey || idempotencyKey.length > 128) throw new Error("A unique submission key is required.");
    const mime = decodeRawMime(raw);
    if (!mime.includes(`To: ${recipient}`) && !mime.includes(`To: <${recipient}>`)) {
      throw new Error("The MIME recipient does not match the requested recipient.");
    }
    if (/[\r\n]bcc:/i.test(mime)) {
      throw new Error("Blind-copy recipients are not allowed.");
    }

    const { data: existing } = await admin.from("la_gmail_sending_activity")
      .select("gmail_message_id,gmail_thread_id").eq("user_id", user.id).eq("idempotency_key", idempotencyKey).maybeSingle();
    if (existing) return json(req, { id: existing.gmail_message_id, threadId: existing.gmail_thread_id, duplicate: true });

    const accessToken = await getValidGmailAccessToken(admin, user.id);
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw, ...(threadId ? { threadId } : {}) }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Gmail sending failed: HTTP ${response.status}`);
    if (!result.id) throw new Error("Gmail did not return a message identifier.");

    const { error } = await admin.from("la_gmail_sending_activity").insert({
      user_id: user.id,
      gmail_message_id: result.id,
      gmail_thread_id: result.threadId || threadId || null,
      recipient,
      subject,
      idempotency_key: idempotencyKey,
      attachment_count: Number(body.attachmentCount || 0),
    });
    if (error && error.code !== "23505") throw new Error("The email was sent but activity could not be recorded.");
    return json(req, { id: result.id, threadId: result.threadId || threadId || null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not send email.";
    return json(req, { error: message }, 400);
  }
});
