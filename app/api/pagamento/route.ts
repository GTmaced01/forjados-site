import { checkBotId } from "botid/server";
import {
  normalizeParticipationCpf,
  signParticipationRequest,
} from "../../../supabase/functions/_shared/participation-security";
import {
  MAX_RECEIPT,
  receiptType,
  safeLink,
  pixCode,
} from "../../../supabase/functions/_shared/manual-payment";

const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
export async function POST(req: Request) {
  const secret = process.env.REGISTRATION_CHALLENGE_SECRET,
    url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!secret || !url || process.env.VERCEL !== "1")
    return reply({ status: "disabled" }, 503);
  const invalid = () => reply({ status: "invalid" }, 400);
  try {
    if (
      req.headers.get("sec-fetch-site") === "cross-site" ||
      !req.headers.get("content-type")?.startsWith("multipart/form-data") ||
      Number(req.headers.get("content-length")) > MAX_RECEIPT + 8192
    )
      return invalid();
    const bot = await checkBotId({
      advancedOptions: { checkLevel: "basic" },
      developmentOptions: { isDevelopment: false },
    });
    if (
      bot.isBot !== false ||
      bot.isHuman !== true ||
      bot.isVerifiedBot !== false ||
      bot.bypassed === true
    )
      return reply({ status: "bot" }, 403);
    const form = await req.formData();
    const ip = (
      req.headers.get("x-vercel-forwarded-for") ||
      req.headers.get("x-real-ip") ||
      "unknown"
    )
      .split(",")[0]
      .trim()
      .slice(0, 128);
    const file = form.get("receipt");
    let body: string;
    if (file instanceof File) {
      const ticket = form.get("ticket");
      if (
        typeof ticket !== "string" ||
        !/^[a-f0-9]{64}$/.test(ticket) ||
        file.size > MAX_RECEIPT
      )
        return invalid();
      const bytes = Buffer.from(await file.arrayBuffer());
      if (!receiptType(bytes)) return invalid();
      body = JSON.stringify({ ticket, receipt: bytes.toString("base64") });
    } else {
      const cpf = normalizeParticipationCpf(form.get("cpf")),
        recent = form.get("recent");
      if (
        !cpf &&
        !(
          typeof recent === "string" &&
          /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(recent)
        )
      )
        return invalid();
      body = JSON.stringify({ ip, cpf, recent: cpf ? null : recent });
    }
    const signature = await signParticipationRequest(
      secret,
      "manual-payment|" + body,
    );
    const response = await fetch(new URL("/functions/v1/manual-payment", url), {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        "X-Payment-Signature": signature,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    if (response.ok) {
      const data = await response.json();
      const {
        status,
        category,
        cents,
        pix,
        recipient,
        city,
        link,
        installments,
        ticket,
      } = data;
      if (
        [
          "disabled",
          "limited",
          "missing",
          "blocked",
          "em_analise",
          "pago",
          "expired",
        ].includes(status)
      )
        return reply({ status });
      if (
        ["pendente", "recusado"].includes(status) &&
        ["equipe", "participante"].includes(category) &&
        (!link || safeLink(link)) &&
        /^[0-9a-f]{64}$/.test(ticket)
      ) {
        pixCode(pix, recipient, city, cents);
        return reply({
          status,
          category,
          cents,
          pix,
          recipient,
          city,
          link,
          installments,
          ticket,
        });
      }
    }
  } catch {
    /* Never log CPF, credentials or receipt data. */
  }
  return reply({ status: "unavailable" }, 503);
}
