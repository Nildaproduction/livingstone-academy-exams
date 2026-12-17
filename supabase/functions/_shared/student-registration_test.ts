import { isVerifiedSupabaseIdentity } from "./gmail.ts";
import {
  buildPortalInvitePayload,
  escapeStudentHtml,
  getAuthInvitationExpiry,
  isValidStudentEmail,
} from "./student-registration.ts";

Deno.test("student email validation rejects header injection and malformed addresses", () => {
  if (!isValidStudentEmail("student@example.org")) throw new Error("Valid email rejected");
  for (const value of ["not-an-email", "student@example.org\r\nBcc: other@example.org", "x <x@example.org>"]) {
    if (isValidStudentEmail(value)) throw new Error(`Invalid email accepted: ${value}`);
  }
});

Deno.test("welcome template escapes user-controlled HTML", () => {
  if (escapeStudentHtml("<img src=x onerror=alert(1)>") !== "&lt;img src=x onerror=alert(1)&gt;") {
    throw new Error("HTML was not escaped");
  }
});

Deno.test("administrative identity requires server-confirmed email", () => {
  if (!isVerifiedSupabaseIdentity({ email_confirmed_at: "2026-01-01T00:00:00Z" })) {
    throw new Error("Confirmed email was rejected");
  }
  if (!isVerifiedSupabaseIdentity({ confirmed_at: "2026-01-01T00:00:00Z" })) {
    throw new Error("Confirmed OAuth identity was rejected");
  }
  if (isVerifiedSupabaseIdentity({ email: "admin@example.org", user_metadata: { email_verified: true } })) {
    throw new Error("User-editable metadata was trusted");
  }
});

Deno.test("invitation expiry uses Auth metadata and never invents a default", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  const expiresAt = Date.parse("2026-01-01T00:15:00Z");
  if (getAuthInvitationExpiry({ expires_at: expiresAt }, now) !== new Date(expiresAt).toISOString()) {
    throw new Error("Auth-provided absolute expiry was not used");
  }
  if (getAuthInvitationExpiry({ expires_in: 900 }, now) !== new Date(expiresAt).toISOString()) {
    throw new Error("Auth-provided lifetime was not used");
  }
  if (getAuthInvitationExpiry({}, now) !== null) {
    throw new Error("An expiry was invented when Auth provided none");
  }
});

Deno.test("legacy portal invite payload excludes unsupported admission-number fields", () => {
  const payload = buildPortalInvitePayload({
    fullName: "Student Example",
    email: "student@example.org",
    country: "Kenya",
    level: "A1-A2",
  });
  if (JSON.stringify(payload) !== JSON.stringify({
    p_action: "invite",
    p_data: { name: "Student Example", email: "student@example.org", country: "Kenya", level: "A1-A2" },
  })) {
    throw new Error("Unexpected legacy RPC payload");
  }
});
