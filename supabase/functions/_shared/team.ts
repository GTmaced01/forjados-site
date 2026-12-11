export const TEAM_AREAS = [
  { value: "logistica", label: "Logística" },
  { value: "cozinha", label: "Cozinha" },
  { value: "intercessao", label: "Intercessão" },
  { value: "midia", label: "Mídia" },
  { value: "saude", label: "Saúde" },
  { value: "encenacao", label: "Encenação" },
  { value: "criancas", label: "Crianças" },
  { value: "recepcao", label: "Recepção" },
  { value: "guia", label: "Guia" },
  { value: "infiltrado", label: "Infiltrado" },
  { value: "inimigo", label: "Inimigo" },
  { value: "invisivel", label: "Invisível" },
  { value: "espirito_santo", label: "Espírito Santo" },
  { value: "outros", label: "Outros" },
] as const;
export const TEAM_FIELDS = ["equipe_areas_interesse", "equipe_area_outros", "equipe_experiencia_saude", "equipe_experiencia_saude_detalhes"] as const;
export type TeamDetails = {
  equipe_areas_interesse: string[] | null;
  equipe_area_outros: string | null;
  equipe_experiencia_saude: boolean | null;
  equipe_experiencia_saude_detalhes: string | null;
};
export function parseTeamDetails(form: FormData, categoria: string, requireHealth = false) {
  const errors: Record<string, string> = {};
  const values: TeamDetails = { equipe_areas_interesse: null, equipe_area_outros: null, equipe_experiencia_saude: null, equipe_experiencia_saude_detalhes: null };
  if (categoria !== "equipe") return { values, errors };
  const raw = form.getAll("equipe_areas_interesse");
  if (raw.some(value => typeof value !== "string" || !TEAM_AREAS.some(area => area.value === value))) {
    errors.equipe_areas_interesse = "Selecione apenas as áreas de interesse disponíveis.";
  }
  // Stable option order and no duplicate interests in the database or exports.
  const areas = TEAM_AREAS.filter(area => raw.includes(area.value)).map(area => area.value);
  values.equipe_areas_interesse = raw.length || requireHealth ? areas : null;
  function detail(name: string, limit: number, message: string) {
    const entry = form.get(name);
    const text = typeof entry === "string" ? entry.replace(/\u0000/g, "").trim() : "";
    if (!text) errors[name] = message;
    else if (text.length > limit) errors[name] = "Use no máximo " + limit + " caracteres.";
    return text || null;
  }
  if (areas.includes("outros")) values.equipe_area_outros = detail("equipe_area_outros", 240, "Informe qual função ou papel é do seu interesse.");
  if (!areas.includes("saude")) return { values, errors };
  const health = form.get("equipe_experiencia_saude");
  if (health === "sim") {
    values.equipe_experiencia_saude = true;
    values.equipe_experiencia_saude_detalhes = detail("equipe_experiencia_saude_detalhes", 1000, "Informe sua experiência ou formação na área da saúde.");
  } else if (health === "nao") values.equipe_experiencia_saude = false;
  else if (requireHealth || health !== null) errors.equipe_experiencia_saude = "Informe se tem experiência ou formação na área da saúde.";
  return { values, errors };
}
