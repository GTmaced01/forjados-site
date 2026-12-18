import { parseAddress } from "../../supabase/functions/_shared/address";
import { requiresPastoralAuthorization } from "../../supabase/functions/_shared/church";
import { parseTeamDetails, TEAM_FIELDS } from "../../supabase/functions/_shared/team";

export type FieldErrors = Record<string, string>;
export const SEX_OPTIONS = [
  { value: "homem", label: "Homem" },
  { value: "mulher", label: "Mulher" },
  { value: "prefiro_nao_responder", label: "Prefiro não responder" },
] as const;
export function calcularIdade(value: string, today = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return -1;
  const [year, month, day] = value.split("-").map(Number);
  const birth = new Date(year, month - 1, day);
  if (birth.getFullYear() !== year || birth.getMonth() !== month - 1 || birth.getDate() !== day || birth > today) return -1;
  let age = today.getFullYear() - year;
  if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) age--;
  return age;
}
function validCpf(value: string) {
  const cpf = value.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
    const result = 11 - (sum % 11);
    return result >= 10 ? 0 : result;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}
export function validateRegistration(data: FormData): FieldErrors {
  const errors: FieldErrors = {};
  const text = (name: string) => String(data.get(name) || "").trim();
  function file(name: string, label: string, pdf = false) {
    const value = data.get(name);
    if (!value || typeof value === "string" || value.size === 0) { errors[name] = "Envie " + label + "."; return; }
    if (value.size > 5 * 1024 * 1024) errors[name] = "O arquivo deve ter no máximo 5 MB.";
    else if (!["image/jpeg", "image/png", "image/webp", ...(pdf ? ["application/pdf"] : [])].includes(value.type)) {
      errors[name] = pdf ? "Use JPG, PNG, WebP ou PDF." : "Use uma imagem JPG, PNG ou WebP.";
    }
  }
  file("foto", "uma foto de rosto");
  const fields: [string, string, number][] = [
    ["nome", "seu nome completo", 160], ["cpf", "seu CPF", 20], ["telefone", "seu WhatsApp", 40],
    ["email", "seu e-mail", 254],
    ["data_nascimento", "sua data de nascimento", 10],
  ];
  for (const [name, label, limit] of fields) {
    if (!text(name)) errors[name] = "Informe " + label + ".";
    else if (text(name).length > limit) errors[name] = "Use no máximo " + limit + " caracteres.";
  }
  if(["5","6"].includes(String(data.get("form_version")))) Object.assign(errors,parseAddress(data).errors);
  else for(const [name,label,limit] of [["endereco","seu endereço",240],["cidade","sua cidade",120]] as const){if(!text(name))errors[name]="Informe "+label+".";else if(text(name).length>limit)errors[name]="Use no máximo "+limit+" caracteres.";}
  if (text("cpf") && !validCpf(text("cpf"))) errors.cpf = "Informe um CPF válido.";
  if (text("email") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text("email"))) errors.email = "Informe um e-mail válido.";
  const age = calcularIdade(text("data_nascimento"));
  if (text("data_nascimento") && (age < 0 || age > 120)) errors.data_nascimento = "Informe uma data de nascimento válida.";
  if (!["sim", "nao"].includes(text("congrega"))) errors.congrega = "Selecione se congrega em alguma igreja.";
  if (text("congrega") === "sim" && !text("igreja")) errors.igreja = "Informe o nome da igreja.";
  if (text("igreja").length > 160) errors.igreja = "Use no máximo 160 caracteres.";
  if (requiresPastoralAuthorization(text("congrega"), text("igreja"))) file("autorizacao_pastoral", "a autorização pastoral assinada", true);
  if (!SEX_OPTIONS.some(option => option.value === text("sexo"))) errors.sexo = "Selecione uma das opções de sexo.";
  if (text("sexo") === "mulher") {
    if (!["sim", "nao"].includes(text("gestante"))) errors.gestante = "Informe se está grávida.";
    else if (text("gestante") === "sim") errors.gestante = "Conforme o Termo de Ciência, mulheres grávidas não poderão participar do Projeto FORJADOS.";
  }
  if (age >= 0 && age < 18) file("autorizacao_menor", "a autorização assinada do responsável", true);
  if (!["PP", "P", "M", "G", "GG", "XG", "EXG"].includes(text("camisa"))) errors.camisa = "Selecione o tamanho da camisa.";
  for (const [name, limit] of [["alergias", 1000], ["medicamentos", 1000], ["condicao_saude", 1500], ["restricao_alimentar", 1000]] as const) {
    if (!text(name)) errors[name] = "Preencha este campo. Se não houver, escreva Não.";
    else if (text(name).length > limit) errors[name] = "Use no máximo " + limit + " caracteres.";
  }
  for (const [name, label, limit] of [["contato_emergencia_nome", "o nome do contato de emergência", 160], ["contato_emergencia_telefone", "o telefone do contato de emergência", 40]] as const) {
    if (!text(name)) errors[name] = "Informe " + label + ".";
    else if (text(name).length > limit) errors[name] = "Use no máximo " + limit + " caracteres.";
  }
  if (data.get("aceitou_termo") !== "true") errors.aceitou_termo = "É necessário aceitar o Termo de Participação.";
  if (data.get("aceitou_politica") !== "true") errors.aceitou_politica = "É necessário aceitar a Política de Privacidade.";
  Object.assign(errors, parseTeamDetails(data, String(data.get("categoria") || "participante"), true).errors);
  if (data.get("categoria")==="equipe" && data.get("form_version")==="6" && !["sim","nao","indefinido"].includes(text("participacao_status"))) errors.participacao_status="Informe se você vai participar da próxima edição.";
  return errors;
}
export function prepareRegistration(data: FormData, categoria: "participante" | "equipe") {
  data.set("categoria", categoria);
  data.set("form_version", categoria === "equipe" ? "6" : "5");
  if(categoria!=="equipe")data.delete("participacao_status");
  if (categoria !== "equipe") for (const name of TEAM_FIELDS) data.delete(name);
  if (!data.getAll("equipe_areas_interesse").includes("outros")) data.delete("equipe_area_outros");
  if (!data.getAll("equipe_areas_interesse").includes("saude")) data.delete("equipe_experiencia_saude");
  if (data.get("equipe_experiencia_saude") !== "sim") data.delete("equipe_experiencia_saude_detalhes");
  if (!requiresPastoralAuthorization(String(data.get("congrega") || ""), String(data.get("igreja") || ""))) data.delete("autorizacao_pastoral");
  if (data.get("sexo") !== "mulher") data.delete("gestante");
  return data;
}
