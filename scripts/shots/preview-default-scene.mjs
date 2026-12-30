import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, sleep, OUT, logs }) {
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const at = (name) => q(`[data-anchor="${name}"]`)
  const view = (file, mode) => `file-view:${mode}:docs/${file}`
  const is = (anchor) => `${at(anchor)}?.getAttribute('aria-checked') === 'true'`
  const wait = async (expression) => {
    for (let i = 0; i < 160; i++) {
      if (await ev(expression)) return
      await sleep(50)
    }
    assert.fail(expression + '\n' + logs.slice(-8).join('\n'))
  }
  const press = (name) => ev(`${at(name)}.click()`)
  const open = async () => {
    await press('header.settings')
    await press('editorSet.open')
    await wait(`${q('.ed-set')}?.checkVisibility()`)
  }
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'))
  }
  const packing = 'packing.md', delivery = 'delivery.markdown'
  const code = view(packing, 'code'), preview = view(packing, 'preview')
  const ready = q('.file[aria-label="docs/packing.md"] .view-lines')
  const visibleCard = `${q('#card-label-location.card')}?.checkVisibility()`
  const reload = async () => {
    await ev('window.__beforePreviewReload = true')
    await cdp('Page.reload')
    await wait(`!window.__beforePreviewReload && !!${at(code)}`)
  }
  await wait(is(code))
  await wait(ready)
  // Open a review whose saved default is Preview; the current finding must be visible from the first draw.
  await ev("orca.storage.set('defaultFileView', 'preview')")
  await reload()
  await wait(is(view(delivery, 'preview')))
  await wait(visibleCard)
  assert.equal(await ev(is(code)), true, 'the finding file opens in Code')
  await shot('preview-default-open')
  await open()
  await wait(is('settings.fileView.preview'))
  await shot('preview-default-settings')
  await press('settings.fileView.code')
  await wait(is(view(delivery, 'code')))
  await press('settings.fileView.preview')
  await wait(is(view(delivery, 'preview')))
  await key('Escape', 'Escape')
  assert.equal(await ev(visibleCard), true, 'the current card survives changing the default in settings')
  await press(preview)
  await open()
  await press('settings.fileView.code')
  await wait(is(view(delivery, 'code')))
  assert.equal(await ev(is(preview)), true, 'changing the default keeps the current file’s explicit Preview choice')
  await press('settings.fileView.last')
  await wait(is(view(delivery, 'preview')))
  assert.equal(await ev(is(preview)), true, 'Last chosen also keeps the explicit view')
  await press('settings.fileView.preview')
  await key('Escape', 'Escape')
  await press(code)
  await press(view(delivery, 'code'))
  await wait(is(view(delivery, 'code')))
  assert.equal(await ev(is(view('labels.md', 'preview'))), true, 'a choice stays local to its file')
  await open()
  await press('settings.fileView.last')
  await wait(is('settings.fileView.last'))
  await wait(is(view('labels.md', 'code')))
  await key('Escape', 'Escape')
  await ev(`${at(preview)}.focus({ preventScroll: true })`)
  await key('Enter', 'Enter', 8)
  await wait(is(view(delivery, 'preview')))
  await reload()
  await wait(visibleCard)
  await wait(is(view(delivery, 'preview')))
  assert.equal(await ev("orca.storage.get('lastFileView')"), 'preview', 'opening the finding in Code keeps the last chosen view')
  await ev(`{
    const review = JSON.parse(window.__text)
    review.findings = [{ ...review.findings[0], id: 'delivery-check', file: 'docs/delivery.markdown', line: 3 }]
    window.__replace(JSON.stringify(review))
  }`)
  await wait(`${q('#card-delivery-check.card')}?.checkVisibility()`)
  assert.equal(await ev(is(view(delivery, 'code'))), true, 'the new current finding opens its own code')
  assert.equal(await ev(is(view('labels.md', 'preview'))), true)
  assert.equal(await ev("orca.storage.get('lastFileView')"), 'preview')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS preview-default')
}
