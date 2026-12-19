import { assess, decision } from '../src/outcome.js'
const agent = (text) => ({ side: 'agent', text, time: '14:56' })
import { readFileSync, writeFileSync } from 'node:fs'
import { triage } from '../src/triage.js'
import { operations } from '../src/wit.js'
const at = Date.parse('2026-12-14T15:00:00-03:00')
const bot = (text) => ({ side: 'bot', text })
const client = (text) => ({ side: 'cliente', text, time: '14:58' })
const examples = {
  self: [
    [
      'default',
      320,
      [
        bot('Escolha uma opção'),
        client('pneu furado'),
        bot('Escolha uma opção'),
        client('ainda estou aguardando'),
      ],
    ],
    [
      'call-center',
      30120,
      [
        client('segunda via do boleto'),
        bot('Estamos fora do horário de atendimento'),
        agent('Vou conferir'),
        client('Não recebi'),
      ],
    ],
    [
      'financeiro',
      2320,
      [bot('Avalie nosso atendimento'), client('pedido de indenização')],
    ],
    [
      'revistoria',
      789,
      [
        client('link da revistoria por vídeo'),
        agent('Link enviado'),
        client('Agora deu certo, obrigado'),
      ],
    ],
    ['default', 930, [{ side: 'cliente', audio: true }]],
  ],
  express: [
    [
      'default',
      680,
      [
        client('preciso de guincho'),
        agent('Assistência acionada'),
        client('Resolvido, obrigado'),
      ],
    ],
    [
      'financeiro',
      3760,
      [client('me manda o boleto'), bot('Já direcionamos você')],
    ],
    ['comercial', 838, [client('cotação'), agent('Solicitação resolvida')]],
    ['call-center', 367500, [client('falar com atendente')]],
    ['default', 86500, null],
  ],
}
const list = Object.entries(examples).map(([id, items]) => {
  const queues = [
    'default',
    'call-center',
    'financeiro',
    'comercial',
    'eventos',
    ...(id === 'self'
      ? ['assistencia-24h', 'revistoria', 'indenizacao']
      : ['sac/ouvidoria']),
  ].map((queue) => ({ queue, online: queue === 'default' ? 0 : 2 }))
  const tickets = items.map(([queue, seconds, messages], n) => {
    const t = { ref: String((id === 'self' ? 100 : 200) + n), queue, seconds }
    if (messages)
      t.analysis = {
        ...triage(t, queues, messages, at),
        evidence: assess(messages, at, at - seconds * 1000),
      }
    t.since = at - seconds * 1000
    if (n < 4)
      t.audit = {
        at,
        status: 'open',
        opened: t.since - 900000,
        updated: at - 60000,
        tag: n === 1 ? 'assigned' : 'queued',
      }
    if (queue === 'default') t.routing = id==='self' && n===0
      ? {state:'unavailable',target:'assistencia-24h'} : {state:'review',target:null}
    t.outcome = decision(t)
    return t
  })
  const followUp = tickets.slice(1, 4).map((original, n) => {
    const messages = [
      [client('pedido'), agent('Estou conferindo')],
      [client('pedido'), bot('Avalie o atendimento')],
      [agent('Concluído'), client('Funcionou, obrigado')],
    ][n]
    const t = {
      ...original,
      ref: String(Number(original.ref) + 50),
      leftAt: at - 60000,
      ...(n === 0 && id === 'express'
        ? {
            queue: 'default',
            routing: {
              state: 'assigned',
              at: at - 90000,
              target: 'financeiro',
            },
          }
        : {}),
      audit: {
        ...original.audit,
        status: n ? 'closed' : 'open',
        evidence: assess(messages, at),
      },
    }
    t.outcome = decision(t)
    return t
  })
  const live = {
    intervalMs: 180000,
    cycle: 'full',
    followUp,
    ...operations[id],
    client: id,
    queues,
    tickets,
    reviewed: tickets.filter((t) => t.analysis).length,
    at,
  }
  return {
    id,
    name: live.account,
    tickets: [],
    success: at,
    scan: {
      observed_at: at,
      observed: tickets.length,
      total: tickets.length,
      pages: 2,
      source: 'Exemplo fictício',
    },
    live,
  }
})
const read = (file) =>
  readFileSync(new URL('../public/' + file, import.meta.url), 'utf8')
const js = read('app.js')
  .replace(
    /async function logout\(\) \{[\s\S]*?\ndocument\s*\.querySelectorAll\('nav button'\)/,
    () =>
      'function load(){payload=' +
      JSON.stringify({ list, time: at, demo: false }) +
      ";select('org',payload.list.map(c=>[c.id,c.name]),'Todas as associações');render()}\ndocument.querySelectorAll('nav button')",
  )
  .replace(
    "payload.demo ? 'Dados simulados' : 'Somente leitura'",
    "'Dados fictícios'",
  )
  .replace('Consulta ao banco', 'Prévia local sem conexão com a Mundiale')
  .replace('Leitura atual', 'Simulação')
  .replace('setInterval(load, 15000)', '')
if (js.includes('fetch(')) throw Error('prévia deve operar offline')
const html = read('index.html')
  .replace('<link rel="stylesheet" href="/chat.css" />','')
  .replace('<script type="module" src="/chat.js"></script>','')
  .replace(/<link rel="(?:canonical|icon|apple-touch-icon)"[^>]+>/g,'')
  .replace(/<meta (?:property="og:|name="twitter:)[^>]+>/g,'')
  .replace('</head>',()=>'<link rel="icon" href="data:image/svg+xml,'+encodeURIComponent(read('favicon.svg'))+'"></head>')
  .replace(
    '<link rel="stylesheet" href="/style.css" />',
    () => '<style>' + read('style.css') + '</style>',
  )
  .replace('<script type="module" src="/app.js"></script>', '')
  .replace('</body>', () => '<script>' + js + '</script></body>')
  .replace('Atualizar painel', 'Rever simulação')
  .replace('Conectando…', 'Simulação')
writeFileSync(process.argv[2] || 'Previa-triagem.html', html)
