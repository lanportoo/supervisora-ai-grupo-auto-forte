# Supervisora AI · Visão geral

Use `node scripts/preview.mjs Previa-Supervisora-AI.html` para gerar uma simulação local. Abra o arquivo no navegador para testar com dados fictícios sem consultar a Mundiale.

## Quem precisa de atenção

1. Escolha a associação e confira o horário da coleta. Se houver atraso ou cobertura incompleta, consulte **Coletas**.
2. Toque em **Prioridades** para ver primeiro as urgências e depois os pedidos prioritários. Os alertas também incluem saídas recentes e permanecem visíveis quando há filtros.
3. Abra **Fila default** para ver quantos pedidos precisam de revisão e quantos aguardam agente. Em **Filtros**, escolha o período de entrada, a fila, o desfecho, a situação ou a prioridade. A busca aceita número de ticket, associação, fila e pedido.
4. Toque no ticket para ver a próxima ação, resposta humana, desfecho, situação no Wit e sinais que sustentaram a análise.
5. Consulte **Acompanhamento** para as saídas das últimas 24 horas. Use **Transferências** para revisar as tentativas registradas nas filas e nessas saídas.

## Leitura dos indicadores

Os indicadores consideram a associação e o período de entrada selecionados. Os totais podem se sobrepor. A espera é medida na coleta. A entrada na fila é estimada e pode ser posterior à abertura do ticket.

- **Sem resposta** indica ausência de resposta humana no trecho analisado. Uma leitura insuficiente fica sem verificação.
- **Respondidos** exige mensagem de um atendente após a entrada na fila.
- **Resolvidos** exige confirmação do associado. Encerramento no Wit e solução informada pela equipe são sinais distintos.
- **Indicadores** resume os pedidos da última coleta por conta e setor. A quantidade atual não mede o volume histórico encerrado.

## Fila default

A Supervisora transfere um pedido inequívoco na default quando a auditoria recente confirma o ticket aberto e atribuído à fila. O agente deve estar online, ter vaga e pertencer ao setor correto da mesma operação. A seleção considera a carga de trabalho e percorre as páginas da equipe. Pedido incerto, histórico insuficiente ou ausência de vaga impedem a ação automática.

O registro do envio evita uma segunda tentativa. O painel distingue envio, chegada à fila de destino e atribuição observada. Confira o Wit quando o retorno for inconclusivo. Registros históricos anteriores podem ter considerado a mudança de fila como atribuição.

Mensagens automáticas permanecem desativadas até a validação de uma conta exclusiva. Atualizar o painel consulta o banco e não dispara uma coleta ou transferência.
