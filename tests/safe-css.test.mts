import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeCss } from '../src/lib/safeCss.ts'

test('keeps ordinary CSS', () => {
  const c = '.hero{color:red}@media (max-width:600px){.btn{padding:1px}} :root{--brand:#123}'
  assert.equal(safeCss(c), c)
})
test('removes anything that could break out or load outside resources', () => {
  const out = safeCss('</style><script>alert(1)</script>@import url(https://x.test/a.css);a{background:url(https://evil.test/p.png);b:url(//evil.test/x)}c{background:url(/media/ok.png)}')
  assert.ok(!/<|@import|evil\.test/i.test(out))
  assert.ok(out.includes('url(/media/ok.png)'))
})
test('non-strings and huge input are handled', () => {
  assert.equal(safeCss(null), '')
  assert.equal(safeCss('a'.repeat(60000)).length, 50000)
})
