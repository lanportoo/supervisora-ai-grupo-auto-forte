import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { makeServer } from '../src/http.js'
import { clients } from '../src/config.js'
import { operations } from '../src/wit.js'
import { open, saveQueue } from '../src/store.js'
const exe =
  process.env.TEST_CHROME ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  'Chat no painel, áudio editável, teclado, paginação e confirmação interna',
  { skip: !existsSync(exe) && !existsSync(chromium.executablePath()) },
  async (t) => {
    const client = clients[0],
      db = await open(client, ':memory:')
    t.after(() => db.close())
    const at = Date.now()
    const tickets = Array.from({ length: 7 }, (_, i) => ({
      ref: String(5000 + i),
      queue: 'financeiro',
      seconds: 1900 + i,
      channel: 'Chat do site',
      firstSeen: at - 90000,
      since: at - 1900000,
      analysis: {
        task: 'Boleto',
        at,
        evidence: { at, reason: 'none' },
        priority: 1,
        action: 'Verificar a emissão.',
      },
      audit: { opened: at - 2000000, status: 'open', tag: 'queued', at },
      outcome: { human: 'unseen', state: 'unknown', status: 'open' },
    }))
    await saveQueue(
      db,
      client,
      {
        client: client.id,
        ...operations[client.id],
        tickets,
        queues: [{ queue: 'financeiro', online: 1 }],
        pages: 1,
        intervalMs: 180000,
        followUp: [],
      },
      at,
    )
    const server = makeServer({
      dbs: new Map([[client.id, { client, db }]]),
      demo: true,
      access: [],
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    t.after(() => server.close())
    const browser = await chromium.launch({
      executablePath: existsSync(exe) ? exe : chromium.executablePath(),
    })
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: { width: 1360, height: 870 },
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    let sent = 0
    page.on('request', (req) => {
      if (req.url().endsWith('/api/chat')) sent++
    })
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await page.locator('#askAgent').waitFor()
    await page.locator('#askAgent').focus()
    await page.keyboard.press('Enter')
    await page.getByText('Ver atrasos e prioridades').click()
    const box = page.locator('#aiLog')
    await box.getByText('Página 1 de 2').waitFor()
    assert.equal(await box.locator('.aiCase').count(), 5)
    for (const width of [1360, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 780 })
      assert.equal(
        await page
          .locator('#agent')
          .evaluate((d) =>
            [d, d.querySelector('#aiLog')].every(
              (el) => el.scrollWidth <= el.clientWidth + 1,
            ),
          ),
        true,
      )
    }
    await box.getByText('Próxima página').click()
    await box.getByText('Página 2 de 2').waitFor()
    const item = box.locator('.aiCase').last()
    await item.getByText('Analisar').click()
    await box.getByText(/Análise dos sinais coletados/).waitFor()
    await item.getByText('Assumir acompanhamento').click()
    await box.getByText('Cancelar', { exact: true }).click()
    await box.getByText(/Nenhuma alteração/).waitFor()
    assert.equal(
      (await db.query('SELECT * FROM supervision_events')).rows.length,
      0,
    )
    await item.getByText('Assumir acompanhamento').click()
    await box
      .getByText('Confirmar acompanhamento', { exact: true })
      .last()
      .click()
    await box.getByText(/registrado para/).waitFor()
    assert.equal(
      (await db.query('SELECT * FROM supervision_events')).rows.length,
      1,
    )
    await page.click('#aiReset')
    const calls = sent
    const wav = Buffer.alloc(32044)
    wav.write('RIFF')
    wav.writeUInt32LE(32036, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(16000, 24)
    wav.writeUInt32LE(32000, 28)
    wav.writeUInt16LE(2, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(32000, 40)
    await page.route('**/api/voz', (route) =>
      route.fulfill({ json: { text: 'Uma transcrição de teste' } }),
    )
    await page
      .locator('#aiFile')
      .setInputFiles({
        name: 'exemplo.wav',
        mimeType: 'audio/wav',
        buffer: wav,
      })
    await page.getByText('Revise a transcrição antes de enviar.').waitFor()
    assert.equal(sent, calls)
    await page.fill('#aiInput', 'Explique os indicadores')
    await page.click('#aiSend')
    await box.getByText(/Na fila conta/).waitFor()
    assert.equal(sent, calls + 1)
    assert.equal(await box.getByText('Uma transcrição de teste').count(), 0)
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('#agent').isVisible(), false)
    assert.deepEqual(errors, [])
  },
)
