"use client";

import { useState } from "react";
import Link from "next/link";
import type { InputHTMLAttributes, ReactNode } from "react";
import GroupInvite from "./GroupInvite";
import AddressFields from "./AddressFields";
import SiteFooter from "../../_components/SiteFooter";
import TeamFooter from "../../_components/TeamFooter";
import {PARTICIPATION_OPTIONS, PARTICIPATION_PATH, formatParticipationDeadline} from "../../lib/participation";
import { useEdition } from "../../_components/EditionProvider";
import { isHostChurch } from "../../../supabase/functions/_shared/church";
import { TEAM_AREAS } from "../../../supabase/functions/_shared/team";
import { calcularIdade, prepareRegistration, SEX_OPTIONS, validateRegistration } from "../../lib/registration-validation";
import type { FieldErrors } from "../../lib/registration-validation";

const SUBMIT_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/submit-registration`;
const PREGNANCY_MESSAGE = "Conforme o Termo de Ciência, mulheres grávidas não poderão participar do Projeto FORJADOS.";
type Choice = { value: string; label: string };
const YES_NO = [{ value: "sim", label: "Sim" }, { value: "nao", label: "Não" }];

function formatarCPF(value: string) {
  return value.replace(/\D/g, "").slice(0, 11)
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}
function Field({ id, label, required = true, error, hint, children }: {
  id: string; label: string; required?: boolean; error?: string; hint?: ReactNode; children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-medium text-gray-300">
        {label}{required && <span className="ml-1 font-bold text-[#C79A4A]" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && <p id={id + "-hint"} className="mt-2 text-sm text-gray-400">{hint}</p>}
      {error && <p id={id + "-error"} className="mt-2 text-sm font-medium text-red-300">{error}</p>}
    </div>
  );
}
function CheckboxTermo({ id, name, checked, onChange, children, required = false, error }: {
  id: string; name: string; checked: boolean; onChange: (value: boolean) => void; children: ReactNode; required?: boolean; error?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={`flex cursor-pointer items-start gap-4 rounded-2xl border bg-[#111111] p-4 ${error ? "border-red-400" : "border-[#2A2A2A]"}`}>
        <input id={id} name={name} type="checkbox" value="true" checked={checked} required={required}
          onChange={event => onChange(event.target.checked)} aria-invalid={Boolean(error)} aria-describedby={error ? id + "-error" : undefined}
          className="mt-1 h-5 w-5 shrink-0 accent-[#C79A4A]" />
        <span className="text-sm leading-relaxed text-gray-300">
          {children}{required && <span className="ml-1 font-bold text-[#C79A4A]" aria-hidden="true">*</span>}
        </span>
      </label>
      {error && <p id={id + "-error"} className="mt-2 text-sm font-medium text-red-300">{error}</p>}
    </div>
  );
}
export function RegistrationForm({ categoria = "participante", deadline = null, payments = false }: { payments?: boolean; categoria?: "participante" | "equipe"; deadline?: string|null }) {
  const {label:editionLabel}=useEdition();
  const [carregando, setCarregando] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [ticket, setTicket] = useState<string>();
  const [recent,setRecent] = useState("");
  const [sucesso, setSucesso] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [tentouEnviar, setTentouEnviar] = useState(false);
  const [addressReset, setAddressReset] = useState(0);
  const [cpf, setCpf] = useState("");
  const [dataNascimento, setDataNascimento] = useState("");
  const [congrega, setCongrega] = useState("");
  const [igreja, setIgreja] = useState("");
  const [sexo, setSexo] = useState("");
  const [gestante, setGestante] = useState("");
  const [areasInteresse, setAreasInteresse] = useState<string[]>([]);
  const [experienciaSaude, setExperienciaSaude] = useState("");
  const [aceitouTermo, setAceitouTermo] = useState(false);
  const [aceitouPolitica, setAceitouPolitica] = useState(false);
  const [autorizaUsoImagem, setAutorizaUsoImagem] = useState(false);
  const idade = calcularIdade(dataNascimento);
  const ehMenor = Boolean(dataNascimento && idade >= 0 && idade < 18);
  const idFor = (name: string) => "inscricao-" + categoria + "-" + name;
  const errorFor = (name: string) => errors[name] || (name === "gestante" && sexo === "mulher" && gestante === "sim" ? PREGNANCY_MESSAGE : undefined);
  const inputProps = (name: string, hint = false) => ({
    id: idFor(name), name, required: true, "aria-invalid": Boolean(errorFor(name)),
    "aria-describedby": [hint ? idFor(name) + "-hint" : "", errorFor(name) ? idFor(name) + "-error" : ""].filter(Boolean).join(" ") || undefined,
  });
  const base = "w-full rounded-2xl border bg-[#0F0F10] px-5 py-4 text-white outline-none transition-colors focus:border-[#C79A4A]";
  const fieldClass = (name: string) => base + (errorFor(name) ? " border-red-400" : " border-[#2A2A2A]");
  function focusFirstError(form: HTMLFormElement, fields: FieldErrors) {
    const first = Object.keys(fields)[0];
    requestAnimationFrame(() => {
      const control = Array.from(form.elements).find(element => element.getAttribute("name") === first);
      if (control instanceof HTMLElement) {
        control.focus({ preventScroll: true });
        control.scrollIntoView?.({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      }
    });
  }
  function handleChange(event: React.ChangeEvent<HTMLFormElement>) {
    setMensagem("");
    if (!tentouEnviar) return;
    const name = event.target.getAttribute("name") || "";
    const next = validateRegistration(new FormData(event.currentTarget));
    const affected = name === "sexo" ? ["sexo", "gestante"] : name === "congrega" ? ["congrega", "igreja", "autorizacao_pastoral"] : name === "igreja" ? ["igreja", "autorizacao_pastoral"] :
      name === "data_nascimento" ? ["data_nascimento", "autorizacao_menor"] :
      name === "equipe_areas_interesse" ? ["equipe_areas_interesse", "equipe_area_outros", "equipe_experiencia_saude", "equipe_experiencia_saude_detalhes"] :
      name === "equipe_experiencia_saude" ? ["equipe_experiencia_saude", "equipe_experiencia_saude_detalhes"] : [name];
    setErrors(previous => {
      const result = { ...previous };
      for (const key of affected) { delete result[key]; if (next[key]) result[key] = next[key]; }
      return result;
    });
  }
  async function enviarFormulario(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSucesso(false);
    setMensagem("");
    setTentouEnviar(true);
    const dados = prepareRegistration(new FormData(form), categoria);
    const invalid = validateRegistration(dados);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      setMensagem("Revise os campos destacados abaixo para finalizar sua inscrição.");
      focusFirstError(form, invalid);
      return;
    }
    if (SUBMIT_URL.startsWith("undefined")) { setMensagem("Serviço de inscrição indisponível. Tente novamente mais tarde."); return; }
    setCarregando(true);
    try {
      const challenge = await fetch("/api/registration-challenge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categoria }) });
      const security = await challenge.json().catch(() => null);
      if (!challenge.ok || typeof security?.proof !== "string") {
        setMensagem(security?.error || "Não foi possível confirmar a verificação de segurança. Tente novamente.");
        return;
      }
      const response = await fetch(SUBMIT_URL, { method: "POST", body: dados, headers: { Accept: "application/json", "X-Registration-Proof": security.proof } });
      const payload = await response.json().catch(() => null) as { registration_id?: string; whatsapp_ticket?: string; ok?: boolean; error?: string; field_errors?: FieldErrors } | null;
      if (!response.ok || !payload?.ok) {
        if (payload?.field_errors) {
          setErrors(payload.field_errors);
          focusFirstError(form, payload.field_errors);
        }
        setMensagem(payload?.error || "Não foi possível concluir a inscrição. Tente novamente.");
        return;
      }
      setTicket(categoria === "participante" ? payload.whatsapp_ticket : undefined);
      setRecent(payload.registration_id || "");
      form.reset();
      setAddressReset(v=>v+1);
      setCpf(""); setDataNascimento(""); setCongrega(""); setIgreja(""); setSexo(""); setGestante("");
      setAreasInteresse([]); setExperienciaSaude("");
      setAceitouTermo(false); setAceitouPolitica(false); setAutorizaUsoImagem(false);
      setErrors({}); setTentouEnviar(false); setSucesso(true);
      setMensagem(categoria === "equipe" ? "Inscrição na equipe enviada com sucesso! Seus dados foram recebidos com segurança." : "Inscrição enviada com sucesso! Seus dados foram recebidos com segurança.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setMensagem("Não foi possível enviar a inscrição. Confira sua conexão e tente novamente.");
    } finally { setCarregando(false); }
  }
  function textField(name: string, label: string, attributes: InputHTMLAttributes<HTMLInputElement> = {}) {
    return <Field id={idFor(name)} label={label} error={errorFor(name)}><input {...inputProps(name)} type="text" {...attributes} className={fieldClass(name)} /></Field>;
  }
  function selectField(name: string, label: string, choices: readonly Choice[], value?: string, onChange?: (value: string) => void) {
    return (
      <Field id={idFor(name)} label={label} error={name === "gestante" && gestante === "sim" ? undefined : errorFor(name)}>
        <div className="relative">
          <select {...inputProps(name)} {...(value !== undefined ? { value } : { defaultValue: "" })} onChange={event => onChange?.(event.target.value)} className={fieldClass(name) + " appearance-none pr-12"}>
            <option value="">Selecione uma opção</option>
            {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
          <svg className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#C79A4A]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </div>
        {name === "gestante" && sexo === "mulher" && gestante === "sim" && (
          <div id={idFor("gestante") + "-error"} role="alert" className="mt-4 bg-[#B71C1C]/10 border border-[#B71C1C]/40 rounded-2xl p-4">
            <p className="text-red-300 font-bold">{PREGNANCY_MESSAGE}</p>
          </div>
        )}
      </Field>
    );
  }
  function fileField(name: string, label: string, pdf = false) {
    return <Field id={idFor(name)} label={label} error={errorFor(name)} hint={pdf ? "Imagem JPG, PNG, WebP ou PDF, com até 5 MB." : "Foto nítida em JPG, PNG ou WebP, com até 5 MB."}>
      <input {...inputProps(name, true)} type="file" accept={"image/jpeg,image/png,image/webp" + (pdf ? ",application/pdf" : "")} className={fieldClass(name) + " border-dashed"} />
    </Field>;
  }
  return (
    <>
      <main className="min-h-screen bg-[#0F0F10] px-4 py-12 text-white sm:px-6 sm:py-20">
        <section className="mx-auto max-w-3xl">
          <div className="mb-10">
            {categoria === "equipe" && <Link href="/equipe" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#C79A4A] hover:underline">← Voltar à apresentação da equipe</Link>}
            <span className="mb-6 inline-block rounded-full border border-[#C79A4A] px-4 py-2 text-sm uppercase tracking-widest text-[#C79A4A]">{categoria === "equipe" ? "FICHA DE INSCRIÇÃO · EQUIPE" : "FICHA DE INSCRIÇÃO"}</span>
            <div className="text-center">
              <img src="/logo-forjados.png" alt="Logo FORJADOS" className="mx-auto mb-6 w-full max-w-[320px]" />
              <p className="text-lg text-gray-300">{categoria === "equipe" ? "Preencha seus dados para se inscrever na equipe FORJADOS." : "Preencha seus dados para garantir sua inscrição."}</p>
              <p className="mt-2 text-sm text-gray-400">Os documentos enviados são protegidos e não ficam disponíveis publicamente.</p>
            </div>
          </div>
          {mensagem && <div role={sucesso ? "status" : "alert"} className={"mb-6 rounded-2xl border bg-[#181818] p-4 font-medium " + (sucesso ? "border-[#C79A4A] text-[#C79A4A]" : "border-red-400 text-red-300")}>{mensagem}
            {sucesso && <div className="mt-5 flex flex-wrap items-center gap-5">
              {payments && <Link href="/pagamento" className="rounded-xl bg-[#E4BF79] px-6 py-3 font-black text-black" onClick={()=>{try{sessionStorage.setItem("forjados.payment",recent)}catch{/* CPF fallback */}}}>Pagar agora</Link>}
              <Link href="/" className="text-white underline">Voltar ao site</Link>
            </div>}
            {sucesso&&categoria==="equipe"&&<p className="mt-3 text-sm text-gray-200">Se precisar alterar sua resposta de participação, acesse <Link href={PARTICIPATION_PATH} className="font-bold text-[#E0B561] underline">Confirmar participação</Link>.</p>}</div>}
          {categoria === "participante" && <GroupInvite ticket={sucesso ? ticket : undefined} endpoint={SUBMIT_URL} />}
          <form id="ficha-inscricao" noValidate onSubmit={enviarFormulario} onChange={handleChange} className="rounded-[32px] border border-[#2A2A2A] bg-[#181818] p-5 sm:p-8">
            <input type="hidden" name="categoria" value={categoria} />
            <input type="hidden" name="form_version" value={categoria === "equipe" ? "6" : "5"} />
            <div className="absolute -left-[10000px]" aria-hidden="true"><label>Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label></div>
            <p className="mb-8 text-sm text-gray-300">Os campos marcados com <span className="font-bold text-[#C79A4A]">*</span> são obrigatórios.</p>
            <fieldset disabled={carregando} className="space-y-8">
              <div className="space-y-4"><h2 className="text-2xl font-black text-[#C79A4A]">Foto de rosto</h2>{fileField("foto", "Envie sua foto de rosto")}</div>
              <div className="space-y-4">
                <h2 className="text-2xl font-black text-[#C79A4A]">Dados pessoais</h2>
                {textField("nome", "Nome completo", { maxLength: 160, autoComplete: "name" })}
                {textField("cpf", "CPF", { inputMode: "numeric", maxLength: 14, value: cpf, onChange: event => setCpf(formatarCPF(event.target.value)) })}
                {textField("telefone", "WhatsApp", { type: "tel", maxLength: 40, autoComplete: "tel" })}
                {textField("email", "E-mail", { type: "email", maxLength: 254, autoComplete: "email" })}
                <AddressFields key={addressReset} idFor={idFor} errors={errors} onClearErrors={names=>setErrors(prev=>{const next={...prev};for(const name of names)delete next[name];return next;})} />
                {textField("data_nascimento", "Data de nascimento", { type: "date", value: dataNascimento, onChange: event => setDataNascimento(event.target.value) })}
                {dataNascimento && idade >= 0 && <p className="text-sm text-gray-400">Idade identificada: <span className="font-bold text-[#C79A4A]">{idade} anos</span></p>}
                {selectField("congrega", "Congrega em alguma igreja?", YES_NO, congrega, value => { setCongrega(value); setIgreja(""); })}
                {congrega === "sim" && <div className="space-y-4 rounded-2xl border border-[#C79A4A] bg-[#0F0F10] p-5">
                  <h3 className="text-xl font-black text-[#C79A4A]">Autorização pastoral</h3>
                  {textField("igreja", "Qual igreja?", { maxLength: 160, value: igreja, onChange: event => setIgreja(event.target.value) })}
                  {isHostChurch(igreja) ? <p role="status" className="font-medium text-[#C79A4A]">Igreja responsável pelo retiro identificada. Não é necessário enviar autorização pastoral.</p> : <>
                    <p className="text-gray-300">Baixe o modelo e peça ao seu pastor ou líder que preencha e assine. Depois, envie o documento abaixo.</p>
                    <a href="/modelo-autorizacao-pastoral.pdf" target="_blank" rel="noopener noreferrer" className="inline-block rounded-xl bg-[#C79A4A] px-5 py-3 font-black text-black">Baixar modelo de autorização pastoral</a>
                    {fileField("autorizacao_pastoral", "Autorização pastoral assinada", true)}
                  </>}
                </div>}
                {selectField("sexo", "Sexo", SEX_OPTIONS, sexo, value => { setSexo(value); setGestante(""); })}
                {sexo === "mulher" && selectField("gestante", "Está grávida?", [{ value: "nao", label: "Não" }, { value: "sim", label: "Sim" }], gestante, setGestante)}
                {ehMenor && <div className="space-y-4 rounded-2xl border border-[#C79A4A] bg-[#0F0F10] p-5">
                  <h3 className="text-xl font-black text-[#C79A4A]">Autorização para menor de idade</h3>
                  <p className="text-gray-300">Baixe o modelo, preencha, assine e envie a autorização do responsável.</p>
                    <p className="text-sm text-gray-300">A organização poderá confirmar a autorização diretamente com o responsável legal. Envie somente a autorização assinada; não anexe foto de RG, CNH ou outro documento de identidade.</p>
                  <a href="/modelo-autorizacao-menor.pdf" target="_blank" rel="noopener noreferrer" className="inline-block rounded-xl bg-[#C79A4A] px-5 py-3 font-black text-black">Baixar modelo de autorização</a>
                  {fileField("autorizacao_menor", "Autorização assinada do responsável", true)}
                </div>}
              </div>
              {categoria === "equipe" && <section className="space-y-5 rounded-3xl border border-[#C79A4A]/50 bg-[#111111] p-5 sm:p-6" aria-labelledby={idFor("interesses-titulo")}>
                <h2 id={idFor("interesses-titulo")} className="text-2xl font-black text-[#C79A4A]">Interesses para a equipe</h2>
                <fieldset aria-describedby={idFor("interesses-aviso")}>
                  <legend className="mb-2 font-medium text-gray-300">Áreas de interesse (opcional)</legend>
                  <p id={idFor("interesses-aviso")} className="mb-4 text-sm text-gray-300">Você pode selecionar mais de uma área. As escolhas indicam seu interesse e não garantem que você atuará nessas funções. A organização definirá a área de atuação.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {TEAM_AREAS.map(area => <label key={area.value} htmlFor={idFor("area-" + area.value)} className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#2A2A2A] bg-[#0F0F10] p-4 text-gray-200">
                      <input id={idFor("area-" + area.value)} type="checkbox" name="equipe_areas_interesse" value={area.value} checked={areasInteresse.includes(area.value)}
                        onChange={event => { const checked = event.target.checked; setAreasInteresse(previous => checked ? [...previous, area.value] : previous.filter(value => value !== area.value)); if (area.value === "saude" && !checked) setExperienciaSaude(""); }}
                        aria-invalid={Boolean(errors.equipe_areas_interesse)} aria-describedby={errors.equipe_areas_interesse ? idFor("equipe_areas_interesse") + "-error" : undefined}
                        className="h-5 w-5 shrink-0 accent-[#C79A4A]" />{area.label}
                    </label>)}
                  </div>
                  {errors.equipe_areas_interesse && <p id={idFor("equipe_areas_interesse") + "-error"} className="mt-2 text-sm text-red-300">{errors.equipe_areas_interesse}</p>}
                </fieldset>
                {areasInteresse.includes("outros") && textField("equipe_area_outros", "Qual função ou papel é do seu interesse?", { maxLength: 240 })}
                {areasInteresse.includes("saude") && selectField("equipe_experiencia_saude", "Tem experiência ou formação na área da saúde?", YES_NO, experienciaSaude, setExperienciaSaude)}
                {areasInteresse.includes("saude") && experienciaSaude === "sim" && <Field id={idFor("equipe_experiencia_saude_detalhes")} label="Informe sua experiência ou formação em saúde" error={errors.equipe_experiencia_saude_detalhes} hint="Ex.: técnico(a) em enfermagem, enfermeiro(a), médico(a), cursos ou experiência prática.">
                  <textarea {...inputProps("equipe_experiencia_saude_detalhes", true)} maxLength={1000} className={fieldClass("equipe_experiencia_saude_detalhes") + " min-h-[100px]"} />
                </Field>}
              </section>}
              <div className="space-y-4"><h2 className="text-2xl font-black text-[#C79A4A]">Camisa</h2>{selectField("camisa", "Tamanho da camisa", ["PP", "P", "M", "G", "GG", "XG", "EXG"].map(value => ({ value, label: value })))}</div>
              <div className="space-y-4 rounded-3xl border border-[#2A2A2A] bg-[#111111] p-5 sm:p-6">
                <h2 className="text-2xl font-black text-[#C79A4A]">Informações de saúde</h2>
                <p className="text-sm text-gray-400">Essas informações são restritas à organização. Se não houver informação a declarar em algum campo, escreva Não.</p>
                {([
                  ["alergias", "Possui alguma alergia? Se sim, informe qual.", 1000],
                  ["medicamentos", "Toma algum medicamento contínuo? Se sim, informe qual.", 1000],
                  ["condicao_saude", "Possui alguma condição de saúde que a organização precisa saber?", 1500],
                  ["restricao_alimentar", "Possui alguma restrição alimentar?", 1000],
                ] as const).map(([name, label, maxLength]) => <Field key={name} id={idFor(name)} label={label} error={errorFor(name)}><textarea {...inputProps(name)} maxLength={maxLength} className={fieldClass(name) + " min-h-[100px]"} /></Field>)}
                <div className="grid gap-4 md:grid-cols-2">
                  {textField("contato_emergencia_nome", "Nome do contato de emergência", { maxLength: 160 })}
                  {textField("contato_emergencia_telefone", "Telefone do contato de emergência", { type: "tel", maxLength: 40 })}
                </div>
              </div>
              <div className="space-y-4">
                <h2 className="text-2xl font-black text-[#C79A4A]">Termos e autorizações</h2>
                <CheckboxTermo id={idFor("aceitou_termo")} name="aceitou_termo" checked={aceitouTermo} onChange={setAceitouTermo} required error={errors.aceitou_termo}>Declaro que li, compreendi e aceito o <a href="/termo-de-ciencia" target="_blank" rel="noopener noreferrer" className="font-bold text-[#C79A4A]" onClick={event => event.stopPropagation()}>Termo de Ciência, Responsabilidade e Participação</a> do Projeto FORJADOS.</CheckboxTermo>
                <CheckboxTermo id={idFor("aceitou_politica")} name="aceitou_politica" checked={aceitouPolitica} onChange={setAceitouPolitica} required error={errors.aceitou_politica}>Declaro que li e concordo com a <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer" className="font-bold text-[#C79A4A]" onClick={event => event.stopPropagation()}>Política de Privacidade</a> do Projeto FORJADOS.</CheckboxTermo>
                <CheckboxTermo id={idFor("autoriza_uso_imagem")} name="autoriza_uso_imagem" checked={autorizaUsoImagem} onChange={setAutorizaUsoImagem}>Autorizo o uso da minha imagem, voz e depoimentos para divulgação institucional do Projeto FORJADOS. <span className="text-gray-400">Esta autorização é opcional.</span></CheckboxTermo>
              </div>
              {categoria==="equipe"&&<section className="space-y-4 rounded-3xl border border-[#C79A4A]/60 bg-[#111111] p-5 sm:p-6" aria-labelledby={idFor("participacao-titulo")}>
                <h2 id={idFor("participacao-titulo")} className="text-2xl font-black text-[#C79A4A]">Confirmação de participação</h2>
                <p className="text-sm leading-relaxed text-gray-300">Primeira edição: <strong>{editionLabel}</strong>. {deadline&&<>Informe sua decisão até <strong className="text-[#E0B561]">{formatParticipationDeadline(deadline)}</strong>.</>}</p>
                {selectField("participacao_status","Você vai participar da próxima edição do FORJADOS?",PARTICIPATION_OPTIONS)}
                <p className="text-sm leading-relaxed text-gray-400">Se ainda não souber, selecione “Ainda não sei”. Você poderá confirmar ou alterar sua resposta depois na <Link href={PARTICIPATION_PATH} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#E0B561] underline">página de confirmação de participação</Link>, usando seu CPF. A confirmação não define sua função ou escala.</p>
              </section>}
              <button type="submit" disabled={carregando} className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#C79A4A] py-5 text-xl font-black text-black transition-colors hover:bg-[#E0B561] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F39A4B] disabled:opacity-60">
                {carregando && <span className="h-5 w-5 animate-spin rounded-full border-4 border-black/20 border-t-black" />}
                {carregando ? "ENVIANDO INSCRIÇÃO..." : "FINALIZAR INSCRIÇÃO"}
              </button>
              <p className="text-center text-sm text-gray-400 mt-3">Verificação de segurança automática contra robôs.</p>
            </fieldset>
          </form>
        </section>
      </main>
      {categoria === "equipe" ? <TeamFooter page="registration" /> : <SiteFooter actions={[["Ficha de participante", "#ficha-inscricao"]]} preservePage />}
    </>
  );
}
