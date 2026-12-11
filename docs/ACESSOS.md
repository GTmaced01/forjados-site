# Acessos do FORJADOS Site

Endere�o p�blico principal: https://forjados-site-theta.vercel.app

| Caminho | Uso | Acesso |
| --- | --- | --- |
| / | P�gina inicial | P�blico |
| /inscricao | Formul�rio de inscri��o | P�blico; reescrito internamente para /inscricao-segura |
| /inscricao-segura | Mesmo formul�rio de inscri��o | P�blico |
| /admin | Painel administrativo | Login; dados protegidos por autoriza��o no banco |
| /admin/redefinir-senha | Redefini��o de senha administrativa | Requer sess�o ou link de recupera��o v�lido |
| /termo-de-ciencia | Termo de participa��o | P�blico |
| /politica-de-privacidade | Pol�tica de privacidade | P�blico |
| /modelo-autorizacao-menor.pdf | Modelo de autoriza��o do respons�vel | PDF p�blico |

A p�gina inicial tamb�m possui as �ncoras /#inicio, /#sobre e /#informacoes.

N�o existe p�gina exclusiva de inscri��o da equipe no c�digo atual. A coluna categoria no banco n�o cria uma p�gina nem torna um par�metro de URL funcional.

## Endere�os da Vercel

- https://forjados-site-theta.vercel.app - endere�o p�blico configurado no projeto atual.
- https://forjados-site-medeiros-dev1.vercel.app - alias t�cnico da produ��o.
- https://forjados-site-git-main-medeiros-dev1.vercel.app - alias t�cnico da branch main.
- As duas URLs t�cnicas t�m redirecionamento para o endere�o p�blico no Next.js. A prote��o de acesso da Vercel pode exigir autentica��o antes desse redirecionamento.
- URLs com identificadores de deployment s�o tempor�rias e n�o devem ser divulgadas como endere�o permanente.

O endere�o https://forjados-site.vercel.app responde com uma vers�o antiga, mas n�o foi encontrado entre os projetos/dom�nios acess�veis na conta MedeirosDev. Seu redirecionamento precisa ser feito na conta/projeto que o possui. Uma altera��o neste reposit�rio n�o atualiza aquele projeto.

## Servi�os t�cnicos

Base: https://oxdskhrbfslrjakutoye.supabase.co/functions/v1

| Fun��o | Uso |
| --- | --- |
| submit-registration | POST multipart para envio da inscri��o; valida campos, arquivos e limite de tentativas |
| registration-file | GET de documento privado mediante token v�lido; URLs com token devem ser tratadas como confidenciais |
| site-payment | Checkout desativado; retorna HTTP 410 |
| mercado-pago-webhook | Recep��o de notifica��es assinadas do provedor legado; preservado para concilia��o |

Esses servi�os n�o s�o p�ginas de navega��o. A presen�a do webhook de pagamento n�o significa que o checkout esteja habilitado.
