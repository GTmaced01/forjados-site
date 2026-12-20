import { PARTICIPATION_PATH } from "../lib/participation";
import { TEAM_REGISTRATION_PATH } from "../equipe/_components/team-content";
import SiteFooter from "./SiteFooter";

type TeamPage = "presentation" | "registration" | "confirmation" | "admin";

export default function TeamFooter({ page = "presentation" }: { page?: TeamPage }) {
  return (
    <SiteFooter
      preservePage={page !== "presentation"}
      navigation={[
        ["Site principal", "/"],
        ["Propósito da equipe", "/equipe#proposito"],
        ["Dúvidas da equipe", "/equipe#duvidas"],
      ]}
      actions={[
        ...(page === "admin" ? [["Ficha de participante", "/inscricao"] as const] : []),
        ["Ficha da equipe", page === "registration" ? "#ficha-inscricao" : TEAM_REGISTRATION_PATH],
        ["Confirmar participação", page === "confirmation" ? "#confirmar-presenca" : PARTICIPATION_PATH],
      ]}
    />
  );
}
