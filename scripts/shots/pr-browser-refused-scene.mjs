import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, OUT }) {
  const at = (name) => `document.querySelector('[data-anchor="${name}"]')`
  const notice = "'브라우저에서 PR을 열지 못했어요.'"
  const banner = `[...document.querySelectorAll('[role=alert]')].some(el => el.textContent.includes(${notice}))`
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
    return { opened: window.__browser === 'success' }
  } }`)
  for (const outcome of ['refused', 'success', 'error']) {
    await ev(`window.__browser = '${outcome}'; ${at('btn.ghPr')}.click()`)
    await until(`${outcome === 'success' ? '!' : ''}(${banner})`)
    if (outcome === 'refused') writeFileSync(join(OUT, 'pr-browser-refused.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  }
  const url = await ev('window.__gh.pr.url')
  assert.deepEqual(await ev('window.__opened'), [url, url, url])
  console.log('PASS pr-browser-refused')
}
