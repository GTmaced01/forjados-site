export type GroupParticipant = {
  id: string;
  nome: string;
  telefone: string;
  categoria?: "participante" | "equipe";
  whatsapp_aberto_em?: string | null;
  whatsapp_confirmado_em?: string | null;
};

export const validTicket = (ticket: unknown): ticket is string =>
  typeof ticket === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
    ticket,
  );

export function invitationUrl(ticket: string) {
  if (!validTicket(ticket)) throw new Error("Convite inválido.");
  return window.location.origin + "/inscricao#convite=" + ticket;
}

export function groupStatus(item: GroupParticipant) {
  if (item.categoria !== "participante") return null;
  if (item.whatsapp_confirmado_em) return "confirmado";
  return item.whatsapp_aberto_em ? "aberto" : "pendente";
}

export function whatsappPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(digits)) return digits;
  return /^\d{10,11}$/.test(digits) ? "55" + digits : "";
}

export function inviteMessage(item: GroupParticipant, ticket: string) {
  const phone = whatsappPhone(item.telefone);
  if (!phone || item.categoria !== "participante")
    throw new Error("Confira o número do participante, incluindo o DDD.");
  const first = item.nome.trim().split(/\s+/)[0];
  const text =
    "Olá, " +
    first +
    "! Aqui é a organização do FORJADOS. Para receber as orientações do retiro, entre no grupo oficial dos participantes usando o mesmo WhatsApp informado na ficha.\n\n" +
    invitationUrl(ticket) +
    "\n\nEste convite é pessoal. Não encaminhe a outras pessoas.";
  return "https://wa.me/" + phone + "?text=" + encodeURIComponent(text);
}
