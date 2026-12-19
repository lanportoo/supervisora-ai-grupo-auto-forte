import { createHash, randomBytes, timingSafeEqual, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
const derive = promisify(scrypt)
const digest = (x) => createHash('sha256').update(x).digest()
const same = (x, y) => timingSafeEqual(digest(x), digest(y))
const windowMs = 10 * 60_000,
  ttl = 8 * 3600_000
const cookie = '__Host-supervisora'
export function sessions(access, now) {
  const links = new Map(),
    active = new Map(),
    attempts = new Map()
  const forget = (t) => {
    for (const [k, v] of links) if (t >= v.until) links.delete(k)
    for (const [k, v] of active) if (t >= v.until) active.delete(k)
    for (const [k, v] of attempts) if (t >= v.until) attempts.delete(k)
  }
  const key = (req) =>
    digest(
      (req.headers.cookie || '')
        .split(/;\s*/)
        .find((x) => x.startsWith(cookie + '=')) || '',
    ).toString('hex')
  const originOK = (req) =>
    req.headers.origin === 'https://' + req.headers.host &&
    (!req.headers['sec-fetch-site'] ||
      req.headers['sec-fetch-site'] === 'same-origin') &&
    req.headers['content-type']?.split(';')[0] === 'application/json'
  function current(req) {
    forget(now())
    const user = active.get(key(req))?.user
    if (user) return user
    // Local health and verification scripts only. The proxy strips Authorization.
    if (!req.headers['x-forwarded-proto'] && req.headers.authorization)
      return access.find(
        (a) =>
          a.password &&
          same(
            req.headers.authorization,
            'Basic ' +
              Buffer.from(a.login + ':' + a.password).toString('base64'),
          ),
      )
  }
  async function handle(req, res, respond) {
    if (req.method !== 'POST') return respond(405, {})
    if (!originOK(req)) return respond(403, {})
    const set = (token, age) =>
      res.setHeader(
        'Set-Cookie',
        cookie +
          '=' +
          token +
          '; Path=/; Max-Age=' +
          age +
          '; HttpOnly; Secure; SameSite=Strict',
      )
    if (req.url === '/api/sair') {
      active.delete(key(req))
      set('', 0)
      return respond(200, { ok: true })
    }
    const t = now()
    forget(t)
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress
    let bucket = attempts.get(ip)
    if (!bucket) {
      if (attempts.size >= 10000) return respond(429, {})
      attempts.set(ip, (bucket = { n: 0, until: t + windowMs }))
    }
    if (bucket.n >= 8) {
      res.setHeader('Retry-After', Math.ceil((bucket.until - t) / 1000))
      return respond(429, {})
    }
    bucket.n++
    let chunks = [],
      size = 0,
      data
    for await (const chunk of req) {
      size += chunk.length
      if (size > 2048) return respond(413, {})
      chunks.push(chunk)
    }
    try {
      data = JSON.parse(Buffer.concat(chunks).toString())
    } catch {
      return respond(400, {})
    }
    if (
      typeof data?.login !== 'string' ||
      typeof data?.password !== 'string' ||
      data.password.length > 256
    )
      return respond(400, {})
    const login = data.login.trim().toLowerCase()
    const user = access.find((a) => a.login === login)
    const shortcut =
      typeof data.shortcut === 'string' && data.shortcut.length === 43
    const secret = shortcut ? user?.temporary : user
    const salt = secret?.salt || '00000000000000000000000000000000'
    const derived = await derive(data.password, salt, 32, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    })
    if (!user) return respond(401, {})
    if (shortcut) {
      const id = digest(data.shortcut).toString('hex')
      const link = links.get(id)
      if (
        !link ||
        link.user !== user ||
        link.until <= now() ||
        !secret?.hash ||
        !(now() < secret.until)
      )
        return respond(401, {})
      if (!same(secret.hash, derived.toString('hex'))) {
        if (++link.failures >= 3) links.delete(id)
        return respond(401, {})
      }
      links.delete(id)
    } else {
      if (
        !(user.hash
          ? same(user.hash, derived.toString('hex'))
          : same(user.password, data.password))
      )
        return respond(401, {})
      if (data.action === 'shortcut') {
        if (!user.temporary?.hash || !(now() < user.temporary.until))
          return respond(410, {})
        for (const [id, link] of links) if (link.user === user) links.delete(id)
        const code = randomBytes(32).toString('base64url')
        links.set(digest(code).toString('hex'), {
          user,
          until: Math.min(now() + 120000, user.temporary.until),
          failures: 0,
        })
        attempts.delete(ip)
        return respond(200, { code })
      }
    }
    attempts.delete(ip)
    active.delete(key(req))
    if (active.size >= 5000) return respond(503, {})
    const token = randomBytes(32).toString('base64url')
    active.set(digest(cookie + '=' + token).toString('hex'), {
      user: shortcut ? { ...user, canFollow: false } : user,
      until: shortcut ? Math.min(t + ttl, secret.until) : t + ttl,
    })
    set(token, ttl / 1000)
    return respond(200, { ok: true })
  }
  return { current, handle, session: (req) => active.get(key(req)) }
}
