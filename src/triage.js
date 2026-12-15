// Exemplos sintéticos. O classificador não aprende com mensagens de produção.
const intents = {
  socorro: [
    'Assistência na estrada',
    ['assistencia-24h'],
    'Verificar agora a localização e se o socorro já foi acionado.',
    'guincho|chaveiro|trancado fora do carro|pneu estourou|pneu murcho|bateria descarregou|aguardando o guincho|guincho ainda não chegou|guinxo|meu carro não quer pegar|carro quebrado|estou com o veículo quebrado|preciso de reboque|pneu furado|pneu furou|furou o pneu|trocar pneu|carro quebrou|pane seca|pane elétrica|carro não liga|estou parado na estrada|preciso de socorro|bateria arriou|assistência 24h|carro parou na rodovia|motor fundiu',
  ],
  boleto: [
    'Boleto ou segunda via',
    ['financeiro'],
    'Conferir vencimento e disponibilidade da segunda via.',
    'boleto|boletos|segunda via|2 via|boleto deste mês|código de barras|linha digitável|fatura|enviar boleto atualizado|segunda via para pagar',
  ],
  financeiro: [
    'Assunto financeiro',
    ['financeiro'],
    'Conferir se o pedido é de pagamento, baixa ou outro assunto financeiro.',
    'financeiro|mensalidade|pix para pagamento|quero pagar|baixa do pagamento|comprovante de pagamento',
  ],
  consultor: [
    'Suporte ao consultor',
    ['sou-consultor'],
    'Conferir a demanda do consultor.',
    'sou consultor|atendimento para consultor|sou consultora',
  ],
  parceiro: [
    'Parcerias',
    ['parcerias'],
    'Verificar com a equipe quem atende propostas de parceria.',
    'parcerias|parceria|quero ser parceiro',
  ],
  acompanhamento: [
    'Acompanhamento de sinistro',
    ['eventos'],
    'Consultar o protocolo existente e a etapa atual do evento.',
    'andamento do sinistro|status do sinistro|acompanhar sinistro|prazo do sinistro|situação do sinistro',
  ],
  acordo: [
    'Cobrança ou negociação',
    ['cobranca', 'financeiro'],
    'Conferir débitos e opções de negociação.',
    'negociar dívida|parcela em atraso|cobrança indevida|cobrança duplicada|renegociar|quero um acordo|parcelar débito|paguei duas vezes|mensalidade atrasada',
  ],
  vistoria: [
    'Revistoria',
    ['revistoria'],
    'Verificar a pendência e o formato de revistoria aceito.',
    'revistoria|re vistoria|revistoria por vídeo|refazer vistoria|fotos da vistoria|nova vistoria|link da revistoria|vistoria por foto',
  ],
  rastreador: [
    'Rastreador',
    ['rastreador'],
    'Conferir instalação, retirada ou falha do dispositivo.',
    'rastreador|rastrear meu carro|instalar rastreador|retirar rastreador|rastreamento|agendar instalação do rastreador',
  ],
  indenizacao: [
    'Indenização',
    ['indenizacao', 'eventos'],
    'Consultar a etapa do processo e as pendências.',
    'indenização|indenizacao integral|pagamento da indenização|ressarcimento|perda total|receber indenização|reembolso',
  ],
  acidente: [
    'Acidente, roubo ou sinistro',
    ['abertura-de-eventos-e-sinistros', 'eventos'],
    'Confirmar se o evento está em andamento e verificar a abertura do protocolo.',
    'abrir sinistro|sinistro|bati o carro|colisão|sofri acidente|bateram no meu carro|roubaram meu carro|carro roubado|fui roubado|roubo|furto|veículo furtado|abertura de evento|acidente agora',
  ],
  vidro: [
    'Dano aos vidros',
    ['abertura-de-vidros', 'eventos'],
    'Confirmar o vidro danificado e a abertura da solicitação.',
    'vidro quebrou|vidros|para brisa trincado|parabrisa|trocar vidro|vidro quebrado',
  ],
  cancelar: [
    'Cancelamento',
    ['cancelamento'],
    'Confirmar o que o associado deseja cancelar antes de qualquer alteração.',
    'cancelar proteção|cancelar contrato|cancelamento|sair da associação|cancelar meu plano|cancelar associação|cancelar',
  ],
  comercial: [
    'Nova associação ou cotação',
    ['comercial'],
    'Confirmar interesse em adesão ou cotação.',
    'cotação|adesão|nova associação|associar meu carro|fazer orçamento|contratar proteção|quero ser associado|valor do plano',
  ],
  oficina: [
    'Oficina ou reparo',
    ['prestadores/oficina', 'eventos'],
    'Consultar a oficina responsável e a previsão de reparo.',
    'oficina|conserto do carro|prazo do reparo|liberação do reparo|carro na oficina|autorização de conserto',
  ],
  reclamacao: [
    'Reclamação',
    ['sac/ouvidoria'],
    'Revisar o histórico e identificar o responsável pelo retorno.',
    'ouvidoria|abrir reclamação|reclame aqui|reclamar do atendimento|procon|fazer reclamação',
  ],
  humano: [
    'Atendimento humano',
    ['call-center'],
    'Confirmar o assunto com o associado.',
    'atendente|pessoa de verdade|falar com humano|falar com uma pessoa|atendimento humano|falar com alguém',
  ],
}
const clean = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const stop = new Set(
  'quero preciso da de do meu minha me mim um uma os as das dos que com por favor voce pode queria tenho nao para pelo pela enviar manda mande mandar estou ola bom boa dia tarde noite obrigado obrigada gente aqui agora falar sobre saber esta tem'.split(
    ' ',
  ),
)
function features(s) {
  const f = new Set()
  for (const word of clean(s).split(' ')) {
    if (stop.has(word) || word.length < 2) continue
    f.add('w:' + word)
    const padded = '^' + word + '$'
    for (let i = 0; i < padded.length - 2; i++) f.add(padded.slice(i, i + 3))
  }
  return f
}
const docs = [],
  df = new Map()
for (const [id, spec] of Object.entries(intents))
  for (const phrase of spec[3].split('|')) {
    const terms = features(phrase)
    docs.push({ id, terms })
    for (const t of terms) df.set(t, (df.get(t) || 0) + 1)
  }
function vector(terms) {
  const v = new Map()
  for (const t of terms)
    v.set(
      t,
      (t.startsWith('w:') ? 1.6 : 1) *
        (1 + Math.log((docs.length + 1) / (1 + (df.get(t) || 0)))),
    )
  const norm = Math.hypot(...v.values()) || 1
  for (const [t, w] of v) v.set(t, w / norm)
  return v
}
for (const d of docs) d.v = vector(d.terms)
function predict(s) {
  const q = vector(features(s))
  const neighbors = docs
    .map(({ id, v }) => {
      let score = 0
      for (const [t, w] of v) score += w * (q.get(t) || 0)
      return { id, score }
    })
    .sort((a, b) => b.score - a.score)
  const votes = new Map()
  for (const { id, score } of neighbors.slice(0, 5))
    votes.set(id, (votes.get(id) || 0) + score ** 3)
  const [first, second] = [...votes].sort((a, b) => b[1] - a[1])
  if (neighbors[0].score < 0.36 || first[1] < 1.65 * (second?.[1] || 0))
    return null
  return first[0]
}
const sensitive = /\b(cpf|cnpj|placa|telefone|celular|email)\b/g
const conflict =
  /\b(nao (?:quero|preciso|pedi|e|desejo|solicitei)|sem necessidade|ja (?:resolvi|resolveu|foi resolvido|chegou|fui atendid[oa])|resolvido|desconsider[ae]|engano)\b/
// Frases curtas comuns no WhatsApp não devem apagar um pedido anterior.
// Nunca atravessar um encerramento, pesquisa, intervenção humana ou negativa.
const followUp =
  /^(?:oi+|ola|bom dia|boa tarde|boa noite|sim|ok|obrigad[oa]|por favor|pfv|pf|urgente|urgencia|preciso de ajuda|preciso de ajuda urgente|socorro por favor|to aguardando|ainda estou aguardando|aguardando|estou aguardando|aguardo|alguem ai|algum retorno|cad[eê] voces|estou esperando|ninguem responde|ninguem me responde|me ajuda|me ajude|pode me ajudar|me responde|tem alguem ai|associado|associados|sou associado|menu|voltar ao menu|voltar|outros|outro assunto|falar com atendente|atendente|atendimento humano|quero falar com um atendente|falar com um atendente|falar com alguem)$/
const urgentFollow =
  /^(?:urgente|urgencia|preciso de ajuda urgente|socorro por favor)$/
const negated =
  /\b(nao (?:vou precisar|preciso mais|necessito|era|estou precisando)|nao quero mais|ja (?:deu certo|me atenderam|fui atendido|consegui|veio|passou|estou em casa)|nao precisa|pode encerrar|foi engano|tudo certo|problema resolvido|nao quero acionar|deu certo|deixa pra la)\b/
const anchors = [
  [
    'boleto',
    /\b(?:boletos?|bolleto|boletooo|fatura|linha digitavel|cod(?:igo)? (?:de )?barras|segunda via|2a? via)\b/,
  ],
  [
    'vistoria',
    /\b(?:re ?vistoria|refazer (?:a )?vistoria|vistoria (?:por|em) (?:foto|video))\b/,
  ],
  [
    'socorro',
    /\b(?:guincho|guinxo|reboque|socorro|pneu (?:estourou|murcho|furou|furado)|furou (?:o )?(?:meu )?pneu|pane(?: seca| eletrica)?|sem combustivel|no acostamento|bateria (?:arriou|descarregou)|carro (?:quebrou|nao (?:pega|liga))|parad[oa] na (?:estrada|rodovia)|chaveiro|preciso de assistencia 24 ?h)\b/,
  ],
  [
    'acidente',
    /\b(?:bati (?:o )?(?:meu )?carro|bateram no meu carro|sofri (?:um )?acidente|(?:carro|veiculo|moto) (?:foi )?(?:roubad[oa]|furtad[oa])|fui roubad[oa])\b/,
  ],
  ['rastreador', /\b(?:rastreador|rastreamento)\b/],
  ['indenizacao', /\b(?:indenizacao|ressarcimento|perda total)\b/],
  [
    'cancelar',
    /\bcancel(?:ar|amento) (?:d[ao] )?(?:meu |minha )?(?:protecao|associacao|contrato|plano|seguro)\b/,
  ],
  ['vidro', /\b(?:para ?brisa|vidro (?:quebrou|trincou|quebrado))\b/],
  [
    'comercial',
    /\b(?:cotacao|quero (?:me )?associar|nova associacao|contratar (?:a )?protecao)\b/,
  ],
  [
    'humano',
    /\b(?:falar com (?:um |uma )?(?:atendente|pessoa|humano)|atendimento humano)\b/,
  ],
]
function context(messages) {
  let fallback = null,
    skipped = false,
    urgent = false
  for (let i = messages.length - 1, n = 0; i >= 0 && n < 6; i--) {
    const m = messages[i]
    if (m.side === 'outro' || m.side === 'agent') break
    if (m.side !== 'cliente') continue
    n++
    const s = clean(m.text)
    if (m.audio || (!s && m.text?.trim() === ''))
      return [null, 'Mídia ou conteúdo sem texto', false, urgent]
    if (
      !s ||
      /^\d+$/.test(s) ||
      followUp.test(s) ||
      /^[a-z]{3}\d[a-z0-9]\d{2}$/.test(s)
    ) {
      if (!fallback && /atendente|humano|falar com alguem|socorro/.test(s))
        fallback = m
      if (urgentFollow.test(s)) urgent = true
      skipped = true
      continue
    }
    if (
      /\b(?:minuta|cartorio|modelo de documento)\b/.test(s) &&
      !/\b(?:socorro|guincho|acidente|furtado|roubado|colisao)\b/.test(s)
    )
      return [null, 'Conferir documento ou minuta solicitada', false, false]
    const [id, reason] = identify([m])
    if (
      !id &&
      reason === 'Mais de um assunto possível' &&
      /\b(?:fui roubad[oa]|(?:carro|moto|veiculo) (?:foi )?(?:furtad[oa]|roubad[oa])|acabei de (?:bater|sofrer)|estou no acostamento|preciso de guincho agora)\b/.test(
        s,
      )
    )
      return [null, 'Possível emergência com mais de um assunto', false, true]
    return [
      id,
      reason,
      skipped && !!id,
      urgent && !id && reason === 'Assunto incerto',
    ]
  }
  const [id, reason] = identify(fallback ? [fallback] : [])
  return [id, reason, false, urgent]
}

function identify(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.side !== 'cliente') continue
    if (m.audio || !m.text?.trim()) return [null, 'Mídia ou conteúdo sem texto']
    const s = clean(m.text.slice(0, 1200)).replace(sensitive, '')
    if (
      !s ||
      /^\d+$/.test(s) ||
      /^(oi|ola|bom dia|boa tarde|boa noite|sim|ok|aguardando|estou aguardando|alguem ai|aguardo|obrigad[oa])$/.test(
        s,
      )
    )
      continue
    if (
      /cancel\w* .*(boleto|guincho|vistoria|chamado|servico|agendamento)/.test(
        s,
      )
    )
      return [null, 'Confirmar o objeto do cancelamento']
    if (
      /^(sou (um |uma )?associad[oa]s?|associad[oa]s?|ja sou (um |uma )?associad[oa]s?)$/.test(
        s,
      )
    )
      return [null, 'Menu de associados sem pedido específico']
    if (
      /\b(?:segunda via|2a? via)\b/.test(s) &&
      /\b(?:cartao|carteirinha|contrato|apolice|documento|termo|cnh)\b/.test(s)
    )
      return [null, 'Confirmar documento solicitado']
    if (negated.test(s) || conflict.test(s) || s === 'nao')
      return [null, 'Possível negativa ou mudança de pedido']
    if (
      /\b(guincho|socorro|reboque)\b/.test(s) &&
      /\b(nao chegou|nao veio|nao apareceu|nunca chegou|ninguem chegou)\b/.test(
        s,
      )
    )
      return ['socorro', null]
    if (
      /\b(sinistro|evento)\b/.test(s) &&
      /\b(status|prazo|andamento|situacao|acompanhar)\b/.test(s)
    )
      return ['acompanhamento', null]
    if (
      /\b(boleto|mensalidade|parcela)\b/.test(s) &&
      /\b(ja paguei|cobran(ca|do) (indevida|duplicada)|em duplicidade|paguei duas vezes)\b/.test(
        s,
      )
    )
      return ['acordo', null]
    const topics = new Set()
    for (const part of s.split(/\b(?:e|tambem|ou|mas)\b/)) {
      const id = predict(part)
      if (id) topics.add(id)
    }
    if (topics.size > 1) topics.delete('humano')
    if (topics.size > 1) return [null, 'Mais de um assunto possível']
    const hints = anchors.filter(([, re]) => re.test(s)).map(([key]) => key)
    if (hints.length > 1 && hints.includes('humano'))
      hints.splice(hints.indexOf('humano'), 1)
    if (hints.length > 1) return [null, 'Mais de um assunto possível']
    const id = hints[0] || predict(s)
    if (
      id === 'socorro' &&
      !/\b(?:guincho|guinxo|socorro|reboque|chaveiro|pneu|pane|bateria|motor|assistencia|rodovia|estrada|acostamento|trancado|quebrad[oa]|carro|veiculo|moto|parad[oa])\b/.test(
        s,
      )
    )
      return [null, 'Assunto incerto']
    if (
      id === 'socorro' &&
      /\b(amanha|simulacao|futuramente|agendar|ja chegou|ja fui|cancelado|ja atenderam|sem precisar|nao acionar|como funciona|qual (?:o )?telefone|tem direito|saber se cobre|nao necessito|ja passou|nao estou precisando|nao estou mais)\b/.test(
        s,
      )
    )
      return [null, 'Conferir se há necessidade de socorro atual']
    if (!id) return [null, 'Assunto incerto']
    if (id === 'vidro' && !/vidr|brisa/.test(s))
      return [null, 'Confirmar tipo de dano']
    if (
      id === 'acidente' &&
      /\b(antigo|passado|mes passado|anterior|cobertura|seguro cobre)\b/.test(s)
    )
      return [null, 'Verificar contexto do sinistro']
    if (
      id === 'socorro' &&
      /\b(ontem|semana passada|passado|chegou|reembolso|anterior|resolvi|cobertura|direito|limite|quantos|cancelar|valor|preco|custa)\b/.test(
        s,
      )
    )
      return [null, 'Conferir se há necessidade de socorro atual']
    return [id, null]
  }
  return [null, 'Sem pedido textual identificável']
}
export function triage(ticket, queues, history, now = Date.now()) {
  const messages = history.slice(-25)
  const boundary = messages.findLastIndex(
    (m) =>
      m.side === 'bot' &&
      /avaliar|avalie|avaliacao|pesquisa de satisfacao/.test(clean(m.text)),
  )
  const [id, reason, earlier, urgentText] = context(
    messages.slice(boundary + 1),
  )
  const [task, targets, step] = intents[id] || [
    'Pedido a confirmar',
    [],
    'Revisar o histórico antes de propor um setor.',
  ]
  const target =
    targets.find((q) => queues.some((row) => row.queue === q)) || null
  const signs = []
  const old = ticket.seconds >= 86400
  const late = ticket.seconds >= 1800 && !old
  const bot = messages.map((m) => (m.side === 'bot' ? clean(m.text) : ''))
  const clientAfter = (i) =>
    messages
      .slice(i + 1)
      .some((m) => m.side === 'cliente' && /[a-z]{3}/.test(clean(m.text)))
  const survey = bot.some(
    (s, i) =>
      /\b(avaliar|avalie|avaliacao|nota de 0|pesquisa de satisfacao)\b/.test(
        s,
      ) && clientAfter(i),
  )
  const menus = messages.filter(
    (m, i) =>
      m.side === 'bot' &&
      (m.menu ||
        /escolha uma opcao|digite uma opcao|menu inicial/.test(bot[i])),
  ).length
  const transfer = bot.some((s) =>
    /direcionamos|transferindo|encaminhamos|transferido|em breve voce sera atendido/.test(
      s,
    ),
  )
  const outside = bot.some((s) =>
    /fora (do|de|do nosso) horario|horario de atendimento encerrado/.test(s),
  )
  const complaint = messages.some(
    (m) =>
      m.side === 'cliente' &&
      /reclame aqui|procon|ninguem (me )?responde|vou reclamar/.test(
        clean(m.text),
      ),
  )
  if (earlier) signs.push('Pedido em mensagem anterior do associado')
  if (urgentText) signs.push('Verificar urgência no relato')
  if (reason) signs.push(reason)
  if (ticket.queue === 'default') signs.push('Fila default')
  if (survey) signs.push('Nova mensagem após pedido de avaliação')
  if (menus > 1) signs.push('Menu repetido pelo robô')
  if (transfer) signs.push('Robô anunciou encaminhamento')
  if (outside) signs.push('Aviso de fora do horário')
  if (complaint) signs.push('Possível insatisfação')
  if (id && !target) signs.push('Sem setor correspondente nesta operação')
  if (target && target !== ticket.queue && ticket.queue !== 'default')
    signs.push('Conferir direcionamento')
  if (old) signs.push('Registro com 24h ou mais')
  else if (late) signs.push('Espera de 30 min ou mais')
  const urgent = id === 'socorro' || id === 'acidente' || urgentText
  const priority = old
    ? 3
    : urgent
      ? 0
      : late ||
          complaint ||
          survey ||
          menus > 1 ||
          ticket.queue === 'default' ||
          (id && target !== ticket.queue)
        ? 1
        : id
          ? 2
          : 3
  const issue = survey
    ? 'Conferir se a pesquisa reteve o novo pedido.'
    : menus > 1
      ? 'Verificar se o associado conseguiu avançar no menu.'
      : outside
        ? 'Verificar se a conversa foi retomada na abertura do setor.'
        : target && target !== ticket.queue && ticket.queue !== 'default'
          ? 'O pedido provável aponta para outro setor. Verificar se a fila atual atende esse assunto.'
          : ticket.queue === 'default'
            ? 'O ticket está na fila geral. Confirmar se faltou selecionar um setor.'
            : transfer
              ? 'O robô anunciou o encaminhamento. Verificar se um agente assumiu o caso.'
              : 'O trecho disponível não permite atribuir a espera ao robô.'
  let action = old
    ? 'Conferir se ainda há pendência e se houve retorno por outro canal. ' +
      step
    : step
  if (urgentText && !old)
    action =
      'Confirmar imediatamente a natureza do pedido urgente com o associado.'
  if (id && !target) action += ' Solicitar validação da supervisão.'
  if (outside && !old && id === 'boleto')
    action += ' Conferir a retomada no início do expediente das 08h.'
  return {
    model: 'pt-04',
    at: now,
    task,
    target,
    priority,
    signs,
    issue,
    action,
    identified: !!id,
  }
}
