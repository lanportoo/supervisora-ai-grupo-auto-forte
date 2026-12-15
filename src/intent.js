// Só uma solicitação textual explícita do associado pode autorizar um encaminhamento.
// Não classificar respostas de menu do bot como texto do cliente.
const clean = (v) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const topics = [
  [
    'financeiro',
    /\b(?:boleto[s]?|fatura[s]?|codigo de barras|linha digitavel|setor financeiro|financeiro)\b/,
  ],
  [
    'assistencia-24h',
    /\b(?:guincho|pneu furado|pneu furou|pane seca|pane eletrica|assistencia 24h|preciso de reboque|preciso de chaveiro)\b/,
  ],
  ['indenizacao', /\bindenizacao\b/],
  ['rastreador', /\brastreador\b/],
  ['revistoria', /\b(?:revistoria|re vistoria)\b/],
  [
    'cancelamento',
    /\b(?:cancelamento|cancelar minha protecao|cancelar meu contrato|cancelar minha associacao)\b/,
  ],
  ['comercial', /\b(?:cotacao|nova associacao|quero me associar)\b/],
  ['sac/ouvidoria', /\b(?:reclamacao|ouvidoria)\b/],
  ['prestadores/oficina', /\b(?:oficina|conserto do carro)\b/],
  ['eventos', /\b(?:sinistro|colisao|furto|roubo|acidente)\b/],
]
const greeting =
  /^(?:oi+|ola|boa tarde|bom dia|boa noite|atendente|falar com atendente|atendimento humano|preciso de ajuda|alguem ai|aguardando|estou aguardando|por favor|tudo bem|oi bom dia|ola bom dia|ola boa tarde|oi boa tarde)$/
export function intent(history, t, now) {
  const hold = { kind: 'review' }
  if (
    t.queue !== 'default' ||
    !history.length ||
    !(t.since > 0) ||
    now - t.since >= 86400000 ||
    now < t.since
  )
    return hold
  let canAsk = history.length < 25,
    latest = 0,
    routeTime = 0
  const found = new Set()
  for (const m of history) {
    if (m.side === 'bot') {
      if (
        /(?:em que posso ajudar|que tipo de atendimento|como posso ajudar|como podemos ajudar|qual o motivo do contato|qual e a sua duvida)/.test(
          clean(m.text),
        )
      )
        canAsk = false
      continue
    }
    if (m.side !== 'cliente') {
      canAsk = false
      continue
    }
    const s = clean(m.text)
    if (!m.time || m.date || !s || m.audio || m.text.length >= 1200) return hold
    const at = Date.parse(
      new Date(now - 10800000).toISOString().slice(0, 10) +
        'T' +
        m.time +
        ':00-03:00',
    )
    if (!Number.isFinite(at) || at > now + 60000) return hold
    latest = at
    if (!greeting.test(s)) canAsk = false
    if (at < t.since - 3600000) continue
    if (
      /\b(?:nao|nem|errad[oa]|ja paguei|resolvi|resolvido|desconsidere|dispenso|engano|outro assunto|consegui|deu certo|ou|em vez de|reembolso|ressarcimento|cancelar o boleto|pode encerrar|deixa pra la|nao preciso|desisti|obrigad[oa]|recebi|procon|processo judicial|reclame aqui)\b/.test(
        s,
      )
    )
      return hold
    const hits = topics.filter(([, re]) => re.test(s))
    if (
      !hits.length &&
      found.size &&
      !greeting.test(s) &&
      !/^(?:\d+|pfv|aguardo|qual o prazo|alguem ai|me ajuda|ainda estou aguardando)$/.test(
        s,
      )
    )
      return hold
    if (
      /\b(?:pag[oa]|paguei|ja fiz|fiz o pagamento|recebido|resolvida|resolva|cobrado|duplicado|indevido|esquece|outro setor|trocar de assunto|mudou|transferencia de titularidade)\b/.test(
        s,
      )
    )
      return hold
    for (const [key] of hits) {
      found.add(key)
      routeTime = at
    }
    if (/\bcancelar\b/.test(s)) found.add('cancelamento')
  }
  if (found.size === 1 && routeTime && latest >= t.since - 3600000)
    return { kind: 'clear', target: [...found][0] }
  if (!found.size && canAsk && latest > 0 && now - latest < 3600000)
    return { kind: 'clarify' }
  return hold
}
export const question =
  'Olá! Sou a assistente virtual da equipe e estou à disposição. Como posso ajudar? Pode me dizer que tipo de atendimento você precisa?'
