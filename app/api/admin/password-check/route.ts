export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const reply = (body: unknown, status: number) => Response.json(body, { status, headers });

export async function POST(request: Request) {
  // The proxy is available only to authenticated users, including recovery sessions.
  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token || token.length > 8192) return reply({ error: "Acesso restrito." }, 401);
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(request.url).origin)) {
    return reply({ error: "Origem inválida." }, 403);
  }
  if (!request.headers.get("content-type")?.includes("application/json") || Number(request.headers.get("content-length") || 0) > 256) {
    return reply({ error: "Formato inválido." }, 400);
  }
  try {
    const body = await request.text();
    if (body.length > 256) return reply({ error: "Formato inválido." }, 400);
    const parsed = JSON.parse(body);
    const prefix = parsed?.prefix;
    if (typeof prefix !== "string" || !/^[A-F0-9]{5}$/.test(prefix) || Object.keys(parsed).length !== 1) {
      return reply({ error: "Formato inválido." }, 400);
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url) return reply({ error: "Serviço indisponível." }, 503);
    // Reuse the existing server-side administrator membership check. AAL1 is
    // allowed only for this lookup so a valid recovery link can reset a password.
    const auth = await fetch(url + "/functions/v1/admin-registrations?action=session", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (auth.status === 401 || auth.status === 403) return reply({ error: "Acesso restrito." }, auth.status);
    if (!auth.ok) return reply({ error: "Serviço indisponível." }, 503);
    const session = await auth.json();
    if (session?.ok !== true || session.reauth_required === true ||
        (session.mfa_required !== true && (session.mfa_required !== false || Date.parse(session.expires_at) <= Date.now() || !Number.isFinite(Date.parse(session.expires_at))))) {
      return reply({ error: "Acesso restrito." }, 403);
    }
    const response = await fetch("https://api.pwnedpasswords.com/range/" + prefix, {
      headers: { "Add-Padding": "true", "User-Agent": "FORJADOS-Password-Protection/1.0" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return reply({ error: "Verificação temporariamente indisponível." }, 503);
    const suffixes = await response.text();
    if (!suffixes || suffixes.length > 200000 || !suffixes.trim().split(/\r?\n/).every(line => /^[A-F0-9]{35}:[0-9]+$/.test(line))) {
      return reply({ error: "Verificação temporariamente indisponível." }, 503);
    }
    return reply({ suffixes }, 200);
  } catch (error) {
    if (error instanceof SyntaxError) return reply({ error: "Formato inválido." }, 400);
    return reply({ error: "Verificação temporariamente indisponível." }, 503);
  }
}
