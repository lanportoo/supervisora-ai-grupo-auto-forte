import test from 'node:test'
import assert from 'node:assert/strict'
import {makeServer} from '../src/http.js'
import {randomBytes,scryptSync} from 'node:crypto'
test('Login HTTPS, limite de tentativas, sessão e saída',async t=>{
 const password=randomBytes(24).toString('base64url'),salt=randomBytes(16).toString('hex')
 const hash=scryptSync(password,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString('hex')
 let time=Date.now()
 const s=makeServer({demo:false,dbs:new Map(),now:()=>time,access:[{login:'op',hash,salt,clients:[]}]})
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve))
 t.after(()=>s.close())
 const url='http://127.0.0.1:'+s.address().port,origin=url.replace('http:','https:')
 const login=(pw,site=origin)=>fetch(url+'/api/entrar',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:JSON.stringify({login:'op',password:pw})})
 const get=cookie=>fetch(url+'/api/painel',{headers:{cookie}})
 assert.match(await (await fetch(url)).text(),/id="signin"/)
 assert.equal((await get('')).status,401)
 assert.equal((await login(password,'https://example.net')).status,403)
 assert.equal((await login('incorrect')).status,401)
 const r=await login(password)
 assert.equal(r.status,200)
 const ck=r.headers.get('set-cookie')
 assert.match(ck,/HttpOnly; Secure; SameSite=Strict/)
 const cookie=ck.split(';')[0]
 assert.equal((await (await get(cookie)).json()).login,'op')
 assert.equal((await fetch(url+'/api/sair',{method:'POST',headers:{origin,cookie,'content-type':'application/json'}})).status,200)
 assert.equal((await get(cookie)).status,401)
 const cookie2=(await login(password)).headers.get('set-cookie').split(';')[0]
 assert.notEqual(cookie,cookie2)
 time+=8*3600000+1
 assert.equal((await get(cookie2)).status,401)
 for(let i=0;i<8;i++) assert.equal((await login(null)).status,400)
 assert.equal((await login(password)).status,429)
})
