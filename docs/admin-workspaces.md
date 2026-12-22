# Painel administrativo — áreas independentes e edição central

## Escopo
- Sidebar responsiva para Inscrições, Pagamentos, Mensagens e agendamentos, Documentos, Grupo e edição.
- Backup, logout, MFA, filtros, relatórios e ações das fichas preservados.
- Configurações carregadas na primeira visita. Rascunhos de pagamentos, mensagens e edição permanecem em memória ao navegar na sessão; a área de documentos é desmontada ao sair para ocultar a chave de pareamento.
- Central de edição: início e término inclusivos; data inicial existente, 12–14/03/2027, mantida no banco.
- Leitura pública pela tabela de uma linha (somente colunas de datas, id e revisão) e rota GET /api/edition, sem cache. Escrita protegida pela política de sessão administrativa MFA ativa, validação de datas no banco e revisão concorrente.
- Homepage, FAQ, equipe, confirmação, ficha da equipe, painel e contagens regressivas consomem a mesma configuração. Páginas abertas consultam atualizações ao voltar ao foco e a cada minuto enquanto visíveis.
- Novas reservas automáticas de lembretes usam a data revisada; avisos vinculados ao evento aceitam {{data_forjados}}. Mensagens já enviadas ou agendamentos manuais não são reescritos. A deduplicação existente é preservada. Uma edição alterada não inicia envios retroativos de regras de contagem/orientação.

## Integração e implantação
Esta pasta é uma cópia isolada do trabalho local em 7fbd03b, incluindo os arquivos de avisos documentais ainda não integrados no momento da cópia. Não usar o commit de snapshot para substituir a branch original. Aplicar apenas o diff do redesign após reconciliar as mudanças em andamento do servidor.

1. Confirmar que a migração de avisos documentais 20261222144159 está consolidada (ou reconciliar a dependência).
2. Revisar a migração 20261222170000, executar em banco de teste e testar usuários anon, admin com MFA e sessão inválida.
3. Publicar a versão de preview do site com o banco de teste, validar o painel autenticado em desktop e celular, revisar textos personalizados e campanhas pendentes.
4. Com aprovação, aplicar a migração antes da publicação do frontend. Confirmar que GET /api/edition responde a data atual, sem cache; conferir site, equipe, ficha, confirmação e lembretes.
5. Rollback: retornar frontend anterior; a migração é aditiva e preserva as datas e campanhas. Para reverter funções do agendamento, restaurar versões anteriores apenas após revisão do banco. Não apagar configurações ou histórico.

## Limites
O Forjados App separado tem seu próprio cadastro operacional de edições, com início/fim e programação; não foi alterado. A integração deve mapear o evento ativo e suas horas, sem sobrescrever a programação ou mudar a edição sem decisão explícita. Mensagens livres com datas digitadas manualmente, arquivos estáticos externos e campanhas já reservadas precisam de revisão humana.

## Testes locais
- npm test — inclui seleção da sidebar, compartilhamento de data, countdown e regressões.
- npx tsc --noEmit
- npm run lint
- npm run build (variáveis públicas fictícias, sem acesso a dados reais).
- node supabase/tests/edition-settings.mjs — PGlite: acesso público de leitura, escrita negada, sessão administrativa simulada, datas inválidas, concorrência, reprogramação e template.
- Smoke completa contra a implantação real e validação visual do painel autenticado: pendentes de preview/revisão.
