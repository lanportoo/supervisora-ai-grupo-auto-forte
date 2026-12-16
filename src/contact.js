// Este leitor nunca inicia atendimento. Só prepara a primeira resposta para revisão.
import { question } from './intent.js'

export function contactDraft(t, state, now) {
  const a = t.analysis
  if (
    t.queue !== 'default' ||
    t.leftAt ||
    t.transferred ||
    t.reappeared ||
    t.retry ||
    t.reused ||
    t.routing?.at ||
    t.priorConfirmation ||
    t.audit?.tag !== 'queued' ||
    t.audit?.status !== 'open' ||
    t.outcome?.human !== 'unseen' ||
    t.outcome?.state !== 'unknown' ||
    !a?.evidence ||
    a.evidence.priorAgent ||
    a.evidence.seen ||
    a.evidence.unidentified ||
    a.evidence.masked ||
    !a.contactSafe ||
    ![a.at, t.audit.at, t.since].every((x) => Number.isFinite(x) && x <= now) ||
    now - t.since >= 3600000 ||
    now - a.at > 180000 ||
    now - t.audit.at > 180000
  )
    return null
  if (state === 'clarify' && t.intent?.kind === 'clarify' && !a.identified)
    return question
  if (
    state === 'unavailable' &&
    t.intent?.kind === 'clear' &&
    a.target &&
    a.identified &&
    a.target === t.intent.target
  )
    return 'Olá! Sou a assistente virtual da equipe. Recebi seu pedido e estou verificando a disponibilidade do setor responsável. Você não precisa repetir sua solicitação.'
  return null
}

// Horários no Wit têm precisão de minuto. A mesma janela não prova a ordem.
export function afterTransfer(t, now, limitMinutes) {
  const start = t.routing?.at
  if (!Number.isFinite(start) || start > now) return null
  const e = t.leftAt ? t.audit?.evidence : t.analysis?.evidence
  if (
    t.retry ||
    (t.reappeared > start &&
      (!t.audit?.opened || t.audit.opened > start || t.queue === 'default')) ||
    t.audit?.opened > start ||
    !e ||
    !(e.at > start) ||
    e.at > now ||
    e.unidentified ||
    e.reason === 'unread'
  )
    return 'verify'
  if (e.seen)
    return e.answerAt > start && e.answerAt <= e.at ? 'answered' : 'verify'
  if (t.outcome?.state === 'confirmed' || t.audit?.status === 'closed')
    return 'closed'
  if (now - e.at > 420000) return 'verify'
  return e.at - start >= limitMinutes * 60000 ? 'late' : 'waiting'
}
