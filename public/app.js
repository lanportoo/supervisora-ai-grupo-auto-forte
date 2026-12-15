if (location.hash.startsWith('#acesso=')) history.replaceState(null, '', '/')
const $ = (id) => document.getElementById(id)
const safe = (x) =>
  String(x ?? '—')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const labels = ['Urgente', 'Prioridade', 'Atenção', 'Revisão']
let page = 0,
  payload,
  offline = false
const date = (time) =>
  time == null
    ? '—'
    : new Date(time).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
const day = (t) =>
  new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
const mins = (m) =>
  m == null
    ? '—'
    : m < 60
      ? m + ' min'
      : Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'min'
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '—')
const card = (label, val, caption, cls = '') =>
  '<div class="card"><span>' +
  safe(label) +
  '</span><b class="' +
  cls +
  '">' +
  safe(val) +
  '</b><small>' +
  safe(caption) +
  '</small></div>'
const cards = (...all) => '<div class="cards">' + all.join('') + '</div>'
const tag = (text, cls = '') =>
  '<span class="tag ' + cls + '">' + safe(text) + '</span>'
const pr = (t) => tag(labels[t.priority], 'p' + t.priority)
const table = (head, rows) =>
  '<div class="scroll"><table><thead><tr>' +
  head.map((x) => '<th>' + x + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows
    .map(
      (a) =>
        '<tr>' +
        a
          .map(
            (x, i) => '<td data-label="' + safe(head[i]) + '">' + x + '</td>',
          )
          .join('') +
        '</tr>',
    )
    .join('') +
  '</tbody></table></div>'
const art = (title, body, note = '') =>
  '<article><h2>' +
  safe(title) +
  '</h2>' +
  body +
  (note ? '<p class="fine">' + safe(note) + '</p>' : '') +
  '</article>'
const line = (k, v) =>
  '<div class="row between entry"><span>' +
  safe(k) +
  '</span><b>' +
  safe(v) +
  '</b></div>'
function select(id, items, all) {
  const current = $(id).value
  $(id).replaceChildren(
    ...(all ? [new Option(all, '')] : []),
    ...items.map(([id, name]) => new Option(name, id)),
  )
  if ([...$(id).options].some((o) => o.value === current)) $(id).value = current
}
function show(t) {
  $('case').innerHTML =
    pr(t) +
    '<h2>' +
    safe(t.title) +
    '</h2><p>' +
    safe(t.org) +
    ' · #' +
    safe(t.ref) +
    ' · ' +
    safe(t.channel) +
    '</p>' +
    line('Tarefa provável', t.task) +
    line('Fila atual', t.queue) +
    line('Destino sugerido', t.target) +
    line('Abertura', date(t.opened)) +
    line('Espera do pedido', mins(t.wait)) +
    (t.after != null ? line('Desde a transferência', mins(t.after)) : '') +
    (t.opens ? line('Início do expediente', date(t.opens)) : '') +
    '<div class="tip">' +
    safe(t.action) +
    '</div><p>Confirme a situação e o responsável no Wit Desk. Esta tela não altera o atendimento.</p>'
  $('detail').showModal()
}
function queue(rows) {
  const active = rows.filter((t) => t.state === 'pending')
  const list = rows
    .filter(
      (t) =>
        t.reason &&
        (!$('level').value || t.priority === Number($('level').value)),
    )
    .sort((a, b) => a.priority - b.priority || b.wait - a.wait)
  $('content').innerHTML =
    cards(
      card(
        'Socorro imediato',
        active.filter((x) => x.urgent).length,
        'Aguardando resposta',
        'red',
      ),
      card(
        'Na fila default',
        active.filter((x) => x.queue.toLowerCase() === 'default').length,
        'Para triagem',
      ),
      card(
        'Após transferência',
        active.filter((x) => x.after != null).length,
        'Sem resposta no destino',
      ),
      card(
        'Maior espera',
        mins(active.length ? Math.max(...active.map((x) => x.wait)) : null),
        'Desde o pedido pendente',
      ),
    ) +
    art(
      'Casos para revisar · ' + list.length,
      list.length
        ? table(
            [
              'Prioridade',
              'Associação',
              'Motivo',
              'Fila → sugestão',
              'Espera total',
              '',
            ],
            list.map((x, i) => [
              pr(x),
              '<b>' + safe(x.org) + '</b><small>#' + safe(x.ref) + '</small>',
              '<b>' +
                safe(x.title) +
                '</b><small>' +
                safe(x.task) +
                ' · ' +
                safe(x.channel) +
                '</small>' +
                (x.missing ? tag('Ausente na leitura', 'p1') : ''),
              safe(x.queue) +
                (x.target !== x.queue ? ' → ' + safe(x.target) : ''),
              '<b>' +
                mins(x.wait) +
                '</b>' +
                (x.after != null
                  ? '<small>' + mins(x.after) + ' no destino</small>'
                  : ''),
              '<button class="link" data-case="' + i + '">Revisar →</button>',
            ]),
          )
        : '<p>Nenhum caso sinalizado nos registros deste filtro.</p>',
      'Os cartões incluem todas as prioridades. A espera é estimada desde o último pedido pendente conhecido. Classificação por regras, sujeita a revisão humana.',
    )
  document
    .querySelectorAll('[data-case]')
    .forEach((el) => (el.onclick = () => show(list[Number(el.dataset.case)])))
}
function stats(rows) {
  const solved = (xs) => xs.filter((t) => t.state === 'resolved').length
  const group = (k) =>
    Object.entries(Object.groupBy(rows, (x) => x[k])).sort(
      (a, b) => b[1].length - a[1].length,
    )
  const times = rows
    .filter((x) => x.answered && x.transferred && x.answered >= x.transferred)
    .map((x) => Math.floor((x.answered - x.transferred) / 60000))
    .sort((a, b) => a - b)
  const cells = (name, xs) => [
    safe(name),
    xs.length,
    solved(xs),
    xs.length - solved(xs),
    '<b>' + pct(solved(xs), xs.length) + '</b>',
  ]
  const columns = ['Aberturas', 'Soluções', 'Sem confirmação', 'Taxa']
  const days = Array.from({ length: Number($('period').value) }, (_, i) =>
    day(payload.time - i * 86400000),
  )
  $('content').innerHTML =
    cards(
      card('Atendimentos', rows.length, 'Tickets abertos no período'),
      card(
        'Solução confirmada',
        pct(solved(rows), rows.length),
        solved(rows) + ' soluções',
        'green',
      ),
      card(
        'Sem confirmação',
        rows.length - solved(rows),
        'Inclui esperas e encerrados',
      ),
      card(
        'P90 de transferência',
        mins(times[Math.ceil(times.length * 0.9) - 1]),
        times.length + ' respostas no destino',
      ),
    ) +
    '<div class="cols">' +
    art(
      'Solução por fila',
      table(
        ['Fila atual', ...columns],
        group('queue').map(([k, xs]) => cells(k, xs)),
      ),
      'Cada atendimento conta uma vez na última fila observada.',
    ) +
    art(
      'Demandas mais frequentes',
      group('task')
        .map(
          ([k, xs]) =>
            '<div class="entry"><div class="row between"><b>' +
            safe(k) +
            '</b><span>' +
            xs.length +
            ' · ' +
            pct(xs.length, rows.length) +
            '</span></div><progress value="' +
            xs.length +
            '" max="' +
            rows.length +
            '"></progress></div>',
        )
        .join(''),
    ) +
    '</div>' +
    art(
      'Evolução diária',
      table(
        ['Data', ...columns],
        days.map((d) =>
          cells(
            d.split('-').reverse().join('/'),
            rows.filter((t) => day(t.opened) === d),
          ),
        ),
      ),
      'A coorte de cada dia inclui os tickets abertos naquele dia e a solução conhecida até a última leitura.',
    )
}
function experience(rows) {
  const scores = rows.filter((x) => x.score != null),
    a = scores.filter((t) => t.score >= 9).length,
    b = scores.filter((t) => t.score <= 6).length
  $('content').innerHTML =
    cards(
      card(
        'NPS',
        scores.length ? Math.round((100 * (a - b)) / scores.length) : '—',
        scores.length + ' respostas válidas',
        'green',
      ),
      card('Promotores', a, 'Notas 9 e 10'),
      card('Neutros', scores.length - a - b, 'Notas 7 e 8'),
      card('Detratores', b, 'Notas de 0 a 6', 'red'),
    ) +
    art(
      'Respostas para acompanhar',
      b
        ? table(
            ['Associação', 'Ticket', 'Tarefa', 'Nota', 'Próxima ação'],
            scores
              .filter((t) => t.score <= 6)
              .sort((a, b) => a.score - b.score)
              .map((t) => [
                safe(t.org),
                '#' + safe(t.ref),
                safe(t.task),
                t.score,
                'Avaliar retorno humano',
              ]),
          )
        : '<p>Sem notas de 0 a 6 neste filtro.</p>',
      'Respostas vinculadas às aberturas do período. NPS é a diferença entre os percentuais de promotores e detratores.',
    ) +
    '<div class="tip">Pesquisas, indicações e mensagens estão desativadas. Reclame Aqui ainda não está conectado.</div>'
}
function sources(list) {
  $('content').innerHTML =
    art(
      'Leituras por associação',
      table(
        [
          'Associação',
          'Situação',
          'Última tentativa',
          'Última conciliada¹',
          'Com análise',
          'Lidos neste ciclo',
          'Tickets / total',
          'Auditorias concluídas',
          'A verificar',
          'Páginas',
        ],
        list.map((c) => [
          safe(c.name),
          tag(
            c.failed
              ? 'Banco indisponível'
              : !c.scan
                ? 'Sem leitura'
                : c.stale
                  ? 'Revisar cobertura'
                  : payload.demo
                    ? 'Simulação'
                    : 'Leitura atual',
            c.stale ? 'p1' : 'ok',
          ) +
            '<small>' +
            safe(c.scan?.reason || c.scan?.source || '') +
            '</small>',
          date(c.scan?.observed_at),
          date(c.success),
          c.live
            ? safe(c.live.reviewed ?? 0) + ' / ' + safe(c.live.tickets.length)
            : '—',
          safe(c.live?.opened ?? c.live?.reviewed),
          safe(c.scan?.observed) + ' / ' + safe(c.scan?.total),
          safe(c.live?.checks?.checked),
          safe(c.live?.checks?.pending),
          safe(c.scan?.pages),
        ]),
      ),
      '¹ Total conciliado com a listagem configurada. Outros canais, filtros e tickets ocultos precisam de validação independente.',
    ) +
    '<div class="tip">Atualizar o painel consulta o banco. O coletor é um processo separado. Fim de sessão, página incompleta ou atraso de mais de sete minutos nas novas checagens exigem conferência.</div>'
}
const progress = (t) =>
  t.outcome || {
    human: 'unknown',
    state: 'unknown',
    status: t.leftAt ? 'left' : 'waiting',
    reason: 'unread',
  }
const humanLabel = {
  yes: 'Resposta humana',
  prior: 'Antes da fila',
  unseen: 'Sem resposta visível',
  unknown: 'Sem verificação',
}
const stateLabel = {
  confirmed: 'Confirmada',
  reported: 'Solução informada',
  pending: 'Não resolvido',
  unknown: 'A confirmar',
  conflict: 'Dados divergentes',
}
const witLabel = {
  waiting: 'Em fila',
  left: 'Saiu da fila',
  closed: 'Finalizado',
  open: 'Em aberto',
}
const evidenceLabel = {
  customer: 'O associado declarou que o pedido foi resolvido no trecho lido.',
  agent: 'A equipe informou a solução. Falta confirmação do associado.',
  tag: 'A auditoria indica atendimento resolvido. Falta confirmação do associado.',
  negative:
    'O associado relatou que a pendência continua. Verifique se houve retorno posterior.',
  return:
    'Há nova interação depois da solução ou da avaliação. Confira a demanda atual.',
  media:
    'O histórico contém mídia sem texto suficiente para avaliar o desfecho.',
  closed:
    'O Wit registrou o encerramento. O trecho lido não confirma a solução.',
  conflict:
    'O ticket ainda aparece em espera e a auditoria registrou encerramento. Confira o estado atual no Wit.',
  unread: 'Sem histórico verificado para determinar a solução.',
  none: 'Não há confirmação de solução no trecho analisado.',
}
const ev = (t) => (t.leftAt && t.audit?.evidence) || t.analysis?.evidence
const age05 = (s) =>
  s >= 86400
    ? Math.floor(s / 86400) + 'd ' + Math.floor((s % 86400) / 3600) + 'h'
    : s < 60
      ? '< 1 min'
      : s < 3600
        ? Math.floor(s / 60) + ' min'
        : Math.floor(s / 3600) +
          'h' +
          String(Math.floor(s / 60) % 60).padStart(2, '0')
const entry = (t) =>
  t.since || (!t.leftAt && new Date(t.at).getTime() - t.seconds * 1000) || null
const humanBadge = (t) =>
  tag(
    humanLabel[progress(t).human],
    progress(t).human === 'yes'
      ? 'answered'
      : progress(t).human === 'unseen'
        ? 'neutral'
        : 'p3',
  )
const stateBadge = (t) => tag(stateLabel[progress(t).state], progress(t).state)
const routeLabels = {
  review: 'Revisão humana',
  audit: 'Conferir no Wit',
  unavailable: 'Sem agente disponível',
  ready: 'Aguardando validação',
  clarify: 'Esclarecer pedido',
  changed: 'Revalidar histórico',
  blocked: 'Transferência bloqueada',
  checking: 'Conferir transferência',
  sent: 'Transferência enviada',
  assigned: 'Atribuição registrada',
}
const didRoute = (t) =>
  ['assigned', 'sent', 'checking'].includes(t.routing?.state)
function routingDetail(t) {
  const r = t.routing
  if (!r) return ''
  return (
    '<div class="routeDetail"><h3>Intervenção na fila default</h3>' +
    line('Encaminhamento', routeLabels[r.state]) +
    line('Destino avaliado', r.target || 'A definir') +
    (r.at ? line('Tentativa registrada', date(r.at)) : '') +
    '<p>' +
    safe(
      {
        review:
          'O histórico precisa de avaliação. Evite pedir que o associado repita o que já explicou.',
        clarify:
          'Rascunho não enviado. Olá! Sou a assistente virtual da equipe e estou à disposição. Como posso ajudar? Pode me dizer que tipo de atendimento você precisa?',
        unavailable:
          'O setor não tem agente elegível com capacidade confirmada. A próxima coleta reavalia a disponibilidade.',
        checking:
          'O resultado precisa ser conferido no Wit. Não haverá nova tentativa automática para este ticket.',
        assigned:
          'O Wit indicou atribuição ou mudança para a fila esperada. A resposta humana é verificada separadamente.',
        sent: 'O Wit sinalizou a transferência. Acompanhe a resposta depois da mudança.',
      }[r.state] || 'Confira a situação atual no Wit antes de intervir.',
    ) +
    '</p></div>'
  )
}
$('collapse').onclick = () => {
  if (mobile.matches) {
    $('veil').click()
    return
  }
  document.body.classList.toggle('compact')
  $('collapse').setAttribute(
    'aria-expanded',
    String(!document.body.classList.contains('compact')),
  )
}
function displayReview(t) {
  const a = t.analysis,
    e = ev(t),
    o = progress(t)
  const response =
    o.human === 'prior'
      ? 'Há resposta humana anterior à entrada nesta fila. Não identifiquei uma resposta posterior.'
      : e?.unidentified && !e?.seen
        ? 'Há uma mensagem de saída sem identificação segura do remetente. Conferir no Wit.'
        : e?.seen && o.human === 'yes'
          ? 'Há mensagem de um remetente identificado como agente' +
            (e.answer ? ' às ' + e.answer : '') +
            '.' +
            (e.after ? ' O associado voltou a escrever depois.' : '')
          : 'O trecho disponível não comprova resposta humana. Atribuição e mensagens do bot não contam como resposta.'
  const latest =
    t.audit?.tag === 'assigned'
      ? 'Atribuído a um agente'
      : t.audit?.tag === 'queued'
        ? 'Atribuído à fila'
        : t.audit?.tag === 'noContact'
          ? 'Sem interação ou abandono registrado'
          : null
  const advice =
    o.state === 'confirmed'
      ? 'Confira se o pedido confirmado é o atual e se a fila precisa de atualização.'
      : o.status === 'closed' || t.leftAt
        ? 'Conferir o desfecho na auditoria e em outros canais antes de retomar o contato.'
        : a?.action || 'Revisar o histórico no Wit Desk.'
  $('case').innerHTML =
    pr(t) +
    '<h2>' +
    safe(a?.task || 'Pedido a confirmar') +
    '</h2><p>' +
    safe(t.name) +
    ' · #' +
    safe(t.ref) +
    '</p>' +
    '<div class="evidence"><div>' +
    humanBadge(t) +
    '<p>' +
    safe(response) +
    '</p></div><div>' +
    stateBadge(t) +
    '<p>' +
    safe(evidenceLabel[o.reason] || evidenceLabel.none) +
    '</p></div></div>' +
    routingDetail(t) +
    '<h3>Histórico do ticket</h3>' +
    line('Situação no Wit', witLabel[o.status]) +
    (latest ? line('Evento na auditoria', latest) : '') +
    line('Abertura no Wit', date(t.audit?.opened)) +
    line('Entrada estimada na fila', date(entry(t))) +
    line(
      t.leftAt ? 'Última espera observada' : 'Tempo na fila',
      age05(t.seconds),
    ) +
    (t.leftAt ? line('Ausente desde a coleta de', date(t.leftAt)) : '') +
    line(t.leftAt ? 'Última fila observada' : 'Fila atual', t.queue) +
    line('Setor sugerido', a?.target || 'Validar com a equipe') +
    line('Agentes online na coleta', t.online) +
    line('Última mensagem do cliente', e?.customer || 'Não identificada') +
    line('Histórico consultado', date(e?.at || a?.at)) +
    line('Auditoria consultada', date(t.audit?.at)) +
    line('Atualização no Wit', date(t.audit?.updated)) +
    ((t.retry || t.reused) && !t.audit?.evidence
      ? '<p class="fine">Histórico de uma coleta anterior. Revalidar antes de agir.</p>'
      : '') +
    '<h3>Sinais na última espera</h3><p>' +
    safe(a?.signs?.join(' · ') || 'Sem indício adicional.') +
    '</p>' +
    (a?.issue ? '<p>' + safe(a.issue) + '</p>' : '') +
    '<div class="tip"><b>Próxima ação sugerida</b><p>' +
    safe(advice) +
    '</p></div>' +
    '<p class="fine">O horário de uma mensagem é o exibido no histórico. A análise considera até 25 mensagens visíveis, com foco na espera atual, e não inclui outros canais.</p>'
  $('detail').showModal()
}
function matchesReview(t) {
  const mode = $('reviewFilter').value
  const o = progress(t),
    key = $('outcome').value
  if (key === 'unread') {
    if (o.human !== 'unknown') return false
  } else if (
    key &&
    key !== o.status &&
    key !== o.state &&
    !(key !== 'unknown' && key === o.human)
  )
    return false

  const norm = (s) =>
    String(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const q = norm($('searchTicket').value.trim()).replace(/^#/, '')
  if (
    q &&
    !norm(
      [t.ref, t.name, t.queue, t.analysis?.task, t.analysis?.target].join(' '),
    ).includes(q)
  )
    return false
  if (mode === 'dispatch') return didRoute(t)
  if (mode === 'unavailable') return t.routing?.state === 'unavailable'
  if (mode === 'manual') return !t.analysis?.identified
  if (mode === 'default') return t.queue === 'default'
  if (mode === 'late') return t.seconds >= 1800 && t.seconds < 86400
  if (mode === 'old') return t.seconds >= 86400
  if (mode === 'route')
    return t.analysis?.target && t.analysis.target !== t.queue
  return true
}
function liveStats(list) {
  const groups = new Map()
  for (const { live } of list) {
    if (!live) continue
    for (const t of live.tickets) {
      const task = t.analysis?.task || 'Histórico não lido'
      const key = JSON.stringify([live.account, t.queue, task])
      const g = groups.get(key) || {
        account: live.account,
        queue: t.queue,
        task,
        n: 0,
        late: 0,
        old: 0,
      }
      g.n++
      if (t.seconds >= 86400) g.old++
      else if (t.seconds >= 1800) g.late++
      groups.set(key, g)
    }
  }
  $('content').innerHTML = art(
    'Pedidos nas filas · última coleta por conta',
    groups.size
      ? table(
          [
            'Conta',
            'Fila atual',
            'Pedido provável',
            'Em espera',
            '30 min a < 24h',
            '24h ou mais',
          ],
          [...groups.values()]
            .sort((a, b) => b.n - a.n)
            .map((g) => [
              safe(g.account),
              safe(g.queue),
              safe(g.task),
              g.n,
              g.late,
              g.old,
            ]),
        )
      : '<p>Sem tickets na leitura.</p>',
    'Cada ticket aparece uma vez. O quadro mostra a espera no momento da coleta. Volume diário, volume semanal e taxa de solução ainda dependem dos registros de abertura e conclusão.',
  )
}
const rankTicket = (t) =>
  progress(t).state === 'confirmed' || progress(t).status === 'closed'
    ? 3
    : (t.analysis?.priority ?? 3)

let scope = ''
function clearFilters() {
  scope = ''
  for (const id of [
    'searchTicket',
    'queueSelect',
    'reviewFilter',
    'outcome',
    'level',
  ])
    $(id).value = ''
}
function inRange(t) {
  const key = $('range').value
  if (!key) return true
  if (!entry(t)) return false
  const at = day(entry(t)),
    today = day(payload.time)
  if (key === 'yesterday') return at === day(payload.time - 86400000)
  const n = key === 'today' ? 1 : Number(key)
  return at <= today && at >= day(payload.time - (n - 1) * 86400000)
}
function inScope(t) {
  if (scope === 'priority') return t.priority <= 1
  if (scope === 'default') return t.queue === 'default'
  if (scope === 'delayed') return t.seconds >= 1800
  if (scope === 'old') return t.seconds >= 86400
  return true
}
function welcome(n, total) {
  const now = new Date(payload.time)
  const options = { timeZone: 'America/Sao_Paulo' }
  const d = now.toLocaleDateString('pt-BR', { ...options, dateStyle: 'full' })
  $('longDate').textContent = d[0].toUpperCase() + d.slice(1)
  const hour = Number(
    now.toLocaleTimeString('pt-BR', {
      ...options,
      hour: '2-digit',
      hourCycle: 'h23',
    }),
  )
  $('welcome').textContent =
    (hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite') +
    ', supervisor'
  $('description').textContent = !total
    ? 'Nenhum ticket na fila para esta seleção.'
    : n
      ? (n === 1 ? '1 ticket precisa' : n + ' tickets precisam') +
        ' de atenção prioritária entre ' +
        total +
        (total === 1 ? ' atendimento em fila.' : ' atendimentos em fila.')
      : 'Nenhuma prioridade identificada nos históricos lidos desta seleção.'
  $('priorities').hidden = !n
}
const metric = (key, label, n, note) =>
  '<button data-metric="' +
  key +
  '" aria-pressed="' +
  (key === 'default'
    ? scope === 'default'
    : key
      ? $('outcome').value === key
      : !scope &&
        ![
          'outcome',
          'level',
          'reviewFilter',
          'queueSelect',
          'searchTicket',
        ].some((id) => $(id).value)) +
  '"><span>' +
  safe(label) +
  '</span><strong>' +
  n +
  '</strong><small>' +
  safe(note) +
  '</small></button>'
function liveView(list) {
  const gone = page === 2,
    dispatch = page === 5
  const all = list
    .filter((c) => c.live)
    .flatMap(({ live, stale }) => {
      const past = live.followUp || []
      const group = dispatch
        ? [...live.tickets, ...past].filter(didRoute)
        : gone
          ? past
          : live.tickets
      return group.map((t) => ({
        ...t,
        priority: rankTicket(t),
        name: live.account,
        at: live.at,
        stale: stale || offline,
        online: live.queues.find((q) => q.queue === t.queue)?.online,
      }))
    })
  const rows = all.filter(inRange)
  const queues = [...new Set(all.map((t) => t.queue))].sort()
  select(
    'queueSelect',
    queues.map((q) => [q, q]),
    'Todas as filas',
  )
  const shown = rows
    .filter(
      (t) =>
        matchesReview(t) &&
        inScope(t) &&
        (!$('queueSelect').value || t.queue === $('queueSelect').value) &&
        (!$('level').value || t.priority === Number($('level').value)),
    )
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        (gone ? b.leftAt - a.leftAt : b.seconds - a.seconds),
    )
  const count = (k, v) => rows.filter((t) => progress(t)[k] === v).length
  const read = rows.filter((t) =>
    t.leftAt ? !!t.audit?.evidence : !!t.analysis && !t.retry,
  ).length
  const unknown = count('human', 'unknown'),
    prior = count('human', 'prior')
  const over = rows.filter((t) => t.seconds >= 1800).length
  const urgent = rows.filter((t) => t.priority <= 1).length
  const defaults = rows.filter((t) => t.queue === 'default').length
  if (!page) welcome(urgent, rows.length)
  $('searchHint').textContent = $('searchTicket').value.trim()
    ? shown.length +
      (shown.length === 1 ? ' resultado' : ' resultados') +
      ' · Enter para ver'
    : ''
  $('searchHint').hidden = !$('searchTicket').value.trim()
  document
    .querySelectorAll('[data-scope]')
    .forEach((b) =>
      b.setAttribute('aria-pressed', String(scope === b.dataset.scope)),
    )
  $('overview').innerHTML =
    '<div class="metrics">' +
    metric(
      '',
      dispatch ? 'Transferências' : gone ? 'Saíram em 24h' : 'Na fila',
      rows.length,
      dispatch
        ? 'Tentativas registradas'
        : gone
          ? 'Saídas observadas'
          : over + ' com espera ≥ 30 min',
    ) +
    metric(
      'default',
      'Fila default',
      defaults,
      dispatch || gone ? 'Última fila observada' : 'Sem responsável',
    ) +
    metric(
      'unseen',
      'Sem resposta visível',
      count('human', 'unseen'),
      unknown ? unknown + ' sem verificação' : 'Nos trechos lidos',
    ) +
    metric(
      'yes',
      'Resposta humana',
      count('human', 'yes'),
      prior ? prior + ' só antes da fila' : 'Após entrar na fila',
    ) +
    metric(
      'confirmed',
      'Solução confirmada',
      count('state', 'confirmed'),
      'Pelo associado',
    ) +
    '</div>'
  $('overview')
    .querySelectorAll('button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          const key = b.dataset.metric
          clearFilters()
          if (key === 'default') scope = 'default'
          else $('outcome').value = key
          render()
          showList()
        }),
    )
  const head = [
    'Ticket',
    'Pedido e fila',
    dispatch
      ? 'Espera ou saída'
      : gone
        ? 'Saída observada'
        : 'Espera e entrada',
    'Atendimento',
    'Solução',
    'Wit Desk',
    'Detalhes',
  ]
  const tr = (t, i) => {
    const o = progress(t),
      e = ev(t)
    const info = (x, y) =>
      '<b>' + safe(x) + '</b><small>' + safe(y) + '</small>'
    const sub = (x, y) => x + (y ? '<small>' + safe(y) + '</small>' : '')
    const cells = [
      info('#' + t.ref, t.name.split(' ')[0]) + pr(t),
      info(
        t.analysis?.task || 'Pedido a confirmar',
        t.queue === 'default' && !t.leftAt
          ? 'default · sem responsável'
          : t.queue,
      ) +
        (t.routing
          ? '<small class="target">' +
            safe(routeLabels[t.routing.state]) +
            '</small>'
          : '') +
        (t.analysis?.target && t.analysis.target !== t.queue
          ? '<small class="target">Sugerido · ' +
            safe(t.analysis.target) +
            '</small>'
          : ''),
      t.leftAt
        ? info(date(t.leftAt), age05(t.seconds) + ' na última espera')
        : info(age05(t.seconds), 'Desde ~' + date(entry(t))),
      sub(
        humanBadge(t),
        t.stale || (t.retry && !t.audit?.evidence)
          ? 'Revalidar leitura'
          : o.human === 'prior'
            ? 'Sem nova resposta'
            : o.human === 'yes' && e?.answer
              ? 'Agente às ' + e.answer
              : t.leftAt && !t.audit?.evidence
                ? 'Sem releitura após saída'
                : e?.customer
                  ? 'Cliente às ' + e.customer
                  : '',
      ),
      sub(
        stateBadge(t),
        {
          negative: 'Pendência relatada',
          return: 'Nova interação',
          media: 'Mídia sem transcrição',
          customer: 'Pelo associado',
          agent: 'Pela equipe',
          tag: 'Etiqueta do Wit',
        }[o.reason],
      ),
      sub(
        '<b>' + safe(witLabel[o.status]) + '</b>',
        t.audit ? date(t.audit.at) : 'Sem auditoria',
      ),
      '<button class="inspect" data-review="' +
        i +
        '" aria-label="Ver análise do ticket ' +
        safe(t.ref) +
        '">Ver análise <span>›</span></button>',
    ]
    return (
      '<tr>' +
      cells
        .map((cell, j) => '<td data-label="' + head[j] + '">' + cell + '</td>')
        .join('') +
      '</tr>'
    )
  }
  $('content').innerHTML =
    '<div class="row between summary"><h2>' +
    {
      0: 'Atendimentos em fila',
      2: 'Saídas nas últimas 24h',
      4: 'Triagem assistida',
      5: 'Tentativas de transferência',
    }[page] +
    '</h2><b>' +
    shown.length +
    ' de ' +
    rows.length +
    ' tickets</b><span>' +
    read +
    ' de ' +
    rows.length +
    ' históricos lidos' +
    (gone ? ' após a saída' : '') +
    '</span></div>' +
    (shown.length
      ? '<table class="review"><thead><tr>' +
        head.map((x) => '<th>' + x + '</th>').join('') +
        '</tr></thead><tbody>' +
        shown.map(tr).join('') +
        '</tbody></table>'
      : '<div class="empty">' +
        (all.length
          ? 'Nenhum ticket com esses filtros.'
          : dispatch
            ? 'Nenhuma transferência registrada nas filas ou nas saídas das últimas 24h.'
            : gone
              ? 'Nenhuma saída identificada nas últimas 24 horas.'
              : 'Nenhum ticket na fila da última coleta.') +
        '</div>') +
    '<p class="fine">' +
    (dispatch
      ? 'A lista inclui tentativas na fila atual e nas saídas das últimas 24 horas. Confira o resultado em Ver análise. '
      : gone
        ? 'A saída é observada entre duas coletas. Um ticket pode continuar aberto após sair da espera. '
        : 'O tempo em fila é medido na coleta. A entrada é estimada e pode diferir da abertura. ') +
    'Os indicadores consideram a associação e o período de entrada. Os filtros da lista não alteram os alertas de urgência. Atendimento e solução são avaliados separadamente. A ausência de resposta no trecho lido não descarta atendimento por outro canal.</p>'
  $('content')
    .querySelectorAll('[data-review]')
    .forEach(
      (b) => (b.onclick = () => displayReview(shown[Number(b.dataset.review)])),
    )
}
// Alertas do plantão ficam nesta aba. Nenhum envio ao Wit Desk.
let audioContext,
  sound = false
const announced = new Set()
function tone() {
  if (!sound || audioContext?.state !== 'running') return
  const now = audioContext.currentTime
  for (const [hz, delay] of [
    [620, 0],
    [825, 0.22],
  ]) {
    const osc = audioContext.createOscillator(),
      gain = audioContext.createGain()
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, now + delay)
    gain.gain.exponentialRampToValueAtTime(0.065, now + delay + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.19)
    osc.connect(gain).connect(audioContext.destination)
    osc.start(now + delay)
    osc.stop(now + delay + 0.2)
  }
}
$('sound').onclick = async () => {
  try {
    if (!sound) {
      audioContext ??= new AudioContext()
      await audioContext.resume()
      if (audioContext.state !== 'running') throw Error()
    }
    sound = !sound
    $('sound').setAttribute('aria-pressed', String(sound))
    $('sound').title = sound ? 'Desativar som' : 'Ativar som'
    $('sound').querySelector('span').textContent = sound
      ? 'Som ligado'
      : 'Ativar som'
    if (sound) tone()
  } catch {
    sound = false
    $('sound').querySelector('span').textContent =
      'Som indisponível · tentar de novo'
    $('sound').setAttribute('aria-pressed', 'false')
  }
}
function watch(list) {
  const active = !payload.demo && list.some((c) => c.live)
  $('sound').hidden = !active
  const open = active
    ? list.flatMap((c) =>
        [...(c.live?.tickets || []), ...(c.live?.followUp || [])]
          .filter((t) => rankTicket(t) === 0)
          .map((t) => ({
            ...t,
            name: c.live.account,
            at: c.live.at,
            priority: 0,
            key: c.id + '/' + t.ref,
            stale: c.stale || offline,
          })),
      )
    : []
  const current = new Set()
  for (const c of payload.list) {
    if (c.stale || offline || !c.live) continue
    for (const t of [...c.live.tickets, ...(c.live.followUp || [])])
      if (rankTicket(t) === 0 || !t.analysis) current.add(c.id + '/' + t.ref)
    for (const k of announced)
      if (k.startsWith(c.id + '/') && !current.has(k)) announced.delete(k)
  }
  const fresh = open.filter(
    (t) => !t.stale && !t.retry && !announced.has(t.key),
  )
  if (fresh.length && sound) tone()
  for (const t of fresh) announced.add(t.key)
  const box = $('urgent')
  document.title =
    (open.length ? '(' + open.length + ') Urgência · ' : '') +
    $('title').textContent +
    ' · Supervisora | Grupo Auto Forte'
  box.hidden = !open.length
  const markup = open.length
    ? '<div class="row between"><strong>Possível urgência · conferir no Wit Desk</strong><span>' +
      open.length +
      ' ' +
      (open.length === 1 ? 'ticket' : 'tickets') +
      '</span></div>' +
      open
        .map(
          (t, i) =>
            '<div class="notice"><div><b>' +
            safe(t.name) +
            ' · #' +
            safe(t.ref) +
            '</b> · ' +
            safe(
              t.analysis.identified ? t.analysis.task : 'Urgência relatada',
            ) +
            '<small>Fila ' +
            safe(t.queue) +
            ' · ' +
            (t.leftAt
              ? 'Saiu da fila · confirmar atendimento'
              : age05(t.seconds) + ' em espera') +
            ' · Histórico de ' +
            date(t.analysis.at) +
            (t.stale || t.retry ? ' · Revalidar dados anteriores' : '') +
            '</small></div>' +
            '<button type="button" data-urgent="' +
            i +
            '">Conferir</button></div>',
        )
        .join('')
    : ''
  if (box.innerHTML !== markup) box.innerHTML = markup
  box
    .querySelectorAll('[data-urgent]')
    .forEach(
      (b) => (b.onclick = () => displayReview(open[Number(b.dataset.urgent)])),
    )
  const due = list
    .flatMap((c) => c.live?.tickets || [])
    .filter((t) => rankTicket(t) <= 1).length
  $('due').hidden = !due
  $('due').textContent = due
  $('alarm').hidden = !open.length
  $('alarm').textContent = open.length
  $('bell').setAttribute(
    'aria-label',
    open.length
      ? 'Ver alertas de urgência (' + open.length + ')'
      : 'Consultar alertas',
  )
  $('bell').onclick = () => {
    if (open.length) {
      box.scrollIntoView({ block: 'center' })
      box.querySelector('button').focus({ preventScroll: true })
    } else {
      $('case').innerHTML =
        '<h2>Alertas</h2><p>' +
        (offline || list.some((c) => c.stale || !c.live)
          ? 'Dados incompletos. Verifique as coletas.'
          : 'Nenhuma urgência identificada nas filas e nas saídas recentes da seleção.') +
        '</p>'
      $('detail').showModal()
    }
  }
  const meta = list.filter((c) => c.live?.at)
  $('pace').textContent = meta
    .map(
      (c) =>
        c.live.account.split(' ')[0] +
        ' · ' +
        date(c.live.at) +
        '' +
        (c.live.missed ? ' · ' + c.live.missed + ' sem releitura' : ''),
    )
    .join('   |   ')
}

function render() {
  if (!payload) return
  const list = payload.list.filter(
    (c) => !$('org').value || c.id === $('org').value,
  )
  const rows = list.flatMap((c) =>
    c.tickets.map((t) => ({ ...t, org: c.name })),
  )
  select(
    'channel',
    [...new Set(rows.map((t) => t.channel))].map((k) => [k, k]),
    'Todos os canais',
  )
  $('channel').hidden = page === 3
  $('period').hidden = page !== 1 && page !== 2
  const live = !payload.demo && list.some((c) => c.live)
  const reviewing = live && [0, 2, 4, 5].includes(page)
  $('title').textContent = [
    'Visão geral',
    live ? 'Demandas por setor' : 'Desempenho por setor',
    live ? 'Saíram da fila' : 'Experiência do associado',
    'Cobertura das coletas',
    'Triagem',
    'Transferências',
  ][page]
  document.querySelectorAll('nav button').forEach((b) => {
    const i = Number(b.dataset.page)
    b.hidden = !live && [4, 5].includes(i)
    b.classList.toggle('active', i === page)
    b.setAttribute('aria-current', i === page ? 'page' : 'false')
  })
  $('intro').hidden = page !== 0 || !live
  $('queueSelect').title =
    $('queueSelect').selectedOptions[0]?.textContent || ''
  $('rangeLabel').title =
    'Data estimada de entrada dos tickets exibidos. O período não recupera atendimentos antigos.'
  $('urgent').setAttribute(
    'aria-label',
    'Urgências de todas as filas e saídas recentes da associação selecionada',
  )
  $('hero').classList.toggle('tight', $('intro').hidden)
  $('level').hidden = !reviewing && page !== 0
  $('filters').hidden = !reviewing && page !== 0
  for (const id of [
    'query',
    'rangeLabel',
    'queueSelect',
    'outcome',
    'reviewFilter',
    'resetFilters',
    'segments',
  ])
    $(id).hidden = !reviewing
  $('profileOrg').textContent = $('org').selectedOptions[0]?.textContent
  $('profileStatus').textContent = 'Última consulta · ' + date(payload.time)
  $('mode').textContent = payload.demo ? 'Dados simulados' : 'Somente leitura'
  $('status').textContent =
    (payload.demo
      ? 'Demonstração local · MUNDIALE desconectada'
      : 'Consulta ao banco') +
    ' · ' +
    date(payload.time)
  $('overview').innerHTML = ''
  $('actions').hidden = true
  watch(list)
  const problems = list.filter((x) => x.stale)
  $('alert').textContent = offline
    ? 'Painel sem conexão. Dados anteriores preservados.'
    : problems.length
      ? 'Leitura incompleta ou desatualizada em ' +
        problems.map((c) => c.name).join(', ') +
        '. Verifique Coletas antes de interpretar os números.'
      : ''
  const filtered = rows.filter(
    (t) => !$('channel').value || t.channel === $('channel').value,
  )
  const recent = filtered.filter(
    (t) =>
      day(t.opened) >=
      day(payload.time - (Number($('period').value) - 1) * 86400000),
  )
  if (live) {
    if (list.some((c) => c.live?.routing?.enabled))
      $('mode').textContent = 'Transferência automática · default'
    $('channel').hidden = $('period').hidden = true
    if (reviewing) {
      liveView(list)
    } else if (page === 1) {
      $('title').textContent = 'Demandas por setor'
      liveStats(list)
    } else if (page === 3) sources(list)
    else
      $('content').innerHTML = art(
        'Histórico ainda não conciliado',
        '<p>O piloto mede espera. Faltam dados de abertura, conclusão e pesquisa para calcular os indicadores deste período.</p>',
      )
    return
  }
  if (page !== 3 && !list.some((c) => c.success || c.tickets.length))
    $('content').innerHTML = art(
      'Sem dados disponíveis',
      '<p>Aguardando a primeira leitura. A quantidade de clientes na fila é desconhecida.</p>',
    )
  else if (page === 0) queue(filtered)
  else if (page === 1) stats(recent)
  else if (page === 2) experience(recent)
  else sources(list)
}
async function logout() {
  $('logout').disabled = true
  try {
    const r = await fetch('/api/sair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (!r.ok) throw Error()
    location.replace('/')
  } catch {
    $('logout').textContent = 'Falhou. Tentar sair de novo'
    $('logout').disabled = false
  }
}
$('logout').onclick = logout
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
async function load() {
  if ($('refresh').disabled) return
  $('refresh').disabled = true
  try {
    const res = await fetch('/api/painel', {
      signal: AbortSignal.timeout(15000),
    })
    if (res.status === 401) {
      location.replace('/')
      return
    }
    if (!res.ok) throw Error()
    const next = await res.json()
    if (next.login) {
      $('profileName').textContent = next.login
      $('account').querySelector('.avatar').textContent = next.login
        .slice(0, 2)
        .toUpperCase()
      $('logout').hidden = false
    }
    const unchanged =
      !offline &&
      payload &&
      day(payload.time) === day(next.time) &&
      Math.floor(payload.time / 3600000) === Math.floor(next.time / 3600000) &&
      !next.demo &&
      next.list.every((c) => c.live) &&
      JSON.stringify(next.list) === JSON.stringify(payload.list)
    payload = next
    if (unchanged) {
      $('status').textContent = 'Consulta ao banco · ' + date(payload.time)
      $('profileStatus').textContent = 'Última consulta · ' + date(payload.time)
      return
    }
    offline = false
    select(
      'org',
      payload.list.map((c) => [c.id, c.name]),
      payload.list.length > 1 ? 'Todas as associações' : null,
    )
    render()
  } catch {
    offline = true
    if (payload)
      watch(
        payload.list.filter((c) => !$('org').value || c.id === $('org').value),
      )
    $('alert').textContent =
      'Falha ao consultar os dados. Confira a conexão e o acesso.'
  } finally {
    $('refresh').disabled = false
  }
}

document
  .querySelectorAll('nav button')
  .forEach((b) => (b.onclick = () => navigate(Number(b.dataset.page))))
function profile(open) {
  $('profile').hidden = !open
  $('account').setAttribute('aria-expanded', String(open))
}
const mobile = matchMedia('(max-width: 960px)')
function menu(open) {
  document.body.classList.toggle('menuOpen', open)
  $('sidebar').inert = mobile.matches && !open
  $('veil').hidden = !open
  $('collapse').querySelector('span').textContent = mobile.matches
    ? 'Fechar menu'
    : 'Recolher menu'
  $('collapse').setAttribute(
    'aria-label',
    mobile.matches ? 'Fechar menu' : 'Alternar menu',
  )
  $('mobileMenu').setAttribute('aria-expanded', String(open))
  for (const el of document.querySelectorAll('.bar,.wrap')) el.inert = open
  if (open) ($('sidebar').querySelector('.active') || $('collapse')).focus()
}
mobile.addEventListener('change', () => menu(false))
menu(false)
function navigate(n) {
  clearFilters()
  $('range').value = ''
  page = n
  if (n === 4) scope = 'priority'
  profile(false)
  menu(false)
  render()
  window.scrollTo(0, 0)
  $('title').tabIndex = -1
  $('title').focus({ preventScroll: true })
}
function showList() {
  $('workspace').scrollIntoView({ block: 'start' })
  $('content').focus({ preventScroll: true })
}
$('priorities').onclick = () => {
  clearFilters()
  scope = 'priority'
  render()
  showList()
}
$('segments')
  .querySelectorAll('button')
  .forEach(
    (b) =>
      (b.onclick = () => {
        scope = b.dataset.scope
        render()
      }),
  )
$('mobileMenu').onclick = () => menu(true)
$('veil').onclick = () => {
  menu(false)
  $('mobileMenu').focus()
}
$('account').onclick = () => profile($('profile').hidden)
$('seeSources').onclick = () => navigate(3)
document.addEventListener('click', (e) => {
  if (!e.target.closest('#account,#profile')) profile(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  if (!$('veil').hidden) $('veil').click()
  if (!$('profile').hidden) {
    profile(false)
    $('account').focus()
  }
})
for (const id of [
  'org',
  'channel',
  'period',
  'level',
  'queueSelect',
  'range',
  'outcome',
  'reviewFilter',
])
  $(id).onchange = () => {
    if (id === 'org') {
      $('channel').value = ''
      $('queueSelect').value = ''
    }
    render()
  }
$('searchHint').onclick = showList
$('searchTicket').oninput = render
$('searchTicket').onkeydown = (e) => {
  if (e.key === 'Enter') showList()
}
$('resetFilters').onclick = () => {
  clearFilters()
  $('range').value = ''
  render()
}
$('refresh').onclick = load
load()
setInterval(load, 15000)
