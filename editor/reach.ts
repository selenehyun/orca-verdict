// Where a changed export is used outside the review, faint at the end of its changed line: a press opens the usages box (symbols.ts) with those
// places first. Looked for by itself once the review is drawn and nothing moves, for the file being read and then the others on screen, one search
// at a time; one that the person asks for ends it (src/symbols.ts), and leaving the file does. Shown only when there is something to show.
import type { Review, ReviewFile } from '../src/format'
import { featureSetting } from '../src/cursor/cue'
import { anchorLine, oldAnchor } from '../src/gh-model'
import { modelLine } from '../src/diff-model'
import { t } from '../src/i18n'
import type { SymbolChange } from '../src/protocol'
import { h, lineHeight, type Section, sections, undrawn } from './diff'
import { shownFile } from './forms'
import { atLine, atRemoved, yieldNote } from './line-note'
import { changedPlaces, diffEl, mode, review } from './main'
import { goneRows } from './moved'
import { tab } from './pending'
import { countUsages, inReview, type Listing, openUsages } from './symbols'
import { walk, whereOf } from './walk'

/** How long nothing scrolls and nothing is drawn before a file is looked at. */
const REST_MS = 1000
const CODE = /\.[cm]?[jt]sx?$/
const SETTING = featureSetting('names')

/** A text at the end of a line, and the places it opens. What it says and where they come from is its maker's. */
type Reach = { side: 'old' | 'new'; line: number; text: string; list: Listing }
/** What is known of a file at a head; `changes`: none until they were compared. */
type Known = { changes?: SymbolChange[]; lists: Map<SymbolChange, { list: Listing; what?: SymbolChange['what'] }>; done?: true }
const known = new Map<string, Known>()
/** The reviews without a clone: only their own files could be searched. */
const closed = new WeakSet<Review['files']>()
let on: boolean | undefined
let busy: { path: string; key: string; stop: AbortController } | undefined
let timer = 0

function sidesOf(r: Review, file: ReviewFile) {
  const [was, now] = [whereOf('base', file.path, r).where, whereOf('head', file.path, r).where]
  if (!was || !now || !file.hunks?.length || file.status === 'added' || !CODE.test(file.path)) return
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
    if (!at || known.get(at.key)?.done) continue
    const me = busy = { path, key: at.key, stop: new AbortController() }
    const stop = me.stop.signal
    const mine: Known = known.get(at.key) ?? { lists: new Map() }
    known.set(at.key, mine)
    try {
      if (!mine.changes) {
        const { changes } = await tab('symbols.changed', { was: { ...at.was, files: [] }, now: { ...at.now, files: [] } }, { signal: stop, timeoutMs: 40_000 })
        if (changes === null) closed.add(r.files)
        mine.changes = changes ?? undefined
      }
      for (const change of mine.changes ?? []) {
        if (mine.lists.has(change) || stop.aborted) continue
        const { side, line, col, word } = change
        const list = await countUsages({ path, ref: side === 'old' ? 'base' : 'head', line, col, word }, stop)
        if (!list) break // somebody asked for something: again after a rest
        mine.lists.set(change, { list, what: side === 'old' && mayLive(r, word) ? undefined : change.what })
        drawReach()
      }
      if (mine.changes?.every((x) => mine.lists.has(x))) mine.done = true
    } catch {
      // Nobody asked, so nothing is said: the usages say it themselves when they are asked for.
      if (!stop.aborted) mine.done = true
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
    const n = list.places.filter((p) => !inReview(r, list.spot.ref, p.path)).length
    const place = n ? lineOf(file, change) : undefined
    if (!place || out.has(`${place.side}${place.line}`)) continue
    const text = t('reach.at', { change: what ? t(`reach.what.${what}`) : 'none', n, more: list.end?.state === 'found' && (list.end.more || list.end.limit) ? 'yes' : 'no', pr: r.github ? 'yes' : 'no' })
    out.set(`${place.side}${place.line}`, { ...place, text, list })
  }
  return [...out.values()]
}

const drawn = new WeakMap<Section, { key: string; editor: unknown; clear(): void }>()
/** The agent cursor's labels come first. They move by their style alone. */
const cursor = new MutationObserver(yieldNote)
/** Draws the texts of the files that have their editor. Cheap when nothing changed. */
export function drawReach() {
  const r = review
  if (!r) return
  const behaviors = changedPlaces()
  for (const [path, s] of sections) {
    const file = r.files.find((f) => f.path === path)
    const reaches = file && s.editor && s.models ? reachesOf(r, file) : []
    const was = drawn.get(s)
    if (!reaches.length && !was) continue
    const mine = behaviors.filter((b) => b.path === path)
    const key = JSON.stringify([reaches.map((x) => [x.side, x.line, x.text]), s.split, s.key, lineHeight(), mine.map((b) => [b.side, b.line])])
    if (was?.key === key && was.editor === s.editor) continue
    was?.clear()
    drawn.delete(s)
    if (!reaches.length) continue
    // A changed behavior has the end of its line first.
    const shown = shownFile(file!)
    const taken = new Set(mine.map(({ side, line }) => {
      const old = side === 'old' && s.split ? oldAnchor(shown, 'LEFT', line) : undefined
      return old ? `old${old}` : `new${anchorLine(shown, side === 'old' ? 'LEFT' : 'RIGHT', line)}`
    }))
    const off = reaches.map((x) => place(s, x, taken))
    drawn.set(s, { key, editor: s.editor, clear: () => off.forEach((x) => x?.()) })
    for (const el of document.querySelectorAll('.ac, .ac-cap, .ac-det')) cursor.observe(el, { attributeFilter: ['style', 'class', 'hidden'] })
  }
  requestAnimationFrame(yieldNote)
}
function place(s: Section, { side, line, text, list }: Reach, taken: Set<string>): (() => void) | undefined {
  const { spot } = list
  const path = spot.path
  const ref = side === 'old' ? 'base' : 'head'
  // At its own line it is the name itself.
  const anchor = spot.ref === ref && spot.line === line ? spot : { ...spot, ref, line, col: 1 } as const
  const label = h('button', { type: 'button', class: 'reach-note', 'aria-label': `${spot.word}: ${text}` }, text)
  label.addEventListener('click', () => openUsages(list, anchor))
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
  diffEl.addEventListener('scroll', seekReach, { passive: true })
  orca.settings.onDidChange(({ key }) => {
    if (key !== SETTING) return
    on = undefined
    busy?.stop.abort()
    void orca.settings.get(SETTING).then((x) => (on = x !== false), () => {}).then(() => (drawReach(), seekReach()))
  })
}
