/** Names entered by the user; compare without accents, case or punctuation. */
export function isHostChurch(value: string) {
  const name = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  const compact = name.replace(/ /g, "");
  if (["iest", "saldaterra", "igrejasaldaterra", "igrejaevangelicasaldaterra"].includes(compact)) return true;
  return /^(?:iest|i e s t)(?: |$)/.test(name) ||
    /^(?:(?:igreja|ig|evangelica|ev|ministerio|comunidade) +)*sal +da +terra(?: |$)/.test(name);
}
export function requiresPastoralAuthorization(congrega: string, igreja: string) {
  return congrega === "sim" && !isHostChurch(igreja);
}
