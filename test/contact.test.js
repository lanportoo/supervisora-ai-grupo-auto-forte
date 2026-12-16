import test from 'node:test'
import assert from 'node:assert/strict'
import { contactDraft, afterTransfer } from '../src/contact.js'
import { question } from '../src/intent.js'
import { assess } from '../src/outcome.js'
import { selectAgent, intervene } from '../src/routing.js'
import { operations } from '../src/wit.js'

const now = Date.parse('2026-03-03T13:30:00-03:00')
const base = {
  ref: '48',
  queue: 'default',
  since: now - 30000,
  audit: { at: now, status: 'open', tag: 'queued', opened: now - 60000 },
  outcome: { human: 'unseen', state: 'unknown', status: 'open' },
  analysis: { contactSafe: true, at: now, evidence: {}, identified: false },
  intent: { kind: 'clarify' },
}
test('Rascunho após leitura segura, sem pergunta repetida nem promessa de transferência', () => {
  assert.equal(contactDraft(base, 'clarify', now), question)
  for (const change of [
    { transferred: true },
    { routing: { at: now } },
    { reappeared: now },
    { retry: true },
    { since: now - 3600000 },
    { audit: { ...base.audit, tag: 'assigned' } },
    { analysis: { ...base.analysis, contactSafe: false } },
    { analysis: { ...base.analysis, evidence: { priorAgent: true } } },
    { outcome: { ...base.outcome, human: 'yes' } },
  ])
    assert.equal(contactDraft({ ...base, ...change }, 'clarify', now), null)
  const clear = {
    ...base,
    analysis: { ...base.analysis, target: 'financeiro', identified: true },
    intent: { kind: 'clear', target: 'financeiro' },
  }
  assert.match(contactDraft(clear, 'unavailable', now), /Recebi seu pedido/)
  assert.equal(contactDraft(clear, 'ready', now), null)
  assert.equal(
    selectAgent(
      [
        {
          name: 'Supervisora de Atendimento',
          queues: ['financeiro'],
          status: 'Online',
          limit: 2,
          active: 0,
        },
      ],
      'financeiro',
    ),
    undefined,
  )
})
test('O leitor não assume o ticket nem inicia o chat para esclarecer o pedido', async () => {
  const at = Date.now()
  const t = {
    ...base,
    since: at - 30000,
    audit: { ...base.audit, at, opened: at - 60000 },
    analysis: { ...base.analysis, at },
  }
  const r = {
    client: 'self',
    ...operations.self,
    tickets: [t],
    followUp: [],
    queues: [],
  }
  await intervene(
    null,
    { exec: async () => {}, query: async () => ({ rows: [] }) },
    r,
    true,
  )
  assert.equal(t.routing.draft, question)
  assert.equal(r.routing.attempted, 0)
  assert.equal(r.routing.clarification, false)
  t.transferred = true
  await intervene(
    null,
    { exec: async () => {}, query: async () => ({ rows: [] }) },
    r,
    true,
  )
  assert.equal(t.routing.draft, undefined)
})
test('Somente resposta humana com hora posterior comprova atendimento após transferência', () => {
  const start = now - 16 * 60000 + 3000
  const check = (history, change = {}) =>
    afterTransfer(
      {
        routing: { at: start },
        leftAt: start + 1000,
        audit: {
          tag: 'assigned',
          status: 'open',
          evidence: assess(history, now, start - 600000),
        },
        ...change,
      },
      now,
      15,
    )
  const msg = (time, side = 'agent') => ({ time, side, text: 'Olá' })
  assert.equal(check([msg('13:15', 'bot')]), 'late')
  assert.equal(check([msg('13:14')]), 'verify')
  assert.equal(check([msg('13:13')]), 'verify')
  assert.equal(check([msg('13:15')]), 'answered')
  assert.equal(check([msg('13:15')], { retry: true }), 'verify')
  assert.equal(check([msg('13:15')], { audit: { tag: 'assigned' } }), 'verify')
  assert.equal(
    check([msg('13:15', 'cliente')], { routing: { at: now - 3000 } }),
    'waiting',
  )
})
