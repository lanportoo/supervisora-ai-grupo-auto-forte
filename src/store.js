import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { classify, sanitize } from './rules.js'
import { setting } from './config.js'
const schema = readFileSync(
  new URL('../db/schema.sql', import.meta.url),
  'utf8',
)
export async function open(client, dir = null) {
  let db
  if (dir) {
    const { PGlite } = await import('@electric-sql/pglite')
    if (dir !== ':memory:') mkdirSync(dir, { recursive: true, mode: 0o700 })
    db = new PGlite(dir === ':memory:' ? undefined : join(dir, client.id))
  } else {
    const { default: pg } = await import('pg')
    const pool = new pg.Pool({
      connectionString: setting(client, 'DATABASE_URL'),
      max: 4,
      connectionTimeoutMillis: 8000,
    })
    pool.on('error', () => console.error('Conexão interrompida', client.id))
    db = {
      exec: (sql) => pool.query(sql),
      query: (...args) => pool.query(...args),
      close: () => pool.end(),
      transaction: async (fn) => {
        const conn = await pool.connect()
        try {
          await conn.query('BEGIN')
          const r = await fn(conn)
          await conn.query('COMMIT')
          return r
        } catch (e) {
          await conn.query('ROLLBACK')
          throw e
        } finally {
          conn.release()
        }
      },
    }
  }
  try {
    await db.exec(schema)
    await db.query(
      'INSERT INTO identity_guard(association) VALUES($1) ON CONFLICT DO NOTHING',
      [client.id],
    )
    if (
      (await db.query('SELECT association FROM identity_guard')).rows[0]
        .association !== client.id
    )
      throw Error('Banco de outra associação')
    return db
  } catch (error) {
    await db.close()
    throw error
  }
}
const stamp = (t) => new Date(t).toISOString()
export async function reportFailure(db, source, reason, now = Date.now()) {
  await db.query(
    "INSERT INTO scans(observed_at,source,outcome,observed,pages,reason) VALUES($1,$2,'error',0,0,$3)",
    [stamp(now), source, reason],
  )
}
export async function ingest(db, client, batch, now = Date.now()) {
  if (batch.client !== client.id) throw Error('associacao')
  const rows = batch.rows.map((raw) => sanitize(raw, now))
  const keys = new Set(rows.map((c) => JSON.stringify([c.operation, c.ref])))
  if (keys.size !== rows.length) throw Error('duplicado')
  const complete =
    Number.isSafeInteger(batch.total) && batch.total === rows.length
  const outcome = complete ? 'ok' : 'partial'
  return db.transaction(async (tx) => {
    const scan = (
      await tx.query(
        'INSERT INTO scans(observed_at,source,outcome,total,observed,pages,reason) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [
          stamp(now),
          batch.source,
          outcome,
          batch.total ?? null,
          rows.length,
          batch.pages,
          complete ? null : 'Total desconhecido ou divergente',
        ],
      )
    ).rows[0].id
    for (const c of rows) {
      const updated = await tx.query(
        `INSERT INTO tickets(operation,ref,opened_at,changed_at,last_seen,data) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(operation,ref) DO UPDATE SET changed_at=EXCLUDED.changed_at,last_seen=EXCLUDED.last_seen,data=EXCLUDED.data
        WHERE EXCLUDED.changed_at>=tickets.changed_at RETURNING ref`,
        [
          c.operation,
          c.ref,
          stamp(c.opened),
          stamp(c.changed),
          scan,
          JSON.stringify(c),
        ],
      )
      if (!updated.rows.length) throw Error('regressao')
      const { reason } = classify(c, client, now)
      await tx.query(
        `INSERT INTO revisions(operation,ref,scan,state,reason,sector)
        SELECT $1,$2,$3,$4,$5,$6 WHERE NOT EXISTS(
          SELECT 1 FROM (SELECT state,reason,sector FROM revisions WHERE operation=$1 AND ref=$2 ORDER BY scan DESC LIMIT 1) prev
          WHERE prev.state=$4 AND prev.reason IS NOT DISTINCT FROM $5 AND prev.sector=$6)`,
        [c.operation, c.ref, scan, c.state, reason, c.queue],
      )
    }
    return outcome
  })
}
export async function snapshot(db, client, now = Date.now()) {
  const result = await db.query(
    `WITH latest AS (SELECT * FROM scans ORDER BY id DESC LIMIT 1)
    SELECT (SELECT row_to_json(l) FROM latest l) AS scan,
      (SELECT q.details || jsonb_build_object('at',s.observed_at) FROM queue_readings q JOIN scans s ON q.scan=s.id ORDER BY q.scan DESC LIMIT 1) AS live,
      (SELECT max(observed_at) FROM scans WHERE outcome='ok') AS success,
      (SELECT max(id) FROM scans WHERE outcome!='error') AS last_data,
      (SELECT json_agg(json_build_object('item',data,'seen',last_seen)) FROM tickets
        WHERE opened_at >= $1 OR data->>'state' IN ('pending','answered','customer')) AS items`,
    [stamp(now - 8 * 86400000)],
  )
  const { scan, success, last_data, items, live } = result.rows[0]
  const tickets = (items || []).map(({ item, seen }) => ({
    ...classify(item, client, now),
    missing: String(seen) !== String(last_data),
  }))
  return {
    id: client.id,
    name: client.name,
    zone: client.zone,
    scan,
    live,
    success,
    tickets,
    stale:
      !scan ||
      scan.outcome !== 'ok' ||
      now - Date.parse(scan.observed_at) >
        (live?.intervalMs ? 2 * live.intervalMs + 60000 : 35 * 60000) ||
      tickets.some((t) => t.missing && t.state === 'pending'),
  }
}

// A fila de espera não é uma coorte de aberturas, transferências ou soluções.
export async function saveQueue(db, client, data, now = Date.now()) {
  if (data.client !== client.id) throw Error('identity')
  await db.transaction(async (tx) => {
    const id = (
      await tx.query(
        `INSERT INTO scans(observed_at,source,outcome,total,observed,pages)
      SELECT $1,'Wit Desk · espera','ok',$2,$2,$3 FROM identity_guard WHERE association=$4 RETURNING id`,
        [stamp(now), data.tickets.length, data.pages, client.id],
      )
    ).rows[0]?.id
    if (id == null) throw Error('identity')
    await tx.query('INSERT INTO queue_readings(scan,details) VALUES ($1,$2)', [
      id,
      JSON.stringify(data),
    ])
  })
}
