import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  const fonts = readFileSync('public/style.css', 'utf8').split('\n').filter(s => s.startsWith('@font-face')).join('\n')
  const mark = readFileSync('public/favicon.svg','utf8').match(/<path fill="#fff" d="([^"]+)"/g).map(s => s.split('"')[3])
  const curves = Array.from({ length: 21 }, (_, i) => `<ellipse cx="973" cy="309" rx="${303+i*8}" ry="${184+i*9}" transform="rotate(${-42+i*.75} 973 309)" stroke="url(#orbit)" stroke-width="${i === 0 ? 1.8 : .9}" opacity="${1-i/22}" fill="none"/>`).join('')
  const ribbon = (i) => `<g transform="translate(719 108) scale(9.55)">
    <path d="${mark[i]}" transform="translate(0 1.4)" fill="#151170"/>
    <path d="${mark[i]}" transform="translate(0 .72)" fill="url(#rim)"/>
    <path d="${mark[i]}" fill="url(#face${i})" stroke="url(#edge)" stroke-width=".18"/>
    </g>`
  await page.setContent(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>
    ${fonts}
    body{margin:0;color:white;background:radial-gradient(ellipse 33% 55% at 81% 77%,#365ed5a6,transparent),radial-gradient(ellipse 46% 80% at 79% 15%,#793cf3aa,transparent),linear-gradient(120deg,#090b24,#161548 57%,#272092);font-family:Inter,sans-serif}
    svg{display:block}
    main{position:absolute;left:75px;top:150px}
    header{display:flex;align-items:center;gap:17px;font-size:28px;font-weight:600;letter-spacing:-1px;color:#e2e0ff}
    header:before{content:"";width:48px;height:4px;background:linear-gradient(90deg,#9b81ff,#6fe6ff);border-radius:5px}
    h1{font-size:88px;letter-spacing:-5px;margin:53px 0 22px;line-height:1.12;font-weight:700}
    span{color:transparent;background:linear-gradient(120deg,#aa9aff 12%,#74e4ff 92%);background-clip:text}
    p{margin:0;font-size:35px;font-weight:400;color:#c6c8ed;line-height:1.33;letter-spacing:-1px}
  </style><svg width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="orbit"><stop stop-color="#9580ff" stop-opacity="0"/><stop offset=".33" stop-color="#b4abff" stop-opacity=".4"/><stop offset=".68" stop-color="#92c8ff" stop-opacity=".15"/><stop offset="1" stop-color="#71e7ff" stop-opacity=".65"/></linearGradient>
    <linearGradient id="face0" x1="0" x2=".75" y1="1" y2="0"><stop stop-color="#3222be"/><stop offset=".35" stop-color="#6155ff"/><stop offset=".76" stop-color="#9a8cff"/><stop offset="1" stop-color="#e2edff"/></linearGradient>
    <linearGradient id="face1" x1=".2" x2=".79" y1="1" y2=".02"><stop stop-color="#73faef"/><stop offset=".3" stop-color="#59d3ff"/><stop offset=".73" stop-color="#5262fa"/><stop offset="1" stop-color="#3127c0"/></linearGradient>
    <linearGradient id="edge" x1="0" x2=".4" y1="0" y2="1"><stop stop-color="#fff"/><stop offset=".56" stop-color="#c4cdff" stop-opacity=".1"/><stop offset="1" stop-color="#dbffff" stop-opacity=".7"/></linearGradient>
    <linearGradient id="rim"><stop stop-color="#4e69ee"/><stop offset=".54" stop-color="#4232e5"/><stop offset=".9" stop-color="#648cff"/><stop offset="1" stop-color="#2612aa"/></linearGradient>
  </defs>
  ${curves}${ribbon(0)}${ribbon(1)}
  </svg><main><header>Grupo Auto Forte</header><h1>Supervisora <span>AI</span></h1><p>Veja quem ainda espera<br>por atendimento.</p></main></html>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({path:'public/supervisora-social.png'})
} finally {
  await browser.close()
}
