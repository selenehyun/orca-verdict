import { REVIEW_EXT } from '../build.mjs'
import { assert, test } from 'orca/testing'
import { readFileSync } from 'node:fs'
import { uncaptioned, validateCue, type Cue } from './cue'
import { CueEngine, MIN_HOLD_MS } from './engine'
import { definition, instantFor, nearestFinding, occurrences, pairedLine, quoteOf, refIn, repeatsCard, selKey, DOUBLE_MS, SETTLE_MS, Settle, valueChange, withQuote, type InteractContext, type Selected } from './interact'
import { rulesFor, screenKey, summarize, type ScreenState } from './screen'
import { parseReview, type ReviewFile } from '../format'
import { setLocale } from '../i18n'

setLocale('ko')

const sample = (() => {
  const r = parseReview(readFileSync(new URL(`../../examples/sample${REVIEW_EXT}`, import.meta.url), 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
})()
/** A config change: a constant, a key and a string value change in place. */
const config: ReviewFile = {
  path: 'src/config.ts',
  hunks: [
    {
      header: '@@ -1,5 +1,5 @@',
      lines: [
        { type: 'ctx', oldNo: 1, newNo: 1, text: 'export const config = {' },
        { type: 'del', oldNo: 2, text: '  retries: 3,' },
        { type: 'del', oldNo: 3, text: "  timeout: '10s'," },
        { type: 'add', newNo: 2, text: '  retries: 5,' },
        { type: 'add', newNo: 3, text: "  timeout: '30s'," },
        { type: 'ctx', oldNo: 4, newNo: 4, text: '}' },
        { type: 'del', oldNo: 5, text: 'export const MAX = 3' },
        { type: 'add', newNo: 5, text: 'export const MAX = 4' }
      ]
    }
  ]
}
const files = [...sample.files, config]
const ctx = (level: InteractContext['level'] = 'normal', current = 'post-not-idempotent'): InteractContext => ({ level, files, findings: sample.findings, current })
const code = (path: string, line: number, text: string, extra: Partial<Selected> = {}): Selected => ({ how: 'double', text, where: 'code', path, side: 'new', line, endLine: line, ...extra })
const shape = (cues: Cue[]) => cues.map((c) => `${c.form}@${c.target.kind === 'element' ? c.target.id : c.target.kind === 'lines' ? `${c.target.path.split('/').pop()}:${c.target.line}` : '?'}${c.text ? ` "${c.text}"` : ''}`)

// ---------- the settle rule ----------

test('settle: nothing while the pointer is down or the selection still moves; once SETTLE_MS after the mouse up', () => {
  const s = new Settle()
  const a = code('src/api/retry.ts', 16, 'withRetry')
  s.pointer(true, 0)
  s.change(a, 10)
  s.change({ ...a, text: 'withRetry<T>' }, 80) // still dragging
  assert.equal(s.take(1000), null, 'pointer down: nothing, however long')
  assert.equal(s.dueAt(), null)
  s.pointer(false, 1000)
  assert.equal(s.dueAt(), 1000 + SETTLE_MS)
  assert.equal(s.take(1000 + SETTLE_MS - 1), null, 'not before it settles')
  assert.equal(s.take(1000 + SETTLE_MS)?.text, 'withRetry<T>', 'the final selection, not the ones on the way')
  assert.equal(s.take(2000), null, 'once')
})

test('settle: a change restarts the wait; the same selection again is not new; clearing lets it count again', () => {
  const s = new Settle()
  const a = code('src/api/retry.ts', 16, 'withRetry')
  s.change(a, 0) // keyboard selection: no pointer
  s.change({ ...a, text: 'withRetr' }, 200) // shift+arrow again
  assert.equal(s.take(300), null, 'adjusting: the clock restarted at 200')
  assert.equal(s.take(200 + SETTLE_MS)?.text, 'withRetr')
  s.change({ ...a, text: 'withRetr' }, 600)
  assert.equal(s.take(900), null, 'the same as the last one: replace only if different')
  s.change(null, 1000)
  assert.equal(s.take(2000), null, 'cleared: nothing')
  s.change({ ...a, text: 'withRetr' }, 2000)
  assert.equal(s.take(2000 + SETTLE_MS)?.text, 'withRetr', 'selected again after clearing: it counts')
})

test('settle: one double-click is one answer, even with the presses 320 ms apart', () => {
  const s = new Settle()
  const word = code('src/api/retry.ts', 16, 'withRetry')
  s.pointer(true, 0)
  s.change({ ...word, how: 'click' }, 0) // the first press puts the caret on the word
  s.pointer(false, 60)
  assert.equal(s.dueAt(), 60 + DOUBLE_MS, 'a click waits for a possible second press')
  assert.equal(s.take(60 + SETTLE_MS + 10), null, 'not yet a click: it may be a double-click')
  s.pointer(true, 380) // the second press
  s.change({ ...word, how: 'double' }, 380)
  s.pointer(false, 440)
  assert.equal(s.take(440 + SETTLE_MS)?.how, 'double', 'one answer, for the double-click')
  assert.equal(s.take(2000), null)
  // A lone click still counts, after the double-click interval.
  s.change({ ...word, text: 'retries', how: 'click' }, 3000)
  assert.equal(s.take(3000 + DOUBLE_MS)?.how, 'click')
  // A drag or a slow double-click over that word asks for more than the click did, so it counts too, once.
  s.change({ ...word, text: 'retries', how: 'drag' }, 4000)
  assert.equal(s.take(4000 + SETTLE_MS)?.how, 'drag')
  s.change({ ...word, text: 'retries', how: 'click' }, 5000)
  assert.equal(s.take(5000 + DOUBLE_MS), null, 'a click after it says nothing new')
  // That click closed the explanation: the same drag brings it back, also before the click has settled.
  s.change({ ...word, text: 'retries', how: 'drag' }, 6000)
  assert.equal(s.take(6000 + SETTLE_MS)?.how, 'drag')
  assert.equal(s.take(7000), null, 'once')
  s.change({ ...word, text: 'retries', how: 'click' }, 8000)
  s.change({ ...word, text: 'retries', how: 'drag' }, 8100)
  assert.equal(s.take(8100 + SETTLE_MS)?.how, 'drag')
})

// ---------- reading the diff ----------

test('occurrences and definition come from the hunks: whole words only, the declaration first on the new side', () => {
  const uses = occurrences(files, 'withRetry', 'new')
  assert.deepEqual(uses.map((u) => `${u.path.split('/').pop()}:${u.line}:${u.col}`), ['retry.ts:16:23', 'client.ts:2:10', 'client.ts:8:23', 'client.ts:20:23', 'index.ts:2:10'])
  assert.deepEqual(occurrences(files, 'retries', 'new').map((u) => u.line), [2, 18, 21, 26, 27, 2], 'whole words (retries?: and retries: count), in file order')
  assert.equal(occurrences(files, 'a b', 'new').length, 0, 'not an identifier: nothing')
  assert.deepEqual(definition(files, 'withRetry'), { path: 'src/api/retry.ts', side: 'new', line: 16, col: 23, len: 9 })
  assert.equal(definition(files, 'sleep')?.line, 7, 'a const holding an arrow function')
  const block: ReviewFile = { path: 'x.ts', hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'add', newNo: 1, text: '  if (ready) {' }] }] }
  assert.equal(definition([block], 'if'), undefined, 'a block is not a method')
  const cs = (text: string): ReviewFile[] => [{ path: 'x.cs', hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'add', newNo: 1, text }] }] }]
  for (const w of ['foreach', 'using', 'lock', 'fixed', 'elif']) assert.equal(definition(cs(`  ${w} (x) {`), w), undefined, w)
  for (const text of ['const lock = 1', '  async lock(key: string) {']) assert.equal(definition(cs(text), 'lock')?.line, 1, 'a name that is declared')
  for (const path of ['x.ps1', 'x.cpp']) assert.equal(definition([{ ...cs('  foreach (x) {')[0], path }], 'foreach'), undefined, path)
  const ts = (text: string): ReviewFile[] => [{ ...cs(text)[0], path: 'x.ts' }]
  for (const w of ['lock', 'using', 'fixed', 'synchronized', 'with', 'until', 'foreach']) assert.equal(definition(ts(`  ${w}(key: string) {`), w)?.line, 1, `a method named ${w}`)
  assert.equal(definition(files, 'baseUrl'), undefined, 'a constructor parameter is not found: no guess')
})

test('paired lines: the i-th removed line of a change block with its i-th added line', () => {
  assert.deepEqual(pairedLine(config, 'new', 3), { line: 3, text: "  timeout: '10s'," })
  assert.deepEqual(pairedLine(config, 'old', 5), { line: 5, text: 'export const MAX = 4' })
  assert.equal(pairedLine(config, 'new', 4), undefined, 'context has no pair')
})

test('old ↔ new value: a literal in place, a config key, nothing for an unchanged or reshaped line', () => {
  assert.deepEqual(valueChange('5', '  retries: 5,', '  retries: 3,'), { was: '3', now: '5' })
  assert.deepEqual(valueChange('retries', '  retries: 5,', '  retries: 3,'), { key: 'retries', was: '3', now: '5' })
  assert.deepEqual(valueChange("'30s'", "  timeout: '30s',", "  timeout: '10s',"), { was: "'10s'", now: "'30s'" })
  assert.deepEqual(valueChange('MAX', 'export const MAX = 4', 'export const MAX = 3'), { key: 'MAX', was: '3', now: '4' })
  assert.deepEqual(valueChange('*', 'n *= 2', 'n *= 3'), { key: '*', was: '3', now: '2' }, 'a regex character as the key')
  assert.deepEqual(valueChange('3', 'f(3, 3)', 'f(3, 9)', 6), { was: '9', now: '3' }, 'the second of two equal values, the one picked')
  assert.equal(valueChange('3', 'f(3, 3)', 'f(3, 9)', 3), undefined, 'the first did not change')
  assert.equal(valueChange('5', '  retries: 5,', '  retries: 5,'), undefined, 'same value')
  assert.equal(valueChange('fetch', 'const res = await withRetry(() => fetch(x))', 'const res = await fetch(x)'), undefined, 'not a value')
})

test('file:line in text resolves to a file of this review (by suffix), with a range', () => {
  assert.deepEqual(refIn('see client.ts:20-28 and the rest', files), { path: 'src/api/client.ts', line: 20, endLine: 28 })
  assert.deepEqual(refIn('`src/api/retry.ts:10`', files), { path: 'src/api/retry.ts', line: 10, endLine: 10 })
  assert.equal(refIn('other.ts:3', files), undefined)
  const odd = ['app/[id]/page.tsx', 'docs/my notes.md', 'src/결제.ts'].map((path) => ({ ...config, path }))
  assert.equal(refIn('see app/[id]/page.tsx:3', odd)?.path, 'app/[id]/page.tsx')
  assert.equal(refIn('see my notes.md:3', odd)?.path, 'docs/my notes.md')
  assert.equal(refIn('(결제.ts:3)', odd)?.path, 'src/결제.ts')
  assert.equal(refIn('./src/결제.ts:3', odd)?.path, 'src/결제.ts')
  assert.equal(refIn('`other notes.md:3`', [{ ...config, path: 'docs/notes.md' }]), undefined, 'a quoted path with a space is another file')
  assert.equal(refIn('`npx vitest src/api/client.ts:3`', files)?.path, 'src/api/client.ts', 'a command')
  assert.equal(refIn('`docs/my src/api/client.ts:3`', files), undefined, 'a folder with a space')
  assert.equal(refIn('`docs/my notes.md:3`', odd)?.path, 'docs/my notes.md')
  assert.equal(refIn('`x` in src/결제.ts:3', odd)?.path, 'src/결제.ts', 'after a closed quote')
  const two = ['src/client.ts', 'other/client.ts', 'other/deep/x.ts'].map((path) => ({ ...config, path }))
  assert.equal(refIn('other\\client.ts:4', two)?.path, 'other/client.ts', 'as Windows writes it')
  assert.equal(refIn('.\\deep\\x.ts:4', two)?.path, 'other/deep/x.ts')
  assert.equal(refIn('client.ts:4', two), undefined, 'two files: no guess')
  assert.equal(refIn('lib\\client.ts:4', two), undefined)
  assert.equal(refIn('client.ts:4', [...two, { ...config, path: 'client.ts' }])?.path, 'client.ts', 'the exact path first')
  assert.equal(refIn('재결제.ts:3', odd), undefined, 'the end of another name')
  assert.equal(refIn('lib/page.tsx:3', odd), undefined, 'another folder')
})

test('nearest finding: the one whose lines the selection overlaps, else the closest in its file', () => {
  assert.deepEqual(nearestFinding(sample.findings, { path: 'src/api/client.ts', line: 22, endLine: 23 })?.finding.id, 'post-not-idempotent')
  assert.equal(nearestFinding(sample.findings, { path: 'src/api/client.ts', line: 22 })?.overlaps, true)
  const far = nearestFinding(sample.findings, { path: 'src/api/client.ts', line: 4 })
  assert.deepEqual([far?.finding.id, far?.overlaps], ['retry-on-4xx', false])
})

// ---------- the instant answer, per rule ----------

test('rule: an identifier paints its uses and guides to its definition ("사용처 n곳 · 정의로 이동")', () => {
  const r = instantFor(code('src/api/client.ts', 2, 'withRetry'), ctx())
  assert.equal(r.kind, 'symbol')
  assert.equal(r.occurrences.length, 5)
  assert.deepEqual(shape(r.cues), ['scroll-hint@retry.ts:16 "사용처 5곳 · 정의로 이동"'])
  assert.equal(r.cues[0].arrive, 'pointer')
  const onDef = instantFor(code('src/api/retry.ts', 16, 'withRetry'), ctx())
  assert.deepEqual(shape(onDef.cues), ['label@retry.ts:16 "사용처 5곳"'], 'on the definition itself: just the count')
})

test('rule: a changed value shows its old → new from the other side, from either side', () => {
  assert.deepEqual(shape(instantFor(code('src/config.ts', 2, '5'), ctx()).cues), ['label@config.ts:2 "변경 전 3 → 변경 후 5"'])
  assert.deepEqual(shape(instantFor(code('src/config.ts', 2, 'retries'), ctx()).cues), ['label@config.ts:2 "retries: 변경 전 3 → 변경 후 5"'])
  assert.deepEqual(shape(instantFor(code('src/config.ts', 3, "'10s'", { side: 'old' }), ctx()).cues), ["label@config.ts:3 \"변경 전 '10s' → 변경 후 '30s'\""], 'on the old side: still old → new')
  assert.deepEqual(shape(instantFor(code('src/config.ts', 5, '4', { how: 'click' }), ctx()).cues), ['label@config.ts:5 "변경 전 3 → 변경 후 4"'], 'a click on a value is enough')
})

test("rule: a selection on a finding's lines points at that finding's card (the open one, or its closed chip)", () => {
  const sel = code('src/api/client.ts', 22, "method: 'POST',", { how: 'drag', endLine: 23 })
  const open = instantFor(sel, ctx('normal', 'post-not-idempotent'))
  assert.equal(open.kind, 'finding')
  assert.deepEqual(shape(open.cues), ['scroll-hint@card "이 줄을 짚은 지적: POST 재시도에 멱등 키 없음"'])
  assert.equal(open.cues[0].arrive, 'ring')
  const closed = instantFor(sel, ctx('normal', 'no-jitter'))
  assert.deepEqual(shape(closed.cues).map((x) => x.split(' ')[0]), ['scroll-hint@chip.post-not-idempotent'])
})

test('rule: a file:line selected in a card or a step guides to that line', () => {
  const r = instantFor({ how: 'drag', text: 'client.ts:20', where: 'step', findingId: 'post-not-idempotent' }, ctx())
  assert.equal(r.kind, 'ref')
  assert.deepEqual(shape(r.cues), ['scroll-hint@client.ts:20 "언급한 곳: client.ts:20"'])
  assert.equal(r.cues[0].arrive, 'highlight')
  const word = instantFor({ how: 'double', text: 'withRetry', where: 'card', findingId: 'post-not-idempotent' }, ctx())
  assert.equal(word.occurrences.length, 5, 'an identifier in card text paints its uses in the diff too')
  assert.deepEqual(shape(word.cues), ['highlight@retry.ts:16 "사용처 5곳 중 하나"'], 'the marked use says why it is marked')
})

test('quiet paints the uses and says nothing; off does nothing; a click paints only; a copy of the same selection adds nothing', () => {
  const sel = code('src/api/client.ts', 2, 'withRetry')
  const quiet = instantFor(sel, ctx('quiet'))
  assert.deepEqual([quiet.cues.length, quiet.occurrences.length], [0, 5])
  const off = instantFor(sel, ctx('off'))
  assert.deepEqual([off.cues.length, off.occurrences.length], [0, 0])
  const click = instantFor({ ...sel, how: 'click' }, ctx())
  assert.deepEqual([click.cues.length, click.occurrences.length], [0, 5])
  assert.equal(instantFor({ ...sel, how: 'copy' }, ctx(), true).cues.length, 0)
})

test('every instant cue passes the cue validator', () => {
  const sels = [code('src/api/client.ts', 2, 'withRetry'), code('src/config.ts', 2, '5'), code('src/api/client.ts', 22, 'POST', { how: 'drag', endLine: 23 }), { how: 'drag', text: 'client.ts:20', where: 'card', findingId: 'post-not-idempotent' } as Selected]
  sels.push({ how: 'double', text: 'withRetry', where: 'card', findingId: 'post-not-idempotent' }, code('src/api/client.ts', 22, 'POST', { how: 'drag', endLine: 23, side: 'new' }))
  for (const s of sels) {
    const cues = instantFor(s, ctx('active')).cues
    for (const [i, c] of cues.entries()) {
      assert.ok(typeof validateCue(c) !== 'string', JSON.stringify(c))
      // A mark (or a guide landing as one) says why that area.
      assert.equal(uncaptioned(cues, i), null, JSON.stringify(c))
      if (c.form === 'scroll-hint' && c.arrive !== 'pointer') assert.ok(c.text, JSON.stringify(c))
    }
  }
})

// ---------- the engine and the director's turn ----------

test('engine: a settled selection shows at once (no second coalescing); the director label comes after it, not instead', () => {
  let t = 0
  const e = new CueEngine(() => t, 'normal')
  e.changeScreen(true)
  const inst = instantFor(code('src/config.ts', 2, '5'), ctx())
  e.offer(inst.cues, 'rule')
  assert.equal(e.update().cue?.text, '변경 전 3 → 변경 후 5', 'shown at t=0')
  t = 1300
  e.offer([{ id: 'd', form: 'label', target: inst.cues[0].target, text: '이 값이 지적 6의 근거예요', durationMs: 3000, priority: 40 }], 'director', e.screen, 50, true)
  assert.equal(e.update().cue?.text, '변경 전 3 → 변경 후 5', 'the instant answer stays')
  t = 4100
  assert.equal(e.update().cue?.text, '이 값이 지적 6의 근거예요', 'then the meaning, without waiting for the speak budget')
  // An automatic label just spoke: the answer to a selection still shows (it was asked for), a dwell label would not.
  e.offer([{ id: 'auto', form: 'label', target: inst.cues[0].target, text: '자동 안내', durationMs: 1000, priority: 40 }], 'rule')
  t += 10_000
  e.update()
  e.changeScreen(true)
  e.offer(instantFor(code('src/config.ts', 2, 'retries'), ctx()).cues, 'rule')
  t += 2000
  assert.equal(e.update().cue?.text, 'retries: 변경 전 3 → 변경 후 5', 'not dropped by the speak budget')
  // A plan for a selection the person has since replaced is dropped.
  e.changeScreen(true)
  const stale = e.screen - 1
  e.offer([{ id: 'late', form: 'label', target: inst.cues[0].target, text: '늦은 답', durationMs: 3000, priority: 40 }], 'director', stale, 4000, true)
  t = 4100 + MIN_HOLD_MS + 4000
  assert.notEqual(e.update().cue?.text, '늦은 답')
})

test('the director gets the selection, its place, the nearest finding and what was already shown; each selection is its own key', () => {
  const sel = code('src/config.ts', 2, '5')
  const s: ScreenState = {
    event: { kind: 'select', sel, near: { id: 'magic-retries', overlaps: false }, shown: '변경 전 3 → 변경 후 5' },
    level: 'normal',
    visible: [],
    recent: [],
    progress: { decided: 0, total: 7, blockingLeft: 1 },
    anchors: []
  }
  const text = summarize(s)
  assert.match(text, /event: double-clicked "5" in src\/config.ts L2/)
  assert.match(text, /selection: double in code at src\/config.ts L2: "5"/)
  assert.match(text, /nearest finding: magic-retries\n/)
  assert.match(text, /already shown by the app: 변경 전 3 → 변경 후 5/)
  const other = { ...s, event: { ...s.event, sel: { ...sel, text: 'retries' } } } as ScreenState
  assert.notEqual(screenKey(s), screenKey(other))
})

// ---------- offline replay: the PR 5108 trace, before and after ----------

type Step = { at: number; do: 'down' | 'up' | 'sel' | 'copy' | 'rest'; sel?: Selected; target?: string }
const fx = JSON.parse(readFileSync(new URL('../fixtures/interact-pr5108.json', import.meta.url), 'utf8')) as { files: ReviewFile[]; findings: InteractContext['findings']; trace: Step[] }
type Seen = { at: number; what: string; afterUpMs: number }

/** Before: the cursor heard a click (ends hints) and where the pointer rested; selections and copies were not signals. */
function before(level: InteractContext['level']): Seen[] {
  const out: Seen[] = []
  let up = 0
  for (const s of fx.trace) {
    if (s.do === 'up') up = s.at
    if (s.do !== 'rest') continue
    const cues = rulesFor({ kind: 'rest', target: s.target! }, { level, finding: { id: 'director-hung-turn', file: fx.files[0].path, line: 430 } })
    if (cues.length) out.push({ at: s.at, what: shape(cues).join(' '), afterUpMs: s.at - up })
  }
  return out
}
/** After: the same raw input through the settle rule, the instant answer and the engine, on a 10 ms clock. */
function after(level: InteractContext['level']): { seen: Seen[]; events: number } {
  let t = 0
  const engine = new CueEngine(() => t, level)
  const settle = new Settle()
  const c: InteractContext = { level, files: fx.files, findings: fx.findings, current: 'director-hung-turn' }
  const seen: Seen[] = []
  let up = 0
  let last: Selected | null = null
  let lastKey = ''
  let events = 0
  const answer = (sel: Selected) => {
    events++
    const again = sel.how === 'copy' && selKey(sel) === lastKey
    lastKey = selKey(sel)
    const r = instantFor(sel, c, again)
    if (!again) engine.changeScreen(true)
    if (r.cues.length) engine.offer(r.cues, 'rule')
    const cue = engine.update().cue
    const what = [r.occurrences.length ? `uses×${r.occurrences.length}` : '', cue ? shape([cue])[0] : ''].filter(Boolean).join(' ')
    if (what) seen.push({ at: t, what, afterUpMs: sel.how === 'copy' ? 0 : t - up }) // a copy answers at once, no mouse up
  }
  const steps = [...fx.trace]
  for (t = 0; t <= 22_000; t += 10) {
    while (steps.length && steps[0].at <= t) {
      const s = steps.shift()!
      if (s.do === 'down' || s.do === 'up') settle.pointer(s.do === 'down', t)
      if (s.do === 'up') up = t
      if (s.do === 'down') engine.user('click')
      if (s.do === 'sel') settle.change((last = s.sel!), t)
      if (s.do === 'copy' && last) answer({ ...last, how: 'copy' })
    }
    const sel = settle.take(t)
    if (sel) answer(sel)
    engine.update()
  }
  return { seen, events }
}

test('replay of the PR 5108 trace: before, selections, clicks and copies got nothing; after, each settled one is answered at once', () => {
  assert.deepEqual(before('normal'), [], 'before: resting on code lines says nothing, and nothing else was heard')
  assert.deepEqual(before('active'), [])
  const { seen, events } = after('normal')
  // Seven raw selection changes and a copy; the drag adjusted under a second press counts once (as its final text).
  assert.equal(events, 6)
  assert.deepEqual(seen.map((s) => s.what), [
    'scroll-hint@card "이 줄을 짚은 지적: 멈춘 CLI 턴이 끊기지 않음"',
    'uses×2 scroll-hint@director.ts:44 "사용처 2곳 · 정의로 이동"',
    'uses×2 scroll-hint@director.ts:44 "사용처 2곳 · 정의로 이동"', // the copy: nothing new is said; the guide it was showing stays
    'uses×2', // a click: painted only
    'scroll-hint@director.ts:430 "언급한 곳: director.ts:430"'
  ])
  for (const s of seen.filter((x) => x.what.includes('@'))) assert.ok(s.afterUpMs <= SETTLE_MS + 10, `${s.what}: ${s.afterUpMs} ms after mouse up`)
  const quiet = after('quiet')
  assert.ok(quiet.seen.every((s) => /^uses×\d+$/.test(s.what)), 'quiet: uses painted, no cue: ' + JSON.stringify(quiet.seen))
})

test('the ask box quotes a multi-line selection with its line breaks, the common indent removed, and where it is', () => {
  const sel: Selected = { how: 'drag', text: 'fetch(this.baseUrl + path, {\n          method: \'POST\',\n          body: JSON.stringify(body)\n', where: 'code', path: 'src/api/client.ts', side: 'new', line: 22, endLine: 24 }
  const q = quoteOf(sel)
  assert.equal(q.text, "fetch(this.baseUrl + path, {\nmethod: 'POST',\nbody: JSON.stringify(body)")
  assert.equal(q.where, 'src/api/client.ts:22-24') // the whole path: another folder may hold a client.ts too
  assert.deepEqual(quoteOf({ ...sel, side: 'old' }).origin, { path: 'src/api/client.ts', ref: 'base', line: 22, endLine: 24 })
  assert.equal(withQuote('왜 POST만?', q), "왜 POST만?\n\nsrc/api/client.ts:22-24\n```\nfetch(this.baseUrl + path, {\nmethod: 'POST',\nbody: JSON.stringify(body)\n```")
  assert.equal(withQuote('', { text: 'x' }), '```\nx\n```')
  assert.equal(quoteOf({ ...sel, text: 'a'.repeat(2000) }).text.length, 1200)
  assert.equal(quoteOf({ how: 'drag', text: '  card words ', where: 'card' }).where, undefined)
})

test('a label that repeats the visible card is caught; one that adds something is not', () => {
  const card = ['POST is retried without an idempotency key', 'POST를 재시도하면 같은 주문이 두 번 생기지 않나요? 멱등 키를 붙이거나 POST는 재시도하지 않아야 할 것 같아요.']
  // The rule's own label over the card: the title, cut short.
  assert.ok(repeatsCard('이 줄을 짚은 지적: POST is retried without an id…', card))
  // The director paraphrasing the claim.
  assert.ok(repeatsCard('POST를 재시도하면 같은 주문이 두 번 생겨요', card))
  assert.ok(repeatsCard('Post is retried, without an idempotency key!', card))
  // A walkthrough step's label (its counter stripped) over the step card that says the same.
  assert.ok(repeatsCard('POST를 재시도하면 같은 주문이 두 번 생기지 않나요?', card))
  // New information: where to look, a value, a count.
  assert.ok(!repeatsCard('재시도 횟수는 retry.ts:21에서 정해져요', card))
  assert.ok(!repeatsCard('3 → 5', card))
  assert.ok(!repeatsCard('이 diff에서 4번 쓰여요', card))
  assert.ok(!repeatsCard('anything', []))
})
