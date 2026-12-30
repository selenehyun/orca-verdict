import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, sleep, OUT, logs }) {
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const file = (name) => `.file[aria-label="docs/${name}"]`
  const head = (name) => q(`${file(name)} .file-head`)
  const choice = (name, view) => q(`[data-anchor="file-view:${view}:docs/${name}"]`)
  const checked = (name, view) => `${choice(name, view)}?.getAttribute('aria-checked') === 'true'`
  const wait = async (expression) => {
    for (let i = 0; i < 160; i++) {
      if (await ev(expression)) return
      await sleep(50)
    }
    assert.fail(expression + '\n' + logs.slice(-8).join('\n'))
  }
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'))
  }
  const packing = 'packing.md', delivery = 'delivery.markdown'
  const pages = ['packing.html', 'delivery.html']
  await wait(checked(packing, 'code'))
  await ev(`{
    const review = JSON.parse(window.__text)
    for (const name of ${JSON.stringify(pages)}) review.files.push({
      path: 'docs/' + name, status: 'added', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: '<h1>Packing label</h1>' }] }]
    })
    window.__pageReads = []
    window.__handlers['page.allowed'] = async () => ({ loads: [], sites: [], versions: [], repo: 'fixture' })
    window.__handlers['page.file'] = async ({ path }) => {
      window.__pageReads.push(path)
      if (window.__pageReads.length === 1) await new Promise(resolve => { window.__startNextPage = resolve })
      return { data: btoa('<h1>Packing label</h1>') }
    }
    window.__handlers['page.stop'] = async () => ({})
    window.__replace(JSON.stringify(review))
  }`)
  await wait(checked(pages[1], 'code'))
  await ev(`${head(pages[0])}.querySelector('.name[aria-expanded="false"]')?.click();
    ${head(pages[1])}.querySelector('.name[aria-expanded="false"]')?.click();
    ${head(delivery)}.querySelector('.name[aria-expanded="true"]')?.click();
    ${head(packing)}.querySelector('.name').scrollIntoView({ block: 'start' })`)
  await wait(`${q(file(delivery))}.matches('.collapsed')`)
  await wait(q(`${file(packing)} .view-lines`))
  const point = await ev(`(() => {
    const r = ${choice(packing, 'preview')}.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })()`)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
  await sleep(750)
  if (process.argv[6] === 'before') await shot('before')
  const top = await ev(`${head(packing)}.getBoundingClientRect().top`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await cdp('Input.dispatchMouseEvent', { type, ...point, button: 'left', modifiers: 8, clickCount: 1 })
  }
  assert.equal(await ev(checked(delivery, 'preview')), true, 'Shift-click also picks Preview in an unopened file')
  assert.ok(Math.abs((await ev(`${head(packing)}.getBoundingClientRect().top`)) - top) <= 1, 'the pressed title stays in place')
  assert.equal(await ev('getSelection().toString()'), '')
  assert.equal(await ev(`${q(file(delivery))}.matches('.collapsed') && !${q(`${file(delivery)} .file-preview`)}`), true)
  await wait('!!window.__startNextPage')
  assert.equal(await ev('window.__pageReads.length'), 1, 'the second HTML build waits for the first')
  await ev('window.__startNextPage()')
  await wait('window.__pageReads.length === 2')
  await wait(q(`${file(packing)} .md-preview`))
  await ev(`${head(packing)}.querySelector('.name').scrollIntoView({ block: 'start' })`)
  const pointAfter = await ev(`(() => {
    const r = ${choice(packing, 'preview')}.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })()`)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pointAfter })
  await sleep(750)
  await shot('after')
  await ev(`${head(delivery)}.querySelector('.name').click()`)
  await wait(q(`${file(delivery)} .md-preview`))
  await ev(`${choice(packing, 'code')}.focus({ preventScroll: true })`)
  await key('Enter', 'Enter', 8)
  assert.equal(await ev(checked(pages[0], 'code')), true, 'Shift-Enter applies Code to all')
  await ev(`${choice(packing, 'preview')}.focus({ preventScroll: true })`)
  await key(' ', 'Space', 8)
  assert.equal(await ev(checked(pages[0], 'preview')), true, 'Shift-Space applies Preview to all')
  await ev(`${choice(packing, 'code')}.click()`)
  assert.equal(await ev(checked(packing, 'code')), true)
  assert.equal(await ev(checked(delivery, 'preview')), true, 'plain click only changes the pressed file')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS preview-all')
}
