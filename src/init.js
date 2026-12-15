import { randomBytes } from 'node:crypto'
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { clients } from './config.js'
const secret = () => randomBytes(24).toString('hex')
const save = (path, value) =>
  writeFileSync(path, value, { flag: 'wx', mode: 0o600 })
if (existsSync('private/access.json') || existsSync('.env'))
  throw Error('Configuração existente. Nenhum segredo substituído.')
mkdirSync('private', { recursive: true, mode: 0o700 })
const grants = [],
  env = []
for (const c of clients) {
  grants.push({ login: c.id, password: secret(), clients: [c.id] })
  env.push(
    'ROOT_' + c.id.toUpperCase() + '=' + secret(),
    'APP_' + c.id.toUpperCase() + '=' + secret(),
  )
  const dir = 'private/' + c.id
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!existsSync(dir + '/leitura.json')) {
    const cfg = JSON.parse(readFileSync('config/leitura.exemplo.json'))
    save(
      dir + '/leitura.json',
      JSON.stringify({ ...cfg, client: c.id }, null, 2),
    )
  }
}
grants.push({
  login: 'gestao',
  password: secret(),
  clients: clients.map((c) => c.id),
})
save('private/access.json', JSON.stringify(grants, null, 2))
save('.env', env.join('\n') + '\n')
console.log('Configuração privada criada. Coletores desativados.')
