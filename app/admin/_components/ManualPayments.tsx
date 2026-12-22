"use client";
import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabase";
import {
  type Settings,
  safeLink,
  pixCode,
  money,
} from "../../../supabase/functions/_shared/manual-payment";
import { PrivateAttachment } from "./PrivateAttachment";
const input =
  "mt-1 block w-full rounded-xl border border-[#474747] bg-[#090909] p-3 text-white";
const labels = {
  pix: "Chave Pix (telefone com +55 ou documento sem pontuação)",
  recipient: "Nome do beneficiário",
  city: "Cidade do beneficiário",
  equipe_link: "Link de cartão da equipe",
  participante_link: "Link de cartão do participante",
  installments: "Condições de parcelamento",
};
export function PaymentSettings() {
  const [config, setConfig] = useState<Settings | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setMessage("Carregando…");
    const { data, error } = await supabase
      .from("manual_payment_settings")
      .select("*")
      .eq("id", 1)
      .single();
    setConfig(data);
    setMessage(
      error
        ? "Configuração indisponível. Confira a implantação da central e a sessão."
        : "",
    );
  }
  useEffect(() => {
    let active=true;
    supabase.from("manual_payment_settings").select("*").eq("id",1).single().then(({data,error})=>{
      if(active){setConfig(data);setMessage(error?"Configuração indisponível. Confira a sessão.":"");}
    });
    return()=>{active=false;};
  },[]);
  async function save(form: FormData) {
    if (!config) return;
    const fields = Object.fromEntries(
      Object.keys(labels).map((k) => [k, String(form.get(k) || "").trim()]),
    ) as Record<keyof typeof labels, string>;
    const cents = (k: string) => Math.round(Number(form.get(k)) * 100);
    const next = {
      ...fields,
      enabled: form.has("enabled"),
      equipe: cents("equipe"),
      participante: cents("participante"),
      revision: crypto.randomUUID(),
    };
    if (
      [next.equipe_link, next.participante_link].some(
        (link) => link && !safeLink(link),
      )
    ) {
      setMessage("Use links HTTPS válidos.");
      return;
    }
    if (next.enabled) {
      try {
        pixCode(next.pix, next.recipient, next.city, next.equipe);
        pixCode(next.pix, next.recipient, next.city, next.participante);
      } catch {
        setMessage(
          "Confira a chave Pix, o beneficiário, a cidade e os valores.",
        );
        return;
      }
      if (
        !confirm(
          "Liberar cobranças para " +
            next.recipient +
            " com a chave " +
            next.pix +
            "? Confira também o destino e o valor dos links de cartão.",
        )
      )
        return;
    }
    setBusy(true);
    const { data, error } = await supabase
      .from("manual_payment_settings")
      .update(next)
      .eq("id", 1)
      .eq("revision", config.revision)
      .select("*")
      .maybeSingle();
    setBusy(false);
    if (error || !data) {
      setMessage(
        "Não foi possível salvar. Atualize as configurações para conferir a versão atual.",
      );
      return;
    }
    setConfig(data);
    setMessage(data.enabled ? "Central ativa." : "Central desativada.");
  }
  return (
    <section className="mb-6 rounded-2xl border border-[#35312a] bg-[#141414] p-5 sm:p-6">
      {!config && <div className="flex items-center justify-between gap-3"><p className="text-sm text-gray-400">{message||"Carregando configurações..."}</p><button type="button" onClick={()=>void load()} className="rounded-lg border border-white/20 px-3 py-2 text-sm">Atualizar</button></div>}
      {config && (
        <form
          key={config.revision}
          className="grid gap-4 text-sm text-gray-300 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(new FormData(e.currentTarget));
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2"><h2 className="text-lg font-bold text-white">Valores por categoria</h2><button type="button" disabled={busy} onClick={()=>{if(window.confirm("Atualizar e descartar alterações não salvas?"))void load();}} className="rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold">Atualizar</button><span className={"rounded-full border px-3 py-1 text-xs font-bold "+(config.enabled?"border-emerald-700 text-emerald-300":"border-gray-600 text-gray-300")}>{config.enabled?"Central ativa":"Central desativada"}</span></div>
          {(["equipe", "participante"] as const).map((k) => (
            <label key={k}>
              Valor em reais · {k}
              <input
                className={input}
                type="number"
                min="0.01"
                max="999999.99"
                required
                step="0.01"
                name={k}
                defaultValue={(config[k] / 100).toFixed(2)}
              />
            </label>
          ))}
          <div className="mt-4 border-t border-white/10 pt-4 sm:col-span-2"><h2 className="text-lg font-bold text-white">Dados de pagamento</h2><p className="mt-1 text-xs text-gray-400">Confira o beneficiário e os links de cobrança antes de ativar.</p></div>
          {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
            <label key={k}>
              {labels[k]}
              <input
                className={input}
                type={k.endsWith("link") ? "url" : "text"}
                name={k}
                defaultValue={config[k]}
                maxLength={
                  k === "pix"
                    ? 77
                    : k === "city"
                      ? 60
                      : k === "recipient"
                        ? 100
                        : k === "installments"
                          ? 180
                          : 2048
                }
              />
            </label>
          ))}
          <p className="sm:col-span-2">
            Deixe o link vazio para oferecer só Pix naquela categoria. Use links
            reutilizáveis e confira o valor no provedor ao alterar os preços.
          </p>
          <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/30 p-4">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={config.enabled}
            />{" "}
            Liberar pagamentos no site
          </label>
          <button
            disabled={busy}
            className="rounded-xl bg-[#E4BF79] p-3 font-black text-black"
          >
            {busy ? "Salvando…" : "Salvar configurações"}
          </button>
          <a
            href="/pagamento"
            target="_blank"
            rel="noreferrer"
            className="text-[#E4BF79] underline"
          >
            Abrir central de pagamentos
          </a>
        </form>
      )}
      <p role="status" className="mt-2 text-sm text-[#E4BF79]">
        {message}
      </p>
    </section>
  );
}
type EventRow = {
  id: number;
  created_at: string;
  status: string;
  receipt: string | null;
  amount: number | null;
  actor: string | null;
};
export function PaymentHistory({ id }: { id: string }) {
  const [events, setEvents] = useState<EventRow[] | null>(null);
  useEffect(() => {
    let active = true;
    void supabase
      .from("manual_payment_history")
      .select("id,created_at,status,receipt,amount,actor")
      .eq("registration_id", id)
      .order("id", { ascending: false })
      .then(({ data }) => {
        if (active) setEvents(data);
      });
    return () => {
      active = false;
    };
  }, [id]);
  return (
    <section className="my-6 rounded-2xl border border-[#353535] p-4">
      <h3 className="font-bold text-[#E4BF79]">Histórico de pagamentos</h3>
      {!events ? (
        <p className="text-sm text-gray-400">
          Histórico indisponível ou carregando.
        </p>
      ) : !events.length ? (
        <p className="text-sm text-gray-400">Nenhuma alteração registrada.</p>
      ) : (
        events.map((row) => (
          <div
            key={row.id}
            className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3 text-sm"
          >
            <time>{new Date(row.created_at).toLocaleString("pt-BR")}</time>
            <strong>
              {row.status === "em_analise" ? "Em análise" : row.status}
            </strong>
            {row.amount && <span>Valor previsto {money(row.amount)}</span>}
            {row.actor && (
              <span className="break-all text-xs text-gray-400">
                Admin {row.actor}
              </span>
            )}
            {row.receipt && (
              <PrivateAttachment
                url={row.receipt}
                className="text-[#E4BF79] underline"
              >
                Ver comprovante
              </PrivateAttachment>
            )}
          </div>
        ))
      )}
    </section>
  );
}
