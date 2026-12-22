# Demonstração isolada — não mesclar em main

Branch exclusiva para apresentar o painel administrativo com registros fictícios. O login é simulado; não use credenciais reais. Alterações são persistidas apenas no localStorage do navegador, e podem ser restauradas pelo botão no painel. Não há envio de WhatsApp, cobrança, integração financeira, OCR real nem conexão ao Supabase de produção. As rotas API reais são bloqueadas. O build falha explicitamente caso o Vercel tente publicar em production.

A implementação real, com autenticação e controles de acesso preservados, está na branch feat/admin-workspaces. A migração é exercitada separadamente em PostgreSQL local (PGlite).

Para testar o layout e as operações: npm ci, npm run build, npm start. Não usar este branch como fonte da implantação oficial.
