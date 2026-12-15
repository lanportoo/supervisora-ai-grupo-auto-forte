import test from 'node:test'
import assert from 'node:assert/strict'
import { makeServer } from '../src/http.js'
import { randomBytes, scryptSync } from 'node:crypto'
test('Login HTTPS, limite de tentativas, sessão e saída', async (t) => {
  const password = randomBytes(24).toString('base64url'),
    salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 32, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  }).toString('hex')
  let time = Date.now()
  const s = makeServer({
    demo: false,
    dbs: new Map(),
    now: () => time,
    access: [{ login: 'op', hash, salt, clients: [] }],
  })
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve))
  t.after(() => s.close())
  const url = 'http://127.0.0.1:' + s.address().port,
    origin = url.replace('http:', 'https:')
  const login = (pw, site = origin) =>
    fetch(url + '/api/entrar', {
      method: 'POST',
      headers: { origin: site, 'content-type': 'application/json' },
      body: JSON.stringify({ login: 'op', password: pw }),
    })
  const get = (cookie) => fetch(url + '/api/painel', { headers: { cookie } })
  assert.match(await (await fetch(url)).text(), /id="signin"/)
  assert.equal((await get('')).status, 401)
  assert.equal((await login(password, 'https://example.net')).status, 403)
  assert.equal((await login('incorrect')).status, 401)
  const r = await login(password)
  assert.equal(r.status, 200)
  const ck = r.headers.get('set-cookie')
  assert.match(ck, /HttpOnly; Secure; SameSite=Strict/)
  const cookie = ck.split(';')[0]
  const panel = await fetch(url, { headers: { cookie } })
  assert.match(panel.headers.get('x-robots-tag'), /^noindex/)
  assert.match(await panel.text(), /name="robots" content="noindex/)
  assert.equal((await (await get(cookie)).json()).login, 'op')
  assert.equal(
    (
      await fetch(url + '/api/sair', {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
      })
    ).status,
    200,
  )
  assert.equal((await get(cookie)).status, 401)
  const cookie2 = (await login(password)).headers
    .get('set-cookie')
    .split(';')[0]
  assert.notEqual(cookie, cookie2)
  time += 8 * 3600000 + 1
  assert.equal((await get(cookie2)).status, 401)
  for (let i = 0; i < 8; i++) assert.equal((await login(null)).status, 400)
  assert.equal((await login(password)).status, 429)
})

test('O atalho exige credencial forte, expira e funciona uma única vez no perfil de origem', async (t) => {
  const key = randomBytes(22).toString('hex')
  const pin = String(Math.floor(Math.random() * 900000) + 100000)
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(pin, salt, 32, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  }).toString('hex')
  let now = Date.now()
  const temporary = { salt, hash, until: now + 3600000 }
  const access = [{ login: 'operator', password: key, clients: [], temporary }]
  const s = makeServer({ demo: false, dbs: new Map(), now: () => now, access })
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  t.after(() => s.close())
  const host = '127.0.0.1:' + s.address().port
  const enter = (password, more = {}) =>
    fetch('http://' + host + '/api/entrar', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://' + host,
      },
      body: JSON.stringify({ login: 'operator', password, ...more }),
    })
  const issue = async () =>
    (await (await enter(key, { action: 'shortcut' })).json()).code
  assert.equal((await enter(pin)).status, 401)
  assert.equal((await enter(pin, { action: 'shortcut' })).status, 401)
  const shortcut = await issue()
  assert.equal(shortcut.length, 43)
  assert.equal((await enter(pin, { shortcut })).status, 200)
  assert.equal((await enter(pin, { shortcut })).status, 401)
  const old = await issue()
  now += 120001
  assert.equal((await enter(pin, { shortcut: old })).status, 401)
  now += 3600000
  assert.equal((await enter(key, { action: 'shortcut' })).status, 410)
  assert.equal((await enter(key)).status, 200)
})
test('Metadados e ícones públicos, sem dados de clientes', async (t) => {
  const s = makeServer({ demo: false, dbs: new Map(), access: [] })
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  t.after(() => s.close())
  const base = 'http://127.0.0.1:' + s.address().port
  const res = await fetch(base)
  const html = await res.text()
  assert.match(
    html,
    /rel="canonical" href="https:\/\/supervisora\.grupoautoforte\.com\/"/,
  )
  assert.match(html, /name="robots" content="index, follow/)
  assert.match(res.headers.get('x-robots-tag'), /^index, follow/)
  assert.match(html, /<title>Supervisora AI .*Grupo Auto Forte<\/title>/)
  assert.match(html, /og:image" content="https:[^"]+supervisora-social.png\?v=2"/)
  for (const path of ['/?acesso=teste', '/api/painel']) {
    const response = await fetch(base + path)
    assert.match(response.headers.get('x-robots-tag'), /^noindex/)
  }
  assert(!html.includes('data-review'))
  for (const path of [
    'favicon.ico',
    'favicon.svg',
    'apple-touch-icon.png',
    'supervisora-social.png',
    'robots.txt',
  ]) {
    const asset = await fetch(base + '/' + path)
    assert.equal(asset.status, 200)
    assert.match(
      asset.headers.get('content-type'),
      path.endsWith('txt') ? /text\/plain/ : /image\//,
    )
    assert((await asset.arrayBuffer()).byteLength > 12)
  }
  assert.equal((await fetch(base + '/api/painel')).status, 401)
})
