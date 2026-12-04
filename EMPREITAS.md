# Empreitas - Nespoli Serviços

Acesso: botão **Empreitas · Nespoli Serviços** no topo do controle de ponto. Abre na mesma aba do navegador, usando o mesmo login.

## Uso

1. Cadastre o empreiteiro (pessoa física ou empresa).
2. Cadastre a obra, o local e o valor combinado.
3. Lance os vales ou descontos. Para compras, selecione **Produtos comprados em nome da Nespoli Serviços** e informe a referência da nota fiscal.
4. No próprio formulário **Vale ou desconto**, selecione fotos ou PDFs em **Anexar fotos ou PDFs de notas** e clique em **Salvar desconto e comprovantes**. Aceita PDF, JPG, PNG ou WebP, até 8 MB por arquivo. Para adicionar documentos depois, use **Anexar comprovante** no desconto salvo. Se o envio falhar, o sistema informa que o desconto já está salvo e permite reenviar os arquivos sem duplicar o valor.
No desconto de uma obra em andamento, **Editar desconto** permite corrigir data, valor, tipo e descrição sem perder os comprovantes. **Ver foto** ou **Ver PDF** abre o arquivo na própria tela. **Baixar** mantém a opção de salvar o documento no computador.

5. Ao terminar a obra, escolha **Concluir obra**, confira o valor final e o saldo após os descontos.
6. Depois de efetuar o pagamento, registre o valor e a data em **Registrar pagamento**. É possível registrar pagamentos parciais do saldo; não há transferência bancária pelo sistema.
7. Use **Imprimir / salvar PDF** para conferir ou entregar o fechamento.

Uma obra concluída sem pagamento pode ser reaberta para corrigir valores ou descontos. Os descontos cancelados continuam no histórico com o motivo. Obras quitadas com pagamentos não podem ser alteradas por este fluxo. Comprovantes podem ser anexados posteriormente, inclusive após a quitação.

**Exportar dados** baixa os cadastros e lançamentos em JSON, com o catálogo dos anexos. Os arquivos dos comprovantes são baixados separadamente pelos links de cada desconto; não estão embutidos nesse JSON.

## Isolamento e gravação

- Página, CSS e JavaScript próprios: `empreitas.html`, `empreitas.css`, `empreitas.js`.
- API autenticada: `/api/empreitas`, implementada em `empreitas-server.js`.
- Tabelas exclusivas no DB existente: `empreita_contractors`, `empreita_works`, `empreita_history`, `empreita_attachments` e `empreita_attachment_chunks`.
- O módulo não lê nem escreve `app_state`, as jornadas, os vales de colaboradores ou seu armazenamento local.
- Valores em centavos inteiros. Saldo = valor final - descontos ativos - pagamentos registrados.
- Revisão por obra protege contra gravações concorrentes; identificador por operação protege contra repetição após perda de resposta.
- Arquivos ficam em BLOBs de até 1 MB por parte e são gravados em lote atômico, separados do estado do ponto.
- As tabelas são criadas automaticamente no primeiro acesso; não é necessário alterar o vínculo DB nem as credenciais existentes.

## Publicação e verificação

O build normal `node build-worker.mjs` inclui os novos arquivos e o servidor no Worker existente. A versão atualizada precisa ser publicada na Cloudflare para disponibilizar a aba no endereço de produção.

Testes: `node empreitas-tests.mjs` e `node worker-tests.mjs`. Os testes cobrem isolamento do ponto, concorrência, repetição, descontos, cancelamento, conclusão, datas, pagamentos e integridade dos comprovantes.

## Retirar erros e enviar o relatório

- **Retirar desconto errado** cancela o desconto com um motivo. Seu valor deixa de ser abatido; a linha e seus comprovantes não aparecem no relatório impresso/PDF. O histórico segue visível na tela. Para obras concluídas sem pagamento, reabra antes de corrigir descontos.
- **Retirar comprovante errado** remove somente o arquivo do relatório, preservando o valor do desconto. O arquivo pode ser recuperado em **Comprovantes retirados**, usando **Restaurar comprovante**.
- **Imprimir / salvar PDF** atualiza a obra e aguarda as fotos carregarem. Todas as fotos válidas aparecem em uma grade única de comprovantes, com até quatro fotos por linha, altura máxima de 3,8 cm e proporção preservada. A referência de cada foto corresponde ao número do desconto no relatório, inclusive quando as fotos são de descontos diferentes.
- Notas que já estão em PDF permanecem como arquivos separados: baixe-as e envie junto com o PDF do relatório. Suas páginas não são convertidas em fotos pelo relatório.
