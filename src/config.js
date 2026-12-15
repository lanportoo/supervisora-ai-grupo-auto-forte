import { readFileSync } from 'node:fs'
export const clients = JSON.parse(
  readFileSync(new URL('../config/clientes.json', import.meta.url)),
)
if (
  !clients.length ||
  new Set(clients.map((c) => c.id)).size !== clients.length
)
  throw Error('Cadastro duplicado ou vazio')
for (const c of clients) {
  if (
    !/^[a-z][a-z0-9_]{1,29}$/.test(c.id) ||
    !c.name ||
    ![c.transferMinutes, c.queueMinutes].every(
      (x) => Number.isInteger(x) && x > 0,
    )
  )
    throw Error('Cadastro inválido')
  new Intl.DateTimeFormat('pt-BR', { timeZone: c.zone })
}
export function selected() {
  const c = clients.find((x) => x.id === process.env.CLIENTE)
  if (!c) throw Error('Defina CLIENTE com o código da associação')
  return c
}
export function setting(client, key) {
  const value = process.env[key + '_' + client.id.toUpperCase()]
  if (!value)
    throw Error('Falta definir ' + key + '_' + client.id.toUpperCase())
  return value
}
