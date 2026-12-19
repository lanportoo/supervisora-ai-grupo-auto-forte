import { ingest } from './store.js'
const texts = [
  'Meu pneu furou na estrada',
  'Pode enviar o boleto?',
  'Preciso pedir indenização',
  'Quero fazer a revistoria',
  'Quero atualizar o endereço',
  'Quero proteger meu carro',
  'Quero ser parceiro',
]
export const sectors = [
  'Assistência 24h',
  'Financeiro',
  'Eventos',
  'Vistoria',
  'Relacionamento',
  'Comercial',
  'Parcerias',
]
export function sample(now, ref, k, minutes, extra = {}) {
  const when = (m) => new Date(now - m * 60000).toISOString()
  return {
    ref: String(ref),
    operation: 'Atendimento',
    opened: when(minutes),
    changed: when(0),
    pending: when(minutes),
    state: 'pending',
    channel: 'WhatsApp 0800',
    queue: sectors[k],
    text: texts[k],
    ...extra,
  }
}
export function demoBatch(client, now) {
  const self = client.id === 'self',
    when = (m) => new Date(now - m * 60000).toISOString()
  const rows = self
    ? [
        sample(now, 8412, 0, 8, { queue: 'Default' }),
        sample(now, 8415, 2, 94, { queue: 'Avaliação', newRequest: true }),
        sample(now, 8403, 3, 54, {
          channel: 'Chat do site',
          text: 'Já enviei a revistoria, vou ao Reclame Aqui',
        }),
        sample(now, 8424, 4, 42, { answered: when(39), pending: when(35) }),
        sample(now, 8430, 1, 4),
      ]
    : [
        sample(now, 8412, 1, 175, { transferred: when(165) }),
        sample(now, 5014, 1, 870, { queue: 'Robô', opens: when(220) }),
        sample(now, 5029, 5, 18, { queue: 'Comercial', channel: 'Chat do site', followUpDue: when(8) }),
        sample(now, 5032, 6, 12, { queue: 'Default' }),
        sample(now, 5036, 0, 3, {
          queue: 'Robô',
          text: 'Preciso de guincho agora',
        }),
      ]
  for (let i = 0; i < (self ? 196 : 213); i++) {
    const age = 35 + i * 47,
      k = [1, 3, 1, 0, 2, 4, 1, 5, 6, 0, 3][i % 11],
      confirmed = i % 8 !== 0
    rows.push(
      sample(now, 10000 + i, k, age, {
        changed: when(age - 32),
        pending: null,
        transferred: i % 3 === 0 ? when(age - 4) : null,
        answered: when(age - 6 - (i % 24)),
        confirmed,
        state: confirmed ? 'resolved' : 'customer',
        score:
          confirmed && i % 3 !== 0
            ? [10, 9, 8, 9, 6, 7, 10, 4, 9, 10, 10][(i + (self ? 0 : 3)) % 11]
            : null,
        channel: i % 4 === 0 ? 'Chat do site' : 'WhatsApp 0800',
      }),
    )
  }
  return {
    client: client.id,
    source: 'Simulação',
    rows,
    pages: Math.ceil(rows.length / 50),
    total: rows.length,
  }
}
export async function seed(db, client, now) {
  const last = (
    await db.query('SELECT observed_at FROM scans ORDER BY id DESC LIMIT 1')
  ).rows[0]
  if (!last) await ingest(db, client, demoBatch(client, now), now)
}
