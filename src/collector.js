import { load } from 'cheerio'
import { ingest, reportFailure } from './store.js'
const failures = {
  session: 'Sessão ausente ou expirada',
  identity: 'Conta ou operação divergente',
  layout: 'Tela não reconhecida',
  pagination: 'Paginação interrompida',
  duplicado: 'Tickets repetidos na leitura',
  regressao: 'Histórico mais antigo que o banco',
  source: 'Origem inválida',
  timeout: 'Tempo de leitura excedido',
}
export function checkUrl(url, origin) {
  const u = new URL(url)
  if (
    u.protocol !== 'https:' ||
    u.origin !== origin ||
    u.username ||
    u.password ||
    !u.hostname.endsWith('.withub.ai')
  )
    throw Error('source')
  return u.href
}
export function parsePage(html, config) {
  const $ = load(html)
  if ($('input[type=password]').length) throw Error('session')
  const one = (scope, selector, required = true) => {
    if (!selector && !required) return ''
    const found = scope.find(selector)
    if (found.length > 1 || (required && found.length !== 1))
      throw Error('layout')
    const value = found.text().trim()
    if (required && !value) throw Error('layout')
    return value
  }
  const s = config.selectors
  if (
    one($.root(), s.account) !== config.account ||
    one($.root(), s.operation) !== config.operation
  )
    throw Error('identity')
  const count = one($.root(), s.total, false)
  if (count && !/^\d+$/.test(count)) throw Error('layout')
  const rows = $(s.row)
    .toArray()
    .map((el) => {
      const row = $(el),
        get = (name, required = false) => one(row, s[name], required)
      const score = get('score')
      if (score && !/^(10|[0-9])$/.test(score)) throw Error('layout')
      const state = config.states[get('state', true)]
      return {
        ref: get('ref', true),
        operation: config.operation,
        queue: get('queue', true),
        channel: get('channel', true),
        opened: get('opened', true),
        changed: get('changed', true),
        state,
        text: get('text', state === 'pending'),
        answered: get('answered'),
        transferred: get('transferred'),
        opens: get('opens'),
        pending: get('pending'),
        menu: get('menu') === 'sim',
        confirmed: get('confirmed') === 'sim',
        newRequest: get('newRequest') === 'sim',
        score: score === '' ? null : Number(score),
      }
    })
  if (!rows.length && (count !== '0' || $(s.empty).length !== 1))
    throw Error('layout')
  const next = $(s.next)
  if (next.length > 1 || (next.length && !next.attr('href')))
    throw Error('pagination')
  return {
    rows,
    total: count === '' ? null : Number(count),
    next: next.attr('href'),
  }
}
export async function collect(client, config, read) {
  if (config.client !== client.id || !config.account || !config.operation)
    throw Error('identity')
  let url = checkUrl(config.url, config.origin),
    total
  const visited = new Set(),
    rows = []
  while (url) {
    if (visited.has(url) || visited.size >= 100) throw Error('pagination')
    visited.add(url)
    const page = parsePage(await read(url), config)
    if (total !== undefined && page.total !== total) throw Error('pagination')
    total = page.total
    rows.push(...page.rows)
    if (page.next) {
      const next = new URL(page.next, url)
      if (next.pathname !== new URL(config.url).pathname)
        throw Error('pagination')
      url = checkUrl(next.href, config.origin)
    } else url = null
  }
  return {
    client: client.id,
    source: 'Wit Desk',
    pages: visited.size,
    rows,
    total,
  }
}
export async function runScan(db, client, config, read) {
  try {
    const batch = await collect(client, config, read)
    return await ingest(db, client, batch)
  } catch (error) {
    const reason =
      failures[error.message] || 'Falha na leitura ou nos campos do ticket'
    await reportFailure(db, 'Wit Desk', reason)
    return 'error'
  }
}
