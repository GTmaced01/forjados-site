"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { loadAllAdminRows, paginateAdminRows, ADMIN_PAGE_SIZES } from "../lib/admin-pagination";
import { selectExport, shirtCounts, exportFilename, type ExportScope, type ExportKind } from "../lib/admin-export";
import { clearTrustedDevice, clearAdminSession, persistTrustedDevice, adminTrustExpiry } from "../lib/admin-auth-storage";
import AdminNavigation, { type AdminArea, areaInfo } from "./_components/AdminNavigation";
import EditionSettings from "./_components/EditionSettings";
import { useEdition } from "../_components/EditionProvider";
import { PaymentSettings, PaymentHistory } from "./_components/ManualPayments";
import ScheduledMessages from "./_components/ScheduledMessages";
import DocumentReview from "./_components/DocumentReview";
import { GroupSettings, GroupActions, type GroupFilter } from "./_components/WhatsAppGroup";
import { groupStatus, type GroupParticipant } from "../lib/whatsapp-group";
import SiteFooter from "../_components/SiteFooter";
import TeamFooter from "../_components/TeamFooter";
import AdminMfa from "./_components/AdminMfa";
import DeleteRegistrationDialog from "./_components/DeleteRegistrationDialog";
import { PrivateAttachment, PrivatePhoto } from "./_components/PrivateAttachment";
import { csvCell } from "../lib/backup";
import type { BackupManifest } from "../lib/backup";
import { isHostChurch } from "../../supabase/functions/_shared/church";
import { TEAM_AREAS } from "../../supabase/functions/_shared/team";
import type { TeamDetails } from "../../supabase/functions/_shared/team";
import {PARTICIPATION_FILTERS, participationText, participationMatches, validParticipationDeadline, formatParticipationDeadline, type ParticipationFilter, type ParticipationStatus} from "../lib/participation";
import { matchesTeamFilters, matchesTeamSearch, teamHealthText, teamInterestsText } from "../lib/team-registration";

async function adminRequest(query: string, init: RequestInit = {}) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error("Entre novamente no painel para continuar.");
  const requestHeaders = new Headers(init.headers);
  requestHeaders.set("Authorization", `Bearer ${data.session.access_token}`);
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/admin-registrations${query}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
    headers: requestHeaders,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "Não foi possível concluir a operação.");
  }
  return response;
}

type Inscrito = Partial<TeamDetails> & GroupParticipant & {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  email: string;
  endereco: string;
  cidade: string;
  cep?: string | null;
  logradouro?: string | null;
  numero_endereco?: string | null;
  bairro?: string | null;
  uf?: string | null;
  complemento?: string | null;
  idade: string;
  data_nascimento: string;
  igreja: string;
  camisa: string;

  sexo: string | null;
  gestante: string | null;
  aceitou_termo: boolean;
  aceitou_politica: boolean;
  autoriza_uso_imagem: boolean;

  alergias: string;
  medicamentos: string;
  condicao_saude: string;
  restricao_alimentar: string;
  contato_emergencia_nome: string;
  contato_emergencia_telefone: string;

  foto_url: string;
  comprovante_url: string;
  autorizacao_menor_url: string;
  autorizacao_pastoral_url: string | null;

  pagamento_status: string;
  participacao_status?: ParticipationStatus|null;
  participacao_atualizada_em?: string|null;
  participacao_origem?: "ficha"|"confirmacao"|null;
  categoria?: "participante" | "equipe";
  observacao_admin: string;
  created_at: string;
};

type FiltroStatus =
  | "todos"
  | "pendente"
  | "em_analise"
  | "recusado"
  | "pago"
  | "cancelado"
  | "menores"
  | "aniversariantes";

function calcularIdadePorNascimento(
  dataNascimento?: string,
  idadeAntiga?: string
) {
  if (!dataNascimento) {
    return Number(idadeAntiga || 0);
  }

  const nascimento = new Date(`${dataNascimento}T00:00:00`);
  const hoje = new Date();

  if (Number.isNaN(nascimento.getTime())) {
    return Number(idadeAntiga || 0);
  }

  let idade = hoje.getFullYear() - nascimento.getFullYear();

  const mesAtual = hoje.getMonth();
  const diaAtual = hoje.getDate();
  const mesNascimento = nascimento.getMonth();
  const diaNascimento = nascimento.getDate();

  if (
    mesAtual < mesNascimento ||
    (mesAtual === mesNascimento && diaAtual < diaNascimento)
  ) {
    idade--;
  }

  return idade;
}

function formatarDataNascimento(dataNascimento?: string) {
  if (!dataNascimento) return "-";

  const partes = dataNascimento.split("-");

  if (partes.length !== 3) return dataNascimento;

  const [ano, mes, dia] = partes;

  return `${dia}/${mes}/${ano}`;
}

function ehAniversarianteDoMes(dataNascimento?: string) {
  if (!dataNascimento) return false;

  const nascimento = new Date(`${dataNascimento}T00:00:00`);
  const hoje = new Date();

  if (Number.isNaN(nascimento.getTime())) return false;

  return nascimento.getMonth() === hoje.getMonth();
}

function ehAniversarianteHoje(dataNascimento?: string) {
  if (!dataNascimento) return false;

  const nascimento = new Date(`${dataNascimento}T00:00:00`);
  const hoje = new Date();

  if (Number.isNaN(nascimento.getTime())) return false;

  return (
    nascimento.getDate() === hoje.getDate() &&
    nascimento.getMonth() === hoje.getMonth()
  );
}

function simNao(valor?: boolean | string) {
  if (valor === true) return "Sim";
  if (valor === "sim") return "Sim";
  if (valor === "true") return "Sim";

  return "Não";
}

function textoSexo(valor?: string | null) {
  if (valor === "homem") return "Homem";
  if (valor === "mulher") return "Mulher";
  if (valor === "prefiro_nao_responder") return "Prefiro não responder";
  return "Não informado";
}

function textoGestante(valor?: string | null) {
  if (valor === "sim") return "Sim";
  if (valor === "nao") return "Não";
  return "-";
}

function statusPastoral(item: Inscrito) {
  if (!item.igreja) return "Não informado";
  return item.igreja === "Não congrega" || isHostChurch(item.igreja) ? "Dispensada" : "Não enviada";
}

export default function AdminPage() {
  const [area, setArea] = useState<AdminArea>("registrations");
  const [visited, setVisited]=useState<AdminArea[]>(["registrations"]);
  const { label: editionLabel } = useEdition();
  function navigateArea(next: AdminArea) { setArea(next); setVisited(old=>old.includes(next)?old:[...old,next]); setMenuExportarAberto(false); setSelecionado(null); window.scrollTo({ top: 0, behavior: "instant" }); }
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mensagemLogin, setMensagemLogin] = useState("");
  const [logado, setLogado] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [sessionExpiry,setSessionExpiry]=useState(0);
  const [trustUntil,setTrustUntil]=useState(0);
  const [carregando, setCarregando] = useState(false);
  const [carregandoInscritos, setCarregandoInscritos] = useState(false);
  const [inscritos, setInscritos] = useState<Inscrito[]>([]);
  const [dadosCompletos, setDadosCompletos] = useState(false);
  const [erroLista, setErroLista] = useState("");
  const [porPagina, setPorPagina] = useState(25);
  const [paginacao, setPaginacao] = useState({ key: "", page: 1 });
  const listRequest = useRef<AbortController | null>(null);
  const [busca, setBusca] = useState("");
  const [filtroAreaEquipe, setFiltroAreaEquipe] = useState("");
  const [filtroSaudeEquipe, setFiltroSaudeEquipe] = useState("");
  const [filtroParticipacao,setFiltroParticipacao]=useState<ParticipationFilter>("todos");
  const [prazoConfirmacao,setPrazoConfirmacao]=useState("");
  const [prazoEditado,setPrazoEditado]=useState("");
  const [salvandoPrazo,setSalvandoPrazo]=useState(false);
  const [erroPrazo,setErroPrazo]=useState("");
  const [filtro, setFiltro] = useState<FiltroStatus>("todos");
  const [categoria, setCategoria] = useState<"todos" | "participante" | "equipe">("todos");
  const [groupEnabled, setGroupEnabled] = useState(false);
  const [groupFilter, setGroupFilter] = useState<GroupFilter>("todos");
  const [selecionado, setSelecionado] = useState<Inscrito | null>(null);
  const [menuExportarAberto, setMenuExportarAberto] = useState(false);
  const [exportScope,setExportScope]=useState<ExportScope>("participante");
  const [confirmarLogout, setConfirmarLogout] = useState(false);
  const [backupEmAndamento, setBackupEmAndamento] = useState(false);
  const [progressoBackup, setProgressoBackup] = useState("");
  const [mensagemAdmin, setMensagemAdmin] = useState("");
  const [exclusao, setExclusao] = useState<Inscrito | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [limpezasPendentes, setLimpezasPendentes] = useState<string[]>([]);
  const [limpandoAnexos, setLimpandoAnexos] = useState(false);

  useEffect(() => {
    if (!logado) return;
    let active = true;
    adminRequest("?action=pending").then(response => response.json()).then(result => {
      if (active) setLimpezasPendentes(result.jobs.map((job: { registration_id: string }) => job.registration_id));
    }).catch(() => { if (active) setMensagemAdmin("Não foi possível conferir as limpezas pendentes. Atualize o painel para tentar novamente."); });
    return () => { active = false; };
  }, [logado]);

  useEffect(()=>{
    if(!logado)return;
    let active=true;
    adminRequest("?action=participation-settings").then(r=>r.json()).then(data=>{
      if(active&&validParticipationDeadline(data.deadline)){setPrazoConfirmacao(data.deadline);setPrazoEditado(data.deadline);}
    }).catch(()=>{if(active)setErroPrazo("Não foi possível consultar o prazo. Atualize a página.");});
    let refreshing=false;
    async function refresh(){
      if(!active||refreshing||document.visibilityState==="hidden")return;
      refreshing=true;
      try{
        const data=await(await adminRequest("?action=participation-statuses")).json();
        if(!active||!Array.isArray(data.rows))return;
        const rows=new Map<string,Partial<Inscrito>>(data.rows.map((row:Partial<Inscrito>&{id:string})=>[row.id,row]));
        const merge=(item:Inscrito)=>{const row=rows.get(item.id);return row?{...item,participacao_status:row.participacao_status,participacao_atualizada_em:row.participacao_atualizada_em,participacao_origem:row.participacao_origem}:item;};
        setInscritos(items=>items.map(merge));setSelecionado(item=>item?merge(item):null);
      }catch{/* Existing manual refresh remains available. */}
      finally{refreshing=false;}
    }
    const timer=window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[logado]);

  useEffect(() => {
    if (!logado) return;
    let active = true;
    adminRequest("?action=whatsapp-settings").then(r => r.json()).then(data => {
      if (active) setGroupEnabled(data.enabled === true);
    }).catch(() => { if (active) setGroupEnabled(false); });
    return () => { active = false; };
  }, [logado]);

  async function salvarPrazo(){
    if(!validParticipationDeadline(prazoEditado)){setErroPrazo("Escolha uma data válida.");return;}
    setSalvandoPrazo(true);setErroPrazo("");
    try{
      const data=await(await adminRequest("",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"participation-deadline",deadline:prazoEditado})})).json();
      if(!data.ok||!validParticipationDeadline(data.deadline))throw new Error("Não foi possível salvar o prazo.");
      setPrazoConfirmacao(data.deadline);setPrazoEditado(data.deadline);setMensagemAdmin("Prazo de confirmação atualizado.");
    }catch(error){setErroPrazo(error instanceof Error?error.message:"Não foi possível salvar o prazo.");}
    finally{setSalvandoPrazo(false);}
  }

  async function backupGeral() {
    setBackupEmAndamento(true);
    setMensagemAdmin("");
    setProgressoBackup("Consultando todas as inscrições...");
    try {
      const manifest = await (await adminRequest("?action=backup")).json() as BackupManifest;
      const { buildBackup } = await import("../lib/backup");
      const archive = await buildBackup(manifest, async file => {
        const params = new URLSearchParams({ action: "file", id: file.registration_id, kind: file.kind, expected_token: file.expected_token });
        return new Uint8Array(await (await adminRequest(`?${params}`)).arrayBuffer());
      }, setProgressoBackup);
      const url = URL.createObjectURL(archive);
      const link = document.createElement("a");
      link.href = url;
      link.download = `forjados-backup-geral-${manifest.exported_at.replace(/[:.]/g, "-")}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setMensagemAdmin(`Backup geral de ${manifest.registrations.length} inscrições e ${manifest.files.length} anexos preparado para download.`);
    } catch (error) {
      setMensagemAdmin(error instanceof Error ? error.message : "O backup não foi concluído.");
    } finally {
      setBackupEmAndamento(false);
      setProgressoBackup("");
    }
  }

  async function excluirInscricao() {
    if (!exclusao) return;
    setExcluindo(true);
    setMensagemAdmin("");
    try {
      const id = exclusao.id;
      const result = await (await adminRequest("", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id, confirmation: "EXCLUIR" }) })).json();
      setInscritos(lista => lista.filter(item => item.id !== id));
      if (selecionado?.id === id) setSelecionado(null);
      setExclusao(null);
      setLimpezasPendentes(lista => result.cleanup_pending ? Array.from(new Set([...lista, id])) : lista.filter(item => item !== id));
      setMensagemAdmin(result.cleanup_pending
        ? "Inscrição excluída. A limpeza de alguns anexos ficou pendente; use o botão abaixo para concluir."
        : "Inscrição e anexos excluídos.");
    } catch (error) {
      setMensagemAdmin(error instanceof Error ? error.message : "Não foi possível excluir a inscrição.");
    } finally { setExcluindo(false); }
  }

  async function concluirLimpezas() {
    setLimpandoAnexos(true);
    try {
      for (const id of limpezasPendentes) {
        const result = await (await adminRequest("", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cleanup", id }) })).json();
        if (!result.cleanup_pending) setLimpezasPendentes(lista => lista.filter(item => item !== id));
      }
      setMensagemAdmin("Limpeza verificada. As exclusões que ainda precisarem de nova tentativa permanecem indicadas abaixo.");
    } catch (error) { setMensagemAdmin(error instanceof Error ? error.message : "Não foi possível concluir a limpeza."); }
    finally { setLimpandoAnexos(false); }
  }

  function limparInscritos() {
    listRequest.current?.abort();
    listRequest.current = null;
    setInscritos([]);
    setDadosCompletos(false);
    setCarregandoInscritos(false);
    setErroLista("");
    setMenuExportarAberto(false);
    setPaginacao({ key: "", page: 1 });
  }

  async function carregarInscritos() {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setCarregandoInscritos(true);
    setDadosCompletos(false);
    setInscritos([]);
    setSelecionado(null);
    setExclusao(null);
    setErroLista("");
    setMenuExportarAberto(false);
    try {
      const rows = await loadAllAdminRows<Inscrito>(async (cursor, size, signal) => {
        let query = supabase.from("inscritos").select("*").order("id", { ascending: true }).limit(size);
        if (cursor) query = query.gt("id", cursor);
        const { data, error } = await query.abortSignal(signal);
        if (error || !data) throw new Error("Falha na consulta.");
        return data as Inscrito[];
      }, controller.signal);
      // A session expiring during a scan can make RLS return zero rows rather than an error.
      const status = await (await adminRequest("?action=session")).json();
      if (status.ok !== true || status.reauth_required || status.mfa_required !== false || !(Date.parse(status.expires_at) > Date.now())) throw new Error("Sessão inválida.");
      if (listRequest.current !== controller || controller.signal.aborted) return;
      setInscritos(rows);
      setDadosCompletos(true);
    } catch {
      if (listRequest.current !== controller || controller.signal.aborted) return;
      setInscritos([]);
      setSelecionado(null);
      setExclusao(null);
      setErroLista("Não foi possível carregar todas as inscrições. Atualize o painel ou entre novamente. Nenhuma lista parcial será exportada.");
    } finally {
      if (listRequest.current === controller) {
        listRequest.current = null;
        setCarregandoInscritos(false);
      }
    }
  }

  async function verificarSessao() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {setLogado(false);setMfaRequired(false);limparInscritos();setSelecionado(null);setExclusao(null);setTrustUntil(0);setSessionExpiry(0);return;}
    try {
      const status = await (await adminRequest("?action=session")).json();
      if(status.reauth_required){await supabase.auth.signOut({scope:"local"});clearTrustedDevice();setMfaRequired(false);setLogado(false);limparInscritos();setSelecionado(null);setExclusao(null);setMensagemLogin("Sessão expirada. Entre novamente e confirme o código de segurança.");return;}
      const { data: assurance, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error || !assurance) throw new Error("Não foi possível verificar a autenticação.");
      if (status.mfa_required || assurance.currentLevel !== "aal2") {
        setLogado(false); limparInscritos(); setSelecionado(null); setExclusao(null);
        setSenha(""); setMfaRequired(true);
        return;
      }
      setMfaRequired(false);
      setSenha("");
      setSessionExpiry(Date.parse(status.expires_at||"")||0);
      setTrustUntil(Math.min(adminTrustExpiry(),Date.parse(status.trusted_until||"")||0));
      setLogado(true);
      carregarInscritos();
    } catch {
      await supabase.auth.signOut({ scope: "local" });
      setLogado(false);
      setMfaRequired(false);
      limparInscritos();
      setMensagemLogin("Acesso restrito à administração. Entre com uma conta autorizada.");
    }
  }

  useEffect(() => {
    verificarSessao();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === "SIGNED_OUT") { setMfaRequired(false); setLogado(false); limparInscritos(); setSelecionado(null); setExclusao(null); }
    });
    return () => { subscription.unsubscribe(); listRequest.current?.abort(); listRequest.current = null; };
  }, []);

  async function confirmarMfa(trust:boolean){
    if(trust){try{const status=await(await adminRequest("?action=trust",{method:"POST"})).json();if(!status.trusted_until||!persistTrustedDevice(status.trusted_until))setMensagemAdmin("Não foi possível manter a confiança neste navegador. A sessão atual continua válida.");}catch{setMensagemAdmin("Não foi possível confiar neste dispositivo. A sessão atual continua válida.");}}
    await verificarSessao();
  }

  useEffect(()=>{if(!logado||!sessionExpiry)return;const check=()=>{if(Date.now()>=sessionExpiry)void verificarSessao();};const timer=setInterval(check,15000);window.addEventListener("focus",check);return()=>{clearInterval(timer);window.removeEventListener("focus",check);};},[logado,sessionExpiry]);

  async function recuperarSenha() {
    if (!email.trim()) {
      setMensagemLogin("Digite seu e-mail no campo acima para recuperar a senha.");
      return;
    }

    setCarregando(true);
    setMensagemLogin("");

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/admin/redefinir-senha`,
    });

    setCarregando(false);

    if (error) {
      setMensagemLogin("Se este e-mail estiver cadastrado como admin, você receberá um link para redefinir a senha.");
      return;
    }

    setMensagemLogin(
      "Se este e-mail estiver cadastrado como admin, você receberá um link para redefinir a senha."
    );
  }

  async function fazerLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCarregando(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
    });

    setCarregando(false);

    if (error) {
      setMensagemLogin("Não foi possível entrar. Confira suas credenciais ou tente novamente em alguns minutos.");
      return;
    }

    await verificarSessao();
  }

  async function sair() {
    try{await adminRequest("?action=revoke",{method:"POST"});}catch{}
    try{await supabase.auth.signOut({scope:"local"});}finally{clearAdminSession();setTrustUntil(0);setSessionExpiry(0);}

    setConfirmarLogout(false);
    setMfaRequired(false);
    setLogado(false);
    limparInscritos();
    setSelecionado(null);
    setExclusao(null);
    setEmail("");
    setSenha("");
    setMensagemLogin("");
  }

  async function alterarStatus(id: string, novoStatus: string) {
    if (!dadosCompletos || !["pendente", "pago", "cancelado", "recusado"].includes(novoStatus)) return;
    const atual = inscritos.find(row=>row.id===id);
    if (!atual || !confirm(novoStatus==="pago" ? "Conferiu o recebimento no extrato ou no painel do cartão? Confirmar pagamento de "+atual.nome+"?" : "Alterar o pagamento de "+atual.nome+" para "+novoStatus+"?")) return;
    const update = supabase
      .from("inscritos")
      .update({ pagamento_status: novoStatus })
      .eq("id", id)
      .eq("pagamento_status", atual.pagamento_status);
    if (atual.comprovante_url == null) update.is("comprovante_url", null);
    else update.eq("comprovante_url", atual.comprovante_url);
    const { data, error } = await update.select("id").maybeSingle();

    if (error || !data) {
      alert("Não foi possível alterar o status. Atualize o painel e confira sua sessão.");
      return;
    }

    setInscritos((lista) =>
      lista.map((item) =>
        item.id === id ? { ...item, pagamento_status: novoStatus } : item
      )
    );

    setSelecionado(current => current?.id === id ? { ...current, pagamento_status: novoStatus } : current);
  }

  async function salvarObservacaoAdmin(id: string, observacao: string) {
    if (!dadosCompletos) return false;
    const { data, error } = await supabase
      .from("inscritos")
      .update({ observacao_admin: observacao })
      .eq("id", id)
      .select("id").maybeSingle();

    if (error || !data) {
      alert("Não foi possível salvar a observação. Atualize o painel e confira sua sessão.");
      return false;
    }

    setInscritos((lista) =>
      lista.map((item) =>
        item.id === id ? { ...item, observacao_admin: observacao } : item
      )
    );

    setSelecionado(current => current?.id === id ? { ...current, observacao_admin: observacao } : current);

    return true;
  }

  function formatarData(data: string) {
    if (!data) return "-";
    return new Date(data).toLocaleString("pt-BR");
  }

  function groupActions(item: Inscrito) {
    if (item.categoria !== "participante") return null;
    return <GroupActions key={item.id} item={item} enabled={groupEnabled} request={adminRequest}
      onChange={(id, progress) => {
        setInscritos(rows => rows.map(row => row.id === id ? { ...row, ...progress } : row));
        setSelecionado(row => row?.id === id ? { ...row, ...progress } : row);
      }} />;
  }

  function telefoneParaWhatsApp(telefone: string) {
    const somenteNumeros = String(telefone || "").replace(/\D/g, "");

    if (!somenteNumeros) return "";

    if (somenteNumeros.startsWith("55")) {
      return somenteNumeros;
    }

    return `55${somenteNumeros}`;
  }

  function abrirWhatsApp(item: Inscrito) {
    const numero = telefoneParaWhatsApp(item.telefone);

    if (!numero) {
      alert("Este inscrito não possui WhatsApp cadastrado.");
      return;
    }

    const mensagem = `Olá, ${item.nome}! Aqui é da organização do FORJADOS. Recebemos sua inscrição e estamos acompanhando as informações pelo nosso painel.`;

    const link = `https://wa.me/${numero}?text=${encodeURIComponent(
      mensagem
    )}`;

    window.open(link, "_blank", "noopener,noreferrer");
  }

  function classeStatus(status: string) {
    if (status === "pago" || status === "approved") {
      return "bg-green-500/10 text-green-300 border-green-500/30";
    }

    if (status === "cancelado" || status === "recusado") {
      return "bg-red-500/10 text-red-300 border-red-500/30";
    }

    return "bg-yellow-500/10 text-yellow-300 border-yellow-500/30";
  }

  function textoStatus(status: string) {
    if (status === "pago" || status === "approved") return "Pago";
    if (status === "cancelado") return "Cancelado";
    if (status === "em_analise") return "Em análise";
    if (status === "recusado") return "Recusado";
    return "Pendente";
  }

  const inscritosCategoria = inscritos.filter(
    (item) => categoria === "todos" || (item.categoria || "participante") === categoria
  );

  const listaPagos = inscritosCategoria.filter(
    (item) =>
      item.pagamento_status === "pago" || item.pagamento_status === "approved"
  );

  const listaPendentes = inscritosCategoria.filter((item) => {
    return (
      item.pagamento_status !== "pago" &&
      item.pagamento_status !== "approved" &&
      item.pagamento_status !== "cancelado"
    );
  });

  const listaCancelados = inscritosCategoria.filter(
    (item) => item.pagamento_status === "cancelado"
  );

  const listaMenores = inscritosCategoria.filter(
    (item) => calcularIdadePorNascimento(item.data_nascimento, item.idade) < 18
  );

  const listaAniversariantes = inscritosCategoria.filter((item) =>
    ehAniversarianteDoMes(item.data_nascimento)
  );

  const inscritosFiltrados = inscritosCategoria.filter((item) => {
    const texto = busca.toLowerCase();

    const idadeCalculada = calcularIdadePorNascimento(
      item.data_nascimento,
      item.idade
    );

    const bateBusca =
      matchesTeamSearch(item, busca) ||
      item.nome?.toLowerCase().includes(texto) ||
      item.cpf?.toLowerCase().includes(texto) ||
      item.telefone?.toLowerCase().includes(texto) ||
      item.email?.toLowerCase().includes(texto) ||
      item.endereco?.toLowerCase().includes(texto) ||
      item.cidade?.toLowerCase().includes(texto) ||
      item.cep?.toLowerCase().includes(texto) ||
      item.uf?.toLowerCase().includes(texto) ||
      item.igreja?.toLowerCase().includes(texto) ||
      item.camisa?.toLowerCase().includes(texto) ||
      textoSexo(item.sexo).toLowerCase().includes(texto) ||
      item.pagamento_status?.toLowerCase().includes(texto) ||
      textoGestante(item.gestante).toLowerCase().includes(texto) ||
      simNao(item.autoriza_uso_imagem).toLowerCase().includes(texto) ||
      formatarDataNascimento(item.data_nascimento).toLowerCase().includes(texto);

    const statusNormalizado =
      item.pagamento_status === "approved" ? "pago" : item.pagamento_status;

    const bateFiltro =
      filtro === "todos" ||
      (filtro === "menores" && idadeCalculada < 18) ||
      (filtro === "aniversariantes" &&
        ehAniversarianteDoMes(item.data_nascimento)) ||
      (filtro === "pendente" && statusNormalizado !== "pago" && statusNormalizado !== "cancelado") ||
      filtro === statusNormalizado;

    const bateParticipacao=filtroParticipacao==="todos"||(item.categoria==="equipe"&&participationMatches(item.participacao_status,filtroParticipacao));
    return (groupFilter === "todos" || groupStatus(item) === groupFilter) && bateBusca && bateFiltro && bateParticipacao && (categoria === "participante" || matchesTeamFilters(item, filtroAreaEquipe, filtroSaudeEquipe));
  });

  const paginationKey = JSON.stringify([busca, categoria, groupFilter, filtro, filtroAreaEquipe, filtroSaudeEquipe, filtroParticipacao, porPagina]);
  const paginaDados = paginateAdminRows(inscritosFiltrados, paginacao.key === paginationKey ? paginacao.page : 1, porPagina);
  const irParaPagina = (page: number) => setPaginacao({ key: paginationKey, page });

  const equipeAtual=inscritosCategoria.filter(item=>item.categoria==="equipe");
  const pagos = listaPagos.length;
  const pendentes = listaPendentes.length;
  const cancelados = listaCancelados.length;
  const menores = listaMenores.length;
  const aniversariantes = listaAniversariantes.length;

  function exportarCSV(lista: Inscrito[], nomeArquivo: string) {
    const cabecalho = [
      "Nome",
      "Categoria",
      "Areas de interesse da equipe (sem confirmacao de funcao)",
      "Outra funcao de interesse da equipe",
      "Experiencia ou formacao em saude (equipe)",
      "Detalhes da experiencia ou formacao em saude (equipe)",
      "CPF",
      "Telefone",
      "Email",
      "Endereco",
      "CEP",
      "Logradouro",
      "Numero",
      "Bairro",
      "Complemento",
      "Cidade",
      "UF",
      "Data nascimento",
      "Idade",
      "Igreja",
      "Camisa",
      "Sexo",
      "Gestante",
      "Autorizou uso de imagem",
      "Aceitou termo",
      "Aceitou politica",
      "Alergias",
      "Medicamentos",
      "Condicao de saude",
      "Restricao alimentar",
      "Contato emergencia nome",
      "Contato emergencia telefone",
      "Status do pagamento",
      "Participacao na primeira edicao (equipe)",
      "Data da resposta",
      "Origem da resposta",
      "Observacao interna",
      "Foto",
      "Comprovante",
      "Autorizacao menor",
      "Autorizacao pastoral",
      "Data inscricao",
    ];

    const linhas = lista.map((item) => [
      item.nome,
      item.categoria === "equipe" ? "Equipe" : "Participante",
      teamInterestsText(item),
      item.categoria === "equipe" ? item.equipe_area_outros || "" : "",
      teamHealthText(item),
      item.categoria === "equipe" ? item.equipe_experiencia_saude_detalhes || "" : "",
      item.cpf,
      item.telefone,
      item.email,
      item.endereco,
      item.cep || "",
      item.logradouro || "",
      item.numero_endereco || "",
      item.bairro || "",
      item.complemento || "",
      item.cidade,
      item.uf || "",
      formatarDataNascimento(item.data_nascimento),
      String(calcularIdadePorNascimento(item.data_nascimento, item.idade)),
      item.igreja,
      item.camisa,
      textoSexo(item.sexo),
      textoGestante(item.gestante),
      simNao(item.autoriza_uso_imagem),
      simNao(item.aceitou_termo),
      simNao(item.aceitou_politica),
      item.alergias,
      item.medicamentos,
      item.condicao_saude,
      item.restricao_alimentar,
      item.contato_emergencia_nome,
      item.contato_emergencia_telefone,
      textoStatus(item.pagamento_status),
      item.categoria==="equipe"?participationText(item.participacao_status):"",
      item.categoria==="equipe"&&item.participacao_atualizada_em?formatarData(item.participacao_atualizada_em):"",
      item.categoria==="equipe"?item.participacao_origem||"":"",
      item.observacao_admin,
      item.foto_url,
      item.comprovante_url,
      item.autorizacao_menor_url,
      item.autorizacao_pastoral_url,
      formatarData(item.created_at),
    ]);

    const conteudo = [cabecalho, ...linhas]
      .map((linha) =>
        linha
          .map(csvCell)
          .join(";")
      )
      .join("\n");

    const arquivo = new Blob([conteudo], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");

    link.href = url;
    link.download = nomeArquivo;
    link.click();

    URL.revokeObjectURL(url);
  }

  function exportarQuantidadeCamisas(lista:Inscrito[], nomeArquivo:string) {
    const contagem=shirtCounts(lista);
    const total = contagem.reduce((soma, item) => soma + item.quantidade, 0);

    const linhas = [
      ["Tamanho", "Quantidade"],
      ...contagem.map((item) => [item.tamanho, String(item.quantidade)]),
      ["Total", String(total)],
    ];

    const conteudo = linhas
      .map((linha) =>
        linha
          .map((campo) => `"${String(campo || "").replaceAll('"', '""')}"`)
          .join(";")
      )
      .join("\n");

    const arquivo = new Blob([conteudo], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");

    link.href = url;
    link.download = nomeArquivo;
    link.click();

    URL.revokeObjectURL(url);
  }

  function exportarPorCategoria(kind:ExportKind) {
    if (!dadosCompletos || carregandoInscritos) {
      setMensagemAdmin("Carregue todas as inscrições antes de exportar.");
      return;
    }
    const lista=selectExport(inscritos,exportScope,kind,
      item=>calcularIdadePorNascimento(item.data_nascimento,item.idade)<18,
      item=>ehAniversarianteDoMes(item.data_nascimento));
    const filename=exportFilename(exportScope,kind);
    if(kind==="camisas")exportarQuantidadeCamisas(lista,filename);
    else exportarCSV(lista,filename);
    setMenuExportarAberto(false);
  }

  if (mfaRequired) return <><AdminMfa onVerified={confirmarMfa} onExit={sair} /><SiteFooter preservePage /></>;

  if (!logado) {
    return (
      <>
      <main className="min-h-screen bg-[#070707] text-white flex items-center justify-center px-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(199,154,74,0.14),transparent_35%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_bottom_right,rgba(183,28,28,0.18),transparent_40%)]" />

        <form
          onSubmit={fazerLogin}
          className="relative z-10 w-full max-w-md bg-[#121212]/95 border border-[#2A2A2A] rounded-[32px] p-8 shadow-2xl"
        >
          <div className="text-center mb-8">
            <img
              src="/logo-forjados.png"
              alt="Logo FORJADOS"
              className="mx-auto w-full max-w-[220px] mb-6"
            />

            <h1 className="text-4xl font-black text-[#C79A4A] mb-2">
              Painel Admin
            </h1>

            <p className="text-gray-400">
              Acesso restrito à organização do FORJADOS. Você é um FORJADO?
              Então prove.
            </p>
          </div>

          <div className="space-y-4">
            <input
              type="email"
              placeholder="E-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              className="w-full bg-[#0B0B0B] border border-[#2A2A2A] rounded-2xl px-5 py-4 outline-none focus:border-[#C79A4A]"
            />

            <input
              type="password"
              placeholder="Senha"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoComplete="current-password"
              className="w-full bg-[#0B0B0B] border border-[#2A2A2A] rounded-2xl px-5 py-4 outline-none focus:border-[#C79A4A]"
            />

            {mensagemLogin && (
              <div className="bg-[#0B0B0B] border border-[#2A2A2A] rounded-2xl p-4 text-center text-gray-300 text-sm">
                {mensagemLogin}
              </div>
            )}

            <button
              disabled={carregando}
              className="w-full bg-[#C79A4A] hover:bg-yellow-600 transition-all text-black py-4 rounded-2xl font-black disabled:opacity-60"
            >
              {carregando ? "ENTRANDO..." : "ENTRAR NO PAINEL"}
            </button>

            <button
              type="button"
              onClick={recuperarSenha}
              disabled={carregando}
              className="w-full text-gray-400 hover:text-[#C79A4A] transition-all text-sm font-bold disabled:opacity-60"
            >
              Esqueci minha senha
            </button>
          </div>
        </form>
      </main>
      <SiteFooter preservePage />
      </>
    );
  }

  return (
    <>
    <main className="min-h-screen bg-[#0a0a0a] text-white">
      <div className="mx-auto flex max-w-[1920px] flex-col lg:flex-row lg:items-start">
        <AdminNavigation area={area} onNavigate={navigateArea} label={editionLabel}/>
        <section className="min-w-0 flex-1 px-4 py-5 sm:px-7 lg:px-9 lg:py-8">
          <header className="relative z-40 mb-7 flex flex-wrap items-start justify-between gap-5 border-b border-[#2e2b25] pb-6">
            <div className="min-w-0">
              <p className="mb-2 text-xs font-semibold text-[#bf9b5b]">Painel administrativo / {areaInfo[area].short}</p>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{areaInfo[area].title}</h1>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-400">{areaInfo[area].description}</p>
            </div>
            <div className="flex flex-wrap items-start gap-2 relative">
              <button onClick={backupGeral} disabled={backupEmAndamento || excluindo}
                className="rounded-2xl border border-[#C79A4A] bg-[#C79A4A]/10 px-5 py-3 font-black text-[#C79A4A] transition-all hover:bg-[#C79A4A]/20 disabled:opacity-50">
                {backupEmAndamento ? "Preparando backup..." : "Backup geral"}
              </button>
              <button
                onClick={carregarInscritos}
                disabled={carregandoInscritos || excluindo || backupEmAndamento || limpandoAnexos}
                className="bg-black/40 border border-[#2A2A2A] hover:border-[#C79A4A] px-5 py-3 rounded-2xl font-bold transition-all disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {carregandoInscritos && (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                )}

                {carregandoInscritos ? "Atualizando..." : "Atualizar"}
              </button>

              {area === "registrations" && <div className="relative">
                <button
                  onClick={() => { if(!menuExportarAberto&&categoria!=="todos")setExportScope(categoria);setMenuExportarAberto(!menuExportarAberto); }}
                  disabled={!dadosCompletos || carregandoInscritos}
                  className="bg-[#C79A4A] hover:bg-yellow-600 text-black px-5 py-3 rounded-2xl font-black w-full sm:w-auto transition-all disabled:opacity-50"
                >
                  Exportar
                </button>

                {menuExportarAberto && (
                  <div className="absolute right-0 mt-2 w-72 max-w-[85vw] bg-[#151515] border border-[#2A2A2A] rounded-2xl shadow-2xl z-[9999] overflow-hidden">
                    <div className="p-3 border-b border-[#333]">
                      <label htmlFor="export-scope" className="block text-sm font-bold text-[#C79A4A] mb-2">Categoria da exportação</label>
                      <select id="export-scope" value={exportScope} onChange={e=>setExportScope(e.target.value as ExportScope)} className="w-full rounded-xl border border-[#444] bg-[#080808] p-3 pr-8 text-white">
                        <option value="participante">Somente participantes</option>
                        <option value="equipe">Somente equipe</option>
                        <option value="todos">Participantes e equipe</option>
                      </select>
                      <p className="text-xs text-gray-400 mt-2">A categoria selecionada vale para todos os relatórios abaixo.</p>
                    </div>
                    {([
                      ["todos","Exportar todos","text-white"],
                      ["pagos","Exportar pagos","text-green-400"],
                      ["pendentes","Exportar pendentes","text-yellow-400"],
                      ["cancelados","Exportar cancelados","text-red-400"],
                      ["menores","Exportar menores","text-[#C79A4A]"],
                      ["aniversariantes","Exportar aniversariantes","text-[#C79A4A]"],
                      ["camisas","Exportar quantidade de camisas","text-[#C79A4A]"],
                    ] as const).map(([kind,label,cor])=><MenuExportar key={kind} label={label} cor={cor} onClick={()=>exportarPorCategoria(kind)}/>)}
                    {exportScope!=="participante"&&<div className="border-t border-[#333] pt-2"><p className="px-4 text-xs font-bold text-[#C79A4A]">Participação · equipe</p>{([["participacao_sim","Equipe confirmada"],["participacao_nao","Equipe que não participará"],["participacao_indefinido","Equipe ainda indecisa"],["participacao_sem_resposta","Equipe sem resposta"]] as const).map(([kind,label])=><MenuExportar key={kind} label={label} cor="text-[#E4BF79]" onClick={()=>exportarPorCategoria(kind)}/>)}</div>}
                  </div>
                )}
              </div>}

              <button
                onClick={() => setConfirmarLogout(true)}
                disabled={backupEmAndamento || excluindo || limpandoAnexos}
                className="bg-[#B71C1C] hover:bg-red-800 px-5 py-3 rounded-2xl font-black transition-all"
              >
                Encerrar sessão
              </button>
            </div>
          </header>

        {trustUntil > 0 && <p className="mb-4 text-sm text-green-300">Dispositivo confiável até {new Date(trustUntil).toLocaleDateString("pt-BR")}. Encerrar sessão remove a confiança.</p>}
        {(progressoBackup || mensagemAdmin) && (
          <div role="status" aria-live="polite" className="mb-6 rounded-2xl border border-[#C79A4A]/40 bg-[#121212] p-4 text-[#C79A4A]">
            {progressoBackup || mensagemAdmin}
          </div>
        )}
        {limpezasPendentes.length > 0 && (
          <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-amber-700 bg-[#121212] p-4 text-amber-200">
            <p>Limpeza de anexos pendente de {limpezasPendentes.length} exclusão(ões).</p>
            <button onClick={concluirLimpezas} disabled={limpandoAnexos || backupEmAndamento || excluindo}
              className="rounded-xl border border-amber-700 px-4 py-2 font-bold disabled:opacity-50">
              {limpandoAnexos ? "Concluindo..." : "Concluir limpeza"}
            </button>
          </div>
        )}

        {visited.includes("payments") && <div hidden={area!=="payments"}><PaymentSettings /></div>}
        {visited.includes("messages") && <div hidden={area!=="messages"}><ScheduledMessages /></div>}
        {area === "documents" && <DocumentReview />}
        {visited.includes("settings") && <div hidden={area!=="settings"}><div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="min-w-0 space-y-5">
            <EditionSettings />
            <section className="rounded-2xl border border-[#35312a] bg-[#141414] p-5">
              <h2 className="text-lg font-bold">Prazo da equipe</h2>
              <p className="mb-4 mt-1 text-sm text-gray-400">Defina até quando a equipe deve confirmar participação.</p>
              <div className="w-full max-w-sm space-y-2"><label htmlFor="prazo-confirmacao" className="text-sm font-semibold text-gray-200">Prazo de resposta {prazoConfirmacao&&"· "+formatParticipationDeadline(prazoConfirmacao)}</label><div className="flex gap-2"><input id="prazo-confirmacao" type="date" value={prazoEditado} onChange={e=>setPrazoEditado(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#444] bg-[#090909] p-3 text-white" min="2020-01-01" max="2100-12-31"/><button type="button" onClick={salvarPrazo} disabled={salvandoPrazo||!prazoEditado||prazoEditado===prazoConfirmacao} className="rounded-xl bg-[#C79A4A] px-4 py-3 font-bold text-black disabled:opacity-40">{salvandoPrazo?"Salvando...":"Salvar prazo"}</button></div><p className="text-xs text-gray-400">Prazo informativo; respostas posteriores continuam permitidas.</p>{erroPrazo&&<p role="alert" className="text-sm text-red-300">{erroPrazo}</p>}</div>
              <a href="/confirmacao" target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-sm font-semibold text-[#E4BF79] underline">Abrir página de confirmação</a>
            </section>
          </div>
          <GroupSettings rows={inscritos} request={adminRequest} filter={groupFilter} onEnabled={setGroupEnabled} complete={dadosCompletos}
            onFilter={value => {
              setCategoria("participante"); setGroupFilter(value);
              setFiltro("todos"); setBusca(""); setFiltroParticipacao("todos"); setFiltroAreaEquipe(""); setFiltroSaudeEquipe("");
              navigateArea("registrations");
            }} />
        </div></div>}
        {area === "registrations" && <>
        <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3 mb-6">
          <CardResumo
            titulo="Total"
            valor={inscritosCategoria.length}
            detalhe="Inscrições recebidas"
          />

          <CardResumo
            titulo="Pagos"
            valor={pagos}
            detalhe="Pagamento confirmado"
            cor="text-green-400"
          />

          <CardResumo
            titulo="Pendentes"
            valor={pendentes}
            detalhe="Aguardando análise"
            cor="text-yellow-400"
          />

          <CardResumo
            titulo="Cancelados"
            valor={cancelados}
            detalhe="Pagamento cancelado"
            cor="text-red-400"
          />

          <CardResumo
            titulo="Menores"
            valor={menores}
            detalhe="Exigem autorização"
            cor="text-[#C79A4A]"
          />

          <CardResumo
            titulo="Aniversariantes"
            valor={aniversariantes}
            detalhe="Do mês atual"
            cor="text-[#C79A4A]"
          />
        </div>

        {categoria!=="participante"&&<section className="mb-6 rounded-[28px] border border-[#C79A4A]/30 bg-[#121212] p-5 sm:p-6" aria-label="Confirmação de participação da equipe">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div><h2 className="text-xl font-black text-[#E4BF79]">Confirmação de participação · equipe</h2><p className="mt-2 text-sm text-gray-400">Próxima edição · {editionLabel}. Separada do status de pagamento.</p><a href="/confirmacao" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-[#C79A4A] underline">Abrir link de confirmação</a></div>

          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">{PARTICIPATION_FILTERS.filter(f=>f.value!=="todos").map(f=><button type="button" key={f.value} onClick={()=>{setFiltroParticipacao(filtroParticipacao===f.value?"todos":f.value)}} aria-pressed={filtroParticipacao===f.value} className={"rounded-2xl border p-4 text-left transition-colors "+(filtroParticipacao===f.value?"border-[#C79A4A] bg-[#C79A4A]/10":"border-[#333] bg-[#090909] hover:border-[#C79A4A]/60")}><p className="text-xs font-semibold text-gray-300">{f.label}</p><p className="mt-1 text-3xl font-black text-[#E4BF79]">{equipeAtual.filter(item=>participationMatches(item.participacao_status,f.value)).length}</p></button>)}</div>
        </section>}
        <div className="bg-[#121212] border border-[#2A2A2A] rounded-[28px] p-4 sm:p-5 mb-6 shadow-xl">
          <div className="flex flex-col gap-4">
            <label className="text-gray-300 text-sm flex flex-wrap items-center gap-3">
              Categoria
              <select
                value={categoria}
                onChange={(event) => {
                  setCategoria(event.target.value as "todos" | "participante" | "equipe");
                  setGroupFilter("todos");
                  setSelecionado(null);
                  setFiltroAreaEquipe(""); setFiltroSaudeEquipe(""); setFiltroParticipacao("todos");
                }}
                className="bg-[#090909] border border-[#444] rounded-xl p-3 focus:border-[#C79A4A]"
              >
                <option value="todos">Todas as categorias</option>
                <option value="participante">Participantes</option>
                <option value="equipe">Equipe</option>
              </select>
            </label>
            <p className="text-gray-500 text-sm">Os totais e as exportações respeitam a categoria selecionada.</p>
            {groupFilter !== "todos" && <button type="button" onClick={()=>setGroupFilter("todos")} className="self-start rounded-lg border border-[#C79A4A]/40 px-3 py-2 text-sm text-[#E4BF79]">Remover filtro do grupo ×</button>}
            {categoria !== "participante" && <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-2 text-sm text-gray-300">Área de interesse da equipe
                <select value={filtroAreaEquipe} onChange={event => setFiltroAreaEquipe(event.target.value)} className="mt-2 w-full rounded-xl border border-[#444] bg-[#090909] p-3 pr-10">
                  <option value="">Todas as áreas</option>
                  {TEAM_AREAS.map(area => <option key={area.value} value={area.value}>{area.label}</option>)}
                </select>
              </label>
              <label className="space-y-2 text-sm text-gray-300">Experiência/formação em saúde da equipe
                <select value={filtroSaudeEquipe} onChange={event => setFiltroSaudeEquipe(event.target.value)} className="mt-2 w-full rounded-xl border border-[#444] bg-[#090909] p-3 pr-10">
                  <option value="">Todas as respostas</option><option value="sim">Sim</option><option value="nao">Não</option><option value="nao_informado">Não informado</option>
                </select>
              </label>
            </div>}
            {categoria!=="participante"&&<label className="space-y-2 text-sm text-gray-300">Confirmação de participação da equipe<select value={filtroParticipacao} onChange={event=>setFiltroParticipacao(event.target.value as ParticipationFilter)} className="mt-2 w-full rounded-xl border border-[#444] bg-[#090909] p-3">{PARTICIPATION_FILTERS.map(f=><option key={f.value} value={f.value}>{f.label}</option>)}</select></label>}

            <input
              type="text"
              placeholder="Buscar por nome, CPF, contato, igreja, área de interesse, experiência em saúde..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full bg-[#090909] border border-[#2A2A2A] rounded-2xl px-5 py-4 outline-none focus:border-[#C79A4A]"
            />

            <div className="flex flex-wrap gap-2">
              <BotaoFiltro
                ativo={filtro === "todos"}
                onClick={() => setFiltro("todos")}
              >
                Todos
              </BotaoFiltro>

              <BotaoFiltro
                ativo={filtro === "pendente"}
                onClick={() => setFiltro("pendente")}
              >
                Pendentes
              </BotaoFiltro>

              <BotaoFiltro ativo={filtro === "em_analise"} onClick={() => setFiltro("em_analise")}>Em análise ({inscritosCategoria.filter(i=>i.pagamento_status==="em_analise").length})</BotaoFiltro>
              <BotaoFiltro ativo={filtro === "recusado"} onClick={() => setFiltro("recusado")}>Recusados</BotaoFiltro>
              <BotaoFiltro
                ativo={filtro === "pago"}
                onClick={() => setFiltro("pago")}
              >
                Pagos
              </BotaoFiltro>

              <BotaoFiltro
                ativo={filtro === "cancelado"}
                onClick={() => setFiltro("cancelado")}
              >
                Cancelados
              </BotaoFiltro>

              <BotaoFiltro
                ativo={filtro === "menores"}
                onClick={() => setFiltro("menores")}
              >
                Menores
              </BotaoFiltro>

              <BotaoFiltro
                ativo={filtro === "aniversariantes"}
                onClick={() => setFiltro("aniversariantes")}
              >
                Aniversariantes
              </BotaoFiltro>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-gray-400">
              <p aria-live="polite">
                Exibindo <span className="text-[#C79A4A] font-bold">{paginaDados.start}–{paginaDados.end}</span> de <span className="text-white font-bold">{inscritosFiltrados.length}</span> resultados ({inscritosCategoria.length} na categoria).
              </p>
              <label className="flex items-center gap-2">
                Por página
                <select value={porPagina} onChange={e => setPorPagina(Number(e.target.value))} className="rounded-xl border border-[#444] bg-[#090909] px-3 py-2 text-white">
                  {ADMIN_PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
            </div>
          </div>
        </div>

        {erroLista && <div role="alert" className="mb-6 rounded-2xl border border-red-800 bg-[#121212] p-4 text-red-300">{erroLista}</div>}
        {carregandoInscritos && (
          <div className="mb-6 bg-[#121212] border border-[#C79A4A]/40 rounded-2xl p-4 text-[#C79A4A] font-bold flex items-center gap-3 animate-fade-in">
            <span className="w-5 h-5 border-4 border-[#C79A4A]/30 border-t-[#C79A4A] rounded-full animate-spin" />
            Carregando inscrições...
          </div>
        )}

        <div className="bg-[#121212] border border-[#2A2A2A] rounded-[28px] overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-black/60 text-[#C79A4A]">
                <tr>
                  <th className="p-4 text-left">Foto</th>
                  <th className="p-4 text-left">Nome</th>
                  {categoria !== "participante" && <><th className="p-4 text-left">Participação · equipe</th><th className="p-4 text-left">Interesses da equipe</th><th className="p-4 text-left">Experiência/formação em saúde</th></>}
                  <th className="p-4 text-left">Nascimento</th>
                  <th className="p-4 text-left">Idade</th>
                  <th className="p-4 text-left">WhatsApp</th>
                  <th className="p-4 text-left">Igreja</th>
                  <th className="p-4 text-left">Camisa</th>
                  <th className="p-4 text-left">Sexo</th>
                  <th className="p-4 text-left">Gestante</th>
                  <th className="p-4 text-left">Imagem</th>
                  <th className="p-4 text-left">Comprovante</th>
                  <th className="p-4 text-left">Autorização</th>
                  <th className="p-4 text-left">Autorização pastoral</th>
                  <th className="p-4 text-left">Pagamento</th>
                  <th className="p-4 text-left">Ações</th>
                </tr>
              </thead>

              <tbody>
                {paginaDados.items.map((item) => {
                  const idadeCalculada = calcularIdadePorNascimento(
                    item.data_nascimento,
                    item.idade
                  );

                  const ehMenor = idadeCalculada < 18;
                  const aniversarianteMes = ehAniversarianteDoMes(
                    item.data_nascimento
                  );
                  const aniversarianteHoje = ehAniversarianteHoje(
                    item.data_nascimento
                  );

                  return (
                    <tr
                      key={item.id}
                      className="border-t border-[#2A2A2A] hover:bg-white/[0.03] transition-all"
                    >
                      <td className="p-4">
                        {item.foto_url ? (
                          <PrivatePhoto url={item.foto_url} alt={item.nome} className="w-16 h-16 rounded-2xl object-cover border border-[#C79A4A] cursor-pointer" />
                        ) : (
                          <span className="text-gray-500">Sem foto</span>
                        )}
                      </td>

                      <td className="p-4 font-bold min-w-[200px]">
                        <div className="text-white">{item.nome}</div>
                        <span className="text-[#C79A4A] text-xs">{item.categoria === "equipe" ? "Equipe" : "Participante"}</span>

                        <div className="text-gray-500 text-xs mt-1">
                          {item.email}
                        </div>

                        {ehMenor && (
                          <span className="inline-block mt-2 text-[10px] bg-[#C79A4A] text-black px-2 py-1 rounded-full font-black">
                            MENOR DE IDADE
                          </span>
                        )}

                        {aniversarianteHoje && (
                          <span className="inline-block mt-2 ml-1 text-[10px] bg-green-500 text-black px-2 py-1 rounded-full font-black">
                            ANIVERSÁRIO HOJE
                          </span>
                        )}
                      </td>

                      {categoria !== "participante" && <>
                        <td className="p-4 min-w-[155px]">{item.categoria==="equipe"?<><ParticipationBadge status={item.participacao_status}/>{item.participacao_atualizada_em&&<p className="mt-2 text-xs text-gray-400">{formatarData(item.participacao_atualizada_em)}</p>}</>:<span className="text-gray-500">—</span>}</td>
                        <td className="p-4"><div className="min-w-[220px] max-w-xs whitespace-normal leading-relaxed text-gray-200">{teamInterestsText(item) || "—"}</div></td>
                        <td className="p-4"><div className="min-w-[220px] max-w-xs">
                          <span className={item.equipe_experiencia_saude === true ? "font-bold text-[#C79A4A]" : "text-gray-300"}>{teamHealthText(item) || "—"}</span>
                          {item.categoria === "equipe" && item.equipe_experiencia_saude_detalhes && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-gray-300" title={item.equipe_experiencia_saude_detalhes}>{item.equipe_experiencia_saude_detalhes}</p>}
                        </div></td>
                      </>}

                      <td className="p-4 min-w-[130px]">
                        <span className="text-gray-300">
                          {formatarDataNascimento(item.data_nascimento)}
                        </span>

                        {!aniversarianteHoje && aniversarianteMes && (
                          <span className="block mt-2 text-[10px] bg-[#C79A4A] text-black px-2 py-1 rounded-full font-black w-fit">
                            ANIVERSARIANTE
                          </span>
                        )}
                      </td>

                      <td className="p-4">
                        <span
                          className={
                            ehMenor ? "text-[#C79A4A] font-black" : ""
                          }
                        >
                          {idadeCalculada || "-"}
                        </span>
                      </td>

                      <td className="p-4 min-w-[160px]">
                        <p>{item.telefone}</p>

                        <button
                          onClick={() => abrirWhatsApp(item)}
                          className="mt-2 bg-green-600 hover:bg-green-700 text-white px-3 py-2 rounded-xl font-black text-xs transition-all"
                        >
                          Abrir conversa
                        </button>
                        {groupActions(item)}
                      </td>

                      <td className="p-4 min-w-[140px]">
                        {item.igreja || "-"}
                      </td>

                      <td className="p-4 font-bold">{item.camisa || "-"}</td>
                      <td className="p-4">{textoSexo(item.sexo)}</td>

                      <td className="p-4">
                        <span
                          className={
                            item.gestante === "sim"
                              ? "text-red-400 font-black"
                              : "text-gray-300"
                          }
                        >
                          {textoGestante(item.gestante)}
                        </span>
                      </td>

                      <td className="p-4">
                        <span
                          className={
                            item.autoriza_uso_imagem
                              ? "text-green-400 font-black"
                              : "text-gray-500"
                          }
                        >
                          {simNao(item.autoriza_uso_imagem)}
                        </span>
                      </td>

                      <td className="p-4">
                        {item.comprovante_url ? (
                          <PrivateAttachment url={item.comprovante_url} className="bg-[#C79A4A] hover:bg-yellow-600 text-black px-4 py-2 rounded-xl font-black inline-block transition-all">
                            Abrir
                          </PrivateAttachment>
                        ) : (
                          <span className="text-gray-500">Sem comprovante</span>
                        )}
                      </td>

                      <td className="p-4">
                        {ehMenor ? (
                          item.autorizacao_menor_url ? (
                            <PrivateAttachment url={item.autorizacao_menor_url} className="bg-[#C79A4A] hover:bg-yellow-600 text-black px-4 py-2 rounded-xl font-black inline-block transition-all">
                              Abrir
                            </PrivateAttachment>
                          ) : (
                            <span className="text-red-400 font-bold">
                              Pendente
                            </span>
                          )
                        ) : (
                          <span className="text-gray-500">Não precisa</span>
                        )}
                      </td>

                      <td className="p-4">
                        {item.autorizacao_pastoral_url ? <PrivateAttachment url={item.autorizacao_pastoral_url} className="inline-block rounded-xl bg-[#C79A4A] px-4 py-2 font-black text-black hover:bg-yellow-600">Abrir pastoral</PrivateAttachment> : <span className="text-sm text-gray-400">{statusPastoral(item)}</span>}
                      </td>

                      <td className="p-4">
                        <select
                          value={item.pagamento_status === "approved" ? "pago" : item.pagamento_status || "pendente"}
                          onChange={(e) =>
                            alterarStatus(item.id, e.target.value)
                          }
                          className={`border px-3 py-2 rounded-xl text-xs font-bold uppercase bg-[#090909] ${classeStatus(
                            item.pagamento_status
                          )}`}
                        >
                          <option value="pendente">Pendente</option>
                          <option value="em_analise" disabled>Em análise</option><option value="recusado">Recusado</option><option value="pago">Pago</option>
                          <option value="cancelado">Cancelado</option>
                        </select>
                      </td>

                      <td className="p-4">
                        <button
                          onClick={() => setSelecionado(item)}
                          className="bg-white text-black hover:bg-[#C79A4A] px-4 py-2 rounded-xl font-black transition-all"
                        >
                          Ver ficha
                        </button>
                        <button onClick={() => { setMensagemAdmin(""); setExclusao(item); }} disabled={backupEmAndamento || excluindo}
                          className="mt-2 block rounded-xl border border-red-800 px-4 py-2 font-bold text-red-300 hover:bg-red-950 disabled:opacity-50">
                          Excluir
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {dadosCompletos && inscritosFiltrados.length === 0 && (
            <div className="p-12 text-center text-gray-400">
              Nenhum inscrito encontrado.
            </div>
          )}
          {dadosCompletos && inscritosFiltrados.length > 0 && (
            <nav aria-label="Paginação de inscrições" className="flex flex-wrap items-center justify-center gap-2 border-t border-[#333] p-4 text-sm">
              {([{ label: "Primeira", page: 1, disabled: paginaDados.page === 1 },
                { label: "Anterior", page: paginaDados.page - 1, disabled: paginaDados.page === 1 }] as const).map(button =>
                <button key={button.label} type="button" disabled={button.disabled} onClick={() => irParaPagina(button.page)} className="rounded-xl border border-[#444] px-3 py-2 font-semibold hover:border-[#C79A4A] disabled:opacity-40">{button.label}</button>)}
              <span aria-live="polite" className="px-2 text-[#E4BF79] font-bold">Página {paginaDados.page} de {paginaDados.totalPages}</span>
              {([{ label: "Próxima", page: paginaDados.page + 1, disabled: paginaDados.page === paginaDados.totalPages },
                { label: "Última", page: paginaDados.totalPages, disabled: paginaDados.page === paginaDados.totalPages }] as const).map(button =>
                <button key={button.label} type="button" disabled={button.disabled} onClick={() => irParaPagina(button.page)} className="rounded-xl border border-[#444] px-3 py-2 font-semibold hover:border-[#C79A4A] disabled:opacity-40">{button.label}</button>)}
            </nav>
          )}
        </div>
        </>}
        </section>
      </div>

      {selecionado && (
        <FichaCompleta
          item={selecionado}
          fechar={() => setSelecionado(null)}
          alterarStatus={alterarStatus}
          salvarObservacaoAdmin={salvarObservacaoAdmin}
          abrirWhatsApp={abrirWhatsApp}
          grupo={groupActions(selecionado)}
          excluir={(item) => { setMensagemAdmin(""); setExclusao(item); }}
          exclusaoBloqueada={backupEmAndamento || excluindo}
          classeStatus={classeStatus}
          formatarData={formatarData}
        />
      )}

      {exclusao && (
        <DeleteRegistrationDialog nome={exclusao.nome} busy={excluindo} error={mensagemAdmin} onConfirm={excluirInscricao}
          onCancel={() => { if (!excluindo) setExclusao(null); }} />
      )}

      {confirmarLogout && (
        <div className="fixed inset-0 bg-black/80 z-[99999] flex items-center justify-center px-4 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#121212] border border-[#2A2A2A] rounded-[32px] p-8 shadow-2xl text-center animate-fade-up">
            <div className="w-16 h-16 mx-auto rounded-full bg-[#B71C1C]/15 border border-[#B71C1C]/40 flex items-center justify-center mb-5">
              <span className="text-3xl">⚠️</span>
            </div>

            <h2 className="text-3xl font-black text-white mb-3">
              Encerrar sessão?
            </h2>

            <p className="text-gray-400 leading-relaxed mb-8">
              Você será desconectado do painel administrativo do FORJADOS.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={() => setConfirmarLogout(false)}
                className="bg-[#0B0B0B] border border-[#2A2A2A] hover:border-[#C79A4A] text-white px-5 py-4 rounded-2xl font-black transition-all"
              >
                Cancelar
              </button>

              <button
                onClick={sair}
                className="bg-[#B71C1C] hover:bg-red-800 text-white px-5 py-4 rounded-2xl font-black transition-all"
              >
                Encerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
    <TeamFooter page="admin" />
    </>
  );
}

function ParticipationBadge({status}:{status?:string|null}){
  const color=status==="sim"?"border-green-500/40 bg-green-500/10 text-green-300":status==="nao"?"border-red-500/40 bg-red-500/10 text-red-300":status==="indefinido"?"border-amber-500/40 bg-amber-500/10 text-amber-200":"border-gray-600 bg-gray-800/40 text-gray-300";
  return <span className={"inline-block rounded-lg border px-3 py-2 text-xs font-bold "+color}>{participationText(status)}</span>;
}
function ParticipationDetail({item}:{item:Inscrito}){
  type History={previous_status:string|null;new_status:string;source:string;created_at:string};
  const [history,setHistory]=useState<History[]|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{let active=true;adminRequest("?action=participation-history&id="+encodeURIComponent(item.id)).then(r=>r.json()).then(data=>{if(active){setHistory(data.history||[]);setError("");}}).catch(()=>{if(active)setError("Histórico indisponível.");});return()=>{active=false;};},[item.id,item.participacao_atualizada_em]);
  return <div className="mt-4 space-y-3 rounded-2xl border border-[#C79A4A]/40 bg-[#090909] p-4"><h3 className="font-black text-[#E4BF79]">Participação · 1ª edição</h3><ParticipationBadge status={item.participacao_status}/>{item.participacao_atualizada_em&&<p className="text-xs leading-relaxed text-gray-400">Atualizada em {new Date(item.participacao_atualizada_em).toLocaleString("pt-BR")} · {item.participacao_origem==="ficha"?"Ficha de inscrição":"Página de confirmação"}</p>}<details className="border-t border-[#333] pt-3"><summary className="cursor-pointer text-sm font-bold text-gray-300">Histórico de respostas</summary>{error?<p className="mt-2 text-xs text-red-300">{error}</p>:history===null?<p className="mt-2 text-xs text-gray-400">Carregando...</p>:history.length===0?<p className="mt-2 text-xs text-gray-400">Nenhuma resposta registrada.</p>:<ul className="mt-2 space-y-3">{history.map((h,i)=><li key={h.created_at+"-"+i} className="border-l border-[#C79A4A]/40 pl-3 text-xs text-gray-300"><p className="font-semibold">{participationText(h.previous_status)} → {participationText(h.new_status)}</p><p className="mt-1 text-gray-400">{new Date(h.created_at).toLocaleString("pt-BR")} · {h.source==="ficha"?"Ficha":"Confirmação por CPF"}</p></li>)}</ul>}<p className="mt-3 text-xs text-gray-500">O histórico não comprova a identidade de quem respondeu por CPF.</p></details></div>;
}
function FichaCompleta({
  item,
  fechar,
  alterarStatus,
  salvarObservacaoAdmin,
  abrirWhatsApp,
  grupo,
  excluir,
  exclusaoBloqueada,
  classeStatus,
  formatarData,
}: {
  item: Inscrito;
  fechar: () => void;
  alterarStatus: (id: string, novoStatus: string) => void;
  salvarObservacaoAdmin: (id: string, observacao: string) => Promise<boolean>;
  abrirWhatsApp: (item: Inscrito) => void;
  grupo: React.ReactNode;
  excluir: (item: Inscrito) => void;
  exclusaoBloqueada: boolean;
  classeStatus: (status: string) => string;
  formatarData: (data: string) => string;
}) {
  const idadeCalculada = calcularIdadePorNascimento(
    item.data_nascimento,
    item.idade
  );

  const ehMenor = idadeCalculada < 18;
  const aniversarianteMes = ehAniversarianteDoMes(item.data_nascimento);
  const aniversarianteHoje = ehAniversarianteHoje(item.data_nascimento);

  const [observacao, setObservacao] = useState(item.observacao_admin || "");
  const [salvandoObservacao, setSalvandoObservacao] = useState(false);

  async function salvarObservacao() {
    setSalvandoObservacao(true);

    const sucesso = await salvarObservacaoAdmin(item.id, observacao);

    setSalvandoObservacao(false);

    if (sucesso) {
      alert("Observação salva com sucesso!");
    }
  }

  return (
    <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center px-4 sm:px-6 backdrop-blur-sm">
      <div className="bg-[#121212] border border-[#2A2A2A] rounded-[36px] p-5 sm:p-8 max-w-6xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-8">
          <div>
            <span className="text-[#C79A4A] uppercase tracking-[0.2em] text-xs">
              Ficha completa
            </span>

            <h2 className="text-3xl sm:text-5xl font-black text-white mt-2 leading-tight">
              {item.nome}
            </h2>

            <p className="text-gray-400 mt-2">
              Dados pessoais, saúde, termos, pagamento, anexos e contato.
            </p>
          </div>

          <button
            onClick={fechar}
            className="bg-[#B71C1C] hover:bg-red-800 px-4 py-2 rounded-xl font-black h-fit transition-all"
          >
            Fechar
          </button>
        </div>

        <div className="grid lg:grid-cols-[260px_1fr] gap-8">
          <aside>
            {item.foto_url ? (
              <PrivatePhoto url={item.foto_url} alt={item.nome} className="w-full max-w-[260px] h-[260px] rounded-[28px] object-cover border border-[#C79A4A] cursor-pointer" />
            ) : (
              <div className="w-full max-w-[260px] h-[260px] rounded-[28px] bg-[#090909] border border-[#2A2A2A] flex items-center justify-center text-gray-500">
                Sem foto
              </div>
            )}

            {item.categoria==="equipe"&&<ParticipationDetail item={item}/>}
            {ehMenor && (
              <div className="mt-4 bg-[#C79A4A]/10 border border-[#C79A4A]/40 rounded-2xl p-4">
                <p className="text-[#C79A4A] font-black">Menor de idade</p>

                <p className="text-gray-400 text-sm mt-1">
                  Verificar autorização assinada.
                </p>
              </div>
            )}

            {item.gestante === "sim" && (
              <div className="mt-4 bg-red-500/10 border border-red-500/40 rounded-2xl p-4">
                <p className="text-red-400 font-black">Gestante</p>

                <p className="text-gray-400 text-sm mt-1">
                  Atenção: a ficha indicou gestante.
                </p>
              </div>
            )}

            {item.autoriza_uso_imagem && (
              <div className="mt-4 bg-green-500/10 border border-green-500/40 rounded-2xl p-4">
                <p className="text-green-400 font-black">
                  Autorizou uso de imagem
                </p>

                <p className="text-gray-400 text-sm mt-1">
                  Participante autorizou uso de imagem, voz e depoimentos.
                </p>
              </div>
            )}

            {aniversarianteHoje && (
              <div className="mt-4 bg-green-500/10 border border-green-500/40 rounded-2xl p-4">
                <p className="text-green-400 font-black">
                  Aniversário hoje
                </p>

                <p className="text-gray-400 text-sm mt-1">
                  Participante faz aniversário hoje.
                </p>
              </div>
            )}

            {!aniversarianteHoje && aniversarianteMes && (
              <div className="mt-4 bg-[#C79A4A]/10 border border-[#C79A4A]/40 rounded-2xl p-4">
                <p className="text-[#C79A4A] font-black">
                  Aniversariante do mês
                </p>

                <p className="text-gray-400 text-sm mt-1">
                  Participante faz aniversário neste mês.
                </p>
              </div>
            )}

            <div className="mt-4 bg-[#090909] border border-[#2A2A2A] rounded-2xl p-4">
              <p className="text-gray-500 text-sm mb-2">Status do pagamento</p>

              <select
                value={item.pagamento_status === "approved" ? "pago" : item.pagamento_status || "pendente"}
                onChange={(e) => alterarStatus(item.id, e.target.value)}
                className={`w-full border px-3 py-3 rounded-xl text-xs font-bold uppercase bg-[#090909] ${classeStatus(
                  item.pagamento_status
                )}`}
              >
                <option value="pendente">Pendente</option>
                <option value="em_analise" disabled>Em análise</option><option value="recusado">Recusado</option><option value="pago">Pago</option>
                <option value="cancelado">Cancelado</option>
              </select>
            </div>

            <button
              onClick={() => abrirWhatsApp(item)}
              className="mt-4 w-full bg-green-600 hover:bg-green-700 text-white px-4 py-3 rounded-xl font-black transition-all"
            >
              Abrir conversa
            </button>
            {grupo}

            <button onClick={() => excluir(item)} disabled={exclusaoBloqueada}
              className="mt-3 w-full rounded-xl border border-red-800 px-4 py-3 font-black text-red-300 hover:bg-red-950 disabled:opacity-50">
              Excluir inscrição
            </button>

            <div className="mt-4 space-y-3">
              {item.comprovante_url && (
                <PrivateAttachment url={item.comprovante_url} className="block text-center bg-[#C79A4A] hover:bg-yellow-600 text-black px-4 py-3 rounded-xl font-black transition-all">
                  Abrir comprovante
                </PrivateAttachment>
              )}

              {item.autorizacao_menor_url && (
                <PrivateAttachment url={item.autorizacao_menor_url} className="block text-center bg-[#C79A4A] hover:bg-yellow-600 text-black px-4 py-3 rounded-xl font-black transition-all">
                  Abrir autorização
                </PrivateAttachment>
              )}
            </div>
          </aside>

          <div className="space-y-8">
            <Secao titulo="Dados pessoais">
              <Campo label="Nome" valor={item.nome} />
              <Campo label="Categoria" valor={item.categoria === "equipe" ? "Equipe" : "Participante"} />
              <Campo label="CPF" valor={item.cpf} />
              <Campo label="WhatsApp" valor={item.telefone} />
              <Campo label="E-mail" valor={item.email} />
              <Campo label="Endereço" valor={item.endereco} />
              <Campo label="Cidade" valor={item.uf ? item.cidade + " / " + item.uf : item.cidade} />
              {item.cep && <Campo label="CEP" valor={item.cep} />}
              {item.numero_endereco && <Campo label="Número" valor={item.numero_endereco} />}
              {item.bairro && <Campo label="Bairro" valor={item.bairro} />}
              {item.complemento && <Campo label="Complemento" valor={item.complemento} />}

              <Campo
                label="Data de nascimento"
                valor={formatarDataNascimento(item.data_nascimento)}
              />

              <Campo label="Idade" valor={String(idadeCalculada || "-")} />

              <Campo
                label="Aniversário"
                valor={
                  aniversarianteHoje
                    ? "Hoje"
                    : aniversarianteMes
                    ? "Neste mês"
                    : "Não é neste mês"
                }
              />

              <Campo label="Igreja" valor={item.igreja} />
              <Campo label="Camisa" valor={item.camisa} />
              <Campo label="Sexo" valor={textoSexo(item.sexo)} />
              <Campo label="Gestante" valor={textoGestante(item.gestante)} />

              <Campo
                label="Autorizou uso de imagem"
                valor={simNao(item.autoriza_uso_imagem)}
              />

              <Campo
                label="Data da inscrição"
                valor={formatarData(item.created_at)}
              />
            </Secao>

            {item.categoria === "equipe" && <Secao titulo="Interesses e experiência da equipe">
              <p className="text-sm text-gray-400 md:col-span-2">As áreas abaixo representam interesses informados pela pessoa e não confirmam sua função na equipe.</p>
              <Campo label="Áreas de interesse" valor={teamInterestsText(item)} />
              <Campo label="Outros: função ou papel desejado" valor={item.equipe_area_outros || "Não informado"} />
              <Campo label="Experiência ou formação na área da saúde" valor={teamHealthText(item)} />
              <Campo label="Experiência/formação em saúde informada" valor={item.equipe_experiencia_saude_detalhes || (item.equipe_experiencia_saude === false ? "Não se aplica" : "Não informado")} />
            </Secao>}

            <Secao titulo="Termos e autorizações">
              <Campo
                label="Aceitou Termo de Ciência"
                valor={simNao(item.aceitou_termo)}
              />

              <Campo
                label="Aceitou Política de Privacidade"
                valor={simNao(item.aceitou_politica)}
              />


              <Campo
                label="Autorizou uso de imagem, voz e depoimentos"
                valor={simNao(item.autoriza_uso_imagem)}
              />
            </Secao>

            <Secao titulo="Saúde">
              <Campo label="Alergias" valor={item.alergias} />
              <Campo label="Medicamentos" valor={item.medicamentos} />
              <Campo label="Condição de saúde" valor={item.condicao_saude} />

              <Campo
                label="Restrição alimentar"
                valor={item.restricao_alimentar}
              />

              <Campo
                label="Contato de emergência"
                valor={item.contato_emergencia_nome}
              />

              <Campo
                label="Telefone de emergência"
                valor={item.contato_emergencia_telefone}
              />
            </Secao>

            <div className="bg-[#090909] border border-[#2A2A2A] rounded-[28px] p-5">
              <h3 className="text-2xl font-black text-[#C79A4A] mb-3">
                Observação interna
              </h3>

              <p className="text-gray-500 text-sm mb-4">
                Anotações visíveis apenas para a organização. O participante não
                vê esta informação.
              </p>

              <textarea
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder="Ex: comprovante conferido, falta autorização, entrou em contato pelo WhatsApp..."
                className="w-full min-h-[140px] bg-[#121212] border border-[#2A2A2A] rounded-2xl px-5 py-4 outline-none focus:border-[#C79A4A] text-white"
              />

              <button
                onClick={salvarObservacao}
                disabled={salvandoObservacao}
                className="mt-4 bg-[#C79A4A] hover:bg-yellow-600 text-black px-5 py-3 rounded-xl font-black transition-all disabled:opacity-60"
              >
                {salvandoObservacao
                  ? "SALVANDO..."
                  : "SALVAR OBSERVAÇÃO"}
              </button>
            </div>

            <PaymentHistory key={item.id+item.pagamento_status} id={item.id} />
            <Secao titulo="Pagamento e anexos" colunas="md:grid-cols-3">
              <Anexo titulo="Foto" url={item.foto_url} textoBotao="Abrir foto" />

              <Anexo
                titulo="Comprovante"
                url={item.comprovante_url}
                textoBotao="Abrir comprovante"
              />

              <Anexo
                titulo="Autorização do menor"
                url={item.autorizacao_menor_url}
                textoBotao="Abrir autorização"
                textoVazio={ehMenor ? "Pendente" : "Não precisa"}
              />
              <Anexo
                titulo="Autorização pastoral"
                url={item.autorizacao_pastoral_url || ""}
                textoBotao="Abrir autorização pastoral"
                textoVazio={statusPastoral(item)}
              />
            </Secao>
          </div>
        </div>
      </div>
    </div>
  );
}

function CardResumo({
  titulo,
  valor,
  detalhe,
  cor = "text-white",
}: {
  titulo: string;
  valor: number;
  detalhe: string;
  cor?: string;
}) {
  return (
    <div className="bg-[#121212] border border-[#2A2A2A] hover:border-[#C79A4A]/60 rounded-2xl p-4 transition-all">
      <p className="text-gray-400">{titulo}</p>
      <h2 className={`text-3xl font-bold mt-2 ${cor}`}>{valor}</h2>
      <p className="text-gray-400 text-sm mt-2">{detalhe}</p>
    </div>
  );
}

function BotaoFiltro({
  ativo,
  onClick,
  children,
}: {
  ativo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={
        ativo
          ? "bg-[#C79A4A] text-black px-4 py-2 rounded-xl font-black shadow-lg"
          : "bg-[#090909] border border-[#2A2A2A] text-gray-300 px-4 py-2 rounded-xl font-bold hover:border-[#C79A4A] transition-all"
      }
    >
      {children}
    </button>
  );
}

function MenuExportar({
  label,
  onClick,
  cor = "text-white",
}: {
  label: string;
  onClick: () => void;
  cor?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-5 py-3 hover:bg-[#090909] ${cor} font-bold transition-all`}
    >
      {label}
    </button>
  );
}

function Secao({
  titulo,
  children,
  colunas = "md:grid-cols-2",
}: {
  titulo: string;
  children: React.ReactNode;
  colunas?: string;
}) {
  return (
    <div className="bg-[#090909] border border-[#2A2A2A] rounded-[28px] p-5">
      <h3 className="text-2xl font-black text-[#C79A4A] mb-5">{titulo}</h3>

      <div className={`grid ${colunas} gap-4`}>{children}</div>
    </div>
  );
}

function Campo({ label, valor }: { label: string; valor?: string }) {
  return (
    <div className="bg-[#121212] border border-[#2A2A2A] rounded-2xl p-4">
      <p className="text-gray-500 text-sm mb-1">{label}</p>

      <p className="text-white font-bold break-words whitespace-pre-wrap">
        {valor || "-"}
      </p>
    </div>
  );
}

function Anexo({
  titulo,
  url,
  textoBotao,
  textoVazio = "Não enviado",
}: {
  titulo: string;
  url?: string;
  textoBotao: string;
  textoVazio?: string;
}) {
  return (
    <div className="bg-[#121212] border border-[#2A2A2A] rounded-2xl p-4">
      <p className="text-gray-500 text-sm mb-3">{titulo}</p>

      {url ? (
        <PrivateAttachment url={url} className="inline-block bg-[#C79A4A] hover:bg-yellow-600 text-black px-4 py-2 rounded-xl font-black transition-all">
          {textoBotao}
        </PrivateAttachment>
      ) : (
        <p className="text-gray-400 font-bold">{textoVazio}</p>
      )}
    </div>
  );
}
