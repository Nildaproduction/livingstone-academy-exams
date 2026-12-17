import { authorizedRequest, corsHeaders, getAdminClient, getValidGmailAccessToken, isAuthorizedStaff, json, OFFICIAL_EMAIL } from "../_shared/gmail.ts";
import { escapeStudentHtml, isValidStudentEmail } from "../_shared/student-registration.ts";

const LEVELS = new Set(["A1", "A1-A2", "A2", "B1", "B2", "C1", "C2"]);
const SITE_URL = "https://nildaproduction.github.io/livingstone-academy-exams";

function base64Url(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function createInvitationLink(admin: any, email: string, type: "invite" | "recovery") {
  const { data, error } = await admin.auth.admin.generateLink({
    type,
    email,
  });
  if (error || !data?.properties?.hashed_token || !data?.user?.id) {
    throw new Error(type === "invite"
      ? "Could not create the student account. This email may already have an account."
      : "Could not renew the activation link.");
  }
  const tokenHash = data.properties.hashed_token;
  const url = new URL(`${SITE_URL}/student.html`);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", type);
  return { url: url.toString(), user: data.user };
}

async function registerAcademyRoster(token: string, student: {
  fullName: string;
  email: string;
  country: string;
  level: string;
  admissionNumber: string;
}) {
  const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/la_portal`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: Deno.env.get("SUPABASE_ANON_KEY") || "",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_action: "invite",
      p_data: {
        name: student.fullName,
        email: student.email,
        country: student.country,
        level: student.level,
        admission_number: student.admissionNumber,
      },
    }),
  });
  if (!response.ok) throw new Error("The Academy student record could not be created.");
}

async function sendWelcome(admin: any, userId: string, name: string, email: string, admission: string, activationUrl: string) {
  const { data: credential, error } = await admin.from("la_gmail_credentials")
    .select("gmail_email").eq("user_id", userId).maybeSingle();
  if (error || !credential || credential.gmail_email.toLowerCase() !== OFFICIAL_EMAIL) {
    throw new Error(`Connect ${OFFICIAL_EMAIL} in Communication Centre before sending invitations.`);
  }
  const accessToken = await getValidGmailAccessToken(admin, userId);
  const safeName = escapeStudentHtml(name);
  const safeEmail = escapeStudentHtml(email);
  const safeAdmission = escapeStudentHtml(admission);
  const subject = `Welcome to Livingstone Academy | ${admission}`;
  const plain = `Dear ${name},\n\nWelcome to Livingstone Academy.\n\nYour admission number is ${admission}.\nRegistered email: ${email}\n\nActivate your account and create your personal password here:\n${activationUrl}\n\nThis single-use link expires in one hour. If it expires, contact the Academy to request a new invitation. Do not share the link or your password.\n\nOffice of Administration\nLivingstone Academy\nLearn · Grow · Achieve\n${OFFICIAL_EMAIL}`;
  const html = `<div style="background:#ded9cc;padding:20px;font:16px/1.6 Arial,sans-serif;color:#34424c"><table role="presentation" style="max-width:620px;margin:auto;background:#eeebe3;border-collapse:collapse;width:100%"><tr><td style="background:#172e45;border-bottom:3px solid #b59a60;padding:26px;text-align:center;color:#f1eadb"><h1 style="font:normal 28px Georgia,serif;margin:0">LIVINGSTONE ACADEMY</h1><p style="color:#d1ba82;margin:6px 0">Office of Administration · Learn · Grow · Achieve</p></td></tr><tr><td style="padding:28px"><h2 style="font:normal 24px Georgia,serif;color:#24394c">Welcome, ${safeName}</h2><p>Your student account is ready. Your admission number is <strong>${safeAdmission}</strong>.</p><p>Registered email: <strong>${safeEmail}</strong></p><p>Create your personal password using this secure, single-use activation link:</p><p><a href="${escapeStudentHtml(activationUrl)}" style="display:inline-block;background:#30495d;color:#f0ece3;padding:13px 20px;text-decoration:none;border-radius:6px;font-weight:bold">Accéder à mon espace élève</a></p><p>This link expires in one hour. If it expires, contact the Academy to request a new invitation. Do not share the link or your password.</p></td></tr><tr><td style="padding:20px;text-align:center;background:#ded9cc;color:#34424c;font-size:13px">LIVINGSTONE ACADEMY<br>Office of Administration · Learn · Grow · Achieve<br>${OFFICIAL_EMAIL}</td></tr></table></div>`;
  const boundary = `la-welcome-${crypto.randomUUID()}`;
  const mime = [
    `From: Livingstone Academy <${OFFICIAL_EMAIL}>`,
    `To: ${email}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(subject)))}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    btoa(unescape(encodeURIComponent(plain))),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    btoa(unescape(encodeURIComponent(html))),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: base64Url(mime) }),
  });
  if (!response.ok) throw new Error(`Gmail could not deliver the invitation (HTTP ${response.status}).`);
  const result = await response.json();
  if (!result.id) throw new Error("Gmail did not confirm the invitation email.");
  return { id: result.id, threadId: result.threadId };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req.headers.get("origin") || "") });
  if (req.method !== "POST") return json(req, { error: "Method not allowed." }, 405);
  const admin = await getAdminClient();
  let invitationId: string | null = null;
  try {
    const { user, token } = await authorizedRequest(req);
    if (!(await isAuthorizedStaff(admin, user, token))) return json(req, { error: "Administrative permission required." }, 403);
    const body = await req.json().catch(() => ({}));
    if (body.action === "list") {
      const { data, error } = await admin.from("la_student_invitations").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw new Error("Could not load student invitations.");
      return json(req, {
        invitations: (data || []).map((item: any) => ({
          ...item,
          expired: item.status === "pending_activation" && !!item.invite_expires_at && Date.parse(item.invite_expires_at) < Date.now(),
        })),
      });
    }

    const email = String(body.email || "").trim().toLowerCase();
    if (body.action === "resend") {
      invitationId = String(body.invitationId || "");
      const { data: invitation, error } = await admin.from("la_student_invitations")
        .select("*").eq("id", invitationId).maybeSingle();
      if (error || !invitation) throw new Error("Invitation not found.");
      if (invitation.status === "active") throw new Error("This student account is already active.");
      const expired = invitation.invite_expires_at && Date.parse(invitation.invite_expires_at) < Date.now();
      if (invitation.status !== "invitation_failed" && !expired) throw new Error("The current invitation has not expired.");
      const needsAuthAccount = !invitation.auth_user_id;
      const { url, user: authUser } = await createInvitationLink(
        admin,
        invitation.email,
        needsAuthAccount ? "invite" : "recovery",
      );
      if (needsAuthAccount) {
        await registerAcademyRoster(token, {
          fullName: invitation.full_name,
          email: invitation.email,
          country: invitation.country || "",
          level: invitation.english_level,
          admissionNumber: invitation.admission_number,
        });
        const { error: linkError } = await admin.from("la_student_invitations")
          .update({ auth_user_id: authUser.id, updated_at: new Date().toISOString() })
          .eq("id", invitationId);
        if (linkError) throw new Error("Student account was created but could not be linked to the registration.");
      }
      const sent = await sendWelcome(admin, user.id, invitation.full_name, invitation.email, invitation.admission_number, url);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const { error: updateError } = await admin.from("la_student_invitations").update({
        status: "pending_activation",
        invite_expires_at: expiresAt,
        last_email_at: new Date().toISOString(),
        failure_reason: null,
        updated_at: new Date().toISOString(),
      }).eq("id", invitationId);
      if (updateError) throw new Error("Email sent but invitation status could not be updated.");
      await admin.from("la_gmail_sending_activity").insert({
        user_id: user.id,
        gmail_message_id: sent.id,
        gmail_thread_id: sent.threadId,
        recipient: invitation.email,
        subject: `Welcome to Livingstone Academy | ${invitation.admission_number}`,
        idempotency_key: `student-invite:${invitationId}:${Date.now()}`,
        attachment_count: 0,
      });
      return json(req, { ok: true, invitationId, admissionNumber: invitation.admission_number, email: invitation.email, emailStatus: "sent", status: "pending_activation" });
    }

    if (body.action !== "create") return json(req, { error: "Unknown action." }, 400);
    const fullName = String(body.fullName || "").trim().replace(/\s+/g, " ");
    const country = String(body.country || "").trim();
    const level = String(body.level || "");
    if (fullName.length < 2 || fullName.length > 120) throw new Error("Enter the student's full name.");
    if (!isValidStudentEmail(email)) throw new Error("Enter a valid student email address.");
    if (!LEVELS.has(level)) throw new Error("Choose a valid English level.");

    const { data: existing, error: existingError } = await admin.from("la_student_invitations")
      .select("id,email,status").ilike("email", email).maybeSingle();
    if (existingError) throw new Error("Could not check for duplicate student accounts.");
    if (existing) throw new Error(existing.status === "active"
      ? "This student already has an active account."
      : "A registration already exists for this email. Use the invitation resend action if it has expired.");

    const year = new Date().getUTCFullYear();
    const { data: number, error: sequenceError } = await admin.rpc("la_next_student_admission_number", { admission_year: year });
    if (sequenceError || !number) throw new Error("Could not generate the admission number.");
    const admissionNumber = String(number);
    const { data: row, error: insertError } = await admin.from("la_student_invitations").insert({
      created_by: user.id,
      full_name: fullName,
      email,
      country: country || null,
      english_level: level,
      admission_number: admissionNumber,
      status: "invitation_failed",
    }).select("id").single();
    if (insertError) throw new Error(insertError.code === "23505" ? "A registration already exists for this email." : "Could not save the student registration.");
    invitationId = row.id;

    const { url, user: authUser } = await createInvitationLink(admin, email, "invite");
    try {
      await registerAcademyRoster(token, { fullName, email, country, level, admissionNumber });
    } catch (error) {
      await admin.auth.admin.deleteUser(authUser.id);
      await admin.from("la_student_invitations").delete().eq("id", invitationId);
      invitationId = null;
      throw error;
    }
    const { error: linkError } = await admin.from("la_student_invitations").update({
      auth_user_id: authUser.id,
      invite_expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", invitationId);
    if (linkError) throw new Error("Student account was created but the registration record could not be linked.");

    const sent = await sendWelcome(admin, user.id, fullName, email, admissionNumber, url);
    const { error: sentError } = await admin.from("la_student_invitations").update({
      status: "pending_activation",
      last_email_at: new Date().toISOString(),
      failure_reason: null,
      updated_at: new Date().toISOString(),
    }).eq("id", invitationId);
    if (sentError) throw new Error("The invitation was sent but its delivery status could not be saved.");
    await admin.from("la_gmail_sending_activity").insert({
      user_id: user.id,
      gmail_message_id: sent.id,
      gmail_thread_id: sent.threadId,
      recipient: email,
      subject: `Welcome to Livingstone Academy | ${admissionNumber}`,
      idempotency_key: `student-invite:${invitationId}`,
      attachment_count: 0,
    });
    return json(req, { ok: true, invitationId, admissionNumber, status: "pending_activation", emailStatus: "sent" });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Student registration failed.";
    if (invitationId) {
      await admin.from("la_student_invitations").update({
        status: "invitation_failed",
        failure_reason: reason.slice(0, 300),
        updated_at: new Date().toISOString(),
      }).eq("id", invitationId);
    }
    return json(req, { error: reason, invitationId, status: "invitation_failed" }, 400);
  }
});
