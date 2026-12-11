# Backend do FORJADOS Site

Projeto hospedado: oxdskhrbfslrjakutoye. Esta pasta registra o c�digo das quatro Edge Functions e as oito migra��es encontradas no hist�rico do banco em 2026-12-11. N�o cont�m dados de participantes nem valores de segredos.

## Hist�rico de migra��es

migrations/ cont�m os arquivos com a vers�o e o nome reais do hist�rico aplicado. Os tr�s scripts antigos, com prefixo incompleto e escopos sobrepostos, foram preservados em legacy-sql/ para evitar execu��o duplicada.

As migra��es restauradas j� est�o aplicadas em produ��o. N�o execute novamente nem use migration repair para for��-las. Essa restaura��o n�o altera o banco hospedado.

O banco e os buckets originais foram criados antes desse hist�rico; a cria��o inicial de inscritos e dos buckets n�o consta no hist�rico recuperado. Para criar outro ambiente, obtenha uma baseline de esquema do projeto com a CLI autenticada e revise-a antes de aplicar o hist�rico. Nunca restaure registros de administradores ou segredos reais em um ambiente de teste.

## Edge Functions

config.toml conserva verify_jwt=false das fun��es hospedadas. Cada endpoint p�blico valida seu pr�prio mecanismo de acesso: valida��o e limite de tentativas para inscri��o, token opaco para documentos, assinatura para notifica��es do Mercado Pago. site-payment � um endpoint desativado que responde 410.

O c�digo foi recuperado sem mudar o comportamento das fun��es em produ��o. A configura��o de credenciais deve continuar nos segredos do Supabase, nunca em arquivos versionados.

Vari�veis necess�rias:
- submit-registration e registration-file: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY, fornecidas pelo ambiente do Supabase.
- mercado-pago-webhook e _shared/payment.ts: vari�veis MERCADO_PAGO_ACCESS_TOKEN, MERCADO_PAGO_WEBHOOK_SECRET, MERCADO_PAGO_MODE e MERCADO_PAGO_ENABLED, quando aplic�veis ao legado.
- O limite de tentativas e o webhook de inscri��es usam registration_webhook em public.site_runtime_secrets.

## WhatsApp

O trigger forjados_nova_inscricao chama forjados_notify_new_inscrito, que encaminha o resumo ao servidor externo com um cabe�alho secreto. O Supabase n�o confirma a entrega final no WhatsApp. A confirma��o depende do servidor, do workflow n8n e da sess�o WAHA.

Um teste de formul�rio em produ��o pode criar dados, arquivos e uma notifica��o real. Use apenas dados t�cnicos identific�veis e remova os recursos de teste pelos mecanismos suportados; n�o exclua diretamente metadados de storage.objects para tentar remover arquivos.

## Senhas

O alerta de senhas vazadas � uma configura��o do Auth hospedado, n�o uma pol�tica SQL. A conex�o atual n�o oferece uma opera��o para editar essa configura��o. A op��o nativa exige plano Pro ou superior:
https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

A organiza��o DeMacedo-Projects est� no plano Free. Portanto, a prote��o nativa contra senhas vazadas depende de uma mudan�a para um plano pago. N�o foi contratado plano pago nem alterada a configura��o de autentica��o.
