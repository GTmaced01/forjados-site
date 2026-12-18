import type { Metadata } from "next";
import { readParticipationDeadline } from "../lib/participation-deadline";
import ParticipationConfirmation from "./ParticipationConfirmation";

export const metadata: Metadata={
  title:"Confirmação de participação da equipe | FORJADOS",
  description:"Confirme ou atualize sua participação na primeira edição do FORJADOS.",
  robots:{index:false,follow:false},
  alternates:{canonical:"/confirmacao"},
};
export default async function ConfirmacaoPage(){
  return <ParticipationConfirmation deadline={await readParticipationDeadline()}/>;
}
