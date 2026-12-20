import type { Metadata } from "next";
import { readParticipationDeadline } from "../lib/participation-deadline";
import {paymentEnabled} from "../lib/payment-enabled";
import { RegistrationForm } from "../inscricao/_components/RegistrationForm";

export const metadata: Metadata = {
  title: "Inscrição da equipe | FORJADOS",
  robots: { index: false, follow: false },
};

export default async function InscricaoEquipePage() {
  return <RegistrationForm payments={await paymentEnabled()} categoria="equipe" deadline={await readParticipationDeadline()} />;
}
