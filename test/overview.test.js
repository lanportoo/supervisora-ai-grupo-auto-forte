import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
const binary = process.env.TEST_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const skip = !existsSync(binary) && !existsSync(chromium.executablePath())

test('Visão geral responsiva, filtros por associação e período e navegação offline', {skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'supervisora-ui-'))
  const file = join(dir, 'preview.html')
  let browser
  try {
    execFileSync(process.execPath, ['scripts/preview.mjs',file])
    browser = await chromium.launch({executablePath: existsSync(binary)?binary:chromium.executablePath()})
    const p=await browser.newPage({offline:true, viewport:{width:1440,height:900}})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network')})
    await p.goto(pathToFileURL(file).href)
    const count=()=>p.locator('[data-review]').count()
    const checkWidth=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('html, .scroll, #workspace, #hero, .bar')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.id||el.nodeName)),[])
    assert.equal(await count(),10)
    const metrics=p.locator('.metrics button')
    assert.deepEqual(await metrics.evaluateAll(nodes=>nodes.map(n=>n.dataset.metric)),
      ['priority','unseen','default','','yes','confirmed'])
    assert.deepEqual(await p.locator('.metrics [data-tone]').evaluateAll(nodes=>nodes.map(n=>n.dataset.metric)),
      ['priority','unseen'])
    const unseen=p.locator('[data-metric="unseen"]')
    await unseen.focus()
    await p.keyboard.press('Enter')
    assert.equal(await count(),5)
    assert.equal(await unseen.getAttribute('aria-pressed'),'true')
    await p.click('[data-metric=""]')
    assert.equal(await count(),10)
    await p.click('[data-metric="default"]')
    assert.match(await p.locator('.summaryStatus').innerText(), /1 sem agente/)
    assert.match(await p.locator('.summaryStatus').innerText(), /conta exclusiva/)
    await p.click('[data-review="0"]')
    assert.match(await p.locator('#case').innerText(), /Sem agente disponível/)
    await p.keyboard.press('Escape')
    await p.click('#priorities')
    assert.equal(await count(),5)
    await p.click('[data-metric="default"]')
    assert.equal(await count(),4)
    await p.selectOption('#org','self')
    assert.equal(await count(),2)
    await p.selectOption('#org','express')
    assert.equal(await count(),2)
    assert(await p.locator('#advanced').isHidden())
    await p.click('#filterToggle')
    await p.selectOption('#range','today')
    assert.equal(await count(),1)
    await p.click('#resetFilters')
    assert.equal(await count(),5)
    await p.selectOption('#org','')
    await p.fill('#searchTicket','financeiro')
    assert.equal(await count(),2)
    await p.fill('#searchTicket','boleto')
    await p.selectOption('#queueSelect','financeiro')
    assert.equal(await count(),1)
    await p.click('#resetFilters')
    await p.click('#collapse')
    await checkWidth()
    await p.click('#collapse')
    for(const w of [1440,1280,1131,1024,961,890,768,640,390,360,320]){
      await p.setViewportSize({width:w,height:844})
      await checkWidth()
      assert.deepEqual(await metrics.evaluateAll(nodes=>nodes.filter(n=>
        n.clientHeight<44 || n.scrollWidth>n.clientWidth+1 ||
        n.querySelector('span').getBoundingClientRect().height > 22
      ).map(n=>n.textContent)),[], 'KPIs em '+w+'px')
    }
    for(const page of [4,2,5,1,3,0]){
      await p.click('#mobileMenu')
      await p.click('[data-page="'+page+'"]')
      await checkWidth()
      if(page===4)assert.equal(await count(),5)
      if(page===2)assert.equal(await count(),6)
      if(page===5){
        assert.equal(await count(),1)
        assert.match(await p.locator('.summaryStatus').innerText(), /Após o encaminhamento/)
        await p.locator('.inspect').first().click()
        assert.match(await p.locator('#case').innerText(),/Atribuição registrada/)
        await p.keyboard.press('Escape')
      }
    }
    await p.click('#account')
    await p.click('#seeSources')
    assert.equal(await p.locator('#title').innerText(),'Cobertura das coletas')
    assert.deepEqual(errors,[])
  }finally{
    await browser?.close()
    rmSync(dir,{recursive:true,force:true})
  }
})
