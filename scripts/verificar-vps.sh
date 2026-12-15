#!/bin/sh
set -eu
cd /opt/supervisora-mundiale
docker compose --profile self --profile express ps --format '{{.Name}} {{.Status}}'
docker compose exec -T painel node --input-type=module <<'JS'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:4178/'
assert.equal((await fetch(base+'api/painel')).status,401)
for(const a of JSON.parse(readFileSync('/run/acessos.json'))){
 if(!a.password)continue
 const options={headers:{authorization:'Basic '+Buffer.from(a.login+':'+a.password).toString('base64')}}
 const res=await fetch(base+'api/painel',options)
 assert.equal(res.status,200)
 const data=await res.json()
 assert(!data.demo)
 assert.deepEqual(data.list.map(c=>c.id).sort(),a.clients.sort())
 assert(!data.list.some(c=>c.failed))
 console.log('Acesso conferido:',a.login)
 if(a.login==='gestao'){
  assert((await (await fetch(base+'app.js',options)).text()).includes('function liveView('))
  for(const c of data.list) {
    const l=c.live
    console.log(c.id,c.scan?.outcome,c.scan?.reason,c.success,c.stale)
    if(!l)continue
    assert.equal(l.client,c.id)
    assert.equal(l.tickets.length,l.queues.reduce((s,q)=>s+q.waiting,0))
    console.log(l.account,l.operation,l.provider,l.queues.length,'filas',l.tickets.length,'tickets',l.pages,'páginas')
    const read=l.tickets.filter(t=>t.analysis)
    for(const {analysis:x} of read){
      assert.equal(x.model,l.intervalMs?'pt-04':'pt-03')
      assert(!x.target || l.queues.some(q=>q.queue===x.target))
      assert(Object.keys(x).every(k=>['model','at','task','target','priority','signs','issue','action','identified','evidence'].includes(k)))
    }
    assert.equal(l.reviewed??0,read.length)
    if(l.intervalMs){
      assert.equal(l.opened+l.cached,read.length)
      assert.equal(l.intervalMs,180000)
      console.log('Ciclo',l.cycle,'abertos',l.opened,'anteriores',l.cached,'pendentes',l.missed)
    }
    console.log('Históricos lidos',read.length,'classificados',read.filter(t=>t.analysis.identified).length,'urgentes',read.filter(t=>t.analysis.priority===0).length)
    if(l.tickets.length&&!read.length)console.warn('Verificar cobertura dos históricos')
    console.log('default >30 min',l.tickets.filter(t=>t.queue==='default'&&t.seconds>=1800).length,'antigos',l.tickets.filter(t=>t.seconds>=86400).length)
  }
 }
}
JS
