import { TEAM_AREAS } from "../../supabase/functions/_shared/team";
import type { TeamDetails } from "../../supabase/functions/_shared/team";

export type TeamRegistration = Partial<TeamDetails> & { categoria?: string };
export function teamInterestsText(row: TeamRegistration) {
  if (row.categoria !== "equipe") return "";
  const labels = TEAM_AREAS.filter(area => row.equipe_areas_interesse?.includes(area.value))
    .map(area => area.value === "outros" && row.equipe_area_outros ? "Outros: " + row.equipe_area_outros : area.label);
  return labels.join("; ") || "Não informado";
}
export function teamHealthText(row: TeamRegistration) {
  if (row.categoria !== "equipe") return "";
  return row.equipe_experiencia_saude === true ? "Sim" : row.equipe_experiencia_saude === false ? "Não" : "Não informado";
}
export function matchesTeamFilters(row: TeamRegistration, area: string, health: string) {
  if (!area && !health) return true;
  if (row.categoria !== "equipe") return false;
  if (area && !row.equipe_areas_interesse?.includes(area)) return false;
  return !health || (health === "sim" && row.equipe_experiencia_saude === true) ||
    (health === "nao" && row.equipe_experiencia_saude === false) ||
    (health === "nao_informado" && row.equipe_experiencia_saude == null);
}
export function matchesTeamSearch(row: TeamRegistration, query: string) {
  if (row.categoria !== "equipe") return false;
  const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const text = [teamInterestsText(row), teamHealthText(row), ...(row.equipe_areas_interesse || []), row.equipe_experiencia_saude_detalhes || ""].join(" ");
  return normalize(text).includes(normalize(query));
}
