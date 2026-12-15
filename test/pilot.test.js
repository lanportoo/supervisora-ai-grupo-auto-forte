import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clients } from '../src/config.js'
import { open, ingest, snapshot } from '../src/store.js'
import { makeServer } from '../src/http.js'
import { collect, runScan } from '../src/collector.js'
import { classify, sanitize } from '../src/rules.js'
import { sample } from '../src/demo.js'
const [self, express] = clients,
  now = Date.now(),
  ago = (m) => new Date(now - m * 60000).toISOString()
const config = {
  ...JSON.parse(readFileSync('config/leitura.exemplo.json')),
  account: 'Self',
  operation: 'Atendimento',
  origin: 'https://teste.withub.ai',
  url: 'https://teste.withub.ai/lista',
}
const html = (
  id,
  next = false,
  total = 2,
) => `<b class="account">Self</b><i class="operation">Atendimento</i><i class="count">${total}</i>
  <div class="ticket"><b class="ref">${id}</b><b class="queue">Default</b><i class="state">Pendente</i>
  <b class="channel">WhatsApp</b><b class="opened">${ago(12)}</b><b class="changed">${ago(1)}</b>
  <b class="request">pneu furado exemploConfidencial</b><b class="pending">${ago(11)}</b></div>
  ${next ? '<a class="next" href="?p=2">Próxima</a>' : ''}`
const read = async (url) => (url.endsWith('p=2') ? html(2) : html(1, true))
const rule = (k, extra = {}) =>
  classify(sanitize(sample(now, 123, k, 90, extra), now), self, now)
test('Urgência, retorno, expediente, transferência e solução', () => {
  assert.equal(rule(0).priority, 0)
  assert.equal(rule(1, { opens: ago(-1) }).reason, null)
  assert.equal(rule(1, { opens: ago(0) }).reason, 'opening')
  assert.equal(rule(2, { newRequest: true }).reason, 'rating')
  assert.equal(rule(3, { transferred: ago(15) }).reason, 'transfer')
  assert.equal(rule(0, { state: 'answered', answered: ago(10) }).reason, null)
  assert.equal(rule(2, { state: 'closed' }).reason, 'unverified')
  assert.throws(() => rule(1, { state: 'resolved' }))
  assert.equal(rule(1, { state: 'resolved', confirmed: true }).reason, null)
  assert.equal(rule(4, { text: 'Vou ao Reclame Aqui' }).reason, 'complaint')
})
test('Paginação e bloqueio de origem, conta, sessão e ciclos', async () => {
  assert.equal((await collect(self, config, read)).rows.length, 2)
  await assert.rejects(
    collect(self, config, async () => html(1, true)),
    /pagination/,
  )
  await assert.rejects(
    collect(self, config, async () =>
      html(1, true).replace('?p=2', 'https:\/\/example.org/lista'),
    ),
    /source/,
  )
  await assert.rejects(
    collect(self, config, async () => html(1).replace('Self', 'Express')),
    /identity/,
  )
  await assert.rejects(
    collect(self, config, async () => '<input type=password>'),
    /session/,
  )
  await assert.rejects(
    collect(self, config, async () => '<div>Outra tela</div>'),
    /layout/,
  )
})
test('Banco, isolamento, privacidade, repetição e indisponibilidade', async (t) => {
  const a = await open(self, ':memory:'),
    b = await open(express, ':memory:')
  t.after(async () => {
    await a.close()
    await b.close()
  })
  for (let i = 0; i < 2; i++)
    assert.equal(await runScan(a, self, config, read), 'ok')
  assert.equal((await a.query('SELECT * FROM revisions')).rows.length, 2)
  assert.equal((await snapshot(a, self)).tickets.length, 2)
  assert.doesNotMatch(
    JSON.stringify((await a.query('SELECT * FROM tickets')).rows),
    /exemploConfidencial/,
  )
  assert.equal(await runScan(a, self, config, async () => html(1)), 'partial')
  assert.ok(
    (await snapshot(a, self)).tickets.find((x) => x.ref === '2').missing,
  )
  assert.equal(
    await runScan(a, self, config, async () =>
      html(1).replace('Self', 'Express'),
    ),
    'error',
  )
  const snap = await snapshot(a, self)
  assert.ok(snap.stale && snap.success && snap.tickets.length === 2)
  const batch = {
    client: 'express',
    source: 'Teste',
    total: 1,
    pages: 1,
    rows: [sample(now, 1, 1, 45)],
  }
  await assert.rejects(ingest(a, self, batch), /associacao/)
  await ingest(b, express, batch)
  assert.equal((await snapshot(b, express)).tickets[0].target, 'Financeiro')
  assert.equal((await snapshot(a, self)).tickets[0].target, 'Assistência 24h')
  const regressed = sample(now, 1, 1, 50, { changed: ago(40) })
  await assert.rejects(
    ingest(b, express, { ...batch, rows: [sample(now, 7, 1, 40), regressed] }),
    /regressao/,
  )
  assert.equal((await snapshot(b, express)).tickets.length, 1)
  const server = makeServer({
    demo: false,
    dbs: new Map([
      ['self', { client: self, db: a }],
      ['express', { client: express, db: b }],
    ]),
    access: [{ login: 's', password: 'password-de-teste', clients: ['self'] }],
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/painel'
  const headers = {
    authorization:
      'Basic ' + Buffer.from('s:password-de-teste').toString('base64'),
  }
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url, { headers, method: 'POST' })).status, 405)
  assert.equal((await fetch(url + '?client=express', { headers })).status, 404)
  const data = await (await fetch(url, { headers })).json()
  assert.deepEqual(
    data.list.map((c) => c.id),
    ['self'],
  )
})
