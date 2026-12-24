import { REVIEW_EXT } from '../../src/build.mjs'
// Harness only: replays the recorded verdict-sandbox PR#1 (sandbox-pr1.rec.json, recorded through gh) as the
// worker's gh.* answers, with an in-memory GitHub that applies writes, so clicks show their real outcome.
// ?gh=remote (PR-URL review) | ?gh=checkout ; ?moved=1 makes the PR head move past the review's snapshot.
const q = new URLSearchParams(location.search)
const rec = window.__syntaxScenario === 'thread' ? (await import('./syntax.js')).recording
  : q.get('file') === `thread-scroll${REVIEW_EXT}` ? (await import('./thread-scroll.js')).recording
  : await (await fetch('./' + (q.get('rec') ?? 'sandbox-pr1.rec.json'))).json()
const pr = { ...rec.pr, ...window.__flowRefs }
export const head = rec.pr.headSha
// ?local=intent-late, or the seed's `hold` (scene viewed-fold): the first load waits for window.__loadPr().
if (q.get('local')?.startsWith('intent')) pr.body = 'Fewer failed payments'
const firstLoad = q.get('local') === 'intent-late' || JSON.parse(sessionStorage.getItem('seed') ?? '{}').hold ? new Promise((r) => { window.__loadPr = r }) : undefined
if (q.get('moved')) pr.headSha = 'c0ffee' + pr.headSha.slice(6)
let threads = structuredClone(rec.threads)
// ?local=merge: an approved PR; the scene puts what the merge read answers in window.__merge.
if (q.get('local') === 'merge') {
  Object.assign(pr, { isDraft: false, reviewDecision: 'APPROVED', baseRef: 'main' })
  window.__merge = { methods: ['MERGE', 'SQUASH', 'REBASE'], method: 'SQUASH', approvals: 1, checks: { passed: 12, running: 0, failing: [] } }
}
// Avatars: the recording has none; ?avatars=1 gives each comment one, and gh.avatar answers a drawn face
// (?avatars=fail answers nothing, so the initial stays).
if (q.get('avatars')) for (const t of threads) for (const c of t.comments) c.author && (c.avatarUrl = `https://avatars.githubusercontent.com/u/${c.author.length}?s=40&v=4`)
// ?left=1: a LEFT-side range on cart.ts's deleted lines (old 4-5), to see the old side marked.
if (q.get('left')) { const k = structuredClone(rec.threads[1]); threads.push({ ...k, id: 'PRRT_left', line: 5, startLine: 4, diffSide: 'LEFT', startDiffSide: 'LEFT', originalLine: 5, originalStartLine: 4, comments: k.comments.map((c) => ({ ...c, id: c.id + 'L', body: 'left range' })) }) }
const viewed = { ...rec.viewed }
let pendingId, n = 0
const now = () => new Date().toISOString()
// ?many=N: N more outdated threads (unresolved, so they show open), the first with a very long snippet line.
for (let i = 0; i < Number(q.get('many') ?? 0); i++) { const k = structuredClone(rec.threads[0]); threads.push({ ...k, id: 'PRRT_many' + i, isResolved: false, comments: k.comments.map((c) => ({ ...c, id: c.id + 'M' + i, body: `outdated #${i + 1}`, diffHunk: i ? c.diffHunk : c.diffHunk + '\n+  const veryLongLine = ' + JSON.stringify('x'.repeat(40) + ' '.repeat(1) + 'y'.repeat(260)) })) }) }
const pending = () => threads.flatMap((t) => t.comments).filter((c) => c.state === 'PENDING').length
const meta = () => ({ ...pr, ...(pendingId && pending() ? { pending: { id: pendingId, count: pending() } } : {}) })
const comment = (body) => ({ id: 'C_' + ++n, author: pr.viewer, body, createdAt: now(), url: pr.url, state: 'PENDING', viewerCanUpdate: true, viewerCanDelete: true })
// The worker's memory of an open tab, for the scenes that reopen one.
const keepsView = q.get('behavior')?.startsWith('ask') || ['conversation', 'pictures'].includes(q.get('local'))
const pieces = {}
// A copy, as from the worker: a later write never changes what the editor holds.
const answer = () => structuredClone({ key: `${pr.viewer}@${pr.owner}/${pr.repo}#${pr.number}`, pr: meta(), threads: threads.length, files: Object.keys(viewed).length, ...(window.__gh.postsFailed ? { postsFailed: window.__gh.postsFailed } : {}), first: { threads: { items: threads }, viewed: { items: Object.entries(viewed) }, posts: window.__gh.postsFailed ? { items: window.__gh.posts.filter((c) => c.review) } : pageOf(0) }, ...(keepsView && sessionStorage.getItem('gh-view') ? { view: JSON.parse(sessionStorage.getItem('gh-view')) } : {}) })
// Two a page, so the editor asks for the rest.
const pageOf = (from) => ({ items: window.__gh.posts.slice(from, from + 2), ...(from + 2 < window.__gh.posts.length ? { next: from + 2 } : {}) })
const slow = (ms) => new Promise((r) => setTimeout(r, ms))
const cold = sessionStorage.getItem('gh-cold') && new Promise((go) => { window.__readPr = go })
window.__gh = { pr, threads: () => threads, viewed, writes: [], posts: rec.posts ?? [] }
Object.assign(window.__handlers, {
  // The open dialog: ?local=none (no matching project), two (a choice), fork, fail (an error at checkout).
  'gh.prInfo': async ({ url }) => (await slow(200), { github: { owner: 'selenehyun', repo: 'verdict-sandbox', number: 1 }, title: 'Verdict sync test (do not merge)', headRef: 'feat/verdict-sync', cross: q.get('local') === 'fork', canPush: q.get('local') !== 'fork', projects: q.get('local') === 'none' ? [] : q.get('local') === 'two' ? [{ id: 'a', name: 'verdict-sandbox' }, { id: 'b', name: 'verdict-sandbox (2)' }] : [{ id: 'a', name: 'verdict-sandbox' }] }),
  'gh.openLocal': async () => {
    const say = (step) => (window.__pon?.['gh.localStep'] ?? []).forEach((f) => f({ step }))
    for (const step of ['fetch', 'create', 'checkout']) { say(step); await slow(900); if (step === 'checkout' && q.get('local') === 'fail') throw new Error("gh pr checkout: fatal: 'feat/verdict-sync' is already checked out at '/Users/me/verdict-sandbox'") }
    say('open'); await slow(500); return { file: 'x', workspaceId: 'ws-new', created: true }
  },
  ...(rec.plan ? {
    'gh.changePrepare': async ({ id }) => ({ token: id, ...rec.plan }),
    'gh.changeApply': async () => ({ state: 'sent', workId: 'work', workspaceId: 'ws1', workspace: rec.plan.branch, agent: 'claude', since: Date.now(), push: rec.plan.push, branch: rec.plan.branch })
  } : {}),
  // Attached pictures: the scene (LOCAL=pictures) puts them in window.__pictures and holds the answers with window.__pictureHeld.
  'gh.picture': async ({ id, asset }) => ((window.__pictureAsks ??= []).push([id, asset]), await window.__pictureHeld, window.__pictures?.[asset] ?? {}),
  'gh.avatar': async () => (q.get('avatars') === 'fail' ? {} : { data: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#6e40c9"/><circle cx="20" cy="16" r="8" fill="#f2cc60"/><rect x="8" y="27" width="24" height="13" rx="6" fill="#f2cc60"/></svg>') }),
  // sessionStorage.ghView: the view a scene kept before it reloads the page, for the account it was kept for, as the worker does.
  // sessionStorage 'gh-cold': no quick copy, and the PR is read only once the scene calls window.__readPr.
  'gh.load': async () => {
    await firstLoad, await cold, await slow(sessionStorage.getItem('gh-late') ? 1500 : 150)
    const got = answer(), kept = JSON.parse(sessionStorage.ghView ?? '{}')
    return { ...got, ...(rec.view ? { view: rec.view } : {}), ...(kept.key === got.key ? { view: kept.view } : {}) }
  },
  // Its quick copy has no view: that comes with gh.load.
  ...(q.get('local') === 'conversation' && !sessionStorage.getItem('gh-cold') ? { 'gh.peek': async () => { const { view, ...copy } = answer(); return copy } } : {}),
  // The seed's `copy`: the saved copy is shown before the held load.
  ...(JSON.parse(sessionStorage.getItem('seed') ?? '{}').copy ? { 'gh.peek': async () => answer() } : {}),
  'gh.checkout': async () => ({ ok: q.get('gh') === 'checkout' }),
  'gh.reload': async () => (await (window.__reloadHeld ?? slow(100)), answer()),
  'gh.page': async ({ kind, offset }) => (kind === 'posts' ? pageOf(offset) : { items: [] }),
  'gh.mergeInfo': async ({ lost }) => {
    window.__mergeReads = (window.__mergeReads ?? 0) + 1
    const now = window.__merge
    if (typeof now === 'string') throw new Error(now)
    if (now === false) return { unapproved: true }
    return now && pr.state === 'OPEN' ? { info: { head: pr.headSha, base: 'main', ...now, ...(lost?.head === pr.headSha && !window.__lostOver ? { block: { why: 'unknown', at: lost.at } } : {}) } } : {}
  },
  'gh.mutate': async ({ expectedHead, mutation: m }) => {
    window.__gh.writes.push(m)
    await slow(250)
    if (expectedHead !== pr.headSha) throw new Error('\u2063i18n:gh.err.stale{"detail":"' + pr.headSha.slice(0, 7) + '"}')
    if (m.op === 'merge') {
      if (window.__mergeFail) throw new Error(window.__mergeFail)
      pr.state = 'MERGED'
    }
    if (m.op === 'thread' || m.op === 'reply') pendingId ??= 'PRR_stub'
    const find = (id) => threads.find((t) => t.id === id)
    const a = m.anchor
    if (m.op === 'thread') threads.push({ id: 'T_' + ++n, path: m.path, subjectType: a ? 'LINE' : 'FILE', line: a?.line ?? null, startLine: a?.startLine ?? null, diffSide: a?.side ?? null, startDiffSide: a?.startSide ?? null, originalLine: a?.line ?? null, originalStartLine: a?.startLine ?? null, isResolved: false, isOutdated: false, viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: false, comments: [comment(m.body)] })
    if (m.op === 'reply') find(m.threadId).comments.push(comment(m.body))
    if (m.op === 'resolve' || m.op === 'unresolve') Object.assign(find(m.threadId), { isResolved: m.op === 'resolve', viewerCanResolve: m.op !== 'resolve', viewerCanUnresolve: m.op === 'resolve' })
    if (m.op === 'edit') for (const t of threads) for (const c of t.comments) if (c.id === m.commentId) c.body = m.body
    if (m.op === 'delete') threads = threads.map((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== m.commentId) })).filter((t) => t.comments.length)
    if (m.op === 'viewed') viewed[m.path] = m.viewed ? 'VIEWED' : 'UNVIEWED'
    if (m.op === 'submit') {
      if (m.event !== 'COMMENT' && pr.author === pr.viewer) throw new Error(`\u2063i18n:gh.err.graphql{"detail":"Review Can not ${m.event === 'APPROVE' ? 'approve' : 'request changes on'} your own pull request"}`)
      for (const t of threads) for (const c of t.comments) c.state = 'SUBMITTED'
      pendingId = undefined
    }
    if (m.op === 'discard') { threads = threads.map((t) => ({ ...t, comments: t.comments.filter((c) => c.state !== 'PENDING') })).filter((t) => t.comments.length); pendingId = undefined }
    const saved = m.op === 'thread' ? threads.at(-1) : m.op === 'reply' ? { id: m.threadId, comments: find(m.threadId).comments.slice(-1) }
      : m.op === 'resolve' || m.op === 'unresolve' ? (({ id, isResolved, viewerCanResolve, viewerCanUnresolve }) => ({ id, isResolved, viewerCanResolve, viewerCanUnresolve }))(find(m.threadId)) : undefined
    return structuredClone({ ...(m.op === 'thread' || m.op === 'reply' ? { pendingId } : {}), ...(saved ? { saved } : {}) })
  },
  'gh.asks': async () => ({}),
  // A view over one message crosses in pieces (editor/pending.ts sent), joined here as the worker does.
  ...(keepsView ? { 'upload.part': async ({ token = `u${Object.keys(pieces).length}`, text }) => ((pieces[token] = (pieces[token] ?? '') + text), { token }) } : {}),
  'gh.view': async (input) => (keepsView && sessionStorage.setItem('gh-view', JSON.stringify((input.upload ? JSON.parse(pieces[input.upload]) : input).view)), { ok: true }),
  'gh.openPr': async () => ({ file: `sandbox-pr1${REVIEW_EXT}` }),
  // Scene ask-mark sets whose closed session a question would resume ({}: that could not be read), and holds the lookup on open.
  'agent.attach': async ({ start }) => (await (sessionStorage.getItem('agent-hold') ? new Promise((go) => { window.__answerLookup = go }) : slow(200)), { workspace: { id: 'ws1', name: 'verdict-sandbox' }, ...(start || q.get('agent') ? { agent: { terminalId: 't1', agent: 'claude', state: q.get('agent') ?? 'working' }, ...(start ? { launched: true } : {}) } : JSON.parse(sessionStorage.getItem('agent-next') ?? '{"next":null}')) }),
  'agent.ask': async ({ prompt, pr }) => (await slow(200), window.__askKeep = pr?.keep, window.__asked = [...(window.__asked ?? []), prompt], { path: `sandbox-pr1${REVIEW_EXT}`, agent: 'claude', terminalId: 't1', workspace: { id: 'ws1', name: 'verdict-sandbox' } }),
  // ?stale=1: the session's Verdict tools predate review_reply (the late hint asks for a restart).
  'ask.session': async () => (q.get('stale') ? { stale: true } : { stale: false }),
  // review_reply's answers: the harness puts { [id]: text } in window.__replies; each is handed over once.
  'ask.replies': async ({ ids }) => { const r = window.__replies ?? {}; const replies = {}; for (const id of ids) if (r[id]) (replies[id] = { text: r[id], at: now() }), delete r[id]; return { replies } }
})

// The ask-left scene: no question is answered in the frame that sent it, a reopened one asks how it ended (window.__sent, __refused).
// Session keys: ask-offline (GitHub cannot be read), ask-unkept (the worker does not keep the view).
window.__askLeft = () => {
  sessionStorage.setItem('ask-left', '1')
  window.__sends = 0
  window.__ended = []
  Object.assign(window.__handlers, {
    'gh.view': ({ key, view }) => sessionStorage.getItem('ask-unkept') ? { ok: false } : (sessionStorage.ghView = JSON.stringify({ key: key ?? answer().key, view }), { ok: true }),
    'gh.asks': () => (sessionStorage.ghView ? { view: JSON.parse(sessionStorage.ghView).view } : {}),
    ...(sessionStorage.getItem('ask-offline') ? { 'gh.load': async () => { throw new Error('\u2063i18n:gh.err.network{"detail":"offline"}') } } : {}),
    'agent.ask': ({ id }) => (window.__sends++, sessionStorage.askId = id, new Promise(() => {})),
    'agent.asked': ({ id }) => (window.__ended.push(id), new Promise((ok, no) => { window.__sent = ok; window.__refused = no }))
  })
}
if (sessionStorage.getItem('ask-left')) window.__askLeft()

if (q.get('pickerPr')) {
  let reads = 0
  window.__handlers['agent.picker'] = async ({ choice }) => {
    if (!choice) {
      while (!document.querySelector('.agent-picker')) await slow(20) // its own waits are looked at once it is open
      await slow(q.get('pickerPr') === 'slow' ? 2200 : 1400)
      if (++reads === 1 && q.get('pickerPr') === 'fail') throw Object.assign(new Error('unavailable'), { code: 'unavailable' })
    }
    return { choice: choice ?? { id: 'claude' }, agents: [
      { id: 'claude', name: 'Claude', default: true }, { id: 'codex', name: 'Codex', default: false },
      { id: 'claude-agent-teams', name: 'Claude Agent Teams', default: false },
      { id: 'antigravity', name: 'Antigravity', default: false }, { id: 'grok', name: 'Grok', default: false }
    ] }
  }
  window.__handlers['agent.models'] = async () => (await slow(1400), { models: [{ id: 'opus', label: 'Opus 5.6', efforts: [] }] })
}
