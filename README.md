# Supervisora AI Grupo Auto Forte

![Supervisora AI do Grupo Auto Forte](public/supervisora-social.png)

[Entrar no painel](https://supervisora.grupoautoforte.com/) · Versão 0.9

A Supervisora acompanha as filas da Self e da Xpress na Mundiale. O painel diferencia a resposta de um atendente, o encerramento no Wit e a confirmação de solução pelo associado. Consulte o [guia da Visão Geral](VISAO-07.md) para interpretar os indicadores.

Cada associação tem um coletor e uma base PostgreSQL próprios na VPS. A conta de cada usuário define quais associações aparecem no painel.

## Desenvolvimento

Requer Node.js 24. Use `npm ci` e `npm test` para instalar e testar. Os testes de navegador precisam do Chrome ou do Chromium do Playwright. O comando `npm run dev` carrega dados fictícios e escuta apenas em localhost. Para simular a interface operacional completa, execute `node scripts/preview.mjs Previa-Supervisora-AI.html`.

## Acessos

A tela de login inicia uma sessão de oito horas. O servidor invalida a sessão ao sair e no reinício do painel. As sessões ficam em memória e exigem uma única instância do painel. A lista de associações permitidas vem do arquivo privado montado na VPS. O proxy HTTPS não aceita autenticação Basic externa. Preserve a filtragem dos cabeçalhos e a restrição de acesso à porta local no exemplo do Nginx.

Para uma instalação nova, gere a configuração de acesso com `node src/init.js` somente em um diretório privado. As credenciais iniciais geradas ficam no arquivo de acesso do servidor, fora do repositório. As contas individuais com hash usam scrypt, salt aleatório de 16 bytes em hexadecimal e resultado de 32 bytes em hexadecimal. Os parâmetros constam de src/session-auth.js. Mantenha o arquivo com permissões restritas e recrie apenas o painel ao trocar as credenciais.

## Operação

Não execute os coletores contra contas reais em desenvolvimento. O arquivo compose.vps.yaml corresponde ao ambiente de produção, com transferência habilitada em condições restritas. Os adaptadores exigem configuração por associação e sessão válida. As mensagens aos associados permanecem desativadas. A pasta deploy contém o modelo do endereço definitivo e pressupõe certificado TLS válido.

Não adicione dados reais, históricos, arquivos privados, perfis de navegador, credenciais, certificados ou relatórios de produção ao Git.

## Identidade e acesso temporário

O endereço oficial é https://supervisora.grupoautoforte.com/. A tela de entrada e os recursos de marca são públicos. A API do painel requer login. O navegador recebe título, descrição, URL canônica, ícones e uma imagem estática para compartilhamento. A página pública de entrada e as imagens de marca permitem indexação. O painel autenticado, a API e os links com parâmetros enviam `noindex`. Para gerar a capa de compartilhamento, execute `node scripts/social.mjs` com o Chromium do Playwright instalado ou defina `CHROME_PATH` com o caminho do Chrome.

O atalho opcional do Mac solicita uma autorização de uso único com a senha individual guardada no Chaves. Ela expira em dois minutos ou após três erros. O código curto exige a autorização e uma data de validade configurada no arquivo privado. O login normal continua exigindo a senha principal. Para revogar os acessos temporários, remova o campo temporary da conta e recrie o serviço painel. Os atalhos locais e as credenciais não integram o repositório.

## Fila default e retorno ao supervisor

Quando a coluna de fila contém um aviso “Transferido para…”, o coletor separa o nome da fila, descarta o destinatário e valida o nome e as contagens contra o resumo. Uma transferência indicada pelo Wit impede novo encaminhamento naquele ciclo. Um formato desconhecido interrompe a conciliação e preserva a última leitura válida. O painel mostra a hora dessa leitura e o motivo da falha.

A aba Transferências acompanha as tentativas da Supervisora enquanto o ticket estiver na fila e por até 24 horas após a saída observada. Atribuição, resposta humana e solução são verificações separadas. Uma resposta no mesmo minuto da tentativa exige conferência. A espera sem resposta visível ganha prioridade depois do limite de cada associação em `config/clientes.json`.

O leitor prepara apenas rascunhos de primeiro atendimento. O histórico precisa ser recente, sem contato humano prévio e sem indicação de transferência. O sistema sugere uma pergunta para uma saudação sem pedido definido ou uma confirmação de recebimento quando o pedido está claro e falta vaga. A conta de monitoramento não inicia atendimento. O envio depende de um usuário de atendimento exclusivo, uma sessão separada e validação do fluxo de atendimento no Wit.
