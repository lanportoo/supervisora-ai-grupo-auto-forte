import test from 'node:test'
import assert from 'node:assert/strict'
import { triage } from '../src/triage.js'
const queues = [
  'default',
  'financeiro',
  'assistencia-24h',
  'revistoria',
  'indenizacao',
  'cancelamento',
  'eventos',
  'rastreador',
  'cobranca',
  'comercial',
  'call-center',
  'abertura-de-vidros',
  'prestadores/oficina',
  'sac/ouvidoria',
].map((queue) => ({ queue }))
const c = (text) => ({ side: 'cliente', text })
const b = (text) => ({ side: 'bot', text })
function run(history, seconds = 150, queue = 'default', list = queues) {
  return triage({ queue, seconds }, list, history, 10)
}
test('Pedidos em português, grafia, acentos e filas', () => {
  for (const [text, expected] of [
    ['Tô com pneu furado', 'assistencia-24h'],
    ['meu carro não liga', 'assistencia-24h'],
    ['carro quebrado', 'assistencia-24h'],
    ['Queria um guinxo', 'assistencia-24h'],
    ['me manda o bolleto', 'financeiro'],
    ['preciso do código de barras', 'financeiro'],
    ['segunda via do boleto', 'financeiro'],
    ['fazer a revistoria em vídeo', 'revistoria'],
    ['nova associacao', 'comercial'],
    ['pedido de indenização', 'indenizacao'],
    ['quero cancelar meu plano', 'cancelamento'],
    ['bati o carro', 'eventos'],
    ['trocar o vidro', 'abertura-de-vidros'],
    ['rastreador', 'rastreador'],
    ['prazo do reparo', 'prestadores/oficina'],
    ['negociar dívida', 'cobranca'],
    ['vou ao reclame aqui', 'sac/ouvidoria'],
    ['quero um atendente', 'call-center'],
  ])
    assert.equal(run([c(text)]).target, expected, text)
})
test('Não confundir o robô, o atendente ou uma resposta numérica com um pedido', () => {
  const r = run([
    b('Pneu furado?'),
    { side: 'outro', text: 'Guincho' },
    c('1'),
    b('Escolha uma opção'),
    b('Menu inicial'),
  ])
  assert(!r.identified)
  assert(r.signs.includes('Menu repetido pelo robô'))
})
test('Precisam de revisão pedidos ambíguos, áudios, negativas e mudanças de contexto', () => {
  for (const message of [
    'boleto e guincho',
    'já resolvi o pneu',
    'não quero guincho',
    'quero cancelar meu boleto',
    'tenho uma dúvida',
    'quantos guinchos tenho direito',
    'oi',
    '0',
  ])
    assert.equal(run([c(message)]).target, null, message)
  assert(!run([c('guincho'), { side: 'cliente', audio: true }]).identified)
  assert(
    !run([c('guincho'), b('Avalie nosso atendimento'), c('oi')]).identified,
  )
  const result = run([
    c('guincho'),
    b('Avalie nosso atendimento'),
    c('agora quero meu boleto'),
  ])
  assert.equal(result.target, 'financeiro')
  assert(result.signs.includes('Nova mensagem após pedido de avaliação'))
})
test('Urgência, revisão de legado, conta sem fila e espera são independentes', () => {
  const a = run([c('guincho')], 30, 'default', [{ queue: 'default' }])
  assert.equal(a.priority, 0)
  assert.equal(a.target, null)
  assert.equal(run([c('boleto')], 1800, 'financeiro').priority, 1)
  assert.equal(run([c('guincho')], 86400).priority, 3)
  assert.equal(
    run([c('guincho'), c('quero o boleto')], 100, 'financeiro').priority,
    2,
  )
})
test('Sinais do robô, revisão de direcionamento, privacidade e horário', () => {
  const a = run(
    [
      c('boleto'),
      b('Estamos fora do horário de atendimento'),
      b('Já direcionamos você'),
    ],
    4000,
    'comercial',
  )
  assert(a.signs.includes('Robô anunciou encaminhamento'))
  assert(a.signs.includes('Conferir direcionamento'))
  assert.match(a.action, /08h/)
  const s = JSON.stringify(
    run([
      c('Teste sigiloso 8887654321, preciso do meu boleto'),
      b('Dados confidenciais'),
    ]),
  )
  assert.doesNotMatch(s, /sigiloso|8887654321|confidenciais/i)
})
test('Distingue socorro pendente, custos e acompanhamento de sinistro', () => {
  assert.equal(run([c('meu carro foi roubado')]).priority, 0)
  assert.equal(run([c('o guincho ainda não chegou')]).priority, 0)
  assert.notEqual(run([c('qual valor para guincho')]).priority, 0)
  assert.equal(
    run([c('quero saber o status do sinistro')]).task,
    'Acompanhamento de sinistro',
  )
  assert.equal(run([c('pix')]).task, 'Assunto financeiro')
  assert.equal(
    run([c('sou consultor')], 0, 'default', [{ queue: 'sou-consultor' }])
      .target,
    'sou-consultor',
  )
  assert.equal(run([c('parcerias')]).target, null)
})
