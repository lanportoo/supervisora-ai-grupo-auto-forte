# Supervisora 0.7 · Visão geral

Abra Previa-07.html no navegador para testar com dados fictícios. A prévia é independente, funciona sem internet e não chama o Wit Desk.

## Para localizar quem ainda precisa de ajuda

1. Escolha Self ou Xpress. Confira o horário da coleta. Se houver aviso de atraso ou cobertura incompleta, verifique a página Coletas.
2. Use **Ver prioridades** para listar tickets urgentes e prioritários na seleção. O menu Triagem abre nesse recorte. **Todos** desfaz o recorte rápido.
3. Clique em **Fila default** para ver os casos sem responsável. Use o campo de busca pelo número do ticket, associação, fila ou pedido identificado. A busca não pesquisa o texto da conversa.
4. Em **Ver análise**, confira o histórico disponível, a resposta de um atendente, o desfecho e a situação registrada no Wit. Uma atribuição, a saída da fila ou o encerramento no sistema, por si só, não comprovam solução.
5. Consulte **Acompanhamento** para verificar saídas das últimas 24 horas e **Transferências** para revisar as tentativas registradas nas filas atuais e nessas saídas.

## Leitura dos números

O seletor de período filtra a data estimada de entrada dos tickets disponíveis, no horário de Brasília. Os indicadores usam esse período e a associação. Os demais filtros refinam a lista. Os totais podem se sobrepor. Por exemplo, um ticket da fila default pode estar também entre os casos sem resposta visível. Os alertas de urgência permanecem visíveis para a associação selecionada mesmo com filtros na lista.

A página Indicadores agrupa os pedidos da última coleta por conta, fila e assunto. O período de entrada não permite calcular, por si só, o volume histórico de atendimentos encerrados.

## Escopo da versão

A mudança é visual. Os coletores, o banco e as regras de transferência da versão 0.6 foram preservados. As mensagens automáticas seguem desativadas até haver conta exclusiva da Supervisora. O botão de atualização consulta os dados disponíveis e não inicia uma coleta ou transferência.

Para validar o projeto com Node.js 24, use `npm ci` e `npm test` na pasta supervisora com Chrome disponível. Para gerar a simulação, use `node scripts/preview.mjs ../Previa-07.html`.
