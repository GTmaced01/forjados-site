"use client";
import { useRef, useState } from "react";
import { BRAZIL_UFS } from "../../../supabase/functions/_shared/address";
import { formatCep, type CepResult } from "../../lib/cep";
import type { FieldErrors } from "../../lib/registration-validation";

const initial={cep:"",logradouro:"",numero_endereco:"",bairro:"",cidade:"",uf:"",complemento:""};
export default function AddressFields({idFor,errors,onClearErrors}:{idFor:(name:string)=>string;errors:FieldErrors;onClearErrors:(names:string[])=>void}){
  const [address,setAddress]=useState(initial);
  const [manual,setManual]=useState(false);
  const [searchOpen,setSearchOpen]=useState(false);
  const [search,setSearch]=useState({uf:"",cidade:"",logradouro:""});
  const [results,setResults]=useState<CepResult[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [found,setFound]=useState(false);
  const current=useRef(0);
  const numberRef=useRef<HTMLInputElement>(null);
  const arrow=<svg className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#C79A4A]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>;
  const base="w-full rounded-2xl border bg-[#0F0F10] px-5 py-4 text-white outline-none focus:border-[#C79A4A]";
  function apply(result:CepResult){
    setAddress(prev=>({...prev,cep:result.cep,logradouro:result.logradouro,bairro:result.bairro,cidade:result.cidade,uf:result.uf}));
    setFound(true);setManual(false);setSearchOpen(false);setResults([]);onClearErrors(["cep","logradouro","bairro","cidade","uf"]);
    setMessage(result.logradouro?"Endereço encontrado. Confira os dados e informe o número.":"CEP geral encontrado. Complete o logradouro e o número.");
    if(result.logradouro)requestAnimationFrame(()=>numberRef.current?.focus());
  }
  async function lookup(params:URLSearchParams,byCep:boolean){
    const id=++current.current;setBusy(true);setMessage("");setResults([]);
    try{
      const response=await fetch("/api/cep?"+params.toString(),{signal:AbortSignal.timeout(10000)});
      const data=await response.json();
      if(id!==current.current)return;
      if(!response.ok)throw new Error(data.error||"Consulta indisponível.");
      const list=(data.results||[]) as CepResult[];
      if(byCep&&list.length){apply(list[0]);return;}
      if(!list.length){setFound(false);setMessage("Nenhum CEP encontrado. Confira os dados, pesquise pelo endereço ou informe manualmente.");return;}
      setResults(list);setMessage("Selecione o CEP que corresponde ao seu endereço.");
    }catch(error){
      if(id===current.current)setMessage(error instanceof Error?error.message:"Não foi possível pesquisar. Preencha manualmente.");
    }finally{if(id===current.current)setBusy(false);}
  }
  function changeCep(value:string){
    const cep=formatCep(value);current.current++;setBusy(false);setMessage("");setFound(false);setResults([]);
    setAddress(manual?{...address,cep}:{...initial,cep,numero_endereco:address.numero_endereco,complemento:address.complemento});
    onClearErrors(["cep","logradouro","bairro","cidade","uf"]);
    if(cep.length===9&&!manual)void lookup(new URLSearchParams({cep:cep.replace("-","")}),true);
  }
  function toggleManual(){current.current++;setBusy(false);setMessage("");setResults([]);setSearchOpen(false);setManual(v=>!v);setFound(false);onClearErrors(["cep","logradouro","bairro","cidade","uf"]);}
  function field(name:keyof typeof initial,label:string,options:{required?:boolean;max?:number;autoComplete?:string}={}){
    const required=options.required!==false;
    return <div><label htmlFor={idFor(name)} className="mb-2 block font-medium text-gray-300">{label}{required&&<span className="ml-1 font-bold text-[#C79A4A]">*</span>}</label>
      <input ref={name==="numero_endereco"?numberRef:undefined} id={idFor(name)} name={name} value={address[name]} required={required} maxLength={options.max} autoComplete={options.autoComplete} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name]?idFor(name)+"-error":undefined} onChange={e=>setAddress(p=>({...p,[name]:e.target.value}))} className={base+(errors[name]?" border-red-400":" border-[#2A2A2A]")} placeholder={name==="numero_endereco"?"Ex.: 123 ou S/N":undefined} />
      {errors[name]&&<p id={idFor(name)+"-error"} className="mt-2 text-sm text-red-300">{errors[name]}</p>}</div>;
  }
  return <section aria-label="Endereço residencial" className="space-y-4 rounded-2xl border border-[#2A2A2A] p-4 sm:p-5">
    <h3 className="font-black text-lg text-[#C79A4A]">Endereço residencial</h3>
    <input type="hidden" name="cep_manual" value={manual?"true":"false"}/>
    <div><label htmlFor={idFor("cep")} className="mb-2 block text-gray-300 font-medium">CEP{!manual&&<span className="ml-1 font-bold text-[#C79A4A]">*</span>}</label>
      <div className="flex gap-2"><input id={idFor("cep")} name="cep" value={address.cep} required={!manual} inputMode="numeric" autoComplete="postal-code" maxLength={9} onChange={e=>changeCep(e.target.value)} aria-invalid={Boolean(errors.cep)} aria-describedby={errors.cep?idFor("cep")+"-error":undefined} placeholder="00000-000" className={base+(errors.cep?" border-red-400":" border-[#2A2A2A]")}/>
      <button type="button" disabled={busy||address.cep.length!==9} onClick={()=>void lookup(new URLSearchParams({cep:address.cep.replace("-","")}),true)} className="rounded-xl bg-[#C79A4A] px-4 font-bold text-black disabled:opacity-50">Buscar</button></div>
      {errors.cep&&<p id={idFor("cep")+"-error"} className="mt-2 text-sm text-red-300">{errors.cep}</p>}
    </div>
    <div className="flex flex-wrap gap-4 text-sm"><button type="button" onClick={()=>{setSearchOpen(v=>!v);setResults([]);}} aria-expanded={searchOpen} className="font-bold text-[#C79A4A] underline">Não sei meu CEP</button><button type="button" onClick={toggleManual} className="text-gray-300 underline">{manual?"Voltar à busca automática":"Preencher manualmente"}</button></div>
    {searchOpen&&<div className="space-y-3 rounded-xl border border-[#C79A4A]/50 p-4"><p className="text-sm text-gray-300">Informe UF, cidade e pelo menos três letras da rua para pesquisar.</p>
      <label className="block text-sm">Estado<div className="relative"><select aria-label="Estado para pesquisa" value={search.uf} onChange={e=>setSearch(p=>({...p,uf:e.target.value}))} className={base+" pr-12 appearance-none"}><option value="">Selecione</option>{BRAZIL_UFS.map(x=><option key={x}>{x}</option>)}</select>{arrow}</div></label>
      <label className="block text-sm">Cidade<input aria-label="Cidade para pesquisa" value={search.cidade} maxLength={120} onChange={e=>setSearch(p=>({...p,cidade:e.target.value}))} className={base}/></label>
      <label className="block text-sm">Rua / logradouro<input aria-label="Rua para pesquisa" value={search.logradouro} maxLength={120} onChange={e=>setSearch(p=>({...p,logradouro:e.target.value}))} className={base}/></label>
      <button type="button" disabled={busy||!search.uf||search.cidade.trim().length<3||search.logradouro.trim().length<3} onClick={()=>void lookup(new URLSearchParams(search),false)} className="w-full rounded-xl bg-[#C79A4A] p-3 font-bold text-black disabled:opacity-50">Pesquisar CEP</button>
      {results.length>0&&<ul className="max-h-64 overflow-y-auto space-y-2">{results.map((r,i)=><li key={r.cep+i}><button type="button" onClick={()=>apply(r)} className="w-full text-left rounded-xl border border-[#444] p-3 hover:border-[#C79A4A]"><strong className="text-[#C79A4A]">{r.cep}</strong> · {r.logradouro||"CEP geral"}{r.referencia?" ("+r.referencia+")":""}<br/><span className="text-sm text-gray-300">{r.bairro} · {r.cidade}/{r.uf}</span></button></li>)}</ul>}
    </div>}
    {busy&&<p role="status" className="text-sm text-[#C79A4A]">Consultando CEP...</p>}{message&&<p role="status" className="text-sm text-gray-300">{message}</p>}
    {manual&&<p className="text-sm text-amber-300">Preencha os dados abaixo. Se não souber o CEP, pode deixá-lo em branco.</p>}
    {found&&<p className="text-xs text-gray-400">Dados preenchidos automaticamente. Edite se for necessário.</p>}
    {field("logradouro","Rua / logradouro",{max:120,autoComplete:"address-line1"})}
    <div className="grid gap-3 sm:grid-cols-2">{field("numero_endereco","Número",{max:25})}{field("complemento","Complemento (opcional)",{max:80,required:false,autoComplete:"address-line2"})}</div>
    {field("bairro","Bairro (se houver)",{max:65,required:false,autoComplete:"address-level3"})}
    <div className="grid gap-3 sm:grid-cols-[1fr_110px]">{field("cidade","Cidade",{max:120,autoComplete:"address-level2"})}
    <div><label htmlFor={idFor("uf")} className="mb-2 block font-medium text-gray-300">UF <span className="text-[#C79A4A]">*</span></label><div className="relative"><select id={idFor("uf")} name="uf" value={address.uf} required autoComplete="address-level1" onChange={e=>setAddress(p=>({...p,uf:e.target.value}))} aria-invalid={Boolean(errors.uf)} aria-describedby={errors.uf?idFor("uf")+"-error":undefined} className={base+" pr-12 appearance-none "+(errors.uf?"border-red-400":"border-[#2A2A2A]")}><option value="">UF</option>{BRAZIL_UFS.map(x=><option key={x}>{x}</option>)}</select>{arrow}</div>{errors.uf&&<p id={idFor("uf")+"-error"} className="mt-2 text-sm text-red-300">{errors.uf}</p>}</div></div>
  </section>;
}
