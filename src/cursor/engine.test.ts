import { assert, test } from 'orca/testing'
import { PRIORITY, type Cue } from './cue'
import { ARRIVE_MS, AWAY_MS, AWAY_PX, COALESCE_MS, CueEngine, DETAIL_MS, MIN_HOLD_MS, NAV_MS, POLICY, PR_GAP_MS, RESPONSE_GAP_MS, SAY_MS, readMs, type DropReason } from './engine'
import type { Level } from './screen'

function setup(level: Level = 'quiet') {
  let t = 1_000_000
  const drops: string[] = []
  const e = new CueEngine(() => t, level, (c, why: DropReason) => drops.push(`${c.id}:${why}`))
  // Most tests are about what plays, not burst coalescing: each offer lets its burst settle first.
  const offer = e.offer.bind(e)
  e.offer = (...args) => {
    const b = offer(...args)
    t += COALESCE_MS
    return b
  }
  return {
    e,
    drops,
    at: (ms: number) => ((t += ms), e.update()),
    now: () => e.update(),
    get t() {
      return t
    }
  }
}
let n = 0
const cue = (form: Cue['form'], priority: number, extra: Partial<Cue> = {}): Cue => ({
  id: `${form}${++n}`,
  form,
  target: form === 'scroll-hint' ? { kind: 'viewport', edge: 'bottom' } : { kind: 'element', id: 'card' },
  priority,
  ...(form === 'label' ? { text: `text ${n}` } : {}),
  ...extra
})

test('a plan plays in order, each for its duration, then nothing is left', () => {
  const s = setup('active')
  s.e.offer([cue('pointer', 10, { id: 'p', durationMs: 1500 }), cue('label', 10, { id: 'l', durationMs: 2000 })], 'rule')
  assert.equal(s.now().cue?.id, 'p')
  assert.equal(s.at(1499).cue?.id, 'p')
  const r = s.at(1)
  assert.equal(r.cue?.id, 'l')
  assert.deepEqual(r.ended.map((x) => `${x.cue.id}:${x.reason}`), ['p:done'])
  assert.equal(s.at(2000).cue, null)
  assert.equal(s.e.nextWakeAt(), null)
})

test('higher priority interrupts once the playing cue had its hold; equal priority waits its turn', () => {
  const s = setup('active')
  s.e.offer([cue('label', 30, { id: 'rest', durationMs: 2500 })], 'director')
  s.now()
  s.e.offer([cue('label', 30, { id: 'same', durationMs: 1000 })], 'director')
  assert.equal(s.at(100).cue?.id, 'rest')
  s.e.offer([cue('scroll-hint', 60, { id: 'off', until: 'scroll' })], 'rule')
  assert.equal(s.now().cue?.id, 'rest') // 700 ms in: still readable
  const r = s.at(MIN_HOLD_MS - 700)
  assert.equal(r.cue?.id, 'off')
  assert.deepEqual(r.ended.map((x) => `${x.cue.id}:${x.reason}`), ['rest:preempted'])
})

test('hold: a cue stays at least MIN_HOLD_MS, a label long enough to read, unless the person acts', () => {
  const s = setup('active')
  s.e.offer([cue('ring', 10, { id: 'a', durationMs: 300 })], 'rule')
  assert.equal(s.now().cue?.id, 'a')
  assert.equal(s.at(MIN_HOLD_MS - 1).cue?.id, 'a')
  assert.equal(s.at(1).cue, null)
  const text = '근거 줄은 여기예요. 맞으면 A, 아니면 D'
  assert.equal(readMs(text), 250 + 60 * [...text].length)
  assert.equal(readMs('x'.repeat(200)), 4000) // capped
  s.at(10_000)
  s.e.offer([cue('label', 40, { id: 'l', text, durationMs: 500 })], 'rule')
  assert.equal(s.now().cue?.id, 'l')
  assert.equal(s.at(readMs(text) - 1).cue?.id, 'l')
  assert.equal(s.at(1).cue, null)
  // The person acting ends it at once.
  s.at(10_000)
  s.e.offer([cue('label', 40, { id: 'l2', text: '다른 말', durationMs: 4000 })], 'rule')
  s.now()
  s.e.user('key')
  assert.equal(s.at(1).cue, null)
})

test('the next automatic cue waits one gap after the last start: the level sets it, a response to the person is quicker', () => {
  for (const level of ['quiet', 'normal', 'active'] as const) {
    const s = setup(level)
    s.e.changeScreen() // the person brought a screen: its first cue may follow quickly
    s.e.offer([cue('ring', 10, { id: 'a', durationMs: 300 })], 'rule')
    assert.equal(s.now().cue?.id, 'a', level)
    const started = s.t
    s.e.offer([cue('ring', 10, { id: 'b', durationMs: 300 })], 'rule') // another event, same screen
    const due = started + Math.max(POLICY[level].moveGapMs, MIN_HOLD_MS)
    assert.notEqual(s.at(due - 1 - s.t).cue?.id, 'b', level)
    assert.equal(s.e.nextWakeAt(), due, level)
    assert.equal(s.at(1).cue?.id, 'b', level)
    // A new screen: its first cue only waits RESPONSE_GAP_MS after the last start.
    s.e.changeScreen()
    s.at(COALESCE_MS)
    s.e.offer([cue('ring', 10, { id: 'c' })], 'rule')
    assert.equal(s.now().cue?.id, 'c', `${level}: response`)
    assert.ok(RESPONSE_GAP_MS < POLICY[level].moveGapMs)
  }
})

test('rate limits follow the level: quiet lets one label through per 45 s, active per 6 s', () => {
  for (const level of ['quiet', 'normal', 'active'] as const) {
    const s = setup(level)
    s.e.offer([cue('label', 40, { id: 'one', durationMs: 1000 })], 'rule')
    assert.equal(s.now().cue?.id, 'one')
    s.at(MIN_HOLD_MS)
    s.e.offer([cue('label', 40, { id: 'two', durationMs: 1000 })], 'rule')
    assert.equal(s.at(POLICY[level].moveGapMs).cue, null, `${level}: second label inside the gap`)
    assert.ok(s.drops.includes('two:rate'))
    s.at(POLICY[level].speakGapMs)
    s.e.offer([cue('label', 40, { id: 'three', durationMs: 1000 })], 'rule')
    assert.equal(s.now().cue?.id, 'three', `${level}: after the gap`)
  }
})

test('idle, scroll-hint and automatic moves wait their gap; the tutorial and the walkthrough do not', () => {
  const s = setup('quiet')
  s.e.offer([cue('pointer', 10, { id: 'm1', durationMs: 300 })], 'rule')
  s.now()
  s.e.offer([cue('scroll-hint', 60, { id: 'sh', until: 'scroll' })], 'rule')
  assert.equal(s.at(MIN_HOLD_MS).cue, null) // m1 is over; sh waits out the quiet gap
  assert.equal(s.at(POLICY.quiet.moveGapMs).cue?.id, 'sh')
  s.e.user('scroll')
  s.e.offer([cue('label', 80, { id: 't1', durationMs: 500 }), cue('label', 80, { id: 't2', durationMs: 500 })], 'tutorial')
  assert.equal(s.now().cue?.id, 't1') // the tutorial is the person's: no hold before it, no gap
  assert.equal(s.at(500).cue?.id, 't2')
  s.e.offer([cue('pointer', 70, { id: 'w' })], 'walk')
  assert.equal(s.at(100).cue?.id, 't2') // the tutorial outranks the walkthrough
  assert.equal(s.at(100).cue?.id, 'w')
})

test('later cues of one plan ride along with the first (a highlight then its label)', () => {
  const s = setup('quiet')
  s.e.offer([cue('highlight', 40, { id: 'h', durationMs: 1400 }), cue('label', 40, { id: 'l', durationMs: 4000 })], 'rule')
  assert.equal(s.now().cue?.id, 'h')
  assert.equal(s.at(1400).cue?.id, 'l')
})

test('the same words for the same target are never said twice in a session', () => {
  const s = setup('active')
  const said = (id: string) => cue('label', 40, { id, text: '근거 줄은 여기예요', durationMs: 500 })
  s.e.offer([said('x')], 'rule')
  s.now()
  s.at(10_000)
  s.e.offer([said('y')], 'director')
  assert.equal(s.now().cue, null)
  assert.ok(s.drops.includes('y:repeat'))
  // The tutorial may repeat itself (a replay).
  s.e.offer([{ ...said('t'), priority: 80 }], 'tutorial')
  assert.equal(s.now().cue?.id, 't')
})

test('the answer to a selection wins over a playing walkthrough or tutorial label at once, which then comes back', () => {
  for (const source of ['walk', 'tutorial'] as const) {
    const s = setup('active')
    const step = cue('label', source === 'walk' ? 70 : 80, { id: 'step', text: '1/6 · 주장', until: 'key', durationMs: 7000 })
    s.e.offer([step], source)
    assert.equal(s.now().cue?.id, 'step')
    s.at(2000)
    // The person double-clicks code: a settled selection is a new screen, its answer outranks the step.
    s.e.changeScreen(true)
    s.e.offer([cue('label', 90, { id: 'uses', text: '이 diff에서 3번 쓰여요', durationMs: 3000 })], 'rule')
    const r = s.now()
    assert.equal(r.cue?.id, 'uses')
    assert.deepEqual(r.ended, [], 'the step is paused, not ended')
    // After the answer: the step again, for the time it had left (7000 - 2300), though its words were said before.
    assert.equal(s.at(3000).cue?.id, 'step')
    assert.equal(s.at(4699).cue?.id, 'step')
    assert.ok(!s.drops.includes('step:repeat'))
    assert.deepEqual(s.at(1).ended.map((x) => `${x.cue.id}:${x.reason}`), ['step:done'])
  }
})

test('a walkthrough highlight interrupted by an answer is not replayed; a step waiting on a key comes back without a clock', () => {
  const s = setup('active')
  const lines = { kind: 'lines', path: 'a.ts', side: 'new', line: 3, endLine: 5 } as const
  s.e.offer([cue('pointer', 70, { id: 'p', target: lines, durationMs: 600 }), cue('highlight', 70, { id: 'hl', target: lines, durationMs: 1000 }), cue('label', 70, { id: 'say', target: lines, text: '1/3 · 여기', until: 'key' })], 'walk')
  assert.equal(s.now().cue?.id, 'p')
  assert.equal(s.at(700).cue?.id, 'hl')
  // The person double-clicks inside the highlighted lines while it sweeps.
  s.at(300)
  s.e.changeScreen(true)
  s.e.offer([cue('label', 90, { id: 'uses', target: { ...lines, line: 4, endLine: 4 }, text: '사용처 5곳', durationMs: 3000 })], 'rule')
  const r = s.now()
  assert.equal(r.cue?.id, 'uses')
  assert.deepEqual(r.ended.map((x) => `${x.cue.id}:${x.reason}`), ['hl:preempted'], 'the sweep already played: it ends, it does not restart')
  // A click (the start of the next gesture) does not end the answer; the step's label follows it, the highlight never again.
  s.e.user('click')
  assert.equal(s.now().cue?.id, 'uses')
  assert.equal(s.at(3000).cue?.id, 'say')
  assert.equal(s.e.nextWakeAt(), null, 'until a key')
  s.e.changeScreen(true)
  s.e.offer([cue('label', 90, { id: 'again', text: '3 → 5', durationMs: 2000 })], 'rule')
  assert.equal(s.now().cue?.id, 'again')
  assert.equal(s.at(2000).cue?.id, 'say', 'back, still waiting on its key')
  assert.equal(s.e.nextWakeAt(), null)
})

test('typing hides the cursor and drops what waits; the tutorial only pauses', () => {
  const s = setup('active')
  s.e.offer([cue('label', 40, { id: 'hint', durationMs: 4000 }), cue('pointer', 40, { id: 'after' })], 'rule')
  s.now()
  s.e.setTyping(true)
  const r = s.now()
  assert.equal(r.cue, null)
  assert.equal(r.hidden, true)
  assert.deepEqual(r.ended.map((x) => `${x.cue.id}:${x.reason}`), ['hint:typing'])
  assert.ok(s.drops.includes('after:typing'))
  s.e.offer([cue('ring', 10, { id: 'late' })], 'director')
  assert.equal(s.at(MIN_HOLD_MS).cue, null)
  assert.ok(s.drops.includes('late:typing'))
  assert.equal(s.e.budget().speak, false)
  s.e.offer([cue('label', 80, { id: 'tut', until: 'decision', durationMs: 0 })], 'tutorial')
  const t = s.now()
  assert.equal(t.cue?.id, 'tut')
  assert.equal(t.hidden, false)
  s.e.setTyping(false)
  assert.equal(s.now().hidden, false)
})

test('a screen change makes older cues stale; a late plan for the old screen is dropped', () => {
  const s = setup('active')
  const screen = s.e.screen
  s.e.offer([cue('pointer', 10, { id: 'p', durationMs: 900 }), cue('label', 10, { id: 'l' })], 'rule')
  s.now()
  s.e.changeScreen()
  const r = s.now()
  assert.equal(r.cue, null)
  assert.deepEqual(r.ended.map((x) => `${x.cue.id}:${x.reason}`), ['p:stale'])
  assert.ok(s.drops.includes('l:stale'))
  s.e.offer([cue('ring', 10, { id: 'old' })], 'director', screen)
  assert.equal(s.now().cue, null)
  assert.ok(s.drops.includes('old:stale'))
})

test('a director plan that opens with the same thing keeps the rule cue on screen and takes its words', () => {
  const s = setup('quiet')
  const screen = s.e.changeScreen()
  const lines = { kind: 'lines', path: 'a.ts', side: 'new', line: 10, endLine: 12 } as const
  s.e.offer([cue('highlight', 40, { id: 'rule-h', target: lines, durationMs: 1400 }), cue('label', 40, { id: 'rule-l', durationMs: 4000 })], 'rule')
  const shown = s.now().cue
  assert.equal(shown?.id, 'rule-h')
  // ~1 s later the director answers with a highlight on overlapping lines, then its own words.
  s.e.offer([cue('highlight', 40, { id: 'dir-h', target: { ...lines, line: 11, endLine: 11 }, text: '여기', durationMs: 1200 }), cue('label', 40, { id: 'dir-l', durationMs: 4000 })], 'director', screen)
  const r = s.at(700)
  assert.equal(r.cue, shown) // no hop: the same cue object, its words updated in place
  assert.equal(r.cue?.text, '여기')
  assert.ok(s.drops.includes('rule-l:replaced') && s.drops.includes('dir-h:replaced'))
  assert.equal(s.at(1400 - 1000).cue?.id, 'dir-l') // the rest of the plan follows as its own, the quiet gaps do not bite
})

test('a director plan that differs replaces the rule cue only after its hold', () => {
  const s = setup('quiet')
  const screen = s.e.changeScreen()
  s.e.offer([cue('highlight', 40, { id: 'rule-h', durationMs: 4000 })], 'rule')
  assert.equal(s.now().cue?.id, 'rule-h')
  s.e.offer([cue('pointer', 40, { id: 'dir-p', target: { kind: 'element', id: 'btn.ask' }, durationMs: 1500 })], 'director', screen)
  assert.equal(s.at(MIN_HOLD_MS - 300 - 1).cue?.id, 'rule-h') // offered 300 ms in: still readable
  const r = s.at(1)
  assert.equal(r.cue?.id, 'dir-p')
  assert.deepEqual(r.ended.map((x) => `${x.cue.id}:${x.reason}`), ['rule-h:replaced'])
  // An empty plan leaves the rule cues playing.
  const s2 = setup('quiet')
  s2.e.offer([cue('ring', 10, { id: 'keep', durationMs: 1000 })], 'rule')
  s2.now()
  s2.e.offer([], 'director')
  assert.equal(s2.now().cue?.id, 'keep')
})

test('a plan asked before the person last acted is dropped: they moved on', () => {
  const s = setup('active')
  const asked = s.t
  s.at(500)
  s.e.user('key')
  s.e.offer([cue('pointer', 40, { id: 'late' })], 'director', s.e.screen, asked)
  assert.equal(s.now().cue, null)
  assert.ok(s.drops.includes('late:stale'))
  s.e.offer([cue('pointer', 40, { id: 'fresh' })], 'director', s.e.screen, s.t)
  assert.equal(s.now().cue?.id, 'fresh')
})

test('coalescing: offers and screen changes within COALESCE_MS are decided once, after the burst', () => {
  const s = setup('active')
  const offer = CueEngine.prototype.offer.bind(s.e) // without the helper's settling
  s.e.changeScreen()
  offer([cue('scroll-hint', 60, { id: 'g1', target: { kind: 'lines', path: 'a.ts', side: 'new', line: 1, endLine: 1 } })], 'rule')
  assert.equal(s.at(100).cue, null) // the burst is still settling
  s.e.changeScreen() // J again, 100 ms later
  offer([cue('scroll-hint', 60, { id: 'g2', target: { kind: 'lines', path: 'b.ts', side: 'new', line: 1, endLine: 1 } })], 'rule')
  assert.equal(s.at(COALESCE_MS - 1).cue, null)
  assert.equal(s.at(1).cue?.id, 'g2') // only the last screen's cue ever shows
  assert.ok(s.drops.includes('g1:stale'))
})

test('cues waiting for an event end on it; any click or key ends a hint', () => {
  const s = setup('active')
  s.e.offer([cue('label', 80, { id: 'step3', until: 'decision', durationMs: 0 }), cue('label', 80, { id: 'step4', durationMs: 3000 })], 'tutorial')
  assert.equal(s.now().cue?.id, 'step3')
  s.e.user('key')
  assert.equal(s.at(60_000).cue?.id, 'step3') // waits for a real decision, no timeout
  s.e.user('decision')
  assert.equal(s.now().cue?.id, 'step4')
  const h = setup('active')
  h.e.offer([cue('label', 40, { id: 'hint', durationMs: 4000 }), cue('pointer', 40, { id: 'next' })], 'director')
  h.now()
  h.e.user('click')
  const r = h.now()
  assert.equal(r.cue, null)
  assert.deepEqual(r.ended.map((x) => `${x.cue.id}:${x.reason}`), ['hint:input'])
  assert.ok(h.drops.includes('next:input'))
})

test('an early decision satisfies the tutorial step that would wait for it', () => {
  const s = setup('active')
  s.e.offer([
    cue('label', 80, { id: 'intro', durationMs: 3000 }),
    cue('label', 80, { id: 'decision', until: 'decision', durationMs: 0 }),
    cue('label', 80, { id: 'next', durationMs: 3000 })
  ], 'tutorial')
  assert.equal(s.now().cue?.id, 'intro')
  s.e.user('decision')
  assert.equal(s.at(3000).cue?.id, 'next')
})

test('a director plan whose first cue may not start leaves the rule remark its time', () => {
  const s = setup('active')
  s.e.offer([remark('rule', 'h', 'summary', '규칙이 한 말')], 'rule')
  assert.equal(s.now().cue?.id, 'rule')
  s.e.offer([{ ...remark('risk', 'h', 'risk', '다른 말'), target: { kind: 'element', id: 'card' } }], 'director') // a second remark this soon is refused
  assert.equal(s.at(1900 - COALESCE_MS).cue?.id, 'rule')
})

test('a ring that takes the director’s longer caption stays long enough to read it', () => {
  const s = setup('active')
  const ring = (id: string, text: string) => cue('ring', 10, { id, text, durationMs: 300 })
  s.e.offer([ring('rule', '짧음')], 'rule')
  s.now()
  s.e.offer([ring('dir', '다시 시도하는 조건이 응답 코드를 보지 않아서 5xx도 성공으로 끝나요')], 'director')
  assert.equal(s.at(2000).cue?.text, '다시 시도하는 조건이 응답 코드를 보지 않아서 5xx도 성공으로 끝나요')
})

test('off shows nothing but a tutorial the person asked for; Esc cancels the tutorial', () => {
  const s = setup('off')
  s.e.offer([cue('scroll-hint', 60, { id: 'sh' })], 'rule')
  const r = s.now()
  assert.equal(r.cue, null)
  assert.equal(r.hidden, true)
  assert.deepEqual(s.e.budget(), { speak: false, move: false })
  s.e.offer([cue('label', 80, { id: 't1', durationMs: 1000 }), cue('label', 80, { id: 't2' })], 'tutorial')
  assert.equal(s.now().cue?.id, 't1')
  assert.equal(s.now().hidden, false)
  s.e.cancel('tutorial')
  const c = s.now()
  assert.equal(c.cue, null)
  assert.deepEqual(c.ended.map((x) => `${x.cue.id}:${x.reason}`), ['t1:cancelled'])
  assert.equal(s.e.has('tutorial'), false)
  // Turning a level off mid-hint ends it.
  const a = setup('active')
  a.e.offer([cue('label', 40, { id: 'h', durationMs: 4000 })], 'rule')
  a.now()
  a.e.setLevel('off')
  assert.deepEqual(a.now().ended.map((x) => `${x.cue.id}:${x.reason}`), ['h:off'])
})

// ---- guides: scroll-hint → arrive → say, as one cue ----
const lines = { kind: 'lines' as const, path: 'a.ts', side: 'new' as const, line: 20, endLine: 28 }
const guideCue = (extra: Partial<Cue> = {}): Cue => ({ id: 'g', form: 'scroll-hint', target: lines, arrive: 'highlight', text: '근거: a.ts:20', priority: 60, ...extra })
const ends = (r: { ended: { cue: { id: string }; reason: string }[] }) => r.ended.map((x) => `${x.cue.id}:${x.reason}`)

test('a guide stays pinned while its target is off screen: no time limit, scrolling and input do not end it', () => {
  const s = setup('quiet')
  s.e.offer([guideCue()], 'rule')
  assert.equal(s.now().cue?.phase, 'hint')
  assert.equal(s.e.nextWakeAt(), null)
  s.e.user('scroll')
  s.e.user('key')
  s.e.user('click')
  const r = s.at(120_000)
  assert.equal(r.cue?.id, 'g')
  assert.equal(r.cue?.phase, 'hint')
  // A fast scroll drops waiting rule cues but keeps the guide.
  s.e.cancel('rule', true)
  assert.equal(s.now().cue?.id, 'g')
})

test('distance: getting closer never cancels; scrolling well away for AWAY_MS does', () => {
  const s = setup('quiet')
  s.e.offer([guideCue()], 'rule')
  s.now()
  s.e.distance(2000)
  s.e.distance(900) // closer
  s.e.distance(900 + AWAY_PX) // overshoot back and forth within the margin: fine
  s.at(AWAY_MS + 1)
  assert.equal(s.now().cue?.id, 'g')
  s.e.distance(900 + AWAY_PX + 1) // away
  assert.equal(s.e.nextWakeAt(), s.t + AWAY_MS)
  s.at(AWAY_MS - 1)
  s.e.distance(950) // came back before the limit
  assert.equal(s.at(10_000).cue?.id, 'g')
  s.e.distance(5000)
  const r = s.at(AWAY_MS)
  assert.equal(r.cue, null)
  assert.deepEqual(ends(r), ['g:cancelled'])
})

test('arrival: the arrive form holds ARRIVE_MS, then the words speak, then it ends', () => {
  const s = setup('quiet')
  s.e.offer([guideCue({ durationMs: 3000 })], 'rule')
  s.now()
  s.e.arrive()
  assert.equal(s.now().cue?.phase, 'arrive')
  assert.equal(s.at(ARRIVE_MS - 1).cue?.phase, 'arrive')
  assert.equal(s.at(1).cue?.phase, 'say')
  assert.equal(s.at(3000 - 1).cue?.phase, 'say') // durationMs is how long it speaks
  assert.deepEqual(ends(s.at(1)), ['g:done'])
  // No words: it ends after the arrival hold. Default speaking time when none is given.
  const q = setup('quiet')
  q.e.offer([guideCue({ text: undefined })], 'rule')
  q.now()
  q.e.arrive()
  assert.deepEqual(ends(q.at(ARRIVE_MS)), ['g:done'])
  const d = setup('quiet')
  d.e.offer([guideCue({ id: 'g2' })], 'rule')
  d.now()
  d.e.arrive()
  d.at(ARRIVE_MS)
  assert.equal(d.at(SAY_MS - 1).cue?.phase, 'say')
})

test('arrival: acting skips the hold to the words; acting again ends them', () => {
  const s = setup('quiet')
  s.e.offer([guideCue()], 'rule')
  s.now()
  s.e.arrive()
  s.at(200)
  s.e.user('key')
  assert.equal(s.now().cue?.phase, 'say')
  s.e.user('click')
  assert.deepEqual(ends(s.now()), ['g:input'])
})

test('a guide ends when the person moves on: another finding (screen) or Esc; a label plan after it waits its turn', () => {
  const s = setup('quiet')
  s.e.offer([guideCue()], 'director')
  s.now()
  s.e.changeScreen()
  assert.deepEqual(ends(s.now()), ['g:stale'])
  const e = setup('quiet')
  e.e.offer([guideCue()], 'rule')
  e.now()
  e.e.cancelActive() // Esc
  assert.deepEqual(ends(e.now()), ['g:cancelled'])
})

test('a cue aimed at off-screen lines becomes a guide in place: labels arrive as a pointer, then speak', () => {
  const s = setup('quiet')
  s.e.offer([{ id: 'h', form: 'label', target: lines, text: '근거 줄은 여기예요', priority: 40, durationMs: 2500 }], 'director')
  s.now()
  s.e.toGuide()
  const g = s.now().cue!
  assert.deepEqual([g.form, g.arrive, g.phase, g.text], ['scroll-hint', 'pointer', 'hint', '근거 줄은 여기예요'])
  assert.equal(s.at(60_000).cue?.id, 'h') // its own 2.5 s no longer applies while it leads
  s.e.arrive()
  s.at(ARRIVE_MS)
  assert.equal(s.at(2500 - 1).cue?.phase, 'say')
  const h = setup('quiet')
  h.e.offer([{ id: 'hl', form: 'highlight', target: lines, priority: 40 }], 'rule')
  h.now()
  h.e.toGuide()
  assert.deepEqual([h.now().cue?.arrive, h.now().cue?.text], ['highlight', undefined])
})

test("moving to a finding: the key or click that did it, the scroll to it and layout do not end its highlight; it holds; only the person's next move replaces it", () => {
  const s = setup('normal')
  const lines = { kind: 'lines', path: 'a.ts', side: 'new', line: 8, endLine: 10 } as const
  // J: the app focuses the finding (new screen, its highlight offered), then the same keydown reaches the cursor.
  s.e.changeScreen()
  s.e.offer([cue('highlight', 10, { id: 'hl', target: lines, text: '이 범위가 지적 대상', durationMs: 1800 })], 'rule')
  s.e.user('key')
  // The smooth scroll to the card is fast: the controller cancels rule cues, keeping guides.
  s.e.cancel('rule', true)
  assert.ok(!s.drops.includes('hl:input') && !s.drops.includes('hl:cancelled'), s.drops.join(','))
  const r = s.now()
  assert.equal(r.cue?.id, 'hl')
  // Scrolling and layout while it shows do not end it; it holds at least MIN_HOLD_MS (here its read time).
  s.e.user('scroll')
  s.e.cancel('rule', true)
  assert.equal(s.at(MIN_HOLD_MS - 1).cue?.id, 'hl')
  // Later, a fast scroll of the person's own does end it.
  s.at(NAV_MS)
  s.e.cancel('rule', true)
  assert.equal(s.now().cue, null)
  // The next J, much later: the new finding's highlight plays too.
  s.at(NAV_MS)
  s.e.changeScreen()
  s.e.offer([cue('highlight', 10, { id: 'hl2', target: { ...lines, line: 20, endLine: 22 }, text: '다음 지적 범위', durationMs: 1800 })], 'rule')
  s.e.user('key')
  assert.equal(s.now().cue?.id, 'hl2')
  assert.ok(!s.drops.some((d) => d.startsWith('hl2:')))
})

const remark = (id: string, hunk: string, kind: Cue['kind'], text = id): Cue => ({ id, form: 'label', target: { kind: 'lines', path: 'a.ts', side: 'new', line: 3, endLine: 4 }, text, priority: 40, durationMs: 2000, kind, hunk, detail: { basis: '+x', reason: 'why' } })

test('PR remarks: one of each kind per hunk, whatever the words; at most one per PR gap unless asked', () => {
  const s = setup('active')
  s.e.offer([remark('a', 'a.ts#0', 'summary')], 'director')
  assert.equal(s.now().cue?.id, 'a')
  s.at(DETAIL_MS)
  // The same hunk and kind in other words is a repeat; another kind of the same hunk is not, but waits for the gap.
  s.e.offer([remark('b', 'a.ts#0', 'summary', 'other words')], 'director')
  s.now()
  assert.ok(s.drops.includes('b:repeat'))
  s.e.offer([remark('c', 'a.ts#0', 'risk')], 'director')
  assert.equal(s.at(1000).cue, null)
  assert.ok(s.drops.includes('c:rate'))
  s.at(PR_GAP_MS.active)
  s.e.offer([remark('d', 'a.ts#0', 'risk')], 'director')
  assert.equal(s.now().cue?.id, 'd')
  s.at(DETAIL_MS)
  // A selection's answer was asked for: no gap.
  s.e.changeScreen(true)
  s.e.offer([{ ...remark('e', 'a.ts#1', 'summary'), priority: PRIORITY.answer }], 'director')
  assert.equal(s.now().cue?.id, 'e')
  s.e.cancelActive()
  s.e.offer([remark('f', 'a.ts#2', 'test-gap')], 'rule')
  assert.equal(s.at(POLICY.active.moveGapMs).cue, null)
  assert.ok(s.drops.includes('f:rate'))
})

test('Esc on PR remarks backs off: twice doubles the gap, three times drops to quiet once; Tab opens the detail and breaks the run', () => {
  const s = setup('active')
  let h = 0
  const play = () => {
    s.e.offer([remark(`r${h}`, `a.ts#${h++}`, 'summary')], 'director')
    return s.now().cue
  }
  assert.equal(play()?.id, 'r0')
  assert.equal(s.e.dismiss(), 'backoff')
  assert.deepEqual(s.now().ended.map((x) => x.reason), ['dismissed'])
  s.at(PR_GAP_MS.active)
  assert.equal(play()?.id, 'r1')
  assert.equal(s.e.dismiss(), 'backoff')
  s.now()
  // Two in a row: the next one needs twice the gap.
  s.at(PR_GAP_MS.active)
  assert.equal(play(), null)
  s.at(PR_GAP_MS.active)
  assert.equal(play()?.id, 'r3')
  assert.equal(s.e.dismiss(), 'quiet')
  assert.equal(s.e.level, 'quiet')
  // Not a remark: Esc is not ours.
  s.e.offer([cue('label', 40, { id: 'plain' })], 'rule')
  s.at(POLICY.quiet.speakGapMs)
  assert.equal(s.e.current()?.id, 'plain')
  assert.equal(s.e.dismiss(), null)
  assert.equal(s.e.expand(), false)
  s.e.cancelActive()
  s.now()

  const t = setup('normal')
  t.e.offer([remark('x', 'a.ts#0', 'risk')], 'director')
  t.now()
  t.e.dismiss()
  t.at(PR_GAP_MS.normal)
  t.e.offer([remark('y', 'a.ts#1', 'risk')], 'director')
  assert.equal(t.now().cue?.id, 'y')
  // Tab: it stays past its time, and the person engaged, so the next dismissals start from zero.
  assert.equal(t.e.expand(), true)
  assert.equal(t.at(60_000).cue?.id, 'y')
  assert.equal(t.e.nextWakeAt(), null)
  t.e.dismiss()
  t.at(PR_GAP_MS.normal)
  t.e.offer([remark('z', 'a.ts#2', 'risk')], 'director')
  assert.equal(t.now().cue?.id, 'z') // one dismissal since the Tab: the gap is not doubled
  assert.equal(t.e.dismiss(), 'backoff')
})

test('PR remarks: dismissals count only in a row, and a remark that takes over a playing rule cue keeps its kind and detail', () => {
  const s = setup('active')
  let h = 0
  const play = () => {
    s.at(PR_GAP_MS.active * 2)
    s.e.offer([remark(`q${h}`, `a.ts#${h++}`, 'summary')], 'director')
    return s.now().cue
  }
  play()
  s.e.dismiss()
  play()
  s.at(DETAIL_MS) // played out: the run is broken
  play()
  assert.equal(s.e.dismiss(), 'backoff')
  play()
  assert.equal(s.e.dismiss(), 'backoff')
  assert.equal(s.e.level, 'active')

  const r = setup('active')
  r.e.offer([{ ...remark('rule', 'x', undefined, 'rule words'), kind: undefined, hunk: undefined, detail: undefined }], 'rule')
  r.now()
  r.e.offer([remark('d', 'a.ts#5', 'risk', 'risk words')], 'director')
  const c = r.now().cue!
  assert.deepEqual([c.id, c.text, c.kind, c.hunk, c.detail?.reason], ['rule', 'risk words', 'risk', 'a.ts#5', 'why'])
  assert.equal(r.e.expand(), true)
})

test('PR remarks: the warm-up summary playing as a rule cue takes the director\'s summary of the same hunk (words and detail), not a repeat', () => {
  const s = setup('normal')
  s.e.offer([{ ...remark('rule', 'a.ts#0', 'summary', 'warm words'), detail: undefined }], 'rule')
  s.now()
  s.e.offer([remark('d', 'a.ts#0', 'summary', 'director words')], 'director')
  const c = s.now().cue!
  assert.deepEqual([c.id, c.text, c.detail?.basis], ['rule', 'director words', '+x'])
  assert.ok(!s.drops.includes('d:repeat'))
  // With a detail it stays long enough to read and press Tab (the rule's own 2 s would have ended it).
  assert.equal(s.at(DETAIL_MS - 1000).cue?.id, 'rule')
  assert.equal(s.at(1500).cue, null)
  // Said once per hunk and kind: another summary of that hunk later is a repeat.
  s.at(PR_GAP_MS.normal * 2)
  s.e.offer([remark('again', 'a.ts#0', 'summary', 'other words')], 'director')
  assert.ok(s.drops.includes('again:repeat'))
})

test('a cue that will not show does not end the one playing', () => {
  const s = setup('quiet')
  s.e.offer([cue('label', 10, { id: 'l', durationMs: 2000 })], 'rule')
  s.now()
  assert.equal(s.at(10_000).cue, null)
  s.e.offer([cue('pointer', 10, { id: 'p', durationMs: 60_000 })], 'rule')
  assert.equal(s.at(5000).cue?.id, 'p')
  s.e.offer([cue('label', 20, { id: 'x' })], 'rule') // over the speak budget
  const r = s.at(8000)
  assert.deepEqual(s.drops, ['x:rate'])
  assert.equal(r.cue?.id, 'p')
  assert.deepEqual(r.ended, [])
})
