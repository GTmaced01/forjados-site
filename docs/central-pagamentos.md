# Central de pagamentos do FORJADOS

## Implantação

1. Aplicar a migração 20261220020000_manual_payments.sql no projeto do site após as anteriores. A central começa desativada. As inscrições continuam funcionando.
2. Publicar a função manual-payment com as dependências compartilhadas e a configuração de supabase/config.toml. A função valida a assinatura da rota do site, com o mesmo segredo de registration_captcha já configurado para a confirmação. O navegador nunca recebe esse segredo.
3. Publicar a versão do site com BotID e REGISTRATION_CHALLENGE_SECRET configurados. Testar em ambiente isolado com dados fictícios antes de liberar cobranças.
4. No painel com MFA, abrir **Configurar central de pagamentos**. Informar chave Pix, beneficiário e cidade. Conferir os preços e, para cartão, cadastrar um link HTTPS reutilizável por categoria com o valor e parcelamento corretos. O valor no provedor precisa ser atualizado separadamente. Sem link, a categoria oferece só Pix.
5. Validar o QR no banco sem concluir uma transferência, conferir titular e valor e testar o destino de cada link. Habilitar a central no painel quando os dados estiverem conferidos.

## Conferência

- A ficha permanece independente do pagamento. Após a inscrição, o botão usa a referência da ficha recente por até 20 minutos. Em /pagamento, o CPF serve apenas como localizador. Quem souber o CPF pode ver a situação e enviar um arquivo para uma inscrição pendente. Não há acesso público a dados da ficha nem aos comprovantes.
- O comprovante tem limite de 2 MB em JPG, PNG ou PDF. Uma consulta permite um envio durante 30 minutos. Atualizar a configuração invalida consultas anteriores. Consultar novamente se necessário.
- Em **Atualizar → Em análise**, conferir valor, favorecido, data e identificador da transação no extrato ou painel do provedor. Não confirmar um mesmo crédito para duas fichas. A central não valida a autenticidade do comprovante nem concilia transações bancárias.
- Marcar **Pago** para confirmar, inclusive em recebimento manual sem anexo. **Recusado** permite novo envio. **Cancelado** bloqueia novas cobranças. O histórico acompanha a inscrição e é removido com ela.
- Para pausar, desmarcar **Liberar pagamentos no site** e salvar. Revogar separadamente os links no provedor se necessário. A pausa não revoga chaves Pix ou códigos já copiados.
