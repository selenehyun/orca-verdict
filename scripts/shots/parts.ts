// Harness only: the parts of the review screen in their named states, drawn by the product's own functions with invented data.
// parts.sh bundles this in place of editor/main.ts; it starts the real editor (on the stub, with thread-scroll.js's PR) and then
// covers it. `data-part-state` on the page says `ready`, or `error` with the reason in `data-part-error`.
import '../../editor/main' // first, as in Orca: its files import each other, and run in the order in which the first one asks for them
import { Bar } from '../../editor/bar'
import { Merge } from '../../editor/header'
import { selIcon } from '../../editor/diff'
import { findingCard } from '../../editor/finding-card'
import { answerMarkdown, btn, busyBtn, failNote, h, markdown, markdownLink } from '../../editor/github'
import { finishDialog } from '../../editor/finish'
import { flash, focusFinding, hub, review, setReview } from '../../editor/main'
import { pendingActions } from '../../editor/pending'
import { commentCard, threadCard } from '../../editor/thread'
import { drawIn } from '../../editor/ui'
import { PictureAt, picturePlace } from '../../editor/unread-picture'
import type { ExplainRequest, Finding } from '../../src/format'
import type { GhComment, GhThread } from '../../src/gh-model'
import { coded } from '../../src/i18n'
import { createElement } from '../../vendor/react/react.js'

const at = '2026-12-21T08:58:00Z' // two minutes before the page's clock (real.mjs)
const page = document.documentElement
const nothing = () => {}
const until = async <T>(what: string, look: () => T | null | undefined | false): Promise<T> => {
  for (let i = 0; i < 200; i++) {
    const found = look()
    if (found) return found
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`${what} did not come`)
}
const inside = (el: Element | null, selector: string) => {
  const found = el?.querySelector<HTMLElement>(selector)
  if (!found) throw new Error(`No ${selector}`)
  return found
}
/** The scene puts the element in this state through DevTools, so the product's own :hover and :focus rules draw it. */
const as = <T extends Element>(state: 'hover' | 'focus', el: T) => (el.setAttribute('data-force', state), el)

const finding = (id: string, more: Partial<Finding> = {}): Finding => ({
  id, file: 'src/widget-00.tsx', line: 2, severity: 'blocking', title: 'The label is cut in a narrow widget', thread: [], message: 'At 200px the label ends after its third word.',
  kind: 'defect', reach: 'reachable', confidence: 'plausible', background: 'The widget took its width from its parent; it now has a fixed one.',
  consequence: 'People cannot tell two widgets apart.', suggestion: 'Let the label wrap to a second line.', basis: { kind: 'scenario', quote: 'Open the list at 200px' }, ...more
})
const asked = (id: string, more: Partial<ExplainRequest>, thread: Finding['thread'] = []) => finding(id, {
  thread, explain: { steps: [], requests: [{ id: `${id}-q`, kind: 'question', text: 'Does this also happen in the side panel?', at, agent: true, recipientId: 'claude', ...more } as ExplainRequest] }
})
const findings = {
  Current: finding('current'),
  Accepted: finding('accepted', { severity: 'warning', decision: { state: 'accepted', at } }),
  Dismissed: finding('dismissed', { severity: 'nit', decision: { state: 'dismissed', reason: 'intended', at } }),
  'Question sent': asked('sent', { at: '2026-12-21T08:59:40Z' }),
  Answered: asked('answered', { answeredAt: at }, [{ id: 'answer', from: 'agent', at, agentId: 'claude', requestId: 'answered-q', text: 'Yes. `src/widget-00.tsx:2` sets the same width there.' }]),
  'No answer': asked('failed', { error: 'The session was closed.' })
} satisfies Record<string, Finding>

const comment = (id: string, more: Partial<GhComment> = {}): GhComment => ({ id, author: 'reviewer', body: 'Can the widget label be shorter?', createdAt: at, url: 'https://github.com/fixture/widgets/pull/42', state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false, ...more })
/** The one element a component draws. */
const drawn = (node: Parameters<typeof drawIn>[1]) => {
  const at = h('div')
  drawIn(at, node)
  return at.firstElementChild!
}
const thread = (id: string, more: Partial<GhThread> = {}): GhThread => ({
  id, path: 'src/widget-00.tsx', subjectType: 'LINE', line: 2, startLine: null, diffSide: 'RIGHT', startDiffSide: null, originalLine: 2, originalStartLine: null, isResolved: false, isOutdated: false,
  viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: true, comments: [comment(`${id}-1`), comment(`${id}-2`, { author: 'contributor', body: 'Shortened it.' })], ...more
})
const meta = (id: string, more: Partial<GhComment>) => inside(drawn(commentCard(comment(id, more), true)), '.gh-meta')
const reply = (id: string, text = '') => {
  const box = inside(drawn(threadCard(thread(id))), '.gh-reply')
  const field = inside(box, 'textarea') as HTMLTextAreaElement
  field.value = text
  field.dispatchEvent(new Event('input'))
  return box
}
/** The button in every state; its words name the state. */
const states = (attrs: Record<string, string>) => [
  btn('Rest', attrs, nothing), as('hover', btn('Hover', attrs, nothing)), as('focus', btn('Focus', attrs, nothing)), btn('Disabled', { ...attrs, disabled: true }, nothing)
]
const card = (f: Finding) => (focusFinding(f.id, false), drawn(findingCard(f)))
const row = (f: Finding) => (focusFinding(undefined, false), drawn(findingCard({ ...f, id: `${f.id}-row` })))
const header = () => inside(document.body, '[data-anchor="header.github"]')
/** A dialog the editor opens by a press in its header: drawn again for this page, then closed there. */
const opened = async (button: string, close: string) => {
  inside(document.body, button).click()
  await until(close, () => document.querySelector(close))
  const dialog = drawn(hub.overlay())
  inside(document.body, close).click()
  return dialog
}
const failed = pendingActions(nothing)
const bar = () => drawn(createElement(Bar))
const merging = () => {
  const gh = hub.header()
  if (!gh?.pr || !gh.merging) throw new Error('No way to merge')
  const at = h('div')
  drawIn(at, createElement(Merge, { ...gh.merging, openPrPage: nothing }))
  return at // with its root, which hears the press
}

const unread = (alone: boolean, again = false, text: [string, string] = ['', ''], why?: string) => {
  const at = h('div', { class: 'md' }), place = picturePlace(), name = 'The widget list', href = 'https://example.com/list.png'
  drawIn(at, createElement('p', null, text[0], createElement(PictureAt, { place, id: name, name, anchor: 'retry', failed: { why }, alone, size: alone ? { width: 480, height: 160 } : undefined, retry: nothing }, markdownLink(href, undefined, [name])), text[1]))
  if (again) place.show('again')
  return at
}
type Drawn = Element | Element[]
const PARTS: Record<string, Record<string, () => Drawn | Promise<Drawn>>> = {
  buttons: {
    'The one main action': () => states({ class: 'btn primary' }),
    'Every other action': () => states({ class: 'btn' }),
    Small: () => states({ class: 'btn sm' }),
    Joined: () => h('span', { class: 'btn-group' }, ...(['comment', 'ask'] as const).map((x) => Object.assign(btn('', { class: 'btn icon' }, nothing), { innerHTML: selIcon(x) }))),
    'In text and comment heads': () => states({ class: 'link' }),
    'Deletes written text': () => [...states({ class: 'btn danger' }), ...states({ class: 'link danger' })],
    'With its key': () => inside(card(findings.Current), '[data-anchor="btn.accept"]'),
    'Waiting, then failed': async () => {
      await failed.run('save', () => Promise.reject(new Error('GitHub did not answer.')))
      return [busyBtn('Save', { class: 'btn' }, true, nothing), busyBtn('Save', { class: 'btn' }, false, nothing), failNote(failed, 'save', nothing)!]
    }
  },
  chips: {
    'Comment: author, bot': () => [meta('author', { author: 'contributor' }), meta('bot', { author: 'widget-checks', bot: true })],
    'Comment: pending': () => meta('pending', { state: 'PENDING' }),
    'Review: approved, changes requested, commented': () => (['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'] as const).map((review) => meta(review, { review })),
    'Thread: outdated, resolved': () => [thread('old', { isOutdated: true }), thread('done', { isResolved: true })].map((x) => inside(drawn(threadCard(x)), '.gh-th-head')),
    'Pull request: state': () => inside(header(), '.gh-state').cloneNode(true) as Element,
    'Finding, folded to a row': () => [findings.Current, findings.Accepted, findings.Dismissed].map(row)
  },
  dialog: {
    'Finish, with findings left': () => drawn(finishDialog(review!)),
    'Finish, all decided': () => drawn(finishDialog({ ...review!, files: [], findings: [findings.Accepted, findings.Dismissed] })),
    'Merge, asks once': () => opened('[data-anchor="btn.ghMerge"]', '[data-anchor="merge.cancel"]')
  },
  // Above the text field, which grows with the focus the scene gives it: the open menu would stay where its button was.
  menu: { 'Open, the current choice marked': merging },
  finding: { Current: () => card(findings.Current), Accepted: () => card(findings.Accepted), Dismissed: () => card(findings.Dismissed) },
  question: Object.fromEntries((['Question sent', 'Answered', 'No answer'] as const).map((name) => [name, () => inside(card(findings[name]), '.thread')])),
  thread: { Open: () => drawn(threadCard(thread('open'))), Resolved: () => drawn(threadCard(thread('resolved', { isResolved: true }))) },
  'text-field': {
    Empty: () => reply('empty'),
    Focus: () => { const box = reply('focus'); as('focus', inside(box, 'textarea')); return box },
    Written: () => reply('written', 'The new label reads well.')
  },
  'code-block': {
    'Known language': () => drawn(markdown("```ts\nexport const label = (name: string) => name.trim() || 'Untitled' // a widget's own name\n```")),
    'No language': () => drawn(markdown('```\nwidgets: 28 checked, 0 failed\n```')),
    'An overflowing line': () => drawn(markdown(`\`\`\`ts\nconst labels = [${Array.from({ length: 20 }, (_, i) => `'Example ${i}'`).join(', ')}]\n\`\`\``)),
    'In an answer': () => drawn(answerMarkdown('The width is set once:\n\n```ts\nconst widget2 = "Example 2"; // src/widget-00.tsx:2\n```'))
  },
  table: {
    Fits: () => drawn(markdown('| Widget | Before | After |\n| --- | ---: | ---: |\n| `label` | 12.4 kB | 12.1 kB |\n| `list` | 8.0 kB | 8.0 kB |')),
    'Wider than the box': () => drawn(markdown(`| ${Array.from({ length: 14 }, (_, i) => `Column ${i + 1}`).join(' | ')} |\n|${' --- |'.repeat(14)}\n|${' 12.4 kB |'.repeat(14)}`))
  },
  picture: {
    'Could not be read': () => unread(true),
    'Read again': () => unread(true, true),
    'GitHub wants us to wait': () => unread(true, false, ['', ''], coded('gh.err.rateLimited', { at: '09:42:00' })),
    'In a sentence': () => [unread(false, false, ['The label ', ' stays on top.']), unread(false, true, ['The label ', ' stays on top.'])]
  },
  'message-line': {
    'Nothing to say': () => (flash(''), bar()),
    'A result that passes': () => { flash('Copied.', 60_000); const drawn = bar(); flash(''); return drawn }
  },
  spinner: { 'In a button': () => ['btn primary', 'btn', 'btn sm'].map((name) => busyBtn('Sending', { class: name }, true, nothing)) }
}

async function draw(only: string | null) {
  page.dataset.parts = Object.keys(PARTS).join(' ')
  if (only && !Object.hasOwn(PARTS, only)) throw new Error(`No part "${only}". Parts: ${page.dataset.parts}`)
  await until('The merge button', () => document.querySelector('[data-anchor="btn.ghMergeMenu"]'))
  await until('The end of the start-up sign', () => !hub.startSign())
  setReview({ ...review!, findings: Object.values(findings) })
  const editor = [...document.body.children]
  const root = h('div', { id: 'parts' })
  for (const [name, all] of Object.entries(PARTS)) {
    if (only && name !== only) continue
    const part = h('section', { 'data-part': name }, h('h2', {}, name))
    for (const [state, make] of Object.entries(all)) {
      const drawn = [await make()].flat()
      part.append(h('div', { class: 'part-state' }, h('h3', {}, state), h('div', { class: `part-drawn part-${name}` }, ...drawn)))
    }
    root.append(part)
  }
  document.head.append(h('style', {}, `
    #parts { position: absolute; inset: 0 0 auto; z-index: 100; background: var(--orca-background); }
    #parts > section { padding: 16px 24px 24px; border-bottom: 1px solid var(--orca-border); }
    #parts h2, #parts .part-state > h3 { margin: 0 0 8px; font: 600 15px var(--orca-font-sans); }
    #parts .part-state > h3 { margin-top: 16px; font: 12px var(--orca-font-sans); color: var(--orca-muted-foreground); }
    .part-drawn:is(.part-buttons, .part-spinner, .part-menu) { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .part-dialog { position: relative; height: 320px; transform: translateZ(0); }
    .part-menu { min-height: 170px; align-items: start !important; }`))
  document.body.append(root)
  focusFinding('current', false) // the outline of the current box
  if (!only || only === 'menu') {
    const toggle = inside(root, '.gh-merge-toggle')
    page.style.height = `${root.offsetHeight}px`
    toggle.click()
    await until('The menu', () => document.querySelector('.gh-merge-menu:popover-open'))
  }
  for (const el of editor) (el as HTMLElement).style.visibility = 'hidden'
  await document.fonts.ready
  for (const el of root.querySelectorAll('.part-drawn > *')) if (!el.getBoundingClientRect().height) throw new Error(`Drew nothing: ${el.closest('[data-part]')!.getAttribute('data-part')}, ${el.closest('.part-state')!.firstElementChild!.textContent}`)
  page.dataset.partState = 'ready'
}
draw(new URLSearchParams(location.search).get('part')).catch((e: Error) => {
  page.dataset.partError = e.message
  page.dataset.partState = 'error'
})
