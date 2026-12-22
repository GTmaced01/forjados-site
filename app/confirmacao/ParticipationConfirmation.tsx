"use client";
import Image from "next/image";
import Link from "next/link";
import {useState,type FormEvent} from "react";
import TeamFooter from "../_components/TeamFooter";
import { useEdition } from "../_components/EditionProvider";
import { formatParticipationDeadline, participationText,type ParticipationStatus } from "../lib/participation";
import {normalizeParticipationCpf} from "../../supabase/functions/_shared/participation-security";

type Ticket={ticket:string;token:string;answer:ParticipationStatus|null};
type Stage="lookup"|"missing"|"review"|"answer"|"done";
const inputClass="w-full rounded-xl border border-[#42403a] bg-[#111111] px-4 py-4 text-white outline-none focus:border-[#C79A4A] focus:ring-1 focus:ring-[#C79A4A]";
const primary="w-full rounded-xl bg-[#C79A4A] px-5 py-4 text-center text-sm font-black text-black transition-colors hover:bg-[#E0B561] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C79A4A]";
const secondary="w-full rounded-xl border border-[#C79A4A]/50 px-5 py-3 text-center text-sm font-semibold text-[#E4BF79] hover:bg-[#C79A4A]/10";
const formatCpf=(value:string)=>value.replace(/\D/g,"").slice(0,11).replace(/^(\d{3})(\d)/,"$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/,"$1.$2.$3").replace(/\.(\d{3})(\d)/,".$1-$2");
export default function ParticipationConfirmation({deadline}:{deadline:string|null}){
  const {label:editionLabel}=useEdition();
  const [cpf,setCpf]=useState("");
  const [stage,setStage]=useState<Stage>("lookup");
  const [ticket,setTicket]=useState<Ticket|null>(null);
  const [answer,setAnswer]=useState<"sim"|"nao"|null>(null);
  const [saved,setSaved]=useState<ParticipationStatus|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [kept,setKept]=useState(false);
  const deadlineLabel=formatParticipationDeadline(deadline);
  async function send(body:unknown){
    const response=await fetch("/api/participacao",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data){const err=new Error(data?.error||"Não foi possível concluir. Tente novamente.");Object.assign(err,{status:response.status});throw err;}
    return data;
  }
  async function lookup(e:FormEvent){
    e.preventDefault();if(busy)return;
    if(!normalizeParticipationCpf(cpf)){setError("Informe um CPF válido.");return;}
    setBusy(true);setError("");setTicket(null);setAnswer(null);setSaved(null);setKept(false);
    try{
      const data=await send({action:"lookup",cpf});
      if(data.found===false){setStage("missing");return;}
      if(data.found!==true||!data.ticket||!data.token||![null,"sim","nao","indefinido"].includes(data.answer))throw new Error("Não foi possível consultar a inscrição.");
      setTicket({ticket:data.ticket,token:data.token,answer:data.answer});
      setStage(data.answer==="sim"||data.answer==="nao"?"review":"answer");
    }catch(err){setError(err instanceof Error?err.message:"Falha na consulta.");}
    finally{setBusy(false);}
  }
  async function save(e:FormEvent){
    e.preventDefault();if(busy||!ticket)return;
    if(!answer){setError("Selecione se você vai ou não participar.");return;}
    setBusy(true);setError("");
    try{
      const result=await send({action:"save",ticket:ticket.ticket,token:ticket.token,answer});
      if(!result.ok||result.answer!==answer)throw new Error("Não foi possível salvar. Tente novamente.");
      setSaved(answer);setTicket(null);setStage("done");setCpf("");
    }catch(err){
      setError(err instanceof Error?err.message:"Falha ao salvar.");
      if((err as {status?:number})?.status===409){setTicket(null);setStage("lookup");}
    }finally{setBusy(false);}
  }
  function reset(){setStage("lookup");setTicket(null);setCpf("");setAnswer(null);setSaved(null);setError("");setKept(false);}
  return <><main className="min-h-screen bg-[#0B0B0B] px-4 py-10 text-white sm:px-6 sm:py-16">
    <div className="mx-auto max-w-xl">
      <Link href="/equipe" className="mb-8 inline-flex text-sm font-semibold text-[#C79A4A] hover:underline">← Voltar à apresentação da equipe</Link>
      <div className="mb-8 text-center">
        <Image src="/logo-forjados.png" width={260} height={118} alt="FORJADOS" className="mx-auto mb-6 h-auto w-52" priority/>
        <p className="mb-3 text-xs font-bold tracking-[.2em] text-[#C79A4A]">FORJADOS · 1ª EDIÇÃO</p>
        <h1 className="text-3xl font-black leading-tight sm:text-4xl">Confirmação de participação</h1>
        <p className="mt-3 text-sm text-gray-300">Equipe · {editionLabel}</p>
      </div>
      <section id="confirmar-presenca" className="scroll-mt-6 overflow-hidden rounded-3xl border border-[#C79A4A]/30 bg-[#181717] shadow-2xl" aria-label="Confirmação de participação">
        <div className="border-b border-[#C79A4A]/20 bg-[#221c13] px-5 py-4 sm:px-8">
          <p className="text-xs font-medium text-[#E8C993]">PRAZO PARA RESPONDER</p>
          <p className="mt-1 text-xl font-black text-[#F1D39E]">{deadlineLabel||"Consulte a organização"}</p>
          <p className="mt-1 text-xs leading-relaxed text-gray-300">Ajude a organização a se preparar. Caso seus planos mudem, você pode atualizar sua resposta.</p>
        </div>
        <div className="space-y-5 p-5 sm:p-8">
          {error&&<p role="alert" className="rounded-xl border border-red-400/45 bg-red-950/25 p-3 text-sm text-red-200">{error}</p>}
          {stage==="lookup"&&<form onSubmit={lookup} className="space-y-5" noValidate>
            <h2 className="text-xl font-bold">Localize sua inscrição</h2>
            <p className="text-sm leading-relaxed text-gray-300">Informe o CPF utilizado na ficha da equipe. Use somente o seu próprio CPF.</p>
            <label htmlFor="confirmation-cpf" className="block text-sm font-semibold text-gray-200">CPF <span className="text-[#C79A4A]">*</span></label>
            <input id="confirmation-cpf" name="cpf" className={inputClass} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={cpf} onChange={e=>{setCpf(formatCpf(e.target.value));setError("");}} maxLength={14} required disabled={busy} aria-invalid={Boolean(error)}/>
            <button className={primary} disabled={busy}>{busy?"CONSULTANDO...":"LOCALIZAR INSCRIÇÃO"}</button>
            <p className="text-center text-xs text-gray-400">Ainda não preencheu a ficha da equipe? <Link href="/inscricaoequipe" className="font-bold text-[#E0B561] underline">Preencher ficha</Link></p>
          </form>}
          {stage==="missing"&&<div className="space-y-4" role="status"><h2 className="text-xl font-bold text-[#F1D39E]">Inscrição de equipe não localizada</h2><p className="text-sm text-gray-300">Para confirmar sua participação, é necessário preencher primeiro a ficha de inscrição da equipe. Confira o CPF ou faça sua inscrição.</p><Link href="/inscricaoequipe" className={primary+" block"}>PREENCHER FICHA</Link><button type="button" onClick={reset} className={secondary}>Consultar outro CPF</button></div>}
          {stage==="review"&&ticket&&<div className="space-y-5">
            <h2 className="text-xl font-bold">Você já respondeu!</h2>
            <div className="rounded-2xl border border-[#C79A4A]/35 bg-[#111111] p-5"><p className="text-xs text-gray-400">Sua resposta atual</p><p className="mt-2 text-2xl font-black text-[#E8C993]">{participationText(ticket.answer)}</p></div>
            <p className="text-sm text-gray-300">Deseja alterar sua resposta para esta edição?</p>
            <button type="button" className={primary} onClick={()=>{setStage("answer");setAnswer(null);}}>ALTERAR RESPOSTA</button>
            <button type="button" className={secondary} onClick={()=>{setSaved(ticket.answer);setKept(true);setTicket(null);setCpf("");setStage("done");}}>Manter minha resposta</button>
          </div>}
          {stage==="answer"&&ticket&&<form onSubmit={save} className="space-y-5">
            {ticket.answer&&<p className="rounded-xl border border-[#C79A4A]/25 bg-[#111111] p-3 text-sm text-gray-300">Resposta anterior: <strong className="text-[#E4BF79]">{participationText(ticket.answer)}</strong></p>}
            <fieldset disabled={busy} className="space-y-3"><legend className="mb-4 text-xl font-bold">Você vai participar da próxima edição?</legend>
              {([{value:"sim",label:"Sim, vou participar",detail:"Estarei disponível para servir na primeira edição."},{value:"nao",label:"Não vou participar",detail:"Não estarei disponível para esta edição."}] as const).map(option=><label key={option.value} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-colors ${answer===option.value?"border-[#C79A4A] bg-[#332718]":"border-[#333] bg-[#111111] hover:border-[#C79A4A]/60"}`}><input name="answer" type="radio" className="h-5 w-5 accent-[#C79A4A]" checked={answer===option.value} onChange={()=>{setAnswer(option.value);setError("");}} value={option.value}/><span><strong className="block">{option.label}</strong><span className="mt-1 block text-xs text-gray-400">{option.detail}</span></span></label>)}
            </fieldset>
            <button className={primary} disabled={busy||!answer}>{busy?"SALVANDO...":"SALVAR MINHA RESPOSTA"}</button>
            <button type="button" className={secondary} onClick={reset} disabled={busy}>Voltar</button>
          </form>}
          {stage==="done"&&saved&&<div role="status" className="space-y-5 text-center"><div className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-[#C79A4A]/50 bg-[#C79A4A]/10 text-3xl text-[#E4BF79]" aria-hidden="true">✓</div><h2 className="text-2xl font-black">{kept?"Resposta mantida":"Resposta registrada!"}</h2><p className="text-lg font-bold text-[#E4BF79]">{participationText(saved)}</p><p className="text-sm leading-relaxed text-gray-300">Sua resposta está registrada na inscrição da equipe. Se seus planos mudarem, use esta página para atualizá-la. A organização comunicará as orientações e a escala.</p><Link href="/equipe" className={primary+" block"}>VOLTAR À PÁGINA DA EQUIPE</Link><button type="button" className={secondary} onClick={reset}>Consultar novamente</button></div>}
        </div>
      </section>
      <p className="mt-6 text-center text-xs leading-relaxed text-gray-400">Precisa corrigir seu CPF ou tem dúvidas? <a href="mailto:forjados.ofc@gmail.com" className="font-semibold text-[#E4BF79] underline">Fale com a organização.</a></p>
    </div>
  </main><TeamFooter page="confirmation" /></>;
}
