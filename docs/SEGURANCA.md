# Revisão de segurança — 12/12/2026

Escopo: produção FORJADOS Site (Home, formulários de participante e equipe, admin, recuperação de senha, Data API, Storage, Edge Functions, dependências). Auditoria de código e configuração, requisições HTTP não destrutivas, testes isolados e transações de teste desfeitas. Não é um pentest exaustivo nem certifica ausência de incidentes.

## Evidências e correções da versão 0.3.10

| Camada | Constatação | Tratamento |
| --- | --- | --- |
| Navegador | HTTPS/HSTS presentes; CSP e demais cabeçalhos ausentes | CSP com nonce por resposta, bloqueio de frames/plugins, no-referrer, nosniff e Permissions-Policy; páginas com nonce não armazenadas em cache. |
| Banco | RLS ativa em 9 tabelas públicas. Leitura anônima retornava zero linhas, mas a tabela ainda tinha grant de leitura; admin podia atualizar todas as colunas | Revogação da leitura anônima e dos privilégios de escrita amplos; preserva SELECT administrativo com RLS e UPDATE apenas de pagamento_status e observacao_admin. |
| Anexos | Três buckets privados, limite de 5 MB e tipos de arquivo permitidos. O token do link funcionava como credencial | A função registration-file agora exige JWT válido e associação atual em site_admins antes de consultar qualquer token. Admin usa requisição autenticada e foto local em blob; arquivos baixados como attachment, sem cache e sem conteúdo executável. Links antigos deixam de abrir anonimamente. |
| Spam | Honeypot, validação do servidor e índices únicos de CPF/e-mail existentes. Limite de 8/h tinha janela entre consulta e inserção | Reserva atômica em RPC exclusiva de service_role; limite por IP e teto global de tentativas. Limita bytes antes da análise multipart; valida tipo textual e usa igualdade para busca de e-mail. O limite global reduz abuso distribuído, mas também pode esgotar a janela para usuários legítimos. |
| Admin | Autorização real no RLS e no backend das operações administrativas; UI aceitava sessão sem confirmar associação | Confirmação de sessão administrativa no servidor antes de abrir o painel; limpeza de estado ao sair, mensagens de login/recuperação genéricas; senha nova com mínimo de 12 caracteres na interface. |
| Exportações | Backup geral protegia fórmulas; CSV simples não | Ambos usam a mesma proteção contra fórmulas em células. Os backups baixados devem ser guardados em local protegido. |
| Dependências | npm audit: 3 alertas moderados de ferramentas de desenvolvimento, nenhum de produção | Atualização do lockfile; auditoria após correção retorna zero vulnerabilidades conhecidas nesse conjunto de dependências. |
| Pagamentos legados | Checkout retorna 410; webhook valida assinatura e consulta o provedor | Mantido para conciliação de pedidos antigos. |

Os testes SQL validam recusa a um usuário fictício sem autorização, inclusive metadata de admin autodeclarada, privilégio por coluna e limite de tentativas, sem manter fixtures. O CI valida código, build, cabeçalhos, nonces, documentos públicos e guardas das APIs.

## Ações pendentes

- Auth: TOTP obrigatório no painel, políticas RLS e Edge Functions exigem AAL2. No primeiro acesso, configurar autenticador; manter backup seguro do autenticador. Recuperar senha não dispensa o segundo fator. Se perdido, recuperação administrativa pelo proprietário do projeto Supabase. Dispositivo confiável opcional (30 dias a partir do TOTP, sem renovação automática); sessão padrão armazenada na aba, com limite de 12 horas. O banco e as Edge Functions conferem sessão existente, fator TOTP verificado, expiração e revogação. Encerrar sessão remove a confiança. Não armazenar senha ou código TOTP.
- Auth: cadastro público desativado no Supabase e confirmado por consulta à configuração Auth. Revisar mínimo de senha e limites de login/recuperação.
- Supabase Security Advisor: alerta de proteção contra senhas vazadas desativada; recurso nativo depende do plano elegível. Os avisos informativos de RLS sem políticas correspondem a tabelas internas deliberadamente inacessíveis aos papéis de navegador.
- Vercel: firewall padrão ativo, sem regras personalizadas; proteção SSO das implantações de preview ativa. Avaliar regras WAF de registro de tráfego, revisão e bloqueio gradual sem impedir visitantes legítimos; o gateway Supabase deve ter proteção própria porque pode ser acessado diretamente.
- Anti-bot: BotID Basic (CAPTCHA invisível) validado pela Vercel. A Edge Function exige prova HMAC de uso único com validade de cinco minutos, vinculada à categoria; mantém limite de tentativas e honeypot. A chave de assinatura é privada e compartilhada somente pelos servidores.
- Monitoramento: revisar logs/alertas regularmente, configurar alertas de falhas, tentativas e alterações administrativas; planejar backup externo criptografado e teste de recuperação. Não assumir ausência de comprometimento com base em um intervalo limitado.
- Upload: limites, assinatura inicial e controle de acesso reduzem risco; não há antivírus ou validação criptográfica da assinatura dos PDFs. Uma imagem/PDF válido pode conter conteúdo malicioso. Baixar e abrir em visualizador atualizado.
- A revisão não comprovou configurações da conta GitHub/Vercel/Supabase (MFA dos proprietários), rotação de credenciais, cobertura integral do histórico de segredos, proteção humana contra phishing ou resistência a DDoS direcionado. Revisar essas camadas e contratar teste independente antes de considerar a segurança completa.
