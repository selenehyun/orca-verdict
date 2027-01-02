import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, OUT }) {
  const at = (name) => `document.querySelector('[data-anchor="${name}"]')`
  const notice = "'브라우저에서 PR을 열지 못했어요.'"
  const shown = `document.querySelector('.workspace-toast')?.textContent.includes(${notice})`
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}`)
  }
  await until(`!!${at('btn.ghPr')}`)
  await ev(`window.__opened = []; orca.shell = { openExternal: async (url) => {
    window.__opened.push(url)
    if (window.__browser === 'error') throw new Error('Seeded browser failure')
    return window.__browser === 'success' ? { opened: true }
      : { opened: false, reason: window.__browser === 'cancelled' ? 'cancelled' : 'consent-unavailable' }
  } }`)
  for (const outcome of ['success', 'cancelled', 'refused', 'error']) {
    await ev(`window.__browser = '${outcome}'; ${at('btn.ghPr')}.click()`)
    if (outcome === 'success' || outcome === 'cancelled') {
      assert.ok(!await ev(shown), outcome)
    } else {
      await until(shown)
      assert.equal(await ev(`[...document.querySelectorAll('.gh-banner')].some(el => el.textContent.includes(${notice}))`), false)
      if (outcome === 'refused') {
        await ev("Promise.all(document.querySelector('.workspace-toast').getAnimations().map(animation => animation.finished)).then(() => true)")
        writeFileSync(join(OUT, 'pr-browser-refused.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
        await until(`!(${shown})`)
      }
    }
  }
  await ev(`${at('btn.ghPr')}.click(); ${at('btn.ghPr')}.click()`)
  await until('window.__opened.length === 6')
  await sleep(100)
  assert.equal(await ev("document.querySelectorAll('.workspace-toast').length"), 1, 'the same failure again stays one notice')
  const url = await ev('window.__gh.pr.url')
  assert.deepEqual(await ev('window.__opened'), Array(6).fill(url))
  console.log('PASS pr-browser-refused')
}
