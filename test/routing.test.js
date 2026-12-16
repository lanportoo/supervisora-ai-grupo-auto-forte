import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { intent } from '../src/intent.js'
import {
  allowed,
  selectAgent,
  reserve,
  dispatch,
  roster,
  seek,
} from '../src/routing.js'
import { operations, url } from '../src/wit.js'
import { open } from '../src/store.js'
import { clients } from '../src/config.js'
import { intervene } from '../src/routing.js'
const now = Date.now(),
  time = new Date(now - 10800000).toISOString().slice(11, 16)
const message = (text) => ({ text, time, side: 'cliente' })
const q = [
  { queue: 'financeiro', available: 1, online: 1 },
  { queue: 'default', available: 0, online: 1 },
]
const t = {
  ref: '144',
  queue: 'default',
  seconds: 2,
  since: now - 2000,
  intent: { kind: 'clear', target: 'financeiro' },
  analysis: {
    at: now,
    evidence: {},
    identified: true,
    target: 'financeiro',
    task: 'Boleto ou segunda via',
  },
  outcome: { human: 'unseen', state: 'unknown', status: 'open' },
  audit: { at: now, status: 'open', tag: 'queued', opened: now - 60000 },
}
test('Só roteia pedido explícito, atual e sem conflito para setor disponível', () => {
  assert.equal(allowed(t, q, now), 'ready')
  for (const override of [
    { transferred: true },
    { reused: true },
    { retry: true },
    { attempt: now + 1 },
    { priorConfirmation: 'unknown' },
    { audit: { ...t.audit, tag: null } },
    { analysis: { ...t.analysis, evidence: { reason: 'media' } } },
    { leftAt: now },
    { queue: 'financeiro' },
    { intent: { kind: 'clear', target: 'outro' } },
    { since: now - 86400000 },
    { outcome: { ...t.outcome, human: 'yes' } },
    { outcome: { ...t.outcome, state: 'confirmed' } },
    { audit: { ...t.audit, tag: 'assigned' } },
    { audit: { ...t.audit, at: now - 190000 } },
  ])
    assert.notEqual(allowed({ ...t, ...override }, q, now), 'ready')
  assert.equal(allowed(t, [{ ...q[0], available: 0 }], now), 'unavailable')
  for (const phrase of [
    'não preciso do boleto',
    'boleto ou guincho',
    'cancelar o boleto',
    'já paguei o boleto',
    'Resolvido',
    'enviaram o boleto errado',
  ])
    assert.equal(intent([message(phrase)], t, now).kind, 'review')
  assert.equal(
    intent([message('preciso do boleto'), message('aguardando')], t, now)
      .target,
    'financeiro',
  )
  assert.equal(intent([message('olá')], t, now).kind, 'clarify')
  assert.equal(
    intent(
      [message('olá'), { side: 'bot', text: 'Como posso ajudar?' }],
      t,
      now,
    ).kind,
    'review',
  )
  assert.equal(
    intent([message('preciso de uma coisa diferente'), message('olá')], t, now)
      .kind,
    'review',
  )
})
test('Agentes sem vínculo, pausados, sem capacidade, já selecionados ou homônimos ficam de fora', () => {
  const a = {
    name: 'Agente A',
    active: 1,
    limit: 4,
    status: 'Online',
    queues: ['financeiro'],
  }
  assert.equal(
    selectAgent([a, { ...a, name: 'Agente B', active: 2 }], 'financeiro').name,
    a.name,
  )
  assert(!selectAgent([a, a], 'financeiro'))
  assert(!selectAgent([a], 'financeiro', new Set([a.name])))
  assert(!selectAgent([a, { ...a, name: 'B', queues: ['outra'] }], 'default'))
  assert(
    !selectAgent(
      [
        { ...a, status: 'Pausa' },
        { ...a, name: 'B', active: 4 },
      ],
      'financeiro',
    ),
  )
})
test('Reserva durável única por ticket com validação do banco e da operação', async () => {
  const db = await open(clients[0], ':memory:')
  const r = { client: 'self', ...operations.self, tickets: [], followUp: [] }
  try {
    await intervene(null, db, r, false)
    assert.equal(await reserve(db, r, t), true)
    assert.equal(await reserve(db, r, t), false)
    assert.equal(
      await reserve(db, { client: 'express', ...operations.express }, t),
      false,
    )
  } finally {
    await db.close()
  }
})
const exe = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  'Transferência em interface simulada só após releitura e seleção exata de setor e atendente',
  { skip: !existsSync(exe) && !existsSync(chromium.executablePath()) },
  async () => {
    const browser = await chromium.launch({
      executablePath: existsSync(exe) ? exe : chromium.executablePath(),
    })
    try {
      const p = await browser.newPage(),
        staff = await browser.newPage()
      const top =
        '<meta charset="utf-8"><button>Self Proteção Veicular</button><button aria-label="Operação">Self Atendimento</button><button aria-label="Provedor">Witcom</button>'
      const fixture =
        top +
        '<table><thead><tr><th></th><th>Ticket</th><th>Cliente</th><th>Fila</th><th>Em fila</th></tr></thead><tbody><tr><td></td><td>144</td><td></td><td>default</td><td>00:00:02</td></tr></tbody></table><button onclick="hist.showModal()">Ver histórico do ticket 144</button><dialog id="hist"><section><div><div class="rounded-2xl rounded-bl-none"><p>Preciso do boleto</p></div></div><span>' +
        time +
        '</span></section><button onclick="hist.close()">Fechar</button></dialog><button onclick="form1.showModal()">Transferir atendimento do ticket 144</button><dialog id="form1" aria-label="Transferir ticket #144"><button role="combobox" aria-label="Selecione a operação">Self Atendimento</button><button id="fila" role="combobox" aria-label="Selecione a fila de atendimento*">default</button><button id="pessoa" role="combobox" aria-label="Selecione o atendente">--</button><button role="option" onclick="fila.textContent=this.textContent">financeiro</button><button role="option" onclick="pessoa.textContent=this.textContent">Agente Um</button><button onclick="form1.close();document.querySelector(' +
        "'output'" +
        ').textContent=' +
        "'Ticket transferido com sucesso'" +
        '">Transferir</button></dialog><output></output>'
      const agents =
        top +
        '<table><thead><tr><th>Agente</th><th>Status</th><th>Filas</th><th>Em atendimento</th></tr></thead><tbody><tr><td>A<br>Agente Um</td><td>Online<br>05:40</td><td>cobranca<br><button aria-label="Mais 1: financeiro">+1</button></td><td>1 / 30</td></tr></tbody></table>'
      for (const [tab, html] of [
        [p, fixture],
        [staff, agents],
      ]) {
        await tab.route('**/*', (r) =>
          r.fulfill({ body: html, contentType: 'text/html' }),
        )
        await tab.goto(url)
      }
      const r = { client: 'self', ...operations.self, queues: q, pages: 2 }
      let count = 0
      const db = {
        query: async (sql) => {
          if (sql.startsWith('INSERT')) count++
          return { rows: [{}] }
        },
      }
      // Uma tabela sem vaga não pode gerar tentativa.
      await staff
        .locator('tbody td:last-child')
        .evaluate((el) => (el.textContent = '30 / 30'))
      assert.equal(await dispatch(p, staff, db, r, t, new Set()), 'unavailable')
      assert.equal(count, 0)
      await staff
        .locator('tbody td:last-child')
        .evaluate((el) => (el.textContent = '1 / 30'))
      const cell = p.locator('tbody tr td:nth-child(4)')
      await cell.evaluate((el) => {
        el.innerHTML =
          '<div>default</div><div>Transferido para Equipe Exemplo</div>'
      })
      assert.equal(await dispatch(p, staff, db, r, t, new Set()), 'changed')
      assert.equal(count, 0)
      await cell.evaluate((el) => {
        el.textContent = 'default'
      })
      let reads = 0
      const changedStaff = {
        url: () => staff.url(),
        evaluate: async (...args) => {
          if (++reads === 2)
            await staff
              .locator('tbody td:last-child')
              .evaluate((el) => (el.textContent = '30 / 30'))
          return staff.evaluate(...args)
        },
      }
      assert.equal(
        await dispatch(p, changedStaff, db, r, t, new Set()),
        'unavailable',
      )
      assert.equal(count, 0)
      assert.equal(await p.locator('#form1').isVisible(), false)
      await staff
        .locator('tbody td:last-child')
        .evaluate((el) => (el.textContent = '1 / 30'))
      await p.locator('#fila').evaluate((el) => (el.textContent = 'default'))
      assert.equal(await dispatch(p, staff, db, r, t, new Set()), 'sent')
      assert.equal(count, 1)
      await p
        .locator('#hist p')
        .evaluate((e) => (e.textContent = 'Agora preciso de guincho'))
      assert.equal(await dispatch(p, staff, db, r, t, new Set()), 'changed')
      assert.equal(count, 1)
    } finally {
      await browser.close()
    }
  },
)
test('A mudança de fila não confirma agente e o registro impede reenvio', async () => {
  const ticket = structuredClone(t)
  const r = {
    client: 'self',
    ...operations.self,
    tickets: [ticket],
    queues: q,
    followUp: [],
  }
  const row = {
    ref: t.ref,
    target: 'financeiro',
    state: 'sent',
    requested_at: new Date(now - 3000),
  }
  const db = {
    exec: async () => {},
    query: async (sql, params) => {
      if (sql.startsWith('SELECT')) return { rows: [row] }
      assert.ok(sql.startsWith('UPDATE'))
      row.state = params[3]
      return { rows: [] }
    },
  }
  await intervene(null, db, r, true)
  assert.equal(ticket.routing.state, 'sent')
  assert.equal(r.routing.attempted, 0)
  ticket.queue = 'financeiro'
  await intervene(null, db, r, true)
  assert.equal(ticket.routing.state, 'moved')
  r.tickets = []
  ticket.leftAt = now
  ticket.audit.tag = 'assigned'
  r.followUp = [ticket]
  await intervene(null, db, r, true)
  assert.equal(ticket.routing.state, 'assigned')
  ticket.queue = 'default'
  delete ticket.leftAt
  r.followUp = []
  r.tickets = [ticket]
  await intervene(null, db, r, true)
  assert.equal(ticket.routing.state, 'checking')
  assert.equal(r.routing.attempted, 0)
})
test(
  'Busca atendentes em todas as páginas, rejeita homônimos e volta à página do ticket',
  {
    skip: !existsSync(exe) && !existsSync(chromium.executablePath()),
  },
  async () => {
    const browser = await chromium.launch({
      executablePath: existsSync(exe) ? exe : chromium.executablePath(),
    })
    try {
      const p = await browser.newPage()
      const cfg = operations.express
      const top =
        '<meta charset="utf-8"><button>' +
        cfg.account +
        '</button><button aria-label="Operação">' +
        cfg.operation +
        '</button><button aria-label="Provedor">' +
        cfg.provider +
        '</button>'
      const navigation =
        '<button id="prev" onclick="go(1)">Página anterior</button><button id="next" onclick="go(2)">Próxima página</button>'
      const staff =
        top +
        navigation +
        '<table><thead><tr><th>Agente</th><th>Status</th><th>Filas</th><th>Em atendimento</th></tr></thead><tbody><tr><td id="agent"></td><td>Online</td><td>financeiro</td><td id="load"></td></tr></tbody></table><p id="footer"></p>' +
        '<script>function go(i){agent.textContent=i===1?"Um":"Dois";load.textContent=i===1?"3 / 3":"1 / 3";footer.textContent=i+" de 2 agentes";prev.disabled=i===1;next.disabled=i===2}go(1)</script>'
      await p.route('**/*', (r) =>
        r.fulfill({ body: staff, contentType: 'text/html' }),
      )
      await p.goto(url)
      const people = await roster(p, cfg)
      assert.equal(people.length, 2)
      assert.equal(selectAgent(people, 'financeiro').name, 'Dois')
      assert.equal(await roster(p, operations.self), null)
      await p.evaluate(() => {
        const change = window.go
        window.go = (i) => {
          change(i)
          document.querySelector('#agent').textContent = 'Um'
        }
      })
      assert.equal(selectAgent(await roster(p, cfg), 'financeiro'), undefined)
      await p.setContent(
        top +
          navigation +
          '<table><thead><tr><th></th><th>Ticket</th><th>Cliente</th><th>Fila</th><th>Em fila</th></tr></thead><tbody><tr><td></td><td id="ref"></td><td></td><td>default</td><td>00:00:02</td></tr></tbody></table>' +
          '<script>function go(i){ref.textContent=i===1?"144":"222";prev.disabled=i===1;next.disabled=i===2}go(2)</script>',
      )
      assert.equal(await seek(p, cfg, t, 2), true)
      assert.equal(await seek(p, cfg, { ref: '222' }, 2), true)
      assert.equal(await seek(p, cfg, { ref: '999' }, 2), false)
    } finally {
      await browser.close()
    }
  },
)
