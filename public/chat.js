const $ = (id) => document.getElementById(id)
const svg = (path) =>
  '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  path +
  '"/></svg>'
const spark = svg(
  'M10 3l2.3 6.7L19 12l-6.7 2.3L10 21l-2.3-6.7L1 12l6.7-2.3z M19 2v6M16 5h6',
)
const mic = svg(
  'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11a7 7 0 1 0 14 0 M12 18v4',
)
const stop = svg('M6 6h12v12H6z')
document.body.insertAdjacentHTML(
  'beforeend',
  `
<button id="askAgent" hidden aria-haspopup="dialog" aria-controls="agent" aria-label="Abrir chat da Supervisora IA">${spark} <span>Supervisora IA</span></button>
<dialog id="agent" aria-labelledby="agentTitle">
 <div class="aiHead"><div class="aiMark">${spark}</div><div><h2 id="agentTitle">Supervisora IA</h2><p id="aiOrg"></p></div>
 <button id="aiReset" aria-label="Nova conversa" title="Nova conversa">${svg('M4 20h5L21 8l-5-5L4 15z M13 6l5 5')}</button>
 <button id="aiClose" aria-label="Fechar chat">${svg('M6 6l12 12M18 6L6 18')}</button></div>
 <div id="aiScope" hidden><label for="aiChannel">Canal</label><select id="aiChannel"><option value="">Todos os canais autorizados</option></select></div>
 <div id="aiLog" role="log" aria-label="Conversa com a Supervisora" tabindex="0"></div>
 <div class="aiFoot">
 <div id="aiStatus" role="status"></div>
 <div class="aiCompose"><textarea rows="2" id="aiInput" maxlength="800" aria-label="Mensagem para a Supervisora" placeholder="Pergunte sobre o atendimento…"></textarea>
 <div class="aiActions">
 <button id="aiAudio" title="Anexar áudio de até 60 segundos" aria-label="Anexar áudio">${svg('M20 11l-8 8a6 6 0 0 1-9-8l9-9a4.5 4.5 0 0 1 6 6l-9 9a2.4 2.4 0 0 1-3-3l8-8')}</button>
 <input id="aiFile" type="file" accept="audio/*" hidden>
 <button id="aiMic" title="Gravar até 60 segundos" aria-label="Gravar áudio">${mic}</button>
 <span id="aiLimit">Áudio até 1 min</span>
 <button id="aiSend" aria-label="Enviar ao chat" class="aiPrimary">${svg('M12 20V4M5 11l7-7 7 7')}</button></div></div>
 <p>Uso interno · Não envia mensagens ao cliente.</p></div>
</dialog>`,
)
const log = $('aiLog'),
  dialog = $('agent'),
  input = $('aiInput'),
  channel = $('aiChannel'),
  org = $('org')
const status = (text) => {
  $('aiStatus').textContent = text
}
const node = (tag, text, cls = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  return el
}
function button(text, fn, cls = '') {
  const b = node('button', text, cls)
  b.type = 'button'
  b.onclick = fn
  return b
}
let thread,
  company,
  busy = false,
  capture,
  login,
  demo,
  recording = false,
  confirmBox
function lock(value) {
  busy = value
  for (const id of ['aiAudio', 'aiInput', 'aiSend', 'aiFile', 'aiChannel'])
    $(id).disabled = value
  $('aiMic').disabled = value && !recording
  log.setAttribute('aria-busy', String(value))
}
function reset(clearChannel = false) {
  thread = crypto.randomUUID()
  company = org.value
  confirmBox = null
  stopCapture(true)
  lock(false)
  if (clearChannel) {
    channel.replaceChildren(new Option('Todos os canais autorizados', ''))
    $('aiScope').hidden = true
  }
  $('aiOrg').textContent =
    (demo ? 'Simulação · ' : '') +
    (org.selectedOptions[0]?.textContent || 'Todas as associações')
  input.value = ''
  status('')
  log.replaceChildren()
  const hello = node('div', '', 'aiWelcome')
  hello.append(
    node('div', 'Onde você quer começar?', 'aiLead'),
    node(
      'p',
      'Consulte a última leitura e escolha um ticket para aprofundar. O chat usa a associação selecionada e o canal indicado aqui.',
    ),
  )
  const shortcuts = node('div', '', 'aiPills')
  for (const [label, query] of [
    [
      'Ver atrasos e prioridades',
      'Quais atendimentos estão atrasados e quem precisa de resposta agora?',
    ],
    ['Primeira resposta', 'Primeira resposta'],
    ['Clientes que voltaram', 'Clientes que voltaram a escrever'],
    ['Follow-up comercial', 'Follow-up comercial'],
    ['Entender os KPIs', 'Explique os indicadores'],
    ['Meus acompanhamentos', 'Meus acompanhamentos'],
  ])
    shortcuts.append(button(label, () => ask(query)))
  hello.append(shortcuts)
  log.append(hello)
}
window.addEventListener('supervisor-access', ({ detail }) => {
  $('askAgent').hidden = !detail.enabled
  if (login !== detail.login || !detail.enabled) {
    if (dialog.open) dialog.close()
    log.replaceChildren()
    thread = null
  }
  login = detail.login
  demo = detail.demo
})
org.addEventListener('change', () => reset(true))
channel.onchange = () => reset()
$('askAgent').onclick = () => {
  if (!thread || company !== org.value) reset(true)
  dialog.showModal()
  $('aiClose').focus()
}
$('aiClose').onclick = () => dialog.close()
dialog.onclose = () => stopCapture(true)
$('aiReset').onclick = () => reset()
function group(box, labels) {
  const actions = node('div', '', 'aiPills')
  for (const [label, fn, cls] of labels) actions.append(button(label, fn, cls))
  box.append(actions)
}
function renderResult(r) {
  const box = node('div', '', 'aiReply')
  box.append(node('div', r.text, 'aiBody'))
  if (r.channels) {
    const selected = channel.value
    const options = new Set(r.channels)
    if (selected) options.add(selected)
    channel.replaceChildren(
      new Option('Todos os canais autorizados', ''),
      ...[...options].map((c) => new Option(c, c)),
    )
    channel.value = selected
    $('aiScope').hidden = !options.size
  }
  if (r.counts && Object.hasOwn(r.counts, 'first') && r.mode === 'work') {
    group(box, [
      ['Primeira resposta · ' + r.counts.first, () => ask('Primeira resposta')],
      [
        'Voltou a escrever · ' + r.counts.return,
        () => ask('Clientes que voltaram a escrever'),
      ],
      ['Comercial · ' + r.counts.sales, () => ask('Follow-up comercial')],
      ['Conferir · ' + r.counts.verify, () => ask('Conferir histórico')],
    ])
  }
  if (r.warnings?.length) box.append(node('p', r.warnings.join(' '), 'aiWarn'))
  const actions = (row, i) => {
    const which = { view: r.view, index: i }
    const list = [
      ['Por quê?', () => ask('Por que esse caso?', which)],
      ['Analisar', () => ask('Analise a conversa', which)],
      ['Sugerir resposta', () => ask('O que eu poderia responder?', which)],
    ]
    if (row?.canClaim || r.canClaim)
      list.push([
        'Assumir acompanhamento',
        () => ask('Assumir acompanhamento', which),
        'aiClaim',
      ])
    return list
  }
  if (r.selection) group(box, actions(null, r.selection))
  if (r.rows) {
    for (const old of log.querySelectorAll('.aiReply button'))
      old.disabled = true
    box.dataset.list = 'true'
    if (r.pages > 1)
      box.append(node('p', 'Página ' + r.page + ' de ' + r.pages, 'aiPage'))
    for (const row of r.rows) {
      const item = node('section', '', 'aiCase')
      item.append(
        node(
          'div',
          row.index + '.  #' + row.ref + ' · ' + row.name,
          'aiCaseTitle',
        ),
        node(
          'div',
          row.level + ' · ' + row.category + (row.delay ? ' · Em atraso' : ''),
          row.stale ? 'aiDim' : row.priority === 0 ? 'aiUrgent' : 'aiType',
        ),
        node('b', row.task),
        node(
          'p',
          [row.queue, row.channel || 'Canal não informado'].join(' · '),
        ),
      )
      for (const [label, value] of [
        ['Responsável', row.owner],
        ['Espera', row.wait],
        ['Motivo', row.reason],
        ['Próxima ação', row.action],
        ['Acompanhamento', row.tracker && row.tracker + ' · ' + row.trackedAt],
      ]) {
        if (!value) continue
        const line = node('div', '', 'aiLine')
        line.append(
          node('strong', label + ' · '),
          document.createTextNode(value),
        )
        item.append(line)
      }
      group(item, actions(row, row.index))
      box.append(item)
    }
    const pag = []
    if (r.page > 1)
      pag.push(['Anterior', () => ask('', { page: r.page - 1, view: r.view })])
    if (r.page < r.pages)
      pag.push([
        'Próxima página',
        () => ask('', { page: r.page + 1, view: r.view }),
        'aiClaim',
      ])
    if (pag.length) group(box, pag)
  }
  if (r.token) {
    confirmBox = box
    group(box, [
      ['Cancelar', () => ask('', { cancel: true })],
      [
        'Confirmar acompanhamento',
        () => ask('', { confirm: r.token }),
        'aiPrimary',
      ],
    ])
  }
  log.append(box)
  log.scrollTop = Math.max(0, box.offsetTop - 8)
}
async function post(route, body, voice = false) {
  const res = await fetch(route, {
    method: 'POST',
    headers: {
      'Content-Type': voice ? 'application/octet-stream' : 'application/json',
    },
    body,
    signal: AbortSignal.timeout(voice ? 70000 : 20000),
  })
  if (res.status === 401) {
    location.replace('/')
    throw Error('Sessão expirada.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok)
    throw Error(
      data.error ||
        'Operação não confirmada. Consulte a lista antes de tentar novamente.',
    )
  return data
}
async function ask(text, extra = {}) {
  if (busy) return
  const id = thread
  if (confirmBox) {
    confirmBox.querySelector('.aiPills')?.remove()
    confirmBox = null
  }
  lock(true)
  if (extra.confirm)
    log.append(node('div', 'Confirmar acompanhamento', 'aiYou'))
  if (text) log.append(node('div', text, 'aiYou'))
  log.scrollTop = log.scrollHeight
  status(
    extra.confirm ? 'Conferindo a pendência…' : 'Consultando a Supervisora…',
  )
  try {
    const response = await post(
      '/api/chat',
      JSON.stringify({
        thread,
        company,
        channel: channel.value,
        text,
        ...extra,
      }),
    )
    if (id !== thread) return
    status('')
    renderResult(response)
  } catch (e) {
    if (id === thread) status(e.message)
  } finally {
    if (id === thread) lock(false)
  }
}
function submit() {
  if (!busy && input.value.trim()) {
    const t = input.value.trim()
    input.value = ''
    ask(t)
  }
}
$('aiSend').onclick = submit
input.onkeydown = (e) => {
  if (
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing &&
    !matchMedia('(pointer:coarse)').matches
  ) {
    e.preventDefault()
    submit()
  }
}
async function transcribe(blob, id) {
  if (thread !== id) return
  lock(true)
  status('Transcrevendo…')
  try {
    if (!blob.size || blob.size > 10 * 1024 * 1024)
      throw Error('Escolha um áudio de até 10 MB.')
    const ctx = new OfflineAudioContext(1, 1, 16000)
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer())
    if (buf.duration > 60 || buf.duration < 0.25)
      throw Error('Use um áudio de até 60 segundos.')
    const pcm = Int16Array.from(
      buf.getChannelData(0),
      (x) => Math.max(-1, Math.min(1, x)) * 32767,
    )
    if (thread !== id || !dialog.open) return
    const { text } = await post('/api/voz', pcm, true)
    if (thread !== id) return
    if (!text) throw Error('Não identifiquei fala. Tente novamente ou digite.')
    const combined = (input.value + ' ' + text).trim()
    if (combined.length > 800)
      throw Error(
        'A mensagem ultrapassa 800 caracteres. Encurte o texto e tente novamente.',
      )
    input.value = combined
    status('Revise a transcrição antes de enviar.')
  } catch (e) {
    if (thread === id)
      status(
        e.name === 'EncodingError'
          ? 'Formato não reconhecido. Tente um áudio WAV ou MP3.'
          : e.message,
      )
  } finally {
    if (thread === id) {
      lock(false)
      if (dialog.open) input.focus()
    }
  }
}
$('aiAudio').onclick = () => $('aiFile').click()
$('aiFile').onchange = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) transcribe(file, thread)
}
function stopCapture(cancel) {
  const c = capture
  if (!c) return
  c.cancel = cancel
  clearTimeout(c.timer)
  if (c.recorder.state !== 'inactive') c.recorder.stop()
  c.stream.getTracks().forEach((t) => t.stop())
  capture = null
  recording = false
  $('aiMic').innerHTML = mic
  $('aiMic').setAttribute('aria-label', 'Gravar áudio')
  if (cancel) {
    lock(false)
    status('')
  }
}
$('aiMic').onclick = async () => {
  if (capture) return stopCapture(false)
  const id = thread
  let stream
  lock(true)
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (id !== thread || !dialog.open) {
      stream.getTracks().forEach((t) => t.stop())
      if (id === thread) lock(false)
      return
    }
    const recorder = new MediaRecorder(stream)
    const c = (capture = { recorder, stream, chunks: [], cancel: false })
    recorder.ondataavailable = (e) => c.chunks.push(e.data)
    recorder.onstop = () => {
      if (!c.cancel)
        transcribe(new Blob(c.chunks, { type: recorder.mimeType }), id)
    }
    recorder.start()
    recording = true
    $('aiMic').disabled = false
    $('aiMic').innerHTML = stop
    $('aiMic').setAttribute('aria-label', 'Parar gravação')
    status('Gravando… Toque no quadrado para parar.')
    c.timer = setTimeout(() => stopCapture(false), 58000)
  } catch {
    stream?.getTracks().forEach((t) => t.stop())
    if (thread === id) {
      stopCapture(true)
      lock(false)
      status('Microfone indisponível. Anexe um áudio ou digite.')
    }
  }
}
