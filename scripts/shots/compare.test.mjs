import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { deflateSync } from 'node:zlib'
import { choose, differences, exitCode, later, pictureDiff, summary, told } from './compare.mjs'
import { outline, traced } from './trace.mjs'
import { parse } from './scenes.mjs'

// An RGB picture, 2 pixels wide: each row is its filter and 6 values.
const part = (type, data) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(type, 4); return Buffer.concat([head, data, Buffer.alloc(4)]) }
const png = (...rows) => {
  const size = Buffer.alloc(13); size.writeUInt32BE(2, 0); size.writeUInt32BE(rows.length, 4); size[8] = 8; size[9] = 2
  return Buffer.concat([Buffer.alloc(8), part('IHDR', size), part('IDAT', deflateSync(Buffer.from(rows.flat())))]).toString('base64')
}
const grey = (left, right = left) => png([0, left, left, left, right, right, right])
const dark = grey(10), light = grey(90)

const step = (over = {}) => ({ step: 'key j', picture: dark, tree: ['button "Accept"'], focus: 'button Accept', current: [], scroll: '0', said: [], sent: ['review.status {}'], ...over })
const play = (...steps) => ({ exit: 'passes', steps: [...steps, step({ step: 'the end', sent: [] })] })
const names = (diff) => Object.fromEntries(Object.entries(diff).filter(([, list]) => list.length).map(([is, list]) => [is, list.map((d) => d.name)]))

test('a difference in every play is found, one that a commit has with itself is not', () => {
  assert.deepEqual(names(differences([play(step())], [play(step())])), {})
  for (const [name, over] of [
    ['picture after key j', { picture: light }], ['tree after key j', { tree: ['button ""'] }], ['focus after key j', { focus: 'nothing' }], ['current after key j', { current: ['button Files = true'] }],
    ['sent review.status', { sent: ['review.status {}', 'review.status {}'] }], ['said', { said: ['Saved'] }]
  ]) assert.deepEqual(names(differences([play(step())], [play(step(over)), play(step(over))])), { found: [name] })
  const blink = play(step({ picture: light }))
  assert.deepEqual(names(differences([play(step()), blink, blink], [blink])), { unsteady: ['picture after key j'] })
})

test('a page that no longer comes to rest is found, and one that never did is not compared', () => {
  const calm = play(step()), wild = play(step({ restless: true }))
  assert.deepEqual(names(differences([calm], [wild])), { found: ['restless after key j'] })
  assert.deepEqual(names(differences([wild], [calm])), { found: ['restless after key j'] })
  assert.deepEqual(names(differences([wild], [wild])), { unsteady: ['restless after key j'] })
})

test('what only the new side does now and then is no noise', () => {
  const good = play(step()), row = (n) => [0, n, n, n, n, n, n], tall = (n) => png(row(n), row(n), row(n))
  for (const [name, bad] of [
    ['focus after key j', play(step({ focus: 'nothing' }))],
    ['sent review.status', play(step({ sent: ['review.status {}', 'review.status {}'] }))], ['end', { ...good, exit: 'fails: AssertionError' }]
  ]) assert.deepEqual(names(differences([good, good], [bad, good])), { varies: [name] })
  assert.deepEqual(pictureDiff([tall(10), tall(10)], [tall(90), tall(10)]), { varies: '6 pixels, x 0-1, y 0-2' })
  // An edge Chrome draws in two ways is a few pixels, and only in some plays.
  assert.deepEqual(pictureDiff([dark, dark], [light, dark]), { unsteady: '2 pixels, x 0-1, y 0-0' })
  assert.deepEqual(pictureDiff([dark, dark], [light, light]), { found: '2 pixels, x 0-1, y 0-0' })
  // No new picture is like the old one, though the new ones differ from each other.
  assert.deepEqual(pictureDiff([dark, dark], [grey(50), light]), { found: '2 pixels, x 0-1, y 0-0' })
})

test('one odd play of the old side excuses nothing that every new play shows', () => {
  const good = play(step()), many = (n, one) => Array(n).fill(one)
  for (const [name, over] of [['focus after key j', { focus: 'nothing' }], ['picture after key j', { picture: light }]]) {
    const bad = play(step(over))
    assert.deepEqual(names(differences([...many(7, good), bad], many(4, bad))), { found: [name] })
    assert.deepEqual(names(differences([...many(6, good), bad, bad], many(4, bad))), { unsteady: [name] })
  }
  // The odd play is like no new one.
  assert.deepEqual(pictureDiff([...many(7, dark), grey(50)], many(4, light)), { found: '2 pixels, x 0-1, y 0-0' })
  // Nor is an odd play on each side a mark that moves by itself.
  assert.deepEqual(pictureDiff([dark, dark, grey(50)], [light, light, grey(130)]), { found: '2 pixels, x 0-1, y 0-0' })
})

test('a mark that never looks the same twice hides no difference beside it', () => {
  const plays = (from, beside) => [0, 1, 2, 3].map((n) => play(step({ picture: grey(from + n * 9, beside), tree: [`text "${from + n}"`] })))
  assert.deepEqual(names(differences(plays(10, 50), plays(100, 50))), { unsteady: ['picture after key j', 'tree after key j'] })
  assert.deepEqual(differences(plays(10, 50), plays(100, 60)).found.map((d) => [d.name, d.where]), [['picture after key j', '1 pixels, x 1-1, y 0-0']])
})

test('a step that is missing is a difference, a record without its picture or tree is an error', () => {
  assert.ok(differences([play(step(), step())], [play(step())]).found.some((d) => d.name === 'focus after key j #2'))
  assert.throws(() => differences([play(step({ picture: undefined }))], [play(step({ picture: undefined }))]), /No picture/)
  assert.throws(() => differences([play(step({ tree: [] }))], [play(step({ tree: [] }))]), /No picture or tree/)
})

test('a recorder that failed is never the same, also when it did on both sides', () => {
  const whole = play(step()), cut = { exit: 'passes', steps: [step()] }
  assert.deepEqual(names(differences([cut], [cut])), { found: ['the recorder'] })
  assert.ok(differences([whole, whole], [whole, cut]).found.some((d) => d.name === 'the recorder'))
  // A scene that gives up at a width that is not its own still has its last record. A recorder that failed has none, or says so of another.
  const both = (one) => names(differences([one], [one]))
  assert.deepEqual(both({ ...whole, exit: 'fails: AssertionError' }), {})
  assert.deepEqual(both({ ...cut, exit: 'fails: Error: the end of the scene was not recorded' }), { found: ['the recorder'] })
  assert.deepEqual(both({ ...whole, exit: 'fails: Error: Not recorded, the picture: key j' }), { found: ['the recorder'] })
})

test('each draft counts by its own last value, and a deleted one too', () => {
  const save = (key, value) => ({ name: 'storage "draft:<id>"', key, value }), sent = (...list) => [play(step({ sent: list }))]
  const both = sent(save('a', 'f'), save('b', 'second'), save('a', 'first'))
  assert.deepEqual(names(differences(both, sent(save('b', 'second')))), { found: ['sent storage "draft:<id>"'] })
  assert.deepEqual(names(differences(both, sent(save('a', 'first'), save('b', 'second')))), {})
  assert.deepEqual(names(differences(sent(save('a', 'first'), save('a', 'deleted')), sent(save('a', 'first')))), { found: ['sent storage "draft:<id>"'] })
})

test('the original tab cannot hide a different draft kept by the second tab', () => {
  const saved = (tab, value) => step({ tab, sent: [{ name: 'storage "draft:reply"', key: 'draft:reply', value }] })
  const before = play(saved(2, 'second'), saved(1, 'first'))
  const after = play(saved(2, 'other text'), saved(1, 'first'))
  assert.deepEqual(names(differences([before], [after])), { found: ['tab 2 sent storage "draft:reply"'] })
  assert.deepEqual(names(differences([play(saved(undefined, 'first'))], [play(saved(1, 'first'))])), {})
})

test('a slower first diff counts only when every play is slower', () => {
  assert.equal(later([500, 520], [700, 720]), true)
  assert.equal(later([500, 900], [700, 920]), false)
  assert.equal(later([500], []), false)
})

test('all scenes are those with a page, and the last line says what was left out', () => {
  const scenes = parse('1 node real.mjs refresh-pinned worker\n7 node real.mjs refresh-pinned small\n2 node other.mjs')
  assert.deepEqual(choose(scenes, ['all']).map(({ command }) => command), ['node real.mjs refresh-pinned small'])
  assert.equal(summary({ bad: 0, short: 2, of: 5, skipped: 9 }), 'No difference in what was compared; 2 of 5 scenes cut short, 9 facts not compared')
  assert.deepEqual([{ bad: 1, short: 2, skipped: 9 }, { bad: 0, short: 1, skipped: 0 }, { bad: 0, short: 0, skipped: 1 }, { bad: 0, short: 0, skipped: 0 }].map(exitCode), [1, 2, 2, 0])
})

test('both comparison sides give a marked scene its own home at another size', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'verdict-compare-home-')), shots = join(root, 'scripts/shots')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(shots, { recursive: true })
  for (const file of ['compare.mjs', 'scenes.mjs', 'trace.mjs']) copyFileSync(join(import.meta.dirname, file), join(shots, file))
  writeFileSync(join(shots, 'scenes.txt'), '1@ W=720 node real.mjs finish-command\n1 node real.mjs plain\n')
  writeFileSync(join(root, 'plan.json'), JSON.stringify(['THEME=light W=320 node real.mjs finish-command', 'THEME=light W=320 node real.mjs plain']))
  writeFileSync(join(root, 'git'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  writeFileSync(join(root, 'sh'), `#!/bin/sh
set -eu
case "$*" in
  *'git archive'*) mkdir -p "$5/scripts/shots" ;;
  scripts/shots/build.sh*) mkdir .shots; touch .shots/main.js ;;
  '-c exec env '*)
    test -d "$SCENE_HOME"
    printf '%s\\t%s\\t%s\\n' "$2" "$HOME" "$SCENE_HOME" >> "$FIXTURE/homes"
    cp "$FIXTURE/steps.json" "$TRACE/steps.json"
    cp "$FIXTURE/0.png" "$TRACE/0.png" ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 })
  writeFileSync(join(root, 'steps.json'), JSON.stringify([step({ step: 'the end', sent: [] })]))
  writeFileSync(join(root, '0.png'), dark, 'base64')
  const home = join(root, 'inherited')
  mkdirSync(home)
  execFileSync(process.execPath, [join(shots, 'compare.mjs'), 'old', 'new', '--plan=plan.json'], {
    cwd: root, env: { ...process.env, PATH: `${root}:/usr/bin:/bin`, HOME: home, TMPDIR: root, FIXTURE: root }
  })
  const plays = readFileSync(join(root, 'homes'), 'utf8').trim().split('\n').map((line) => line.split('\t'))
  const marked = plays.filter(([command]) => command.includes('finish-command'))
  assert.equal(marked.length, 2)
  assert.equal(new Set(marked.map(([, , sceneHome]) => sceneHome)).size, 2)
  for (const [, childHome, sceneHome] of marked) {
    assert.equal(childHome, sceneHome)
    assert.notEqual(childHome, home)
  }
  assert.deepEqual(plays.filter(([command]) => command.includes('plain')).map(([, childHome]) => childHome), [home, home])
})

test('says where two pictures differ, through each row filter', () => {
  // The same 2 x 5 grey picture, once as it is and once with the filters sub, up, average and Paeth.
  const plain = png([0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20])
  const filtered = png([0, 10, 10, 10, 20, 20, 20], [1, 10, 10, 10, 10, 10, 10], [2, 0, 0, 0, 0, 0, 0], [3, 5, 5, 5, 5, 5, 5], [4, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(pictureDiff([plain], [filtered]), {})
  const moved = png([0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 22, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20])
  assert.deepEqual(pictureDiff([plain], [moved]), { found: '1 pixels, x 1-1, y 2-2' })
  assert.deepEqual(pictureDiff([dark], [png([0, 11, 10, 9, 10, 10, 10])]), {})
})

test('the outline says a closed fold, a tab stop and a key', () => {
  const line = (...properties) => outline([{ nodeId: '1', role: { value: 'button' }, name: { value: 'Files' }, properties: properties.map(([name, value]) => ({ name, value: { value } })) }])
  assert.deepEqual(line(['expanded', false], ['focusable', true], ['keyshortcuts', 'B'], ['busy', false]), ['button "Files" expanded=false focusable=true keyshortcuts=B'])
  assert.deepEqual(line(), ['button "Files"'])
  const link = (url) => outline([{ nodeId: '1', role: { value: 'link' }, name: { value: 'docs' }, properties: [{ name: 'url', value: { value: url } }] }])
  assert.deepEqual([link('https://a.test/x'), link('http://127.0.0.1:5123/x')], [['link "docs" url=https://a.test/x'], ['link "docs" url=http://127.0.0.1/x']])
})

test('a scene asks a recorder for nothing that an older one has to have', () => {
  // On GitHub the branch's scenes are played with the recorder of the branch the workflow runs from. One without `outside` threw in the
  // request of the page, which then failed: every scene with an engine of its own stopped there.
  const files = readdirSync(import.meta.dirname).filter((file) => /^(?:real|.*-scene)\.mjs$/.test(file)), must = /(?:__trace\??\.\w+|cdp\.(?:together|begins|server))\(/
  assert.deepEqual(files.flatMap((file) => readFileSync(join(import.meta.dirname, file), 'utf8').split('\n').filter((line) => must.test(line)).map((line) => `${file}: ${line.trim()}`)), [])
})

test('records before and after a step, and fails when the page gives nothing', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-trace-'))
  try {
    let state = { focus: 'nothing' }
    const send = async (method, { expression } = {}) => method === 'Runtime.evaluate' ? { result: { value: expression.includes('rest(') ? state : undefined } }
      : method === 'Page.captureScreenshot' ? { data: dark } : { nodes: [{ nodeId: '1', role: { value: 'button' }, name: { value: 'Files' } }] }
    const cdp = await traced(folder, send)
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'j' })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'j' })
    await cdp('Runtime.evaluate', { expression: 'window.__welcomeDone()' })
    await cdp('Runtime.evaluate', { expression: 'document.querySelector("[data-question=\\"0b6f1c9e-52a1-4c55-9d0e-3f6a7b8c9d01\\"]").click()' })
    await cdp('Runtime.evaluate', { expression: "window.__send('/tmp/verdict-play-8WpMs0/rt-OYXRrf/finish')" })
    assert.deepEqual(JSON.parse(readFileSync(join(folder, 'steps.json'))).map((s) => s.step), ['the wait before key j', 'key j', 'the wait before script window.__welcomeDone()', 'script window.__welcomeDone()',
      'the wait before script document.querySelector("[data-question=\\"<id>\\"]").click()', 'script document.querySelector("[data-question=\\"<id>\\"]").click()', "the wait before script window.__send('/tmp/verdict-play-<id>/rt-<id>/finish')", "script window.__send('/tmp/verdict-play-<id>/rt-<id>/finish')"], 'an id made in the play is not in a name')
    state = undefined
    await assert.rejects(cdp('Page.captureScreenshot'), /Not recorded, the state/)
  } finally { rmSync(folder, { recursive: true }) }
})

/** The recorder's page script in a page that is no more than what it uses; `tell` is Chrome's own event, `change` a change of the page. */
async function recorded(over = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-trace-'))
  let source, change
  try { await traced(folder, async (_, params) => { source = params.source }) } finally { rmSync(folder, { recursive: true }) }
  class Element { get scrollTop() { return 0 } set scrollTop(_) {} scrollTo() {} scrollBy() {} scrollIntoView() {} }
  const kept = {}, heard = {}
  const page = {
    Element, HTMLElement: class extends Element { focus() {} }, Event: class { constructor(type) { this.type = type } }, location: { protocol: 'http:' }, performance: { now: () => performance.now() }, setTimeout, clearTimeout,
    sessionStorage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v) }, removeItem: (k) => { delete kept[k] } }, fetch: async () => new Response(''),
    MessageChannel: class { port1 = {}; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage()) } }, MutationObserver: class { constructor(fn) { change = () => fn([]) } observe() {} },
    document: { readyState: 'complete', timeline: {}, querySelector: () => ({}), querySelectorAll: () => [], getAnimations: () => [] },
    addEventListener: (type, fn) => (heard[type] ??= []).push(fn), requestAnimationFrame: (fn) => setImmediate(fn), Worker: class {}, URL: class extends URL {},
    MessageEvent: class { constructor(type, { data }) { Object.assign(this, { type, data }) } }, HTMLImageElement: class { get src() { return '' } set src(_) {} get complete() { return true } decode() {} }, ...over
  }
  runInNewContext(source, page)
  const tell = (type, target) => { let through = true; heard[type]?.forEach((fn) => fn({ isTrusted: true, target, stopImmediatePropagation: () => { through = false } })); return through }
  return { page, kept, tell, change }
}

test('the recorder installs a non-blinking caret rule when the page loads', async () => {
  const { page, tell } = await recorded({ CSSStyleSheet: class { replaceSync(css) { this.css = css } } })
  const existing = {}
  page.document.adoptedStyleSheets = [existing]
  tell('DOMContentLoaded', page.document)
  assert.equal(page.document.adoptedStyleSheets[0], existing)
  assert.match(page.document.adoptedStyleSheets[1].css, /^\* \{[^}]*caret-animation: manual !important/)
})

test('the page notes a deleted draft, a saved setting and an opened page', async () => {
  const { page, kept } = await recorded()
  page.orca = { plugin: {}, storage: { set() {}, delete() {} }, settings: { set() {} }, document: {} }
  page.orca.storage.set('draft:s:1:one', 'text')
  page.orca.storage.delete('draft:s:1:one')
  page.orca.settings.set('cursorLevel', 'calm')
  page.orca.shell.openExternal('https://a.test/1')
  page.orca.shell.openExternal('/tmp/verdict-play-2JFJzp/verdict-refresh-NE3V0z/refresh-worker/a')
  const opened = [], own = { openExternal: (url) => opened.push(url) }
  page.orca.shell = own
  // As a scene does: replace it, then put back what it read.
  const { openExternal } = page.orca.shell
  page.orca.shell.openExternal = openExternal
  page.orca.shell.openExternal('https://a.test/2')
  assert.deepEqual(opened, ['https://a.test/2'])
  assert.deepEqual(JSON.parse(kept['trace.sent']), [
    { name: 'storage "draft:s:1:one"', key: 'draft:s:1:one', value: '"text"' }, { name: 'storage "draft:s:1:one"', key: 'draft:s:1:one', value: 'deleted' }, 'settings "cursorLevel" "calm"',
    'open "https://a.test/1"', 'open "/tmp/verdict-play-<id>/verdict-refresh-<id>/refresh-worker/a"', 'open "https://a.test/2"', 'open "https://a.test/2"'
  ])
})

test("the page's timers and frames come in the order of its own clock, which only the scene moves", async () => {
  const { page } = await recorded()
  const ran = [], note = (what) => () => ran.push(`${what} ${Math.round(page.performance.now())}`)
  page.setTimeout(note('late'), 60)
  page.setTimeout(note('early'), 10.2)
  page.clearTimeout(page.setTimeout(note('cleared'), 20))
  page.requestAnimationFrame(note('frame'))
  await new Promise((r) => setTimeout(r, 80))
  assert.deepEqual(ran, [])
  await page.__trace.pass(50)
  assert.deepEqual(ran, ['early 11', 'frame 17'])
  await page.__trace.during(new Promise((r) => page.setTimeout(r, 30)))
  assert.deepEqual(ran, ['early 11', 'frame 17', 'late 60'])
  // A scene that keeps the page busy.
  for (const end = page.performance.now() + 1700; page.performance.now() < end;);
})

test('frames at the end of a wait do not depend on floating-point rounding', async () => {
  for (const ms of [100 - 1e-8, 100 + 1e-8]) {
    const { page } = await recorded()
    const drawn = [], next = (at) => { drawn.push(Math.round(at)); page.requestAnimationFrame(next) }
    page.requestAnimationFrame(next)
    await page.__trace.pass(ms)
    assert.deepEqual(drawn, [17, 33, 50, 67, 83, 100])
  }
})

test('the page clock waits for a late message before the next virtual frame', async () => {
  class MessageChannel {
    port1 = { addEventListener: (_, fn) => { this.heard = fn } }
    port2 = { addEventListener() {}, postMessage: (delay) => {
      const deliver = () => { this.port1.onmessage(); this.heard?.() }
      delay ? setTimeout(deliver, delay) : setImmediate(deliver)
    } }
  }
  const { page } = await recorded({ MessageChannel })
  const channel = new page.MessageChannel(), ran = []
  channel.port1.onmessage = () => ran.push(['message', page.performance.now()])
  channel.port2.postMessage(150)
  page.requestAnimationFrame(() => ran.push(['frame', Math.round(page.performance.now())]))
  await page.__trace.pass(20)
  assert.deepEqual(ran, [['message', 0], ['frame', 17]])
})

test('a text is heard when another takes its place two frames later, at whatever time that is, and not when one frame later', async () => {
  const heard = async (frames, wait) => {
    let tell
    const { page } = await recorded({ MutationObserver: class { constructor(fn) { tell = fn } observe() {} } }), region = { nodeType: 1, closest: () => region, getAttribute: () => 'polite', checkVisibility: () => true }
    const say = (textContent) => tell([{ target: region, addedNodes: [{ textContent, isConnected: false }], type: 'childList' }])
    await page.__trace.pass(wait)
    const after = (n) => page.requestAnimationFrame(() => (n ? after(n - 1) : say('second')))
    page.requestAnimationFrame(() => { say('first'); after(frames - 1) })
    return (await page.__trace.rest(true, false)).said.join()
  }
  const waits = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 50, 100, 200, 350, 700, 1050]
  assert.deepEqual([...new Set(await Promise.all(waits.map((ms) => heard(2, ms))))], ['first,second'])
  assert.deepEqual([...new Set(await Promise.all(waits.map((ms) => heard(1, ms))))], ['second'])
})

test('the page hears a scroll before its end, and one in a frame at once', async () => {
  const heard = [], box = { dispatchEvent: (e) => heard.push(e.type) }
  const { page, tell } = await recorded()
  assert.deepEqual([tell('scroll', box), tell('scrollend', box)], [false, false])
  await page.__trace.pass(50)
  assert.deepEqual(heard, ['scroll', 'scrollend'])
  // It has heard of the scroll already.
  assert.equal(tell('scrollend', box), true)
  const inner = await recorded({ parent: {} })
  assert.deepEqual([inner.tell('scroll', box), inner.tell('scrollend', box)], [true, true])
})

test('a glide passes the same places on a slow machine, and stops where the page puts the scroll', async () => {
  const play = async (paint, far) => {
    const places = [], heard = []
    class Element {
      at = 0; scrollLeft = 0
      get scrollTop() { return this.at }
      set scrollTop(v) { this.at = v; places.push(Math.round(v)) }
      scrollTo({ top, behavior }) { assert.equal(behavior, 'instant'); this.at = top }
      scrollBy() {} scrollIntoView() {}
      dispatchEvent(e) { heard.push(e.type) }
    }
    const { page, tell } = await recorded({ Element, requestAnimationFrame: paint }), box = new Element()
    box.scrollTo({ top: 36, behavior: 'smooth' }) // 0.1 s
    assert.equal(tell('scrollend', box), false)
    await page.__trace.pass(60)
    assert.deepEqual(heard, ['scroll', 'scroll', 'scroll'])
    await page.__trace.pass(100)
    assert.deepEqual([box.at, heard], [36, ['scroll', 'scroll', 'scroll', 'scroll', 'scroll', 'scroll', 'scrollend']])
    const first = places.splice(0)
    box.scrollTo({ top: 72, behavior: 'smooth' })
    await page.__trace.pass(50)
    box.scrollTop = 5
    await page.__trace.pass(100)
    assert.equal(box.at, 5)
    if (far) {
      heard.length = 0
      box.scrollTo({ top: 10_005, behavior: 'smooth' }) // 1.5 s, the most
      await page.__trace.pass(1400)
      assert.equal(heard.includes('scrollend'), false)
      await page.__trace.pass(200)
      assert.equal(box.at, 10_005)
      assert.equal(heard.at(-1), 'scrollend')
    }
    return first
  }
  const quick = await play((fn) => setImmediate(fn), true)
  assert.deepEqual(quick, [0, 4, 23, 31, 34, 36, 36]) // the places Chrome 158 itself shows
  assert.deepEqual(await play((fn) => setTimeout(fn, 20)), quick)
})

test('a virtual glide delivers its positions and end even if Chrome echoes them late', async () => {
  class Element {
    top = 0; scrollLeft = 0
    get scrollTop() { return this.top }
    set scrollTop(value) { this.top = Math.round(value) }
    scrollTo({ top }) { this.top = top }
    scrollBy() {} scrollIntoView() {}
    dispatchEvent(e) { seen.push([e.type, Math.round(page.performance.now()), this.top]) }
  }
  const { page, tell } = await recorded({ Element })
  const box = new Element(), seen = []
  box.scrollTo({ top: 36, behavior: 'smooth' })
  await page.__trace.pass(117)
  assert.deepEqual(seen, [['scroll', 17, 4], ['scroll', 33, 23], ['scroll', 50, 31], ['scroll', 67, 34], ['scroll', 83, 36], ['scrollend', 117, 36]])
  tell('scroll', box)
  tell('scrollend', box)
  await page.__trace.pass(20)
  assert.equal(seen.length, 6)
  box.scrollTop = 0
  box.scrollTo({ top: 36 })
  tell('scroll', box)
  tell('scrollend', box)
  await page.__trace.pass(20)
  assert.deepEqual(seen.slice(6), [['scroll', 137, 36], ['scrollend', 137, 36]])
  box.scrollTop = 12
  tell('scroll', box)
  await page.__trace.pass(20)
  assert.deepEqual(seen.at(-1), ['scroll', 157, 12])
})

test('a scroll gets its real frames also when a record takes long', async () => {
  let real = 0, paints = 0
  class Element { get scrollTop() { return 0 } set scrollTop(_) {} scrollTo() {} scrollBy() {} scrollIntoView() {} }
  const { page } = await recorded({ Element, performance: { now: () => real }, requestAnimationFrame: (fn) => setImmediate(() => { real += 200; paints++; fn() }) })
  const box = new Element(), seen = []
  page.requestAnimationFrame(function step() {
    seen.push(paints)
    box.scrollTop = seen.length
    if (seen.length < 20) page.requestAnimationFrame(step)
  })
  await page.__trace.pass(500)
  assert.deepEqual(seen.slice(1).map((n, i) => n - seen[i]), Array(19).fill(3))
})

test('Chrome gets two real frames after a change, to find what is under the pointer', async () => {
  let paints = 0
  const { page, change } = await recorded({ requestAnimationFrame: (fn) => setImmediate(() => { paints++; fn() }) }), seen = []
  page.requestAnimationFrame(function step() {
    seen.push(paints)
    change()
    if (seen.length < 8) page.requestAnimationFrame(step)
  })
  await page.__trace.pass(200)
  assert.deepEqual(seen.slice(1).map((n, i) => n - seen[i]), Array(7).fill(2))
})

test("a spinner turns by the page's clock, and stands at its start in a record", async () => {
  const spinner = { playState: 'running', currentTime: 40, effect: { getComputedTiming: () => ({ endTime: Infinity, delay: -300 }) }, pause() { this.playState = 'paused' }, play() { this.playState = 'running' } }
  const { page } = await recorded()
  page.document.getAnimations = () => [spinner]
  await page.__trace.pass(500)
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(Math.round(spinner.currentTime), 540)
  await page.__trace.rest(true, false)
  assert.equal(spinner.currentTime, -300)
  page.__trace.go()
  assert.ok(spinner.currentTime >= 1100 && spinner.playState === 'paused')
})

test('the second press of a double click comes at the time of the first, though each is recorded', async () => {
  const { page } = await recorded(), folder = mkdtempSync(join(tmpdir(), 'verdict-trace-')), presses = []
  try {
    const cdp = await traced(folder, async (method, params) => {
      if (method === 'Input.dispatchMouseEvent' && params.type === 'mousePressed') presses.push(page.Date.now())
      if (method === 'Page.captureScreenshot') return { data: dark }
      if (method === 'Accessibility.getFullAXTree') return { nodes: [{ nodeId: '1', role: { value: 'button' }, name: { value: 'Send' } }] }
      if (method === 'Runtime.evaluate') return { result: { value: await runInNewContext(params.expression, page) } }
    })
    for (const clickCount of [1, 2, 1]) for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, clickCount })
    assert.deepEqual(presses.map((at) => at - presses[0]), [0, 0, 1000])
    assert.equal(JSON.parse(readFileSync(join(folder, 'steps.json'))).length, 6)
  } finally { rmSync(folder, { recursive: true }) }
})

/** The recorder on a page of its own, whose tree is what `shows` says. */
async function played(page, folder, shows, server) {
  const cdp = await traced(folder, async (method, params) => {
    if (method === 'Page.captureScreenshot') return { data: dark }
    if (method === 'Accessibility.getFullAXTree') return { nodes: [{ nodeId: '1', role: { value: 'button' }, name: { value: shows() } }] }
    if (method === 'Runtime.evaluate') return { result: { value: await runInNewContext(params.expression, page) } }
  }, undefined, server)
  return { cdp, steps: () => JSON.parse(readFileSync(join(folder, 'steps.json'))) }
}

test('records of inputs together show each moment as it stands, and move no clock and no motion', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-trace-'))
  try {
    let sweep
    const { page } = await recorded({ document: { readyState: 'complete', timeline: {}, querySelector: () => ({}), querySelectorAll: () => [], getAnimations: () => sweep ? [sweep] : [] } })
    const begin = () => { sweep = { playState: 'running', currentTime: 7, effect: { getComputedTiming: () => ({ endTime: 1000, delay: 0 }) }, finish() { this.playState = 'finished' } } }
    const { cdp, steps } = await played(page, folder, () => `${sweep?.playState} ${Math.round(sweep?.currentTime)}`), at = []
    const press = (type) => cdp('Input.dispatchMouseEvent', { type, clickCount: 1 }).then(() => at.push(page.performance.now()))
    await cdp.together('a double click', async () => {
      begin()
      await press('mousePressed')
      await press('mouseReleased')
      await page.__trace.pass(320)
      await cdp('Page.captureScreenshot')
      await press('mousePressed')
    })
    assert.deepEqual(at.map((x) => x - at[0]), [0, 0, 320])
    assert.deepEqual(steps().map((s) => `${s.step}: ${s.tree}`), ['the wait before a double click: button "undefined NaN"', 'the wait before mousePressed: button "running 0"', 'mouseReleased: button "running 0"',
      'capture: button "running 320"', 'the wait before mousePressed: button "running 320"', 'a double click: button "finished 320"'])
  } finally { rmSync(folder, { recursive: true }) }
})

test('what is sent is compared: also before a reload, but for a scene that begins there, and with every address, those of the play itself by what they are for', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-trace-'))
  const orca = () => ({ plugin: { request() {} }, storage: { set() {}, delete() {} }, settings: { set() {} }, document: { session() {} } })
  try {
    // The page loads anew with what the tab keeps.
    const sentBy = async (begins) => {
      const first = await recorded()
      first.page.orca = orca()
      const { cdp } = await played(first.page, folder, () => 'Send', '127.0.0.1:7123')
      cdp.server('press', '127.0.0.1:7200')
      first.page.orca.plugin.request('open', { url: 'http://127.0.0.1:7123/a http://127.0.0.1:7200/b http://127.0.0.1:7124/c http://127.0.0.1:71234/d http://other127.0.0.1:7123/e\n127.0.0.1:7123/f https://a.test/127.0.0.1:7123.svg http://127.0.0.1:7123@a.test/g' })
      if (begins) await cdp.begins()
      await cdp('Page.reload')
      const { page } = await recorded({ sessionStorage: first.page.sessionStorage })
      const next = await played(page, folder, () => 'Send', '127.0.0.1:7123')
      next.cdp.server('press', '127.0.0.1:7200')
      await next.cdp('Page.captureScreenshot')
      return next.steps()[0].sent
    }
    assert.deepEqual(await sentBy(false), ['open {"url":"http://<site>/a http://<press>/b http://127.0.0.1:7124/c http://127.0.0.1:71234/d http://other127.0.0.1:7123/e\\n<site>/f https://a.test/127.0.0.1:7123.svg http://127.0.0.1:7123@a.test/g"}'])
    assert.deepEqual(await sentBy(true), [])
  } finally { rmSync(folder, { recursive: true }) }
})

test('what shows while the scene holds a request back is recorded', async () => {
  const sent = []
  class Worker { addEventListener() {} terminate() {} postMessage(data) { sent.push(data) } }
  const { page } = await recorded({ Worker }), post = page.Worker.prototype.postMessage
  let shows = 'nothing', send
  page.Worker.prototype.postMessage = function (data) { send = () => post.call(this, data) }
  const worker = new page.Worker('blob:1')
  worker.postMessage('compare')
  page.setTimeout(() => { shows = 'Loading' }, 100)
  assert.equal((await page.__trace.rest(true, false)).restless, undefined)
  assert.deepEqual([shows, sent], ['Loading', []])
  page.__trace.go()
  send()
  assert.deepEqual(sent, ['compare'])
})

test('a record waits from its step on, and says when the page did not come to rest', async () => {
  const { page, change } = await recorded(), { __trace: trace } = page, ran = []
  await trace.pass(700)
  page.setTimeout(() => ran.push('late'), 300)
  assert.equal((await trace.rest(true, false)).restless, undefined)
  assert.deepEqual(ran, ['late'])
  trace.go()
  await trace.pass(700)
  page.setInterval(change, 50)
  assert.equal((await trace.rest(true, false)).restless, true)
})

test('a record says when an answer is still out after 5 s', async () => {
  // Each look at the clock takes 0.1 s.
  let now = 0
  const { page } = await recorded({ performance: { now: () => (now += 100) }, fetch: () => new Promise(() => {}) })
  assert.equal((await page.__trace.rest(true, false)).restless, undefined)
  page.__trace.go()
  page.fetch('/slow')
  assert.equal((await page.__trace.rest(true, false)).restless, true)
})

test('a module that the page imports late comes at the page time it was asked, however long it takes, unless the scene holds it back', async () => {
  assert.equal(told('const { default: m } = await import("../vendor/mermaid/mermaid.js"); out("import(…)")'),
    'const { default: m } = await (globalThis.__trace?.module ?? ((loaded) => loaded))(import("../vendor/mermaid/mermaid.js")); out("import(…)")')
  const folder = mkdtempSync(join(tmpdir(), 'compare-'))
  try {
    const { page } = await recorded(), { cdp } = await played(page, folder), came = []
    const load = (name, loaded) => page.__trace.module(loaded).then(() => came.push(`${name} ${page.performance.now()}`))
    page.setTimeout(() => load('diagram', new Promise((r) => setTimeout(r, 200))), 10)
    page.setTimeout(() => came.push('timer 60'), 60)
    await page.__trace.pass(100)
    assert.deepEqual(came, ['diagram 10', 'timer 60'])
    await cdp('Fetch.enable')
    let letGo
    page.setTimeout(() => load('held', new Promise((r) => (letGo = r))), 10)
    page.setTimeout(() => came.push('timer 160'), 60)
    await page.__trace.pass(100)
    assert.deepEqual(came.slice(2), ['timer 160'])
    // Chrome holds it back in the page after a reload too, so no record waits for it there.
    const { page: next } = await recorded({ sessionStorage: page.sessionStorage })
    next.__trace.module(new Promise(() => {}))
    assert.equal((await next.__trace.rest(true, false)).restless, undefined)
    await cdp('Fetch.disable')
    setTimeout(letGo, 200)
    await page.__trace.pass(100)
    assert.equal(came.length, 4)
  } finally { rmSync(folder, { recursive: true }) }
})

test('a late import that never comes is waited for once, not again at each wait of the scene, and every record says so', async () => {
  // Each look at the clock takes 0.1 s.
  let now = 0
  const { page } = await recorded({ performance: { now: () => (now += 100) } }), { __trace: trace } = page, took = async (job) => { const from = now; await job(); return now - from }
  trace.module(new Promise(() => {}))
  assert.ok(await took(() => trace.pass(100)) >= 5000)
  for (let i = 0; i < 3; i++) assert.ok(await took(() => trace.pass(100)) < 5000)
  for (let i = 0; i < 2; i++) {
    let record
    assert.ok(await took(async () => { record = await trace.rest(true, false) }) < 5000)
    assert.equal(record.restless, true)
    trace.go()
  }
})

test('answers of workers and pictures come in the order they were asked for, whichever is ready first', async () => {
  const later = (ms, fn) => setTimeout(fn, ms), last = (text) => Number(/\d+$/.exec(text))
  class Target {
    #hear = []
    addEventListener(type, fn, first) { this.#hear[first ? 'unshift' : 'push']([type, fn]) }
    dispatchEvent(e) { let on = true; e.stopImmediatePropagation = () => { on = false }; Object.defineProperty(e, 'currentTarget', { value: this }); for (const [type, fn] of this.#hear) if (on && type === e.type) fn(e) }
  }
  // Each takes as long as the number at its end says; no picture comes from an address.
  class Worker extends Target {
    #ended = false
    postMessage(text) { later(last(text), () => this.#ended || this.dispatchEvent({ type: 'message', data: text })) }
    terminate() { this.#ended = true }
  }
  class HTMLImageElement extends Target {
    #src = ''
    #there = false
    get src() { return this.#src }
    set src(url) { this.#src = url; if (url.startsWith('data:')) later(last(url), () => { this.#there = true; this.dispatchEvent({ type: 'load', isTrusted: true }) }) }
    get complete() { return this.#there }
    decode() { return new Promise((r) => { if (this.#src.startsWith('data:')) later(last(this.#src), r) }) }
  }
  const { page } = await recorded({ Worker, HTMLImageElement }), came = []
  const open = (src) => { const img = new page.HTMLImageElement(); img.addEventListener('load', () => came.push(`${src} ${img.complete}`)); img.src = src; return img }
  const ask = (text) => { const worker = new page.Worker('blob:1'); worker.addEventListener('message', ({ data }) => came.push(data)); worker.postMessage(text); return worker }
  page.setTimeout(() => {
    ask('compare 120')
    ask('ended 200').terminate()
    open('data:,60').decode().then(() => came.push('decoded'))
    ask('compare 1')
    open('data:,2')
    open('https://a.test/never').decode()
  }, 10)
  page.setTimeout(() => came.push('timer'), 11)
  assert.equal((await page.__trace.rest(true, false)).restless, undefined, 'a picture that may never come is not waited for')
  assert.deepEqual(came, ['compare 120', 'data:,60 true', 'decoded', 'compare 1', 'data:,2 true', 'timer'])
})

test('an answer that does not come leaves the line at the page time it was asked, and the others still come', async () => {
  // Each look at the clock takes 0.1 s. So an answer comes in a next task, as all that the page waits for here: a real timer can be slower than those 50 s.
  let now = 0
  class Worker {
    #hear = []
    addEventListener(type, fn) { if (type === 'message') this.#hear.push(fn) }
    dispatchEvent(e) { let on = true; e.stopImmediatePropagation = () => { on = false }; for (const fn of this.#hear) if (on) fn(e) }
    postMessage(text) { if (text !== 'never') setImmediate(() => this.dispatchEvent({ data: text })) }
    terminate() {}
  }
  const { page } = await recorded({ Worker, performance: { now: () => (now += 100) } }), came = []
  const ask = (text, then) => { const worker = new page.Worker('blob:1'); worker.addEventListener('message', ({ data }) => { came.push(`${data} ${Math.round(page.performance.now())}`); then?.() }); worker.postMessage(text); return worker }
  let silent
  page.setTimeout(() => { silent = ask('never'); ask('second', () => ask('fourth')); ask('third') }, 10)
  page.setTimeout(() => came.push('timer'), 20)
  assert.equal((await page.__trace.rest(true, false)).restless, true)
  assert.deepEqual(came, ['second 10', 'third 10', 'fourth 10', 'timer'])
  page.__trace.go()
  // It comes after all: once, and nothing is out any more.
  silent.dispatchEvent({ data: 'late' })
  assert.equal((await page.__trace.rest(true, false)).restless, undefined)
  assert.deepEqual(came.slice(4).map((x) => x.split(' ')[0]), ['late'])
})

test("an answer from a worker or from the scene comes at the page time it was asked, however long it takes", async () => {
  // Like the real ones: a script of ours takes a while to run, and each answers 200 ms later. Monaco's names the request in its answer, and says other things in between.
  class Worker {
    #hear = []
    constructor(url) { if (url.startsWith('blob:')) setTimeout(() => this.tell('trace started'), 50) }
    addEventListener(type, fn) { if (type === 'message') this.#hear.push(fn) }
    tell(data) { this.dispatchEvent({ data }) }
    dispatchEvent({ data }) { let on = true; for (const fn of this.#hear) if (on) fn({ data, stopImmediatePropagation: () => { on = false } }) }
    postMessage(data) { if (data.type === 0) this.tell({ type: 3 }), setTimeout(() => this.tell({ type: 1, seq: data.req }), 200); else if (data === 'compare') setTimeout(() => this.tell('done'), 200) }
    terminate() {}
  }
  const { page } = await recorded({ Worker, Blob }), came = [], note = (what) => () => came.push(`${what} ${Math.round(page.performance.now())}`)
  const [ours, monaco] = [new page.Worker(page.URL.createObjectURL(new Blob([''], { type: 'text/javascript' }))), new page.Worker('/editor.worker.js', { type: 'module' })]
  ours.addEventListener('message', ({ data }) => note(data)())
  monaco.addEventListener('message', ({ data }) => data.type === 1 && note('monaco')())
  page.setTimeout(() => ours.postMessage('compare'), 10)
  page.setTimeout(() => monaco.postMessage({ type: 0, req: '1' }), 20)
  page.setTimeout(() => page.__trace.outside(new Promise((r) => setTimeout(r, 200))).then(note('scene')), 30)
  for (const ms of [25, 35]) page.setTimeout(note('timer'), ms)
  assert.equal((await page.__trace.rest(true, false)).restless, undefined)
  assert.deepEqual(came, ['done 10', 'monaco 20', 'timer 25', 'scene 30', 'timer 35'])
  page.__trace.go()
  // One that was ended answers no more.
  ours.postMessage('no answer')
  ours.terminate()
  const began = performance.now()
  await page.__trace.rest(true, false)
  assert.ok(performance.now() - began < 5000)
})
