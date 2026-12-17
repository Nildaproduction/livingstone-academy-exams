import { authorizedRequest, corsHeaders, getAdminClient, getValidGmailAccessToken, isAuthorizedStaff, json } from "../_shared/gmail.ts";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

function decodeBase64Url(value = "") {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
    return new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
  } catch {
    return "";
  }
}

function sanitizeHtml(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<img\b[^>]*>/gi, (tag) => /src=["'](?:cid:|data:image)/i.test(tag) ? tag.replace(/src=["'][^"']*/gi, 'src="#"') : "")
    .replace(/\s(?:on[a-z]+|formaction|xlink:href)\s*=("[^"]*"|'[^']*'|[^ >]*)/gi, "")
    .replace(/\s(?:href)\s*=\s*(["'])\s*javascript:[^"']*\1/gi, ' href="#"')
    .replace(/<(iframe|object|embed|link|meta)\b[^>]*>[\s\S]*?(?:<\/\1>)?/gi, "");
}

function header(headers: any[], name: string) {
  return headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || "";
}

function addresses(value: string) {
  return value ? value.split(",").map((v) => v.trim()).filter(Boolean) : [];
}

function studentEmail(headers: any[]) {
  const candidates = [
    header(headers, "From"),
    ...addresses(header(headers, "To")),
    ...addresses(header(headers, "Cc")),
  ].flatMap((value) => {
    const match = value.match(/([^\s<>,]+@[^\s<>,]+)/g);
    return match ? match.map((email: string) => email.replace(/[>]/g, "").toLowerCase()) : [];
  });
  return [...new Set(candidates)].find((email) =>
    email !== "hellolivingstoneacademy@gmail.com" &&
    email !== "livingstonmwaki12@gmail.com"
  ) || null;
}

function mimePart(part: any, wanted: string): string {
  if (!part) return "";
  const mime = String(part.mimeType || "");
  if (mime === wanted && part.body?.data) return decodeBase64Url(part.body.data);
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const found = mimePart(child, wanted);
      if (found) return found;
    }
  }
  return "";
}

async function gmailGet(token: string, path: string) {
  const response = await fetch(`${GMAIL_API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Gmail API failed: HTTP ${response.status}`);
  return response.json();
}

async function syncThread(admin: any, token: string, threadId: string) {
  const thread = await gmailGet(token, `/threads/${encodeURIComponent(threadId)}?format=metadata`);
  const messages = thread.messages || [];
  const last = messages[messages.length - 1];
  const subject = last ? header(last.payload?.headers || [], "Subject") : "";
  const participants = [...new Set(messages.flatMap((m: any) => [
    header(m.payload?.headers || [], "From"),
    ...addresses(header(m.payload?.headers || [], "To")),
    ...addresses(header(m.payload?.headers || [], "Cc")),
  ].filter(Boolean)))];
  const unread = messages.some((m: any) => (m.labelIds || []).includes("UNREAD"));
  const lastMessageAt = last?.internalDate ? new Date(Number(last.internalDate)).toISOString() : null;

  await admin.from("la_gmail_threads").upsert({
    id: threadId,
    subject,
    snippet: thread.snippet || last?.snippet || null,
    participants,
    unread,
    last_message_at: lastMessageAt,
    student_email: last ? studentEmail(last.payload?.headers || []) : null,
    updated_at: new Date().toISOString(),
  });

  for (const message of messages) {
    const headers = message.payload?.headers || [];
    const full = await gmailGet(token, `/messages/${encodeURIComponent(message.id)}?format=full`);
    const plain = mimePart(full.payload, "text/plain");
    let html = mimePart(full.payload, "text/html");
    html = sanitizeHtml(html);
    const direction = (full.labelIds || []).includes("SENT") ? "outbound" : "inbound";
    await admin.from("la_gmail_messages").upsert({
      id: message.id,
      thread_id: threadId,
      direction,
      from_address: header(headers, "From"),
      to_addresses: addresses(header(headers, "To")),
      cc_addresses: addresses(header(headers, "Cc")),
      subject: header(headers, "Subject"),
      plain_body: plain,
      html_body: html,
      snippet: full.snippet || null,
      internal_date: full.internalDate ? new Date(Number(full.internalDate)).toISOString() : null,
      unread: (full.labelIds || []).includes("UNREAD"),
      labels: full.labelIds || [],
      raw_headers: Object.fromEntries(headers.map((h: any) => [h.name, h.value]).filter((v: any[]) => v[0])),
      student_email: studentEmail(headers),
    }, { onConflict: "id" });

    const parts: any[] = [];
    const collect = (part: any) => {
      if (part?.filename && part.body?.attachmentId) parts.push(part);
      for (const child of part?.parts || []) collect(child);
    };
    collect(full.payload);
    for (const part of parts) {
      await admin.from("la_gmail_attachments").upsert({
        id: `${message.id}:${part.body.attachmentId}`,
        message_id: message.id,
        gmail_attachment_id: part.body.attachmentId,
        filename: part.filename,
        mime_type: part.mimeType || "application/octet-stream",
        size_bytes: Number(part.body.size || 0),
      }, { onConflict: "id" });
    }
  }
  return messages.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req.headers.get("origin") || "") });
  if (req.method !== "POST") return json(req, { error: "Method not allowed." }, 405);
  try {
    const admin = await getAdminClient();
    const { user, token: sessionToken } = await authorizedRequest(req);
    if (!(await isAuthorizedStaff(admin, user, sessionToken))) return json(req, { error: "Forbidden." }, 403);
    const body = await req.json().catch(() => ({}));
    const token = await getValidGmailAccessToken(admin, user.id);
    if (body.action === "download" && body.attachmentId) {
      const { data: attachment, error } = await admin.from("la_gmail_attachments")
        .select("gmail_attachment_id,message_id,filename,mime_type").eq("id", body.attachmentId).maybeSingle();
      if (error || !attachment) throw new Error("Attachment not found.");
      const data = await gmailGet(token, `/messages/${encodeURIComponent(attachment.message_id)}/attachments/${encodeURIComponent(attachment.gmail_attachment_id)}`);
      return json(req, { filename: attachment.filename, mimeType: attachment.mime_type, base64: data.data || "", size: data.size || 0 });
    }
    const credential = await admin.from("la_gmail_credentials").select("history_id").eq("user_id", user.id).maybeSingle();
    const profile = await gmailGet(token, "/profile");
    let historyId = credential.data?.history_id as string | undefined;
    let mode = "initial";
    let messageCount = 0;
    let threadCount = 0;
    let invalidHistory = false;

    if (!historyId) {
      mode = "initial";
      const initialThreadIds = new Set<string>();
      for (const q of ["in:inbox", "in:sent"]) {
        let pageToken = "";
        do {
          const data = await gmailGet(token, `/messages?maxResults=100&q=${encodeURIComponent(q)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
          for (const message of data.messages || []) {
            const metadata = await gmailGet(token, `/messages/${encodeURIComponent(message.id)}?format=metadata`);
            if (metadata.threadId && !initialThreadIds.has(metadata.threadId)) {
              initialThreadIds.add(metadata.threadId);
              await syncThread(admin, token, metadata.threadId);
              threadCount++;
            }
          }
          messageCount += (data.messages || []).length;
          pageToken = data.nextPageToken || "";
        } while (pageToken);
      }
    } else if (historyId) {
      mode = "incremental";
      let pageToken = "";
      const startHistoryId = historyId;
      try {
        do {
          const data = await gmailGet(token, `/history?startHistoryId=${encodeURIComponent(startHistoryId)}&historyTypes=messageAdded&historyTypes=labelAdded&historyTypes=labelRemoved&maxResults=500${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
          for (const change of data.history || []) {
            const ids = new Set<string>();
            for (const item of change.messagesAdded || []) if (item.message?.threadId) ids.add(item.message.threadId);
            for (const item of change.messages || []) if (item.threadId) ids.add(item.threadId);
            for (const threadId of ids) {
              await syncThread(admin, token, threadId);
              threadCount++;
            }
          }
          if (data.historyId) historyId = data.historyId;
          pageToken = data.nextPageToken || "";
        } while (pageToken);
      } catch (error) {
        const message = String(error);
        invalidHistory = /HTTP (400|404|410)/.test(message);
        if (!invalidHistory) throw error;
        mode = "recovery";
        historyId = undefined;
        for (const q of ["in:inbox", "in:sent"]) {
          let pageToken = "";
          do {
            const data = await gmailGet(token, `/messages?maxResults=100&q=${encodeURIComponent(q)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
            for (const message of data.messages || []) {
              const metadata = await gmailGet(token, `/messages/${encodeURIComponent(message.id)}?format=metadata`);
              if (metadata.threadId) await syncThread(admin, token, metadata.threadId);
            }
            messageCount += (data.messages || []).length;
            pageToken = data.nextPageToken || "";
          } while (pageToken);
        }
      }
    }

    const threads = await admin.from("la_gmail_threads").select("*").order("last_message_at", { ascending: false }).limit(200);
    const messages = await admin.from("la_gmail_messages").select("*").order("internal_date", { ascending: false }).limit(500);
    const attachments = await admin.from("la_gmail_attachments").select("*").order("created_at", { ascending: false }).limit(500);
    const now = new Date().toISOString();
    await admin.from("la_gmail_credentials").update({
      history_id: profile.historyId,
      last_sync_at: now,
      sync_error: null,
      updated_at: now,
    }).eq("user_id", user.id);

    return json(req, {
      mode,
      invalidHistory,
      messageCount,
      threadCount,
      lastSyncAt: now,
      threads: threads.data || [],
      messages: messages.data || [],
      attachments: attachments.data || [],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mailbox synchronization failed.";
    return json(req, { error: message }, 400);
  }
});
