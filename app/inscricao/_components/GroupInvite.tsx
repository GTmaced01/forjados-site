"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { invitationUrl, validTicket } from "../../lib/whatsapp-group";

export default function GroupInvite({
  ticket,
  endpoint,
}: {
  ticket?: string;
  endpoint: string;
}) {
  const [shared, setShared] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    function readInvite() {
      const hash = new URLSearchParams(window.location.hash.slice(1)).get(
        "convite",
      );
      setShared(validTicket(hash) ? hash : "");
      setError("");
    }
    readInvite();
    window.addEventListener("hashchange", readInvite);
    return () => window.removeEventListener("hashchange", readInvite);
  }, []);
  const code = validTicket(ticket) ? ticket : shared;
  if (!code) return null;

  async function openGroup() {
    if (busy) return;
    setBusy(true);
    setError("");
    // Keep the receipt and payment controls available in the original tab.
    const page = window.open("about:blank", "_blank");
    try {
      if (page) page.opener = null;
      const response = await fetch(endpoint + "?action=whatsapp", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: code,
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 410) {
        page?.close();
        setError(
          "Convite expirado ou desativado. Peça um novo convite à organização. Não é preciso preencher outra ficha.",
        );
        return;
      }
      const data = await response.json();
      if (
        !response.ok ||
        typeof data?.link !== "string" ||
        !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{16,64}$/.test(data.link)
      )
        throw new Error();
      if (page && !page.closed) page.location.replace(data.link);
      else window.location.assign(data.link);
    } catch {
      page?.close();
      setError(
        "Não foi possível abrir o grupo. Tente novamente ou fale com a organização.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="grupo-titulo"
      className="mb-6 rounded-3xl border border-emerald-400/40 bg-emerald-950/30 p-5 sm:p-6"
    >
      <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
        Participantes · Etapa obrigatória
      </p>
      <h2
        id="grupo-titulo"
        className="mt-2 text-xl font-black text-white sm:text-2xl"
      >
        Entre no grupo do WhatsApp
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-gray-200">
        Receba os horários, a lista do que levar e as orientações do retiro. Use
        o mesmo número da ficha e confirme a entrada no WhatsApp.
      </p>
      {shared && !ticket && (
        <p className="mt-2 text-sm text-emerald-200">
          Você já recebeu seu convite. Não precisa preencher outra ficha.
        </p>
      )}
      <p className="mt-2 text-sm text-gray-300">
        Seu número ficará visível aos membros do grupo. Não compartilhe o
        convite.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={openGroup}
        className="mt-4 w-full rounded-xl bg-emerald-400 px-5 py-4 font-black text-emerald-950 hover:bg-emerald-300 disabled:opacity-60 sm:w-auto"
      >
        {busy ? "Abrindo…" : "Entrar no grupo do WhatsApp"}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-amber-200">
          {error}
        </p>
      )}
      {!shared && (
        <details className="mt-4 text-sm text-gray-200">
          <summary className="cursor-pointer font-semibold">
            Abrir no celular com QR Code
          </summary>
          <div className="mt-3 w-fit rounded-xl bg-white p-3">
            <QRCodeSVG
              value={invitationUrl(code)}
              size={168}
              title="Convite pessoal para o grupo de participantes"
            />
          </div>
          <p className="mt-2">
            Escaneie com a câmera do celular e toque em Entrar no grupo.
          </p>
        </details>
      )}
    </section>
  );
}
