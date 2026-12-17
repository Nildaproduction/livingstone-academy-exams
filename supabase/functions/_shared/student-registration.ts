export function escapeStudentHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

export function isValidStudentEmail(value: string) {
  return /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(value);
}

function parseExpiry(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1_000_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function expiryIso(expiry: number) {
  const date = new Date(expiry);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function getAuthInvitationExpiry(properties: Record<string, unknown>, now = Date.now()) {
  for (const key of ["expires_at", "expiration_at", "exp"]) {
    const expiry = parseExpiry(properties[key]);
    if (expiry !== null && expiry > now) return expiryIso(expiry);
  }

  const expiresIn = Number(properties.expires_in);
  if (Number.isFinite(expiresIn) && expiresIn > 0) {
    return expiryIso(now + expiresIn * 1000);
  }

  const actionLink = properties.action_link;
  if (typeof actionLink === "string") {
    try {
      const url = new URL(actionLink);
      for (const key of ["expires_at", "expiration_at", "exp"]) {
        const expiry = parseExpiry(url.searchParams.get(key));
        if (expiry !== null && expiry > now) return expiryIso(expiry);
      }
      const token = url.searchParams.get("token") || url.searchParams.get("access_token");
      const payload = token?.split(".")[1];
      if (payload) {
        const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
        const decoded = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
        const claims = JSON.parse(decoded);
        const expiry = parseExpiry(claims.exp);
        if (expiry !== null && expiry > now) return expiryIso(expiry);
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function buildPortalInvitePayload(student: {
  fullName: string;
  email: string;
  country: string;
  level: string;
}) {
  return {
    p_action: "invite",
    p_data: {
      name: student.fullName,
      email: student.email,
      country: student.country,
      level: student.level,
    },
  };
}
