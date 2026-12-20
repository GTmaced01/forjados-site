import Image from "next/image";
import Link from "next/link";

type Destination = readonly [label: string, href: string];

const retreat: Destination[] = [
  ["Sobre o FORJADOS", "/#sobre"],
  ["Informações do retiro", "/#informacoes"],
  ["Dúvidas frequentes", "/#duvidas"],
];

const documents: Destination[] = [
  ["Autorização para menores", "/modelo-autorizacao-menor.pdf"],
  ["Autorização pastoral", "/modelo-autorizacao-pastoral.pdf"],
];

const contacts = [
  {
    label: "forjados.ofc@gmail.com", href: "mailto:forjados.ofc@gmail.com", name: "E-mail",
    icon: <><rect x="2" y="4.5" width="20" height="15" rx="3"/><path d="m3 6 9 7 9-7"/></>,
  },
  {
    label: "@forjadosoficial_", href: "https://www.instagram.com/forjadosoficial_/", name: "Instagram",
    icon: <><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></>,
  },
  {
    label: "@forjados.oficiall", href: "https://www.tiktok.com/@forjados.oficiall", name: "TikTok",
    icon: <path d="M14 3h3a5 5 0 0 0 5 5v3a8 8 0 0 1-5-1.75V16a6.5 6.5 0 1 1-7.5-6.42v3.1A3.5 3.5 0 1 0 14 16Z"/>,
  },
];

type FooterProps = {
  navigation?: Destination[];
  actions?: Destination[];
  preservePage?: boolean;
};

export default function SiteFooter({
  navigation = retreat,
  actions = [["Ficha de participante", "/inscricao"]],
  preservePage = false,
}: FooterProps) {
  const year = new Intl.DateTimeFormat("pt-BR", { year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date());
  const newTab = { target: "_blank", rel: "noopener noreferrer" };
  const destination = preservePage ? newTab : {};
  const link = ([label, href]: Destination) => href.startsWith("#") ? (
    <a key={href} href={href}>{label}</a>
  ) : (
    <Link key={href} href={href} {...destination}>
      {label}{preservePage && <span className="sr-only"> (abre em nova aba)</span>}
    </Link>
  );

  return (
    <footer className="official-footer" aria-label="Rodapé FORJADOS">
      <div className="footer-inner">
        <div className="footer-main">
          <div className="footer-brand">
            <Link href="/" {...destination} aria-label="FORJADOS — site principal">
              <Image src="/logo-forjados.png" alt="FORJADOS" width={160} height={160} sizes="160px" />
            </Link>
            <p>Curados para curar.</p>
          </div>

          <nav aria-label="Navegação do rodapé" className="footer-column">
            <h2>Navegação</h2>
            {navigation.map(link)}
          </nav>

          <nav aria-label="Inscrições e documentos" className="footer-column">
            <h2>Inscrições</h2>
            {actions.map(link)}
            {documents.map(([label, href]) => (
              <a key={href} href={href} {...newTab}>
                <span>{label} <span className="footer-format">PDF</span></span>
                <span className="sr-only"> (abre em nova aba)</span>
              </a>
            ))}
          </nav>

          <div className="footer-column footer-contact">
            <h2>Contato</h2>
            {contacts.map(({ name, label, href, icon }) => (
              <a key={name} href={href} {...(href.startsWith("https:") ? newTab : {})}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
                <span><span className="sr-only">{name} </span>{label}</span>
              </a>
            ))}
          </div>
        </div>

        <div className="footer-base">
          <p>© {year} FORJADOS <span aria-hidden="true">·</span> Igreja Evangélica Sal da Terra</p>
          <nav aria-label="Informações legais">
            {link(["Política de Privacidade", "/politica-de-privacidade"])}
            {link(["Termo de Ciência e Participação", "/termo-de-ciencia"])}
          </nav>
          <a className="footer-up" href="#topo">
            Voltar ao topo
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 20V4m-7 7 7-7 7 7"/>
            </svg>
          </a>
        </div>
      </div>
    </footer>
  );
}
