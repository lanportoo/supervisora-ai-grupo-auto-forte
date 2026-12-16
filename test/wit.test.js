import test from 'node:test'
import assert from 'node:assert/strict'
import { seconds, operations, reconcile } from '../src/wit.js'
import { open, saveQueue, snapshot, reportFailure } from '../src/store.js'
import { clients } from '../src/config.js'
const summary = {
  ...operations.self,
  type: 'summary',
  headers: [
    'Fila',
    'Em atendimento',
    'Em fila',
    'Finalizados',
    'Agentes disponíveis',
    'Agentes online',
  ],
  start: 1,
  end: 1,
  total: 1,
  rows: [
    {
      queue: 'default',
      active: '10',
      waiting: '2',
      available: '0',
      online: '0',
    },
  ],
}
const first = {
  ...operations.self,
  type: 'waiting',
  headers: ['', 'Ticket', 'Cliente', 'Fila', 'Em fila'],
  start: 1,
  end: 1,
  total: 2,
  rows: [
    {
      ref: '123',
      queue: 'default',
      duration: '01:12:42',
      private: 'never store',
    },
  ],
}
const second = {
  ...first,
  start: 2,
  end: 2,
  rows: [{ ref: '456', queue: 'default', duration: '73d 23:35:27' }],
}
test('Duração em dias e horas, sem estimar abertura', () => {
  assert.equal(seconds('73d 23:35:27'), 73 * 86400 + 23 * 3600 + 35 * 60 + 27)
  assert.equal(seconds('00:01:59'), 119)
  assert.throws(() => seconds('01:99:12'))
})
test('Conferência de conta, operação, provedor e todas as páginas', () => {
  for (const k of ['account', 'operation', 'provider'])
    assert.throws(
      () => reconcile('self', [summary, first, { ...second, [k]: 'outra' }]),
      /identity/,
    )
  assert.throws(() => reconcile('self', [summary, first]), /total/)
  assert.throws(
    () => reconcile('self', [summary, first, { ...second, rows: first.rows }]),
    /total/,
  )
  assert.throws(
    () =>
      reconcile('self', [
        { ...summary, rows: [{ ...summary.rows[0], waiting: '3' }] },
        first,
        second,
      ]),
    /mismatch/,
  )
})
test('Leitura preservada em falha, sem texto, sem clientes e sem soluções fictícias', async () => {
  const db = await open(clients[0], ':memory:')
  try {
    const data = reconcile('self', [summary, first, second])
    await saveQueue(db, clients[0], data)
    await assert.rejects(
      saveQueue(db, clients[1], { ...data, client: 'express' }),
    )
    const s = await snapshot(db, clients[0])
    assert.equal(s.live.tickets.length, 2)
    assert.equal(s.tickets.length, 0)
    assert(!s.stale)
    assert(!JSON.stringify(s).includes('never store'))
    await reportFailure(db, 'Wit Desk', 'Sessão pendente')
    const after = await snapshot(db, clients[0])
    assert(after.stale)
    assert.deepEqual(after.live, s.live)
  } finally {
    await db.close()
  }
})

test('O rodapé do Wit aceita intervalo ou a última linha isolada', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/wit.js', import.meta.url), 'utf8')
  const pattern = source.match(
    /const pattern = isWaiting\s*\? \/(.+?)\/\s*\n/,
  )[1]
  const footer = new RegExp(pattern)
  for (const [sample, start, end, total] of [
    ['1–15 de 16 tickets', 1, 15, 16],
    ['16 de 16 tickets', 16, 16, 16],
    ['1 de 1 ticket', 1, 1, 1],
  ]) {
    const match = footer.exec(sample)
    assert.deepEqual(
      [+match[1], +(match[2] ?? match[1]), +match[3]],
      [start, end, total],
    )
  }
  assert.equal(footer.test('1–15 de 16 agentes'), false)
})

test('Exige conciliação com o total por fila mesmo em uma fila vazia', () => {
  const zero = { ...first, rows: [], end: 0, total: 0 }
  assert.throws(() => reconcile('self', [summary, zero]), /mismatch/)
  assert.equal(
    reconcile('self', [
      { ...summary, rows: [{ ...summary.rows[0], waiting: '0' }] },
      zero,
    ]).tickets.length,
    0,
  )
})

test('A indicação de transferência não altera a fila nem expõe o destinatário', () => {
  const read = (queue) =>
    reconcile('self', [
      summary,
      first,
      { ...second, rows: [{ ...second.rows[0], queue }] },
    ])
  const data = read('default\nTransferido para Pessoa Fictícia')
  assert.equal(data.tickets[1].queue, 'default')
  assert.equal(data.tickets[1].transferred, true)
  assert(!JSON.stringify(data).includes('Pessoa Fictícia'))
  assert.throws(() => read('default\noutra'), /queue/)
  assert.throws(() => read('default\nTransferido para x\noutra'), /queue/)
  assert.throws(() => read('outra\nTransferido para alguém'), /mismatch/)
})
