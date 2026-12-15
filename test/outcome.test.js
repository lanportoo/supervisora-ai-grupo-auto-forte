import test from 'node:test'
import assert from 'node:assert/strict'
import { assess, decision } from '../src/outcome.js'
import { track, restore, parseAudit } from '../src/checkpoint.js'
import { operations } from '../src/wit.js'
import { open, saveQueue } from '../src/store.js'
import { clients } from '../src/config.js'
const c = (text) => ({ side: 'cliente', text, time: '06:38' })
const a = (text) => ({ side: 'agent', text, time: '07:12' })
const b = (text) => ({ side: 'bot', text, time: '06:39' })
const status = (ms, extras = {}) =>
  decision({ ...extras, analysis: { evidence: assess(ms, 50) } })
test('Atribuição, bot, fila vazia e avaliação não comprovam resposta ou solução', () => {
  const r = status(
    [
      c('ajuda'),
      b('problema resolvido'),
      b('Avalie nosso atendimento'),
      c('10'),
    ],
    { audit: { tag: 'assigned', status: 'open' } },
  )
  assert.deepEqual(r, {
    human: 'unseen',
    state: 'unknown',
    reason: 'none',
    status: 'open',
  })
  assert.equal(decision({ leftAt: 22 }).state, 'unknown')
  assert.equal(status([a('Vou conferir'), c('Obrigado')]).human, 'yes')
  assert.equal(status([a('Vou conferir'), c('Obrigado')]).state, 'unknown')
  assert.equal(status([a('Seu problema foi resolvido?')]).state, 'unknown')
  assert.equal(
    status([a('Quando o problema for resolvido, avise')]).state,
    'unknown',
  )
  assert.equal(status([a('Problema resolvido')]).state, 'reported')
})
test('Confirmações, perguntas, negativas e retorno ao robô', () => {
  for (const text of [
    'Sim, foi resolvido',
    'Resolvido, obrigado!',
    'Agora deu certo',
    'Consegui resolver',
  ])
    assert.equal(status([a('enviei'), c(text)]).state, 'confirmed', text)
  for (const text of [
    'não resolveu',
    'Não foi resolvido',
    'sem retorno',
    'não deu certo',
    'Ainda não recebi',
    'Não consegui resolver',
  ])
    assert.equal(
      status([a('Problema resolvido'), c(text)]).state,
      'pending',
      text,
    )
  for (const text of [
    'foi resolvido?',
    'Se der certo aviso',
    'obrigado',
    'Ok',
    '10',
    'Resolvido, mas preciso do boleto',
  ])
    assert.equal(status([c(text)]).state, 'unknown', text)
  const r = status([
    a('Olá'),
    c('resolvido'),
    b('Avalie nosso atendimento'),
    c('Agora preciso de guincho'),
  ])
  assert.equal(r.reason, 'return')
  assert.equal(r.human, 'unseen')
  assert.equal(
    status([c('resolvido'), { side: 'cliente', audio: true }]).state,
    'unknown',
  )
})
test('Encerramento administrativo, conflito e releitura incompleta', () => {
  const audit = { status: 'closed' }
  assert.equal(status([a('olá')], { leftAt: 4, audit }).reason, 'closed')
  assert.equal(status([c('Resolvido')], { audit }).state, 'conflict')
  assert.equal(status([c('Resolvido')], { retry: true }).state, 'unknown')
  assert.equal(
    status([c('Resolvido')], { reappeared: 49, priorConfirmation: '06:38' })
      .state,
    'unknown',
  )
  const saved = assess([c('Documento privado'), a('Olá'), c('Não recebi')])
  assert(!JSON.stringify(saved).includes('Documento'))
  assert.equal(
    status([c('Resolvido')], {
      leftAt: 4,
      audit: { ...audit, evidence: saved, tag: 'resolved' },
    }).state,
    'pending',
  )
})
test('Conferência exata de referência, operação, conta e hora de abertura', () => {
  const sample = {
    account: true,
    operation: operations.self.operation,
    ref: '111',
    state: 'Em aberto',
    opened: '14/12/26\n\n06:38',
    updated: '14/12/2026\n08:48',
    tag: 'Ticket atribuído a um novo usuário',
  }
  const parse = (s) =>
    parseAudit({ ...sample, ...s }, operations.self, '111', 50)
  assert.equal(parse({}).opened, Date.parse('2026-12-14T09:38:00Z'))
  assert.equal(parse({}).tag, 'assigned')
  for (const wrong of [
    { ref: '1110' },
    { account: false },
    { state: 'Incerto' },
    { operation: operations.express.operation },
  ])
    assert.equal(parse(wrong), null)
})
const sample = (tickets = [], client = 'self') => ({
  ...operations[client],
  client,
  tickets,
  pages: 2,
  queues: [],
})
test('Saída, troca de conta, reaparecimento e expiração do acompanhamento', () => {
  const current = track(
    sample([
      { ref: '222', queue: 'default', seconds: 10, audit: { status: 'open' } },
    ]),
    null,
    12000,
  )
  assert.equal(current.tickets[0].since, 2000)
  const next = track(sample(), current, 18000)
  assert.equal(next.followUp.length, 1)
  assert.equal(next.followUp[0].audit, undefined)
  assert.equal(track(sample([], 'express'), current, 18000).followUp.length, 0)
  const back = track(sample([{ ref: '222', seconds: 5 }]), next, 22000)
  assert.equal(back.followUp.length, 0)
  assert.equal(back.tickets[0].reappeared, 22000)
  assert.equal(track(sample(), next, 18000 + 86400000).followUp.length, 0)
})
test('Recupera saídas de coletas anteriores e preserva a leitura após reinicialização', async () => {
  const now = Date.now(),
    db = await open(clients[0], ':memory:')
  try {
    await saveQueue(
      db,
      clients[0],
      sample([{ ref: '345', seconds: 10 }]),
      now - 8000,
    )
    await saveQueue(db, clients[0], sample(), now - 4000)
    const saved = await restore(db, clients[0], now)
    assert.equal(saved.followUp.length, 1)
    assert.equal(saved.followUp[0].leftAt, now - 4000)
    const next = track(sample(), saved, now)
    await saveQueue(db, clients[0], next, now)
    assert.deepEqual(
      (await restore(db, clients[0], now)).followUp,
      next.followUp,
    )
    assert.equal(await restore(db, clients[1], now), null)
  } finally {
    await db.close()
  }
})
test('Não transportar respostas de outra data, nem confirmar um pedido antes da fila', async () => {
  const { currentHistory } = await import('../src/outcome.js')
  const since = Date.parse('2026-12-14T10:12:00-03:00')
  const at = since + 3600000
  const messages = [
    { ...a('Bom dia'), date: '10/12/2026' },
    { ...c('Resolvido'), date: '10/12/2026' },
    { ...c('Atendimento humano'), time: '10:12' },
    { ...b('Encaminhado'), time: '10:12' },
  ]
  const active = currentHistory(messages, { since }, at)
  assert.equal(active.length, 2)
  const classify = (list) =>
    decision({ analysis: { evidence: assess(list, at, since) } })
  assert.equal(classify(active).human, 'unseen')
  assert.equal(classify([a('Olá'), c('Resolvido'), ...active]).human, 'prior')
  assert.equal(classify([a('Olá'), c('Resolvido'), ...active]).state, 'unknown')
  assert.equal(
    classify([...active, { ...a('Olá'), time: '10:15' }]).human,
    'yes',
  )
  assert.equal(
    classify([...active, { side: 'outro', text: 'Mensagem sem assinatura' }])
      .human,
    'unknown',
  )
})
test('Um documento em análise não deve ser classificado como assistência na estrada', async () => {
  const { triage } = await import('../src/triage.js')
  const result = triage(
    { queue: 'indenizacao', seconds: 1320 },
    [],
    [c('Solicito minuta de transferência'), c('O cartório está aguardando')],
  )
  assert.notEqual(result.priority, 0)
  assert.notEqual(result.task, 'Assistência na estrada')
})
