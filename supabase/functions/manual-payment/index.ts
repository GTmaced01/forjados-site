import { createClient } from "npm:@supabase/supabase-js@2.110.2";
import {
  participationHash,
  participationToken,
  verifyParticipationRequest,
} from "../_shared/participation-security.ts";
import { receiptType } from "../_shared/manual-payment.ts";
const url = Deno.env.get("SUPABASE_URL")!;
const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
Deno.serve(async (req) => {
  const sig = req.headers.get("x-payment-signature") || "";
  if (
    req.method !== "POST" ||
    !/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(sig) ||
    Number(req.headers.get("content-length")) > 2800000
  )
    return reply({}, 403);
  try {
    const raw = await req.text();
    if (raw.length > 2800000) return reply({}, 413);
    const secret = await db
      .from("site_runtime_secrets")
      .select("secret_value")
      .eq("secret_name", "registration_captcha")
      .single();
    if (!secret.data?.secret_value) throw new Error();
    const key = secret.data.secret_value;
    const proof = await verifyParticipationRequest(
      key,
      "manual-payment|" + raw,
      sig,
    );
    if (!proof) return reply({}, 403);
    const nonce = await db.rpc("registration_consume_challenge", {
      p_nonce: proof.nonce,
      p_expires_at: new Date(proof.expiresAt).toISOString(),
    });
    if (nonce.error || nonce.data !== true) return reply({}, 403);
    const body = JSON.parse(raw);
    const hash = (scope: string, value: string) =>
      participationHash(key, "payment/" + scope, value);
    if (!body.receipt) {
      const ticket = participationToken();
      const { data, error } = await db.rpc("manual_payment_lookup", {
        p_cpf: body.cpf,
        p_recent: body.recent,
        p_ip: await hash("ip", body.ip),
        p_identity: await hash("identity", body.cpf || body.recent),
        p_token: await hash("ticket", ticket),
      });
      if (error || !data) throw new Error();
      return reply({ ...data, ticket });
    }
    const digest = await hash("ticket", body.ticket);
    const validity = await db
      .from("manual_payment_tickets")
      .select("created_at")
      .eq("token_hash", digest)
      .eq("consumed", false)
      .not("registration_id", "is", null)
      .gt("created_at", new Date(Date.now() - 1800000).toISOString())
      .maybeSingle();
    if (validity.error) throw new Error();
    if (!validity.data) return reply({ status: "expired" });
    const bytes = Uint8Array.from(atob(body.receipt), (c) => c.charCodeAt(0));
    const info = receiptType(bytes);
    if (!info) return reply({}, 400);
    const bucket = db.storage.from("comprovantes");
    const path = "manual/" + crypto.randomUUID() + "." + info.ext;
    const upload = await bucket.upload(path, bytes, {
      contentType: info.type,
      upsert: false,
    });
    if (upload.error) throw new Error();
    const token = participationToken();
    const result = await db.rpc("manual_payment_attach", {
      p_hash: digest,
      p_path: path,
      p_token: token,
      p_base: url + "/functions/v1/registration-file?token=",
    });
    if (result.data === true) return reply({ status: "em_analise" });
    // An interrupted RPC can have committed. Never remove a referenced object.
    if (result.error) {
      const check = await db
        .from("registration_file_tokens")
        .select("token")
        .eq("token", token)
        .maybeSingle();
      if (check.error) throw new Error();
      if (check.data) return reply({ status: "em_analise" });
    }
    const cleanup = await bucket.remove([path]);
    if (cleanup.error) console.error("Manual receipt cleanup failed", path);
    if (result.error) throw new Error();
    return reply({ status: "expired" });
  } catch {
    return reply({}, 503);
  }
});
