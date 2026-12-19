import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { makeServer } from '../src/http.js'
import { clients } from '../src/config.js'
import { open, saveQueue, reportFailure } from '../src/store.js'
import { operations } from '../src/wit.js'
import { rowFrom } from '../src/worklist.js'
const at = Date.now(),
  client = clients[0]
function ticket(index, changes = {}) {
  const base = {
    ref: String(100 + index),
    channel: 'chat',
    queue: 'financeiro',
    seconds: 300 * (index + 1),
    since: at - 300000 * (index + 1),
    outcome: { state: 'unknown', human: 'unseen', status: 'open' },
    audit: { tag: 'queued', status: 'open', opened: at - 6000000, at },
    analysis: {
      at,
      task: 'Boleto',
      action: 'Conferir a emissão',
      priority: index === 0 ? 0 : 1,
      evidence: { at, reason: 'none', customer: '10:05' },
    },
  }
  return { ...base, ...changes }
}
test('Distingue retornos, falta de identificação e follow-up com prazo explícito', () => {
  const row = (t) => rowFrom(t, client, operations.self, at, false)
  const t = ticket(1)
  assert.equal(row(t).kind, 'first')
  assert.equal(row({ ...t, queue: 'comercial' }).kind, 'first')
  assert.equal(
    row({ ...t, queue: 'comercial', followUpDue: at - 60000 }).kind,
    'sales',
  )
  assert.equal(row({ ...t, analysis: undefined }).valid, false)
  assert.equal(row({ ...t, analysis: undefined }).kind, 'verify')
  assert.equal(
    row({ ...t, outcome: { human: 'yes', status: 'open' } }).active,
    false,
  )
  assert.equal(
    row({
      ...t,
      analysis: {
        ...t.analysis,
        evidence: { at, after: true, customerAt: at - 120000 },
      },
      outcome: { human: 'yes', status: 'open' },
    }).kind,
    'return',
  )
  assert.equal(row({ ...t, outcome: { state: 'confirmed' } }).active, false)
})
test('Chat por sessão e canal, paginação estável, histórico e confirmação atômica', async (t) => {
  const db = await open(client, ':memory:')
  t.after(() => db.close())
  const r = {
    ...operations.self,
    client: 'self',
    intervalMs: 180000,
    pages: 1,
    queues: [],
    tickets: Array.from({ length: 8 }, (_, i) => ticket(i)),
    followUp: [],
  }
  r.tickets.push(
    ticket(4501, { channel: 'privado' }),
    ticket(4502, { channel: undefined }),
  )
  const save = () => saveQueue(db, client, r, at)
  await save()
  const users = ['gestor', 'leitor', 'outro'].map((login) => ({
    login,
    password: randomBytes(22).toString('hex'),
    clients: ['self'],
    channels: { self: ['chat'] },
    canFollow: login !== 'leitor',
  }))
  let time = at + 50
  const server = makeServer({
    demo: false,
    access: users,
    dbs: new Map([['self', { db, client }]]),
    now: () => time,
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const host = '127.0.0.1:' + server.address().port,
    origin = 'https://' + host
  const post = (url, obj, cookie = '', site = origin) =>
    fetch('http://' + host + url, {
      method: 'POST',
      headers: { origin: site, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(obj),
    })
  const cookies = await Promise.all(
    users.map(
      async ({ login, password }) =>
        (await post('/api/entrar', { login, password })).headers
          .get('set-cookie')
          .split(';')[0],
    ),
  )
  const ask = async (text, extra = {}, i = 0, code = 200) => {
    const response = await post(
      '/api/chat',
      { thread: 'thread0001', company: 'self', channel: '', text, ...extra },
      cookies[i],
    )
    assert.equal(response.status, code, text)
    return response.json()
  }
  assert.equal((await post('/api/chat', {})).status, 401)
  assert.equal(
    (await post('/api/chat', {}, cookies[0], 'https://other.invalid')).status,
    403,
  )
  assert.equal((await post('/api/voz', {})).status, 401)
  const dash = await (
    await fetch('http://' + host + '/api/painel', {
      headers: { cookie: cookies[0] },
    })
  ).json()
  assert.equal(dash.list[0].live.tickets.length, 8)
  await ask('pendências', { channel: 'privado' }, 0, 403)
  await ask('pendências', { company: 'express' }, 0, 403)
  assert.match((await ask('Analise #4601')).text, /não localizado/)
  const first = await ask(
    'Quais atendimentos estão atrasados e quem precisa de resposta agora?',
  )
  assert.equal(first.total, 8)
  assert.equal(first.rows[0].ref, '100')
  assert.equal(first.rows.length, 5)
  assert.match((await ask('Por que esse é o primeiro?')).text, /Posição 1/)
  assert.match((await ask('Analise a conversa')).text, /Boleto/)
  assert.match((await ask('O que eu poderia responder?')).text, /Rascunho/)
  const second = await ask('', { view: first.view, page: 2 })
  assert.equal(
    new Set([...first.rows, ...second.rows].map((x) => x.ref)).size,
    8,
  )
  assert.match((await ask('Transfira o atendimento')).text, /não envia/)
  assert.equal((await ask('Assumir #100', {}, 1)).token, undefined)
  const init = await ask('Assumir #100')
  assert.ok(init.token)
  assert.equal(
    (await db.query('select * from supervision_events')).rows.length,
    0,
  )
  await ask('', { confirm: init.token }, 2, 409)
  const other = await ask('Assumir #100', {}, 2)
  assert.equal((await ask('', { confirm: init.token })).result, 'claimed')
  assert.equal((await ask('', { confirm: other.token }, 2)).result, 'taken')
  await ask('', { confirm: init.token }, 0, 409)
  assert.equal((await ask('Meus acompanhamentos')).rows[0].tracker, 'gestor')
  const cancel = await ask('Assumir #101')
  await ask('', { cancel: true })
  await ask('', { confirm: cancel.token }, 0, 409)
  const stale = await ask('Assumir #101')
  r.tickets[1].outcome.state = 'confirmed'
  await save()
  assert.equal((await ask('', { confirm: stale.token })).result, 'changed')
  const old = await ask('Assumir #102')
  time += 130000
  await ask('', { confirm: old.token }, 0, 409)
  const f = await ask('Assumir #102')
  await reportFailure(db, 'Wit', 'Falha', time)
  assert.equal((await ask('', { confirm: f.token })).result, 'changed')
  assert.equal(
    (await db.query("select * from supervision_events where result='claimed'"))
      .rows.length,
    1,
  )
})
