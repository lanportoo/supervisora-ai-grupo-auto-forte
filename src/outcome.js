// Conclusões padronizadas. Nunca persistir falas, nomes ou o conteúdo das etiquetas.
const normalize = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\da-z]+/g, ' ')
    .trim()
const negative =
  /\b(nao (?:foi |esta |deu |consegui |funcionou |esta sendo |foi tudo |ta |me |ficou )?(?:resolvid[oa]|resolv\w*|atendid[oa]|atenderam|recebi|certo|funcionou|chegou|veio)|sem (?:solucao|resposta|retorno|atendimento)|continuo (?:sem|aguardando)|ainda (?:nao|aguardando|estou esperando|preciso)|ninguem (?:me )?(?:atendeu|respondeu)|problema (?:continua|persiste))\b/
const confirmed =
  /^(?:(?:sim|ok|obrigad[oa]|muito obrigad[oa]|agora|pronto|ja|foi|esta|tudo|problema|caso|meu problema|aqui|deu tudo certo e) )*(?:resolvid[oa]|resolveu|resolvi|consegui resolver|resolveram|deu (?:tudo )?certo|foi solucionado|solucionado|funcionou)(?: (?:aqui|agora|sim|obrigad[oa]|muito obrigad[oa]|valeu|tudo|ja|agradeco|por aqui|meu problema|pelo atendimento))*$/
const neutral =
  /^(?:ok|sim|obrigad[oa]|muito obrigad[oa]|agradeco|valeu|bom dia|boa tarde|boa noite|ola|oi|\d{1,2})$/
const closedClaim =
  /^(?:pronto |informamos que |seu |sua |o |a )*(?:problema |solicitacao |atendimento |situacao |servico )?(?:ja |foi |esta )*(?:resolvid[oa]|concluid[oa]|solucionad[oa])(?: com sucesso)?$/
const localDay = (ms) => new Date(ms - 10800000).toISOString().slice(0, 10)
export function currentHistory(history, t, at = Date.now()) {
  const opened = t.audit?.opened
  const from = localDay(Math.min(at, Math.max(t.since || 0, opened || 0)))
  const today = localDay(at)
  return history.filter((m) => {
    if (m.side === 'interno') return false
    if (!m.date) return true
    const stamp = m.date.split('/').reverse().join('-')
    return stamp >= from && stamp <= today
  })
}
export function assess(history, at = Date.now(), since = null) {
  let priorAgent = false,
    unidentified = false
  let answer = null,
    answerAt = null,
    customer = null,
    customerAt = null,
    state = 'unknown',
    reason = 'none',
    seen = false,
    after = false,
    asked = false,
    masked = false
  for (const m of history) {
    const s = normalize(m.text)
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.time) ? m.time : null
    const stamp =
      time && since
        ? Date.parse(
            (m.date ? m.date.split('/').reverse().join('-') : localDay(at)) +
              'T' +
              time +
              ':00-03:00',
          )
        : null
    const earlier = !!stamp && stamp + 59999 < since
    if (m.side === 'outro' && (s || m.audio) && !earlier) unidentified = true
    if (m.side === 'bot') {
      if (
        /avalie|pesquisa de satisfacao|avaliar (?:o |nosso )?atendimento|de 0 a 10/.test(
          s,
        )
      )
        asked = true
      continue
    }
    if (m.side === 'agent') {
      if (!s && !m.audio) continue
      if (earlier) {
        priorAgent = true
        continue
      }
      seen = true
      answer = time
      answerAt = Number.isFinite(stamp) ? stamp : null
      after = false
      if (
        closedClaim.test(s) &&
        !negative.test(s) &&
        !/[?]/.test(m.text) &&
        state !== 'confirmed'
      ) {
        state = 'reported'
        reason = 'agent'
      }
      continue
    }
    if (m.side !== 'cliente') continue
    if (earlier) continue
    customer = time
    customerAt = Number.isFinite(stamp) ? stamp : null
    if (negative.test(s)) {
      if (state === 'confirmed' || asked) {
        seen = false
        answer = null
      }
      after = seen
      state = 'pending'
      reason = 'negative'
      asked = false
      continue
    }
    if (!m.audio && !/[?]/.test(m.text) && confirmed.test(s)) {
      state = 'confirmed'
      reason = 'customer'
      after = false
      asked = false
      continue
    }
    if (!m.audio && neutral.test(s)) continue
    if (!m.audio && !s && m.text?.trim()) continue
    const prior = state === 'confirmed' || state === 'reported' || asked
    if (prior) {
      seen = false
      answer = null
    }
    after = seen
    if (prior || m.audio || !s || state !== 'pending') {
      state = 'unknown'
      reason = prior ? 'return' : m.audio || !s ? 'media' : 'none'
    }
    if (m.audio || !s) masked = true
    asked = false
  }
  if (
    !history.some(
      (m) => m.side === 'cliente' || m.side === 'agent' || m.side === 'bot',
    )
  )
    reason = 'unread'
  return {
    at,
    seen,
    answer,
    answerAt: seen ? answerAt : null,
    customer,
    customerAt,
    state,
    reason,
    after,
    masked,
    priorAgent,
    unidentified,
  }
}
export function decision(t) {
  const a = t.audit,
    latest = (t.leftAt && a?.evidence) || t.analysis?.evidence
  const e =
    (t.retry && !a?.evidence) || (t.reappeared && latest?.at < t.reappeared)
      ? null
      : latest
  const open = a?.status === 'open',
    closed = a?.status === 'closed'
  const status = closed
    ? 'closed'
    : open
      ? 'open'
      : t.leftAt
        ? 'left'
        : 'waiting'
  const human = e?.seen
    ? 'yes'
    : !e || e.reason === 'unread' || e.unidentified
      ? 'unknown'
      : e.priorAgent
        ? 'prior'
        : 'unseen'
  const tagged = a?.tag === 'resolved' && closed
  let state = e?.state || 'unknown',
    reason = e?.reason || 'unread'
  // Reabertura e nova solicitação invalidam a conclusão anterior.
  if (
    t.reappeared &&
    (!e ||
      e.at < t.reappeared ||
      (state === 'confirmed' &&
        t.priorConfirmation &&
        t.priorConfirmation === (e.customer || 'unknown')))
  ) {
    state = 'unknown'
    reason = 'return'
  } else if (
    e?.state === 'pending' ||
    e?.reason === 'return' ||
    e?.reason === 'media'
  ) {
    reason = e.reason
  } else if (tagged && state !== 'confirmed') {
    state = 'reported'
    reason = 'tag'
  } else if (closed && state === 'unknown') reason = 'closed'
  if (!t.leftAt && closed) {
    state = 'conflict'
    reason = 'conflict'
  }
  return { human, state, status, reason }
}
