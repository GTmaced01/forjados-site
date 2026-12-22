# Analisador de documentos FORJADOS

A análise é uma triagem local, não perícia de assinaturas nem confirmação bancária. Não envia arquivos ou OCR ao WhatsApp, a serviços de IA ou a outros serviços de terceiros; usa somente a API privada do projeto Supabase para baixar a reserva e retornar campos mínimos. Cada arquivo é temporário no tmpfs. O contêiner não publica portas.

## Instalação (Docker rootless do servidor)

1. Abra o painel administrativo, expanda **Conferência de documentos** e gere a chave de pareamento. A chave anterior é invalidada; a triagem permanece pausada.
2. No PowerShell do computador conectado à rede doméstica, execute `& .\ops\document-worker\Install-ForjadosDocumentWorker.ps1` a partir da raiz desta cópia do repositório. O instalador prepara os três arquivos operacionais com quebras de linha Linux (LF), copia e verifica o SHA-256 e a sintaxe Bash no servidor. Depois solicita a credencial em um prompt oculto no PowerShell e a transmite pela entrada padrão do SSH sem terminal interativo. Não envie a credencial por mensagem.
3. No painel, clique em Atualizar. Após o contato do servidor aparecer, ative as análises. Os documentos correntes e os novos são processados, um por vez.
4. Confirme os resultados no painel. Para menores, confira a autorização e confirme diretamente com o responsável; para comprovantes, verifique a entrada no extrato e atualize o status financeiro pelo fluxo existente. A decisão documental não muda o status do pagamento.

A instalação exige conexão local SSH, Docker rootless e acesso à internet para baixar a imagem e as dependências. O limite inicial é 5 MiB e até 5 páginas por PDF, 1,5 CPU e 768 MiB. Pausar no painel impede novos downloads e reservas; rotacionar a chave revoga o acesso. As análises inconclusivas ficam disponíveis para conferência humana ou nova tentativa. Não há importação de documentos de identidade.

## Testes locais
`python -B -m unittest -v test_worker.py` (na pasta deste analisador) verifica texto fictício de recibos, não executa OCR real nem acessa o banco.
`node supabase/tests/document-review.mjs` (na raiz do site) testa a fila Postgres isolada.
