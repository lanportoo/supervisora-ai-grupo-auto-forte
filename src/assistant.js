import { randomUUID } from 'node:crypto'
import { compare, fmt, readCompany, permitted } from './worklist.js'

const normalize = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const modes = {
  first: 'Primeira resposta',
  return: 'Cliente voltou a escrever',
  sales: 'Follow-up comercial',
  verify: 'Conferir histórico',
  work: 'Pendências',
  late: 'Atrasados',
  mine: 'Meus acompanhamentos',
}
const size = 5
async function engine(path, body) {
  const url = process.env.ASSISTANT_ENGINE
  if (!url) throw Error('unavailable')
  const res = await fetch(url + path, {
    method: 'POST',
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(path === '/speech' ? 60000 : 3500),
  })
  if (!res.ok) throw Error('engine')
  return res.json()
}
async function understand(q) {
  if (
    /\b(envi[ae]|mand[ae]|transfir|transferir|transfer[ea]|encerr[ae]|finaliz[ae]|dispar[ae])\w*\b/.test(
      q,
    ) &&
    !/poderia|sugira|sugestao|rascunho/.test(q)
  )
    return 'denied'
  if (/meus acompanhamentos|assumi ate/.test(q)) return 'mine'
  if (/assum(ir|o|a)|acompanhar (este|esse|o ticket)/.test(q)) return 'prepare'
  if (/por ?que|motivo|qual a razao/.test(q)) return 'why'
  if (/^(mais|proxim[ao]( pagina)?|avancar)$/.test(q)) return 'next'
  if (/^(voltar|anterior|pagina anterior)$/.test(q)) return 'back'
  if (
    /atras|vencid|fora do prazo/.test(q) &&
    !/quem|agora|prioridade|precisa/.test(q)
  )
    return 'late'
  if (/conferir historico/.test(q)) return 'verify'
  if (/^primeira resposta$/.test(q)) return 'first'
  if (/^clientes que voltaram a escrever$/.test(q)) return 'return'
  if (/^follow-up comercial$/.test(q)) return 'sales'
  if (
    /(indicador|kpi|significa|explique|como (e |se )?calcul|metrica|entender o painel)/.test(
      q,
    )
  )
    return 'metrics'
  // O modelo local interpreta somente intenções de leitura. Nunca autoriza ações.
  if (process.env.ASSISTANT_ENGINE) {
    try {
      const inferred = (await engine('/intent', q)).intent
      if (
        [
          'work',
          'analysis',
          'draft',
          'metrics',
          'why',
          'sales',
          'first',
          'return',
        ].includes(inferred)
      )
        return inferred
    } catch {}
  }
  if (/analise|analisar|conversa|resuma|resumo do ticket/.test(q))
    return 'analysis'
  if (
    /poderia responder|sugerir|sugira|o que (eu )?respondo|rascunho|como respon/.test(
      q,
    )
  )
    return 'draft'
  if (/primeir[oa] (resposta|atendimento|contato)/.test(q)) return 'first'
  if (/volt(ar|ou)|escreveu de novo|retornos dos clientes/.test(q))
    return 'return'
  if (/comercial|follow.?up|oportunidades|propostas|leads/.test(q))
    return 'sales'
  if (
    /penden|prioridad|atras|quem precisa|sem resposta|resposta agora|fila|urgente|atendimento/.test(
      q,
    )
  )
    return 'work'
  if (/#\s*\d+|^(primeiro|segundo|terceiro)/.test(q)) return 'analysis'
  return 'unknown'
}
const title = (r) => r.name + ' · #' + r.ref
function explain(r, mode, index) {
  const top =
    title(r) +
    ' · ' +
    r.task +
    '\nResponsável · ' +
    r.owner +
    ' · ' +
    r.wait +
    '\n'
  if (mode === 'why')
    return (
      top +
      (index < 0 ? '' : 'Posição ' + (index + 1) + ' da lista. ') +
      r.level +
      ' · ' +
      r.reason +
      '.\nA ordem considera a prioridade da triagem, depois o prazo vencido e a maior espera registrada. ' +
      r.action
    )
  if (mode === 'draft') {
    if (
      !r.active ||
      r.stale ||
      r.kind === 'verify' ||
      r.solution === 'reported'
    )
      return (
        top +
        'Confira o histórico atual no Wit antes de responder. A pendência não está suficientemente confirmada.'
      )
    const msg =
      r.priority === 0 && /socorro|assistência na estrada/i.test(r.task)
        ? 'Recebi seu pedido de assistência. Você está em um local seguro?'
        : r.kind === 'sales'
          ? 'Olá! Ficou alguma dúvida sobre a proposta que conversamos? Estou à disposição para ajudar.'
          : r.kind === 'return'
            ? 'Obrigado por nos avisar. Vou conferir o que ficou pendente no seu atendimento e retornar por aqui.'
            : r.task && !/confirmar|revisar/i.test(r.task)
              ? 'Olá! Recebi sua solicitação sobre ' +
                r.task.toLocaleLowerCase('pt-BR') +
                '. Vou verificar o próximo passo e retornar por aqui.'
              : null
    return (
      top +
      (msg
        ? 'Rascunho para revisão, sem envio\n“' +
          msg +
          '”\nConfira se o texto se aplica e se a informação já foi fornecida.'
        : 'Não identifiquei o pedido com segurança. Confira o histórico antes de fazer outra pergunta.')
    )
  }
  return (
    top +
    [r.reason, r.issue, ...r.signs.filter((x) => x !== r.reason)]
      .filter(Boolean)
      .join(' · ') +
    '\n' +
    (r.customer
      ? 'Última fala registrada do cliente às ' + r.customer + '. '
      : 'Horário da última fala indisponível. ') +
    (r.answered
      ? 'Resposta humana identificada' +
        (r.answer ? ' às ' + r.answer : '') +
        '. '
      : 'Sem resposta humana comprovada neste trecho. ') +
    (r.solution === 'confirmed'
      ? 'O cliente confirmou a solução. '
      : 'Solução sem confirmação do cliente. ') +
    '\n' +
    r.action +
    '\nAnálise dos sinais coletados. O texto integral da conversa não fica armazenado.'
  )
}
const canWrite = (g, demo) => demo || g.canFollow === true
function card(r, i, g, demo) {
  const {
    ref,
    name,
    owner,
    wait,
    category,
    reason,
    action,
    task,
    channel,
    queue,
    level,
    delay,
    tracker,
    trackedAt,
    stale,
  } = r
  return {
    ref,
    name,
    owner,
    wait,
    category,
    reason,
    action,
    task,
    channel,
    queue,
    level,
    delay,
    tracker,
    trackedAt,
    stale,
    index: i + 1,
    canClaim: !!(canWrite(g, demo) && r.valid && !tracker),
  }
}
function proposal(r, g, demo, st) {
  if (!canWrite(g, demo))
    return { text: 'Seu perfil permite somente consulta.' }
  if (r.tracker)
    return {
      text:
        title(r) + ' já está em acompanhamento interno por ' + r.tracker + '.',
    }
  if (!r.valid || st.now - r.at > 420000)
    return {
      text:
        title(r) +
        ' · Não há confirmação recente de uma pendência aberta. Confira o Wit e aguarde a próxima coleta.',
    }
  const token = randomUUID()
  st.proposal = { token, r, expires: st.now + 120000 }
  return {
    text:
      title(r) +
      ' · ' +
      r.queue +
      '\n' +
      r.task +
      '\nVocê (' +
      g.login +
      ') passará a acompanhar esta ocorrência internamente. O responsável no Wit e a fila continuarão iguais. Nenhuma mensagem será enviada. Confirmar em até 2 minutos?',
    token,
  }
}
async function claim(database, grant, record, now) {
  const { db, client } = database
  const { r, token } = record
  return db.transaction(async (tx) => {
    // Serializa a checagem da última leitura com a gravação de novas coletas.
    await tx.exec('LOCK TABLE scans IN SHARE MODE')
    const current = await readCompany(tx, client, grant, now(), r.channel)
    const next = current.list.find((x) => x.occurrence === r.occurrence)
    let result =
      !next?.valid || r.revision !== next.revision || now() > record.expires
        ? 'changed'
        : 'claimed'
    const insert = async () =>
      tx.query(
        `INSERT INTO supervision_events(request_id,association,operation,channel,ref,occurrence,actor,result)
     SELECT $1,$2,$3,$4,$5,$6,$7,$8 FROM identity_guard WHERE association=$2 ON CONFLICT DO NOTHING RETURNING result`,
        [
          token,
          r.id,
          r.operation,
          r.channel,
          r.ref,
          r.occurrence,
          grant.login,
          result,
        ],
      )
    if (!(await insert()).rows.length) {
      result = 'taken'
      if (!(await insert()).rows.length) throw Error('duplicate')
    }
    return {
      text:
        title(r) +
        ' · ' +
        {
          claimed:
            'Acompanhamento interno registrado para ' +
            grant.login +
            '. Última leitura válida em ' +
            fmt(next?.at || r.at) +
            '.',
          changed:
            'A pendência mudou ou não foi possível confirmá-la na leitura atual. Acompanhamento não assumido.',
          taken: 'Outra pessoa já assumiu o acompanhamento.',
        }[result],
      result,
    }
  })
}
const help =
  'Posso listar atrasos e pendências, explicar indicadores, analisar um ticket e sugerir uma resposta. Selecione um caso na lista ou informe o número com #.'
export function assistant({ dbs, demo, auth, now }) {
  const states = new WeakMap()
  return async (req, grant, respond) => {
    if (demo) grant = { clients: [...dbs.keys()], login: 'Demonstração' }
    const session = demo ? auth : auth.session(req)
    if (!session || !!grant.chatDisabled) return respond(403, {})
    const voice = req.url === '/api/voz'
    if (
      req.method !== 'POST' ||
      req.headers.origin !==
        (demo ? 'http://' : 'https://') + req.headers.host ||
      (req.headers['sec-fetch-site'] &&
        req.headers['sec-fetch-site'] !== 'same-origin') ||
      req.headers['content-type']?.split(';')[0] !==
        (voice ? 'application/octet-stream' : 'application/json')
    )
      return respond(403, {})
    const chunks = []
    let n = 0
    for await (const chunk of req) {
      n += chunk.length
      if (n > (voice ? 1920000 : 6144)) return respond(413, {})
      chunks.push(chunk)
    }
    const raw = Buffer.concat(chunks)
    if (voice) {
      if (n < 8000 || n % 2) return respond(422, {})
      try {
        return respond(200, await engine('/speech', raw))
      } catch {
        return respond(503, {
          error: 'Transcrição indisponível. Tente novamente ou digite.',
        })
      }
    }
    let b
    try {
      b = JSON.parse(raw.toString())
    } catch {
      return respond(400, {})
    }
    if (
      !b ||
      typeof b.company !== 'string' ||
      typeof b.channel !== 'string' ||
      typeof b.thread !== 'string' ||
      !/^[-\w]{8,64}$/.test(b.thread) ||
      b.channel.length > 120
    )
      return respond(400, {})
    if (b.company && !grant.clients.includes(b.company)) return respond(403, {})
    const ids = b.company
      ? [b.company]
      : grant.clients.filter(
          (id) => !b.channel || permitted(grant, id, b.channel),
        )
    if (b.channel && !ids.some((id) => permitted(grant, id, b.channel)))
      return respond(403, {})
    const key = JSON.stringify([
      b.thread,
      b.company,
      b.channel,
      grant.clients,
      grant.channels,
    ])
    let st = states.get(session)
    if (st?.key !== key || st.created + 600000 < now()) {
      st = { key, created: now(), rows: [], selected: -1 }
      states.set(session, st)
    }
    if (st.busy) return respond(409, { error: 'Aguarde a consulta atual.' })
    st.busy = true
    st.now = now()
    const out = (obj) => respond(200, { ...obj, demo })
    try {
      const pending = st.proposal
      delete st.proposal
      if (b.confirm) {
        if (
          !pending ||
          pending.token !== b.confirm ||
          !canWrite(grant, demo) ||
          pending.expires < now() ||
          !permitted(grant, pending.r.id, pending.r.channel) ||
          !ids.includes(pending.r.id)
        )
          return respond(409, {
            error:
              'Confirmação inválida ou expirada. Consulte a ocorrência novamente.',
          })
        const result = await claim(dbs.get(pending.r.id), grant, pending, now)
        if (result.result === 'claimed') pending.r.tracker = grant.login
        return out(result)
      }
      if (b.cancel)
        return out({ text: 'Acompanhamento cancelado. Nenhuma alteração.' })
      const page = (number) => {
        st.number = number
        const start = (number - 1) * size
        return out({
          text: st.summary,
          view: st.view,
          channels: st.channels,
          mode: st.mode,
          total: st.rows.length,
          page: number,
          pages: Math.ceil(st.rows.length / size),
          rows: st.rows
            .slice(start, start + size)
            .map((r, i) => card(r, i + start, grant, demo)),
          counts: st.counts,
          warnings: st.warnings,
        })
      }
      if (b.page !== undefined) {
        if (
          b.view !== st.view ||
          !Number.isSafeInteger(b.page) ||
          b.page < 1 ||
          b.page > Math.ceil(st.rows.length / size)
        )
          return respond(409, {
            error: 'A lista mudou. Consulte as pendências novamente.',
          })
        return page(b.page)
      }
      if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 800)
        return respond(400, {})
      const q = normalize(b.text.trim())
      const mode = await understand(q)
      if (mode === 'next' || mode === 'back') {
        const dest = st.number + (mode === 'next' ? 1 : -1)
        if (!st.view || !dest || dest > Math.ceil(st.rows.length / size))
          return out({ text: 'Sem outra página nessa direção.' })
        return page(dest)
      }
      if (mode === 'denied')
        return out({
          text: 'Este chat não envia mensagens, não encerra nem transfere tickets. Posso sugerir um rascunho.',
        })
      const detail = ['why', 'draft', 'analysis', 'prepare'].includes(mode)
      const ref = q.match(/(?:#|ticket\s*)\s*(\d+)/)?.[1]
      if (detail && !ref) {
        if (
          b.index !== undefined &&
          (b.view !== st.view || !Number.isSafeInteger(b.index) || b.index < 1)
        )
          return respond(409, { error: 'Selecione o caso na lista atual.' })
        const ordinal = [
          'primeir',
          'segund',
          'terceir',
          'quart',
          'quint',
        ].findIndex((x) => new RegExp('\\b' + x + '[oa]\\b').test(q))
        const i =
          b.index !== undefined
            ? b.index - 1
            : ordinal >= 0
              ? ordinal
              : st.selected
        const r = st.rows[i]
        if (!r || !permitted(grant, r.id, r.channel))
          return out({
            text: 'Selecione uma ocorrência na lista atual ou consulte o ticket com # e o número.',
          })
        st.selected = i
        if (st.now - r.at > 420000) {
          r.stale = true
          r.valid = false
          st.warnings = ['Leitura anterior. Atualize a lista antes de agir.']
        }
        if (mode === 'prepare') return out(proposal(r, grant, demo, st))
        return out({
          text: explain(r, mode, i),
          warnings: st.warnings,
          canClaim: card(r, i, grant, demo).canClaim,
          selection: i + 1,
          view: st.view,
        })
      }
      if (!detail && !Object.hasOwn(modes, mode) && mode !== 'metrics')
        return out({ text: help })
      const warnings = [],
        channels = new Set(),
        full = []
      const times = []
      for (const id of ids) {
        const { db, client } = dbs.get(id)
        try {
          const c = await readCompany(db, client, grant, now(), b.channel)
          c.channels.forEach((x) => channels.add(x))
          if (c.stale)
            warnings.push(
              client.name +
                ' sem leitura recente. Os dados anteriores exigem conferência.',
            )
          if (c.restricted)
            warnings.push(
              client.name + ' · Somente canais identificados e autorizados.',
            )
          if (Number.isFinite(c.at)) times.push(client.name + ' ' + fmt(c.at))
          full.push(...c.list)
        } catch {
          warnings.push(client.name + ' indisponível. Total parcial.')
        }
      }
      if (!times.length)
        return out({
          text: 'Não há leitura disponível para este recorte. Confira as coletas antes de agir.',
          warnings,
        })
      const current = full.filter((r) => r.active).sort(compare)
      const counts = Object.fromEntries(
        ['first', 'return', 'sales', 'verify'].map((k) => [
          k,
          current.filter((r) => r.kind === k).length,
        ]),
      )
      const limits = ids
        .map((id) => dbs.get(id).client)
        .map(
          (c) =>
            c.name +
            ' ' +
            c.queueMinutes +
            ' min em fila e ' +
            c.transferMinutes +
            ' min após transferência',
        )
        .join('. ')
      if (mode === 'metrics') {
        const queue = full.filter((r) => r.inQueue)
        const totals = [
          ['Na fila', queue.length],
          ['Prioridades', queue.filter((r) => r.priority <= 1).length],
          [
            'Fila default',
            queue.filter((r) => r.queue.toLowerCase() === 'default').length,
          ],
          ['Sem resposta', queue.filter((r) => r.human === 'unseen').length],
          ['Respondidos', queue.filter((r) => r.human === 'yes').length],
          [
            'Resolvidos',
            queue.filter((r) => r.solution === 'confirmed').length,
          ],
        ]
          .map(([label, n]) => label + ' · ' + n)
          .join('\n')
        return out({
          text:
            totals +
            '\n\nNa fila conta os tickets da última leitura. Prioridades reúne urgências e casos prioritários. Fila default é a entrada sem setor definido. Sem resposta indica ausência de resposta humana visível. Respondidos exige evidência humana. Resolvidos exige confirmação do associado. Os indicadores se sobrepõem.\n' +
            limits +
            '.\nO chat inclui também retornos pendentes após a saída da fila. Usa a associação e o canal selecionados, sem os demais filtros do painel. ' +
            times.join(' · '),
          warnings,
        })
      }
      let rows
      if (detail) {
        rows = full.filter((r) => r.ref === ref)
        if (!rows.length)
          return out({
            text: 'Ticket não localizado no recorte autorizado.',
            warnings,
          })
      } else
        rows =
          mode === 'work'
            ? current
            : mode === 'mine'
              ? current.filter((r) => r.tracker === grant.login)
              : mode === 'late'
                ? current.filter((r) => r.delay)
                : current.filter((r) => r.kind === mode)
      const view = randomUUID()
      if (
        ['work', 'sales'].includes(mode) &&
        !current.some((r) => r.kind === 'sales')
      )
        warnings.push(
          'Sem follow-up comercial vencido com prazo registrado. Uma fila comercial, por si só, não comprova atraso.',
        )
      if (!b.channel && full.some((r) => !r.channel))
        warnings.push('Há tickets sem identificação do canal.')
      Object.assign(st, {
        rows,
        created: now(),
        number: 1,
        selected: rows.length && (!detail || rows.length === 1) ? 0 : -1,
        mode,
        counts,
        channels: [...channels],
        warnings,
        view,
        summary:
          (detail
            ? 'Escolha a empresa ou o canal do ticket.'
            : modes[mode] +
              ' · ' +
              rows.length +
              ' ' +
              (rows.length === 1 ? 'caso' : 'casos') +
              ' · ' +
              rows.filter((r) => r.delay).length +
              ' com prazo vencido') +
          '\n' +
          times.join(' · '),
      })
      if (detail && rows.length === 1) {
        if (mode === 'prepare') return out(proposal(rows[0], grant, demo, st))
        return out({
          text: explain(rows[0], mode, -1),
          canClaim: card(rows[0], 0, grant, demo).canClaim,
          selection: 1,
          view,
          warnings,
        })
      }
      return page(1)
    } finally {
      st.busy = false
    }
  }
}
