import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name }) {
  const query = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const file = (path) => `.file[aria-label="docs/${path}"]`
  const control = (path, view) => `[data-anchor="file-view:${view}:docs/${path}"]`
  const box = (path) => `${file(path)} .md-preview`
  const wait = async (expr) => {
    for (let i = 0; i < 160; i++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.slice(-8).join('\n')}`)
  }
  const press = async (selector) => {
    const el = query(selector)
    await wait(el)
    await ev('window.__previewPoint = undefined')
    const at = `(() => {
      const target = ${el};
      if (!target) return false;
      const r = target.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (!target.contains(document.elementFromPoint(x, y))) { target.scrollIntoView({ block: 'center' }); return false }
      const previous = String(window.__previewPoint);
      window.__previewPoint = [x, y];
      return previous === String(window.__previewPoint) && window.__previewPoint;
    })()`
    await click(...await wait(at))
  }
  const shot = async (what) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `markdown-${what}-${name}.png`), Buffer.from(data, 'base64'))
  }
  const packing = 'packing.md', delivery = 'delivery.markdown'
  const select = (path, view) => press(control(path, view))
  const preview = (path) => query(box(path))
  const aria = (path, view) => `${query(control(path, view))}.getAttribute('aria-checked')`
  await wait(query(`${file(packing)} .gh-pair [data-anchor^="comment-file:"]`))
  await wait(query(`${file(packing)} .view-lines`))
  assert.equal(await ev(aria(packing, 'code')), 'true')
  assert.deepEqual(await ev('window.__markdownReads ?? []'), [], 'no preview reads when Code opens')
  assert.equal(await ev(`!!${preview(packing)}`), false, 'no preview DOM when Code opens')
  const head = query(`${file(packing)} .file-head`)
  const headerHeight = await ev(`${head}.offsetHeight`)
  const headerTop = await ev(`${head}.getBoundingClientRect().top`)
  await shot('code')
  await ev(`${query(control(packing, 'code'))}.focus()`)
  await key('ArrowRight', 'ArrowRight')
  await wait(query(`${box(packing)} .md-alert`))
  assert.equal(await ev(aria(packing, 'preview')), 'true')
  assert.equal(await ev(`${head}.offsetHeight`), headerHeight)
  assert.ok(Math.abs((await ev(`${head}.getBoundingClientRect().top`)) - headerTop) <= 1, 'switch keeps the header in place')
  assert.deepEqual(await ev(`[...document.querySelectorAll('${box(packing)} > p :is(del, ins)')].map(el => el.lastChild.textContent)`), ['outside', 'inside'])
  assert.equal(await ev(`!${query(`${file(packing)} .track`)}.checkVisibility()`), true)
  assert.equal(await ev(`${preview(packing)}.scrollWidth <= ${preview(packing)}.clientWidth`), true)
  await shot('changed')
  await ev('window.__on.theme.forEach(fn => fn())')
  assert.equal(await ev(aria(packing, 'preview')), 'true', 'theme redraw keeps the view')
  if (name.endsWith('-1400')) {
    const next = 'c'.repeat(40)
    await ev(`{
      const doc = JSON.parse(window.__text);
      doc.github.headSha = '${next}';
      window.__gh.pr.headSha = '${next}';
      window.__replace(JSON.stringify(doc));
    }`)
    const link = query(`${box(packing)} a[href$="/docs/checklist.md"]`)
    await wait(link)
    assert.equal(await ev(`${link}.href`), `https://github.com/fixture/packing/blob/${next}/docs/checklist.md`)
    assert.equal(await ev(aria(packing, 'preview')), 'true', 'a new commit keeps the view and reloads its document')
    await press(`${box(packing)} a[href$="-packing-guide"]`)
    assert.equal(await ev('document.activeElement.tagName'), 'H1')
    await ev(`${query(`${box(packing)} a[href$="/docs/label.png"]`)}.scrollIntoView()`)
    await wait(query(`${box(packing)} img[alt="Label"]`))
    assert.deepEqual(await ev('window.__markdownPictures'), [[next, 'docs/label.png']])
    assert.equal(await ev(`${preview(packing)}.querySelectorAll('img').length`), 1)
    assert.equal(await ev(`${preview(packing)}.querySelectorAll('script, iframe, [onerror], a[href^="javascript:"], img[src^="http"]').length`), 0)
    await press('[data-anchor="row.label-location"]')
    await wait(`${aria(packing, 'code')} === 'true'`)
    await select(packing, 'preview')
    await wait(query(`${box(packing)} .md-alert`))
    await press('[data-anchor="tab.conversation"]')
    await press('[data-anchor="ghrow.label-thread"]')
    await wait(`${aria(packing, 'code')} === 'true'`)
  }
  await press(`${file(packing)} .name[aria-expanded="true"]`)
  await select(delivery, 'preview')
  await wait(query(`${box(delivery)} .md-alert`))
  await ev(`${query(file(delivery))}.scrollIntoView({ block: 'start' })`)
  assert.equal(await ev(`${preview(delivery)}.querySelectorAll('ins, del').length`), 0, 'a wholly new file keeps its plain document')
  await shot('new')

  const long = 'labels.md'
  await ev(`document.addEventListener('click', () => {
    const start = performance.now();
    let last = start, first, maxGap = 0;
    const tick = now => {
      maxGap = Math.max(maxGap, now - last);
      last = now;
      const p = document.querySelector('${box(long)} p:last-child');
      if (p) first ??= now - start;
      if (p?.textContent === 'Last label.') window.__previewTimes = { firstMs: Math.round(first), completeMs: Math.round(now - start), maxFrameGapMs: Math.round(maxGap) };
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { once: true, capture: true })`)
  await select(long, 'preview')
  await wait(`${query(`${box(long)} p:last-child`)}?.textContent === 'Last label.'`)
  assert.equal(await ev(`${preview(long)}.querySelectorAll('p').length`), 2500)
  console.log('Markdown preview 5,000 lines', await wait('window.__previewTimes'))
  assert.deepEqual(logs.filter(line => line.startsWith('EXC ')), [])
  console.log('PASS markdown-preview')
}
