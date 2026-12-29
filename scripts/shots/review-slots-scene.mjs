import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, OUT, logs, click, mode }) {
  const until = async (expr) => {
    for (let i = 0; i < 250; i++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(30)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const opened = await until('window.__reviewOpenedAt')
  if (mode === 'open') return console.log(`review-slots opened ${opened.toFixed(1)} ms`)

  const theme = process.env.THEME ?? 'dark'
  const shot = `review-slots-${theme}-${process.env.W ?? 1400}`
  await ev('document.fonts.ready.then(() => true)')
  await sleep(1800) // Opening holds the first card's place while editor heights settle.
  writeFileSync(join(OUT, `${shot}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const ax = (await cdp('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored && (n.name?.value || n.description?.value))
    .map((n) => [n.role.value, n.name?.value, n.description?.value, n.properties?.find((p) => p.name === 'keyshortcuts')?.value.value])
  writeFileSync(join(OUT, `${shot}.json`), JSON.stringify(ax, null, 2))
  if (mode === 'picture') return
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })

  const ask = '[data-anchor="ask-file:src/part275.ts"]'
  const file = '.file[aria-label="src/part275.ts"]'
  const box = `${file} .ask-more textarea, ${file} .gh-compose textarea`
  const field = `document.querySelector(${JSON.stringify(box)})`
  const section = `document.querySelector(${JSON.stringify(file)})`
  const codeLine = (n) => `[...${section}.querySelectorAll('.editor.modified .view-line')].find(line => line.textContent.replace(/\\s+/g, ' ').trim() === 'export const part = ${n}')`
  const line = codeLine(276)
  const card = `${section}.querySelector('#card-large-0')`
  // Monaco inserts the deleted line above the added line after the first paint.
  await until(`(() => {
    const deleted = ${codeLine(275)}, added = ${line}
    return deleted?.checkVisibility() && added?.checkVisibility() &&
      deleted.getBoundingClientRect().top > 0 && deleted.getBoundingClientRect().bottom === added.getBoundingClientRect().top
  })()`)
  const key = async (name, windowsVirtualKeyCode) => {
    const input = { key: name, code: name, windowsVirtualKeyCode }
    await cdp('Input.dispatchKeyEvent', { ...input, type: 'rawKeyDown' })
    await cdp('Input.dispatchKeyEvent', { ...input, type: 'keyUp' })
  }
  const point = await ev(`(() => {
    const button = document.querySelector(${JSON.stringify(ask)})
    button.scrollIntoView({ block: 'center' })
    const { x, y, width, height } = button.getBoundingClientRect()
    return [x + width / 2, y + height / 2]
  })()`)
  await click(...point)
  await until(`${field} === document.activeElement`)
  await cdp('Input.insertText', { text: 'Sample draft' })
  await sleep(400)
  await ev(`${field}.setSelectionRange(11, 11); true`)
  const state = () => ev(`(() => {
    const box = ${field}, diff = document.querySelector('.diff')
    return { text: box?.value, start: box?.selectionStart, end: box?.selectionEnd, focused: box === document.activeElement,
      scroll: Math.round(diff.scrollTop), reading: Math.round(${section}.getBoundingClientRect().top - diff.getBoundingClientRect().top),
      lineY: ${line}?.getBoundingClientRect().top, cardY: ${card}?.getBoundingClientRect().top }
  })()`)
  const before = await state()
  const sameState = async (expected, why) => {
    const actual = await state()
    for (const [name, value] of Object.entries(expected)) assert.equal(actual[name], value, `${why}: ${name}`)
  }
  assert.deepEqual([before.text, before.start, before.end, before.focused], ['Sample draft', 11, 11, true])
  assert.ok(before.scroll > 0, 'a scrolled review')
  assert.ok(Number.isFinite(before.lineY) && Number.isFinite(before.cardY), 'the code line and finding card are laid out')

  const compose = (text) => cdp('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 })
  for (const [why, change, updated] of [
    ['another file', `const r = JSON.parse(window.__text); r.files[299].previousPath = 'src/prior.ts'; window.__replace(JSON.stringify(r))`, 'document.querySelector(\'.file[aria-label="src/part299.ts"] .renamed\')'],
    ['a new commit', `const r = JSON.parse(window.__text); r.repo.headSha = 'a'.repeat(40); r.files[299].previousPath = 'src/before-commit.ts'; window.__replace(JSON.stringify(r))`, 'document.querySelector(\'.file[aria-label="src/part299.ts"] .renamed[title="src/before-commit.ts"]\')'],
    ['language', `orca.locale = 'ko'; window.__on.theme.forEach((fn) => fn())`, 'document.querySelector(".diff").getAttribute("aria-label") !== "Changes"'],
    ['theme', `const page = document.documentElement; const dark = page.classList.toggle('dark'); page.style.setProperty('--orca-background', dark ? '#1e1e1e' : '#ffffff'); window.__on.theme.forEach((fn) => fn())`, 'document.querySelector(".top h1") !== window.__slotTitle'],
  ]) {
    await sameState(before, `${why}: before update`)
    await ev(`window.__slotBox = ${field}; window.__slotTitle = document.querySelector('.top h1');
      window.__compositionEnded = false;
      window.__slotBox.addEventListener('compositionend', () => { window.__compositionEnded = true }, { once: true }); true`)
    await compose('ㅎ')
    await ev(`(() => { ${change}; return true })()`)
    await sleep(250)
    assert.equal(await ev(`window.__slotBox === document.activeElement && ${field}.value === 'Sample drafㅎt' && !window.__compositionEnded && document.querySelector('.top h1') === window.__slotTitle`), true, `${why}: redraw waits for Korean composition`)
    await compose('한')
    await cdp('Input.insertText', { text: '한' })
    await until(updated)
    await sleep(350)
    assert.equal(await ev('window.__compositionEnded'), true, `${why}: the Korean syllable was committed`)
    await sameState({ ...before, text: 'Sample draf한t', start: 12, end: 12 }, why)
    await key('Backspace', 8)
    await sameState(before, `${why}: the focused editor still takes keys`)
  }

  await ev(`(() => {
    window.__slotList = document.querySelector('.panel .plist')
    window.__slotSend = document.querySelector('.bar-wrap .send')
    const make = document.createElement
    document.createElement = function (tag, ...args) {
      if (tag === 'h1') throw new Error('seeded header failure')
      return make.call(this, tag, ...args)
    }
    window.__restoreHeader = () => { document.createElement = make }
    orca.locale = 'en'; window.__on.theme.forEach((fn) => fn())
    return true
  })()`)
  assert.equal(await ev("!document.querySelector('.top h1') && document.querySelector('.diff')?.getAttribute('aria-label') === 'Changes'"), true, 'only the failed header is removed')
  assert.equal(await ev("window.__slotList?.isConnected && window.__slotSend?.isConnected"), true, 'the list and bar survive a header error')
  await sameState({ text: 'Sample draft', start: 11, end: 11, focused: true }, 'the question survives a header error')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [], 'the header failure is caught in its slot')
  await ev('document.getElementById("tab-files").click(); true')
  assert.equal(await ev('window.__slotList.getAttribute("aria-labelledby")'), 'tab-files', 'the list responds while the header is down')
  await ev('window.__slotSend.click(); true')
  assert.equal(await ev('!!document.querySelector(".summary")'), true, 'the bar responds while the header is down')
  await key('Escape', 27)
  await until('!document.querySelector(".summary")')
  await ev('window.__restoreHeader(); window.__on.theme.forEach((fn) => fn()); true')
  assert.equal(await ev('document.querySelector(".top h1")?.textContent'), 'Large', 'the header recovers on the next draw')
  console.log(`PASS review-slots ${theme}`)
}
