# FORJADOS Site

Site institucional e plataforma de inscri��es do **FORJADOS**, retiro crist�o organizado pela Igreja Evang�lica Sal da Terra (IEST).

O projeto combina uma experi�ncia visual imersiva com um fluxo de inscri��o, envio de documentos e gest�o administrativa.

## Vis�o geral

A aplica��o foi desenvolvida para centralizar a apresenta��o do evento e reduzir processos manuais de inscri��o. A p�gina inicial utiliza anima��es orientadas por rolagem para contar a proposta do retiro, enquanto o fluxo seguro coleta os dados necess�rios e encaminha os documentos para a infraestrutura do Supabase.

## Principais funcionalidades

- landing page responsiva com narrativa visual e anima��es;
- informa��es do evento, perguntas frequentes e chamada para inscri��o;
- formul�rio com valida��o de CPF, data de nascimento e campos obrigat�rios;
- tratamento espec�fico para participantes menores de idade;
- envio de foto e autoriza��o do respons�vel, sem exigir pagamento na inscri��o;
- aceite de termo de participa��o, pol�tica de privacidade e uso de imagem;
- fluxo de inscri��o intermediado por Supabase Edge Function;
- painel administrativo autenticado;
- busca, filtros e acompanhamento do status de pagamento;
- observa��es administrativas e exporta��o de dados;
- p�ginas de termos e pol�tica de privacidade;
- suporte a redu��o de movimento e navega��o responsiva.

## Tecnologias

- **Next.js 16**
- **React 19**
- **TypeScript**
- **Tailwind CSS**
- **GSAP e ScrollTrigger**
- **Supabase**
  - PostgreSQL
  - Authentication
  - Storage
  - Edge Functions
  - Row Level Security
- **Vercel**
- **GitHub Actions**

## Seguran�a e privacidade

O projeto cont�m medidas voltadas � prote��o dos dados de inscri��o:

- controle administrativo baseado em autentica��o e autoriza��o;
- pol�ticas de acesso no banco de dados;
- documentos armazenados com regras de acesso espec�ficas;
- valida��o de tipo e tamanho dos arquivos;
- honeypot e controles contra submiss�es automatizadas;
- separa��o entre chave p�blica do frontend e credenciais privadas;
- fluxo de recupera��o de senha administrativa.

Vari�veis prefixadas com \`NEXT_PUBLIC_\` ficam dispon�veis no navegador. Por isso, apenas valores p�blicos devem ser utilizados nelas. Chaves secretas e credenciais com privil�gios elevados nunca devem ser versionadas.

## Execu��o local

### Pr�-requisitos

- Node.js 22 ou superior;
- npm;
- projeto Supabase configurado.

### Instala��o

```bash
git clone https://github.com/GTmaced01/forjados-site.git
cd forjados-site
npm ci
cp .env.exemple .env.local
npm run dev
```

Abra \`http://localhost:3000\` no navegador.

### Vari�veis de ambiente

```env
NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

A Edge Function de inscri��o e as migrations do diret�rio \`supabase/\` precisam estar configuradas no projeto utilizado.

## Valida��o

```bash
npm run lint
npm run build
```

## Estrutura principal

```text
app/
  admin/                 painel administrativo
  inscricao/             rota p�blica de inscri��o
  inscricao-segura/      fluxo protegido de envio
  politica-de-privacidade/
  termo-de-ciencia/
  lib/                   integra��o do frontend
public/                  imagens e arquivos p�blicos
supabase/                migrations e configura��o do banco
```

## Status

Os caminhos p�blicos, administrativos e t�cnicos est�o documentados em [Acessos](docs/ACESSOS.md). O c�digo das fun��es e o hist�rico aplicado no Supabase est�o em [Backend](supabase/README.md).

Depois do build, execute `npm start -- --port 3100` e, em outro terminal, `npm run test:smoke`. Para verificar a publica��o, defina `SITE_URL=https://forjados-site-theta.vercel.app`. Essa verifica��o � somente leitura e n�o cria inscri��es nem envia notifica��es.

Projeto em desenvolvimento ativo. A situa��o mais recente de build e integra��o pode ser consultada na aba **Actions** do GitHub.

## Autor

Desenvolvido por [Gustavo Medeiros](https://github.com/GTmaced01).

## Uso do c�digo

Este projeto **n�o � open source**. O c�digo � disponibilizado publicamente para demonstra��o e avalia��o t�cnica de portf�lio, sem concess�o de licen�a para uso, modifica��o, redistribui��o ou explora��o comercial.

Contribui��es externas n�o s�o aceitas no momento. Todos os direitos reservados ao autor.
