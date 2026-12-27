// A commit of the line history in an Orca tab of its own (editor/commit-tab.tsx). Orca opens files only, so Verdict writes a small one
// into the reviews folder that says which lines and which commit, as it does for the open-PR form (gh-worker.ts openPrForm). It is no review:
// what reads that folder skips it (format.ts notReview).
import { randomUUID } from 'node:crypto'
import { chmod, lstat, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { writeAtomic } from './ask-reply'
import { REVIEW_EXT } from './build.mjs'
import { COMMIT_TAB, isLineNo, isRepoSlug, isTreePath } from './format'
import { isSafeRef } from './git'
import { coded, t } from './i18n'
import { realReviewsDir } from './ledger-io'
import type { CommitTab } from './protocol'

const KEY = 'commit-tabs'
/** For the person only: it names their code and its authors. */
const MODE = 0o600
/** A larger file is none of Verdict's. */
const TEXT_MAX = 16_000
/** Orca tells neither which tabs are open nor when one closes: a file goes once its tab has not been shown for this long. */
const UNUSED_MS = 30 * 24 * 3600_000

type Workspace = { id: string; name: string; path: string }
/** The files Verdict made, by their ids. `of`: the review and the lines. `at`: when the tab was last asked for or shown. */
type Made = Record<string, { file: string; of: string; at: number }>

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const isRef = (v: unknown): v is string => typeof v === 'string' && v.split('...').length < 3 && v.split('...').every(isSafeRef)

/** Anyone can write such a file, as a branch can carry one: only what a request may hold gets through. */
export function parseCommitTab(text: string): CommitTab | undefined {
  let o: unknown
  try {
    o = text.length > TEXT_MAX ? undefined : JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isObj(o) || o.verdict !== COMMIT_TAB || !isObj(o.lines) || !isObj(o.row)) return undefined
  const { id, at, split, lines: { path, line, endLine, ref, since, github }, row: { sha, path: name, author, date, subject } } = o
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) || !isLineNo(at) || typeof split !== 'boolean') return undefined
  if (!isTreePath(path) || !isLineNo(line) || !isLineNo(endLine) || endLine < line || !isRef(ref) || !(since === undefined || isRef(since))) return undefined
  if (github !== undefined && !(isObj(github) && isRepoSlug(github.owner, github.repo))) return undefined
  if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/.test(sha) || !isTreePath(name) || !isText(author, 200) || !isText(subject, 500) || !isText(date, 40) || Number.isNaN(Date.parse(date))) return undefined
  return {
    id, at, split,
    lines: { path, line, endLine, ref, ...(since === undefined ? {} : { since }), ...(github ? { github: { owner: github.owner as string, repo: github.repo as string } } : {}) },
    row: { sha, path: name, author, date, subject }
  }
}

/** Its name is the tab's title. */
function stemOf({ path, line }: CommitTab['lines']) {
  const name = [...basename(path).replace(/[\p{C}\\/:*?"<>|]/gu, '_')]
  while (new TextEncoder().encode(name.join('')).length > 100) name.pop() // a file name has 255 bytes at most
  return t('history.tabName', { name: name.join(''), line })
}

type Deps = {
  /** The review tab's file and workspace. */
  tabAt: (panel: string) => Promise<{ file: string; ws: Workspace }>
  /** Of a file: its workspace and real path, once it is known to be inside. */
  reach: (file: string, real?: string) => Promise<{ ws: Workspace; real: string }>
  openInEditor: (ws: Workspace, rel: string) => Promise<void>
}
/** `wsOf`: the workspace of a commit's tab; undefined for any other panel. `ahead`: starts reading the file the tab will ask for. */
export function commitTabRequests(orca: OrcaWorkerApi, { tabAt, reach, openInEditor }: Deps, ahead: (ws: Workspace, file: { sha: string; path: string; github?: { owner: string; repo: string } }) => void) {
  // shortcut: the 500 newest, as Orca tells no tab closing. An older one is refused, and asks for its file again.
  const tabs = new Map<string, { file: string; real: string }>()
  let queue: Promise<unknown> = Promise.resolve()
  /** One after the other: two presses never make two files of the same lines. */
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = queue.then(job)
    queue = mine.catch(() => {})
    return mine
  }
  const readMade = async (): Promise<Made> => {
    const v = await orca.storage.get(KEY)
    return isObj(v) ? Object.fromEntries(Object.entries(v as Made).filter(([, x]) => typeof x?.file === 'string' && typeof x.of === 'string' && Number.isFinite(x.at))) : {}
  }
  /** What the file says, while it is still the one Verdict made under that id. */
  const ours = async (file: string, id: string) => {
    const s = await lstat(file).catch(() => undefined)
    const doc = s?.isFile() && s.size <= 4 * TEXT_MAX ? parseCommitTab(await readFile(file, 'utf8').catch(() => '')) : undefined
    return doc?.id === id ? doc : undefined
  }
  async function write(ws: Workspace, doc: CommitTab, had: string | undefined): Promise<string> {
    const dir = await realReviewsDir(ws.path)
    const text = JSON.stringify({ verdict: COMMIT_TAB, ...doc }) + '\n'
    if (had && await ours(join(dir, basename(had)), doc.id)) {
      await writeAtomic(join(dir, basename(had)), text)
      await chmod(join(dir, basename(had)), MODE) // the new file has not the rights of the one before
      return basename(had)
    }
    const stem = stemOf(doc.lines)
    for (let n = 1; ; n++) {
      const name = `${stem}${n > 1 ? ` ${n}` : ''}${REVIEW_EXT}`
      if (await writeFile(join(dir, name), text, { flag: 'wx', mode: MODE }).then(() => true, (e: { code?: string }) => (e.code === 'EEXIST' ? false : Promise.reject(e)))) return name
    }
  }
  /** The files whose tabs were not shown for long. */
  async function sweep() {
    const made = await readMade()
    const shown = new Set([...tabs.values()].map((x) => x.file))
    const old = Object.entries(made).filter(([, x]) => Date.now() - x.at > UNUSED_MS && !shown.has(x.file))
    if (!old.length) return
    for (const [id, { file }] of old) {
      try {
        if (await ours(file, id)) await rm(file)
        delete made[id]
      } catch (e) {
        orca.log(`old commit tab not removed: ${String(e)}`) // tried again the next time
      }
    }
    await orca.storage.set(KEY, made)
  }

  orca.panels.handle('history.open', ({ lines, row, split, read }, { panel }) => inTurn(async () => {
    const { file: review, ws } = await tabAt(panel.id)
    const made = await readMade()
    const of = JSON.stringify([review, lines.path, lines.line, lines.endLine, lines.since !== undefined])
    const [id = randomUUID(), had] = Object.entries(made).find(([, x]) => x.of === of) ?? []
    const at = Date.now()
    const doc = parseCommitTab(JSON.stringify({ verdict: COMMIT_TAB, id, at, split, lines, row: { ...row, author: row.author.slice(0, 200), subject: row.subject.slice(0, 500) } }))
    if (!doc) throw new Error('expected a commit and lines of a file')
    if (isTreePath(read)) ahead(ws, { sha: row.sha, path: read, ...(lines.github ? { github: lines.github } : {}) })
    const rel = join('.orca', 'reviews', await write(ws, doc, had?.file))
    await orca.storage.set(KEY, { ...made, [id]: { file: join(ws.path, rel), of, at } })
    await openInEditor(ws, rel)
    void inTurn(sweep).catch((e: unknown) => orca.log(`old commit tabs not removed: ${String(e)}`))
    return { ok: true as const }
  }))

  orca.panels.handle('history.tab', async ({ text }, { panel }) => {
    // Only by its id, and only one Verdict made: what else the text says is read from that file.
    const id = typeof text === 'string' ? parseCommitTab(text)?.id : undefined
    const file = id && (await readMade())[id]?.file
    const doc = file && await ours(file, id)
    const real = doc && await reach(file).then((x) => x.real, () => undefined)
    if (!doc || !real) throw new Error(coded('history.tabGone'))
    tabs.delete(panel.id)
    tabs.set(panel.id, { file, real })
    if (tabs.size > 500) tabs.delete(tabs.keys().next().value!)
    void inTurn(async () => {
      const made = await readMade()
      if (made[id]) await orca.storage.set(KEY, { ...made, [id]: { ...made[id], at: Date.now() } })
    }).catch((e: unknown) => orca.log(`commit tab not noted: ${String(e)}`))
    return doc
  })

  return {
    wsOf: async (panel: string) => {
      const tab = tabs.get(panel)
      return tab && (await reach(tab.file, tab.real).catch(() => Promise.reject(new Error(coded('history.tabGone'))))).ws
    }
  }
}
