export function adminPasswordPolicyError(password: string): string | null {
  if (Array.from(password).length < 14) return "A nova senha precisa ter pelo menos 14 caracteres.";
  if (new TextEncoder().encode(password).length > 72) return "A nova senha é muito longa. Use até 72 bytes.";
  return null;
}

// SHA-1 is only used for the k-anonymous lookup, never for password storage.
// The full hash and password never leave the browser for this check.
export async function checkAdminPasswordBreach(password: string, accessToken: string, request: typeof fetch = fetch): Promise<boolean> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
  const response = await request("/api/admin/password-check", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
    body: JSON.stringify({ prefix: hash.slice(0, 5) }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Password check unavailable");
  const { suffixes } = await response.json();
  if (typeof suffixes !== "string") throw new Error("Invalid password check");
  const lines = suffixes.trim().split(/\r?\n/);
  let found = false;
  for (const line of lines) {
    const match = /^([A-F0-9]{35}):([0-9]+)$/.exec(line);
    if (!match) throw new Error("Invalid password check response");
    if (match[1] === hash.slice(5) && Number(match[2]) > 0) found = true;
  }
  return found;
}
