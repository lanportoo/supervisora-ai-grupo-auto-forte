import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { clients } from './config.js'
import { open } from './store.js'
import { seed } from './demo.js'
import { makeServer } from './http.js'
const demo = process.argv.includes('--demo')
const port = Number(process.env.PORT || 4178),
  host = demo ? '127.0.0.1' : process.env.HOST || '127.0.0.1'
const access = demo
  ? []
  : JSON.parse(
      readFileSync(process.env.ACCESS_FILE || 'private/access.json', 'utf8'),
    )
if (
  !demo &&
  (!Array.isArray(access) ||
    !access.length ||
    access.some(
      (a) =>
        !a.login ||
        !(
          (typeof a.password === 'string' && a.password.length >= 20) ||
          (/^[0-9a-f]{64}$/.test(a.hash) && /^[0-9a-f]{32}$/.test(a.salt))
        ) ||
        !Array.isArray(a.clients) ||
        !a.clients.length ||
        a.clients.some((id) => !clients.find((c) => c.id === id)),
    ))
)
  throw Error('Verifique os acessos')
if (!demo) {
  const managers = (process.env.CHAT_MANAGERS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  for (const user of access)
    if (user.canFollow === undefined)
      user.canFollow = managers.includes(user.login)
}
const dbs = new Map(),
  start = Date.now()
for (const client of clients) {
  const db = await open(
    client,
    demo ? resolve(process.env.DEMO_DIR || '.demo') : null,
  )
  if (demo) await seed(db, client, start)
  dbs.set(client.id, { client, db })
}
const server = makeServer({ demo, dbs, access })
server.listen(port, host, () =>
  console.log(
    (demo ? 'Simulação local' : 'Leitura') + ' em http://' + host + ':' + port,
  ),
)
for (const event of ['SIGINT', 'SIGTERM'])
  process.once(event, () => {
    server.close(async () => {
      for (const { db } of dbs.values()) await db.close()
      process.exit(0)
    })
  })
