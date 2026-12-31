import { hostAnswer, requestBody } from './wire.mjs'
import { REVIEW_EXT } from '../../src/build.mjs'
// Harness only (not shipped): a stand-in for Orca's frame API so the real editor bundle runs in a plain
// browser tab, away from the owner's Orca window. The director is stubbed (see ?director=).
const q = new URLSearchParams(location.search)
if (q.has('behavior')) {
  // Advance only the real idle timer after the seeded editor has settled.
  const timer = window.setTimeout.bind(window)
  const now = performance.now.bind(performance)
  let offset = 0
  performance.now = () => now() + offset
  window.setTimeout = (fn, ms, ...args) => ms >= 43_000 && ms <= 46_000
    ? timer(() => { offset += 45_000; fn(...args) }, 2200)
    : timer(fn, ms, ...args)
}
const file = q.get('file') ?? `sample${REVIEW_EXT}`
const panel = q.get('flow')
const rpc = async (name, input) => {
  const result = await (await fetch(location.hash.slice(1), { method: 'POST', body: JSON.stringify({ panel, name, input }) })).json()
  if (result.error) throw new Error(result.error)
  return result.ok
}
const syntax = file === `syntax${REVIEW_EXT}` ? await import('./syntax.js') : undefined
const markdown = file === `markdown-preview${REVIEW_EXT}` ? await import('./markdown-preview.js') : undefined
const scenario = window.__syntaxScenario
if (syntax && scenario === 'missing') {
  const { editor } = await import('/vendor/monaco/monaco.js')
  editor.onDidCreateModel((m) => {
    if (m.uri.scheme === 'review-original') m.tokenization.resetTokenization = undefined
  })
}
const seeded = markdown?.review ?? (syntax && (['many', 'closed'].includes(scenario) ? syntax.many : ['deleted', 'jump'].includes(scenario) ? syntax[scenario] : scenario === 'thread' ? syntax.threadReview : syntax.review)) ?? (file === `symbols${REVIEW_EXT}` ? (await import('./symbols.js')).symbolReview(q.has('symbolPackageBeta') && q.get('symbolPackageBeta') === '1') : undefined) ?? (file === `thread-scroll${REVIEW_EXT}` ? (await import('./thread-scroll.js')).review : undefined)
let text = seeded ? JSON.stringify(seeded)
  : panel ? await rpc('host.read') : (q.get('persist') && sessionStorage.getItem('review-document')) || await (await fetch('./' + file)).text()
// ?nohunks=1: the diff is read from the workspace after open (review.refreshDiff), as for a review the agent wrote
// without hunks; =fail: that read fails the first time.
// =norepo: no repo either, so nothing can read them.
if (q.get('nohunks')) text = JSON.stringify({ ...JSON.parse(text), files: JSON.parse(text).files.map(({ hunks, ...f }) => f), ...(q.get('nohunks') === 'norepo' ? { repo: undefined } : {}) })
if (q.has('order')) {
  const source = JSON.parse(text)
  const names = ['src/types/quote.ts', 'src/quote.ts', 'src/views/Quote.tsx', 'src/quote.test.ts', 'pnpm-lock.yaml']
  const many = Array.from({ length: 43 }, (_, i) => `src/views/feature${i % 5}/Screen${i}.tsx`)
  const orderMode = q.get('order')
  const short = ['src/types/quote.ts', ...Array.from({ length: 5 }, (_, i) => `src/types/model${i}.ts`), ...names.slice(1)]
  const shop = ['apps/shop-api/src/routes/orders/post.ts', 'apps/shop-api/src/routes/orders/_id/patch.ts', 'apps/shop-api/src/services/order/domain/order.ts', 'apps/shop-api/src/services/order/application/order-service.ts',
    'apps/shop-admin/src/views/OrderList.tsx', 'apps/shop-admin/src/views/OrderDetail.tsx', 'apps/shop-api/test/order.test.ts', 'yarn.lock']
  const paths = orderMode === 'review-md' ? shop : orderMode === 'one' ? names.slice(0, 1) : orderMode === 'short' ? short : orderMode === 'findings' ? [...names, 'src/retry.ts'] : ['many', 'refined', 'retry'].includes(orderMode) ? [...names, ...many] : names
  const dense = ['dense', 'model-pr', 'bundles', 'map-restore'].includes(orderMode) && [
    'types/rate.ts', 'types/bill.ts', 'types/credit.ts', 'types/ledger.ts', 'types/receipt.ts',
    'quote.ts', 'charge.ts', 'refund.ts', 'posting.ts', 'audit.ts', 'rounding.ts',
    'views/Quote.tsx', 'views/Bill.tsx', 'views/Refund.tsx', 'views/Ledger.tsx', 'views/Receipt.tsx', 'views/Credit.tsx',
    'quote.test.ts', 'charge.test.ts', 'refund.test.ts', 'posting.test.ts', 'audit.test.ts', 'rounding.test.ts',
    'generated/rate.ts', 'generated/bill.ts', 'generated/credit.ts', 'generated/ledger.ts', 'generated/receipt.ts'
  ]
  const dependencies = {
    'quote.ts': ['types/rate', 'types/bill'], 'charge.ts': ['types/bill', 'types/credit'],
    'refund.ts': ['types/credit'], 'posting.ts': ['types/ledger', 'charge'], 'audit.ts': ['types/receipt'],
    'rounding.ts': ['types/rate'], 'views/Quote.tsx': ['quote', 'types/rate'],
    'views/Bill.tsx': ['charge', 'types/bill'], 'views/Refund.tsx': ['refund', 'types/bill'],
    'views/Ledger.tsx': ['posting'], 'views/Receipt.tsx': ['audit', 'types/receipt'],
    'views/Credit.tsx': ['types/credit'], 'quote.test.ts': ['quote', 'types/rate'], 'charge.test.ts': ['charge'],
    'refund.test.ts': ['refund'], 'posting.test.ts': ['posting', 'types/ledger'], 'audit.test.ts': ['audit'],
    'rounding.test.ts': ['rounding'], 'generated/rate.ts': ['types/rate'], 'generated/bill.ts': ['charge'],
    'generated/credit.ts': ['types/credit'], 'generated/ledger.ts': ['posting']
  }
  if (['bundles', 'map-restore'].includes(orderMode) && dense) {
    for (const folder of ['shipping', 'inventory', 'catalog']) {
      dense.push(`${folder}/types/item.ts`, `${folder}/model.ts`, `${folder}/views/Item.tsx`, `${folder}/item.test.ts`, `${folder}/generated/item.ts`)
    }
    dependencies['quote.ts'].push('catalog/types/item')
  }
  const imports = [null, './types/quote', '../quote', './quote']
  text = JSON.stringify({
    ...source, id: q.get('orderOther') ? 'seed-review-order-other' : 'seed-review-order', title: 'Quote lookup', summary: '',
    repo: orderMode === 'review-md' && q.get('gh') !== 'remote' ? { base: 'main', head: 'a'.repeat(40), headSha: 'a'.repeat(40) } : (['refined', 'retry'].includes(orderMode) || (['model-pr', 'bundles'].includes(orderMode) && q.get('gh') === 'checkout')) ? { base: 'b'.repeat(40), head: 'a'.repeat(40), headSha: 'a'.repeat(40) } : undefined,
    github: (['head', 'model-pr'].includes(orderMode) || (['bundles', 'review-md'].includes(orderMode) && q.get('gh'))) ? source.github : undefined,
    findings: orderMode === 'bundles' ? [{ id: 'quote-finding', file: 'quote.ts', line: 2, title: 'Quote skips a retry', severity: 'major', message: 'Handle a transient failure.' }] : orderMode === 'findings' ? [{ id: 'review-order-finding', file: 'src/quote.ts', line: 2, title: 'Retry can fail', severity: 'major', message: 'Handle the retry failure.' }] : [],
    notes: [],
    files: (dense || paths).map((path, i) => ({
      path, hunks: [{ header: '@@ -1,2 +1,2 @@', lines: [
        ...(dense ? (dependencies[path] ?? []).map((dep, j) => ({ type: 'ctx', oldNo: j + 3, newNo: j + 3, text: `import '${'../'.repeat(path.split('/').length - 1) || './'}${dep}'` })) : []),
        { type: 'ctx', oldNo: 1, newNo: 1, text: !dense && imports[i] ? `import { quote } from '${imports[i]}'` : '// Quote lookup' },
        { type: 'del', oldNo: 2, text: 'export const quote = loadQuote()' },
        { type: 'add', newNo: 2, text: 'export const quote = loadQuote({ retry: 1 })' }
      ] }]
    }))
  })
  // Scene review-md return: the file as it is on disk when the tab comes back.
  text = sessionStorage.getItem('away') ?? text
}
let diffReads = 0
let selectionTimedOut = false
// ?persist=1: storage outlives a reload, as orca.storage outlives an editor tab Orca tore down (scene tabswitch).
const mem = (q.get('persist') && JSON.parse(sessionStorage.getItem('mem') ?? 'null')) || { 'cursor.tutorial': 'done', 'cursor.tagSeen': 3, focusMode: false }
if (!q.has('order')) mem['verdict.reviewOrder.guide'] = true
const settings = { cursorColor: q.get('color') ?? 'purple', cursorLevel: q.get('level') ?? 'normal', defaultDiffMode: q.get('mode') ?? 'unified', directorTrace: true, changedBehavior: false }
const behaviorScenario = q.get('behavior')
if (['staged', 'partial'].includes(behaviorScenario)) {
  const full = JSON.parse(text)
  full.repo = { base: full.github.baseSha, head: full.github.headSha }
  const stage = (n) => JSON.stringify({ ...full, files: full.files.map((file, i) => {
    const { hunks, ...unread } = file
    return i < n ? file : unread
  }) })
  text = stage(behaviorScenario === 'partial' ? full.files.length - 1 : 0)
  window.__stageBehavior = (n) => {
    window.__replace(stage(n))
    if (n === Infinity) window.__finishDiff?.({ files: full.files })
  }
}
if (behaviorScenario === 'decided') {
  const doc = JSON.parse(text)
  for (const finding of doc.findings) finding.decision = { state: 'accepted', at: '2026-12-18T09:00:00Z' }
  text = JSON.stringify(doc)
}
// Two hunks, one note each (old side, new side). With the finding, the second one changes a single line: old 13 and new 10 are one row.
const lineEnd = behaviorScenario?.startsWith('line-end')
const longBehavior = "  if (code === 'TEN') return Math.max(MINIMUM_TOTAL_FOR_THE_ORDER, total - 10)"
const longRemovedBehavior = "    sum += item.price * item.qty // The old calculation also took negative quantities into the subtotal before applying the tax, the discounts, and the receipt rounding."
if ((['column', 'long-delete'].includes(behaviorScenario) || behaviorScenario?.startsWith('range')) || behaviorScenario?.startsWith('title') || lineEnd) {
  const doc = JSON.parse(text)
  const { hunks } = doc.files.find((f) => f.path === 'src/cart.ts')
  hunks.splice(0, 1, { header: '@@ -1,10 +1,7 @@', lines: hunks[0].lines.slice(0, 13) }, { header: '@@ -11,6 +8,7 @@', lines: hunks[0].lines.slice(13) })
  // Wrapped, the new side is the higher one, though the old side's code goes on for more lines.
  if (behaviorScenario === 'range-wrap') {
    const words = (n) => ` // ${Array.from({ length: n }, (_, i) => `part${i}`).join(' ')}`
    hunks[0].lines.find((l) => l.newNo === 4).text += words(60)
    if (q.get('mode') === 'unified') hunks[0].lines.find((l) => l.oldNo === 7).text += words(50)
  }
  // The end of its code changes only its indentation, and folds to one row but for the three lines beside a real change.
  if (behaviorScenario === 'range-folded') {
    const body = ['if (sum < 0) {', '  warn(sum)', '  log(sum)', '  sum = 0', '}', 'finish(sum)', 'close(sum)']
    const lines = (type, texts, no) => texts.map((text, i) => ({ type, [type === 'del' ? 'oldNo' : 'newNo']: no + i, text }))
    hunks[0] = { header: '@@ -1,13 +1,10 @@', lines: [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'export function pay(sum: number) {' },
      ...lines('del', ['  // Send it.', '  let tries = 1', '  retry(tries)', '  send(1)', ...body.map((x) => `  ${x}`)], 2), ...lines('add', ['  send(2)', ...body.map((x) => `      ${x}`)], 2), { type: 'ctx', oldNo: 13, newNo: 10, text: '}' }] }
    hunks[1].header = '@@ -14,6 +11,7 @@'
    for (const l of hunks[1].lines) for (const no of ['oldNo', 'newNo']) if (l[no]) l[no] += 3
  }
  if (lineEnd) hunks[1].lines.find((l) => l.newNo === 10).text = longBehavior
  if (behaviorScenario?.startsWith('line-end-delete')) hunks[0].lines.find((l) => l.oldNo === 6).text = longRemovedBehavior
  if (['line-end-delete-scroll', 'line-end-delete-end', 'long-delete'].includes(behaviorScenario)) {
    // More deleted lines below it than the file's sticky head covers. `end`: they go on to the end of the last file.
    const end = behaviorScenario === 'line-end-delete-end', more = end || behaviorScenario === 'long-delete' ? 60 : 6
    const { lines } = hunks[0], at = lines.findIndex((l) => l.oldNo === 6) + 1
    for (const l of hunks.flatMap((h) => h.lines)) if (l.oldNo > 6) l.oldNo += more
    lines.splice(at, 0, ...Array.from({ length: more }, (_, i) => ({ type: 'del', oldNo: 7 + i, text: `    count += ${i}` })))
    // Wrapped, one of them is higher than the screen.
    if (!end && q.get('wrap') === 'on') lines[at + 1].text = '// ' + Array.from({ length: 400 }, (_, i) => `part${i}`).join(' ')
    hunks[0].header = `@@ -1,${10 + more} +1,7 @@`
    hunks[1].header = `@@ -${11 + more},6 +8,7 @@`
    if (end) {
      hunks[0].lines = [...lines.slice(0, at), ...lines.filter((l) => l.type === 'add'), ...lines.slice(at, at + more)].sort((a, b) => (a.type === 'add') - (b.type === 'add'))
      hunks[0].header = `@@ -1,${6 + more} +1,5 @@`
      hunks.length = 1
      doc.files = doc.files.filter((f) => f.path === 'src/cart.ts')
    }
  }
  if (doc.findings.length) {
    hunks[1].header = '@@ -11,6 +8,6 @@'
    hunks[1].lines = hunks[1].lines.filter((l) => l.newNo !== 11).map((l) => (l.newNo > 11 ? { ...l, newNo: l.newNo - 1 } : l))
  }
  if (['line-end-below', 'line-end-down'].includes(behaviorScenario)) {
    const hunk = hunks[1]
    const tail = [
      '  // Round the total for the receipt.',
      '  // Pass the rounded amount to billing.',
      '  // Check the subtotal against the receipt.',
      '  // Record the total for the sales report.',
    ]
    hunk.lines.push(...tail.map((text, i) => ({ type: 'ctx', oldNo: 17 + i, newNo: (doc.findings.length ? 14 : 15) + i, text })))
    hunk.header = `@@ -11,10 +8,${doc.findings.length ? 10 : 11} @@`
  }
  text = JSON.stringify(doc)
}
// Another hunk far below with the same TEN change, too long for one prompt.
if (behaviorScenario === 'ask-twins') {
  const doc = JSON.parse(text)
  const { hunks } = doc.files.find((f) => f.path === 'src/cart.ts')
  const [del, add] = ['del', 'add'].map((type) => hunks[0].lines.find((l) => l.type === type && l.text.includes("'TEN'")).text)
  hunks.push({ header: '@@ -60,71 +58,71 @@', lines: [{ type: 'del', oldNo: 60, text: del }, { type: 'add', newNo: 58, text: add },
    ...Array.from({ length: 70 }, (_, i) => ({ type: 'ctx', oldNo: 61 + i, newNo: 59 + i, text: `  const total${i} = subtotal(items) // evidence line ${i} ${'.'.repeat(20)}` }))] })
  text = JSON.stringify(doc)
}
// default: a person who never set it gets the manifest's default (real.mjs passes it), as from Orca.
if (behaviorScenario) settings.changedBehavior = behaviorScenario === 'default' ? q.get('behaviorDefault') === 'true' : !['off', 'toggle'].includes(behaviorScenario)
const settingEvents = new Set()
const setSetting = (key, value) => {
  settings[key] = value
  for (const listener of settingEvents) listener({ key })
}
if (behaviorScenario) {
  window.__behaviorSetting = (value) => setSetting('changedBehavior', value)
  window.__behaviorCursor = (value) => setSetting('cursorLevel', value)
}
const disposable = { dispose() {} }
const stored = []
const SKILLS = [
    { name: 'code-review', description: '변경한 코드에서 잘못된 동작을 찾아요.' },
    { name: 'security-review', description: '보안 취약점을 검토해요' },
    { name: 'ponytail:ponytail-review', description: '로직·안전·부하·테스트·필요성을 평가해요' },
    { name: 'simplify', description: '코드를 재사용하거나 단순화할 방법을 제안해요.' },
    // The agent names self-review too; its SKILL.md (skills.scan) says user-only, and that wins.
    { name: 'self-review', description: '에이전트가 실행할 수 있는 스킬이에요.' }]
window.__log = []
const handlers = {
  // PR mode: a fixture warm-up (start order and one summary for the recorded sandbox PR).
  'director.open': async ({ brief }) => {
    if (q.get('selectionSlow')) {
      await new Promise((r) => setTimeout(r, 9000))
      window.__log.push({ directorReady: performance.now() })
    }
    return ((window.__opens = (window.__opens ?? 0) + 1), q.get('director') === 'off' ? { available: false, model: '', effort: '', reason: 'harness' } : { available: true, model: 'stub', effort: 'low', trace: 'on', ...(brief.pr ? { prWarm: { start: [{ path: 'src/cart.ts', reason: '핵심 변경 · 스레드 2개' }, { path: 'src/checkout.ts', reason: 'cart를 호출하는 새 파일' }, { path: 'src/text.ts', reason: '금액 표시 형식' }], summaries: { 'src/cart.ts#0': '할인 금액에 하한을 두고 VIP 할인을 추가해요' } } } : {}) })
  },
  'director.plan': async ({ screen, selectionId, key }) => {
    window.__log.push({ plan: screen.event.kind, at: performance.now(), sel: screen.event.sel, near: screen.event.near, shown: screen.event.shown, head: screen.head, key, selectionId })
    const e = screen.event
    // A canned refinement, delayed like the measured Haiku median, only to show where it lands.
    if (e.kind !== 'select' || q.get('director') === 'off') return { cues: [], dropped: [], source: 'director', ms: 5 }
    await new Promise((r) => setTimeout(r, q.get('selectionSlow') && selectionId ? 3000 : 1300))
    const sel = e.sel
    if (sel.where !== 'code' && !selectionId) return { cues: [], dropped: [], source: 'director', ms: 1300 }
    const lines = { kind: 'lines', path: sel.path, side: sel.side, line: sel.line, endLine: sel.endLine }
    if (selectionId && q.get('director') === 'timeout' && !selectionTimedOut) {
      selectionTimedOut = true
      return { cues: [], dropped: [], source: 'fallback', reason: 'timeout', ms: 1300 }
    }
    if (selectionId && q.get('answerBox')) return { cues: [{ form: 'label', text: '```mermaid\nflowchart LR\n A["other.ts:3"] --> B[Return]\n```' }], dropped: [], source: 'director', ms: 1300 }
    if (selectionId) return { cues: [{ form: 'label', text: '수량을 0 이상으로 제한해요. 음수 수량으로 장바구니 소계가 줄지 않도록 한 거예요.' }], dropped: [], source: 'director', ms: 1300 }
    return { cues: [{ id: 'director:sel:0', form: 'label', target: lines, text: q.get('say') ?? '이 값이 지적 8의 근거예요', durationMs: 4000, priority: 40 }], dropped: [], source: 'director', ms: 1300 }
  },
  'cursor.trace': async ({ entries }) => (window.__log.push(...entries), null),
  'cursor.debug': async ({ reason }) => (console.debug(`[debug] cursor: ${reason}`), { ok: true }),
  'review.status': async () => null,
  // ?home=1: the review's workspace is known (the 리뷰 스킬 cache and background list need it).
  // ?home=remote: the review's workspace is on an SSH host (the worker refuses it by name).
  'review.bind': async ({ chosen }) => {
    if (q.get('home') === 'remote') throw new Error('\u2063i18n:workspace.remote{"name":"feature","host":"ssh:devbox"}')
    // Two workspaces hold the review (HOME_WS=ambiguous): the person picks this tab's file, and that one binds.
    if (q.get('home') === 'ambiguous' && !chosen) return { choose: ['sample', 'sample-fix'].map((ws) => ({ file: `/Users/me/work/${ws}/.orca/reviews/sample${REVIEW_EXT}`, rel: `.orca/reviews/sample${REVIEW_EXT}`, ws })) }
    if (q.get('home') === 'drafts-late' && !sessionStorage.getItem('draft-bind-done')) {
      await new Promise((resolve) => { window.__releaseDraftBind = resolve })
      sessionStorage.setItem('draft-bind-done', '1')
    }
    if (['drafts', 'drafts-late'].includes(q.get('home'))) return { file: '/ws/sample/.orca/reviews/' + q.get('file'), workspacePath: '/ws/sample' }
    return q.get('home') ? { file: `/Users/me/work/sample/.orca/reviews/sample${REVIEW_EXT}`, workspacePath: '/ws/sample' } : {}
  },
  // The background claude -p list (src/skills.ts listArgs), as slow as measured (about 6.5 s, shortened).
  'skills.list': async () => (await new Promise((r) => setTimeout(r, 2500)), { agent: 'claude', list: SKILLS }),
  // The skill folders' review skills (src/agent-session.ts): one only a person may start, typed as /name.
  'skills.scan': async () => ({ list: [{ name: 'self-review', description: 'PR을 열기 전에 브랜치를 직접 리뷰해요.', userOnly: true }, { name: 'code-review', description: '파일에 저장된 설명이에요. 에이전트의 설명이 우선이에요.' }] }),
  // The linked session reports through review_skills_report (an outside write) a while later.
  'skills.ask': async ({ session }) => (setTimeout(() => window.__replace?.(JSON.stringify({ ...JSON.parse(window.__text), skills: { session, at: '2026-12-18T10:00:00Z', list: SKILLS } })), Number(q.get('askMs') ?? 6000)), { agent: 'claude', terminalId: session }),
  'checks.pr': async () => ({ items: [] }),
  'delta.snap': async () => ({}),
  'delta.changes': async () => ({ files: [] }),
  'explain.changedBehavior': async ({ url, head, hunks }) => {
    if (!q.has('behavior')) return {}
    window.__behavior = { count: (window.__behavior?.count ?? 0) + 1, card: !!document.querySelector('.ac-start.in:not([hidden])'), review: !!document.querySelector('.file-head') }
    if (['retry-off', 'retry-head'].includes(behaviorScenario) && window.__behavior.count === 1) {
      // A second, so it does not come while compare.mjs takes a record.
      throw Object.assign(new Error('retry later'), { code: 'rate_limited', retryAfterMs: 1000 })
    }
    await new Promise((done) => { window.__finishBehavior = done })
    if (behaviorScenario === 'failed') throw Error('stub request failed')
    if (behaviorScenario === 'malformed') return { checks: { notAnArray: true } }
    const eng = q.get('locale') === 'en'
    const hasFinding = file.includes('-finding')
    const quantity = eng ? { before: 'Negative quantities lowered the subtotal.', after: 'Negative quantities count as zero.' }
      : { before: '음수 수량은 소계를 낮췄어요.', after: '음수 수량은 0으로 계산돼요.' }
    const ten = eng ? { before: 'The total could go negative after the TEN discount.', after: 'The TEN discount never takes the total below zero.' }
      : { before: 'TEN 할인 후 금액이 음수가 될 수 있었어요.', after: 'TEN 할인 후 금액은 0 밑으로 내려가지 않아요.' }
    const vip = eng ? { before: 'The VIP code gave no discount.', after: 'The VIP code takes 20% off.' }
      : { before: 'VIP 코드에 할인이 없었어요.', after: 'VIP 코드로 20% 할인해요.' }
    const checks = [
      ['delete', 'ask-delete'].includes(behaviorScenario) ? { hunk: 'src/cart.ts#0', basis: "  if (code === 'TEN') return total - 10", text: 'The old TEN path subtracted ten without a floor.', before: 'The TEN path subtracted ten without a floor.', after: '' }
      : hasFinding ? { hunk: 'src/cart.ts#0', basis: '  // Quantities below zero count as zero.', text: eng ? 'Negative quantities used to lower the subtotal, but now count as zero.' : '전에는 음수 수량이 소계를 낮췄지만 이제 0으로 계산돼요.', ...quantity }
      : innerWidth < 900 && behaviorScenario !== 'note' ? { hunk: 'src/cart.ts#0', basis: "  if (code === 'VIP') return total * 0.8", text: '전에는 VIP 코드에 할인이 없었지만 이제 20% 할인해요.', ...vip }
      : { hunk: 'src/cart.ts#0', basis: "  if (code === 'TEN') return Math.max(0, total - 10)", text: eng ? 'The TEN discount could go negative before, but now stops at zero.' : '전에는 TEN 할인 후 음수가 됐지만 이제 0에서 멈춰요.', ...ten },
      { hunk: 'src/cart.ts#0', basis: '  return invented', text: 'Invalid quote' }
    ]
    // A note on the finding's own new line is not shown, so the note that shares its row is the old side's (old 13, new 10).
    if ((['column', 'long-delete'].includes(behaviorScenario) || behaviorScenario?.startsWith('range')) || behaviorScenario?.startsWith('title')) checks.splice(0, 2, ...hasFinding ? [
      { hunk: 'src/cart.ts#1', basis: "  if (code === 'TEN') return total - 10", text: 'The TEN discount could go negative before, but now stops at zero.', ...ten },
      { hunk: 'src/cart.ts#0', basis: '  // Quantities below zero count as zero.', text: 'Negative quantities used to lower the subtotal, but now count as zero.', ...quantity }
    ] : [
      { hunk: 'src/cart.ts#0', basis: '    sum += item.price * item.qty', text: 'Negative quantities used to lower the subtotal, but now count as zero.', ...quantity },
      { hunk: 'src/cart.ts#1', basis: "  if (code === 'VIP') return total * 0.8", text: 'The VIP code had no discount before, but now takes twenty percent off.', ...vip }
    ])
    if (behaviorScenario?.startsWith('title')) checks.push({
      hunk: 'src/text.ts#0', basis: '  return `$${n.toFixed(2).replace(".00", "")}`',
      text: eng ? 'Whole dollar amounts omit cents.' : '정수 금액에서 센트 표기를 생략해요.',
      before: eng ? '$10 was shown as $10.00.' : '10달러를 $10.00으로 표시했어요.',
      after: eng ? '$10 is shown without cents.' : '10달러를 $10으로 표시해요.'
    })
    if (lineEnd) checks.splice(0, checks.length,
      { hunk: 'src/cart.ts#1', basis: longBehavior, text: eng ? 'Totals stop at the minimum.' : '할인한 금액이 최솟값에서 멈춰요.', ...ten },
      behaviorScenario?.startsWith('line-end-delete')
        ? { hunk: 'src/cart.ts#0', basis: longRemovedBehavior, text: eng ? 'Negative quantities lowered the subtotal.' : '음수 수량이 소계를 낮췄어요.', ...quantity }
        : { hunk: 'src/cart.ts#0', basis: '  // Quantities below zero count as zero.', text: eng ? 'Negative quantities now count as zero.' : '음수 수량을 0으로 계산해요.', ...quantity })
    // Its code: old 4-8 and new 4-5, cited in the middle. The other one's new lines are not in its hunk, so that range is left out.
    if (behaviorScenario?.startsWith('range')) {
      Object.assign(checks[0], { old: [4, 8], now: [4, 5] })
      checks[1] = { hunk: 'src/cart.ts#1', basis: "  if (code === 'TEN') return total - 10", text: 'The TEN discount could go negative before, but now stops at zero.', ...ten, old: [13, 13], now: [90, 91] }
      // The new side's code ends lower: past unchanged code, and past the rows that the old side does not have. The second one's lines have a comment too.
      if (behaviorScenario === 'range-lower') [checks[0].now, checks[1].now] = [[4, 7], [10, 11]]
      if (behaviorScenario === 'range-folded') Object.assign(checks[0], { basis: '  send(1)', old: [5, 12], now: [2, 9] })
    }
    if (behaviorScenario === 'ask-twins') checks[1] = { ...checks[0], hunk: 'src/cart.ts#1' }
    const identity = JSON.stringify([url, head, hunks.map(({ hunk, header, lines }) => [hunk, header, lines])])
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity))
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    mem[`changed-behavior:v3:${hex}`] = checks
    sessionStorage.setItem('mem', JSON.stringify(mem))
    return { checks }
  },
  'explain.warm': async () => null,
  'review.refreshDiff': async () => {
    if (behaviorScenario === 'staged') return new Promise((done) => { window.__finishDiff = done })
    if (seeded) return { files: seeded.files }
    if (!q.get('nohunks')) return { files: [] }
    await new Promise((r) => setTimeout(r, 1500))
    if (q.get('nohunks') === 'fail' && !diffReads++) throw new Error('git diff exited with code 128')
    return { files: JSON.parse(await (await fetch('./' + file)).text()).files }
  },
  'file.read': async ({ ref, path }) => {
    if (markdown) {
      ;(window.__markdownReads ??= []).push({ ref, path })
      await window.__markdownHold
      if (window.__markdownFail === path) throw new Error('Preview fixture read failed')
      return { text: markdown.read({ ref, path }) }
    }
    if (!syntax) return { text: '' }
    ;(window.__syntaxPaths ??= []).push(path)
    await new Promise((resolve) => (window.__syntaxReads ??= []).push(resolve))
    return { text: ref.includes('...') ? syntax.source.base : syntax.source.head }
  },
  ...(markdown ? { 'file.picture': async ({ ref, path }) => {
    ;(window.__markdownPictures ??= []).push([ref, path])
    if (ref === '8'.repeat(40)) return {}
    if (ref.startsWith('d')) await new Promise(resolve => { window.__releasePicture = resolve })
    const canvas = Object.assign(document.createElement('canvas'), { width: 260, height: 340 })
    const context = canvas.getContext('2d')
    context.fillStyle = ref.startsWith('d') ? 'blue' : 'black'
    context.fillRect(0, 0, 24, 16)
    return { data: canvas.toDataURL() }
  } } : {}),
  // ?order=review-md: a project whose REVIEW.md speaks of the order; held back while `hold-rules` is set, as a first read is; `long-reason`: a path stands in for a reason; `first-pattern`: other files to read first.
  'review.rules': async (input) => {
    // Scene review-md-draft: the answer it wants (null: a read that failed).
    const wanted = sessionStorage.getItem('rules-answer')
    if (wanted) return JSON.parse(wanted)
    if (q.get('order') !== 'review-md') return null
    window.__rulesAsked = input
    if (sessionStorage.getItem('hold-rules')) await new Promise((resolve) => { window.__releaseRules = resolve })
    return { hash: sessionStorage.getItem('first-pattern') ?? 'seeded', text: 'seeded', rules: [
      { pattern: sessionStorage.getItem('first-pattern') ?? 'apps/*/src/services/**/domain/**', target: 'first', reason: sessionStorage.getItem('long-reason') ? 'apps/shop-api/src/services/order/domain/aggregates/orderLineCalculationAndRoundingRulesForEveryCurrencyWeSell.ts' : '업무 규칙이 여기에 있음' },
      { pattern: 'apps/*/src/routes/**', target: 'skim', reason: '테스트와 validation이 자동으로 적용됨' }
    ] }
  },
  // Scene review-md-draft sets what the worker knows of the draft.
  'skills.draft': async () => JSON.parse(sessionStorage.getItem('draft-answer') ?? '{}'),
  // A checkout review whose branch has no PR (gh-stub.js replaces this with the recorded sandbox PR).
  'gh.load': async () => { throw new Error('\u2063i18n:gh.err.noPr') },
  'gh.asks': async () => ({}),
  'gh.view': async () => ({ ok: true }),
  'agent.attach': async () => ({ workspace: { id: 'ws1', name: 'sample' }, next: null })
}
// ?real=1 (REAL_DIRECTOR=1 node real.mjs …): the real director and claude CLI, run by real.mjs.
if (q.get('real')) for (const name of ['open', 'plan']) handlers[`director.${name}`] = async (input) => (name === 'plan' && window.__log.push({ plan: input.screen.event.kind, at: performance.now() }), (await fetch(`/director/${name}`, { method: 'POST', body: JSON.stringify(input) })).json())
const modelPr = q.get('order') === 'model-pr'
let orderAttempts = 0
const editorRequestBody = (input) => {
  if (!/^[A-Za-z0-9-]{8,80}$/.test(input.verdictFrame ?? '')) throw new Error('handoff.olderTab')
  const { verdictFrame, ...body } = input
  return requestBody(body)
}
if (modelPr) handlers['review.orderStatus'] = async (input) => {
  const body = editorRequestBody(input)
  const result = await (await fetch('/selection/review.orderStatus', { method: 'POST', body })).json()
  if (result.output?.ok) window.__orderStatus = input.reason
}
if (['refined', 'retry', 'model-pr'].includes(q.get('order'))) handlers['review.order'] = async (input) => {
  const body = modelPr ? editorRequestBody(input) : JSON.stringify(input)
  if (modelPr && ++orderAttempts === 1) throw Object.assign(new Error('plugin worker is not running'), { code: 'unavailable', retryable: true })
  await new Promise((resolve) => { window.__releaseOrder = resolve })
  const response = await fetch('/selection/review.order', { method: 'POST', body })
  const { output, error } = await response.json()
  if (error) throw new Error(error)
  return output
}
if (q.get('selection')) {
  const names = q.get('selection') === 'limit' ? ['director.open', 'director.plan', ...(q.has('behavior') ? ['explain.changedBehavior'] : [])] :
    ['cursor.selectionTrace', ...(q.get('selection') === 'live' ? ['director.open', 'director.plan', 'explain.warm', 'explain.ask'] : [])]
  for (const name of names) handlers[name] = async (input) => {
    const response = await fetch(`/selection/${name}`, { method: 'POST', body: JSON.stringify(input) })
    let pending = ''
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      pending += chunk
      const lines = pending.split('\n')
      pending = lines.pop()
      for (const line of lines) {
        const item = JSON.parse(line)
        if (item.error) throw new Error(item.error)
        if (!item.name) return item.output
        window.__log.push(item)
        if (item.name === 'storage') {
          mem[item.data.key] = item.data.value
          for (const handle of stored) handle({ key: item.data.key })
        }
        for (const handle of window.__pon?.[item.name] ?? []) handle(item.data)
      }
    }
  }
}
if (file === `get-started${REVIEW_EXT}`) {
  let signedIn = false
  let reviewState
  let checks = 0
  handlers['welcome.github'] = async () => {
    if (++checks === 1) await new Promise((resolve) => { window.__checkWelcome = resolve })
    return signedIn ? {} : { error: '\u2063i18n:gh.err.' + (window.__welcomeMissingGh ? 'noGh' : 'auth') }
  }
  handlers['welcome.review'] = async ({ action }) => {
    if (action === 'start') {
      window.__welcomeStarts = (window.__welcomeStarts ?? 0) + 1
      reviewState = 'working'
    }
    if (action === 'open') window.__welcomeOpened = true
    return reviewState ? { state: reviewState } : signedIn ? { branch: 'feature/login', count: 12 } : { error: '\u2063i18n:welcome.noChanges' }
  }
  window.__welcomeReady = () => { signedIn = true }
  window.__welcomeDone = () => {
    reviewState = 'ready'
    for (const handle of window.__pon?.['welcome.done'] ?? []) handle({ workspacePath: '/ws/sample' })
  }
  handlers['agent.picker'] = async () => ({ choice: { id: 'claude' }, agents: [{ id: 'claude', name: 'Claude', default: true }] })
  handlers['gh.prInfo'] = async () => ({ github: { owner: 'sample', repo: 'test', number: 42 }, title: 'Seeded PR', headRef: 'feature/login', projects: [] })
  handlers['gh.openPr'] = async ({ url }) => (window.__welcomePr = url, { file: 'pr' + REVIEW_EXT })
}
window.__handlers = handlers
if (q.get('gh')) {
  if (panel) {
    const { headSha, mergeBase } = JSON.parse(text).repo
    window.__flowRefs = { headSha, baseSha: mergeBase, mergeBase }
  }
  const { head } = await import('./gh-stub.js?' + Date.now())
  if (behaviorScenario === 'range-wrap') Object.assign(window.__gh.threads().find((x) => x.path === 'src/cart.ts' && x.line), q.get('mode') === 'unified' && { line: 7, startLine: null, diffSide: 'LEFT', startDiffSide: null })
  if (q.get('order') === 'head') window.__gh.viewed['src/types/quote.ts'] = 'VIEWED'
  // A checkout review whose diff is the PR's: pinned to its head.
  const r = JSON.parse(text)
  if (q.get('answerSelf')) {
    r.repo = { base: r.github.baseSha, head: r.github.headSha }
    delete r.github
    text = JSON.stringify(r)
    handlers['gh.load'] = async () => { throw new Error('No PR for this checkout') }
  }
  if (!panel && !q.get('answerSelf') && q.get('gh') === 'checkout' && r.repo) text = JSON.stringify({ ...r, repo: { headSha: head, ...r.repo } })
}
// The scenes ask-left and file-ask, with a PR or without one: no question is answered in the frame that sent it, a reopened one asks how it ended (window.__sent, __refused).
// Session keys: ask-offline (GitHub cannot be read), ask-unkept (the worker does not keep the view).
window.__askLeft = () => {
  sessionStorage.setItem('ask-left', '1')
  window.__sends = 0
  window.__ended = []
  Object.assign(window.__handlers, {
    'gh.view': ({ key, view }) => sessionStorage.getItem('ask-unkept') ? { ok: false } : (sessionStorage.ghView = JSON.stringify({ key: key ?? JSON.parse(sessionStorage.ghView ?? '{}').key, view }), { ok: true }),
    'gh.asks': () => (sessionStorage.ghView ? { view: JSON.parse(sessionStorage.ghView).view } : {}),
    ...(sessionStorage.getItem('ask-offline') ? { 'gh.load': async () => { throw new Error('\u2063i18n:gh.err.network{"detail":"offline"}') } } : {}),
    'agent.ask': ({ id }) => (window.__sends++, sessionStorage.askId = id, new Promise(() => {})),
    'agent.asked': ({ id }) => (window.__ended.push(id), new Promise((ok, no) => { window.__sent = ok; window.__refused = no }))
  })
}
if (sessionStorage.getItem('ask-left')) window.__askLeft()
if (q.get('prLauncher')) {
  handlers['gh.isPrLauncher'] = async () => q.get('prLauncher') === 'launcher'
  handlers['gh.prInfo'] = async () => ({ github: { owner: 'sample', repo: 'test', number: 42 }, title: 'Seeded PR', headRef: 'feature/login', projects: [] })
  handlers['gh.openPr'] = async ({ url, focused }) => (window.__openedPr = { url, focused }, { file: 'pr' + REVIEW_EXT })
}
// ?live=<port>: gh.* go to scripts/shots/live.ts, the worker's real requests against GitHub (a sandbox PR).
if (q.get('live'))
  for (const n of ['gh.load', 'gh.reload', 'gh.page', 'gh.mutate', 'gh.fresh', 'gh.avatar', 'gh.picture', 'answer.part'])
    handlers[n] = async (input) => {
      const r = await (await fetch(`http://127.0.0.1:${q.get('live')}/${n}`, { method: 'POST', body: JSON.stringify(input ?? {}) })).json()
      if (r.error) throw new Error(r.error)
      return r.ok
    }
if (panel) {
  for (const name of ['review.status', 'review.bind', 'review.reload', 'review.diskText', 'review.handoff', 'review.refreshDiff', 'file.read', 'agent.attach', 'agent.ask', 'agent.cancel', 'upload.part', 'answer.part'])
    handlers[name] = (input) => rpc(name, input)
  handlers['review.reload'] = async (input) => {
    const data = await rpc('review.reload', input)
    // Let the frame process the inline snapshot before the test inspects the editable buffer.
    requestAnimationFrame(() => { window.__flowReloads = (window.__flowReloads ?? 0) + 1 })
    return data
  }
  // Background skills and standalone explainers are outside the attached-agent flow.
  handlers['skills.list'] = handlers['skills.scan'] = async () => ({ list: [] })
}
globalThis.orca = {
  locale: q.get('locale') ?? 'ko',
  on: (event, handle) => ((window.__on ??= {})[event] ??= []).push(handle) && disposable,
  // ?wrap=on: Orca's editor typography with word wrap on (the owner's setting), through the real host call.
  host: { has: (n) => n === 'editor.readTypography' && (q.get('wrap') === 'on' || Boolean(q.get('explainLineHeight'))), call: async () => ({ cssFontFamily: 'Menlo, monospace', fontSize: 13, lineHeight: Number(q.get('explainLineHeight')) || 20, fontLigatures: false, wordWrap: q.get('wrap') === 'on' ? 'on' : 'off' }) },
  storage: { get: async (k) => {
    if (k.startsWith('draft:') && sessionStorage.getItem('hold-draft-read')) {
      await new Promise((resolve) => {
        window.__releaseDraftRead = () => { sessionStorage.removeItem('hold-draft-read'); resolve() }
      })
    }
    // Scene review-md return: a review that is left while it still loads.
    if (k.startsWith('cost:') && sessionStorage.getItem('hold-cost')) await new Promise(() => {})
    return mem[k] ?? null
  }, set: async (k, v) => void (requestBody({ key: k, value: v }), (mem[k] = v), q.get('persist') && sessionStorage.setItem('mem', JSON.stringify(mem))), delete: async (k) => void (delete mem[k], q.get('persist') && sessionStorage.setItem('mem', JSON.stringify(mem))), keys: async () => Object.keys(mem), onDidChange: (fn) => (stored.push(fn), disposable) },
  settings: {
    get: async (k) => {
      if (k === undefined && window.__refuseSettings) throw Object.assign(new Error('rate limited'), { code: 'rate_limited', retryAfterMs: 200 })
      return k === undefined ? { ...settings } : settings[k]
    },
    set: async (k, v) => setSetting(k, v),
    onDidChange: (fn) => (settingEvents.add(fn), { dispose: () => settingEvents.delete(fn) })
  },
  plugin: {
    request: async (name, input) => {
      if (input !== undefined) requestBody(input)
      if (q.get('prLauncher') === 'launcher' && !window.__prWorkerReady) throw new Error('Worker unavailable')
      return hostAnswer(name, handlers[name] ? await handlers[name](input) : null)
    },
    on: (ev, fn) => (((window.__pon ??= {})[ev] ??= []).push(fn), disposable)
  },
  document: {
    onDidChange(cb) {
      cb({ content: { kind: 'text', text } })
      return disposable
    },
    async session({ decode, encode, merge }) {
      if (panel) {
        let disk = text
        let base = decode({ kind: 'text', text: disk }), value = base
        const listeners = new Set()
        const replace = (outside) => {
          const next = decode({ kind: 'text', text: outside })
          value = value === base ? next : merge(base, next, value)
          disk = window.__text = outside
          base = next
          listeners.forEach((fn) => fn(value))
        }
        let queue = Promise.resolve()
        const serial = (fn) => {
          const job = queue.then(fn)
          queue = job.catch(() => {})
          return job
        }
        window.__save = () => serial(async () => {
          for (let i = 0; value !== base && i < 5; i++) {
            const mine = value
            const content = encode(mine)
            decode(content) // Orca acknowledges the bytes it queued for autosave.
            const result = await rpc('host.write', { base: disk, text: content.text })
            if (result.disk !== undefined) replace(result.disk)
            else {
              base = mine
              disk = window.__text = content.text
            }
          }
          if (value !== base) throw new Error('headless save: disk did not settle')
        })
        window.__review = () => value.review
        window.__text = disk
        // A single host poll delivers worker posts and session replacements in order.
        const poll = () => serial(async () => {
          const update = await rpc('host.events')
          for (const { name, input } of update.posts) {
            if (name === 'review.diskChanged') window.__answerNotices = (window.__answerNotices ?? 0) + 1
            window.__pon?.[name]?.forEach((fn) => fn(input))
          }
          if (update.text !== undefined && update.text !== disk) replace(update.text)
        }).then(() => { timer = setTimeout(poll, 100) }, (e) => { throw e })
        let timer = setTimeout(poll, 100)
        return { get value() { return value }, readOnly: false, change(v) { value = v }, flush: window.__save, onReplace: (cb) => (listeners.add(cb), { dispose: () => listeners.delete(cb) }), dispose() { clearTimeout(timer); listeners.clear() } }
      }
      let value = decode({ kind: 'text', text })
      let base = value
      // window.__replace(text): an outside write (what the MCP tools do to the file), as Orca sends it.
      window.__text = text
      const listeners = new Set()
      window.__ackBuffer = () => {
        const content = encode(value)
        decode(content)
        if (q.get('persist') === 'marks') sessionStorage.setItem('review-document', content.text)
        return content.text
      }
      window.__replace = (t, mergeBuffer = false) => {
        const next = decode({ kind: 'text', text: (window.__text = t) })
        value = mergeBuffer && value !== base ? merge(base, next, value) : next
        base = next
        for (const cb of listeners) cb(value)
      }
      return { get value() { return value }, readOnly: false, change(v) { value = v; window.__doc = v }, flush: async () => {}, onReplace: (cb) => (listeners.add(cb), { dispose: () => listeners.delete(cb) }), dispose() { listeners.clear() } }
    }
  }
}
if (q.get('theme') === 'light') {
  // Orca's light theme variables (approximate), for the colour shots.
  document.documentElement.classList.remove('dark')
  Object.entries({ '--orca-background': '#ffffff', '--orca-foreground': '#1f2328', '--orca-muted-foreground': '#59636e', '--orca-border': '#d1d9e0', '--orca-popover': '#ffffff', '--orca-popover-foreground': '#1f2328', '--orca-card': '#f6f8fa', '--orca-accent': '#eef1f4', '--orca-accent-foreground': '#1f2328', '--orca-card-foreground': '#1f2328', '--orca-input': '#d1d9e0', '--orca-muted': '#f6f8fa', '--orca-ring': '#6e5ad6', '--orca-primary': '#2563eb', '--orca-primary-foreground': '#ffffff', '--orca-destructive': '#cf222e' }).forEach(([k, v]) => document.documentElement.style.setProperty(k, v))
} else document.documentElement.classList.add('dark')
await import('/.shots/main.js?' + Date.now()) // scripts/shots/build.sh; its ../vendor is the repo's
