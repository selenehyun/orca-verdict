// Moved code as is, folded and hidden, on the real screen (PERSIST=1 FORMS='{}' real.mjs off moved unified|split moved hide): the setting itself, both
// ends of a block that only moved and of one with an edited line, the jumps to what is left out, a drag over it, a comment on it, and the first draw.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const LABEL = `export function parcelLabel(id: string, zone: Zone): string {
  const code = zone.slice(0, 2)
  const short = id.slice(-6)
  return code + '-' + short
}
`.split('\n')
const COST = `/** What a parcel costs to send, by its weight. */
export function shippingCost(grams: number, zone: Zone): number {
  const rate = RATES[zone]
  const min = rate.base
  const free = grams < rate.free
  const steps = Math.ceil(grams / 500)
  const price = min + steps * rate.perStep
  if (zone === 'island') {
    return price + rate.ferry
  }
  return free ? 0 : price
}
`.split('\n')
const NOW = COST.map((x) => x.replace('500', '1000'))
// Between the two blocks at the old place, or they would be one.
const KEPT = ['export const MAX_GRAMS = 30000', ''], LAST = ['export const ZONES = Object.keys(RATES)']
const file = (path, parts) => {
  let [old, now] = [1, 1]
  const lines = parts.flatMap(([type, texts]) => texts.map((text) => ({ type, ...(type === 'add' ? {} : { oldNo: old++ }), ...(type === 'del' ? {} : { newNo: now++ }), text })))
  return { path, status: 'modified', hunks: [{ header: `@@ -1,${old - 1} +1,${now - 1} @@`, lines }] }
}
const [FROM, TO] = ['src/checkout.ts', 'src/shipping.ts']
const FILES = [
  file(FROM, [['ctx', ["import { discount } from './discount'", '']], ['del', LABEL], ['ctx', KEPT], ['del', COST], ['ctx', ['export function total(cart: Cart): number {', '  const all = sum(cart)']], ['del', ['  return all']], ['add', ['  return all - discount(cart)']], ['ctx', ['}']]]),
  file(TO, [['ctx', ["import { RATES } from './rates'", '']], ['add', [...LABEL, ...NOW]], ['ctx', LAST]])
]

export async function scene({ ev, cdp, click, drag, sleep, OUT, name, logs }) {
  const split = name.includes('split')
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 2000)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `moved-hide-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const press = async (key, code, windowsVirtualKeyCode, text) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, ...(text && type === 'keyDown' ? { text } : {}) }) }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const anchor = (id) => `document.querySelector('[data-anchor="${id}"]')`
  const real = async (id) => {
    await wait(anchor(id))
    const [x, y] = await ev(`(() => { const e = ${anchor(id)}; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
    await click(x, y)
    await sleep(500)
  }
  const section = (path) => `[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')`
  /** The text of each side, a title as T; then how many blue lines and titles are drawn, and the counts in its head and in the list. */
  const seen = (path) => ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const file = ${section(path)}, ed = editor.getDiffEditors().find((x) => file.contains(x.getContainerDomNode()))
    const text = (x) => x.getModel().getLinesContent().slice(1).map((l) => l.replace(/^[⇄⇆]$/, 'T'))
    return { old: text(ed.getOriginalEditor()), now: text(ed.getModifiedEditor()), cuts: file.querySelectorAll('.moved-cut').length, titles: file.querySelectorAll('.moved-title').length,
      head: [...file.querySelectorAll('.file-head :is(.plus, .minus, .zero)')].map((x) => x.textContent).join(' '), turn: file.querySelector('[data-anchor="moved.turn.${path}"]')?.textContent }
  })()`)
  const settled = () => wait(`!document.querySelector('.rediffing-forms')`).then(() => sleep(600))
  const choose = async (mode) => {
    await real('header.settings')
    await real('editorSet.open')
    await real(`settings.moves.${mode}`)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    await sleep(200)
    assert.equal(await ev(`document.querySelector('.ed-stage').dataset.of`), `moves.${mode}`)
    await capture(`settings-${mode}`)
    await press('Escape', 'Escape', 27)
    await settled()
    await ev(`document.activeElement.blur()`)
  }
  const show = async (files) => {
    await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...JSON.parse(await ev('window.__text')), findings: [], files }))})`)
    await wait(`${section(files[0].path)}?.querySelector('.view-line')`)
    await settled()
  }
  await wait("document.querySelector('.moved-title')")
  await show(FILES)
  const [top, total] = [["import { discount } from './discount'", ''], ['export function total(cart: Cart): number {', '  const all = sum(cart)']]
  const was = [...total, '  return all', '}']
  const rates = ["import { RATES } from './rates'", '']
  const [free, before, after, price] = ['  const free = grams < rate.free', '  const steps = Math.ceil(grams / 500)', '  const steps = Math.ceil(grams / 1000)', '  const price = min + steps * rate.perStep']

  const plain = [await seen(FROM), await seen(TO)]
  assert.deepEqual(plain.map(({ cuts, titles, head, turn }) => [cuts, titles, head, turn]), [[0, 2, '+1 −20', undefined], [0, 2, '+19 −0', undefined]], 'as is until a person chooses')
  await capture('off')

  await choose('fold')
  const closed = { old: { ...plain[0], old: [...top, 'T', ...KEPT, 'T', ...was], cuts: 0 }, now: { ...plain[1], now: [...rates, 'T', 'T', free, after, price, ...LAST], cuts: 2 } }
  assert.deepEqual([await seen(FROM), await seen(TO)], [closed.old, closed.now], 'folded: titles, and the edited line with one on each side')
  await capture('fold')
  // The title opens its own block and folds it again, by pointer beside its words and by key, and stays where it is.
  const [title, fold] = [`moved.old.${FROM}:3`, `moved.old.${FROM}:3.fold`]
  const at = () => ev(`(() => { const b = ${anchor(title)}.closest('.moved-title').querySelector('b').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
  const y = (await at())[1]
  await click(...await at())
  await settled()
  assert.deepEqual((await seen(FROM)).old, [...top, 'T', ...LABEL, ...KEPT, 'T', ...was])
  assert.deepEqual([(await at())[1], await ev(`${anchor(fold)}.ariaExpanded`)], [y, 'true'])
  await ev(`${anchor(fold)}.focus()`)
  await press('Enter', 'Enter', 13, '\r')
  await settled()
  assert.deepEqual([await seen(FROM), (await at())[1], await ev('document.activeElement.dataset.anchor'), await ev(`${anchor(fold)}.ariaExpanded`)], [closed.old, y, fold, 'false'])
  // A button in the title does its own thing: the other end opens, this one does not.
  await real(`moved.old.${FROM}:3`)
  await sleep(900)
  await settled()
  assert.deepEqual([(await seen(TO)).now, (await seen(FROM)).old], [[...rates, 'T', ...LABEL, 'T', free, after, price, ...LAST], closed.old.old])

  await choose('hide')
  const hidden = [{ ...plain[0], old: [...top, ...KEPT, ...was], cuts: 2, titles: 0, head: '+1 −1', turn: '19 moved lines hidden' },
    { ...plain[1], now: [...rates, 'T', free, after, price, ...LAST], cuts: 3, titles: 1, head: '+1 −1', turn: '16 moved lines hidden' }]
  assert.deepEqual([await seen(FROM), await seen(TO)], hidden, 'hidden: no title at the old place, and the edit at the new one')
  await capture('hide')
  // The blue line goes over both columns, at the very row where lines are left out.
  assert.ok(await ev(`(() => {
    const file = ${section(FROM)}, cut = file.querySelector('.moved-cut').getBoundingClientRect(), host = file.querySelector('.host').getBoundingClientRect()
    const rows = [...file.querySelectorAll('${split ? '.editor.original' : '.editor.modified'} .view-line')].map((x) => x.getBoundingClientRect().top)
    return cut.width >= host.width - 2 && cut.height === 1 && rows.some((top) => Math.abs(top - cut.top) < 1)
  })()`))
  await real(`moved.turn.${FROM}`)
  await settled()
  assert.deepEqual([await seen(FROM), await seen(TO)], [{ ...plain[0], turn: '19 moved lines shown' }, { ...hidden[1], head: '+1 −0' }], 'shown in this file only')
  await real(`moved.turn.${FROM}`)
  await settled()
  assert.deepEqual([await seen(FROM), await seen(TO)], hidden)
  // To the other end, which is hidden: its block opens.
  await real(`moved.new.${TO}:9`)
  await sleep(900)
  await settled()
  assert.deepEqual((await seen(FROM)).old, [...top, ...KEPT, 'T', ...COST, ...was])
  await real(`moved.turn.${FROM}`)
  await real(`moved.turn.${FROM}`)
  await settled()
  assert.deepEqual(await seen(FROM), hidden[0])
  // The new place folded away: the old one shows what changed.
  await ev(`${section(TO)}.querySelector('.name').click()`)
  await settled()
  assert.deepEqual((await seen(FROM)).old, [...top, ...KEPT, 'T', free, before, price, ...was])
  await ev(`${section(TO)}.querySelector('.name').click()`)
  await settled()
  assert.deepEqual(await seen(FROM), hidden[0])
  // A drag over a blue line takes the lines that are left out there.
  const spot = (text) => ev(`(() => { const r = [...${section(TO)}.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})).getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2] })()`)
  await ev(`${section(TO)}.scrollIntoView(); true`)
  await sleep(500)
  await drag(await spot('import { RATES }'), await spot('const free'))
  await settled()
  const selected = await ev(`(async () => { const { editor } = await import('/vendor/monaco/monaco.js'); const ed = editor.getEditors().find((x) => x.hasTextFocus()); return ed.getModel().getValueInRange(ed.getSelection()) })()`)
  assert.ok(selected.includes(LABEL[2]) && selected.includes(COST[2]), selected)
  await capture('dragged')

  // The only block of the new place was edited on the way: its text is the same folded and hidden, and its title still follows the setting.
  await show([file(FROM, [['ctx', top], ['del', COST], ['ctx', was]]), file(TO, [['ctx', rates], ['add', NOW], ['ctx', LAST]])])
  const folds = () => ev(`${section(TO)}.querySelectorAll('.moved-title .moved-fold').length`)
  const turned = []
  for (const mode of ['off', 'hide', 'fold', 'hide', 'fold']) {
    await choose(mode)
    turned.push(await folds())
  }
  assert.deepEqual(turned, [0, 0, 1, 0, 1], 'the title opens and folds its block only while moved code folds')
  await real(`moved.new.${TO}:3.fold`)
  await settled()
  assert.deepEqual((await seen(TO)).now.slice(0, 5), [...rates, 'T', ...NOW.slice(0, 2)])
  await choose('hide')

  // A finding on a line that only moved: the line stays, with one on each side of it.
  const finding = { id: 'one', file: TO, line: 5, severity: 'minor', title: 'Six letters', message: 'Two parcels can share them.', thread: [] }
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...JSON.parse(await ev('window.__text')), findings: [finding], files: FILES.map((f) => ({ ...f, hunks: f.hunks.map((x) => ({ ...x, lines: x.lines.map((l) => ({ ...l, text: l.text.replace('slice(-6)', 'slice(-7)') })) })) })) }))})`)
  await wait(`document.querySelector('.card')`)
  await settled()
  assert.deepEqual((await seen(TO)).now.slice(0, 7), [...rates, 'T', LABEL[1], LABEL[2].replace('6', '7'), LABEL[3], 'T'])
  await capture('finding')

  // Opened anew, in the stored review: no frame shows a line that is left out, nor changes the height of a file once the code shows.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__frames = []; const look = () => {
    const shown = [...document.querySelectorAll('.view-line')].filter((x) => x.checkVisibility({ opacityProperty: true }))
    if (shown.length) __frames.push([shown.some((x) => /whole\\.replace|const text|return /.test(x.textContent.replaceAll('\\u00a0', ' '))), Math.round(document.querySelector('section.file[aria-label="src/format/money.ts"] .track').getBoundingClientRect().height)])
    requestAnimationFrame(look)
  }; requestAnimationFrame(look)` })
  await cdp('Page.reload')
  await sleep(1500)
  await wait(`${anchor('moved.turn.src/format/money.ts')}?.textContent === '3 moved lines hidden'`)
  await settled()
  const frames = await ev('__frames')
  assert.ok(frames.length > 20 && frames.every(([shown]) => !shown), 'hidden from the first draw')
  assert.deepEqual([...new Set(frames.map(([, tall]) => tall))].length, 1, `one height: ${[...new Set(frames.map(([, tall]) => tall))].join(' | ')}`)
  console.log(`PASS moved hide ${name}`)
  process.exit(0)
}
