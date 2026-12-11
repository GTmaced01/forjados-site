# Backup geral e exclusão de inscrições

## Backup geral

O botão Backup geral no /admin consulta novamente todas as inscrições, de ambas as categorias, independentemente da busca e dos filtros do painel. A consulta usa paginação para não ficar limitada aos primeiros mil registros.

O navegador prepara um ZIP com:
- inscricoes.json: todos os campos originais de todas as inscrições;
- inscricoes.csv: as mesmas informações para planilha, com proteção contra fórmulas em conteúdo fornecido por usuários;
- anexos/: fotos, comprovantes, autorizações de menor e autorizações pastorais vinculados às fichas, separados por identificador de inscrição;
- manifesto.json: data, totais e SHA-256 de cada anexo;
- LEIA-ME.txt: orientações para usar os arquivos.

A cópia é baixada no computador do administrador. Os links originais do JSON podem deixar de funcionar após uma exclusão; os bytes dos arquivos estão no ZIP. A restauração é manual. Este recurso copia as inscrições, e não a infraestrutura, os usuários do Auth ou os segredos do Supabase.

Se um arquivo não puder ser incluído, a operação é interrompida sem anunciar um backup completo. A montagem do ZIP usa a memória do navegador, com limite de 1 GiB; volumes maiores exigem uma estratégia de exportação por fluxo para disco.

## Exclusão

O botão Excluir na lista ou na ficha abre um diálogo com o nome da pessoa e exige digitar EXCLUIR. A exclusão é permanente e não executa estornos nem cobranças.

A Edge Function confirma a identidade com Supabase Auth e consulta a associação atual em site_admins. Apenas então chama uma função SQL acessível exclusivamente a service_role. A função SQL confirma novamente que o administrador está autorizado e executa em uma única transação:
1. a criação do registro de limpeza de anexos;
2. a remoção dos vínculos da inscrição com pedidos antigos;
3. a remoção da ficha e dos tokens dos arquivos.

Os pedidos financeiros históricos são preservados. Os arquivos privados são removidos pela API oficial do Storage depois da exclusão da ficha, e os links antigos deixam de funcionar imediatamente com a remoção dos tokens.

Se o Storage estiver indisponível, a limpeza fica registrada e o painel oferece Concluir limpeza. A pendência permanece disponível após recarregar ou entrar novamente no painel. Registros de limpeza guardam apenas identificadores, caminhos de arquivos, administrador e datas, sem cópia dos dados pessoais da ficha.

## Validação

- npm test executa os testes isolados dos handlers e do ZIP.
- supabase/tests/pastoral_authorization.sql confere, com ROLLBACK, a remoção dos dois documentos e a recusa de exclusão quando faltam metadados pastorais.
- supabase/tests/admin_registration_delete.sql testa permissões, remoção em transação, vínculos e idempotência com dados fictícios. O teste termina com ROLLBACK, incluindo as requisições enfileiradas pelo trigger pg_net, sem notificações externas.
- npm run test:smoke verifica páginas e recusa de acesso à função administrativa sem sessão.
