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
  const bounds = () => ev(`(() => { const {x,y,width,height} = document.querySelector('.skills-pop').getBoundingClientRect(); return [x,y,width,height] })()`)
  const shot = async name => writeFileSync(join(OUT, `skills-refresh-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await until("!!document.querySelector('.skills-btn')")
  await key('Escape', 'Escape')
  await cdp('Emulation.setEmulatedMedia', { features: [{name:'prefers-reduced-motion', value:'reduce'}] })
  const open = () => ev("document.querySelector('.skills-btn').click(); true")
  await open()
  await until("document.querySelector('.skills-pop .skills-list')?.children.length >= 4 && !!document.querySelector('.skills-pop .skills-head button')")
  await ev(`__handlers['skills.list'] = () => new Promise(resolve => {window.__skillReply = resolve}); true`)
  const before = await bounds()
  await ev("document.querySelector('.skills-pop .skills-head button').click(); true")
  await until('!!window.__skillReply')
  await ev(`window.__skillReply({agent:'claude',list:Array.from({length:8},(_,i) =>
    ({name:'fixture-review-' + i,description:'Check the summary and focused code near this review.'}))}); true`)
  await until("document.querySelector('.skills-pop .skills-list label')?.textContent.includes('fixture-review-0')")
  await shot('reply')
  assert.deepEqual(await bounds(), before, 'refresh keeps the open popover in its place')
  assert.ok(await ev("(() => { const list = document.querySelector('.skills-pop .skills-list'); return list.scrollHeight > list.clientHeight })()"), 'the longer list scrolls inside')
  await open()
  await until("!document.querySelector('.skills-pop')")
  await open()
  assert.notDeepEqual(await bounds(), before, 'a fresh opening measures the new list')
  await shot('reopen')
  console.log('PASS skills-refresh-size')
}
