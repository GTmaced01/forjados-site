import Image from "next/image";
import Link from "next/link";

export default function SiteFooter() {
  return (
<footer className="official-footer">
          <div className="footer-brand">
            <span className="footer-logo"><Image src="/logo-forjados.png" alt="" fill sizes="55px" className="object-contain" /></span>
            <h2>FORJADOS</h2>
          </div>
          <p>Igreja Evangélica Sal da Terra</p>
          <div className="social-links">
            <a href="https://www.instagram.com/forjadosoficial_?igsh=cDluOW1jbG90NTli" target="_blank" rel="noopener noreferrer" aria-label="Instagram FORJADOS">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" /></svg>
            </a>
            <a href="https://www.tiktok.com/@forjados.oficiall?_r=1&_t=ZS-96Lxhdr0HH3" target="_blank" rel="noopener noreferrer" aria-label="TikTok FORJADOS">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.5 3c.3 1.8 1.4 3.2 3 4.1v2.6c-1.2 0-2.4-.4-3.4-1v6.2c0 3-2.3 5.1-5.3 5.1S5.5 17.9 5.5 15s2.3-5.1 5.3-5.1c.2 0 .5 0 .7.1v2.7c-.2-.1-.5-.1-.7-.1-1.5 0-2.6 1-2.6 2.4s1.1 2.4 2.6 2.4 2.5-1 2.5-2.5V3h3.2z" /></svg>
            </a>
          </div>
          <div className="footer-contact"><span>forjadosoficial.com.br</span><a href="mailto:forjados.ofc@gmail.com">forjados.ofc@gmail.com</a></div>
          <div className="legal-links"><Link href="/politica-de-privacidade">Política de Privacidade</Link><Link href="/termo-de-ciencia">Termo de Ciência e Participação</Link></div>
        </footer>
  );
}
