"use client";

import { demoFetch } from "../../lib/demo-fixture";
import { useEffect, useState } from "react";
import { useEdition } from "../../_components/EditionProvider";
import { supabase } from "../../lib/supabase";

type Rule = {
  id: string;
  title: string;
  body: string;
  offset_days: number;
  enabled_at: string | null;
  revision: string;
  reserved: number;
  sent: number;
};
const descriptions: Record<string, string> = {
  registration: "Quando uma nova ficha de participante é recebida.",
  payment_confirmed: "Quando a confirmação do pagamento é registrada no painel.",
  payment_pending: "Após a inscrição, somente enquanto o pagamento constar como pendente.",
  documents_pending: "Após a inscrição, somente se faltar foto ou uma autorização obrigatória identificável na ficha.",
  event_guidance: "Antes do início da edição configurada, às 10h de Brasília, somente para participantes pagos.",
  event_countdown: "Antes do início da edição configurada, às 10h de Brasília, somente para participantes pagos.",
  document_alert: "Avisa o WhatsApp administrativo (final 1370) quando uma nova triagem aponta divergências ou leitura inconclusiva, enquanto a conferência humana estiver pendente. Pagador diferente, por si só, não gera alerta.",
  document_correction: "Avisa o participante quando a organização registra uma solicitação de correção na Conferência de documentos. O texto não inclui o arquivo nem os dados lidos.",
  document_reviewed: "Avisa o participante quando a organização conclui e atesta a conferência de um documento. Não confirma pagamento ou vaga.",
};
const documentRules = ["document_alert", "document_correction", "document_reviewed"];
const field = "mt-1 block w-full rounded-xl border border-[#474747] bg-[#090909] p-3 text-white";
const outline = "rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:border-amber-400 disabled:opacity-50";
const footer = "🔥 FORJADOS | Aviso da organização\nPara desativar mensagens automáticas, envie PARAR.";

async function request<T>(body: object): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Entre novamente no painel administrativo.");
  const response = await demoFetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/event-reminders`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Operação indisponível.");
  return data as T;
}
function failure(e: unknown) {
  return e instanceof Error ? e.message : "Não foi possível concluir.";
}

function RuleEditor({ rule, onSaved, onTest }: { rule: Rule; onSaved: () => Promise<void>; onTest: () => Promise<void> }) {
  const {edition}=useEdition();
  const formatDay=(value:string)=>value.split("-").reverse().join("/");
  const period=edition?formatDay(edition.start_date)+(edition.start_date===edition.end_date?"":" a "+formatDay(edition.end_date)):"Data a confirmar";
  const [body, setBody] = useState(rule.body);
  const [offset, setOffset] = useState(rule.offset_days);
  const [enabled, setEnabled] = useState(Boolean(rule.enabled_at));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const [testId, setTestId] = useState<string | null>(null);
  const immediate = ["registration", "payment_confirmed", ...documentRules].includes(rule.id);
  const organization = rule.id === "document_alert";
  const beforeEvent = rule.id.startsWith("event_");
  const changed = body.trim() !== rule.body || offset !== rule.offset_days || enabled !== Boolean(rule.enabled_at);
  const valid = body.trim().length > 0 && body.length <= 1200 && (!beforeEvent || body.replaceAll("{{data_forjados}}","00/00/0000 a 00/00/0000").length <= 1200) && Number.isInteger(offset) && (immediate ? offset === 0 : offset >= 1 && offset <= 30);

  async function save() {
    if (busy || !valid || !changed) return;
    const confirmation = enabled
      ? "Salvar e ativar esta regra? O envio real será automático para eventos elegíveis que ocorrerem a partir da ativação. Não serão enviados avisos retroativos."
      : "Salvar esta regra desativada? Uma entrega que já estiver em processamento poderá ser concluída.";
    if (!window.confirm(confirmation)) return;
    setBusy(true); setFeedback(""); setError(false);
    try {
      await request({ action: "save", ruleId: rule.id, revision: rule.revision, body, offsetDays: offset, enabled, confirmed: true });
      setFeedback("Regra salva."); await onSaved();
    } catch (e) { setError(true); setFeedback(failure(e)); }
    finally { setBusy(false); }
  }
  async function test() {
    if (busy || !valid || !window.confirm("Agendar um teste somente para o WhatsApp administrativo (final 1370)?")) return;
    const id = testId ?? crypto.randomUUID();
    setTestId(id); setBusy(true); setFeedback(""); setError(false);
    try {
      await request({ action: "test", ruleId: rule.id, id, body: beforeEvent ? body.replaceAll("{{data_forjados}}",period) : body, confirmed: true });
      setTestId(null); setFeedback("Teste agendado para o WhatsApp administrativo. Consulte o histórico da central.");
      void onTest();
    } catch (e) {
      setError(true); setFeedback(failure(e) + " Confira o histórico antes de repetir.");
    } finally { setBusy(false); }
  }
  return (
    <details className="rounded-xl border border-white/15 bg-[#101010] p-4">
      <summary className="cursor-pointer font-bold text-[#E4BF79]">
        {rule.title}{" "}
        <span className={`ml-2 text-xs font-medium ${rule.enabled_at ? "text-emerald-300" : "text-gray-400"}`}>{rule.enabled_at ? "Ativa" : "Desativada"}</span>
      </summary>
      <div className="mt-4 space-y-3">
        <p className="text-sm text-white/65">{descriptions[rule.id]}</p>
        {!immediate && <label className="block text-sm font-bold">{beforeEvent ? "Dias antes do evento" : "Dias após a inscrição"}
          <input className={field} type="number" min={1} max={30} step={1} value={Number.isNaN(offset) ? "" : offset} disabled={busy} onChange={e => setOffset(e.target.valueAsNumber)} />
        </label>}
        <label className="block text-sm font-bold">Mensagem
          <textarea className={field} rows={4} value={body} maxLength={1200} disabled={busy} onChange={e => { setBody(e.target.value); setTestId(null); }} />
        </label>
        <p className="text-xs text-white/50">{body.length}/1200 caracteres{beforeEvent && <> · Use {"{{data_forjados}}"} para incluir o período atualizado automaticamente.</>}</p>
        <div className="rounded-xl border border-white/10 bg-[#0c1713] p-3">
          <p className="mb-2 text-xs font-bold text-emerald-400">Prévia</p>
          <p className="whitespace-pre-wrap break-words text-sm">{(beforeEvent ? body.trim().replaceAll("{{data_forjados}}",period) : body.trim()) + "\n\n" + footer}</p>
        </div>
      <label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" className="mt-1 accent-amber-400" checked={enabled} disabled={busy} onChange={e => setEnabled(e.target.checked)} />{organization ? "Ativar alertas para o WhatsApp administrativo (final 1370)" : "Ativar envios automáticos para participantes elegíveis"}</label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={outline} disabled={busy || !valid} onClick={() => void test()}>Testar no meu WhatsApp</button>
          <button type="button" className="rounded-xl bg-[#C79A4A] px-4 py-2 text-sm font-bold text-black disabled:opacity-40" disabled={busy || !valid || !changed} onClick={() => void save()}>Salvar regra</button>
        </div>
        <p className="text-xs text-white/60">Envios reservados: {rule.reserved} · Enviados: {rule.sent}</p>
        {feedback && <p role="status" className={`text-sm ${error ? "text-red-300" : "text-emerald-300"}`}>{feedback}</p>}
      </div>
    </details>
  );
}

export default function EventReminders({ onHistoryChanged }: { onHistoryChanged: () => Promise<void> }) {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError("");
    try { setRules((await request<{rules: Rule[]}>({ action: "list" })).rules); }
    catch (e) { setError(failure(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    let active = true;
    request<{rules: Rule[]}>({ action: "list" })
      .then(r => { if (active) setRules(r.rules); })
      .catch(e => { if (active) setError(failure(e)); });
    return () => { active = false; };
  }, []);
  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-[#101010] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-white">Lembretes automáticos por evento</h3>
        <button type="button" className={outline} disabled={busy} onClick={() => { void load(); void onHistoryChanged(); }}>Atualizar regras</button>
      </div>
      <p className="text-sm text-white/65">Configure e teste cada regra antes de ativar. Os envios respeitam a fila existente, a opção PARAR e a elegibilidade no instante do envio. Os lembretes convencionais são enviados no máximo uma vez por inscrição e número, até 500 envios por regra nesta edição. Não há envio retroativo; eventos vencidos há mais de 24 horas são ignorados.</p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!rules && !error && <p className="text-sm text-white/55">Carregando regras...</p>}
      {rules && <div className="grid gap-2">{rules.filter(rule => !documentRules.includes(rule.id)).map(rule => <RuleEditor key={rule.id + rule.revision} rule={rule} onSaved={load} onTest={onHistoryChanged} />)}</div>}
      {rules && rules.some(rule => documentRules.includes(rule.id)) && <details className="rounded-xl border border-white/15 bg-[#151515] p-4">
        <summary className="cursor-pointer font-bold text-[#E4BF79]">Avisos da análise documental</summary>
        <div className="mt-4 space-y-3">
          <p className="text-sm text-white/65">As novas regras usam somente resultados e decisões dos documentos atuais. Avisos do mesmo tipo para uma inscrição são agrupados; novos eventos respeitam um intervalo de 30 minutos. Não inclua nomes, documentos, dados bancários ou informações sensíveis nas mensagens. Os testes vão exclusivamente ao WhatsApp administrativo.</p>
          {documentRules.map(id => rules.find(rule => rule.id === id)).filter((rule): rule is Rule => Boolean(rule)).map(rule => <RuleEditor key={rule.id + rule.revision} rule={rule} onSaved={load} onTest={onHistoryChanged} />)}
        </div>
      </details>}
    </div>
  );
}
