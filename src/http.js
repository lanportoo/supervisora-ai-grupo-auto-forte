import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { sessions } from './session-auth.js'
import { assistant } from './assistant.js'
import { visibleSnapshot } from './worklist.js'
import { snapshot } from './store.js'
const assets = new Map([
  ['/favicon.ico', ['favicon.ico', 'image/x-icon']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/apple-touch-icon.png', ['apple-touch-icon.png', 'image/png']],
  ['/supervisora-social.png', ['supervisora-social.png', 'image/png']],
  ['/robots.txt', ['robots.txt', 'text/plain']],
])
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/login.js', ['login.js', 'text/javascript']],
  ['/chat.js', ['chat.js', 'text/javascript']],
  ['/chat.css', ['chat.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
])

export function makeServer({ demo, dbs, access, now = Date.now }) {
  const auth = sessions(access, now)
  const chat = assistant({ demo, dbs, auth, now })
  return createServer(async (req, res) => {
    const respond = (
      code,
      body,
      type = 'application/json',
      publicEntry = false,
    ) => {
      res.writeHead(code, {
        'Content-Type': type.startsWith('image/')
          ? type
          : type + '; charset=utf-8',
        'X-Robots-Tag': publicEntry
          ? 'index, follow, max-image-preview:large'
          : 'noindex, nofollow, noarchive',
        'Cache-Control': type.startsWith('image/')
          ? 'public, max-age=3600'
          : 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; font-src 'self' data:; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      })
      res.end(type === 'application/json' ? JSON.stringify(body) : body)
    }
    try {
      if (!demo && ['/api/entrar', '/api/sair'].includes(req.url))
        return await auth.handle(req, res, respond)
      const chatApi = ['/api/chat', '/api/voz'].includes(req.url)
      if (!chatApi && req.method !== 'GET' && req.method !== 'HEAD')
        return respond(405, { error: 'Somente leitura' })
      if (
        demo &&
        !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')
      )
        return respond(403, {})
      const path = req.url.split('?')[0]
      if (assets.has(path)) {
        const [file, type] = assets.get(path)
        return respond(
          200,
          readFileSync(new URL('../public/' + file, import.meta.url)),
          type,
          type.startsWith('image/'),
        )
      }
      const route = path === '/' ? '/' : req.url
      let permitted = [...dbs.keys()],
        grant
      if (!demo) {
        grant = auth.current(req)
        if (!grant) {
          const item = new Map([
            ['/', ['login.html', 'text/html']],
            ['/login.js', ['login.js', 'text/javascript']],
            ['/style.css', ['style.css', 'text/css']],
          ]).get(route)
          if (item)
            return respond(
              200,
              readFileSync(new URL('../public/' + item[0], import.meta.url)),
              item[1],
              req.url === '/',
            )
          return respond(401, { error: 'Acesso restrito' })
        }
        permitted = grant.clients
      }
      if (chatApi) return await chat(req, grant, respond)
      if (files.has(route)) {
        const [file, type] = files.get(route)
        return respond(
          200,
          readFileSync(new URL('../public/' + file, import.meta.url)),
          type,
        )
      }
      if (req.url === '/api/painel') {
        const time = now()
        const list = await Promise.all(
          permitted.map(async (id) => {
            const { client, db } = dbs.get(id)
            try {
              const data = await snapshot(db, client, time)
              return grant ? visibleSnapshot(data, grant) : data
            } catch {
              return {
                id,
                name: client.name,
                zone: client.zone,
                stale: true,
                failed: true,
                tickets: [],
              }
            }
          }),
        )
        return respond(200, {
          demo,
          time,
          list,
          login: grant?.login,
          chat: demo || !grant?.chatDisabled,
        })
      }
      return respond(404, { error: 'Recurso indisponível' })
    } catch {
      return respond(500, { error: 'Falha ao consultar o painel' })
    }
  })
}
