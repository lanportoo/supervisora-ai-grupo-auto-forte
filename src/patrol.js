// A comparação usa somente a última coleta conciliada do próprio leitor.
export const interval = 180000
export const fullInterval = 1800000
export function planReview(result, previous, now, full) {
  const same =
    previous &&
    ['client', 'account', 'operation', 'provider'].every(
      (k) => result[k] === previous[k],
    )
  const byRef = new Map((same ? previous.tickets : []).map((t) => [t.ref, t]))
  const required = new Set(),
    optional = []
  const reusable = new Map()
  for (const t of result.tickets) {
    const prev = byRef.get(t.ref)
    const a = prev?.analysis
    if (
      !a ||
      a.model !== 'pt-04' ||
      a.at > now ||
      !(now - a.at < fullInterval + 300000) ||
      t.queue !== prev.queue ||
      t.seconds < prev.seconds ||
      t.seconds >= 86400 !== prev.seconds >= 86400 ||
      (a.priority !== 0 && t.seconds >= 1800 !== prev.seconds >= 1800) ||
      (a.target && !result.queues.some((q) => q.queue === a.target))
    ) {
      required.add(t.ref)
      continue
    }
    reusable.set(t.ref, a)
    if (full || prev.retry || a.priority === 0) required.add(t.ref)
    else if (t.seconds < 86400) optional.push({ ref: t.ref, at: a.at })
  }
  if (!full) {
    optional.sort((a, b) => a.at - b.at)
    for (const t of optional.slice(0, Math.max(0, 5 - required.size)))
      required.add(t.ref)
  }
  result.cycle = full ? 'full' : 'quick'
  result.intervalMs = interval
  return { required, reusable }
}
export function completeReview(result, plan) {
  result.opened = 0
  result.cached = 0
  result.missed = 0
  for (const t of result.tickets) {
    if (t.analysis) {
      result.opened++
      continue
    }
    if (plan.required.has(t.ref)) result.missed++
    const a = plan.reusable.get(t.ref)
    if (a) {
      t.analysis = a
      t.reused = true
      if (plan.required.has(t.ref)) t.retry = true
      result.cached++
    }
  }
  result.reviewed = result.opened + result.cached
  return result
}
