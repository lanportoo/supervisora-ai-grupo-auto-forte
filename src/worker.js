import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { selected } from './config.js'
import { open, reportFailure } from './store.js'
import { runScan, checkUrl } from './collector.js'
const client = selected(),
  dir = resolve(process.env.PRIVATE_DIR || 'private', client.id)
const cfg = JSON.parse(readFileSync(resolve(dir, 'leitura.json'), 'utf8'))
if (
  cfg.enabled !== true ||
  cfg.client !== client.id ||
  !cfg.account ||
  !cfg.operation
)
  throw Error('Leitura não homologada')
checkUrl(cfg.url, cfg.origin)
const profile = resolve(dir, 'perfil')
if (!existsSync(profile))
  throw Error('É necessário iniciar uma sessão dedicada')
const db = await open(client)
async function scan() {
  let ctx
  try {
    ctx = await chromium.launchPersistentContext(profile, {
      channel: process.env.CHROME_CHANNEL || undefined,
      headless: true,
      acceptDownloads: false,
    })
    const page = await ctx.newPage()
    const start = Date.now()
    return await runScan(db, client, cfg, async (url) => {
      if (Date.now() - start > 25 * 60000) throw Error('timeout')
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
      if (new URL(page.url()).origin !== cfg.origin) throw Error('session')
      await page
        .locator(cfg.selectors.ready + ',input[type="password"]')
        .first()
        .waitFor({ state: 'visible', timeout: 20000 })
      if (
        new URL(page.url()).origin !== cfg.origin ||
        new URL(page.url()).pathname !== new URL(url).pathname
      )
        throw Error('session')
      // Exporta apenas a listagem visível. Não clica em conversas, envios ou botões de ação.
      return page.locator('body').evaluate((body) => {
        const clone = body.cloneNode(true),
          nodes = body.querySelectorAll('*'),
          copy = clone.querySelectorAll('*')
        nodes.forEach((e, i) => {
          if (
            ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(e.tagName) ||
            e.hidden ||
            getComputedStyle(e).display === 'none' ||
            getComputedStyle(e).visibility === 'hidden'
          )
            copy[i].remove()
        })
        return clone.outerHTML
      })
    })
  } catch {
    await reportFailure(db, 'Wit Desk', 'Navegador ou sessão indisponível')
    return 'error'
  } finally {
    if (ctx) await ctx.close().catch(() => {})
  }
}
const once = process.argv.includes('--once')
try {
  do {
    const start = Date.now()
    const result = await scan()
    console.log(new Date().toISOString(), client.id, result)
    if (once) {
      if (result !== 'ok') process.exitCode = 1
      break
    }
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(60000, 1800000 - (Date.now() - start))),
    )
  } while (true)
} finally {
  await db.close()
}
