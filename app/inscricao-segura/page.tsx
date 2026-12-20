import {paymentEnabled} from "../lib/payment-enabled";
import { RegistrationForm } from "../inscricao/_components/RegistrationForm";

export default async function InscricaoSeguraPage() {
  return <RegistrationForm payments={await paymentEnabled()} />;
}
