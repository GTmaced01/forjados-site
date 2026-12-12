import type { Metadata } from "next";
import TeamExperience from "./_components/TeamExperience";

export const metadata: Metadata = {
  title: "Equipe FORJADOS — Servir faz parte do propósito",
  description: "Conheça a missão, as áreas de serviço, a ficha de inscrição e as orientações para fazer parte da equipe FORJADOS.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/equipe" },
  openGraph: {
    title: "Equipe FORJADOS — Servir faz parte do propósito",
    description: "Nos bastidores da transformação. Conheça as áreas de serviço e prepare sua inscrição.",
    url: "/equipe",
    images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: "FORJADOS" }],
  },
};

export default function EquipePage() {
  return <TeamExperience />;
}
