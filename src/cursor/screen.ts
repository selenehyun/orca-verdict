// What happened (discrete events only) and what the screen shows, in the compact form the rules and
// the director read. Pure: shared by the editor, the worker and the tests.

import { type Key, keyOf, t } from '../i18n'
import { PRIORITY, type AnchorRef, type Cue, type ElementAnchor, type Feature } from './cue'
import { codeLine, fitCode, promptPath, quoted } from '../pr-digest'
import { MAX_EXPLAIN_SELECTION, repeatsCard, selectionExcerpt, selKey, type Selected } from './interact'

export const LEVELS = ['off', 'quiet', 'normal', 'active'] as const
export type Level = (typeof LEVELS)[number]
export const DEFAULT_LEVEL: Level = 'active'
export const levelLabel = (l: Level) => t(`level.${l}`)
export const asLevel = (v: unknown): Level | undefined => (LEVELS.includes(v as Level) ? (v as Level) : undefined)

export type CodeLine = { path: string; side: 'old' | 'new'; line: number }
/** Discrete events. The mouse is never followed: only where it rests, and on what. */
export type CursorEvent =
  /** `pr`: a GitHub PR with no findings (PR mode). */
  | { kind: 'review-opened'; returning: boolean }
  | { kind: 'finding-focused'; id: string }
  | { kind: 'decision'; id: string; state: 'accepted' | 'dismissed'; decided: number; remaining: number }
  /** The pointer stood still ≥600 ms on an anchor (`btn.accept`) or a code line (`L42`, and `at`: which file's). */
  | { kind: 'rest'; target: string; at?: CodeLine }
  /** The card is in view and nothing happened for `seconds`. */
  | { kind: 'dwell'; seconds: number }
  /** PR mode: hunk `hunk` (index in its file) stayed centered in view with no action for `seconds`. */
  | { kind: 'hunk-dwell'; path: string; hunk: number; seconds: number }
  /** PR mode: no action for `seconds`; `open`: nothing read since the review opened. */
  | { kind: 'idle'; seconds: number; since: 'open' | 'activity' }
  /** PR mode: several fast scrolls in a row and nothing read between them. */
  | { kind: 'skim' }
  | { kind: 'evidence-offscreen'; edge: 'top' | 'bottom' }
  | { kind: 'evidence-onscreen' }
  | { kind: 'fast-scroll' }
  | { kind: 'scroll-settled' }
  | { kind: 'typing'; on: boolean }
  | { kind: 'walk-step'; findingId: string; at: number; total: number; swept?: boolean }
  | { kind: 'walk-closed' }
  /** A selection settled (drag, click or double-click on a word, copy), in code, a card or a step. `near`:
   *  the finding it overlaps or is closest to; `shown`: what the instant answer already said. */
  | { kind: 'select'; sel: Selected; near?: { id: string; overlaps: boolean }; shown?: string }

/** The switch over what an event brings: its rules' cues and its call. A selection's own instant answer is `names` (interact.ts). */
export function featureOf(e: CursorEvent): Feature | undefined {
  switch (e.kind) {
    case 'select': return 'drag'
    case 'finding-focused': case 'dwell': case 'evidence-offscreen': return 'evidence'
    case 'hunk-dwell': return 'summary'
    case 'rest': return e.at ? 'summary' : 'next' // on code: the risk marker; on a button: what its key does
    case 'review-opened': case 'decision': case 'idle': case 'skim': return 'next'
    default: return undefined
  }
}

export type ScreenState = {
  /** The commit the review shows: a plan is for its code only. */
  head?: string
  selectionRevision?: string
  event: CursorEvent
  level: Level
  finding?: { id: string; title: string; severity: string; claim: string; file: string; line: number; endLine?: number; state: string }
  /** Code lines in view, as real file line numbers. */
  visible: { path: string; side: 'old' | 'new'; from: number; to: number }[]
  /** PR mode: the hunk being studied (a selection's, else the one at the middle of the code view), with its
   *  lines (`+`/`-`/` ` markers, at most HUNK_LINES; `more`: how many it has beyond them) so a remark's basis can be checked against it. */
  hunk?: { key: string; path: string; header: string; index: number; diff?: string; more?: number }
  /** Where the pointer rests now (anchor id or `L42`), if it does. */
  rested?: string
  /** The last 5 things the person did, oldest first. */
  recent: string[]
  progress: { decided: number; total: number; blockingLeft: number }
  walk?: { at: number; total: number; path: string; side: 'old' | 'new'; line: number; endLine?: number; note: string }
  tutorial?: { step: number; total: number }
  /** Anchor ids on screen now. */
  anchors: string[]
}

/** The facts that decide a plan. Two screens with one key get one plan (cache, prefetch, no repeat
 *  calls); volatile details (exact visible lines, recent actions) stay out of it. */
export function screenKey(s: ScreenState): string {
  const e = s.event
  const ev =
    e.kind === 'rest' ? `rest:${e.target}${e.at ? `@${e.at.path}` : ''}` : e.kind === 'dwell' ? `dwell:${e.seconds}` : e.kind === 'hunk-dwell' ? `hunk-dwell:${e.seconds}` : e.kind === 'idle' ? `idle:${e.seconds}:${e.since}` : e.kind === 'evidence-offscreen' ? `off:${e.edge}` : e.kind === 'walk-step' ? `walk:${e.at}` : e.kind === 'decision' ? `decision:${e.remaining}` : e.kind === 'select' ? `select:${e.sel.how === 'copy' ? 'copy:' : ''}${selKey(e.sel)}` : e.kind
  return [s.level, s.finding?.id ?? '-', s.finding?.state ?? '-', ev, s.walk ? `w${s.walk.at}` : '', s.tutorial ? `t${s.tutorial.step}` : '', s.hunk?.key ?? '', s.head ?? '', s.selectionRevision ?? ''].join('|')
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const line = (s: string, n: number) => clip(s.replace(/\s+/g, ' '), n)
const range = (a: number, b?: number) => (b && b !== a ? `L${a}-${b}` : `L${a}`)

export function describeEvent(e: CursorEvent): string {
  switch (e.kind) {
    case 'review-opened': return e.returning ? 'reopened the review' : 'opened the review'
    case 'finding-focused': return `focused finding ${e.id}`
    case 'decision': return `${e.state} finding ${e.id} (${e.remaining} left)`
    case 'rest': return `pointer rests on ${promptPath(e.target)}${e.at ? ` of ${promptPath(e.at.path)}` : ''}`
    case 'dwell': return `card in view, no action for ${e.seconds}s`
    case 'hunk-dwell': return `studied hunk ${e.hunk + 1} of ${promptPath(e.path)} for ${e.seconds}s`
    case 'idle': return e.since === 'open' ? `nothing read ${e.seconds}s after opening` : `no action for ${e.seconds}s`
    case 'skim': return 'skimming (fast scrolls, nothing read)'
    case 'evidence-offscreen': return `evidence lines scrolled off the ${e.edge}`
    case 'evidence-onscreen': return 'evidence lines back in view'
    case 'fast-scroll': return 'scrolling fast'
    case 'scroll-settled': return 'scrolling stopped'
    case 'typing': return e.on ? 'started typing' : 'stopped typing'
    case 'walk-step': return `walkthrough step ${e.at + 1}/${e.total}`
    case 'walk-closed': return 'closed the walkthrough'
    case 'select': {
      const verb = { drag: 'selected', click: 'clicked', double: 'double-clicked', copy: 'copied' }[e.sel.how]
      const where = e.sel.where === 'code' ? `${promptPath(e.sel.path ?? '')}${e.sel.side === 'old' ? ' (old)' : ''} ${range(e.sel.line ?? 0, e.sel.endLine)}` : e.sel.where === 'card' ? `the card of ${e.sel.findingId ?? 'a finding'}` : 'the walkthrough step'
      return `${verb} ${quoted(line(e.sel.text, 60))} in ${where}`
    }
  }
}

function selectLines(e: Extract<CursorEvent, { kind: 'select' }>, explicit: boolean): string[] {
  const sel = e.sel
  const { text, omitted } = explicit ? (sel.omitted ? sel : selectionExcerpt(sel.text)) : { text: clip(sel.text, 240), omitted: 0 }
  const half = MAX_EXPLAIN_SELECTION / 2
  const excerpt = omitted ? `${quoted(text.slice(0, half))}\n[${omitted} selection characters omitted from the middle]\n${quoted(text.slice(half))}` : quoted(text)
  return [
    `selection: ${sel.how} in ${sel.where}${sel.path ? ` at ${promptPath(sel.path)}${sel.side === 'old' ? ' (old)' : ''} ${range(sel.line ?? 0, sel.endLine)}` : ''}: ${excerpt}`,
    e.near ? `nearest finding: ${e.near.id}${e.near.overlaps ? ' (the selection is on its lines)' : ''}` : 'nearest finding: none in this file',
    e.shown ? `already shown by the app: ${codeLine(e.shown)}` : ''
  ]
}

/** The director's user turn: a few short lines, no history (the process keeps its own). */
export function summarize(s: ScreenState, explicit = false): string {
  const f = s.finding
  const lines = [
    `event: ${describeEvent(s.event)}`,
    `level: ${s.level}`,
    `progress: ${s.progress.decided}/${s.progress.total} decided, most important level left ${s.progress.blockingLeft}`,
    f ? `finding: ${f.id} [${f.severity}, ${f.state}] "${line(f.title, 80)}" at ${promptPath(f.file)} ${range(f.line, f.endLine)}` : 'finding: none',
    f ? `claim: ${line(f.claim, 200)}` : '',
    `visible: ${s.visible.length ? s.visible.map((v) => `${promptPath(v.path)}${v.side === 'old' ? ' (old)' : ''} ${range(v.from, v.to)}`).join('; ') : 'no code lines'}`,
    s.hunk ? `hunk in view: ${promptPath(s.hunk.path)} ${codeLine(s.hunk.header)} (#${s.hunk.index + 1})` : '',
    s.hunk?.diff ? `hunk lines:\n${fitCode(s.hunk.diff.split('\n').map(codeLine), 12_000, 300)}${s.hunk.more ? `\n[cut: ${s.hunk.more} more lines]` : ''}` : '',
    s.rested ? `pointer rests on: ${promptPath(s.rested)}` : '',
    s.walk ? `walkthrough: step ${s.walk.at + 1}/${s.walk.total} at ${promptPath(s.walk.path)}${s.walk.side === 'old' ? ' (old)' : ''} ${range(s.walk.line, s.walk.endLine)}: "${line(s.walk.note, 160)}"` : '',
    s.tutorial ? `tutorial: step ${s.tutorial.step}/${s.tutorial.total}` : '',
    ...(s.event.kind === 'select' ? selectLines(s.event, explicit) : []),
    `recent: ${s.recent.length ? s.recent.join(' → ') : 'nothing yet'}`,
    // `file.<path>` ids too: one that is not plain can be no target (cue.ts ITEM_ANCHOR).
    `anchors on screen: ${s.anchors.filter((a) => promptPath(a) === a).join(' ')}`
  ]
  return lines.filter(Boolean).join('\n')
}

// The fallback rules table (design §2): an instant cue plan per event, shown while the director
// thinks or when it is not there. Pure. The engine applies the rate limits; rules only gate by level.

export type RuleContext = {
  level: Level
  finding?: { id: string; file: string; line: number; endLine?: number; looseFix?: boolean; /** What to look at on its lines (lookAt). */ look?: string }
  walk?: { path: string; side: 'old' | 'new'; line: number; endLine?: number; note: string; at: number; total: number }
  /** PR mode: the hunk being studied (`key`: hunkKey), where a remark on it sits, and the warm-up's summary of it. */
  hunk?: { key: string; target?: AnchorRef; summary?: string }
}

/** Resting on a control says what its key does. Text from the card's own buttons, nothing new. */
export const REST_HINTS: Partial<Record<ElementAnchor, Key>> = {
  'btn.accept': 'hint.btn.accept',
  'btn.dismiss': 'hint.btn.dismiss',
  'btn.ask': 'hint.btn.ask',
  'btn.explain': 'hint.btn.explain',
  'btn.more': 'hint.btn.more',
  'bar.send': 'hint.bar.send'
}

export const atLeast = (level: Level, min: Level) => LEVELS.indexOf(level) >= LEVELS.indexOf(min)
const el = (id: ElementAnchor): AnchorRef => ({ kind: 'element', id })
type Where = { file: string; line: number; endLine?: number }
const linesOf = (w: Where): AnchorRef => ({ kind: 'lines', path: w.file, side: 'new', line: w.line, endLine: w.endLine ?? w.line })
/** One line, at most `n` characters: labels never wrap. */
export const shorten = (s: string, n = 48) => {
  const one = s.replace(/\s+/g, ' ').trim()
  const first = /^(.+?[.!?。])\s/.exec(one)?.[1] ?? one
  return first.length > n ? first.slice(0, n - 1) + '…' : first
}

/** A few words on what to look at in a finding's lines, or undefined: never its file or line number
 *  (the header and gutter show both), never the card's title or claim again, and never code (the
 *  highlighted lines already show it). First that fits whole in `n` characters: 무슨 일, then the basis
 *  quote when it is prose. Nothing fits: no words (the highlight alone). */
export function lookAt(
  f: { title: string; shortTitle?: string; claim?: string; message?: string; basis?: { quote: string }; quote?: string; line: number; endLine?: number },
  n = 30
): string | undefined {
  const card = [f.title, f.shortTitle ?? '', f.claim ?? '']
  const flagged = f.quote ? shorten(f.quote, Infinity) : ''
  return [f.message, f.basis?.quote]
    .map((s) => s && shorten(s, Infinity))
    .find((s) => !!s && [...s].length <= n && !repeatsCard(s, card) && !isCode(s, flagged))
}
/** A statement rather than words about it, or the flagged line itself. */
const isCode = (s: string, flagged: string) =>
  (!!flagged && (flagged.includes(s) || s.includes(flagged))) || /^(const|let|var|return|if|for|while|function|import|export|await|async|class)\b|[;{}]$|=>|\w\($/.test(s)

export function rulesFor(e: CursorEvent, ctx: RuleContext): Cue[] {
  const { level, finding } = ctx
  if (level === 'off') return []
  let n = 0
  const feature = featureOf(e)
  const cue = (c: Omit<Cue, 'id'>): Cue => ({ id: `rule:${e.kind}:${n++}`, ...(feature ? { feature } : {}), ...c })
  switch (e.kind) {
    case 'review-opened':
      // Returning: nothing. A ring on the status sentence would only point at what it already says.
      return []
    case 'finding-focused':
      // A fix change nobody tied to a finding is worth a look at any level.
      if (finding?.looseFix)
        return [cue({ form: 'pointer', target: el('card.fix.loose'), durationMs: 900, priority: PRIORITY.hint }), cue({ form: 'label', target: el('card.fix.loose'), text: t('cue.looseFix'), durationMs: 4000, priority: PRIORITY.hint })]
      // From normal up the finding's lines are marked when it opens (an off-screen range becomes a guide there).
      return atLeast(level, 'normal') && finding ? [cue({ form: 'highlight', target: linesOf(finding), text: t('cue.flagged'), durationMs: 1800, priority: PRIORITY.move })] : []
    case 'evidence-offscreen':
      // One chain: a guide pinned at the edge until the lines are back, then a highlight and, when the
      // finding has them, words on what to look at there (else the highlight alone).
      return finding
        ? [cue({ form: 'scroll-hint', target: linesOf(finding), arrive: 'highlight', hint: t('cue.evidence'), ...(finding.look ? { text: finding.look } : {}), durationMs: 3000, priority: PRIORITY.offscreen })]
        : [cue({ form: 'scroll-hint', target: { kind: 'viewport', edge: e.edge }, until: 'scroll', durationMs: 10_000, priority: PRIORITY.offscreen })]
    case 'rest': {
      const key = REST_HINTS[e.target as ElementAnchor]
      const text = key && t(key)
      return text ? [cue({ form: 'label', target: el(e.target as ElementAnchor), text, durationMs: 2500, priority: PRIORITY.rest })] : []
    }
    case 'dwell':
      if (!finding) return []
      if (e.seconds >= 20)
        return atLeast(level, 'normal')
          ? [cue({ form: 'pointer', target: el('btn.ask'), durationMs: 900, priority: PRIORITY.hint }), cue({ form: 'label', target: el('card.actions'), text: t('cue.unsure'), durationMs: 4000, priority: PRIORITY.hint })]
          : []
      // The mark and its words together: the caption sits beside the painted lines.
      return [cue({ form: 'highlight', target: linesOf(finding), text: t('cue.lines'), durationMs: 4000, priority: PRIORITY.hint })]
    case 'decision':
      // The bar says it in words (editor/bar.tsx).
      if (e.remaining === 0)
        return [cue({ form: 'pointer', target: el('bar.send'), durationMs: 800, priority: PRIORITY.done })]
      if (atLeast(level, 'active') && e.decided % 3 === 0) return [cue({ form: 'label', target: el('header.status'), text: t('cue.left', { n: e.remaining }), durationMs: 3000, priority: PRIORITY.recap })]
      // The cursor goes along to the next card (its idle home moves with it); from normal up it points there first.
      return atLeast(level, 'normal') ? [cue({ form: 'pointer', target: el('card.title'), durationMs: 900, priority: PRIORITY.move })] : []
    case 'walk-step': {
      const w = ctx.walk
      if (!w) return []
      const lines: AnchorRef = { kind: 'lines', path: w.path, side: w.side, line: w.line, endLine: w.endLine ?? w.line }
      return [
        cue({ form: 'pointer', target: lines, durationMs: 600, priority: PRIORITY.walk }),
        ...(e.swept ? [] : [cue({ form: 'highlight', target: lines, durationMs: 1000, priority: PRIORITY.walk })]),
        cue({ form: 'label', target: lines, text: `${w.at + 1}/${w.total} · ${shorten(w.note, 52)}`, until: 'key', durationMs: 7000, priority: PRIORITY.walk })
      ]
    }
    case 'hunk-dwell': {
      // The warm-up's one-liner, at once (no turn); the director's plan for the same moment may replace it.
      const h = ctx.hunk
      return atLeast(level, 'normal') && h?.summary && h.target ? [cue({ form: 'label', target: h.target, text: h.summary, durationMs: 3500, priority: PRIORITY.hint, kind: 'summary', hunk: h.key })] : []
    }
    // idle and skim: the start card answers them (editor/cursor/index.ts), not a cue.
    default:
      return []
  }
}

// ---------- tutorial ----------
// The guide (design §3) as a cue script, played through the same engine. It runs on the real first
// finding, and step 3's decision is a real one. A pull-request review gets its own steps (files,
// commenting, threads, the GitHub review, the agent), with the finding steps only when there is one. Pure.
export type TutorialContext = {
  todo: number
  finding?: Where
  /** A pull-request review; `line` is a changed line to show the gutter "+" on. */
  pr?: { line?: Where }
  /** Changed code to show a drag on: the drag and ask steps. */
  code?: AnchorRef
  /** An agent can take a question: without one the ask step is left out. */
  ask?: boolean
}

const P = PRIORITY.tutorial
type Step = (step: string) => Omit<Cue, 'id' | 'priority'>[]

/** Each step's cues; the step number is in the cue id (`tutorial:3:1`) and ends every label as `n/total`. */
export function tutorialCues(ctx: TutorialContext): Cue[] {
  const f = ctx.finding
  const findingSteps: Step[] = f
    ? [
        (s) => [
          { form: 'highlight', target: linesOf(f), durationMs: 900 },
          { form: 'label', target: linesOf(f), text: t('tut.2', { step: s }), until: 'input', durationMs: 4000 }
        ],
        (s) => [
          { form: 'spotlight', target: el('card.actions'), dim: el('card.actions'), durationMs: 650 },
          // Waits for a real A or D (C, a comment, passes too): no timeout.
          { form: 'label', target: el('card.actions'), dim: el('card.actions'), text: t('tut.3', { step: s }), until: 'decision', durationMs: 0 }
        ]
      ]
    : []
  const say = (id: ElementAnchor, key: 'tut.pr.threads' | 'tut.pr.submit' | 'tut.pr.agent' | 'tut.pr.open', ms: number): Step => (s) => [
    { form: 'pointer', target: el(id), durationMs: 650 },
    { form: 'label', target: el(id), text: t(key, { step: s }), until: 'input', durationMs: ms }
  ]
  // Ends on time only: F pressed here, once or twice, neither skips the step nor reaches the last one.
  const focus: Step = (s) => [
    { form: 'pointer', target: el('header.settings'), durationMs: 650 },
    { form: 'label', target: el('header.settings'), text: t('tut.focus', { step: s }), durationMs: 6000 }
  ]
  const plus = ctx.pr?.line
  const { code } = ctx
  // The labels wait without a time: editor/cursor/index.ts (followTalk) moves them on with the drag, the card and the ask box.
  const talk: Step[] = code
    ? [
        (s) => [
          { form: 'pointer', target: code, durationMs: 1600 },
          { form: 'label', target: code, text: t('tut.drag', { step: s }), durationMs: 0 }
        ],
        ...(ctx.ask
          ? [
              ((s) => [
                { form: 'label', target: code, text: t('tut.ask', { step: s }), durationMs: 0 },
                { form: 'label', target: code, text: t('tut.example', { step: s }), durationMs: 0 }
              ]) satisfies Step
            ]
          : [])
      ]
    : []
  const steps: Step[] = ctx.pr
    ? [
        (s) => [
          { form: 'spotlight', target: el('tab.files'), dim: el('tab.files'), durationMs: 650 },
          { form: 'label', target: el('tab.files'), dim: el('tab.files'), text: t('tut.pr.files', { step: s }), until: 'input', durationMs: 4500 }
        ],
        ...findingSteps,
        ...talk,
        ...(plus
          ? [
              ((s) => [
                { form: 'highlight', target: linesOf(plus), durationMs: 900 },
                { form: 'label', target: linesOf(plus), text: t('tut.pr.plus', { step: s }), until: 'input', durationMs: 5000 }
              ]) satisfies Step
            ]
          : []),
        say('tab.conversation', 'tut.pr.threads', 4500),
        say('btn.ghSubmit', 'tut.pr.submit', 4500),
        say('header.agent', 'tut.pr.agent', 4500),
        focus,
        say('header.github', 'tut.pr.open', 4000)
      ]
    : [
        ...(ctx.todo > 0 ? [((s) => [
          { form: 'spotlight', target: el('header.title'), dim: el('header.title'), durationMs: 650 },
          { form: 'label', target: el('header.title'), dim: el('header.title'), text: t('tut.1', { n: ctx.todo, step: s }), until: 'input', durationMs: 3200 }
        ]) satisfies Step] : []),
        ...(f
          ? [
              ...findingSteps,
              ...(keyOf('undo') ? [((s) => [{ form: 'label', target: el('bar.message'), text: t('tut.4', { step: s }), durationMs: 3000 }]) satisfies Step] : []),
              ((s) => [
                // The comment box and the hand-off badge: what "Post and hand over" does to the list.
                { form: 'pointer', target: el('btn.ask'), durationMs: 650 },
                { form: 'label', target: el('btn.ask'), text: t('tut.comment', { step: s }), durationMs: 5200 }
              ]) satisfies Step
            ]
          : []),
        ...talk,
        focus,
        (s) => [
          { form: 'pointer', target: el('bar.send'), durationMs: 650 },
          { form: 'label', target: el('bar.send'), text: t('tut.5', { step: s }), durationMs: 3600 }
        ]
      ]
  const level = el('header.settings')
  steps.unshift((s) => [
    { form: 'spotlight', target: level, dim: level, durationMs: 650 },
    { form: 'label', target: level, dim: level, text: `${t('cue.levelGuide')} ${t('selectionMarks.guide')} ${s}`, until: 'input', durationMs: 6000 }
  ])
  return steps.flatMap((make, i) => make(`${i + 1}/${steps.length}`).map((c, j) => ({ ...c, id: `tutorial:${i + 1}:${j}`, priority: P })))
}

/** The step a tutorial cue belongs to (1-based), or 0. */
export const tutorialStep = (cueId: string) => Number(/^tutorial:(\d+):/.exec(cueId)?.[1] ?? 0)
