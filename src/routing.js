import { openView, operations, url } from './wit.js'
import { visibleRows, analyzeRow } from './history.js'
import { decision } from './outcome.js'
const by = (p, role, name) => p.getByRole(role, { name, exact: true })
const pause = (ms) => new Promise((done) => setTimeout(done, ms))
const verified = (r, cfg) =>
  cfg && Object.keys(cfg).every((k) => r[k] === cfg[k])
const fresh = (ms, now, limit = 180000) =>
  Number.isFinite(ms) && now >= ms && now - ms <= limit
export function allowed(t, queues, now) {
  const a = t.analysis,
    o = t.outcome
  if (
    !/^\d{1,12}$/.test(t.ref) ||
    t.queue !== 'default' ||
    t.leftAt ||
    t.retry ||
    t.reused ||
    !fresh(t.since, now, 86399999) ||
    !fresh(a?.at, now) ||
    !a.evidence
  )
    return 'review'
  if (
    !fresh(t.audit?.at, now) ||
    t.audit.status !== 'open' ||
    !t.audit.opened ||
    t.audit.tag === 'assigned' ||
    t.audit.tag === 'noContact' ||
    t.audit.tag === 'resolved'
  )
    return 'audit'
  if (
    o?.status !== 'open' ||
    !['unseen', 'prior'].includes(o.human) ||
    o.state !== 'unknown' ||
    a.evidence.masked ||
    a.evidence.unidentified ||
    a.evidence.seen ||
    a.evidence.reason === 'return'
  )
    return 'review'
  if (
    t.intent?.kind === 'clarify' &&
    !a.identified &&
    o.human === 'unseen' &&
    !a.evidence.priorAgent &&
    now - t.since < 3600000
  )
    return 'clarify'
  if (
    !a.identified ||
    !a.target ||
    a.target === 'default' ||
    a.target !== t.intent?.target ||
    t.intent?.kind !== 'clear'
  )
    return 'review'
  const sector = queues.find((q) => q.queue === a.target)
  if (!sector || !(sector.available > 0) || !(sector.online > 0))
    return 'unavailable'
  return 'ready'
}
export function selectAgent(items, target, used = new Set()) {
  return items
    .filter(
      (a) =>
        a.name &&
        a.status === 'Online' &&
        Number.isInteger(a.limit) &&
        a.limit > 0 &&
        Number.isInteger(a.active) &&
        a.active >= 0 &&
        a.active < a.limit &&
        a.queues.includes(target) &&
        !used.has(a.name) &&
        items.filter((b) => b.name === a.name).length === 1,
    )
    .sort(
      (a, b) => a.active - b.active || a.active / a.limit - b.active / b.limit,
    )[0]
}
export async function roster(p, cfg) {
  if (p.url().split(/[?#]/)[0] !== url) return null
  return p.evaluate((cfg) => {
    const buttons = [...document.querySelectorAll('button')].filter(
      (b) => b.getClientRects().length,
    )
    if (
      !buttons.some(
        (b) =>
          b.getAttribute('role') !== 'combobox' &&
          b.innerText.trim() === cfg.account,
      ) ||
      !buttons.some(
        (b) =>
          b.ariaLabel === 'Operação' && b.innerText.trim() === cfg.operation,
      ) ||
      !buttons.some(
        (b) =>
          b.ariaLabel === 'Provedor' && b.innerText.trim() === cfg.provider,
      )
    )
      return null
    const table = document.querySelector('table')
    const headers = [...(table?.querySelectorAll('th') || [])].map((th) =>
      th.innerText.split('\n')[0].trim(),
    )
    if (
      !['Agente', 'Status', 'Filas', 'Em atendimento'].every(
        (h, i) => headers[i] === h,
      )
    )
      return null
    return [...table.querySelectorAll('tbody tr')].map((tr) => {
      const v = (i) => tr.cells[i]?.innerText.trim() || ''
      const name = v(0).split('\n').at(-1).trim()
      const status = v(1).split('\n')[0]
      const queues = [v(2).split('\n')[0]]
      const more = tr.cells[2]?.querySelector(
        'button[aria-label^="Mais "]',
      )?.ariaLabel
      if (more && /^Mais \d+: /.test(more))
        queues.push(...more.replace(/^Mais \d+: /, '').split(', '))
      const m = /^(\d+)\s*\/\s*(\d+)$/.exec(v(3))
      return {
        name,
        status,
        queues,
        active: m ? +m[1] : null,
        limit: m ? +m[2] : null,
      }
    })
  }, cfg)
}
const schema =
  'CREATE TABLE IF NOT EXISTS dispatch_log (association text NOT NULL, operation text NOT NULL, ref text NOT NULL, target text NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(), state text NOT NULL, PRIMARY KEY(association,operation,ref))'
export async function reserve(db, r, t) {
  const q = await db.query(
    "INSERT INTO dispatch_log(association,operation,ref,target,state) SELECT $1,$2,$3,$4,'checking' FROM identity_guard WHERE association=$1 ON CONFLICT DO NOTHING RETURNING ref",
    [r.client, r.operation, t.ref, t.analysis.target],
  )
  return q.rows.length === 1
}
const record = async (db, r, t, state) =>
  db.query(
    'UPDATE dispatch_log SET state=$4 WHERE association=$1 AND operation=$2 AND ref=$3',
    [r.client, r.operation, t.ref, state],
  )
async function inDefault(p, cfg, t) {
  const rows = await visibleRows(p, cfg)
  return (
    rows &&
    rows.filter(([ref, q]) => ref === t.ref && q === 'default').length === 1
  )
}
async function choose(p, box, value) {
  await box.click({ timeout: 2500 })
  const option = by(p, 'option', value)
  await option.waitFor({ state: 'visible', timeout: 2600 })
  if (!(await option.isEnabled())) throw Error('disabled')
  await option.click({ timeout: 2200 })
  if ((await box.innerText()).trim() !== value) throw Error('destination')
}
const click = async (p, name) => by(p, 'button', name).click({ timeout: 2600 })
async function seek(p, cfg, t, pages) {
  for (let i = 0; i < pages; i++) {
    if (await inDefault(p, cfg, t)) return true
    const next = by(p, 'button', 'Próxima página')
    if ((await next.count()) !== 1 || !(await next.isEnabled())) return false
    await next.click({ timeout: 2000 })
    await pause(600)
  }
  return false
}
export async function dispatch(p, staff, db, r, t, used) {
  const cfg = operations[r.client],
    target = t.analysis?.target
  if (!verified(r, cfg) || allowed(t, r.queues, Date.now()) !== 'ready')
    return 'review'
  if (!(await seek(p, cfg, t, r.pages))) return 'changed'
  const updated = {
    ref: t.ref,
    queue: t.queue,
    since: t.since,
    seconds: t.seconds,
    audit: t.audit,
  }
  await analyzeRow(p, cfg, updated, r.queues)
  updated.outcome = decision(updated)
  if (
    allowed(updated, r.queues, Date.now()) !== 'ready' ||
    updated.analysis?.target !== target ||
    updated.analysis.task !== t.analysis.task
  )
    return 'changed'
  const agent = selectAgent((await roster(staff, cfg)) || [], target, used)
  if (!agent) return 'unavailable'
  if (!(await inDefault(p, cfg, t))) return 'changed'
  const dialog = by(p, 'dialog', 'Transferir ticket #' + t.ref)
  let committed = false
  try {
    await click(p, 'Transferir atendimento do ticket ' + t.ref)
    await dialog.waitFor({ state: 'visible', timeout: 2500 })
    const op = by(dialog, 'combobox', 'Selecione a operação')
    const department = by(
      dialog,
      'combobox',
      'Selecione a fila de atendimento*',
    )
    const person = by(dialog, 'combobox', 'Selecione o atendente')
    await department.filter({ hasText: 'default' }).waitFor({ timeout: 2500 })
    if (
      (await op.innerText()).trim() !== cfg.operation ||
      (await department.innerText()).trim() !== 'default'
    )
      return 'changed'
    await choose(p, department, target)
    await choose(p, person, agent.name)
    const chosen = selectAgent((await roster(staff, cfg)) || [], target, used)
    if (!chosen || chosen.name !== agent.name) return 'unavailable'
    if (
      !(await inDefault(p, cfg, t)) ||
      !fresh(updated.analysis.at, Date.now(), 25000) ||
      !fresh(updated.audit.at, Date.now()) ||
      (await op.innerText()).trim() !== cfg.operation ||
      (await department.innerText()).trim() !== target ||
      (await person.innerText()).trim() !== agent.name
    )
      return 'changed'
    const submit = by(dialog, 'button', 'Transferir')
    if ((await submit.count()) !== 1 || !(await submit.isEnabled()))
      return 'changed'
    if (!(await reserve(db, r, t))) return 'checking'
    committed = true
    used.add(agent.name)
    // Uma única tentativa. Se o retorno for inconclusivo, não reenviar.
    await submit.click({ timeout: 2200 })
    await dialog.waitFor({ state: 'hidden', timeout: 4500 })
    const ok = await p
      .getByText(
        /(?:ticket|atendimento).*transferido com sucesso|transferência realizada com sucesso/i,
      )
      .first()
      .isVisible()
    const moved = (await visibleRows(p, cfg))?.some(
      ([id, q]) => id === t.ref && q === target,
    )
    const state = ok || moved ? 'sent' : 'checking'
    await record(db, r, t, state)
    return state
  } catch {
    return committed ? 'checking' : 'blocked'
  } finally {
    if (!committed && (await dialog.isVisible().catch(() => false))) {
      await p.keyboard.press('Escape').catch(() => {})
      if (await dialog.isVisible().catch(() => false))
        await click(dialog, 'Cancelar').catch(() => {})
    }
  }
}
export async function intervene(p, db, r, enabled) {
  const cfg = operations[r.client]
  if (!verified(r, cfg)) return
  const tasks = r.tickets.filter((t) => t.queue === 'default')
  const status = (r.routing = {
    enabled,
    clarification: false,
    checked: tasks.length,
    attempted: 0,
    at: Date.now(),
  })
  for (const t of tasks)
    t.routing = {
      state: allowed(t, r.queues, Date.now()),
      target: t.analysis?.target || null,
    }
  let staff
  try {
    await db.exec(schema)
    const all = [...r.tickets, ...r.followUp]
    const records = (
      await db.query(
        'SELECT ref,target,state,requested_at FROM dispatch_log WHERE association=$1 AND operation=$2 AND ref=ANY($3::text[])',
        [r.client, r.operation, all.map((t) => t.ref)],
      )
    ).rows
    for (const row of records) {
      const t = all.find((t) => t.ref === row.ref)
      const assigned =
        t.leftAt &&
        t.audit?.tag === 'assigned' &&
        t.audit.at > new Date(row.requested_at).getTime()
      const state = assigned || t.queue === row.target ? 'assigned' : row.state
      t.routing = {
        target: row.target,
        state,
        at: new Date(row.requested_at).getTime(),
      }
      if (state !== row.state) await record(db, r, t, state)
    }
    const candidates = tasks
      .filter((t) => t.routing.state === 'ready')
      .sort(
        (a, b) =>
          a.analysis.priority - b.analysis.priority || b.seconds - a.seconds,
      )
    if (!enabled || !candidates.length) return
    staff = await p.context().newPage()
    staff.setDefaultTimeout(6000)
    await openView(p, r.client)
    await click(p, 'Aguardando atendimento')
    await by(p, 'columnheader', 'Ticket').waitFor({ timeout: 5500 })
    await openView(staff, r.client)
    const used = new Set()
    for (const t of candidates) {
      if (
        Date.now() - status.at > 60000 ||
        (await p.getByRole('dialog').count())
      )
        break
      const state = await dispatch(p, staff, db, r, t, used)
      t.routing.state = state
      if (['sent', 'checking'].includes(state)) {
        status.attempted++
        t.routing.at = Date.now()
      }
    }
  } catch {
    status.incomplete = true
    for (const t of tasks)
      if (t.routing.state === 'ready') t.routing.state = 'blocked'
  } finally {
    if (staff) await staff.close().catch(() => {})
  }
}
