import './globals.css';
import './_components/site-footer.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import EditionProvider from "./_components/EditionProvider";
import { readEdition } from "./lib/edition-read";
import { connection } from 'next/server';

const inter = Inter({ subsets: ['latin'] });
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://forjados-site-theta.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),

  title: 'FORJADOS — Retiro de Cura e Restauração',

  description:
    'A forja não era para te destruir. Era para te transformar. Um retiro de cura, perdão, identidade e restauração em Deus.',

  openGraph: {
    title: 'FORJADOS — Retiro de Cura e Restauração',
    description:
      'A forja não era para te destruir. Era para te transformar.',
    url: siteUrl,
    siteName: 'FORJADOS',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'FORJADOS — Retiro de Cura e Restauração',
      },
    ],
  },

  twitter: {
    card: 'summary_large_image',
    title: 'FORJADOS — Retiro de Cura e Restauração',
    description:
      'A forja não era para te destruir. Era para te transformar.',
    images: ['/opengraph-image.png'],
  },

  icons: {
    icon: '/logo-forjados.png',
    apple: '/logo-forjados.png',
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Each HTML response receives a fresh CSP nonce from proxy.ts.
  await connection();
  const edition=await readEdition();
  return (
    <html lang="pt-BR">
      <body id="topo" className={inter.className}><div className="bg-amber-400 px-4 py-3 text-center text-xs font-bold text-black sm:text-sm">DEMONSTRAÇÃO FICTÍCIA · Dados locais deste navegador · Nenhum pagamento, mensagem ou registro real</div><EditionProvider initial={edition}>{children}</EditionProvider></body>
    </html>
  );
}
