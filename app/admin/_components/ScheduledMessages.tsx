"use client";

import { demoFetch } from "../../lib/demo-fixture";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import EventReminders from "./EventReminders";

const audiences = {
  test: "Teste — WhatsApp administrativo (final 1370)",
  participants: "Todos os participantes inscritos",
  paid: "Participantes com pagamento confirmado",
  pending: "Participantes com pagamento pendente",
} as const;
type Audience = keyof typeof audiences;
type Counts = { total: number; pending: number; dispatching: number; sent: number; skipped: number; uncertain: number; cancelled: number };
type Campaign = { id: string; title: string; body: string; audience: Audience | "organization"; scheduled_at: string; state: string; counts: Counts };
const statuses: Record<string, string> = {
  scheduled: "Agendado", running: "Em processamento", finished: "Concluído",
  cancelled: "Cancelado", expired: "Expirado", needs_review: "Revisão necessária",
};
const field = "mt-1 block w-full rounded-xl border border-[#474747] bg-[#090909] p-3 text-white";
const outline = "rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:border-amber-400 disabled:opacity-50";
const timeLabel = (value: string) => new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const footer = "🔥 FORJADOS | Aviso da organização\nPara desativar mensagens automáticas, envie PARAR.";

async function request<T>(body: object): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Entre novamente no painel administrativo.");
  const response = await demoFetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/scheduled-whatsapp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Não foi possível realizar a operação.");
  return data as T;
}
function failure(e: unknown) { return e instanceof Error ? e.message : "Não foi possível concluir. Tente novamente."; }

export default function ScheduledMessages() {
  const [section, setSection]=useState<"manual"|"automatic"|"history">("manual");
  const [automaticVisited,setAutomaticVisited]=useState(false);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [audience, setAudience] = useState<Audience>("test");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState("");
  const [preview, setPreview] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  function resetConfirmation() { setConfirmed(false); setRequestId(null); }
  async function load() {
    setBusy(true); setFeedback(""); setError(false);
    try { setCampaigns((await request<{campaigns: Campaign[]}>({ action: "list" })).campaigns); }
    catch (e) { setError(true); setFeedback(failure(e)); }
    finally { setBusy(false); }
  }
  useEffect(()=>{
    let active=true;
    request<{campaigns:Campaign[]}>({action:"list"}).then(r=>{if(active)setCampaigns(r.campaigns);}).catch(e=>{if(active){setError(true);setFeedback(failure(e));}});
    return()=>{active=false;};
  },[]);
  async function checkAudience() {
    setBusy(true); setFeedback(""); setError(false); setPreview(null); resetConfirmation();
    try { setPreview((await request<{count: number}>({ action: "preview", audience })).count); }
    catch (e) { setError(true); setFeedback(failure(e)); }
    finally { setBusy(false); }
  }
  async function schedule() {
    if (busy || !confirmed || preview === null || preview < 1 || preview > 500) return;
    const date = new Date(when + "-03:00");
    if (!title.trim() || !body.trim() || !Number.isFinite(date.getTime()) || date.getTime() < Date.now() + 30000 || date.getTime() > Date.now() + 366 * 86400000) {
      setError(true); setFeedback("Informe título, mensagem e horário futuro (mínimo de 30 segundos e máximo de 366 dias)."); return;
    }
    if (!window.confirm(`Agendar para ${timeLabel(date.toISOString())}, público: ${audiences[audience]}?\nEstimativa atual: ${preview} destinatário(s). Nenhum envio imediato.`)) return;
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id); setBusy(true); setError(false); setFeedback("");
    try {
      await request({ action: "schedule", id, audience, title, body, scheduledAt: date.toISOString(), confirmed: true });
      setTitle(""); setBody(""); setWhen(""); setPreview(null); setAudience("test"); resetConfirmation();
      setFeedback("Mensagem agendada com sucesso."); setSection("history");
      try { setCampaigns((await request<{campaigns: Campaign[]}>({ action: "list" })).campaigns); }
      catch { setFeedback("Mensagem agendada. Atualize o histórico para visualizar."); }
    } catch (e) { setError(true); setFeedback(failure(e) + " Confira o histórico antes de criar outro agendamento."); }
    finally { setBusy(false); }
  }
  async function cancel(campaign: Campaign) {
    if (busy || !window.confirm("Cancelar este agendamento? Envios já iniciados podem ser concluídos; os demais serão interrompidos.")) return;
    setBusy(true); setFeedback(""); setError(false);
    try {
      await request({ action: "cancel", id: campaign.id });
      setFeedback("Agendamento cancelado.");
      try { setCampaigns((await request<{campaigns: Campaign[]}>({ action: "list" })).campaigns); }
      catch { setFeedback("Agendamento cancelado. Atualize o histórico."); }
    } catch (e) { setError(true); setFeedback(failure(e)); }
    finally { setBusy(false); }
  }
  return (
    <section className="space-y-5">
      <nav aria-label="Áreas de mensagens" className="flex flex-wrap gap-2 rounded-xl border border-[#35312a] bg-[#141414] p-2">
        {([["manual","Novo agendamento"],["automatic","Regras automáticas"],["history","Histórico"]] as const).map(([key,label])=><button type="button" key={key} aria-pressed={section===key} onClick={()=>{if(key==="automatic")setAutomaticVisited(true);setSection(key);}} className={"rounded-lg px-4 py-3 text-sm font-bold "+(section===key?"bg-[#C79A4A] text-black":"text-gray-300 hover:bg-white/5")}>{label}</button>)}
      </nav>
      {automaticVisited && <div hidden={section!=="automatic"}><EventReminders onHistoryChanged={load}/></div>}
      <div hidden={section!=="manual"} className="rounded-2xl border border-[#35312a] bg-[#141414] p-4 sm:p-6">
        <h3 className="text-lg font-bold text-white">Novo agendamento manual</h3>
        <form onSubmit={e => { e.preventDefault(); void schedule(); }} className="space-y-4 rounded-2xl border border-white/10 bg-[#101010] p-4 sm:p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm font-bold">Título interno<input className={field} required maxLength={100} value={title} disabled={busy} onChange={e => { setTitle(e.target.value); resetConfirmation(); }} placeholder="Ex.: Lembrete de documentação" /></label>
            <label className="text-sm font-bold">Público<select className={field} value={audience} disabled={busy} onChange={e => { setAudience(e.target.value as Audience); setPreview(null); resetConfirmation(); }}>{Object.entries(audiences).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className="text-sm font-bold">Data e horário (Brasília)<input className={field} type="datetime-local" required value={when} disabled={busy} onChange={e => { setWhen(e.target.value); resetConfirmation(); }} /></label>
            <div className="flex items-end gap-3"><button type="button" className={outline} disabled={busy} onClick={checkAudience}>Consultar destinatários</button>{preview !== null && <span className="text-sm text-white/75">{preview} {preview === 1 ? "destinatário" : "destinatários"} (estimativa)</span>}</div>
          </div>
          <label className="block text-sm font-bold">Mensagem<textarea className={field} rows={5} required maxLength={1200} value={body} disabled={busy} onChange={e => { setBody(e.target.value); resetConfirmation(); }} placeholder="Escreva o aviso que será recebido no WhatsApp." /></label>
          <p className="text-xs text-white/50">{body.length}/1200 caracteres. O rodapé de identificação e opção PARAR será acrescentado automaticamente.</p>
          {body.trim() && <div className="rounded-xl border border-white/10 bg-[#0c1713] p-4"><p className="mb-2 text-xs font-bold uppercase text-emerald-400">Prévia da mensagem</p><p className="whitespace-pre-wrap break-words text-sm">{body.trim() + "\n\n" + footer}</p></div>}
          <p className="text-sm text-white/65">O público é reavaliado no momento do envio. Somente inscrições elegíveis; quem tiver optado por PARAR será ignorado. Até 500 destinatários por agendamento, com processamento de uma mensagem por minuto. Use apenas comunicações esperadas pelos inscritos.</p>
          {preview !== null && (preview === 0 || preview > 500) && <p className="text-sm text-amber-300">Não é possível agendar para essa quantidade de destinatários.</p>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-amber-400" checked={confirmed} disabled={busy || preview === null || preview < 1 || preview > 500} onChange={e => setConfirmed(e.target.checked)} />Confirmo o conteúdo, o público e o horário. O envio será automático quando chegar a data.</label>
          <button type="submit" disabled={busy || !confirmed || preview === null || preview < 1 || preview > 500} className="rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-black hover:bg-amber-400 disabled:opacity-40">Agendar mensagem</button>
        </form>
      </div>
        {feedback && <p role="status" className={`rounded-xl border p-3 text-sm ${error ? "border-red-500/40 text-red-200" : "border-emerald-500/40 text-emerald-200"}`}>{feedback}</p>}
        <div hidden={section!=="history"} className="rounded-2xl border border-white/10 bg-[#101010] p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3"><h3 className="font-bold">Histórico de agendamentos</h3><button type="button" className={outline} disabled={busy} onClick={load}>Atualizar</button></div>
          {campaigns.length === 0 ? <p className="text-sm text-white/60">Nenhum agendamento registrado.</p> : <div className="space-y-3">{campaigns.map(c => <article key={c.id} className="rounded-xl border border-white/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-bold">{c.title}</h4><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">{statuses[c.state] ?? c.state}</span></div>
            <p className="mt-1 text-sm text-white/60">{timeLabel(c.scheduled_at)} · {c.audience === "organization" ? "Organização (WhatsApp administrativo)" : audiences[c.audience]}</p>
            <p className="my-2 whitespace-pre-wrap break-words text-sm">{c.body}</p>
            <p className="text-xs text-white/65">Total: {c.counts.total} · Enviados: {c.counts.sent} · Pendentes: {c.counts.pending + c.counts.dispatching} · Ignorados: {c.counts.skipped} · Incertos: {c.counts.uncertain} · Cancelados: {c.counts.cancelled}</p>
            {["scheduled", "running", "needs_review"].includes(c.state) && <button type="button" className={outline + " mt-3 text-red-300"} disabled={busy} onClick={() => void cancel(c)}>Cancelar agendamento</button>}
          </article>)}</div>}
          <p className="mt-3 text-xs text-white/50">“Enviado” indica aceitação pelo WhatsApp, não leitura. Envios incertos não são repetidos automaticamente. Se o servidor ficar indisponível, a fila expira após 24 horas.</p>
        </div>
    </section>
  );
}
