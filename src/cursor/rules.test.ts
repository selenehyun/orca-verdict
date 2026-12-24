import { assert, test } from 'orca/testing'
import { isBox, uncaptioned, validateCue, type Cue } from './cue'
import { CueEngine } from './engine'
import { lookAt, rulesFor, shorten, tutorialCues, tutorialStep, type RuleContext, screenKey, summarize, type ScreenState } from './screen'
import { setLocale } from '../i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

const finding = { id: 'f1', file: 'src/api/client.ts', line: 8, endLine: 10 }
const ctx = (level: RuleContext['level'], extra: Partial<RuleContext> = {}): RuleContext => ({ level, finding, ...extra })
const plan = (cues: ReturnType<typeof rulesFor>) => cues.map((c) => `${c.form}@${c.target.kind === 'element' ? c.target.id : c.target.kind === 'lines' ? `L${c.target.line}-${c.target.endLine}` : c.target.edge}${c.text ? ` "${c.text}"` : ''}`)

test('evidence off screen: one guide to the finding\'s lines (hint → highlight → its words) at every level but off', () => {
  for (const level of ['quiet', 'normal', 'active'] as const) {
    const cues = rulesFor({ kind: 'evidence-offscreen', edge: 'top' }, ctx(level))
    assert.equal(cues.length, 1)
    const [c] = cues
    // Nothing to say about the lines: the capsule says the evidence is there, the arrival is the highlight alone.
    assert.deepEqual([c.form, c.target, c.arrive, c.hint, c.text], ['scroll-hint', { kind: 'lines', path: 'src/api/client.ts', side: 'new', line: 8, endLine: 10 }, 'highlight', '근거', undefined])
    assert.equal(c.until, undefined) // scrolling never ends it
    assert.deepEqual(validateCue(c), c)
  }
  assert.deepEqual(rulesFor({ kind: 'evidence-offscreen', edge: 'top' }, ctx('off')), [])
  // No finding: only the bare edge arrow is left.
  const [bare] = rulesFor({ kind: 'evidence-offscreen', edge: 'bottom' }, { level: 'quiet' })
  assert.deepEqual(bare.target, { kind: 'viewport', edge: 'bottom' })
})

test('evidence words say what to look at on the lines, never file:line, never the card again', () => {
  const [c] = rulesFor({ kind: 'evidence-offscreen', edge: 'top' }, ctx('quiet', { finding: { ...finding, look: 'POST도 withRetry로 다시 보냄' } }))
  assert.deepEqual([c.hint, c.text], ['근거', 'POST도 withRetry로 다시 보냄'])
  // From the sample: 무슨 일 and the basis are too long; the flagged code is right there, so no words.
  const post = { title: '타임아웃 뒤 재시도하면 같은 주문이 최대 6번 생깁니다', shortTitle: 'POST 재시도에 멱등 키 없음', message: '서버가 주문을 만든 뒤 응답이 늦어 클라이언트에서 타임아웃이 나면, withRetry는 실패로 보고 같은 요청을 다시 보냅니다.', basis: { quote: '주문 POST가 서버에서 처리된 뒤 응답만 타임아웃 → withRetry가 같은 body로 다시 보냄 → 주문이 한 번 더 생성' }, quote: 'const res = await withRetry(', line: 20, endLine: 28 }
  assert.equal(lookAt({ ...post, claim: post.message }), undefined)
  // A basis quote that is code (the flagged line, or any statement) is not words about it either.
  assert.equal(lookAt({ ...post, claim: post.message, basis: { quote: 'const res = await withRetry(' } }), undefined)
  assert.equal(lookAt({ ...post, claim: post.message, basis: { quote: 'if (code === "TEN") return total - 10;' } }), undefined)
  assert.equal(lookAt({ ...post, claim: post.message, basis: { quote: 'POST도 같은 body로 다시 보냄' } }), 'POST도 같은 body로 다시 보냄')
  // A short 무슨 일 that is not the claim wins.
  assert.equal(lookAt({ ...post, message: 'GET은 3번, POST는 5번 재시도합니다.', claim: '요구사항은 3번' }), 'GET은 3번, POST는 5번 재시도합니다.')
  // Repeating the title or claim does not count; one flagged line is the line itself: nothing.
  assert.equal(lookAt({ title: 'abort listener가 남음', message: 'abort listener가 남음', quote: 'signal?.addEventListener(', line: 10 }), undefined)
  for (const f of [post, { ...post, line: 8, endLine: 8 }]) assert.ok(!/client\.ts|:\d/.test(lookAt(f) ?? ''))
})

test('resting on a button says its key; on anything else, nothing', () => {
  assert.deepEqual(plan(rulesFor({ kind: 'rest', target: 'btn.dismiss' }, ctx('quiet'))), ['label@btn.dismiss "D · 기각 (이유 1/2/3)"'])
  assert.deepEqual(plan(rulesFor({ kind: 'rest', target: 'bar.send' }, ctx('quiet'))), ['label@bar.send "⌘↵ · 리뷰 완료"'])
  assert.deepEqual(rulesFor({ kind: 'rest', target: 'card.claim' }, ctx('quiet')), [])
  assert.deepEqual(rulesFor({ kind: 'rest', target: 'L8' }, ctx('active')), [])
})

test('after a decision: the end points at send, otherwise the cursor goes along (pointer from normal up), recaps at active', () => {
  const d = (decided: number, remaining: number) => ({ kind: 'decision' as const, id: 'f1', state: 'accepted' as const, decided, remaining })
  assert.deepEqual(plan(rulesFor(d(7, 0), ctx('quiet'))), ['pointer@bar.send'])
  assert.deepEqual(rulesFor(d(1, 6), ctx('quiet')), [])
  assert.deepEqual(plan(rulesFor(d(1, 6), ctx('normal'))), ['pointer@card.title'])
  assert.deepEqual(plan(rulesFor(d(3, 4), ctx('active'))), ['label@header.status "4개 남았어요"'])
})

test('hesitation: 8 s highlights the evidence with its words beside it; 20 s suggests Q from normal up', () => {
  assert.deepEqual(plan(rulesFor({ kind: 'dwell', seconds: 8 }, ctx('quiet'))), ['highlight@L8-10 "이 줄이 근거예요. 수락은 A, 기각은 D를 누르세요."'])
  assert.deepEqual(rulesFor({ kind: 'dwell', seconds: 20 }, ctx('quiet')), [])
  assert.deepEqual(plan(rulesFor({ kind: 'dwell', seconds: 20 }, ctx('normal'))), ['pointer@btn.ask', 'label@card.actions "확실하지 않으면 C로 댓글을 남겨 물어보세요"'])
  assert.deepEqual(rulesFor({ kind: 'dwell', seconds: 8 }, { level: 'quiet' }), [])
})

test('opening and focusing: nothing on return (a bare ring on the status would say nothing), a captioned highlight per finding from normal up', () => {
  for (const level of ['quiet', 'normal', 'active'] as const) assert.deepEqual(rulesFor({ kind: 'review-opened', returning: true }, ctx(level)), [])
  assert.deepEqual(rulesFor({ kind: 'review-opened', returning: false }, ctx('active')), [])
  assert.deepEqual(rulesFor({ kind: 'finding-focused', id: 'f1' }, ctx('quiet')), [])
  assert.deepEqual(plan(rulesFor({ kind: 'finding-focused', id: 'f1' }, ctx('normal'))), ['highlight@L8-10 "이 범위가 지적의 대상이에요."'])
  assert.deepEqual(plan(rulesFor({ kind: 'finding-focused', id: 'f1' }, ctx('active'))), ['highlight@L8-10 "이 범위가 지적의 대상이에요."'])
})

test('a walkthrough step: pointer to its lines, highlighter, then the note in one line', () => {
  const walk = { path: 'src/api/retry.ts', side: 'old' as const, line: 20, endLine: 22, note: 'withRetry가 여기서 task를 다시 부릅니다. 그래서 두 번째 요청이 나가요.', at: 1, total: 3 }
  const cues = rulesFor({ kind: 'walk-step', findingId: 'f1', at: 1, total: 3 }, ctx('quiet', { walk }))
  assert.deepEqual(plan(cues), ['pointer@L20-22', 'highlight@L20-22', 'label@L20-22 "2/3 · withRetry가 여기서 task를 다시 부릅니다."'])
  assert.equal(cues[0].target.kind === 'lines' && cues[0].target.side, 'old')
  assert.equal(cues[2].until, 'key')
})

test('every rule cue passes the cue validator', () => {
  const events = [
    { kind: 'review-opened', returning: true },
    { kind: 'finding-focused', id: 'f1' },
    { kind: 'evidence-offscreen', edge: 'bottom' },
    { kind: 'rest', target: 'btn.accept' },
    { kind: 'dwell', seconds: 8 },
    { kind: 'dwell', seconds: 20 },
    { kind: 'decision', id: 'f1', state: 'dismissed', decided: 3, remaining: 0 },
    { kind: 'decision', id: 'f1', state: 'dismissed', decided: 3, remaining: 2 }
  ] as const
  for (const e of events) for (const c of rulesFor(e, ctx('active'))) assert.equal(typeof validateCue(c), 'object', `${e.kind}: ${JSON.stringify(c)}`)
})

test('every box and coach mark in the rules and the tutorial says why that area, or a label on it follows', () => {
  const walk = { path: 'src/api/retry.ts', side: 'new' as const, line: 20, endLine: 22, note: '여기서 다시 부릅니다', at: 0, total: 3 }
  const events = [
    { kind: 'review-opened', returning: true },
    { kind: 'review-opened', returning: false },
    { kind: 'finding-focused', id: 'f1' },
    { kind: 'evidence-offscreen', edge: 'bottom' },
    { kind: 'rest', target: 'btn.accept' },
    { kind: 'dwell', seconds: 8 },
    { kind: 'dwell', seconds: 20 },
    { kind: 'decision', id: 'f1', state: 'dismissed', decided: 3, remaining: 0 },
    { kind: 'decision', id: 'f1', state: 'dismissed', decided: 3, remaining: 2 },
    { kind: 'walk-step', findingId: 'f1', at: 0, total: 3 }
  ] as const
  const plans: [string, Cue[]][] = []
  for (const level of ['quiet', 'normal', 'active'] as const) {
    for (const e of events) plans.push([`${e.kind}@${level}`, rulesFor(e, ctx(level, { walk }))])
    plans.push([`looseFix@${level}`, rulesFor({ kind: 'finding-focused', id: 'f1' }, ctx(level, { finding: { ...finding, looseFix: true } }))])
  }
  plans.push(['tutorial', tutorialCues({ todo: 4, finding })], ['tutorial pr', tutorialCues({ todo: 0, pr: { line: { file: 'a.ts', line: 3 } } })], ['tutorial pr finding', tutorialCues({ todo: 1, finding, pr: {} })])
  let boxes = 0
  for (const [name, cues] of plans)
    for (const [i, c] of cues.entries()) {
      // A guide that lands as a mark says its words there, or at least said while leading what is there
      // (evidence lines with nothing specific to say land as the highlight alone).
      if (c.form === 'scroll-hint' && c.target.kind !== 'viewport' && c.arrive !== 'pointer') assert.ok(c.text || c.hint, `${name} #${i}: a guide landing as ${c.arrive} has no words`)
      if (!isBox(c.form)) continue
      boxes++
      assert.equal(uncaptioned(cues, i), null, `${name} #${i} ${c.form}`)
    }
  assert.ok(boxes >= 5, `the check saw the boxes (${boxes})`)
})

test('labels stay one short line', () => {
  assert.equal(shorten('첫 문장이에요. 두 번째 문장은 버려요.'), '첫 문장이에요.')
  assert.equal(shorten('x'.repeat(60), 10), 'xxxxxxxxx…')
})

test('the local guide highlights the cursor control before the review steps', () => {
  const cues = tutorialCues({ todo: 4, finding: { file: 'src/api/client.ts', line: 20, endLine: 28 } })
  assert.deepEqual(cues.slice(0, 2).map(({ form, target, dim }) => ({ form, target, dim })), [
    { form: 'spotlight', target: { kind: 'element', id: 'header.settings' }, dim: { kind: 'element', id: 'header.settings' } },
    { form: 'label', target: { kind: 'element', id: 'header.settings' }, dim: { kind: 'element', id: 'header.settings' } }
  ])
  const decision = cues.find((c) => c.until === 'decision')
  assert.equal(decision?.id, 'tutorial:4:1')
  assert.equal(decision?.durationMs, 0)
  assert.equal(cues.find((c) => c.id === 'tutorial:6:1')?.target.kind, 'element')
  for (const c of cues) {
    assert.equal(typeof validateCue(c), 'object', c.id)
    if (c.form === 'label') assert.match(c.text!, new RegExp(` ${tutorialStep(c.id)}/8`), c.id)
  }
})

test('the pull-request guide: files, the gutter +, threads, submit, agent, open PR; finding steps only with a finding', () => {
  const steps = (cues: Cue[]) => cues.filter((c) => c.form === 'label').map((c) => (c.target.kind === 'element' ? c.target.id : c.target.kind))
  const bare = tutorialCues({ todo: 0, pr: { line: { file: 'src/cart.ts', line: 3 } } })
  assert.deepEqual(steps(bare), ['header.settings', 'tab.files', 'lines', 'tab.conversation', 'btn.ghSubmit', 'header.agent', 'header.settings', 'header.github'])
  for (const c of bare) if (c.form === 'label') assert.match(c.text!, new RegExp(` ${tutorialStep(c.id)}/8`), c.id)
  assert.match(bare.at(-1)!.text!, /⌘⌥G/)
  assert.deepEqual(steps(tutorialCues({ todo: 0, pr: {} })), ['header.settings', 'tab.files', 'tab.conversation', 'btn.ghSubmit', 'header.agent', 'header.settings', 'header.github'], 'no changed line: no + step')
  const withFinding = tutorialCues({ todo: 1, finding: { file: 'src/cart.ts', line: 9 }, pr: {} })
  assert.deepEqual(steps(withFinding), ['header.settings', 'tab.files', 'lines', 'card.actions', 'tab.conversation', 'btn.ghSubmit', 'header.agent', 'header.settings', 'header.github'])
  assert.equal(withFinding.find((c) => c.until === 'decision')?.id, 'tutorial:4:1')
  for (const c of [...bare, ...withFinding]) assert.equal(typeof validateCue(c), 'object', c.id)
  assert.deepEqual(steps(tutorialCues({ todo: 0 })), ['header.settings', 'header.status', 'header.settings', 'bar.send'], 'a local review with no findings skips the finding steps')
})

test('the drag and ask steps: after the finding steps, or the files step without one; none without code; alone for who finished the guide before', () => {
  const code = { kind: 'lines' as const, path: 'src/cart.ts', side: 'new' as const, line: 4, endLine: 5 }
  const talk = (ctx: Parameters<typeof tutorialCues>[0]) => tutorialCues(ctx).filter((c) => c.target === code).map((c) => [c.id, c.form, c.durationMs, / (\d+\/\d+)/.exec(c.text ?? '')?.[1]])
  const steps = (step: number, total: number) => [
    [`tutorial:${step}:0`, 'pointer', 1600, undefined], [`tutorial:${step}:1`, 'label', 0, `${step}/${total}`],
    [`tutorial:${step + 1}:0`, 'label', 0, `${step + 1}/${total}`], [`tutorial:${step + 1}:1`, 'label', 0, `${step + 1}/${total}`]
  ]
  const where = { file: 'src/cart.ts', line: 9 }
  assert.deepEqual(talk({ todo: 1, finding: where, code, ask: true }), steps(7, 10))
  assert.deepEqual(talk({ todo: 1, finding: where, pr: { line: where }, code, ask: true }), steps(5, 12))
  assert.deepEqual(talk({ todo: 0, pr: { line: where }, code, ask: true }), steps(3, 10))
  assert.deepEqual(talk({ todo: 0, code, ask: true, only: true }), steps(1, 2))
  assert.deepEqual(talk({ todo: 0, code, only: true }), steps(1, 1).slice(0, 2), 'no agent to ask: the drag alone')
  assert.equal(tutorialCues({ todo: 0, ask: true, only: true }).length, 0)
  assert.equal(tutorialStep(tutorialCues({ todo: 0, pr: {}, ask: true }).at(-1)!.id), 7)
})

test('both guides show Focus view just before the last step, and pressing F there does not move them on', () => {
  for (const ctx of [{ todo: 4, finding: { file: 'a.ts', line: 3 } }, { todo: 0, pr: {} }]) {
    const cues = tutorialCues(ctx)
    const at = cues.findIndex((c) => c.id.startsWith(`tutorial:${tutorialStep(cues.at(-1)!.id) - 1}:`) && c.form === 'label')
    assert.deepEqual(cues[at]!.target, { kind: 'element', id: 'header.settings' })
    assert.match(cues[at]!.text!, /\bF\b/)
    let now = 0
    const engine = new CueEngine(() => now, 'normal')
    engine.offer(cues.slice(at), 'tutorial')
    engine.update()
    for (let i = 0; i < 2; i++) {
      now += 1000
      engine.user('key')
      assert.equal(engine.update().cue?.id, cues[at]!.id)
    }
  }
})

const screen = (extra: Partial<ScreenState> = {}): ScreenState => ({
  event: { kind: 'dwell', seconds: 8 },
  level: 'quiet',
  finding: { id: 'f1', title: 'fetch resolves on HTTP errors', severity: 'warning', claim: 'fetch는 5xx에서 reject하지 않아요.', file: 'src/api/client.ts', line: 8, state: 'undecided' },
  visible: [{ path: 'src/api/client.ts', side: 'new', from: 1, to: 30 }],
  recent: ['opened the review', 'focused finding f1'],
  progress: { decided: 2, total: 7, blockingLeft: 1 },
  anchors: ['card', 'btn.accept'],
  ...extra
})

test('the screen key ignores volatile details, so repeats and prefetches hit the cache', () => {
  assert.equal(screenKey(screen()), screenKey(screen({ visible: [], recent: ['x'], rested: 'L9', anchors: [] })))
  assert.notEqual(screenKey(screen()), screenKey(screen({ event: { kind: 'dwell', seconds: 20 } })))
  assert.notEqual(screenKey(screen()), screenKey(screen({ level: 'normal' })))
  assert.notEqual(screenKey(screen({ event: { kind: 'rest', target: 'btn.accept' } })), screenKey(screen({ event: { kind: 'rest', target: 'btn.ask' } })))
})

test('the director snapshot numbers the walkthrough step from 1 and keeps its range in order', () => {
  const lines = summarize(screen({ rested: 'btn.accept', walk: { at: 0, total: 2, path: 'src/api/retry.ts', side: 'old', line: 5, endLine: 7, note: '여기서 다시 불러요' } })).split('\n')
  assert.ok(lines.includes('walkthrough: step 1/2 at src/api/retry.ts (old) L5-7: "여기서 다시 불러요"'), lines.join('\n'))
  assert.ok(lines.includes('pointer rests on: btn.accept'), lines.join('\n'))
})

test('PR mode: a studied hunk gets the warm-up summary at once from normal up, as a once-per-hunk remark', () => {
  const target = { kind: 'lines' as const, path: 'src/a.ts', side: 'new' as const, line: 4, endLine: 5 }
  const e = { kind: 'hunk-dwell' as const, path: 'src/a.ts', hunk: 1, seconds: 8 }
  const hunk = { key: 'src/a.ts#1', target, summary: '재시도 횟수를 설정값으로 바꿔요' }
  const [c, ...rest] = rulesFor(e, { level: 'normal', hunk })
  assert.deepEqual(rest, [])
  assert.deepEqual([c.form, c.target, c.text, c.kind, c.hunk], ['label', target, hunk.summary, 'summary', 'src/a.ts#1'])
  assert.deepEqual(rulesFor(e, { level: 'quiet', hunk }), [])
  assert.deepEqual(rulesFor(e, { level: 'active', hunk: { key: 'src/a.ts#1', target } }), [], 'no summary from the warm-up: the director may still say one')
  assert.deepEqual(rulesFor({ kind: 'idle', seconds: 45, since: 'open' }, { level: 'active' }), [], 'the start card answers idle')
  assert.deepEqual(rulesFor({ kind: 'skim' }, { level: 'active' }), [])
})
