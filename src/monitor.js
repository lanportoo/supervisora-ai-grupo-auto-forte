import { intervene } from './routing.js'
import { restore, track, checkProgress } from './checkpoint.js'
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { selected } from './config.js'
import { open, saveQueue, reportFailure } from './store.js'
import { enrichQueue } from './history.js'
import { interval, fullInterval, planReview, completeReview } from './patrol.js'
import { scanQueue } from './wit.js'
const client = selected()
const dir = resolve(process.env.PRIVATE_DIR || 'private', client.id, 'perfil')
const once = process.argv.includes('--once')
const login = process.argv.includes('--login')
if (login && !once)
  throw Error('Autenticação somente para teste unitário de acesso')
const db = await open(client)
let previous,
  nextFull = 0
async function run(start) {
  let ctx,
    stage = 'browser'
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    ctx = await chromium.launchPersistentContext(dir, {
      headless: true,
      acceptDownloads: false,
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      viewport: { width: 1440, height: 1000 },
    })
    const p = await ctx.newPage()
    p.setDefaultTimeout(10000)
    if (login) {
      stage = 'login'
      await p.goto('https://account.withub.ai/', {
        waitUntil: 'domcontentloaded',
      })
      await p
        .locator('#username,button[aria-label="Conta e preferências"]')
        .first()
        .waitFor({ timeout: 20000 })
      if (await p.locator('#username').isVisible()) {
        if (new URL(p.url()).origin !== 'https://oauth2.withub.ai')
          throw Error('origin')
        let line = ''
        for await (const x of process.stdin) line += x
        const [user, pass] = line.split('\n')
        if (!user || !pass) throw Error('login')
        await p.locator('#username').fill(user)
        await p.locator('#password').fill(pass)
        await p.locator('#rememberMe').check()
        await p.getByRole('button', { name: 'Entrar', exact: true }).click()
        await p.waitForURL('https://account.withub.ai/**', { timeout: 25000 })
      }
    }
    stage = 'desk'
    let result
    for (let i = 0; i < 2; i++) {
      try {
        result = await scanQueue(p, client.id)
        break
      } catch (e) {
        if (i || !['mismatch', 'total', 'pages', 'layout'].includes(e.message))
          throw e
      }
    }
    const observedAt = Date.now()
    stage = 'history'
    const full = !previous || start >= nextFull
    if (process.env.READ_HISTORY !== 'false') {
      if (!previous)
        previous = await restore(db, client, observedAt).catch(() => null)
      track(result, previous, observedAt)
      const plan = planReview(result, previous, observedAt, full)
      for (const t of result.tickets) plan.required.add(t.ref)
      await enrichQueue(p, result, full ? 240000 : 110000, plan.required)
      completeReview(result, plan)
      await checkProgress(p, result, full ? 75000 : 38000)
      await intervene(
        p,
        db,
        result,
        process.env.SUPERVISORA_TRANSFER === 'on' && !once,
      )
      console.log(
        client.id,
        'Default',
        result.routing?.checked,
        'ações',
        result.routing?.attempted,
        'incompleto',
        !!result.routing?.incomplete,
      )
      console.log(
        client.id,
        'Auditoria',
        result.checks.checked,
        'de',
        result.checks.attempted,
        'saíram',
        result.followUp.length,
      )
    }
    stage = 'database'
    await saveQueue(db, client, result, observedAt)
    previous = result
    if (full) nextFull = start + fullInterval
    console.log(
      client.id,
      full ? 'integral' : 'rápida',
      'Leitura conciliada',
      result.tickets.length,
      'tickets',
      result.queues.length,
      'filas',
      result.reviewed ?? 0,
      'com análise',
      result.opened ?? 0,
      'relidos',
      result.missed ?? 0,
      'pendentes',
    )
    return true
  } catch (e) {
    const spot = e.stack?.match(/(?:wit|monitor)\.js:\d+:\d+/g)?.slice(0, 3)
    console.error('Etapa', stage, spot || '-', e.name)
    const msg =
      {
        queue: 'Formato de fila não reconhecido no Wit',
        ticket: 'Identificação do ticket não reconhecida',
        numbers: 'Contagem da fila inválida',
        identity: 'Conta ou operação divergente',
        mismatch: 'Resumo e filas divergentes',
        layout: 'Conferir a estrutura das tabelas',
        origin: 'Origem não validada',
        pages: 'Paginação inconsistente',
        total: 'Total não conciliado',
        duration: 'Duração não reconhecida',
      }[e.message] ||
      {
        browser: 'Perfil indisponível',
        login: 'Autenticação pendente',
        desk: 'Sessão ou tela indisponível',
        database: 'Erro de gravação',
      }[stage]
    console.error(client.id, msg)
    await reportFailure(db, 'Wit Desk · espera', msg)
    return false
  } finally {
    if (ctx) await ctx.close().catch(() => {})
  }
}
let failures = 0
try {
  do {
    const start = Date.now()
    const ok = await run(start)
    failures = ok ? 0 : failures + 1
    if (once) {
      if (!ok) process.exitCode = 1
      break
    }
    await new Promise((done) =>
      setTimeout(
        done,
        Math.max(
          60000,
          Math.min(fullInterval, interval * 2 ** Math.min(4, failures)) -
            (Date.now() - start),
        ),
      ),
    )
  } while (true)
} finally {
  await db.close()
}
