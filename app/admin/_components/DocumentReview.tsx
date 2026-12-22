"use client";

import { demoFetch } from "../../lib/demo-fixture";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { PrivateAttachment } from "./PrivateAttachment";

type Kind = "autorizacao" | "pastoral" | "comprovante";
type Doc = {
  file_token: string; registration_id: string; kind: Kind; full_name: string; file_url: string;
  submitted_at: string | null; expected_amount: number | null; expected_recipient: string | null;
  amount_basis: string | null; state: string; decision: string; result: Record<string, unknown> | null;
  analyzed_at: string | null; reviewed_at: string | null; review_attested: boolean; duplicate: boolean;
};
type Data = { worker: { enabled: boolean; paired: boolean; last_seen: string | null }; total: number; documents: Doc[] };
const kinds: Record<Kind, string> = { autorizacao: "Autorização de menor", pastoral: "Autorização pastoral", comprovante: "Comprovante de pagamento" };
const stateLabels: Record<string, string> = {pending:"Aguardando análise",processing:"Em análise local",analyzed:"Triagem concluída",failed:"Leitura inconclusiva"};
const decisions: Record<string, string> = {pending:"Revisão humana pendente",approved:"Conferência humana concluída",needs_correction:"Solicitar correção"};
const verdicts: Record<string, string> = {match:"Correspondência encontrada",different:"Divergência — conferir",not_found:"Não identificado",not_applicable:"Não aplicável",unavailable:"Sem referência"};
const outline = "rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:border-amber-400 disabled:opacity-50";
const field = "rounded-xl border border-[#474747] bg-[#090909] p-3 text-white";
const money=(v:unknown)=>typeof v==="number"?(v/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"Não identificado";
const date=(v:string|null)=>v?new Date(v).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—";
async function call<T>(body:object):Promise<T>{
  const {data:{session}}=await supabase.auth.getSession();
  if(!session)throw new Error("Entre novamente no painel administrativo.");
  const r=await demoFetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/document-review`,{method:"POST",
    headers:{Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(25000)});
  const data=await r.json();if(!r.ok)throw new Error(typeof data.error==="string"?data.error:"Serviço indisponível.");
  return data as T;
}
function failure(e:unknown){return e instanceof Error?e.message:"Não foi possível concluir.";}
function resultText(r:Record<string,unknown>,k:string){return typeof r[k]==="string"?String(r[k]):"Não identificado";}
function check(r:Record<string,unknown>,k:string){return verdicts[String(r[k])]??"Não avaliado";}
function ReviewCard({doc,refresh}:{doc:Doc;refresh:()=>Promise<void>}){
  const [attested,setAttested]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const r=doc.result;
  const attestation=doc.kind==="autorizacao"
    ?"Conferi a autorização assinada e confirmei diretamente com o responsável legal por um contato confiável."
    :doc.kind==="comprovante"
      ?"Conferi o comprovante e confirmei no extrato da conta recebedora que o crédito foi efetivado."
      :"Conferi a autorização pastoral, a identificação do participante e do pastor, e a assinatura.";
  async function review(decision:"approved"|"needs_correction"){
    if(busy||(decision==="approved"&&!attested)||!window.confirm(decision==="approved"?"Registrar conferência humana? Isso não altera o status financeiro da inscrição. Se a regra correspondente estiver ativa, poderá ser enviado um aviso pelo WhatsApp.":"Registrar necessidade de correção? Se a regra correspondente estiver ativa, o participante poderá receber um aviso de correção pelo WhatsApp."))return;
    setBusy(true);setMessage("");
    try{await call({action:"review",fileToken:doc.file_token,decision,attested:decision==="approved"&&attested,confirmed:true});setAttested(false);await refresh();}
    catch(e){setMessage(failure(e));}finally{setBusy(false);}
  }
  async function retry(){
    if(busy||!window.confirm("Solicitar nova leitura ao analisador local?"))return;
    setBusy(true);setMessage("");
    try{await call({action:"retry",fileToken:doc.file_token,confirmed:true});await refresh();}catch(e){setMessage(failure(e));}finally{setBusy(false);}
  }
  return <article className="space-y-3 rounded-xl border border-white/15 bg-[#101010] p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h4 className="font-bold">{doc.full_name}</h4><p className="text-sm text-white/65">{kinds[doc.kind]} · {date(doc.submitted_at)}</p></div>
      <span className="rounded-full bg-white/10 px-3 py-1 text-xs">{stateLabels[doc.state]??doc.state}</span>
    </div>
    <p className={`text-sm font-bold ${doc.decision==="approved"?"text-emerald-300":doc.decision==="needs_correction"?"text-red-300":"text-amber-300"}`}>{decisions[doc.decision]??doc.decision}{doc.reviewed_at?" · "+date(doc.reviewed_at):""}</p>
    <PrivateAttachment url={doc.file_url} className={outline}>Abrir documento original</PrivateAttachment>
    {doc.kind==="comprovante"&&<p className="text-sm text-white/65">Referência: {doc.expected_recipient||"Recebedor não configurado"} · {money(doc.expected_amount)} ({doc.amount_basis==="receipt_history"?"valor registrado no envio":"configuração atual"}).</p>}
    {doc.duplicate&&<p role="alert" className="rounded-lg border border-red-400/40 p-3 text-sm text-red-200">Possível comprovante repetido em outra inscrição. Confira no extrato antes de aprovar.</p>}
    {r&&<div className="space-y-2 rounded-xl border border-white/10 p-3 text-sm">
      <p className="font-bold text-[#E4BF79]">Triagem do documento</p>
      {doc.kind==="comprovante"?<>
        {(typeof r.expectedRecipient==="string"||typeof r.expectedAmount==="number")&&<p className="text-white/65">Referência utilizada na triagem: {resultText(r,"expectedRecipient")} · {money(r.expectedAmount)}</p>}
        <p>Recebedor lido: {resultText(r,"recipient")} · {check(r,"recipientCheck")}</p>
        <p>Valor lido: {money(r.amount)} · {check(r,"amountCheck")}</p>
        <p>Pagador identificado: {resultText(r,"payer")} · {r.payerCheck==="different"?"Titular diferente (pode ser pagamento de terceiro)":check(r,"payerCheck")}</p>
        <p>Data/hora lida: {resultText(r,"date")} {typeof r.time==="string"?r.time:""} · {r.dateCheck==="match"?"Data compatível com o envio":check(r,"dateCheck")}</p>
        <p>Situação textual: {({completed:"Indicação de conclusão",scheduled:"Indicação de agendamento",failed:"Indicação de falha/cancelamento",unknown:"Não identificada"} as Record<string,string>)[String(r.transactionStatus)]??"Não identificada"}</p>
      </>:<>
        <p>Nome do participante: {check(r,"nameCheck")}</p>
        {doc.kind==="pastoral"&&<p>Igreja: {check(r,"churchCheck")}</p>}
        <p className="text-amber-200">A análise não comprova autenticidade nem valida a assinatura. Confira o documento original.</p>
      </>}
      {typeof r.issue==="string"&&<p className="text-amber-200">Leitura limitada ou arquivo não processado. A revisão manual continua disponível.</p>}
      <p className="text-xs text-white/50">Método: {r.method==="ocr"?"OCR local":r.method==="text"?"Texto do PDF":"Não identificado"} · {date(doc.analyzed_at)}</p>
    </div>}
    {doc.kind==="comprovante"&&<p className="text-xs text-white/60">Uma imagem pode ser alterada e um Pix agendado pode não ser pago. Somente a confirmação bancária encerra a conferência financeira. O status de pagamento permanece separado.</p>}
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={attested} disabled={busy} onChange={e=>setAttested(e.target.checked)} className="mt-1 accent-amber-400"/>{attestation}</label>
    <div className="flex flex-wrap gap-2">
      <button className="rounded-xl bg-[#C79A4A] px-4 py-2 text-sm font-bold text-black disabled:opacity-40" type="button" disabled={busy||!attested} onClick={()=>void review("approved")}>Concluir conferência</button>
      <button className={outline+" text-red-300"} type="button" disabled={busy} onClick={()=>void review("needs_correction")}>Solicitar correção</button>
      {doc.state==="failed"&&doc.decision==="pending"&&<button className={outline} type="button" disabled={busy} onClick={retry}>Tentar nova análise</button>}
    </div>
    {message&&<p role="alert" className="text-sm text-red-300">{message}</p>}
  </article>;
}
export default function DocumentReview(){
  const [data,setData]=useState<Data|null>(null);
  const [kind,setKind]=useState<Kind|"all">("all");
  const [offset,setOffset]=useState(0);
  const [busy,setBusy]=useState(false);
  const [key,setKey]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState(false);
  const [observedAt,setObservedAt]=useState(0);
  async function load(nextOffset=offset,nextKind=kind){
    setBusy(true);setMessage("");setError(false);
    try{setData(await call<Data>({action:"list",offset:nextOffset,kind:nextKind}));setObservedAt(Date.now());setOffset(nextOffset);setKind(nextKind);}
    catch(e){setMessage(failure(e));setError(true);}finally{setBusy(false);}
  }
  useEffect(()=>{
    let active=true;
    call<Data>({action:"list",offset:0,kind:"all"}).then(r=>{if(active){setData(r);setObservedAt(Date.now());}}).catch(e=>{if(active){setError(true);setMessage(failure(e));}});
    return()=>{active=false;};
  },[]);
  async function pair(){
    if(busy||!window.confirm("Gerar nova chave exclusiva do analisador? Isso desativa o processamento e invalida a chave anterior. A chave será exibida apenas uma vez."))return;
    setBusy(true);setError(false);setMessage("");setKey("");
    try{const r=await call<{token:string}>({action:"pair",confirmed:true});setKey(r.token);await load();}
    catch(e){setMessage(failure(e));setError(true);}finally{setBusy(false);}
  }
  async function enable(){
    if(!data||busy)return;const enabled=!data.worker.enabled;
    if(!window.confirm(enabled?"Ativar a triagem local dos documentos privados existentes e futuros? A triagem não aprova assinaturas nem pagamentos.":"Pausar novas análises locais?"))return;
    setBusy(true);setError(false);setMessage("");
    try{await call({action:"enable",enabled,confirmed:true});await load();}catch(e){setMessage(failure(e));setError(true);}finally{setBusy(false);}
  }
  const connected=Boolean(data?.worker.last_seen&&observedAt-Date.parse(data.worker.last_seen)<5*60000);
  return <section className="mb-6 rounded-2xl border border-[#35312a] bg-[#141414] p-5">
    <div className="space-y-4">
      <p className="text-sm text-white/65">Os anexos permanecem privados. A leitura é executada no servidor local, sem serviços externos de inteligência artificial. A decisão final é da organização. Configure os avisos de triagem e conferência em Mensagens e agendamentos → Avisos da análise documental.</p>
      <div className="space-y-3 rounded-xl border border-white/15 bg-[#101010] p-4">
        <h3 className="text-lg font-bold">Analisador local</h3>
        <p className="text-sm">{!data?"Consultando...":data.worker.enabled?"Análise automática ativa":"Análise automática desativada"} · {connected?"Servidor conectado":data?.worker.paired?"Aguardando conexão":"Não pareado"}</p>
        {data?.worker.last_seen&&<p className="text-xs text-white/50">Último contato: {date(data.worker.last_seen)}</p>}
        <div className="flex flex-wrap gap-2">
          <button className={outline} type="button" disabled={busy} onClick={pair}>Gerar chave de pareamento</button>
          <button className={outline} type="button" disabled={busy||!data||(!data.worker.enabled&&!connected)} onClick={enable}>{data?.worker.enabled?"Pausar análises":"Ativar análises"}</button>
          <button className={outline} type="button" disabled={busy} onClick={()=>void load()}>Atualizar</button>
        </div>
        {key&&<div className="space-y-2 rounded-xl border border-amber-400/40 p-3">
          <p className="text-sm text-amber-200">Copie a chave e cole somente no instalador do servidor. Não envie por WhatsApp ou e-mail. Sair desta aba oculta a chave.</p>
          <code className="block select-all break-all text-xs">{key}</code>
          <button className={outline} type="button" onClick={()=>{void navigator.clipboard.writeText(key).then(()=>setMessage("Chave copiada.")).catch(()=>setMessage("Copie a chave manualmente."));}}>Copiar chave</button>
          <button className={outline+" ml-2"} type="button" onClick={()=>setKey("")}>Ocultar chave</button>
        </div>}
      </div>
      {message&&<p role="status" className={`text-sm ${error?"text-red-300":"text-emerald-300"}`}>{message}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold">Documentos recebidos ({data?.total??0})</h3>
        <label className="text-sm">Tipo <select aria-label="Tipo de documento" className={field} value={kind} disabled={busy} onChange={e=>void load(0,e.target.value as Kind|"all")}><option value="all">Todos</option>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      {data?.documents.length===0&&<p className="text-sm text-white/60">Nenhum documento disponível para conferência.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">{data?.documents.map(doc=><ReviewCard key={doc.file_token+doc.state+doc.decision+String(doc.reviewed_at)} doc={doc} refresh={()=>load()}/>)}</div>
      {data&&data.total>25&&<div className="flex items-center justify-between gap-2"><button type="button" className={outline} disabled={busy||offset===0} onClick={()=>void load(Math.max(0,offset-25))}>Anterior</button><span className="text-sm">{offset+1}–{Math.min(offset+25,data.total)} de {data.total}</span><button type="button" className={outline} disabled={busy||offset+25>=data.total} onClick={()=>void load(offset+25)}>Próxima</button></div>}
    </div>
  </section>;
}
