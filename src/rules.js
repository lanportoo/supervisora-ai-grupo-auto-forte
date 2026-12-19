export const reasons = {
  emergency: [
    'Socorro sem resposta',
    'Acionar o plantão e confirmar a primeira resposta humana.',
  ],
  rating: [
    'Pedido preso na avaliação',
    'Conferir se há outro protocolo e recuperar o pedido sem exigir uma nota.',
  ],
  complaint: [
    'Risco de reclamação',
    'Solicitar retorno da supervisão e combinar prazo com o associado.',
  ],
  opening: [
    'Retido após a abertura',
    'Conferir a escala e retomar o pedido recebido fora do expediente.',
  ],
  transfer: [
    'Transferência sem resposta',
    'Cobrar o destino. Verificar o responsável antes de transferir de novo.',
  ],
  menu: [
    'Sem saída do menu',
    'Conferir o pedido e indicar a fila adequada ao supervisor.',
  ],
  waiting: [
    'Espera sem atendimento',
    'Verificar a fila e identificar um responsável disponível.',
  ],
  unverified: [
    'Encerrado sem confirmação',
    'Revisar a conclusão antes de contar como solucionado.',
  ],
}
const topics = [
  [
    /\b(guincho|socorro|pane|pneu (furou|furado)|furou (o |meu )?pneu|carro (parou|quebrou)|assistencia 24)/,
    'Socorro na via',
    'Assistência 24h',
  ],
  [/boleto|segunda via|2a via/, '2ª via de boleto', 'Financeiro'],
  [/indeniza|sinistro/, 'Indenização', 'Eventos'],
  [/revistoria|re vistoria|vistoria/, 'Revistoria', 'Vistoria'],
  [/endereco|cadastro/, 'Atualização cadastral', 'Relacionamento'],
  [/associar|cotacao|proteger meu|adesao/, 'Nova associação', 'Comercial'],
  [/parceir|oficina credenciada/, 'Parceria comercial', 'Parcerias'],
]
const norm = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
const short = (x, n = 64) =>
  typeof x === 'string' && x.trim() && x.length <= n && !/[\x00-\x1f]/.test(x)
function time(value, nullable = false) {
  if (nullable && !value) return null
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT.+(Z|[+-]\d\d:\d\d)$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    throw Error('horario')
  return Date.parse(value)
}
// Fronteira da coleta. Só os campos permitidos abaixo seguem para o banco.
export function sanitize(raw, now) {
  if (
    ![raw.ref, raw.operation, raw.queue, raw.channel].every((s) => short(s)) ||
    !/^[\w.-]+$/.test(raw.ref)
  )
    throw Error('identificador')
  if (
    !['pending', 'customer', 'answered', 'closed', 'resolved'].includes(
      raw.state,
    )
  )
    throw Error('estado')
  const opened = time(raw.opened),
    changed = time(raw.changed)
  if (opened > changed || changed > now + 60000) throw Error('horario')
  const pending = time(raw.pending, true),
    transferred = time(raw.transferred, true),
    answered = time(raw.answered, true),
    opens = time(raw.opens, true)
  for (const x of [pending, transferred, answered])
    if (x !== null && (x < opened || x > changed)) throw Error('ordem')
  if (
    (raw.state === 'pending' && pending === null) ||
    (raw.state === 'answered' && answered === null)
  )
    throw Error('pendencia')
  if (raw.state === 'resolved' && raw.confirmed !== true) throw Error('solucao')
  if (
    raw.score != null &&
    (!Number.isInteger(raw.score) || raw.score < 0 || raw.score > 10)
  )
    throw Error('nota')
  const msg = norm(raw.text || '')
  const hits = topics.filter(([pattern]) => pattern.test(msg))
  let [, task, target] = hits[0] || [null, 'Revisar intenção', 'Triagem']
  const urgent =
    target === 'Assistência 24h' &&
    !/nao (quero|preciso)|ja (foi|resolveu)|ontem|dispenso/.test(msg)
  if (hits.length > 1 || (target === 'Assistência 24h' && !urgent)) {
    task = 'Revisar contexto'
    target = 'Triagem'
  }
  const queue = raw.queue.trim()
  return {
    ref: raw.ref,
    operation: raw.operation,
    channel: raw.channel,
    ...(raw.followUpDue ? { followUpDue: time(raw.followUpDue) } : {}),
    queue,
    opened,
    changed,
    pending,
    transferred,
    answered,
    opens,
    state: raw.state,
    task,
    target,
    urgent,
    score: raw.score ?? null,
    menu: raw.menu === true || norm(queue) === 'default',
    newRequest: raw.newRequest === true,
    complaint: /reclame aqui|reclamacao|procon|vou reclamar/.test(msg),
  }
}
export function classify(c, client, now) {
  const min = (x) =>
    x == null ? null : Math.max(0, Math.floor((now - x) / 60000))
  const active = c.state === 'pending'
  const inTransfer =
    active &&
    c.transferred != null &&
    (c.answered == null || c.answered < c.transferred)
  const wait = active ? min(c.pending) : null
  const after = inTransfer ? min(c.transferred) : null
  let reason = null
  if (active) {
    if (c.urgent) reason = 'emergency'
    else if (c.newRequest) reason = 'rating'
    else if (c.complaint) reason = 'complaint'
    else if (after !== null && after >= client.transferMinutes)
      reason = 'transfer'
    else if (c.opens !== null && now >= c.opens && !inTransfer)
      reason = 'opening'
    else if (c.menu) reason = 'menu'
    else if (c.opens === null && wait >= client.queueMinutes) reason = 'waiting'
  } else if (c.state === 'closed') reason = 'unverified'
  const priority = !reason
    ? null
    : reason === 'emergency'
      ? 0
      : reason === 'unverified'
        ? 3
        : ['rating', 'complaint', 'opening', 'transfer'].includes(reason) ||
            wait >= 60
          ? 1
          : 2
  return {
    ...c,
    wait,
    after,
    reason,
    priority,
    title: reasons[reason]?.[0],
    action: reasons[reason]?.[1],
  }
}
