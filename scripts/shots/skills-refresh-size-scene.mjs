import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, sleep, OUT }) {
  const until = async expression => {
    for (let i = 0; i < 150; i++) {
      if (await ev(expression)) return
      await sleep(30)
    }
    assert.fail(expression)
  }
  const bounds = () => ev(`['.skills-pop', '.skills-pop .skills-foot button'].flatMap(x => { const {x:left,y,width,height} = document.querySelector(x).getBoundingClientRect(); return [left,y,width,height] })`)
  // Within half a pixel: a width written back from getComputedStyle can come out 1/64 px smaller.
  const same = (now, was) => now.every((x, i) => Math.abs(x - was[i]) < 0.5)
  const shot = async name => writeFileSync(join(OUT, `skills-refresh-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await until("!!document.querySelector('.skills-btn')")
  await key('Escape', 'Escape')
  await cdp('Emulation.setEmulatedMedia', { features: [{name:'prefers-reduced-motion', value:'reduce'}] })
  const open = () => ev("document.querySelector('.skills-btn').click(); true")
  await open()
  await until("document.querySelector('.skills-pop .skills-list')?.children.length >= 4 && !!document.querySelector('.skills-pop .skills-head button')")
  await ev(`__handlers['skills.list'] = () => new Promise(resolve => {window.__skillReply = resolve}); true`)
  const before = await bounds()
  for (const n of [1, 0, 8]) {
    await until("!!document.querySelector('.skills-pop .skills-head button')")
    await ev("window.__skillReply = undefined; document.querySelector('.skills-pop .skills-head button').click(); true")
    await until('!!window.__skillReply')
    await ev(`window.__skillReply({agent:'claude',list:Array.from({length:${n}},(_,i) =>
      ({name:'fixture-review-${n}-' + i,description:'Check the summary and focused code near this review.'}))}); true`)
    await until(n
      ? `document.querySelector('.skills-pop .skills-list')?.textContent.includes('fixture-review-${n}-0')`
      : "document.querySelector('.skills-pop .skills-list')?.children.length === 0")
    const now = await bounds()
    assert.ok(same(now, before), `a refresh to ${n} moved the popover or Run: ${before} → ${now}`)
  }
  await shot('reply')
  assert.ok(await ev("(() => { const list = document.querySelector('.skills-pop .skills-list'); return list.scrollHeight > list.clientHeight })()"), 'the longer list scrolls inside')
  await open()
  await until("!document.querySelector('.skills-pop')")
  await open()
  assert.ok(!same(await bounds(), before), 'a fresh opening measures the new list')
  await shot('reopen')
  console.log('PASS skills-refresh-size')
}
