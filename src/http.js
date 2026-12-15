import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { sessions } from './session-auth.js'
import { snapshot } from './store.js'
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/login.js', ['login.js', 'text/javascript']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
])

export function makeServer({ demo, dbs, access, now = Date.now }) {
  const auth = sessions(access, now)
  return createServer(async (req, res) => {
    const respond = (code, body, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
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
      if (req.method !== 'GET')
        return respond(405, { error: 'Somente leitura' })
      if (
        demo &&
        !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')
      )
        return respond(403, {})
      let permitted = [...dbs.keys()],
        grant
      if (!demo) {
        grant = auth.current(req)
        if (!grant) {
          const item = new Map([
            ['/', ['login.html', 'text/html']],
            ['/login.js', ['login.js', 'text/javascript']],
            ['/style.css', ['style.css', 'text/css']],
          ]).get(req.url)
          if (item)
            return respond(
              200,
              readFileSync(new URL('../public/' + item[0], import.meta.url)),
              item[1],
            )
          return respond(401, { error: 'Acesso restrito' })
        }
        permitted = grant.clients
      }
      if (files.has(req.url)) {
        const [file, type] = files.get(req.url)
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
              return await snapshot(db, client, time)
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
        return respond(200, { demo, time, list, login: grant?.login })
      }
      return respond(404, { error: 'Recurso indisponível' })
    } catch {
      return respond(500, { error: 'Falha ao consultar o painel' })
    }
  })
}
