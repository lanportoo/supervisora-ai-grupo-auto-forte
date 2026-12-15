import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { readBubbles } from '../src/history.js'
import { checkProgress } from '../src/checkpoint.js'
import { operations } from '../src/wit.js'
const exe =
  process.env.TEST_CHROME ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  'Auditoria em navegador local, com fechamento, atribuição e releitura sem dados pessoais',
  { skip: !existsSync(exe) && !existsSync(chromium.executablePath()) },
  async () => {
    const browser = await chromium.launch({
      executablePath: existsSync(exe) ? exe : chromium.executablePath(),
    })
    try {
      const page = await browser.newPage()
      const fake =
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><button>Self Proteção Veicular</button><h1>Auditoria de ticket</h1><button role="combobox" aria-label="Operações"></button><div role="option">Self Atendimento</div><input aria-label="ID do ticket"/><button onclick="search()">Buscar</button><table><thead><tr><th>Ticket</th><th>Data</th><th>Situação</th><th>Tag atual</th><th>Atualizado em</th><th></th></tr></thead><tbody></tbody></table><dialog><button onclick="this.parentElement.close()">Fechar</button><div><span class="text-xs font-bold">Agente Teste</span><div><div class="rounded-2xl rounded-br-none"><p>Enviei agora</p></div></div><span class="text-xs">08:00</span></div><div><div><div class="rounded-2xl rounded-bl-none"><p>Resolvido, obrigado</p></div></div><span class="text-xs">08:10</span></div></dialog><script>function search(){const ref=document.querySelector("input").value;document.querySelector("tbody").innerHTML="<tr><td>"+ref+"<br>Self Atendimento</td><td>14/12/26<br>06:38</td><td>"+(ref==="91"?"Finalizado":"Em aberto")+"</td><td>Ticket atribuído a um novo usuário</td><td>14/12/26<br>08:14</td><td><button onclick=document.querySelector(\\x27dialog\\x27).showModal()>Ver histórico do ticket "+ref+"</button></td></tr>"}</script>'
      await page.route('**/*', (route) =>
        route.request().url() ===
        'https://app.withub.ai/backoffice/audit-ticket'
          ? route.fulfill({ body: fake, contentType: 'text/html' })
          : route.abort(),
      )
      const result = {
        client: 'self',
        ...operations.self,
        tickets: [{ ref: '92' }],
        followUp: [{ ref: '91', leftAt: 50 }],
      }
      await checkProgress(page, result)
      assert.equal(result.checks.checked, 2)
      assert.equal(result.tickets[0].outcome.human, 'unknown')
      assert.equal(result.followUp[0].outcome.state, 'confirmed')
      assert.equal(result.followUp[0].outcome.human, 'yes')
      assert.equal(result.followUp[0].audit.evidence.answer, '08:00')
      assert(!JSON.stringify(result).includes('Agente Teste'))
      assert(!JSON.stringify(result).includes('Enviei'))
      await page.setContent(
        '<section><div><div class="rounded-2xl rounded-br-none bg-primary-light"><p style="white-space:pre-wrap"><b>Nome Fictício:</b>\nProblema resolvido</p></div></div><span class="text-xs font-bold"></span><span class="text-xs">14:11</span></section><section><div><div class="rounded-2xl rounded-br-none bg-warning-light"><p>Solicitação resolvida</p></div></div><span class="text-xs font-medium">Operador</span><span class="text-xs">14:10</span></section><section><div><div class="rounded-2xl rounded-br-none bg-error-light"><p style="white-space:pre-wrap"><b>Nome Fictício:</b>\nErro</p></div></div><span class="text-xs font-bold"></span><span class="text-xs">10/12/2026 10:40</span></section>',
      )
      const observed = await page
        .locator('.rounded-2xl')
        .evaluateAll(readBubbles)
      assert.deepEqual(
        observed.map((m) => m.side),
        ['agent', 'interno', 'interno'],
      )
      assert.equal(observed[0].text, 'Problema resolvido')
      assert.equal(observed[2].date, '10/12/2026')
    } finally {
      await browser.close()
    }
  },
)
