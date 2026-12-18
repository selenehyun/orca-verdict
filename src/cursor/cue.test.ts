import { assert, test } from 'orca/testing'
import { anchorKey, inHunk, parseTarget, PLAN_SCHEMA, PR_PLAN_SCHEMA, validateAnchor, validateCue, validatePlan } from './cue'

test('targets parse from the director syntax and refuse anything outside the catalog', () => {
  assert.deepEqual(parseTarget('btn.accept', 'a.ts'), { kind: 'element', id: 'btn.accept' })
  assert.deepEqual(parseTarget('L42', 'a.ts'), { kind: 'lines', path: 'a.ts', side: 'new', line: 42, endLine: 42 })
  assert.deepEqual(parseTarget('L42-47', 'a.ts'), { kind: 'lines', path: 'a.ts', side: 'new', line: 42, endLine: 47 })
  assert.deepEqual(parseTarget('L42-L47', 'a.ts'), { kind: 'lines', path: 'a.ts', side: 'new', line: 42, endLine: 47 })
  assert.deepEqual(parseTarget('old:L3', 'a.ts'), { kind: 'lines', path: 'a.ts', side: 'old', line: 3, endLine: 3 })
  assert.deepEqual(parseTarget('L3', 'a.ts', 'old'), { kind: 'lines', path: 'a.ts', side: 'old', line: 3, endLine: 3 })
  assert.deepEqual(parseTarget('bottom', undefined), { kind: 'viewport', edge: 'bottom' })
  assert.match(parseTarget('btn.delete', 'a.ts') as string, /unknown anchor/)
  assert.match(parseTarget('#card-1', 'a.ts') as string, /unknown anchor/)
  assert.match(parseTarget('L9-3', 'a.ts') as string, /bad line range/)
  assert.match(parseTarget('L0', 'a.ts') as string, /bad line range/)
  assert.match(parseTarget('L4', undefined) as string, /no current file/)
})

test('anchors as JSON are checked field by field', () => {
  assert.deepEqual(validateAnchor({ kind: 'lines', path: 'x.ts', side: 'new', line: 2 }), { kind: 'lines', path: 'x.ts', side: 'new', line: 2, endLine: 2 })
  assert.match(validateAnchor({ kind: 'lines', path: 'x.ts', side: 'left', line: 2 }) as string, /side/)
  assert.match(validateAnchor({ kind: 'viewport', edge: 'left' }) as string, /edge/)
  assert.match(validateAnchor({ kind: 'element', id: 'body' }) as string, /unknown anchor/)
  assert.match(validateAnchor('btn.accept') as string, /not an object/)
})

test('a cue is a fixed shape: unknown forms and untils fail, silent forms drop their text, a box keeps its caption, durations clamp', () => {
  const base = { id: 'c', target: { kind: 'element', id: 'card' }, priority: 10 }
  assert.deepEqual(validateCue({ ...base, form: 'pointer', text: 'hello', durationMs: 50 }), { id: 'c', form: 'pointer', target: { kind: 'element', id: 'card' }, priority: 10, durationMs: 300 })
  assert.deepEqual(validateCue({ ...base, form: 'ring', text: ' 이 카드가 지적 대상 ', durationMs: 50 }), { id: 'c', form: 'ring', target: { kind: 'element', id: 'card' }, priority: 10, text: '이 카드가 지적 대상', durationMs: 300 })
  assert.deepEqual(validateCue({ ...base, form: 'label', text: '  두 줄\n문구  ', durationMs: 99_999, until: 'input' }), { id: 'c', form: 'label', target: { kind: 'element', id: 'card' }, priority: 10, text: '두 줄 문구', durationMs: 12_000, until: 'input' })
  assert.match(validateCue({ ...base, form: 'confetti' }) as string, /unknown form/)
  assert.match(validateCue({ ...base, form: 'label' }) as string, /needs text/)
  assert.match(validateCue({ ...base, form: 'label', text: 'x'.repeat(91) }) as string, /longer/)
  assert.match(validateCue({ ...base, form: 'ring', until: 'forever' }) as string, /unknown until/)
  assert.match(validateCue({ ...base, form: 'ring', priority: 500 }) as string, /priority/)
  assert.match(validateCue({ ...base, form: 'ring', dim: { kind: 'element', id: 'nope' } }) as string, /dim: unknown anchor/)
})

test('a director plan keeps what is valid, says why the rest went, and caps the length', () => {
  const raw = {
    cues: [
      { form: 'highlight', target: 'L8', text: '', durationMs: 1400, until: 'time' },
      { form: 'label', target: 'btn.launch', text: '발사', durationMs: 2000, until: 'time' },
      { form: 'label', target: 'L8', text: '근거 줄은 여기예요', durationMs: 4000, until: '' },
      { form: 'idle', target: 'card', text: '', durationMs: 0, until: 'time' },
      { form: 'pointer', target: 'btn.ask', text: '', durationMs: 900, until: 'time' },
      { form: 'ring', target: 'card', text: '', durationMs: 900, until: 'time' }
    ]
  }
  const { cues, dropped } = validatePlan(raw, 'src/api/client.ts', 'd:')
  assert.deepEqual(cues.map((c) => `${c.id} ${c.form} ${c.priority}`), ['d:0 highlight 40', 'd:2 label 40', 'd:3 idle 0', 'd:4 pointer 10'])
  assert.equal(cues[1].until, undefined)
  assert.equal(cues[2].durationMs, undefined) // 0 from the model = use the form's default
  assert.deepEqual(dropped, ['#1: unknown anchor "btn.launch"', '#5: more than 4 cues'])
  assert.deepEqual(validatePlan({ nope: 1 }, 'a', 'd:'), { cues: [], dropped: ['plan has no cues array'] })
})

test('the CLI schema lists exactly the catalog the validator accepts', () => {
  const item = PLAN_SCHEMA.properties.cues.items
  assert.deepEqual(item.properties.form.enum, ['pointer', 'label', 'ring', 'spotlight', 'highlight', 'scroll-hint', 'idle'])
  assert.deepEqual([...item.required].sort(), ['arrive', 'durationMs', 'form', 'target', 'text', 'until'])
})

test('panel anchors: fixed ids and per-item rows, groups and files resolve; junk does not', () => {
  for (const id of ['panel.progress', 'section.first', 'btn.bulkAccept', 'row.b1', 'group.w3', 'file.src/api/retry.ts'])
    assert.ok(typeof parseTarget(id, undefined) !== 'string', id)
  for (const id of ['row.', 'rows.b1', 'row.a b']) assert.equal(typeof parseTarget(id, undefined), 'string', id)
})

test('a scroll-hint aimed at a place is a guide: it keeps its words and gets an arrival form', () => {
  const lines = { kind: 'lines', path: 'a.ts', side: 'new', line: 20, endLine: 28 }
  assert.deepEqual(validateCue({ id: 'g', form: 'scroll-hint', target: lines, text: '근거: a.ts:20', priority: 60 }), { id: 'g', form: 'scroll-hint', target: lines, priority: 60, text: '근거: a.ts:20', arrive: 'highlight' })
  assert.equal((validateCue({ id: 'g', form: 'scroll-hint', target: { kind: 'element', id: 'card' }, priority: 60 }) as { arrive: string }).arrive, 'pointer')
  assert.equal((validateCue({ id: 'g', form: 'scroll-hint', target: lines, arrive: 'ring', priority: 60 }) as { arrive: string }).arrive, 'ring')
  assert.match(validateCue({ id: 'g', form: 'scroll-hint', target: lines, arrive: 'label', priority: 60 }) as string, /unknown arrive/)
  // A bare edge arrow stays what it was: no words, no arrival.
  assert.deepEqual(validateCue({ id: 'e', form: 'scroll-hint', target: { kind: 'viewport', edge: 'top' }, text: 'x', priority: 60 }), { id: 'e', form: 'scroll-hint', target: { kind: 'viewport', edge: 'top' }, priority: 60 })
  // The director writes it as one cue; "" arrive on other forms is ignored.
  const { cues, dropped } = validatePlan({ cues: [{ form: 'scroll-hint', target: 'L20-28', text: '근거: a.ts:20', durationMs: 3000, until: 'time', arrive: 'highlight' }, { form: 'pointer', target: 'btn.accept', text: '', durationMs: 800, until: 'time', arrive: '' }] }, 'a.ts', 'd:')
  assert.deepEqual(dropped, [])
  assert.deepEqual([cues[0].arrive, cues[0].text, cues[1].arrive], ['highlight', '근거: a.ts:20', undefined])
  assert.ok((PLAN_SCHEMA.properties.cues.items.required as readonly string[]).includes('arrive'))
})

test('a box in a plan says why that area, or its label follows right after; a box with nothing to say is dropped', () => {
  const box = (form: string, text = '', target = 'L8') => ({ form, target, text, durationMs: 1200, until: 'time', arrive: '' })
  const v = validatePlan(
    { cues: [box('highlight', '여기서 값이 바뀜'), box('ring', '', 'card'), box('highlight', '', 'L20'), { ...box('label', '근거 줄은 여기예요', 'L20') }] },
    'a.ts',
    'd:'
  )
  assert.deepEqual(v.cues.map((c) => `${c.form}@${anchorKey(c.target)}${c.text ? ` "${c.text}"` : ''}`), ['highlight@a.ts:new:8-8 "여기서 값이 바뀜"', 'highlight@a.ts:new:20-20', 'label@a.ts:new:20-20 "근거 줄은 여기예요"'])
  assert.deepEqual(v.dropped, ['1: a ring needs text (why this area) or a label on the same target right after it'])
})

test('PR mode: a risk or test gap must quote its basis from the hunk; a summary only loses a detail that does not', () => {
  const hunk = { key: 'db.ts#2', diff: "@@ -10,3 +10,4 @@\n   await db.query(`ALTER TABLE review\n+    DROP COLUMN legacy_state`)\n   await db.query('COMMIT')" }
  const c = (kind: string, basis: string, reason = '되돌릴 down 마이그레이션이 없어요') => ({ form: 'label', target: 'L11', text: '마이그레이션 · 되돌릴 수 없는 컬럼 삭제', durationMs: 0, until: '', arrive: '', kind, basis, reason })
  const v = validatePlan(
    { cues: [c('risk', '+ DROP COLUMN legacy_state'), c('test-gap', 'DROP TABLE users'), c('summary', 'not in the diff'), c('', '')] },
    'db.ts',
    'd:',
    'new',
    hunk
  )
  assert.deepEqual(v.dropped, ['#1: test-gap basis is not quoted from the hunk'])
  assert.deepEqual(v.cues.map((x) => [x.id, x.kind, x.hunk, x.detail?.basis]), [
    ['d:0', 'risk', 'db.ts#2', '+ DROP COLUMN legacy_state'],
    ['d:2', 'summary', 'db.ts#2', undefined],
    ['d:3', undefined, undefined, undefined]
  ])
  assert.ok(inHunk("await db.query('COMMIT')", hunk.diff))
  assert.ok(!inHunk('  \n', hunk.diff))
  assert.ok(!inHunk('', hunk.diff))
  assert.ok(!inHunk(')', hunk.diff)) // too short to prove anything
  assert.ok(!inHunk('@@ -10,3 +10,4', hunk.diff)) // the header is not code
  assert.match((validatePlan({ cues: [c('risk', '+ DROP COLUMN legacy_state', '')] }, 'db.ts', 'd:', 'new', hunk).dropped[0]), /not quoted/)
  // Outside PR mode the fields are ignored and the normal schema is unchanged.
  assert.equal(validatePlan({ cues: [c('risk', 'x')] }, 'db.ts', 'd:').cues[0].kind, undefined)
  assert.deepEqual([...PR_PLAN_SCHEMA.properties.cues.items.required].slice(-3), ['kind', 'basis', 'reason'])
})
