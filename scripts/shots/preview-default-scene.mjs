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
  await wait(is(code))
  await wait(ready)
  if (process.argv[6] === 'before') await shot('before-review')
  await open()
  await sleep(300)
  if (process.argv[6] === 'before') await shot('before-settings')
  assert.equal(await ev(is('settings.fileView.code')), true, 'there is a Code default in Editor settings')
  await press('settings.fileView.preview')
  await wait(is(preview))
  await wait(is(view(delivery, 'preview')))
  await ev(`${at('settings.fileView.preview')}.focus()`)
  await sleep(200)
  await shot('after-settings')
  await key('Escape', 'Escape')
  await wait(q('.file[aria-label="docs/packing.md"] .md-preview'))
  await shot('after-review')
  await press(code)
  await wait(is(code))
  assert.equal(await ev(is(view(delivery, 'preview'))), true, 'a choice stays local to its file')
  await open()
  await press('settings.fileView.last')
  await wait(is('settings.fileView.last'))
  await wait(is(view(delivery, 'code')))
  await key('Escape', 'Escape')
  await ev(`${at(preview)}.focus({ preventScroll: true })`)
  await key('Enter', 'Enter', 8)
  await wait(is(view(delivery, 'preview')))
  await ev('window.__beforePreviewReload = true')
  await cdp('Page.reload')
  await wait(`!window.__beforePreviewReload && ${is(preview)}`)
  await wait(is(view(delivery, 'preview')))
  await open()
  await wait(is('settings.fileView.last'))
  await key('Escape', 'Escape')
  await press('row.label-location')
  await wait(is(code))
  await ev('window.__beforePreviewReload = true')
  await cdp('Page.reload')
  await wait(`!window.__beforePreviewReload && ${is(preview)}`)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS preview-default')
}
