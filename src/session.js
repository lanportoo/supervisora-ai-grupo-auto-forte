import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { selected } from './config.js'
const client = selected()
const profile = resolve(
  process.env.PRIVATE_DIR || 'private',
  client.id,
  'perfil',
)
mkdirSync(profile, { recursive: true, mode: 0o700 })
const ctx = await chromium.launchPersistentContext(profile, {
  headless: false,
  channel: process.env.CHROME_CHANNEL || undefined,
})
const page = ctx.pages()[0] || (await ctx.newPage())
await page.goto('https://account.withub.ai/')
console.log(
  'Faça login no navegador dedicado de ' +
    client.name +
    ' e feche a janela ao concluir.',
)
await ctx.waitForEvent('close', { timeout: 0 })
