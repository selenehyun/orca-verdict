// The agent cursor's cue language: what the cursor may show, where, and for how long. Declarative
// JSON from a fixed catalog, so the rules table, the tutorial script and the LLM director all speak
// it and one validator guards it. Pure: shared by the editor, the worker and the tests.

export const hasMermaidFence = (text: string) => /^\s*(?:```+|~~~+)\s*mermaid[ \t]*$/im.test(text)

export const FORMS = ['pointer', 'label', 'ring', 'spotlight', 'highlight', 'scroll-hint', 'idle'] as const
export type Form = (typeof FORMS)[number]

/** How a cue ends besides its duration. `input` = any click or key; `decision` = accept or dismiss. */
export const UNTILS = ['time', 'click', 'key', 'input', 'scroll', 'decision'] as const
export type Until = (typeof UNTILS)[number]

/** Stable `data-anchor` ids on the review screen. Anything else is not a target. Names are the English
 *  catalog's (src/i18n/en.ts); the screen shows them in the person's language. */
export const ELEMENT_ANCHORS = {
  header: 'the header row',
  'header.title': 'the review title',
  'header.status': 'the progress sentence (decided/total, and how many of the most important level are left)',
  'header.settings': 'the gear button (View settings) at the right end of the header; its menu has Unified / Split (S), Editor settings (a window with how formatting changes show, Focus view (F: dims and folds what is not under review; off until the person turns it on), who last changed a line, and Explanations (M)), Cursor guide level (L) and color, and Show the guide again (H)',
  list: 'the finding list on the left',
  'list.current': 'the current finding in the list',
  'panel.count': 'the big count of findings still to decide at the top of the list (with how many wait on the agent)',
  'panel.progress': 'the line at the bottom of the list counting finding-free files seen (n/N)',
  'panel.resize': 'the list width handle',
  'section.first': "the first section (the review scale's levels that are not batched, most important first; a finding handed to the agent stays in place with a waiting badge, an answered one moves to the top of its level)",
  'section.batch': "the scale's batch levels (e.g. nit, info) after the others, each headed by an accept-all / dismiss-all line",
  'btn.bulkAccept': 'button Accept all {n} on a batch level: accepts every remaining finding of that level (U undoes)',
  'btn.bulkDismiss': 'button Dismiss all {n}… on a batch level: asks for one dismiss reason for all of them (U undoes)',
  'section.decided': 'the one folded line of decided findings',
  'fold.decided': 'the Decided fold',
  'section.clean': 'the last section: files without findings',
  'fold.clean': 'the Files without findings fold (one row per file, file.<path>; opening one marks it seen)',
  card: 'the open finding card',
  'card.title': "the card's title",
  'card.claim': "the card's claim paragraph",
  'card.steps': "the card's explanation step chain",
  'card.suggestion': "the card's suggested change",
  'card.thread': "the card's comment thread (the person's comments and the agent's replies)",
  'card.actions': "the card's footer with the decision buttons",
  'btn.explain': 'button Step-by-step (E)',
  'btn.accept': 'button Accept (A)',
  'btn.dismiss': 'button Dismiss (D)',
  'btn.ask': 'button Comment (C): one comment box, a question or a note; Post and hand over gives the finding a waiting-for-the-agent badge',
  'card.fix': "the agent's fix on the card (its changed lines), tagged New fix until judged",
  'card.fix.loose': 'the first hunk of the fix that serves no finding (only a reason) or has no explanation at all',
  'card.basis': "the card's basis line: the rule, requirement or scenario the finding rests on",
  'card.parts': "the card's four parts: background, what happens, result, to fix",
  'card.options': "a decide card's options: the person picks one (keys 1-9)",
  'header.brief': 'the review header: what this change does, the verdict, what could not be checked',
  'btn.fixOk': 'button Fix OK (A): the attached fix is right',
  'btn.reopen': 'button Fix again (R): the fix goes back to the agent with the next hand-off',
  delta: 'the "since you last looked" bar: new fixes, new answers, changed lines outside findings',
  'btn.deltaNext': 'button Next new (N): steps through what changed since the person last looked',
  'header.checks': 'the project checks in the header (passed, n failed, running); click for the list',
  'btn.more': 'link Ask (?): ask about the finding or a step, or ask for a check',
  'ask.box': 'the open ask box',
  bar: 'the bottom bar',
  'bar.keys': 'the key legend in the bottom bar',
  'bar.message': 'the last action message in the bottom bar (toast)',
  'bar.send': 'button Finish review (⌘↵)',
  'walk.claim': "the walkthrough's claim line",
  'walk.nav': "the walkthrough's step navigation",
  'walk.next': 'the walkthrough next button (Space)',
  'walk.note': "the walkthrough's note under the step lines",
  'tab.files': 'the Files tab above the list: every changed file, with its threads and Viewed box',
  'tab.conversation': "the Conversation tab above the list: the pull request's comments, review summaries and threads; a thread's place there jumps to it in the code",
  'header.github': 'the pull request in the header (its number, link and state)',
  'btn.ghSubmit': 'button Pending n · Submit review: sends the pending GitHub comments as one review',
  'header.agent': 'button Open agent: starts or focuses the agent session for this review'
} as const
/** Per-item anchors: list rows, diff file headers and closed finding cards. */
export type ItemAnchor = `row.${string}` | `group.${string}` | `file.${string}` | `chip.${string}` | `code-file.${string}`
export type ElementAnchor = keyof typeof ELEMENT_ANCHORS | ItemAnchor
const ITEM_ANCHOR = /^(row|group|file|chip|code-file)\.[^\s"\\]{1,200}$/
export const isElementAnchor = (id: string): id is ElementAnchor => Object.hasOwn(ELEMENT_ANCHORS, id) || ITEM_ANCHOR.test(id)

export type Side = 'old' | 'new'
export type AnchorRef =
  | { kind: 'element'; id: ElementAnchor }
  | { kind: 'lines'; path: string; side: Side; line: number; endLine: number }
  | { kind: 'viewport'; edge: 'top' | 'bottom' }

export type Cue = {
  id: string
  form: Form
  target: AnchorRef
  /** A label's words; on a box (ring, spotlight, highlight) its caption: why this area, shown beside it. */
  text?: string
  durationMs?: number
  until?: Until
  /** Higher interrupts lower. See PRIORITY. */
  priority: number
  /** Tutorial only: dim everything but this, under the cue. */
  dim?: AnchorRef
  /** A scroll-hint aimed at a place (not a viewport edge) is a guide: it leads there while the
   *  place is off screen, turns into this form on it, then says `text` there as a label. */
  arrive?: Arrive
  /** A guide's words while it leads (the capsule at the edge), when they differ from `text`. */
  hint?: string
  /** PR mode: what the remark is and which hunk it is about. Each kind is said once per hunk. */
  kind?: PrKind
  hunk?: string
  /** PR mode: what Tab expands under the label: the diff lines it rests on, verbatim, and one reason. */
  detail?: CueDetail
  /** The switch that stops it. None: the walkthrough and the tutorial, which the person starts. */
  feature?: Feature
}
/** What the person can turn off, each its own setting (featureSetting). */
export const FEATURES = ['drag', 'names', 'answers', 'evidence', 'summary', 'next'] as const
export type Feature = (typeof FEATURES)[number]
export const featureSetting = (f: Feature) => `cursor${f[0]!.toUpperCase()}${f.slice(1)}`
/** The ones that call the model: with all of them off no director runs. */
export const AI_FEATURES: readonly Feature[] = ['drag', 'summary', 'next']
/** PR mode (no findings): the unprompted remarks the cursor may make on a hunk. */
export const PR_KINDS = ['summary', 'risk', 'test-gap'] as const
export type PrKind = (typeof PR_KINDS)[number]
export type CueDetail = { basis: string; reason: string }
export const BASIS_MAX = 400
export const REASON_MAX = 160
/** Code lines of a diff without their +/-/space marker and indentation; blank lines and @@ headers out. */
const diffText = (s: string) =>
  s
    .split('\n')
    .filter((l) => !l.startsWith('@@'))
    .map((l) => l.replace(/^[+\- ]/, '').trim())
    .filter(Boolean)
    .join('\n')
/** A quote shorter than this (spaces aside) proves nothing: `)` is in every hunk. */
export const BASIS_MIN = 8
/** Whether `basis` is quoted verbatim from `hunk`'s code (markers and indentation aside). */
export function inHunk(basis: string, hunk: string): boolean {
  const b = diffText(basis)
  return b.replace(/\s/g, '').length >= BASIS_MIN && diffText(hunk).includes(b)
}
export const ARRIVES = ['pointer', 'ring', 'highlight'] as const
export type Arrive = (typeof ARRIVES)[number]
export const isGuide = (c: Pick<Cue, 'form' | 'target'>) => c.form === 'scroll-hint' && c.target.kind !== 'viewport'
/** Forms that mark an area. A mark means something, so it carries a caption (`text`) unless a label on
 *  the same target follows it in the plan; a mark with nothing to say is better left out. */
export const BOXES = ['ring', 'spotlight', 'highlight'] as const
export const isBox = (form: Form) => (BOXES as readonly Form[]).includes(form)
/** Why a box in a plan has no caption, or null when it has one: the label right after it says it. */
export function uncaptioned(cues: Pick<Cue, 'form' | 'target' | 'text'>[], i: number): string | null {
  const c = cues[i]
  if (!isBox(c.form) || c.text) return null
  const next = cues[i + 1]
  return next?.form === 'label' && anchorKey(next.target) === anchorKey(c.target) ? null : `a ${c.form} needs text (why this area) or a label on the same target right after it`
}

/** The design's order: user input (not a cue) > tutorial > evidence off-screen > hesitation hint >
 *  recap > idle. Walkthrough pointing sits just under the tutorial: the person asked for it. The
 *  answer to what the person just selected is their input's own response: it outranks both (the
 *  playing tutorial or walkthrough label pauses and comes back after it, see CueEngine). */
export const PRIORITY = { answer: 90, tutorial: 80, walk: 70, offscreen: 60, done: 50, hint: 40, rest: 30, recap: 20, move: 10, idle: 0 } as const

export const TEXT_MAX = 90
export const SELECTION_DIAGRAM_MAX = 4096
const DURATION = { min: 300, max: 12_000 }
/** How long a form holds when the cue gives no duration. 0 = until its `until` event. */
export const DEFAULT_MS: Record<Form, number> = { pointer: 1200, label: 4000, ring: 1200, spotlight: 1600, highlight: 1800, 'scroll-hint': 10_000, idle: 1500 }

export const anchorKey = (a: AnchorRef): string =>
  a.kind === 'element' ? a.id : a.kind === 'viewport' ? `edge:${a.edge}` : `${a.path}:${a.side}:${a.line}-${a.endLine}`

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isLine = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) < 1_000_000

/** An AnchorRef as JSON, checked against the catalog. */
export function validateAnchor(v: unknown): AnchorRef | string {
  if (!isObj(v)) return 'target is not an object'
  if (v.kind === 'element') return typeof v.id === 'string' && isElementAnchor(v.id) ? { kind: 'element', id: v.id } : `unknown anchor ${JSON.stringify(v.id)}`
  if (v.kind === 'viewport') return v.edge === 'top' || v.edge === 'bottom' ? { kind: 'viewport', edge: v.edge } : 'viewport edge must be top or bottom'
  if (v.kind === 'lines') {
    const end = v.endLine ?? v.line
    if (typeof v.path !== 'string' || !v.path) return 'lines need a path'
    if (v.side !== 'old' && v.side !== 'new') return 'lines side must be old or new'
    if (!isLine(v.line) || !isLine(end) || end < v.line || end - v.line > 400) return `bad line range ${String(v.line)}-${String(end)}`
    return { kind: 'lines', path: v.path, side: v.side, line: v.line, endLine: end }
  }
  return `unknown target kind ${JSON.stringify(v.kind)}`
}

/**
 * The director's compact target syntax: an element id (`btn.accept`), `L42` / `L42-47` (lines of
 * `path` on `side`), `old:L42` / `new:L42`, or `top` / `bottom` (the viewport edge).
 */
export function parseTarget(s: string, path: string | undefined, side: Side = 'new'): AnchorRef | string {
  const t = s.trim()
  if (isElementAnchor(t)) return { kind: 'element', id: t }
  if (t === 'top' || t === 'bottom') return { kind: 'viewport', edge: t }
  const m = /^(old:|new:)?L(\d+)(?:\s*-\s*L?(\d+))?$/i.exec(t)
  if (m) {
    if (!path) return `lines ${t} with no current file`
    return validateAnchor({ kind: 'lines', path, side: m[1] ? (m[1].toLowerCase() === 'old:' ? 'old' : 'new') : side, line: Number(m[2]), endLine: Number(m[3] ?? m[2]) })
  }
  return `unknown anchor ${JSON.stringify(t)}`
}

/** One cue, checked against the catalog. Text on a silent form is dropped, not an error. */
export function validateCue(v: unknown, selectionDiagram = false): Cue | string {
  if (!isObj(v)) return 'cue is not an object'
  if (typeof v.id !== 'string' || !v.id) return 'cue needs an id'
  if (!FORMS.includes(v.form as Form)) return `unknown form ${JSON.stringify(v.form)}`
  const form = v.form as Form
  const target = validateAnchor(v.target)
  if (typeof target === 'string') return target
  if (v.until !== undefined && !UNTILS.includes(v.until as Until)) return `unknown until ${JSON.stringify(v.until)}`
  if (typeof v.priority !== 'number' || !Number.isFinite(v.priority) || v.priority < 0 || v.priority > 100) return 'priority must be 0-100'
  const raw = typeof v.text === 'string' ? v.text : ''
  const diagram = selectionDiagram && form === 'label' && hasMermaidFence(raw)
  const text = (diagram ? raw : raw.replace(/\s+/g, ' ')).trim()
  const max = diagram ? SELECTION_DIAGRAM_MAX : TEXT_MAX
  if (form === 'label' && !text) return 'a label needs text'
  if (v.arrive !== undefined && !ARRIVES.includes(v.arrive as Arrive)) return `unknown arrive ${JSON.stringify(v.arrive)}`
  if (text.length > max) return `text longer than ${max}`
  if (v.durationMs !== undefined && (typeof v.durationMs !== 'number' || !Number.isFinite(v.durationMs))) return 'durationMs must be a number'
  let dim: AnchorRef | undefined
  if (v.dim !== undefined) {
    const d = validateAnchor(v.dim)
    if (typeof d === 'string') return `dim: ${d}`
    dim = d
  }
  const cue: Cue = { id: v.id, form, target, priority: v.priority }
  if (form === 'label' || ((isGuide(cue) || isBox(form)) && text)) cue.text = text
  if (isGuide(cue)) cue.arrive = (v.arrive as Arrive | undefined) ?? (target.kind === 'lines' ? 'highlight' : 'pointer')
  if (isGuide(cue) && typeof v.hint === 'string' && v.hint.trim()) cue.hint = v.hint.trim()
  if (v.durationMs !== undefined) cue.durationMs = Math.round(Math.min(DURATION.max, Math.max(v.durationMs === 0 ? 0 : DURATION.min, v.durationMs as number)))
  if (v.until !== undefined) cue.until = v.until as Until
  if (dim) cue.dim = dim
  return cue
}

/** PR mode: the hunk the person is studying, so a remark's basis can be checked against it. */
export type PlanHunk = { key: string; diff: string }

/** Director form → priority: it never outranks the tutorial or the person's walkthrough. */
const DIRECTOR_PRIORITY: Record<Form, number> = { pointer: PRIORITY.move, label: PRIORITY.hint, ring: PRIORITY.move, spotlight: PRIORITY.move, highlight: PRIORITY.hint, 'scroll-hint': PRIORITY.offscreen, idle: PRIORITY.idle }
export const PLAN_MAX = 4

/** The director's plan, validated: what survives, and one line per cue dropped. */
export function validatePlan(raw: unknown, path: string | undefined, idPrefix: string, side: Side = 'new', hunk?: PlanHunk, selectionDiagram = false): { cues: Cue[]; dropped: string[] } {
  const list = isObj(raw) && Array.isArray(raw.cues) ? raw.cues : Array.isArray(raw) ? raw : null
  if (!list) return { cues: [], dropped: ['plan has no cues array'] }
  const cues: Cue[] = []
  const dropped: string[] = []
  list.forEach((c: unknown, i) => {
    if (cues.length >= PLAN_MAX) return void dropped.push(`#${i}: more than ${PLAN_MAX} cues`)
    if (!isObj(c) || typeof c.target !== 'string') return void dropped.push(`#${i}: no target`)
    const target = parseTarget(c.target, path, side)
    if (typeof target === 'string') return void dropped.push(`#${i}: ${target}`)
    const form = c.form as Form
    const until = c.until === '' || c.until === undefined ? undefined : c.until
    const cue = validateCue({
      id: `${idPrefix}${i}`,
      form,
      target,
      text: c.text,
      durationMs: typeof c.durationMs === 'number' && c.durationMs > 0 ? c.durationMs : undefined,
      until,
      ...(typeof c.arrive === 'string' && c.arrive ? { arrive: c.arrive } : {}),
      priority: DIRECTOR_PRIORITY[form] ?? 0
    }, selectionDiagram)
    if (typeof cue === 'string') return void dropped.push(`#${i}: ${cue}`)
    const pr = hunk && prPart(c, hunk)
    if (typeof pr === 'string') return void dropped.push(`#${i}: ${pr}`)
    cues.push(pr ? { ...cue, ...pr } : cue)
  })
  // A mark with nothing to say is left out (its label, if any, still plays).
  const kept = cues.filter((c, i) => {
    const why = uncaptioned(cues, i)
    if (why) dropped.push(`${c.id.slice(idPrefix.length)}: ${why}`)
    return !why
  })
  return { cues: kept, dropped }
}

/** A PR remark's kind, hunk and detail, or why it goes. A risk or test gap must quote its basis from
 *  the hunk verbatim (the model phrases, it does not claim); a summary may omit the detail entirely. */
function prPart(c: Record<string, unknown>, hunk: PlanHunk): Pick<Cue, 'kind' | 'hunk' | 'detail'> | string | undefined {
  if (!PR_KINDS.includes(c.kind as PrKind)) return undefined
  const kind = c.kind as PrKind
  const basis = typeof c.basis === 'string' ? c.basis.trim() : ''
  const reason = typeof c.reason === 'string' ? c.reason.replace(/\s+/g, ' ').trim() : ''
  const ok = basis.length <= BASIS_MAX && reason.length <= REASON_MAX && !!reason && inHunk(basis, hunk.diff)
  if (!ok && (kind !== 'summary' || basis || reason)) return `${kind} basis is not quoted from the hunk`
  return { kind, hunk: hunk.key, ...(ok ? { detail: { basis, reason } } : {}) }
}

/** Strict JSON schema for the CLI's `--json-schema`: the root must be an object, so cues sit under `cues`. */
export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    cues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          form: { type: 'string', enum: [...FORMS] },
          target: { type: 'string' },
          text: { type: 'string' },
          durationMs: { type: 'integer' },
          until: { type: 'string', enum: ['time', 'click', 'key', 'input', 'scroll'] },
          arrive: { type: 'string', enum: ['', ...ARRIVES] }
        },
        required: ['form', 'target', 'text', 'durationMs', 'until', 'arrive'],
        additionalProperties: false
      }
    }
  },
  required: ['cues'],
  additionalProperties: false
} as const

/** PR mode's plan schema: each cue also says its kind ('' = not a remark) and, for Tab, its basis and reason. */
const ITEM = PLAN_SCHEMA.properties.cues.items
export const PR_PLAN_SCHEMA = {
  ...PLAN_SCHEMA,
  properties: {
    cues: {
      type: 'array',
      items: {
        ...ITEM,
        properties: { ...ITEM.properties, kind: { type: 'string', enum: ['', ...PR_KINDS] }, basis: { type: 'string' }, reason: { type: 'string' } },
        required: [...ITEM.required, 'kind', 'basis', 'reason']
      }
    }
  }
} as const
