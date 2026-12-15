import { operations } from './wit.js'
import { readBubbles } from './history.js'
import { assess, decision, currentHistory } from './outcome.js'
const auditUrl = 'https://app.withub.ai/backoffice/audit-ticket'
const day = 86400000
export async function restore(db, client, now) {
  const list = (
    await db.query(
      'SELECT details, observed_at FROM queue_readings JOIN scans ON scans.id=scan WHERE observed_at >= $1 ORDER BY scan DESC LIMIT 500',
      [new Date(now - day).toISOString()],
    )
  ).rows
  const rows = list.filter(
    (r) =>
      r.details.client === client.id &&
      r.details.operation === operations[client.id].operation &&
      r.details.account === operations[client.id].account &&
      r.details.provider === operations[client.id].provider,
  )
  if (!rows.length) return null
  const latest = rows[0].details
  if (latest.followUp) return latest
  // Recupera tickets da versão anterior que saíram entre duas coletas válidas.
  const known = new Set(latest.tickets.map((t) => t.ref))
  latest.followUp = []
  for (let i = 1; i < rows.length; i++)
    for (const t of rows[i].details.tickets) {
      if (known.has(t.ref)) continue
      known.add(t.ref)
      latest.followUp.push({
        ...t,
        leftAt: new Date(rows[i - 1].observed_at).getTime(),
        lastIn: new Date(rows[i].observed_at).getTime(),
      })
    }
  return latest
}
export function track(result, previous, now) {
  const same =
    previous &&
    ['client', 'account', 'operation', 'provider'].every(
      (k) => previous[k] === result[k],
    )
  const before = same ? previous.tickets : [],
    gone = same ? previous.followUp || [] : []
  const present = new Set(result.tickets.map((t) => t.ref))
  for (const t of result.tickets) {
    const prior = before.find((p) => p.ref === t.ref)
    const reopened =
      gone.some((p) => p.ref === t.ref) || (prior && t.seconds < prior.seconds)
    t.lastIn = now
    t.since = now - t.seconds * 1000
    t.firstSeen = reopened ? now : prior?.firstSeen || now
    if (reopened) {
      t.reappeared = now
      const old = gone.find((p) => p.ref === t.ref) || prior
      const e = old?.audit?.evidence || old?.analysis?.evidence
      if (e?.state === 'confirmed')
        t.priorConfirmation = e.customer || 'unknown'
    } else if (prior) {
      if (prior.attempt) t.attempt = prior.attempt
      if (prior.reappeared) t.reappeared = prior.reappeared
      if (prior.priorConfirmation) t.priorConfirmation = prior.priorConfirmation
      if (prior.audit && prior.queue === t.queue) t.audit = prior.audit
    }
  }
  result.followUp = [
    ...before
      .filter((t) => !present.has(t.ref))
      .map((t) => ({
        ...t,
        leftAt: now,
        lastIn: t.lastIn || null,
        attempt: 0,
        audit: undefined,
      })),
    ...gone.filter((t) => !present.has(t.ref) && now - t.leftAt < day),
  ]
  for (const t of result.followUp) {
    if (!t.since && t.lastIn) t.since = t.lastIn - t.seconds * 1000
    if (t.analysis) t.reused = true
  }
  return result
}
function normalizeStamp(s) {
  const m = /^(\d\d)\/(\d\d)\/(\d\d(?:\d\d)?)\s+([0-2]\d):([0-5]\d)$/.exec(
    s.trim(),
  )
  if (!m) return null
  return (
    Date.parse(
      (m[3].length === 2 ? '20' : '') +
        m[3] +
        '-' +
        m[2] +
        '-' +
        m[1] +
        'T' +
        m[4] +
        ':' +
        m[5] +
        ':00-03:00',
    ) || null
  )
}
export function parseAudit(data, cfg, ref, now) {
  if (
    !data ||
    !data.account ||
    data.ref !== ref ||
    data.operation !== cfg.operation ||
    !['Em aberto', 'Finalizado'].includes(data.state)
  )
    return null
  const tag = data.tag
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  const code = /^(?:atendimento resolvido|resolvido|solucionado)$/.test(tag)
    ? 'resolved'
    : /^(?:ticket atribuido a um novo usuario|agente atribuido)$/.test(tag)
      ? 'assigned'
      : /^fila atribuida$/.test(tag)
        ? 'queued'
        : /^(?:sem interacao|abandono)$/.test(tag)
          ? 'noContact'
          : null
  return {
    status: data.state === 'Finalizado' ? 'closed' : 'open',
    tag: code,
    at: now,
    opened: normalizeStamp(data.opened),
    updated: normalizeStamp(data.updated),
  }
}
async function readAudit(page, cfg, ref) {
  if (page.url().split(/[?#]/)[0] !== auditUrl) return null
  const data = await page.evaluate(
    ({ cfg, ref }) => {
      const table = document.querySelector('table')
      const account = [...document.querySelectorAll('button')].some(
        (b) =>
          b.getClientRects().length &&
          b.getAttribute('role') !== 'combobox' &&
          b.innerText.trim() === cfg.account,
      )
      const headers = [...(table?.querySelectorAll('th') || [])].map((e) =>
        e.innerText.split('\n')[0].trim(),
      )
      const rows = [...(table?.querySelectorAll('tbody tr') || [])]
      if (
        !account ||
        rows.length !== 1 ||
        !headers.includes('Ticket') ||
        !headers.includes('Situação')
      )
        return null
      const value = (k) =>
        rows[0].cells[headers.indexOf(k)]?.innerText.trim() || ''
      const [id, operation] = value('Ticket').split(/\n+/)
      if (id !== ref || operation !== cfg.operation) return null
      return {
        account,
        ref: id,
        operation,
        state: value('Situação'),
        tag: value('Tag atual').split('\n')[0],
        opened: value('Data'),
        updated: value('Atualizado em'),
      }
    },
    { cfg, ref },
  )
  return parseAudit(data, cfg, ref, Date.now())
}
const pause = (ms) => new Promise((done) => setTimeout(done, ms))
const role = (p, r, name) => p.getByRole(r, { name, exact: true })
async function inspectExit(p, cfg, t) {
  const dlg = p.getByRole('dialog')
  const button = role(p, 'button', 'Ver histórico do ticket ' + t.ref)
  if ((await dlg.count()) || (await button.count()) !== 1) return
  try {
    await button.click({ timeout: 1800 })
    const bubbles = dlg.locator(
      'div.rounded-2xl.rounded-bl-none,div.rounded-2xl.rounded-br-none',
    )
    await bubbles.first().waitFor({ timeout: 3500 })
    const messages = await bubbles.evaluateAll(readBubbles)
    await pause(400)
    const stable = await bubbles.evaluateAll(readBubbles)
    if (
      !stable.length ||
      JSON.stringify(messages) !== JSON.stringify(stable) ||
      !(await readAudit(p, cfg, t.ref))
    )
      return
    const at = Date.now()
    t.audit.evidence = assess(currentHistory(stable, t, at), at, t.since)
  } finally {
    if (await dlg.count()) {
      await role(dlg, 'button', 'Fechar').click({ timeout: 2200 })
      await dlg.waitFor({ state: 'hidden', timeout: 2000 })
    }
  }
}
export async function checkProgress(page, result, budget = 42000) {
  const now = Date.now(),
    cfg = operations[result.client]
  const all = [...result.tickets, ...result.followUp]
  const rank = (t) =>
    t.queue === 'default' && !t.leftAt && t.intent?.kind === 'clear'
      ? -1
      : t.queue === 'default' && !t.leftAt && !t.audit
        ? 0
        : !t.attempt && t.leftAt
          ? 0
          : t.analysis?.priority === 0 &&
              (!t.audit || t.audit.status !== 'closed')
            ? 1
            : 2
  const candidates = all
    .filter(
      (t) =>
        !t.audit ||
        (!t.leftAt && t.queue === 'default' && t.intent?.kind === 'clear') ||
        now - t.audit.at >=
          (t.leftAt
            ? t.audit.status === 'closed'
              ? 30 * 60000
              : 120000
            : 1800000),
    )
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (a.attempt || 0) - (b.attempt || 0) ||
        b.seconds - a.seconds,
    )
  const audit = (result.checks = {
    checked: 0,
    attempted: 0,
    pending: candidates.length,
  })
  try {
    if (
      !candidates.length ||
      !cfg ||
      cfg.operation !== result.operation ||
      cfg.account !== result.account ||
      cfg.provider !== result.provider
    )
      return
    await page.goto(auditUrl, { waitUntil: 'domcontentloaded', timeout: 16000 })
    await role(page, 'heading', 'Auditoria de ticket').waitFor({
      timeout: 10000,
    })
    const op = role(page, 'combobox', 'Operações')
    await op.waitFor({ timeout: 6500 })
    await page
      .locator('button:not([role="combobox"])')
      .filter({ hasText: cfg.account })
      .first()
      .waitFor({ timeout: 7000 })
    await op.click({ timeout: 2500 })
    const option = role(page, 'option', cfg.operation)
    await option.waitFor({ timeout: 3500 })
    if (page.url().split(/[?#]/)[0] !== auditUrl) return
    if ((await option.getAttribute('aria-selected')) !== 'true')
      await option.click({ timeout: 2200 })
    await page.keyboard.press('Escape')
    await role(page, 'heading', 'Auditoria de ticket').click({ timeout: 1800 })
    const input = role(page, 'textbox', 'ID do ticket')
    for (const t of candidates) {
      if (Date.now() - now > budget || (await page.getByRole('dialog').count()))
        break
      if (!/^\d{1,12}$/.test(t.ref)) continue
      t.attempt = Date.now()
      audit.attempted++
      if (
        page.url().split(/[?#]/)[0] !== auditUrl ||
        !(await role(page, 'button', cfg.account).count())
      )
        break
      await input.fill(t.ref, { timeout: 2000 })
      await role(page, 'button', 'Buscar').click({ timeout: 2400 })
      let record
      for (let i = 0; i < 14; i++) {
        await pause(200)
        record = await readAudit(page, cfg, t.ref)
        if (record) break
      }
      if (!record) continue
      const last = t.audit
      t.audit = record
      audit.checked++
      audit.pending--
      if (t.leftAt) {
        try {
          await inspectExit(page, cfg, t)
        } catch {}
        if (
          !record.evidence &&
          last?.evidence &&
          last.updated === record.updated &&
          last.status === record.status
        )
          record.evidence = last.evidence
      }
    }
  } catch {
    audit.incomplete = true
  } finally {
    for (const t of all) {
      t.outcome = decision(t)
    }
  }
}
