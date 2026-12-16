import { intent } from './intent.js'
import { operations, url, waitingQueue } from './wit.js'
import { assess, currentHistory } from './outcome.js'
import { triage } from './triage.js'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const bubbles =
  'div.rounded-2xl.rounded-bl-none, div.rounded-2xl.rounded-br-none'
// Confere a identidade e o vínculo da linha, inclusive quando o diálogo está aberto.
export async function visibleRows(page, cfg) {
  if (!cfg || page.url().split(/[?#]/)[0] !== url) throw Error('origin')
  const rows = await page.evaluate((cfg) => {
    const buttons = [...document.querySelectorAll('button')].filter(
      (el) => el.getClientRects().length,
    )
    const check = (label, name) =>
      buttons.some((b) => b.ariaLabel === label && b.innerText.trim() === name)
    const table = document.querySelector('table')
    const th = table?.querySelectorAll('th')
    if (
      !buttons.some((b) => b.innerText.trim() === cfg.account) ||
      !check('Operação', cfg.operation) ||
      !check('Provedor', cfg.provider) ||
      th?.[1]?.innerText.trim() !== 'Ticket' ||
      th?.[4]?.innerText.split('\n')[0].trim() !== 'Em fila'
    )
      return null
    return [...table.querySelectorAll('tbody tr')].map((r) => [
      r.cells[1]?.innerText.trim(),
      r.cells[3]?.innerText.trim(),
    ])
  }, cfg)
  return (
    rows?.map(([ref, value]) => {
      const { queue, transferred } = waitingQueue(value)
      return [ref, queue, !!transferred]
    }) ?? null
  )
}
export function readBubbles(elements) {
  return elements.slice(-25).map((el) => {
    const client = el.matches('.rounded-bl-none')
    const row = el.parentElement.parentElement
    const labels = [...row.querySelectorAll('span')].filter(
      (span) => !el.contains(span),
    )
    const sender =
      labels
        .find((span) => span.matches('.text-xs.font-bold'))
        ?.innerText.trim() || ''
    const stamp =
      labels
        .map((span) => span.innerText.trim())
        .find((v) => /^(?:\d\d\/\d\d\/\d{4} )?\d\d:\d\d$/.test(v)) || ''
    const time = stamp.slice(-5) || null
    const date = stamp.length === 16 ? stamp.slice(0, 10) : null
    const robot =
      !client &&
      (/^(?:supervisora de atendimento|supervisora ia|supervisora ai|bot|robo|robô|sistema|automação|automacao|chatbot|ia)(?:\b|$)/i.test(
        sender,
      ) ||
        /^Supervisora (?:de Atendimento|AI|IA):?$/i.test(
          el.querySelector(':scope > p > b:first-child')?.innerText.trim() ||
            '',
        ) ||
        row.innerText.split('\n').some((s) => s.trim() === 'Bot'))
    const internal =
      el.matches('.bg-warning-light,.bg-error-light') ||
      labels.some(
        (x) => x.matches('.font-medium') && x.innerText.trim() === 'Operador',
      )
    const paragraph = el.querySelector(':scope > p')
    const signature =
      paragraph?.querySelector(':scope > b:first-child')?.innerText.trim() || ''
    const signed =
      el.matches('.bg-primary-light') &&
      /^[\p{L}]{2,}(?: +[\p{L}'-]{2,}){1,5}:$/u.test(signature) &&
      (paragraph.textContent.split('\n')[0].trim() === signature ||
        paragraph.innerText.split('\n')[0].trim() === signature) &&
      !/bot|sistema|autom[aá]tic|virtual|equipe|atendimento|assistente|protocolo|aviso|mensagem|cliente/i.test(
        signature,
      )
    const agent =
      !robot &&
      !internal &&
      (signed ||
        (!!sender &&
          !/^(?:sistema|auto|assistente virtual|ia |api|wit|envio automático|operador)/i.test(
            sender,
          )))
    const text = paragraph?.innerText || ''
    return {
      side: client
        ? 'cliente'
        : internal
          ? 'interno'
          : robot
            ? 'bot'
            : agent
              ? 'agent'
              : 'outro',
      time,
      date,
      text: (agent && signed
        ? text.slice(signature.length).trim()
        : text
      ).slice(0, 1200),
      audio: !!el.querySelector('audio'),
      menu: robot && !!el.querySelector(':scope > div.space-y-3'),
    }
  })
}
export async function analyzeRow(page, cfg, t, queues) {
  const hasRow = async () =>
    (await visibleRows(page, cfg))?.some(
      ([ref, q, moved]) =>
        ref === t.ref && q === t.queue && moved === !!t.transferred,
    )
  if (!(await hasRow())) return
  const dlg = page.getByRole('dialog')
  if (await dlg.count()) throw Error('unexpected-dialog')
  const trigger = button(page, 'Ver histórico do ticket ' + t.ref)
  if ((await trigger.count()) !== 1) return
  try {
    await trigger.click({ timeout: 2200 })
    await dlg.waitFor({ timeout: 3000 })
    const items = dlg.locator(bubbles)
    await items.first().waitFor({ timeout: 5500 })
    let previous = await items.evaluateAll(readBubbles)
    for (let i = 0; i < 5; i++) {
      await delay(350)
      const current = await items.evaluateAll(readBubbles)
      if (
        current.length &&
        JSON.stringify(previous) === JSON.stringify(current)
      ) {
        if (await hasRow()) {
          const at = Date.now()
          const active = currentHistory(current, t, at)
          t.analysis = triage(t, queues, active, at)
          t.analysis.evidence = assess(active, at, t.since)
          if (t.queue === 'default') {
            t.intent = intent(active, t, at)
            // Não sugerir contato quando a janela está truncada ou há contato anterior.
            t.analysis.contactSafe =
              current.length < 25 &&
              current.every(
                (m) =>
                  m.side === 'cliente' ||
                  (m.side === 'bot' &&
                    !/assistente virtual da equipe|como (?:posso|podemos) ajudar|tipo de atendimento/i.test(
                      m.text,
                    )),
              )
          }
        }
        break
      }
      previous = current
    }
  } catch {
    // Não registrar mensagens, seletores com identificadores ou HTML.
  } finally {
    if (await dlg.count()) {
      await button(dlg, 'Fechar').click({ timeout: 2400 })
      await dlg.waitFor({ state: 'hidden', timeout: 2400 })
    }
  }
}
// A conciliação termina na última página. Revisitar as páginas em ordem inversa.
export async function enrichQueue(
  page,
  result,
  budget = 240000,
  selected = null,
) {
  const cfg = operations[result.client]
  const deadline = Date.now() + budget
  const pending = new Map(
    result.tickets
      .filter((t) => !selected || selected.has(t.ref))
      .map((t) => [t.ref, t]),
  )
  let previous = ''
  try {
    if (!cfg || Object.keys(cfg).some((key) => cfg[key] !== result[key]))
      throw Error('identity')
    for (
      let i = 0;
      i < result.pages && pending.size && Date.now() < deadline;
      i++
    ) {
      let rows, marker
      for (let n = 0; n < 20; n++) {
        rows = await visibleRows(page, cfg)
        marker = rows?.map(([ref]) => ref).join(',')
        if (marker && marker !== previous) break
        await delay(180)
      }
      if (!marker || marker === previous) break
      previous = marker
      for (const [ref, q] of rows
        .filter(([ref]) => pending.has(ref))
        .sort(
          (a, b) =>
            Number(b[1] === 'default') - Number(a[1] === 'default') ||
            pending.get(a[0]).seconds - pending.get(b[0]).seconds,
        )) {
        const t = pending.get(ref)
        if (!t || q !== t.queue || Date.now() >= deadline) continue
        await analyzeRow(page, cfg, t, result.queues)
        pending.delete(ref)
      }
      if (!pending.size || Date.now() >= deadline) break
      const prev = button(page, 'Página anterior')
      if ((await prev.count()) !== 1 || !(await prev.isEnabled())) break
      await prev.click({ timeout: 3000 })
    }
  } catch {
    // A foto conciliada continua válida mesmo com cobertura parcial de históricos.
  }
  result.reviewed = result.tickets.filter((t) => t.analysis).length
  return result
}
