import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  planReview,
  completeReview,
  interval,
  fullInterval,
} from '../src/patrol.js'
import { triage } from '../src/triage.js'
const now = 10000000
const queues = [
  'default',
  'assistencia-24h',
  'financeiro',
  'revistoria',
  'call-center',
].map((queue) => ({ queue }))
const t = (i, seconds = 40) => ({ ref: String(i), queue: 'default', seconds })
const group = (tickets) => ({
  client: 'self',
  account: 'Self',
  operation: 'Self',
  provider: 'Witcom',
  tickets,
  queues,
})
const c = (text) => ({ side: 'cliente', text })
const b = (text) => ({ side: 'bot', text })
const review = (...msgs) => triage(t(1), queues, msgs, now)
const prev = (i, seconds = 40, text = 'boleto') => ({
  ...t(i, seconds),
  analysis: { ...review(c(text)), at: now - 10000 + i },
})
test('Ronda rápida seleciona novos casos, urgências, mudança de fila, limite de espera e rotação por idade', () => {
  assert.equal(fullInterval, 10 * interval)
  const last = group([
    prev(1),
    prev(2),
    prev(3),
    prev(4),
    prev(5),
    prev(6, 100, 'Pneu furado'),
  ])
  const next = group([
    t(1, 1800),
    { ...t(2), queue: 'financeiro' },
    t(3),
    t(4),
    t(5),
    t(6, 120),
    t(7),
  ])
  const plan = planReview(next, last, now, false)
  assert.deepEqual([...plan.required].sort(), ['1', '2', '3', '6', '7'])
  next.tickets[6].analysis = review(c('Boleto'))
  completeReview(next, plan)
  assert.equal(next.opened, 1)
  assert.equal(next.cached, 4)
  assert.equal(next.missed, 4)
  assert(!next.tickets[0].analysis && !next.tickets[1].analysis)
  assert.equal(next.tickets[5].analysis.priority, 0)
  assert(next.tickets[5].retry)
  assert(!next.tickets[4].retry)
})
test('Não reutilizar outra conta, destino ausente, contexto expirado, duração menor ou ticket que completou 24h', () => {
  const old = group([prev(1)])
  for (const [previous, g] of [
    [{ ...old, client: 'express' }, group([t(1)])],
    [old, { ...group([t(1)]), queues: [] }],
    [old, group([t(1, 1)])],
    [old, group([t(1, 86400)])],
    [group([prev(1, 30)]), group([t(1)])],
  ]) {
    const plan = planReview(
      g,
      previous,
      previous === old ? now : now + 3600000,
      false,
    )
    completeReview(g, plan)
    assert.equal(g.reviewed, 0)
  }
  const full = planReview(
    group([t(1), t(2, 100000)]),
    group([prev(1), prev(2, 100000)]),
    now,
    true,
  )
  assert.equal(full.required.size, 2)
})
test('Pedidos anteriores continuam visíveis diante de respostas curtas, sem misturar atendimentos', () => {
  for (const msg of [
    'ainda estou aguardando',
    'alguém aí?',
    'urgente',
    'atendente',
    'Sou associado',
    '2',
    'PFV',
  ]) {
    const r = review(c('meu pneu estourou'), b('Escolha uma opção'), c(msg))
    assert.equal(r.priority, 0, msg)
    assert.equal(r.target, 'assistencia-24h')
  }
  for (const last of [
    'já consegui',
    'não preciso mais',
    'deu certo',
    'já me atenderam',
    'pode encerrar',
    'foi engano',
    'Não quero guincho',
    'quero o boleto',
  ])
    assert.notEqual(review(c('guincho'), c(last)).priority, 0, last)
  assert(
    !review(c('guincho'), { side: 'outro', text: 'ok' }, c('oi')).identified,
  )
  assert(
    !review(c('guincho'), b('Avalie nosso atendimento'), c('oi')).identified,
  )
  assert.equal(
    review(c('boleto'), c('quero falar com um atendente')).target,
    'financeiro',
  )
  assert.equal(
    review(
      c(
        'por favor alguém pode me mandar a linha digitável para pagar antes de vencer?',
      ),
    ).target,
    'financeiro',
  )
})
test('Sinal de urgência explícito sem inventar setor, e limites para evitar alarme indevido', () => {
  const r = review(c('urgente'))
  assert.equal(r.priority, 0)
  assert(!r.target && !r.identified)
  for (const msg of [
    'como funciona o guincho',
    'quanto custa o guincho',
    'o guincho já chegou',
    'não preciso mais de chaveiro',
    'só quero saber se cobre guincho',
    'quantos guinchos tenho direito',
    'guincho e boleto',
  ])
    assert.notEqual(review(c(msg)).priority, 0, msg)
  assert.equal(
    review(c('Trancado fora do carro, quero um chaveiro')).priority,
    0,
  )
})
test('Não confundir resposta ao menu com adesão, nem pedido de documento com boleto', () => {
  for (const text of [
    'Sou associado',
    'Associados',
    'já sou associado',
    'segunda via da carteirinha',
    '2ª via do meu contrato',
    'poderia agendar um guincho para amanhã?',
  ])
    assert.equal(review(c(text)).identified, false, text)
  assert.equal(
    review(c('Preciso do boleto'), b('Escolha uma opção'), c('Sou associado'))
      .target,
    'financeiro',
  )
  assert.equal(
    review(c('estão cobrando o boleto que já paguei')).task,
    'Cobrança ou negociação',
  )
})
test('Alertar sobre pane, demora de socorro e furto acompanhado de outro pedido', () => {
  for (const text of [
    'meu carro foi furtado e preciso do rastreador',
    'o guincho nunca chegou',
    'estou no acostamento sem combustível',
    'deu pane no meu carro na BR 040',
  ])
    assert.equal(review(c(text)).priority, 0, text)
})
