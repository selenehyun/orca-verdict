import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Each dialog of the review: its look, names, focus and place, over redraws and on closing. `picture` stops after the looks.
export async function scene({ ev, cdp, key, sleep, OUT, logs, mode }) {
  const theme = process.env.THEME ?? 'dark'
  const until = async (expr) => {
    for (let i = 0; i < 160; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${await ev('document.activeElement.outerHTML.slice(0, 200)')}\n${logs.join('\n')}`)
  }
  const at = (name) => `document.querySelector('[data-anchor="${name}"]')`
  const enter = async (name) => {
    await until(`!!${at(name)}?.getBoundingClientRect().width`)
    await ev(`${at(name)}.focus(); true`)
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await until(`!!${at('btn.ghMerge')}`)
  await ev(`(() => {
    const { pr } = window.__gh
    window.__handlers['gh.stackOffer'] = async () => ({ offer: { base: 'main', entries: [
      { number: 71, title: 'Split the subtotal', branch: 'cart/subtotal', head: 'a'.repeat(40), state: 'OPEN' },
      { number: pr.number, title: 'Apply discounts', branch: 'cart/discounts', head: pr.headSha, state: 'OPEN' }] } })
    window.__came = []
    const { animate } = Element.prototype
    Element.prototype.animate = function (...args) { if (this.matches('.overlay')) window.__came.push(this.firstElementChild.className); return animate.apply(this, args) }
    return true
  })()`)
  await enter('btn.ghRefresh')
  await until(`!!${at('stack.offer')}`)
  await sleep(1500)

  const state = () => ev(`(() => {
    const over = document.querySelector('.slot > .overlay')
    const { x, y, width, height } = over.querySelector('.summary, .gh-submit').getBoundingClientRect()
    const now = document.activeElement
    return { box: [x, y, width, height], focus: now.dataset.anchor ?? now.dataset.key ?? now.className, text: now.value, caret: now.selectionStart,
      behind: document.querySelector('.diff').scrollTop, inert: document.querySelector('.body').inert && document.querySelector('.top').closest('.slot').inert,
      over: over.parentElement.childElementCount, modal: !!over.parentElement.querySelector('[aria-modal="true"]') }
  })()`)
  const redraws = [
    ['an outside write', `const r = JSON.parse(window.__text); r.summary += ' again'; window.__replace(JSON.stringify(r))`],
    ['language', `orca.locale = 'ko'; window.__on.theme.forEach((fn) => fn())`],
    ['theme', `const page = document.documentElement; const dark = page.classList.toggle('dark'); page.style.setProperty('--orca-background', dark ? '#1e1e1e' : '#ffffff'); window.__on.theme.forEach((fn) => fn())`],
    ['back', `const page = document.documentElement; const dark = page.classList.toggle('dark'); page.style.setProperty('--orca-background', dark ? '#1e1e1e' : '#ffffff'); orca.locale = 'en'; window.__on.theme.forEach((fn) => fn())`],
    ['a new commit', `window.__gh.pr.headSha = 'b'.repeat(40); const r = JSON.parse(window.__text); r.summary += ' and again'; window.__replace(JSON.stringify(r))`]
  ]
  const keys = async () => { await enter('header.settings'); await until(`!!document.querySelector('.ac-menu:not([hidden])')`); await enter('keys.open') }
  const looks = {}
  for (const [name, open, box, focus, opener, stays] of [
    ['finish', () => enter('bar.send'), '.summary', 'finish.finding', 'bar.send'],
    ['keys', keys, '.keys-win', 'gh-url', 'header.settings', true],
    ['stack', () => enter('stack.offer'), '.stack-dialog', 'stack.cancel', 'stack.offer', true],
    ['merge', () => enter('btn.ghMerge'), '.gh-merge', 'merge.cancel', 'btn.ghMerge'],
    ['submit', () => enter('btn.ghSubmit'), '.gh-submit', 'submit.text', 'btn.ghSubmit']
  ]) {
    const behind = await ev(`document.querySelector('.diff').scrollTop`)
    await ev('window.__came = []; true')
    await open()
    await until(`!!document.querySelector('${box}')`)
    if (name === 'submit') {
      await until(`document.activeElement.matches('.gh-submit textarea')`)
      await cdp('Input.insertText', { text: 'Sample summary' })
      await ev('document.activeElement.setSelectionRange(3, 7); true')
    }
    await sleep(500)
    const first = await state()
    looks[name] = { ...first, ax: (await cdp('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored && (n.name?.value || n.description?.value))
      .map((n) => [n.role.value, n.name?.value, n.description?.value, n.properties?.find((p) => p.name === 'keyshortcuts')?.value.value]) }
    await ev(`document.head.insertAdjacentHTML('beforeend', '<style id="still">* { caret-color: transparent !important }</style>'); true`)
    writeFileSync(join(OUT, `review-dialogs-${name}-${theme}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    await ev(`document.getElementById('still').remove(); true`)
    assert.deepEqual([first.over, first.modal, first.inert, first.behind], [1, true, true, behind], `${name}: one dialog, and the page behind it is inert and stands still`)
    assert.equal(first.focus, focus, `${name}: the focus on opening`)
    assert.equal(await ev('window.__came.length'), 1, `${name}: it comes in once`)
    if (mode !== 'picture') {
      await ev(`window.__box = document.querySelector('.slot > .overlay')
        window.__moves = 0
        new MutationObserver((all) => { window.__moves += all.length }).observe(window.__box.parentElement, { childList: true }); true`)
      for (const [why, change] of redraws) {
        if (why === 'a new commit' && name !== 'submit') continue // the offer to stack and to merge is for one head
        await ev(`(() => { ${change}; return true })()`)
        await sleep(400)
        const now = await state()
        assert.deepEqual([now.focus, now.text, now.caret, now.over, now.modal, now.inert, now.behind], [first.focus, first.text, first.caret, 1, true, true, behind], `${name}, ${why}: the dialog, its focus and its text stay`)
        assert.equal(await ev(`document.querySelector('.slot > .overlay') === window.__box`), !!stays, `${name}, ${why}: ${stays ? 'the same element' : 'new elements, which the rest counts on'}`)
        if (stays) assert.equal(await ev('window.__moves'), 0, `${name}, ${why}: it never leaves the page, which would take its scroll and its focus`)
        if (why === 'back') assert.deepEqual(now.box, first.box, `${name}: back in the first language it is where it was`)
      }
      assert.equal(await ev('window.__came.length'), 1, `${name}: a redraw does not bring it in again`)
    }
    if (name === 'submit' && mode !== 'picture') {
      await ev(`(() => {
        const make = document.createElement
        document.createElement = function (tag, ...args) {
          if (tag === 'h2') throw new Error('seeded dialog failure')
          return make.call(this, tag, ...args)
        }
        window.__mend = () => { document.createElement = make }
        window.__title = document.querySelector('.top h1')
        window.__on.theme.forEach((fn) => fn())
        return true
      })()`)
      assert.deepEqual(await ev(`[!!document.querySelector('.gh-submit'), document.querySelector('.top h1') !== window.__title, !!${at('bar.send')}, document.querySelector('.body').inert]`), [false, true, true, false], 'a dialog that throws leaves the rest drawn and in use')
      assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [], 'the failure is caught')
      await ev('window.__mend(); window.__on.theme.forEach((fn) => fn()); true')
      assert.equal(await ev(`document.querySelector('.gh-submit textarea')?.value`), 'Sample summary', 'it comes back on the next draw, with its text')
      await ev(`document.querySelector('.gh-submit textarea').focus(); true`)
    }
    if (name === 'submit') await ev(`document.execCommand('selectAll'); document.execCommand('delete'); true`) // text not sent is named in a line above the code
    await sleep(400)
    const last = (await state()).behind // the line about a new commit scrolls the code along
    await key('Escape', 'Escape')
    await until(`!document.querySelector('.slot > .overlay')`)
    await until(`document.activeElement === ${at(opener)}`)
    assert.deepEqual(await ev(`[document.querySelector('.body').inert, document.querySelector('.diff').scrollTop]`), [false, last], `${name}: closed, the page is back in use and in place`)
  }
  if (mode !== 'picture') {
    await keys()
    await until(`!!document.querySelector('.keys-win')`)
    await ev(`window.__pon['review.finish'].forEach((fn) => fn({})); true`)
    await until(`!!document.querySelector('.summary') && !document.querySelector('.keys-win')`)
    assert.equal(await ev(`document.querySelector('.slot > .overlay').parentElement.childElementCount`), 1, 'Finish takes the place of the window')
    await key('Escape', 'Escape')
    await until(`!document.querySelector('.slot > .overlay')`)
  }
  writeFileSync(join(OUT, `review-dialogs-${theme}-${process.env.W ?? 1400}.json`), JSON.stringify(looks, null, 2))
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS review-dialogs ${theme}`)
}
