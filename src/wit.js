// Leitura pelo menu de supervisão. Nunca usar a tela de atendimento do agente.
export const operations = {
  self: {
    account: 'Self Proteção Veicular',
    operation: 'Self Atendimento',
    provider: 'Witcom',
  },
  express: {
    account: 'Xpress Proteção',
    operation: 'Xpress Proteção Atendimento',
    provider: 'Witcom',
  },
}
export const url = 'https://app.withub.ai/dashboard'
const fail = (reason) => {
  throw new Error(reason)
}
export function seconds(text) {
  const m = /^(?:(\d{1,4})d\s+)?(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(
    text.trim(),
  )
  if (!m) fail('duration')
  return (
    (+m[1] || 0) * 86400 +
    Number(m[2]) * 3600 +
    Number(m[3]) * 60 +
    Number(m[4])
  )
}
// O Wit anexa o destino à célula. Não persistir o texto da segunda linha.
export function waitingQueue(value) {
  const match = /^([^\r\n]+)\r?\nTransferido para [^\r\n]+$/iu.exec(value)
  return match
    ? { queue: match[1].trim(), transferred: true }
    : { queue: value }
}
export function reconcile(client, parts) {
  const cfg = operations[client]
  if (!cfg || !parts.length) fail('identity')
  const tickets = [],
    queues = []
  for (const [type, rows, columns] of [
    [
      'summary',
      queues,
      [
        'Fila',
        'Em atendimento',
        'Em fila',
        'Finalizados',
        'Agentes disponíveis',
        'Agentes online',
      ],
    ],
    ['waiting', tickets, ['', 'Ticket', 'Cliente', 'Fila', 'Em fila']],
  ]) {
    const pages = parts.filter((p) => p.type === type)
    if (!pages.length) fail('missing')
    const total = pages[0].total
    if (!Number.isInteger(total) || total < 0) fail('total')
    for (const p of pages) {
      if (!['account', 'operation', 'provider'].every((k) => p[k] === cfg[k]))
        fail('identity')
      if (
        p.total !== total ||
        p.start !== rows.length + 1 ||
        p.end !== rows.length + p.rows.length
      )
        fail('pages')
      if (!columns.every((c, i) => c === p.headers[i])) fail('layout')
      for (const row of p.rows) {
        const r = type === 'waiting' ? waitingQueue(row.queue) : row
        if (!/^[a-z0-9á-ú/ _-]{1,64}$/i.test(r.queue)) fail('queue')
        if (type === 'summary') {
          if (
            ![r.active, r.waiting, r.available, r.online].every((x) =>
              /^\d+$/.test(x),
            )
          )
            fail('numbers')
          queues.push({
            queue: r.queue,
            active: +r.active,
            waiting: +r.waiting,
            available: +r.available,
            online: +r.online,
          })
        } else {
          if (!/^\d{1,12}$/.test(row.ref)) fail('ticket')
          tickets.push({
            ...r,
            ref: row.ref,
            seconds: seconds(row.duration),
          })
        }
      }
    }
    if (
      rows.length !== total ||
      new Set(rows.map((x) => x.ref || x.queue)).size !== total
    )
      fail('total')
  }
  if (
    !queues.length ||
    queues.some(
      (q) => q.waiting !== tickets.filter((t) => t.queue === q.queue).length,
    ) ||
    tickets.some((t) => !queues.some((q) => q.queue === t.queue))
  )
    fail('mismatch')
  return { client, ...cfg, queues, tickets, pages: parts.length }
}
const role = (p, r, n) => p.getByRole(r, { name: n, exact: true })
const press = async (p, r, n) => role(p, r, n).click({ timeout: 7000 })
export async function openView(page, client) {
  const cfg = operations[client]
  if (!cfg) fail('identity')
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 })
  await role(page, 'heading', 'Monitoramento').waitFor({ timeout: 18000 })
  // O título é renderizado antes do cabeçalho da conta e dos filtros.
  await role(page, 'button', operations.self.account)
    .or(role(page, 'button', operations.express.account))
    .first()
    .waitFor({ timeout: 22000 })
  if (!(await role(page, 'button', cfg.account).isVisible())) {
    const other = operations[client === 'self' ? 'express' : 'self']
    if (!(await role(page, 'button', other.account).isVisible()))
      fail('identity')
    await press(page, 'button', other.account)
    await press(page, 'menuitem', cfg.account)
    await role(page, 'button', cfg.account).waitFor({ timeout: 14000 })
  }
  // A operação inicial de Xpress pode não possuir provedor.
  await role(page, 'combobox', 'Operação')
    .filter({ hasText: /Self|Xpress/ })
    .waitFor({ timeout: 16000 })
  if (
    (await role(page, 'combobox', 'Operação').innerText()).trim() !==
    cfg.operation
  ) {
    await press(page, 'combobox', 'Operação')
    await press(page, 'option', cfg.operation)
  }
  await role(page, 'combobox', 'Operação')
    .filter({ hasText: cfg.operation })
    .waitFor({ timeout: 10000 })
  const provider = role(page, 'combobox', 'Provedor')
  try {
    await provider.filter({ hasText: cfg.provider }).waitFor({ timeout: 8000 })
  } catch {
    if ((await provider.innerText()).trim() !== 'Selecionar provedor')
      fail('identity')
    await provider.click()
    await press(page, 'option', cfg.provider)
    await provider.filter({ hasText: cfg.provider }).waitFor({ timeout: 10000 })
  }
  await role(page, 'columnheader', 'Agente').waitFor({ timeout: 15000 })
  await page
    .locator('p')
    .filter({ hasText: /^\d+[–-]\d+ de \d+ agentes?$/i })
    .first()
    .waitFor({ timeout: 6500 })
    .catch(() => {})
  await role(page, 'combobox', 'Operação')
    .filter({ hasText: cfg.operation })
    .waitFor({ timeout: 12000 })
}
async function extract(page, client, type, start) {
  const cfg = operations[client]
  if (
    new URL(page.url()).origin !== 'https://app.withub.ai' ||
    new URL(page.url()).pathname !== '/dashboard'
  )
    fail('origin')
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    const value = await page.evaluate(
      ({ cfg, type, start }) => {
        const buttons = Array.from(document.querySelectorAll('button')).filter(
          (b) => b.getClientRects().length,
        )
        const current = buttons.filter(
          (b) =>
            b.getAttribute('role') !== 'combobox' &&
            b.innerText.trim() === cfg.account,
        )
        const op = buttons.find((b) => b.ariaLabel === 'Operação'),
          prov = buttons.find((b) => b.ariaLabel === 'Provedor')
        if (
          !current.length ||
          op?.innerText.trim() !== cfg.operation ||
          prov?.innerText.trim() !== cfg.provider
        )
          return 'identity'
        const table = document.querySelector('table')
        if (!table) return null
        const headers = Array.from(table.querySelectorAll('th'), (x) =>
          x.innerText.split('\n')[0].trim(),
        )
        const isWaiting = type === 'waiting'
        if (
          isWaiting
            ? headers[1] !== 'Ticket' || headers[4] !== 'Em fila'
            : headers[0] !== 'Fila'
        )
          return null
        const pattern = isWaiting
          ? /^(\d+)(?:[–-](\d+))? de (\d+) tickets?$/
          : /^(\d+)(?:[–-](\d+))? de (\d+) filas?$/
        const f = Array.from(document.querySelectorAll('p'), (e) =>
          e.innerText.trim().match(pattern),
        ).find(Boolean)
        if (
          isWaiting &&
          start === 1 &&
          (f?.[3] === '0' ||
            /^Nenhum (?:ticket|registro|resultado)(?: encontrado)?[.!]?$/i.test(
              table.querySelector('tbody')?.innerText.trim() || '',
            )) &&
          !table.querySelector('tbody tr td:nth-child(2)')
        ) {
          return {
            type,
            account: cfg.account,
            operation: cfg.operation,
            provider: cfg.provider,
            start,
            end: 0,
            total: 0,
            rows: [],
            headers,
          }
        }
        if (!f || Number(f[1]) !== start) return null
        // Somente campos operacionais, sem copiar a coluna Cliente.
        const rows = Array.from(table.querySelectorAll('tbody tr'), (r) => {
          const at = (i) => r.cells[i]?.innerText.trim() || ''
          return isWaiting
            ? { ref: at(1), queue: at(3), duration: at(4) }
            : {
                queue: at(0),
                active: at(1),
                waiting: at(2),
                available: at(4),
                online: at(5),
              }
        })
        const end = Number(f[2] ?? f[1])
        if (rows.length !== end - start + 1) return null
        return {
          type,
          account: current[0].innerText.trim(),
          operation: op.innerText.trim(),
          provider: prov.innerText.trim(),
          start,
          end,
          total: Number(f[3]),
          rows,
          headers,
        }
      },
      { cfg, type, start },
    )
    if (value === 'identity') fail('identity')
    if (value) return value
    await new Promise((done) => setTimeout(done, 350))
  }
  fail('layout')
}
export async function scanQueue(page, client) {
  await openView(page, client)
  const parts = []
  for (const [type, label] of [
    ['summary', 'Resumo de filas'],
    ['waiting', 'Aguardando atendimento'],
  ]) {
    await press(page, 'button', label)
    let start = 1
    while (true) {
      if (parts.length >= 100) fail('pagination')
      const part = await extract(page, client, type, start)
      parts.push(part)
      if (part.end === part.total) break
      start = part.end + 1
      await press(page, 'button', 'Próxima página')
    }
  }
  return reconcile(client, parts)
}
