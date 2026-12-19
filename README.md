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

## Assistente do gestor

O botão **Supervisora IA** abre o chat do painel. O gestor pode consultar atrasos, abrir as cinco ocorrências seguintes, analisar um ticket, pedir um rascunho e assumir o acompanhamento interno após confirmação. A conversa usa a associação do cabeçalho e seu próprio filtro de canal. Filtros de pesquisa da tabela não limitam a lista do chat.

O modelo multilíngue MiniLM interpreta intenções de leitura. O servidor ordena as ocorrências e compõe respostas com os dados do painel. A análise usa sinais do histórico, sem armazenar falas integrais. O chat diferencia primeira resposta, retorno do cliente, follow-up com data explícita e casos a conferir. Uma fila comercial não comprova retorno vencido. O registro opcional `followUpDue` no importador recebe uma data ISO com fuso. Quando o Wit não informa canal, responsável ou tempo de espera, o chat registra essa limitação.

A contagem de atrasos usa os prazos configurados em cada associação e o horário da coleta. A ordenação considera prioridade, vencimento e duração da espera. A lista mantém a ordem durante a paginação por até dez minutos. A aba de transferências pode incluir ocorrências já fora da fila. Confira o horário antes de agir.

### Acesso e confirmação

- O arquivo privado de acessos continua controlando as empresas por `clients`. O campo opcional `channels` aceita uma lista de canais ou um objeto com listas por identificador de empresa. A ausência do campo mantém o acesso original a todos os canais da empresa. Com restrição, tickets sem canal ficam ocultos e os totais são recalculados. Use `chatDisabled: true` para desabilitar o chat de um usuário.
- Por padrão, usuários autenticados podem consultar. Defina `canFollow: true` apenas para gestores autorizados no arquivo privado ou informe os logins em `CHAT_MANAGERS`, separados por vírgulas. O valor explícito do perfil prevalece. Acesso temporário não permite assumir uma ocorrência.
- A proposta informa ticket, empresa e gestor. O botão de confirmação expira em dois minutos. A confirmação consulta novamente a última coleta válida sob transação, confere a ocorrência, a situação em aberto e as evidências. A base de cada empresa guarda o resultado em `supervision_events`. Acompanhamento interno não muda o responsável no Wit. Em caso de dúvida ou falha, consulte “Meus acompanhamentos”. A atualização depende do coletor, sem leitura síncrona do Wit.
- O chat não tem ferramenta para envio, transferência ou encerramento. O leitor da fila default tem regras próprias e independentes.

### Instalação do motor local

O serviço `assistente` usa CPU e rede interna sem portas públicas. A imagem baixa os arquivos de [Whisper base](https://huggingface.co/Systran/faster-whisper-base) e [MiniLM multilíngue](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2) nas revisões fixadas em `assistant/models.py`. O áudio de até 60 segundos é convertido no navegador e enviado ao servidor para transcrição somente em memória. Revise o texto antes de enviá-lo ao chat. Sem o serviço, as consultas básicas funcionam por regras e a voz fica indisponível.

No ambiente de desenvolvimento, use Python 3.12 e Node 24. Abra dois terminais na raiz do projeto.

```sh
cd assistant
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python models.py
.venv/bin/python engine.py
```

```sh
npm ci
npm test
ASSISTANT_ENGINE=http://127.0.0.1:8391 npm run dev
```

No servidor, inclua `compose.chat.yaml` depois dos arquivos Compose existentes. Confira os recursos disponíveis e a rede do painel com `docker compose config --quiet`. Faça backup das imagens, do proxy e dos arquivos alterados. Gere e valide o serviço de voz antes da troca do painel.

```sh
docker compose build assistente painel
docker compose up -d --no-deps --wait assistente
docker compose up -d --no-deps --wait painel
```

Aplique ao host correto as novas rotas e a política de microfone de `deploy/supervisora-mundiale.nginx.conf`. Verifique a sintaxe antes de recarregar o Nginx. Confirme resposta 401 sem sessão, saúde do painel e a lista de cada perfil. Use dados fictícios para validar confirmação, conflito e cancelamento. Para a captura de horários adicionais em `src/outcome.js`, atualize os leitores quando estiverem ociosos. O chat suporta leituras anteriores sem o horário exato do retorno. A prévia HTML estática não inclui o chat, que precisa do servidor.

Em caso de falha, restaure os arquivos do proxy e a imagem anterior do painel. Preserve os registros de acompanhamento. Consultas e propostas ficam apenas em memória durante a sessão. A implantação pode exigir novo login.
