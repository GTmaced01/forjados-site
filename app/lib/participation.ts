export const PARTICIPATION_PATH = "/confirmacao";
export const PARTICIPATION_OPTIONS = [{value:"sim",label:"Sim, vou participar"},{value:"nao",label:"Não vou participar"},{value:"indefinido",label:"Ainda não sei"}] as const;
export type ParticipationStatus = (typeof PARTICIPATION_OPTIONS)[number]["value"];
export type ParticipationFilter = "todos" | ParticipationStatus | "sem_resposta";
export const PARTICIPATION_FILTERS = [{value:"todos",label:"Todas as respostas"},{value:"sim",label:"Confirmados"},{value:"nao",label:"Não participarão"},{value:"indefinido",label:"Ainda não sabem"},{value:"sem_resposta",label:"Sem resposta"}] as const;
export function participationText(value?: string|null) {
  return value === "sim" ? "Confirmado" : value === "nao" ? "Não participará" : value === "indefinido" ? "Ainda não sabe" : "Sem resposta";
}
export function participationMatches(value: string|null|undefined, filter: ParticipationFilter) {
  return filter === "todos" || (filter === "sem_resposta" ? !value : value === filter);
}
export function formatParticipationDeadline(value?:string|null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const [y,m,d] = value.split("-");
  return d+"/"+m+"/"+y;
}
export function validParticipationDeadline(value: unknown): value is string {
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value<"2020-01-01" || value>"2100-12-31") return false;
  const parsed=new Date(value+"T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===value;
}
