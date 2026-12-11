# Acessos do FORJADOS Site

Endereço público principal: https://forjados-site-theta.vercel.app

| Caminho | Uso | Acesso |
| --- | --- | --- |
| / | Página inicial | Público |
| /inscricao | Formulário de inscrição | Público; reescrito internamente para /inscricao-segura |
| /inscricao-segura | Mesmo formulário de inscrição | Público |
| /inscricaoequipe | Formulário exclusivo de inscrição da equipe | Público por link direto; categoria equipe; sem indexação |
| /admin | Painel administrativo | Login; dados protegidos por autorização no banco |
| /admin/redefinir-senha | Redefinição de senha administrativa | Requer sessão ou link de recuperação válido |
| /termo-de-ciencia | Termo de participação | Público |
| /politica-de-privacidade | Política de privacidade | Público |
| /modelo-autorizacao-menor.pdf | Modelo de autorização do responsável | PDF público |
| /modelo-autorizacao-pastoral.pdf | Modelo de autorização e ciência pastoral | PDF público |

A página inicial também possui as âncoras /#inicio, /#sobre e /#informacoes.

A rota /inscricaoequipe envia a categoria equipe, validada no backend. As rotas /inscricao e /inscricao-segura enviam participante. O admin permite filtrar as categorias, consultar a categoria na ficha e exportá-la no CSV. Totais e exportações respeitam a categoria selecionada. Não há etapa de checkout nesses formulários.

## Endereços da Vercel

- https://forjados-site-theta.vercel.app — endereço público configurado no projeto atual.
- https://forjados-site-medeiros-dev1.vercel.app — alias técnico da produção.
- https://forjados-site-git-main-medeiros-dev1.vercel.app — alias técnico da branch main.
- As duas URLs técnicas têm redirecionamento para o endereço público no Next.js. A proteção de acesso da Vercel pode exigir autenticação antes desse redirecionamento.
- URLs com identificadores de deployment são temporárias e não devem ser divulgadas como endereço permanente.

O endereço https://forjados-site.vercel.app responde com uma versão antiga, mas não foi encontrado entre os projetos/domínios acessíveis na conta MedeirosDev. Seu redirecionamento precisa ser feito na conta/projeto que o possui. Uma alteração neste repositório não atualiza aquele projeto.

## Serviços técnicos

Base: https://oxdskhrbfslrjakutoye.supabase.co/functions/v1

| Função | Uso |
| --- | --- |
| submit-registration | POST multipart para envio da inscrição; valida campos, arquivos e limite de tentativas |
| registration-file | GET de documento privado mediante token válido; URLs com token devem ser tratadas como confidenciais |
| site-payment | Checkout desativado; retorna HTTP 410 |
| mercado-pago-webhook | Recepção de notificações assinadas do provedor legado; preservado para conciliação |
| admin-registrations | Backup, download de anexos e exclusão; exige sessão válida e associação administrativa |

Esses serviços não são páginas de navegação. A presença do webhook de pagamento não significa que o checkout esteja habilitado.
