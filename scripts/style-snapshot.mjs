// Visual-equality check for the CSS migration. Usage:
//   node scripts/style-snapshot.mjs save <name>      (dev server on :3000)  -> /tmp/style-snap-<name>.json
//   node scripts/style-snapshot.mjs diff <a> <b>     lists elements whose computed styles differ
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://localhost:3000'
const PAGES = (process.env.PAGES || '/,/shop,/collections,/collections/collection-one,/cart,/account/login,/account/register,/account/forgot-password,/product/dusty-rose,/nope').split(',')
const WIDTHS = [390, 1280]
const PROPS = ['display','position','top','right','bottom','left','width','height','min-height','max-width','margin-top','margin-right','margin-bottom','margin-left','padding-top','padding-right','padding-bottom','padding-left','color','background-color','background-image','font-family','font-size','font-weight','line-height','letter-spacing','text-align','text-transform','text-decoration-line','border-top-width','border-right-width','border-bottom-width','border-left-width','border-top-color','border-bottom-color','border-top-left-radius','grid-template-columns','flex-direction','flex-wrap','justify-content','align-items','gap','opacity','transform','z-index','overflow','box-shadow','object-fit','aspect-ratio','cursor','visibility','content']
const [cmd, a, b] = process.argv.slice(2)
const norm = (p, v) => (p === 'box-shadow' ? v.replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px,? ?/g, '') : p === 'align-items' || p === 'justify-content' ? v.replace(/^(flex-|flow-)/, '') : v)
if (cmd === 'save') {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
  const out = {}
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }); const page = await ctx.newPage()
    if (process.env.INIT_LS) { const [k, v] = JSON.parse(process.env.INIT_LS); await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [k, v]) }
    for (const p of PAGES) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(400)
      out[w + p] = await page.evaluate((PROPS) => [...document.body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'LINK', 'NEXT-ROUTE-ANNOUNCER'].includes(e.tagName)).map((e) => {
        const cs = getComputedStyle(e); const bw0 = cs.borderTopWidth === '0px'
        return [e.tagName.toLowerCase() + '.' + String(e.getAttribute('class') || '').split(' ')[0], PROPS.map((k) => k === 'border-top-color' && bw0 ? '-' : cs.getPropertyValue(k)).join('|'), (e.textContent || '').trim().slice(0, 20)]
      }), PROPS)
    }
    await ctx.close()
  }
  await browser.close(); fs.writeFileSync(`/tmp/style-snap-${a}.json`, JSON.stringify(out)); console.log('saved', a, Object.values(out).reduce((n, v) => n + v.length, 0), 'elements')
} else if (cmd === 'diff') {
  const A = JSON.parse(fs.readFileSync(`/tmp/style-snap-${a}.json`)), B = JSON.parse(fs.readFileSync(`/tmp/style-snap-${b}.json`)); let bad = 0
  for (const k in A) { const seen = new Set(); if (A[k].length !== B[k]?.length) { console.log(k, 'ELEMENT COUNT', A[k].length, '->', B[k]?.length); bad++; continue }
    A[k].forEach((e, i) => { if (e[1] === B[k][i][1]) return; const x = e[1].split('|'), y = B[k][i][1].split('|'); const d = PROPS.map((p, j) => (norm(p, x[j]) !== norm(p, y[j]) ? `${p}: ${x[j]} -> ${y[j]}` : '')).filter(Boolean); if (!d.length) return; const key = e[0] + d.join(); if (seen.has(key)) return; seen.add(key); bad++; console.log(k, e[0], `"${e[2]}"`, '\n   ', d.slice(0, 6).join('\n    ')) }) }
  console.log(bad ? `${bad} differences` : 'NO DIFFERENCES')
}
