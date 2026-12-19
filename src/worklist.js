import { snapshot } from './store.js'
import { operations } from './wit.js'

export function permitted(grant, id, channel) {
  if (!grant?.clients.includes(id)) return false
  if (grant.channels === undefined) return true
  const names = Array.isArray(grant.channels)
    ? grant.channels
    : grant.channels?.[id]
  return !!channel && Array.isArray(names) && names.includes(channel)
}

// Um provedor pode reunir vários canais. Sem identificação não ampliar um acesso restrito.
export function visibleSnapshot(data, grant) {
  if (grant.channels === undefined) return data
  const id = data.id,
    keep = (t) => permitted(grant, id, t.channel || data.live?.channel)
  const live = data.live
  const tickets = live?.tickets.filter(keep) || []
  const queues = [...new Set(tickets.map((t) => t.queue))].map((queue) => ({
    queue,
    waiting: tickets.filter((t) => t.queue === queue).length,
  }))
  const filtered = data.tickets.filter((t) => permitted(grant, id, t.channel))
  const n = live ? tickets.length : filtered.length
  return {
    ...data,
    tickets: filtered,
    scan: data.scan && {
      observed_at: data.scan.observed_at,
      outcome: data.scan.outcome,
      observed: n,
      total: n,
      source: 'Canais autorizados',
    },
    live: live && {
      client: id,
      account: live.account,
      provider: live.provider,
      operation: live.operation,
      channel: live.channel,
      at: live.at,
      intervalMs: live.intervalMs,
      queues,
      tickets,
      followUp: (live.followUp || []).filter(keep),
      reviewed: tickets.filter((t) => t.analysis && !t.retry).length,
    },
  }
}

export const level = (t) =>
  t.outcome?.state === 'confirmed' || t.outcome?.status === 'closed'
    ? 3
    : t.routing?.followUp === 'late'
      ? Math.min(t.analysis?.priority ?? 3, 1)
      : (t.analysis?.priority ?? 3)
const minute = 60000
const duration = (ms) =>
  ms == null
    ? 'Tempo não informado'
    : ms < minute
      ? '< 1 min'
      : ms < 60 * minute
        ? Math.floor(ms / minute) + ' min'
        : Math.floor(ms / 3600000) +
          'h ' +
          String(Math.floor(ms / minute) % 60).padStart(2, '0') +
          ' min'
export const fmt = (ms) =>
  new Date(ms).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
const typeNames = {
  first: 'Primeira resposta',
  return: 'Cliente voltou a escrever',
  sales: 'Follow-up comercial',
  verify: 'Conferir histórico',
}
const names = ['Urgente', 'Prioridade', 'Atenção', 'Revisão']
export function rowFrom(t, client, live, at, stale, now = at) {
  const legacy = !live
  const e = t.leftAt ? t.audit?.evidence : t.analysis?.evidence
  const o = t.outcome || {}
  const task = t.analysis?.task || t.task || 'Pedido a confirmar'
  const closed = legacy
    ? ['resolved', 'closed'].includes(t.state)
    : o.state === 'confirmed' ||
      o.status === 'closed' ||
      t.audit?.status === 'closed'
  const answered = legacy ? !!t.answered : o.human === 'yes'
  const returned = legacy
    ? answered && t.pending > t.answered
    : !!(
        e?.after ||
        e?.reason === 'return' ||
        (o.human === 'prior' && e?.customer) ||
        (e?.priorAgent && e?.customer && o.human !== 'yes')
      )
  const due = Number.isFinite(t.followUpDue) ? t.followUpDue : null
  const sale = due != null && due <= at && !returned
  const unknown = legacy
    ? !!t.missing
    : !e ||
      (o.human === 'prior' && !e.customer) ||
      (t.leftAt && (!e.at || now - e.at > 420000)) ||
      !o.human ||
      o.human === 'unknown' ||
      !!t.retry ||
      (!!t.reused && !t.leftAt) ||
      o.state === 'conflict'
  const kind = unknown
    ? 'verify'
    : sale
      ? 'sales'
      : returned
        ? 'return'
        : 'first'
  const base = legacy ? t.pending : t.since
  const fromCustomer = !!(e?.customerAt && (returned || t.leftAt))
  const wait = sale
    ? at - due
    : legacy
      ? t.pending == null
        ? null
        : at - t.pending
      : fromCustomer
        ? at - e.customerAt
        : t.leftAt
          ? null
          : t.seconds * 1000
  const ms = Number.isFinite(wait) ? Math.max(0, wait) : null
  const after = t.routing?.followUp
  const transferLate = legacy
    ? t.after >= client.transferMinutes
    : after === 'late'
  const delay =
    sale || transferLate || (ms != null && ms >= client.queueMinutes * minute)
  const priority = legacy ? (t.priority ?? (delay ? 1 : 2)) : level(t)
  const active =
    !closed &&
    (sale ||
      (legacy
        ? t.state === 'pending'
        : (!t.leftAt || t.audit?.status === 'open') &&
          (!answered || returned || transferLate || o.state === 'pending')))
  const action =
    t.analysis?.action ||
    t.action ||
    'Conferir a última mensagem e a situação no Wit.'
  const reason = unknown
    ? 'Histórico insuficiente para confirmar atendimento'
    : sale
      ? 'Prazo comercial vencido'
      : transferLate
        ? 'Sem resposta comprovada após a transferência'
        : returned
          ? 'Nova mensagem depois de contato anterior'
          : priority === 0
            ? 'Possível urgência'
            : t.title ||
              t.analysis?.signs?.find(
                (x) => x !== 'Pedido em mensagem anterior do associado',
              ) ||
              'Sem primeira resposta humana visível'
  const opened = legacy ? t.opened : t.audit?.opened || t.firstSeen || base
  const operation = legacy ? t.operation : live.operation
  const channel = t.channel || live?.channel || ''
  const occurrence = JSON.stringify([operation, channel, t.ref, opened])
  const fresh = (x) =>
    Number.isFinite(x) && x <= now + minute && x >= now - 7 * minute
  const valid = !!(
    active &&
    opened &&
    o.state !== 'reported' &&
    !unknown &&
    !stale &&
    !t.missing &&
    (legacy ||
      (t.audit?.status === 'open' &&
        t.audit.opened &&
        fresh(t.audit.at) &&
        fresh(e?.at) &&
        !e.unidentified &&
        (!t.attempt || t.attempt <= t.audit.at) &&
        !['checking', 'sent'].includes(t.routing?.state)))
  )
  const label = client.id === 'express' ? 'Xpress' : client.name
  return {
    id: client.id,
    occurrence,
    inQueue: legacy ? t.state === 'pending' : !t.leftAt,
    human: legacy ? (answered ? 'yes' : 'unseen') : o.human,
    active,
    valid,
    stale,
    at,
    priority,
    ms,
    delay,
    kind,
    channel,
    ref: t.ref,
    operation,
    queue: t.queue,
    name: label,
    category: typeNames[kind],
    level: names[priority],
    task,
    reason: closed
      ? 'Ocorrência encerrada ou com solução confirmada'
      : !active && answered
        ? 'Já houve uma resposta humana'
        : reason,
    owner:
      t.assignee ||
      (t.audit?.tag === 'assigned'
        ? 'Atribuído · nome indisponível'
        : t.queue.toLowerCase() === 'default' && !t.transferred && !t.leftAt
          ? 'Sem atendente'
          : 'Não informado'),
    wait:
      ms === null
        ? duration(null)
        : duration(ms) +
          (sale
            ? ' após o prazo'
            : legacy || fromCustomer
              ? ' desde a pendência'
              : ' em fila'),
    action: closed
      ? 'Confira o desfecho registrado antes de retomar o contato.'
      : unknown
        ? 'Revisar o histórico e confirmar se há resposta pendente.'
        : sale
          ? 'Revisar a proposta e a data combinada antes de retomar.'
          : transferLate
            ? 'Conferir a atribuição e cobrar retorno do setor.'
            : action,
    signs: t.analysis?.signs || [],
    issue: t.analysis?.issue,
    customer: e?.customer,
    answer: e?.answer,
    answered,
    solution: legacy
      ? t.state === 'resolved'
        ? 'confirmed'
        : 'unknown'
      : o.state,
    status: o.status || t.state,
    subject: legacy ? t.target : t.analysis?.target,
    revision: JSON.stringify([
      t.queue,
      kind,
      task,
      t.assignee,
      t.audit?.updated,
      t.audit?.tag,
      t.changed,
      e?.customer,
      e?.customerAt,
      e?.answer,
      o.state,
      o.human,
      t.routing?.state,
      t.followUpDue,
      !!t.leftAt,
    ]),
  }
}

export async function readCompany(db, client, grant, now, channel = '') {
  const s = visibleSnapshot(await snapshot(db, client, now), grant),
    l = s.live
  if (
    l &&
    (l.client !== client.id ||
      !operations[client.id] ||
      Object.entries(operations[client.id]).some(([k, v]) => l[k] !== v))
  )
    throw Error('identity')
  const at = Date.parse(l?.at || s.success)
  const stale =
    s.stale || !Number.isFinite(at) || now - at > 420000 || at > now + 60000
  const rows = (l ? [...l.tickets, ...(l.followUp || [])] : s.tickets).map(
    (t) => rowFrom(t, client, l, at, stale, now),
  )
  const list = rows.filter((r) => !channel || r.channel === channel)
  const claims = await db.query(
    "SELECT occurrence, actor, created_at FROM supervision_events WHERE result='claimed' AND association=$1 AND occurrence=ANY($2::text[])",
    [client.id, list.map((r) => r.occurrence)],
  )
  const index = new Map(claims.rows.map((c) => [c.occurrence, c]))
  for (const r of list) {
    const claim = index.get(r.occurrence)
    if (claim) {
      r.tracker = claim.actor
      r.trackedAt = fmt(claim.created_at)
    }
  }
  return {
    list,
    at,
    stale,
    channels: rows.map((r) => r.channel).filter(Boolean),
    restricted: grant.channels !== undefined,
    live: !!l,
  }
}
export const compare = (a, b) =>
  a.priority - b.priority ||
  Number(b.delay) - Number(a.delay) ||
  (b.ms ?? -1) - (a.ms ?? -1) ||
  a.id.localeCompare(b.id) ||
  a.occurrence.localeCompare(b.occurrence, 'pt-BR', { numeric: true })
