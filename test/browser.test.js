import { test } from 'node:test'
import { chromium } from 'playwright'
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { enrichQueue } from '../src/history.js'
import { operations, url } from '../src/wit.js'
const binary =
  process.env.TEST_CHROME ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const skip = !existsSync(binary) && !existsSync(chromium.executablePath())
test(
  'Navegador isolado com filas fictícias, duas páginas e painel autenticado simulado',
  { skip },
  async () => {
    const browser = await chromium.launch({
      executablePath: existsSync(binary) ? binary : chromium.executablePath(),
      headless: true,
    })
    try {
      const page = await browser.newPage()
      page.setDefaultTimeout(20000)
      const mock =
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body>' +
        '<button>Self Proteção Veicular</button><button aria-label="Operação">Self Atendimento</button><button aria-label="Provedor">Witcom</button>' +
        '<table><thead><tr><th></th><th>Ticket</th><th>Cliente</th><th>Fila</th><th>Em fila</th></tr></thead><tbody></tbody></table>' +
        '<button onclick="load(1)">Página anterior</button><button onclick="window.changed=true">Transferir atendimento</button>' +
        '<dialog><button onclick="this.parentElement.close()">Fechar</button><section><div>Bot</div><div><div class="rounded-2xl rounded-br-none"><p>Já direcionamos você</p></div></div></section><section><div>Associado</div><div><div class="rounded-2xl rounded-bl-none"><aside><p>Guincho</p></aside><p id="pedido"></p></div></div></section></dialog>' +
        '<script>function load(i){document.querySelector("tbody").innerHTML="<tr><td><button onclick=historyOf("+i+")>Ver histórico do ticket "+i+"</button></td><td>"+i+"</td><td>Nome sigiloso</td><td>default</td><td>00:04:15</td></tr>"};function historyOf(i){document.querySelector("#pedido").textContent=i===1?"Pneu furado":"boleto";document.querySelector("dialog").showModal()};load(2)</script>'
      const tickets = ['1', '2', '3'].map((ref) => ({
        ref,
        queue: 'default',
        seconds: 255,
      }))
      const live = {
        client: 'self',
        ...operations.self,
        pages: 3,
        queues: ['financeiro', 'default', 'assistencia-24h'].map((queue) => ({
          queue,
          online: 1,
        })),
        tickets,
        at: Date.now(),
      }
      let data
      await page.route('**/*', async (route) => {
        const address = route.request().url()
        if (address === url)
          return route.fulfill({ body: mock, contentType: 'text/html' })
        if (!address.startsWith('http://localhost:4111/')) return route.abort()
        const path = new URL(address).pathname
        if (path === '/api/painel') return route.fulfill({ json: data })
        const paths = {
          '/': ['index.html', 'text/html'],
          '/style.css': ['style.css', 'text/css'],
          '/app.js': ['app.js', 'text/javascript'],
        }
        if (!Object.hasOwn(paths, path)) return route.abort()
        const [file, contentType] = paths[path]
        return route.fulfill({
          body: readFileSync(new URL('../public/' + file, import.meta.url)),
          contentType,
        })
      })
      await page.goto(url)
      const other = {
        ...live,
        ...operations.express,
        client: 'express',
        tickets: [{ ...tickets[0], ref: '995' }],
      }
      await enrichQueue(page, other, 400)
      assert.equal(other.reviewed, 0)
      await enrichQueue(page, live, 8000)
      assert.equal(live.reviewed, 2)
      assert.equal(tickets[0].analysis.target, 'assistencia-24h')
      assert.equal(tickets[1].analysis.target, 'financeiro')
      assert(tickets[1].analysis.signs.includes('Robô anunciou encaminhamento'))
      assert(!tickets[2].analysis)
      assert(!JSON.stringify(live).includes('sigiloso'))
      assert(!(await page.evaluate(() => window.changed)))
      assert(!(await page.getByRole('dialog').isVisible()))
      data = {
        demo: false,
        time: Date.now(),
        list: [live, other].map((l) => ({
          live: l,
          id: l.client,
          name: l.account,
          tickets: [],
        })),
      }
      await page.addInitScript(() => {
        window.notes = 0
        const start = OscillatorNode.prototype.start
        OscillatorNode.prototype.start = function (...args) {
          window.notes++
          return start.apply(this, args)
        }
      })
      await page.goto('http://localhost:4111/')
      await page.getByText('2 de 4 históricos lidos').waitFor()
      const query = page.locator('#searchTicket')
      await page.click('#filterToggle')
      const filter = page.locator('#reviewFilter')
      await query.fill('#995')
      assert.equal(await page.locator('[data-review]').count(), 1)
      await query.fill('assistencia')
      assert.equal(await page.locator('[data-review]').count(), 1)
      await query.fill('boleto')
      assert.equal(await page.locator('[data-review]').count(), 1)
      await filter.selectOption('manual')
      assert.equal(await page.locator('[data-review]').count(), 0)
      assert(await page.locator('#urgent').isVisible())
      await query.fill('')
      assert.equal(await page.locator('[data-review]').count(), 2)
      await filter.selectOption('route')
      assert.equal(await page.locator('[data-review]').count(), 2)
      await filter.selectOption('default')
      assert.equal(await page.locator('[data-review]').count(), 4)
      await filter.selectOption('old')
      assert.equal(await page.locator('[data-review]').count(), 0)
      await filter.selectOption('late')
      assert.equal(await page.locator('[data-review]').count(), 0)
      await filter.selectOption('')
      await page.locator('#urgent [data-urgent]').click()
      assert.match(await page.locator('#case').innerText(), /assistencia-24h/)
      await page.getByRole('button', { name: 'Fechar' }).click()
      await page.locator('#sound').click()
      assert.equal(
        await page.locator('#sound').getAttribute('aria-pressed'),
        'true',
      )
      const notes = () => page.evaluate(() => window.notes)
      assert.equal(await notes(), 2)
      const reload = async () => {
        await page.locator('#refresh').click()
        await page.waitForFunction(
          () => !document.querySelector('#refresh').disabled,
        )
      }
      await reload()
      assert.equal(await notes(), 2)
      const ticket = other.tickets[0]
      ticket.analysis = { ...tickets[0].analysis, target: null }
      data.list[1].scan = {
        outcome: 'error',
        reason: 'Formato de fila não reconhecido no Wit',
        observed_at: Date.now(),
      }
      data.list[1].stale = true
      await reload()
      assert.equal(await notes(), 2)
      assert.match(
        await page.locator('#alert').innerText(),
        /Formato de fila.*última leitura válida/,
      )
      delete data.list[1].scan
      data.list[1].stale = false
      await reload()
      assert.equal(await notes(), 4)
      data.list[1].live.at += 60000
      await reload()
      assert.equal(await notes(), 4)
      delete ticket.analysis
      await reload()
      await page.locator('#sound').click()
      assert.equal(
        await page.locator('#sound').getAttribute('aria-pressed'),
        'false',
      )
      await page.locator('#org').selectOption('self')
      await page.locator('#level').selectOption('0')
      assert.equal(await page.locator('.inspect').count(), 1)
      await page.locator('.inspect').click()
      assert.match(await page.locator('#case').innerText(), /assistencia-24h/)
      await page.getByRole('button', { name: 'Fechar' }).click()
      await page.locator('#org').selectOption('express')
      assert(await page.locator('#urgent').isHidden())
      await page.locator('#level').selectOption('')
      assert.equal(await page.locator('.inspect').count(), 1)
      assert(!/Self Proteção/.test(await page.locator('#content').innerText()))
      const exit = {
        ...ticket,
        ref: '997',
        leftAt: Date.now(),
        analysis: { ...tickets[0].analysis },
        outcome: {
          state: 'unknown',
          status: 'open',
          human: 'yes',
          reason: 'none',
        },
      }
      other.followUp = [exit]
      await reload()
      await page.getByText('Acompanhamento', { exact: true }).click()
      assert.equal(await page.locator('[data-urgent]').count(), 1)
      const highlighted = page.locator('.metrics [data-tone]')
      assert.equal(await highlighted.count(), 1)
      assert.equal(await highlighted.getAttribute('data-metric'), 'priority')
      data.list[1].stale = true
      await reload()
      assert.equal(await highlighted.count(), 0)
      data.list[1].stale = false
      await reload()
      await page.locator('[data-metric="yes"]').click()
      assert.equal(await page.locator('.inspect').count(), 1)
      await page.click('#filterToggle')
      await page.locator('#outcome').selectOption('confirmed')
      assert.equal(await page.locator('.inspect').count(), 0)
      exit.outcome = {
        state: 'confirmed',
        status: 'closed',
        human: 'yes',
        reason: 'customer',
      }
      await reload()
      assert.equal(await page.locator('.inspect').count(), 1)
      assert.equal(await page.locator('[data-urgent]').count(), 0)
      assert.equal(await highlighted.count(), 0)
      await page.setViewportSize({ width: 360, height: 740 })
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
      await page.locator('.inspect').click()
      assert.match(await page.locator('#case').innerText(), /Finalizado/)
      await page.getByRole('button', { name: 'Fechar' }).click()
      await page.locator('#mobileMenu').click()
      await page.getByText('Indicadores', { exact: true }).click()
      await page.getByText('Demandas por setor').waitFor()
      await page.setViewportSize({ width: 390, height: 844 })
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
    } finally {
      await browser.close()
    }
  },
)
