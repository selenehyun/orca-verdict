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
  const shift = (name, view) => ev(`${choice(name, view)}.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))`)
  const openFile = (name) => `${head(name)}.querySelector('.name[aria-expanded="false"]')?.click()`
  const mode = process.argv[6]
  if (['place', 'wheel', 'file-keys', 'fold'].includes(mode)) {
    const names = Array.from({ length: 8 }, (_, i) => `guide-${i + 1}.md`)
    const pressed = names[4]
    await wait(q(`${file('packing.md')} .view-lines`))
    await ev(`{
      const review = JSON.parse(window.__text)
      const guides = ${JSON.stringify(names)}
      const source = (name) => ['# ' + name, '', ...Array.from({ length: 19 }, (_, i) => ['Packing instructions ' + i, '']).flat()]
      for (const name of guides) review.files.push({ path: 'docs/' + name, status: 'added', hunks: [{ header: '@@ -0,0 +1,40 @@', lines: source(name).map((text, i) => ({ type: 'add', newNo: i + 1, text })) }] })
      const read = window.__handlers['file.read']
      window.__handlers['file.read'] = async (input) => {
        if (!guides.includes(input.path.split('/').at(-1))) return read(input)
        if (${mode !== 'place'} && input.path.endsWith('/guide-1.md')) await new Promise(resolve => { window.__releaseGuide = resolve })
        else await new Promise(resolve => setTimeout(resolve, 400))
        return { text: source(input.path.split('/').at(-1)).join('\\n') }
      }
      window.__replace(JSON.stringify(review))
    }`)
    await wait(checked(pressed, 'code'))
    await ev(names.map(openFile).join(';'))
    await wait(q(`${file(pressed)} .view-lines`))
    if (mode === 'file-keys') {
      await ev(`${q('[data-anchor="tab.files"]')}.click()`)
      const pick = q(`[data-anchor="file.docs/${pressed}"] .fname`)
      await wait(pick)
      await ev(`${pick}.click()`)
      await sleep(1600)
    }
    const scroller = q('.diff')
    let y = `${head(pressed)}.getBoundingClientRect().top`
    await ev(`${scroller}.scrollTop += ${y} - 450`)
    await wait(`Math.abs(${y} - 450) <= 1`)
    let top = await ev(y)
    await shift(pressed, 'preview')
    if (mode !== 'place') {
      await wait('!!window.__releaseGuide')
      await wait(names.slice(1).map(name => q(`${file(name)} .md-preview`)).join(' && '))
      if (mode === 'wheel') {
        const before = await ev(`${scroller}.scrollTop`)
        await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 600, deltaX: 0, deltaY: 300 })
        await wait(`${scroller}.scrollTop >= ${before + 299}`)
        await sleep(100)
      } else if (mode === 'fold') {
        y = `${head(names[3])}.getBoundingClientRect().top`
        const before = await ev(y)
        await ev(`${head(names[3])}.querySelector('.name[aria-expanded="true"]').click()`)
        await wait(`${q(file(names[3]))}.classList.contains('collapsed')`)
        await sleep(150)
        assert.ok(Math.abs((await ev(y)) - before) <= 1, 'the folded title stays in place')
      } else {
        const atTop = (name) => `Math.abs(${q(file(name))}.getBoundingClientRect().top - ${scroller}.getBoundingClientRect().top) < 80`
        await key('K', 'KeyK', 8)
        await wait(atTop(names[3]))
        await key('J', 'KeyJ', 8)
        await wait(atTop(pressed))
        await sleep(500) // The smooth jump is still settling as it reaches the title.
        assert.equal(await ev('document.scrollingElement.scrollTop'), 0, 'going to a file scrolls the diff, not the whole screen')
      }
      top = await ev(y)
      await ev('window.__releaseGuide()')
    }
    await wait(names.filter(name => mode !== 'fold' || name !== names[3]).map(name => q(`${file(name)} .md-preview`)).join(' && '))
    await sleep(150)
    const now = await ev(y)
    assert.ok(Math.abs(now - top) <= 1, `late previews above do not move the reading place: ${top} -> ${now}`)
    console.log(`PASS preview-all ${mode}`)
    return
  }
  const packing = 'packing.md', delivery = 'delivery.markdown'
  const pages = ['packing.html', 'delivery.html']
  if (process.argv[6] === 'queue') pages.push('label.html')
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
  if (process.argv[6] === 'queue') {
    const [above, pressed, plain] = pages
    await shift(pressed, 'preview')
    await wait('!!window.__startNextPage')
    // The third page was folded during the bulk choice; open it in Code first.
    await ev(`${choice(plain, 'code')}.click(); ${choice(plain, 'preview')}.click()`)
    await wait(q(`${file(plain)} iframe`))
    assert.deepEqual(await ev('window.__pageReads'), [`docs/${pressed}`, `docs/${plain}`], 'the pressed page starts first and a plain click bypasses the queue')
    await ev('window.__startNextPage()')
    await wait(q(`${file(above)} iframe`))
    console.log('PASS preview-all queue')
    return
  }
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
