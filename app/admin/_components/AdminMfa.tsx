"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

export default function AdminMfa({ onVerified, onExit }: {
  onVerified: (trust:boolean) => Promise<void>;
  onExit: () => Promise<void>;
}) {
  const [factorId, setFactorId] = useState("");
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [trust,setTrust]=useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) {
        setError("Não foi possível consultar seu autenticador. Saia e tente novamente.");
        return;
      }
      setFactorId(data.totp[0]?.id || "");
      setReady(true);
    }).catch(() => {
      if (active) setError("Não foi possível consultar seu autenticador.");
    });
    return () => { active = false; };
  }, []);

  async function enroll() {
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error || !data) throw error || new Error();
      if (data.totp.length) {
        setFactorId(data.totp[0].id);
        return;
      }
      // Discard only incomplete TOTP enrollments from an interrupted setup.
      for (const factor of data.all.filter(f => f.factor_type === "totp" && f.status === "unverified")) {
        const result = await supabase.auth.mfa.unenroll({ factorId: factor.id });
        if (result.error) throw result.error;
      }
      const result = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "FORJADOS", friendlyName: "Painel FORJADOS" });
      if (result.error || !result.data) throw result.error || new Error();
      setFactorId(result.data.id);
      setSetup({ qr: result.data.totp.qr_code, secret: result.data.totp.secret });
    } catch {
      setError("Não foi possível configurar a autenticação. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId || !/^\d{6}$/.test(code) || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (result.error) throw result.error;
      setSetup(null);
      setCode("");
      await onVerified(trust);
    } catch {
      setCode("");
      setError("Não foi possível confirmar o código. Confira o horário do aparelho e tente um novo código.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#070707] text-white flex items-center justify-center px-6 py-10">
      <section className="w-full max-w-md bg-[#121212] border border-[#2A2A2A] rounded-[32px] p-8 shadow-2xl">
        <p className="text-sm uppercase tracking-widest text-[#C79A4A] font-bold mb-3">Painel FORJADOS · Segurança</p>
        <h1 className="text-3xl font-black text-[#C79A4A] mb-3">Autenticação em duas etapas</h1>
        <p className="text-gray-300 mb-5">O segundo fator é obrigatório para acessar os dados da administração.</p>
        {!ready && !error && <p role="status">Consultando seu autenticador...</p>}
        {ready && !factorId && <>
          <p className="text-gray-300 mb-4">No primeiro acesso, configure o Google Authenticator, Microsoft Authenticator ou outro aplicativo compatível com códigos TOTP.</p>
          <button type="button" disabled={busy} onClick={enroll} className="w-full rounded-xl bg-[#C79A4A] p-3 font-bold text-black disabled:opacity-50">{busy ? "Gerando configuração..." : "Configurar autenticador"}</button>
        </>}
        {setup && (
          <div className="space-y-3 mb-5 text-sm">
            <p>Escaneie este QR Code no autenticador. Se preferir, use a chave de configuração manual.</p>
            {/* The enrollment QR and secret must stay in this browser. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR Code de configuração do autenticador" className="w-48 h-48 mx-auto bg-white rounded-lg p-2" />
            <details><summary className="cursor-pointer text-[#C79A4A]">Exibir chave manual</summary><code className="block break-all select-all mt-2">{setup.secret}</code></details>
            <p className="text-amber-300">Não compartilhe o QR Code, a chave ou os códigos. Guarde seu autenticador com segurança.</p>
          </div>
        )}
        {factorId && <form onSubmit={verify} className="space-y-4">
          <label htmlFor="mfa-code" className="block font-medium">Código de seis dígitos *</label>
          <input id="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full rounded-xl border border-[#333] bg-[#080808] p-4 text-center text-2xl tracking-widest" />
          <label className="flex gap-3 rounded-xl border border-[#444] p-3 text-sm text-gray-200"><input type="checkbox" checked={trust} onChange={e=>setTrust(e.target.checked)} disabled={busy} className="mt-1 h-5 w-5 shrink-0 accent-[#C79A4A]"/><span><strong>Confiar neste dispositivo por 30 dias</strong><br/>Somente em um aparelho pessoal. Ao encerrar a sessão, será necessário confirmar o 2FA novamente.</span></label>
          <button type="submit" disabled={busy || code.length !== 6} className="w-full rounded-xl bg-[#C79A4A] p-3 font-bold text-black disabled:opacity-50">{busy ? "Confirmando..." : "Confirmar e acessar painel"}</button>
        </form>}
        {error && <p role="alert" className="text-red-300 mt-4">{error}</p>}
        <button type="button" disabled={busy} onClick={() => void onExit()} className="w-full mt-5 text-sm text-gray-300 underline disabled:opacity-50">Sair e voltar ao login</button>
      </section>
    </main>
  );
}
