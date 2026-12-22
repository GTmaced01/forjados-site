"use client";
import { demoFetch } from "../../lib/demo-fixture";
import { useEffect, useState } from "react";
import { useEdition } from "../../_components/EditionProvider";
import { formatEdition, validEdition, type Edition } from "../../lib/edition";
import { supabase } from "../../lib/supabase";

export default function EditionSettings(){
  const {edition,setEdition}=useEdition();
  const [draft,setDraft]=useState<Edition|null>(edition);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState("");
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    demoFetch("/api/edition",{cache:"no-store",signal:AbortSignal.timeout(6000)}).then(async r=>{
      if(!r.ok)throw new Error("Data indisponível. Confira a implantação da configuração.");
      const {edition:row}=await r.json();
      if(!validEdition(row)||!row.revision)throw new Error("Configuração inválida.");
      if(active){setDraft(row);setEdition(row);setFeedback("");setError(false);}
    }).catch((e:Error)=>{if(active){setError(true);setFeedback(e.message);}});
    return()=>{active=false;};
  },[setEdition,attempt]);
  const valid=validEdition(draft);
  const changed=draft&&edition&&(draft.start_date!==edition.start_date||draft.end_date!==edition.end_date);
  async function save(){
    if(!draft||!valid||!changed||busy||!draft.revision)return;
    if(!window.confirm("Alterar a data para "+formatEdition(draft)+"? Sites e novos lembretes automáticos passarão a usar a nova data. Revise avisos manuais já agendados e o prazo da equipe."))return;
    setBusy(true);setFeedback("");setError(false);
    try{
      const {data,error}=await supabase.from("edition_settings").update({start_date:draft.start_date,end_date:draft.end_date,revision:crypto.randomUUID()}).eq("id",1).eq("revision",draft.revision).select("start_date,end_date,revision").maybeSingle();
      if(error||!validEdition(data))throw new Error("Não foi possível salvar. Atualize a configuração para conferir a data atual e sua sessão.");
      setEdition(data);setDraft(data);setFeedback("Data atualizada. Os novos acessos já consultam a nova edição.");
    }catch(e){setError(true);setFeedback(e instanceof Error?e.message:"Não foi possível salvar.");}
    finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-[#493d29] bg-[#141414] p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-[#E4BF79]">Data do próximo Forjados</h2><button type="button" disabled={busy} onClick={()=>{if(!changed||window.confirm("Descartar as alterações ainda não salvas?"))setAttempt(n=>n+1);}} className="rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold disabled:opacity-40">Atualizar</button></div>
    <p className="mt-1 text-sm text-gray-400">Uma data para o site, a equipe, as fichas e os relógios regressivos.</p>
    <div className="my-4 rounded-xl border border-[#C79A4A]/25 bg-[#C79A4A]/10 p-4"><p className="text-xs text-[#E4BF79]">Período configurado</p><p className="mt-1 text-lg font-bold">{formatEdition(edition)}</p></div>
    <form onSubmit={e=>{e.preventDefault();void save();}}>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["start_date","end_date"] as const).map((key,i)=><label key={key} className="text-sm text-gray-300">{i===0?"Data de início":"Data de término"}<input type="date" min={key==="end_date"?draft?.start_date||"2020-01-01":"2020-01-01"} max="2100-12-31" required disabled={busy||!draft?.revision} value={draft?.[key]??""} onChange={e=>setDraft(old=>old?{...old,[key]:e.target.value}:null)} className="mt-2 w-full rounded-xl border border-[#49443b] bg-[#090909] p-3 text-white"/></label>)}
      </div>
      {draft&&!valid&&<p className="mt-2 text-sm text-red-300">Informe datas válidas em ordem cronológica.</p>}
      <p className="my-4 text-xs leading-relaxed text-gray-400">Lembretes automáticos ainda não enviados acompanham o novo início. Mensagens manuais, textos personalizados e o prazo da equipe precisam ser conferidos separadamente.</p>
      <button type="submit" disabled={busy||!draft?.revision||!valid||!changed} className="rounded-xl bg-[#C79A4A] px-5 py-3 text-sm font-bold text-black disabled:opacity-40">{busy?"Salvando...":"Salvar datas da edição"}</button>
      {feedback&&<p role="status" className={"mt-3 text-sm "+(error?"text-red-300":"text-emerald-300")}>{feedback}</p>}
    </form>
  </section>;
}
