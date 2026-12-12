import { checkBotId } from "botid/server";
import { issueRegistrationProof, validCategory } from "../../../supabase/functions/_shared/registration-proof";

export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store" };
function reply(body: unknown, status: number) { return Response.json(body, { status, headers }); }

export async function POST(request: Request) {
  // Only issue proofs on a real Vercel deployment. Never accept the SDK's development bypass.
  const secret = process.env.REGISTRATION_CHALLENGE_SECRET;
  if (!secret || process.env.VERCEL !== "1") return reply({ error: "Verificação de segurança temporariamente indisponível." }, 503);
  try {
    const length = Number(request.headers.get("content-length") || 0);
    if (length > 1024 || !request.headers.get("content-type")?.includes("application/json")) return reply({ error: "Formato inválido." }, 400);
    const body = await request.text();
    if (body.length > 1024) return reply({ error: "Formato inválido." }, 400);
    const { categoria } = JSON.parse(body);
    if (!validCategory(categoria)) return reply({ error: "Categoria inválida." }, 400);
    const result = await checkBotId({ advancedOptions: { checkLevel: "basic" }, developmentOptions: { isDevelopment: false } });
    if (result.isBot !== false || result.isHuman !== true || result.isVerifiedBot !== false || result.bypassed === true) {
      return reply({ error: "Não foi possível confirmar a verificação de segurança. Atualize a página ou tente novamente." }, 403);
    }
    return reply({ proof: await issueRegistrationProof(secret, categoria) }, 200);
  } catch {
    return reply({ error: "Verificação de segurança temporariamente indisponível. Tente novamente." }, 503);
  }
}
