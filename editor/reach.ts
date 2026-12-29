// Where a changed export, or a package with another version, is used outside the review, faint at the end of its changed line: a press opens the usages box (symbols.ts) with those
// places first. Looked for by itself once the review is drawn and nothing moves, for the file being read and then the others on screen, one search
// at a time; one that the person asks for ends it (src/symbols.ts), and leaving the file does. Shown only when there is something to show.
import type { Review, ReviewFile } from '../src/format'
import { featureSetting } from '../src/cursor/cue'
import { anchorLine, droppedOnlyAt, oldAnchor } from '../src/gh-model'
import { modelLine } from '../src/diff-model'
import { PACKAGE_JSON } from '../src/changed-packages.mjs'
import { t } from '../src/i18n'
import type { SymbolChange } from '../src/protocol'
import { h, lineHeight, newId, type Section, sections, undrawn } from './diff'
import { shownFile } from './forms'
import { atLine, atRemoved, yieldNote } from './line-note'
import { changedPlaces, diffEl, flash, mode, review } from './main'
import { goneRows } from './moved'
import { onFrame, tab } from './pending'
import { countUsages, inReview, type Listing, openUsages } from './symbols'
import { walk, whereOf } from './walk'

/** How long nothing scrolls and nothing is drawn before a file is looked at. */
const REST_MS = 1000
/** And before it is looked at again after a failure. */
const AGAIN_MS = 60_000
const CODE = /\.[cm]?[jt]sx?$/
const SETTING = featureSetting('names')

/** What stands at the end of a line: a text for each name, and the places it opens. What it says and where they come from is its maker's. */
type Reach = { side: 'old' | 'new'; line: number; items: { text: string; list: Listing }[] }
/** What is known of a file at a head; `changes`: none until they were compared. */
type Known = { changes?: SymbolChange[]; lists: Map<SymbolChange, { list: Listing; what?: SymbolChange['what'] }>; done?: true; failed?: number; missing?: string; warned?: true }
const known = new Map<string, Known>()
/** The reviews where nothing is looked for: without a clone only their own files could be searched, and some code ends the search. */
const closed = new WeakSet<Review['files']>()
let on: boolean | undefined
let busy: { path: string; key: string; stop: AbortController } | undefined
let timer = 0

function sidesOf(r: Review, file: ReviewFile) {
  const [was, now] = [whereOf('base', file.path, r).where, whereOf('head', file.path, r).where]
  if (!was || !now || !file.hunks?.length || file.status === 'added' || !(CODE.test(file.path) || PACKAGE_JSON.test(file.path))) return
  // Lines no commit has can change under the same names of commits.
  const key = JSON.stringify([was.ref, now.ref, was.path, now.path, r.github || r.repo?.headSha ? '' : file.hunks])
  return { was, now, key }
}
/** The files on screen, from the one at its top on. */
function onScreen(): string[] {
  const screen = diffEl.getBoundingClientRect()
  return [...sections].filter(([, s]) => s.editor && !s.host.hidden).map(([path, s]) => ({ path, box: s.section.getBoundingClientRect() }))
    .filter(({ box }) => box.bottom > screen.top && box.top < screen.bottom).sort((a, b) => a.box.top - b.box.top).map((x) => x.path)
}

/** After each draw and scroll: ends the search of a file that was left, and looks for the next one after a rest. */
export function seekReach() {
  clearTimeout(timer)
  const file = busy && review?.files.find((f) => f.path === busy!.path)
  if (busy && (!file || walk || sidesOf(review!, file)?.key !== busy.key || !onScreen().includes(busy.path))) busy.stop.abort()
  timer = window.setTimeout(() => void next(), REST_MS)
}
async function next() {
  on ??= await orca.settings.get(SETTING).then((x) => x !== false, () => undefined)
  const r = review
  if (busy || !on || !r || walk || diffEl.hidden || undrawn.size || mode.kind === 'finish' || closed.has(r.files)) return
  for (const path of onScreen()) {
    const file = r.files.find((f) => f.path === path)
    const at = file && sidesOf(r, file)
    const had = at && known.get(at.key)
    if (!at || had?.done || had?.missing || Date.now() - (had?.failed ?? 0) < AGAIN_MS) continue
    const me = busy = { path, key: at.key, stop: new AbortController() }
    const stop = me.stop.signal
    const mine: Known = had ?? { lists: new Map() }
    known.set(at.key, mine)
    try {
      if (!mine.changes) {
        const watch = mine.missing = newId()
        let answer
        try {
          answer = await tab('symbols.changed', { was: { ...at.was, files: [] }, now: { ...at.now, files: [] }, watch }, { signal: stop, timeoutMs: 40_000 })
        } finally {
          if (!answer?.missing || stop.aborted) mine.missing = undefined
        }
        const { changes, missing } = answer
        if (missing && !stop.aborted && !mine.warned) {
          mine.warned = true
          flash(() => t('symbols.noPreview'), 5000)
        }
        if (changes === null) closed.add(r.files)
        mine.changes = changes ?? undefined
      }
      for (const change of mine.changes ?? []) {
        if (mine.lists.has(change) || stop.aborted) continue
        const { side, line, col, word } = change
        // A package that is gone is looked for where it is still imported.
        const pack = PACKAGE_JSON.test(path)
        const list = await countUsages({ path, ref: side === 'old' && !pack ? 'base' : 'head', line, col, word }, stop)
        if (!list) break // somebody asked for something: again after a rest
        mine.lists.set(change, { list, what: side === 'old' && !pack && mayLive(r, word) ? undefined : change.what })
        drawReach()
      }
      if (mine.changes?.every((x) => mine.lists.has(x))) mine.done = true
    } catch {
      // Nobody asked, so nothing is said: the usages say it themselves when they are asked for.
      if (!stop.aborted) mine.failed = Date.now()
    }
    busy = undefined
    return seekReach()
  }
}

/** The first line of the change that the diff shows as changed: the new side's when it has one. */
function lineOf(file: ReviewFile, { old, new: now }: SymbolChange): Pick<Reach, 'side' | 'line'> | undefined {
  const first = (type: 'add' | 'del', [from, to] = [0, 0]) => {
    const no = file.hunks!.flatMap((x) => x.lines).map((l) => (l.type === type ? (type === 'add' ? l.newNo : l.oldNo) : 0)!)
    return no.find((n) => n >= from && n <= to && n > 0)
  }
  const [added, removed] = [first('add', now), first('del', old)]
  return added ? { side: 'new', line: added } : removed ? { side: 'old', line: removed } : undefined
}
/** An export that is gone may only have moved: its name on a new line leaves open what became of it. */
const mayLive = (r: Review, word: string) => r.files.some((f) => !f.hunks || f.hunks.some((x) => x.lines.some((l) => l.type === 'add' && l.text.split(/[^\p{ID_Continue}$]+/u).includes(word))))
function reachesOf(r: Review, file: ReviewFile): Reach[] {
  const at = on && sidesOf(r, file)
  const out = new Map<string, Reach>()
  for (const [change, { list, what }] of (at && known.get(at.key)?.lists) || []) {
    if (what === 'unlisted' && !droppedOnlyAt(r, file.path)) continue
    const n = list.places.filter((p) => !inReview(r, list.spot.ref, p.path)).length
    const place = n ? lineOf(file, change) : undefined
    if (!place) continue
    const text = t(PACKAGE_JSON.test(file.path) ? 'reach.imported' : 'reach.at', { change: what ? t(`reach.what.${what}`) : 'none', n, more: list.end?.state === 'found' && (list.end.more || list.end.limit || list.unsure) ? 'yes' : 'no', pr: r.github ? 'yes' : 'no' })
    const id = `${place.side}${place.line}`
    out.set(id, { ...place, items: [...(out.get(id)?.items ?? []), { text, list }] })
  }
  return [...out.values()]
}

/** What a section shows: `key` for all its lines, and the texts of each. */
type Drawn = { key: string; editor: unknown; lines: Map<string, { texts: HTMLElement; clear?(): void }> }
const drawn = new WeakMap<Section, Drawn>()
/** The agent cursor's labels come first. They move by their style alone. */
const cursor = new MutationObserver(yieldNote)
/** Draws the texts of the files that have their editor. One that stays is the same element: the keyboard may be on it. */
export function drawReach() {
  const r = review
  if (!r) return
  const behaviors = changedPlaces()
  for (const [path, s] of sections) {
    const file = r.files.find((f) => f.path === path)
    const reaches = file && s.editor && s.models ? reachesOf(r, file) : []
    let was = drawn.get(s)
    if (!reaches.length && !was) continue
    const mine = behaviors.filter((b) => b.path === path)
    const key = JSON.stringify([s.split, s.key, lineHeight(), mine.map((b) => [b.side, b.line])])
    if (was?.key !== key || was.editor !== s.editor) {
      for (const x of was?.lines.values() ?? []) x.clear?.()
      drawn.set(s, (was = { key, editor: s.editor, lines: new Map() }))
    }
    const { lines } = was
    const ids = new Set(reaches.map((x) => `${x.side}${x.line}`))
    for (const [id, x] of lines) if (!ids.has(id)) (x.clear?.(), lines.delete(id))
    if (!reaches.length) continue
    // A changed behavior has the end of its line first.
    const shown = shownFile(file!)
    const taken = new Set(mine.map(({ side, line }) => {
      const old = side === 'old' && s.split ? oldAnchor(shown, 'LEFT', line) : undefined
      return old ? `old${old}` : `new${anchorLine(shown, side === 'old' ? 'LEFT' : 'RIGHT', line)}`
    }))
    for (const x of reaches) {
      const had = lines.get(`${x.side}${x.line}`)
      if (had) fill(had.texts, x)
      else {
        const texts = h('span', { class: 'reach-notes' })
        fill(texts, x)
        lines.set(`${x.side}${x.line}`, { texts, clear: place(s, x, taken, texts) })
      }
    }
    for (const el of document.querySelectorAll('.ac, .ac-cap, .ac-det')) cursor.observe(el, { attributeFilter: ['style', 'class', 'hidden'] })
  }
  requestAnimationFrame(yieldNote)
}
/** A button for each name; with more than one on the line each says its name. What changed is cut before the number is. */
function fill(texts: HTMLElement, { side, line, items }: Reach) {
  for (const [i, { text, list }] of items.entries()) {
    const { spot } = list
    let label = texts.children[i] as HTMLElement | undefined
    if (!label) {
      const ref = side === 'old' ? 'base' : 'head'
      // At its own line it is the name itself.
      const anchor = spot.ref === ref && spot.line === line ? spot : { ...spot, ref, line, col: 1 } as const
      label = h('button', { type: 'button', class: 'reach-note' }) /* own-control: faint text at the end of a code line, as .line-note is */
      label.addEventListener('click', () => openUsages(list, anchor))
      texts.append(label)
    }
    const all = items.length > 1 ? `${spot.word}: ${text}` : text
    if (label.textContent === all) continue
    const [from, to] = [all.length - text.length, all.length - text.length + (text.includes(' · ') ? text.lastIndexOf(' · ') + 3 : 0)]
    label.replaceChildren(h('span', {}, all.slice(0, from)), h('span', { class: 'reach-what' }, all.slice(from, to)), h('span', {}, all.slice(to)))
    label.title = label.ariaLabel = `${spot.word}: ${text}`
  }
}
function place(s: Section, { side, line }: Reach, taken: Set<string>, label: HTMLElement): (() => void) | undefined {
  const box = h('div', { class: 'line-note-box', style: `--row: ${lineHeight()}px` }, label)
  // Monaco would take a press for one on the code.
  for (const type of ['mousedown', 'pointerdown'] as const) box.addEventListener(type, (e) => e.stopPropagation())
  const deleted = s.section.classList.contains('deleted') // its old lines are in the modified editor (buildSides)
  const mod = s.editor!.getModifiedEditor()
  const { sides } = s
  const inOld = side === 'old' && !deleted
  const at = inOld ? sides.oldNos.indexOf(line) + 1 : modelLine(sides, line)
  if (!at) return // in a row of formatting changes
  if (inOld && !s.split) {
    let gone = false
    // Monaco makes the rows of removed lines anew now and then, and gives them a size once they are near the screen.
    const put = () => {
      if (gone || s.sides !== sides) return
      const row = goneRows(s).find((x) => x.line === at)?.rows.at(-1)
      if (row && (!box.isConnected || box.parentElement !== row.parentElement) && row.getBoundingClientRect().height) atRemoved(row, label, box)
    }
    const soon = () => (put(), requestAnimationFrame(put)) // a new zone has its size with the next frame
    soon()
    const heard = [mod.onDidChangeViewZones(soon), s.editor!.onDidUpdateDiff(soon), mod.onDidScrollChange(put), mod.onDidLayoutChange(() => (box.remove(), soon()))]
    return () => (gone = true, heard.forEach((x) => x.dispose()), box.remove())
  }
  if (taken.has(`${inOld ? 'old' : 'new'}${at}`)) return
  return atLine(`reach-${side}-${line}`, inOld ? s.editor!.getOriginalEditor() : mod, at, () => s.sides === sides, label, box)
}

export function wireReach() {
  onFrame('symbols.objects', ({ watches }) => {
    for (const file of known.values()) if (file.missing && watches.includes(file.missing)) file.missing = undefined
    seekReach()
  })
  diffEl.addEventListener('scroll', seekReach, { passive: true })
  orca.settings.onDidChange(({ key }) => {
    if (key !== SETTING) return
    on = undefined
    busy?.stop.abort()
    void orca.settings.get(SETTING).then((x) => (on = x !== false), () => {}).then(() => (drawReach(), seekReach()))
  })
}
