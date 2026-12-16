import { openView, operations, url } from './wit.js'
import { visibleRows, analyzeRow } from './history.js'
import { contactDraft, afterTransfer } from './contact.js'
import { clients } from './config.js'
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
    t.transferred ||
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
    (t.attempt && t.attempt > t.audit.at) ||
    t.audit.opened > now ||
    t.audit.tag !== 'queued'
  )
    return 'audit'
  if (
    o?.status !== 'open' ||
    !['unseen', 'prior'].includes(o.human) ||
    o.state !== 'unknown' ||
    a.evidence.masked ||
    a.evidence.unidentified ||
    a.evidence.seen ||
    a.evidence.reason === 'return' ||
    a.evidence.reason === 'media' ||
    t.priorConfirmation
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
    !a.task ||
    a.target !== t.intent?.target ||
    t.intent?.kind !== 'clear'
  )
    return 'review'
  const sectors = queues.filter((q) => q.queue === a.target)
  const [sector] = sectors
  if (
    sectors.length !== 1 ||
    ![sector.available, sector.online].every(
      (n) => Number.isInteger(n) && n > 0,
    )
  )
    return 'unavailable'
  return 'ready'
}
export function selectAgent(items, target, used = new Set()) {
  return items
    .filter(
      (a) =>
        typeof a.name === 'string' &&
        a.name.trim() &&
        !/^supervisora (?:de atendimento|ia|ai)\b/i.test(a.name.trim()) &&
        Array.isArray(a.queues) &&
        a.status === 'Online' &&
        Number.isInteger(a.limit) &&
        a.limit > 0 &&
        Number.isInteger(a.active) &&
        a.active >= 0 &&
        a.active < a.limit &&
        a.queues.includes(target) &&
        !used.has(a.name) &&
        items.filter(
          (b) =>
            String(b.name).trim().toLowerCase() === a.name.trim().toLowerCase(),
        ).length === 1,
    )
    .sort(
      (a, b) => a.active - b.active || a.active / a.limit - b.active / b.limit,
    )[0]
}
async function readStaffPage(p, cfg) {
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
    const items = [...table.querySelectorAll('tbody tr')].map((tr) => {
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
    const page = [...document.querySelectorAll('p')]
      .filter((el) => el.getClientRects().length)
      .map((el) =>
        el.innerText.trim().match(/^(\d+)(?:[–-](\d+))? de (\d+) agentes?$/i),
      )
      .find(Boolean)
    if (!page) {
      // Só aceitar a lista sem rodapé se não houver outra página acessível.
      if (
        buttons.some(
          (b) =>
            /^(Próxima página|Página anterior)$/.test(
              b.ariaLabel || b.innerText.trim(),
            ) && !b.disabled,
        )
      )
        return null
      return { start: 1, end: items.length, total: items.length, items }
    }
    const start = +page[1],
      end = +(page[2] || page[1]),
      total = +page[3]
    if (start < 1 || end > total || end - start + 1 !== items.length)
      return null
    return { start, end, total, items }
  }, cfg)
}
async function movePage(p, backwards, read, previous) {
  const button = by(
    p,
    'button',
    backwards ? 'Página anterior' : 'Próxima página',
  )
  if ((await button.count()) !== 1 || !(await button.isEnabled())) return null
  await button.click({ timeout: 2000 })
  for (let i = 0; i < 12; i++) {
    await pause(150)
    const current = await read()
    if (current && current !== previous) return current
  }
  return null
}
export async function roster(p, cfg) {
  // Verificar toda a lista antes de escolher, inclusive homônimos em outras páginas.
  let page = await readStaffPage(p, cfg)
  if (!page || !page.items.length) return null
  const total = page.total,
    staff = []
  const step = async (back) => {
    const old = page
    const changed = await movePage(
      p,
      back,
      async () => {
        const next = await readStaffPage(p, cfg)
        if (
          !next ||
          next.total !== total ||
          (back ? next.end !== old.start - 1 : next.start !== old.end + 1)
        )
          return null
        page = next
        return next.start
      },
      old.start,
    )
    return !!changed
  }
  let budget = 40
  while (page.start > 1) if (!budget-- || !(await step(true))) return null
  while (true) {
    staff.push(...page.items)
    if (staff.length === total) return staff
    if (!budget-- || !(await step(false))) return null
  }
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
    rows.filter(([ref, q, moved]) => ref === t.ref && q === 'default' && !moved)
      .length === 1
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
export async function seek(p, cfg, t, pages) {
  // O candidato anterior pode ter deixado o navegador na última página.
  const read = async () =>
    (await visibleRows(p, cfg))?.map((row) => row[0]).join(',')
  if (!Number.isSafeInteger(pages) || pages < 1 || pages > 100) return false
  for (const backwards of [true, false]) {
    for (let i = 0; i < pages; i++) {
      if (await inDefault(p, cfg, t)) return true
      const marker = await read()
      if (!marker || !(await movePage(p, backwards, read, marker))) break
    }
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
    attempt: t.attempt,
    priorConfirmation: t.priorConfirmation,
    reappeared: t.reappeared,
  }
  await analyzeRow(p, cfg, updated, r.queues)
  updated.outcome = decision(updated)
  if (
    allowed(updated, r.queues, Date.now()) !== 'ready' ||
    updated.analysis?.target !== target ||
    updated.analysis.task !== t.analysis.task
  )
    return 'changed'
  const agents = await roster(staff, cfg)
  if (!agents) return 'blocked'
  const agent = selectAgent(agents, target, used)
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
    const latest = await roster(staff, cfg)
    if (!latest) return 'blocked'
    const chosen = selectAgent(latest, target, used)
    if (!chosen || chosen.name !== agent.name) return 'unavailable'
    if (
      !(await inDefault(p, cfg, t)) ||
      !fresh(updated.analysis.at, Date.now(), 25000) ||
      allowed(updated, r.queues, Date.now()) !== 'ready' ||
      (await op.innerText()).trim() !== cfg.operation ||
      (await department.innerText()).trim() !== target ||
      (await person.innerText()).trim() !== agent.name
    )
      return 'changed'
    const submit = by(dialog, 'button', 'Transferir')
    if ((await submit.count()) !== 1 || !(await submit.isEnabled()))
      return 'changed'
    if ((await person.isDisabled()) || (await department.isDisabled()))
      return 'blocked'
    if (!(await reserve(db, r, t))) return 'checking'
    committed = true
    used.add(agent.name)
    // Uma única tentativa. Se o retorno for inconclusivo, não reenviar.
    // Ignorar mensagens de sucesso de um envio anterior.
    const success = p.getByText(
      /(?:ticket|atendimento).*transferido com sucesso|transferência realizada com sucesso/i,
    )
    const alreadyVisible = await success.first().isVisible()
    await submit.click({ timeout: 2200 })
    await dialog.waitFor({ state: 'hidden', timeout: 4500 })
    const ok = !alreadyVisible && (await success.first().isVisible())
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
      const state =
        assigned || (row.state === 'assigned' && t.leftAt)
          ? 'assigned'
          : t.queue === row.target
            ? 'moved'
            : ['moved', 'assigned'].includes(row.state) && !t.leftAt
              ? 'checking'
              : row.state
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
    const capacity = new Map(
      r.queues.map((q) => [q.queue, Math.min(q.online, q.available)]),
    )
    for (const t of candidates) {
      if (
        Date.now() - status.at > 60000 ||
        (await p.getByRole('dialog').count())
      )
        break
      const target = t.analysis.target
      const free = capacity.get(target)
      const state =
        free > 0 ? await dispatch(p, staff, db, r, t, used) : 'unavailable'
      t.routing.state = state
      if (['sent', 'checking'].includes(state)) {
        capacity.set(target, free - 1)
        status.attempted++
        t.routing.at = Date.now()
      }
    }
  } catch {
    status.incomplete = true
    for (const t of tasks)
      if (t.routing.state === 'ready') t.routing.state = 'blocked'
  } finally {
    if (enabled) {
      for (const t of tasks) {
        if (t.routing.state === 'blocked') status.incomplete = true
        if (t.routing.state !== 'ready') continue
        t.routing.state = 'deferred'
        status.incomplete = true
      }
    }
    const now = Date.now()
    const limit = clients.find((c) => c.id === r.client)?.transferMinutes ?? 15
    for (const t of [...r.tickets, ...r.followUp]) {
      if (!t.routing) continue
      delete t.routing.draft
      if (t.routing.at) t.routing.followUp = afterTransfer(t, now, limit)
      else if (!status.incomplete && !t.leftAt) {
        const draft = contactDraft(t, t.routing.state, now)
        if (draft) t.routing.draft = draft
      }
    }
    if (staff) await staff.close().catch(() => {})
  }
}
