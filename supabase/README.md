# Backend do FORJADOS Site

Projeto hospedado: oxdskhrbfslrjakutoye. Esta pasta registra o código das Edge Functions e o histórico de migrações do banco, incluindo as alterações posteriores à recuperação do ambiente hospedado. Não contém dados de participantes nem valores de segredos.

## Histórico de migrações

migrations/ contém os arquivos com a versão e o nome reais do histórico aplicado. Os três scripts antigos, com prefixo incompleto e escopos sobrepostos, foram preservados em legacy-sql/ para evitar execução duplicada.

As migrações restauradas já estão aplicadas em produção. Não execute novamente nem use migration repair para forçá-las. Essa restauração não altera o banco hospedado.

O banco e os buckets originais foram criados antes desse histórico; a criação inicial de inscritos e dos buckets não consta no histórico recuperado. Para criar outro ambiente, obtenha uma baseline de esquema do projeto com a CLI autenticada e revise-a antes de aplicar o histórico. Nunca restaure registros de administradores ou segredos reais em um ambiente de teste.

## Edge Functions

config.toml conserva verify_jwt=false das funções hospedadas. Cada endpoint público valida seu próprio mecanismo de acesso: validação e limite de tentativas para inscrição, token opaco para documentos, assinatura para notificações do Mercado Pago. site-payment é um endpoint desativado que responde 410.

As funções foram recuperadas do ambiente hospedado na versão 0.3.1. A partir da versão 0.3.2, submit-registration volta a validar e salvar a categoria equipe ou participante; clientes antigos sem categoria continuam como participante. Nenhum checkout é ativado por esse fluxo. A configuração de credenciais deve continuar nos segredos do Supabase, nunca em arquivos versionados.

A partir da versão 0.3.4, a migração registration_sex acrescenta a resposta declarada de sexo (homem, mulher ou prefiro_nao_responder). Cadastros anteriores conservam NULL, sem inferência. O formulário versão 2 exige essa escolha; gravidez só é exigida para mulher e fica NULL nas outras escolhas. Clientes antigos sem form_version continuam aceitos com a validação anterior de gravidez. Erros de campo retornam field_errors para apresentação junto do controle correspondente.

A versão 0.3.5 exige autorização pastoral assinada para quem congrega em outra igreja. A regra de reconhecimento da IEST/Sal da Terra é compartilhada entre formulário e Edge Function, ignorando caixa, acentos e pontuação. A exigência é conferida no servidor inclusive para clientes antigos; estes devem atualizar a página se não exibirem o novo campo. O formulário atual usa form_version=3. Quem não congrega e membros da igreja responsável são dispensados.

O documento pastoral é separado da autorização de menor, usa o bucket privado autorizacoes e um token de tipo pastoral. O admin, CSV e backup incluem autorizacao_pastoral_url. O backup inclui os bytes como pastoral.pdf (ou extensão original), e a exclusão verifica o vínculo e agenda sua remoção junto dos demais anexos. O modelo público em public/modelo-autorizacao-pastoral.pdf é uma cópia exata do PDF fornecido, sem dados preenchidos.

A versão 0.3.8 acrescenta campos exclusivos da equipe: equipe_areas_interesse (lista de preferências, sem confirmação de função), equipe_area_outros, equipe_experiencia_saude e equipe_experiencia_saude_detalhes. O formulário de equipe versão 4 exige Sim/Não sobre experiência em saúde e detalhes quando Sim; as áreas são opcionais, com descrição obrigatória ao marcar Outros. A validação compartilhada em _shared/team.ts também é executada no servidor. Participantes nunca recebem esses campos, mesmo se enviados manualmente; inscrições antigas mantêm NULL, sem presumir respostas. O painel mostra as informações na lista e ficha, com busca, filtros e CSV. O backup geral preserva os campos originais, inclusive a lista de áreas.

Na versão 0.3.9, a pergunta de experiência/formação em saúde aparece no mesmo lugar, somente ao marcar Saúde como área de interesse. Sua resposta é exigida apenas nessa condição. Ao desmarcar Saúde, a resposta e seus detalhes são removidos do envio; o servidor também ignora esses campos sem o interesse correspondente. Inscrições já salvas são preservadas.

Na versão 0.3.10, anexos exigem uma sessão administrativa válida além do token do arquivo; os links servem como referências e não como credenciais. A reserva de tentativas é transacional em registration_reserve_attempt, exclusiva de service_role, e o formulário possui limite total de bytes. Consulte docs/SEGURANCA.md para o escopo, evidências e pendências da revisão.

Variáveis necessárias:
- submit-registration e registration-file: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY, fornecidas pelo ambiente do Supabase.
- mercado-pago-webhook e _shared/payment.ts: variáveis MERCADO_PAGO_ACCESS_TOKEN, MERCADO_PAGO_WEBHOOK_SECRET, MERCADO_PAGO_MODE e MERCADO_PAGO_ENABLED, quando aplicáveis ao legado.
- O limite de tentativas e o webhook de inscrições usam registration_webhook em public.site_runtime_secrets.

## Administração de inscrições

admin-registrations valida o JWT com getUser e a associação em site_admins em todas as operações. Fornece o backup e o download autenticado de anexos e coordena a exclusão com a função SQL admin_delete_registration. A tabela registration_deletion_jobs usa RLS e não possui acesso para anon ou authenticated. A limpeza de arquivos privados usa a API do Storage e pode ser repetida após falhas.

Detalhes de operação e dos arquivos do backup: [Backup e exclusão](../docs/BACKUP-E-EXCLUSAO.md).

## WhatsApp

O trigger forjados_nova_inscricao chama forjados_notify_new_inscrito, que encaminha o resumo ao servidor externo com um cabeçalho secreto. O Supabase não confirma a entrega final no WhatsApp. A confirmação depende do servidor, do workflow n8n e da sessão WAHA.

Um teste de formulário em produção pode criar dados, arquivos e uma notificação real. Use apenas dados técnicos identificáveis e remova os recursos de teste pelos mecanismos suportados; não exclua diretamente metadados de storage.objects para tentar remover arquivos.

## Senhas

O alerta de senhas vazadas é uma configuração do Auth hospedado, não uma política SQL. A conexão atual não oferece uma operação para editar essa configuração. A opção nativa exige plano Pro ou superior:
https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

A organização DeMacedo-Projects está no plano Free. Portanto, a proteção nativa contra senhas vazadas depende de uma mudança para um plano pago. Não foi contratado plano pago nem alterada a configuração de autenticação.
A partir da versão 0.3.18, o fluxo oficial de redefinição de senha oferece uma checagem complementar gratuita de senhas vazadas por intervalo HIBP (somente prefixo do hash) e aumenta o mínimo na interface para 14 caracteres. Não equivale à proteção nativa e não bloqueia atualizações diretas pelo Auth. Consulte docs/SEGURANCA.md.
