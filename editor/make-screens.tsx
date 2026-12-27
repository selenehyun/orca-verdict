/** @jsxImportSource ../vendor/react */
// Pictures a review does not have, made with the project's Storybook (src/screen-maker.ts): which files can have some, the note before a
// run, how far it is, and its end. The box and the button they stand in are those of screens.tsx.
import { fileStatus, type Review, type ReviewFile } from '../src/format'
import { t } from '../src/i18n'
import { sameReview } from '../src/merge'
import type { MadeScreen, Making, ScreenProject, SymbolWhere } from '../src/protocol'
import type { Screen } from '../src/screens'
import { sections } from './diff'
import { announce, LONG } from './github'
import { diffEl, keepScreens, render, review } from './main'
import { onFrame, tab } from './pending'
import { Btn } from './ui'
import { whereOf } from './walk'

type Found = { r: Review; ask: { base: string; where: SymbolWhere; paths: string[] }; projects: ScreenProject[]; lacks?: 'sandbox' | 'browser' | 'node'; mac?: true }
let found: Found | undefined
let asked = ''
/** The file whose run the person started last: how far it is is said. */
let pressed = ''
export const projectOf = (path: string) => found?.projects.find((p) => path in p.files)

/** The pictures of a Storybook, by key: they stay while another run goes on, and when it ends without any. */
const last = new Map<string, MadeScreen[]>()
const shots = new Map<string, { key: string; shot: MadeScreen }>()
/** How many runs ended with pictures, by key: the next one can write others under the same names. */
const times = new Map<string, number>()
/** Both sides of a made picture, as screens.tsx reads pictures; undefined for any other. */
export const madeKeys = (path: string) => {
  const x = shots.get(path)
  return x && [x.shot.base, x.shot.head].map((name) => name && JSON.stringify({ made: x.key, name, time: times.get(x.key) ?? 0 }))
}
export const unstable = (path: string) => !!shots.get(path)?.shot.unstable
export function madeOf(path: string): Screen[] | undefined {
  const p = projectOf(path)
  const list = p && last.get(p.key)?.flatMap((shot, i) => {
    if (!p.files[path]!.includes(shot.path)) return []
    const id = `made:${p.key}/${i}`
    shots.set(id, { key: p.key, shot })
    return [{ path: id, name: shot.name }]
  })
  return list?.length ? list : undefined
}

/** Draws what came by itself, and leaves the code being read where it is. */
function still() {
  const top = diffEl.getBoundingClientRect().top
  const s = [...sections.values()].find((x) => x.section.getBoundingClientRect().bottom > top + x.head.offsetHeight)
  const el = s && (s.track.hidden ? s.section : s.track)
  const was = el?.getBoundingClientRect().top
  render()
  if (el?.isConnected) diffEl.scrollTop += el.getBoundingClientRect().top - was!
}

/** Asks, once the review stands, which of `files` have a story. Nothing of the project is run for it. */
export function lookForStories(r: Review, files: ReviewFile[]) {
  const [head, base] = [whereOf('head', '', r).where, whereOf('base', '', r).where]
  const paths = files.filter((f) => /\.(?:tsx|jsx|vue|svelte)$/.test(f.path) && fileStatus(f) !== 'deleted').map((f) => f.path)
  // The run of other commits than those on the screen now: nobody could stop it any more, and it would be in the way.
  if (found && sameReview(found.r, r) && (found.ask.where.ref !== head?.ref || found.ask.base !== base?.ref)) for (const p of found.projects) if (p.making.state === 'running') stop(p)
  // Uncommitted lines are in no commit a run could take.
  if (!head || !base || !paths.length || (!r.github && !r.repo?.headSha)) return void (found = undefined, asked = '')
  const ask = { base: base.ref, where: { ref: head.ref, ...(head.github ? { github: head.github } : {}) }, paths }
  const id = JSON.stringify(ask)
  if (asked === id) return
  asked = id
  found = undefined
  setTimeout(() => requestIdleCallback(async () => {
    if (asked !== id) return
    try {
      const got = await tab('screens.find', ask, LONG)
      // None to make, or a worker that does not know the question.
      if (asked !== id || !got?.projects.length) return
      found = { r, ask, ...got }
      for (const { key, making } of got.projects) if (making.state === 'made') last.set(key, making.screens)
      else if (making.state === 'none') last.delete(key)
      still()
      void automatic()
    } catch (e) {
      console.warn('stories not looked for', e)
      if (asked === id) asked = ''
    }
  }), 1000)
}
const stop = (p: ScreenProject) => void tab('screens.stop', { key: p.key }).catch((e: unknown) => console.warn('not stopped', e))
/** The setting that runs without a press; the worker looks at it again, and at whose pull request it is. */
async function automatic() {
  const next = found?.lacks ? undefined : found?.projects.find((p) => p.making.state === 'none')
  if (next && (await orca.settings.get('screenPictures').catch(() => null)) === 'automatic') await start(next)
}
/** `path`: the file whose button was pressed. A run takes so many stories, those of the first file first. */
async function start(p: ScreenProject, path?: string) {
  const { ask } = found!
  const got = await tab('screens.make', { ...ask, key: p.key, ...(path ? { paths: [path, ...ask.paths.filter((x) => x !== path)] } : { auto: true as const }) }, LONG).catch((e: Error): { making: Making } => ({ making: { state: 'failed', why: 'other', out: e.message } }))
  // How far a run is comes as events, which may be ahead of this answer.
  if (got.making.state !== 'running' || p.making.state === 'none') live({ key: p.key, making: got.making })
}
function live({ key, making }: { key: string; making: Making }) {
  const ended = making.state !== 'running' && making.state !== 'none'
  const p = found?.projects.find((x) => x.key === key)
  // The run of another review was in the way.
  if (!p) return void (ended && automatic())
  // The count is not said: that would be every single picture.
  const said = () => stateText({ ...p.making, of: undefined } as Making, pressed) || (p.making.state === 'made' ? t('make.made') : '')
  const was = said()
  p.making = making
  if (making.state === 'made') (last.set(key, making.screens), times.set(key, (times.get(key) ?? 0) + 1))
  if (pressed && pressed in p.files && said() !== was) announce(said())
  const at = document.activeElement?.getAttribute('data-anchor')?.split('screens.make:')[1]
  still()
  // The pictures have no such button.
  if (at && !document.querySelector(`[data-anchor="${CSS.escape(`screens.make:${at}`)}"]`)) document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`screens:${at}`)}"]`)?.focus({ preventScroll: true })
  // Stop is for all of it, not for the first of two Storybooks.
  if (ended && making.state !== 'stopped') void automatic()
}
onFrame('screens.live', live)
// A new worker knows no run of the old one.
onFrame('worker.started', () => {
  asked = ''
  if (review && found) lookForStories(review, review.files.filter((f) => found!.ask.paths.includes(f.path)))
})

/** '' where the box shows the pictures of `path` or nothing has run. */
function stateText(m: Making, path: string): string {
  const side = 'side' in m && m.side ? `${t(`screens.${m.side}`)}: ` : ''
  if (m.state === 'running') return `${side}${t(`make.step.${m.step}`)}${m.of ? ` ${m.done} / ${m.of}` : ''}`
  if (m.state === 'made') return madeOf(path) ? '' : t('make.none')
  return m.state === 'failed' ? `${side}${t(`make.failed.${m.why}`)}` : m.state === 'stopped' ? t('make.stopped') : ''
}

/** In the box, until there are pictures. */
export function MakeScreens({ path }: { path: string }) {
  const p = projectOf(path)!
  const { lacks, mac } = found!
  const note = `make.note:${encodeURIComponent(path)}`
  const m = p.making
  const running = m.state === 'running'
  const run = () => {
    pressed = path
    p.making = { state: 'running', step: 'files' }
    render()
    announce(stateText(p.making, path))
    void start(p, path)
  }
  return <>
    <div className="screens-head">
      <span className="screens-name"><b>{path.slice(path.lastIndexOf('/') + 1)}</b></span>
      {!lacks && <Btn className={running ? 'btn' : 'btn primary'} data-anchor={`screens.make:${path}`} aria-describedby={running ? undefined : note} onClick={running ? () => stop(p) : run}>{t(running ? 'make.stop' : m.state === 'none' ? 'make.run' : 'action.retry')}</Btn>}
      {!running && <Btn className="btn" data-anchor={`screens.cancel:${path}`} onClick={() => {
        keepScreens(path, { open: false })
        render()
        document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`screens:${path}`)}"]`)?.focus({ preventScroll: true })
      }}>{t(m.state === 'none' && !lacks ? 'action.cancel' : 'action.close')}</Btn>}
    </div>
    <div className="screens-make">
      {lacks ? <p>{t(`make.lacks.${lacks}`)}</p> : running ? <>
        <p><b>{stateText(m, path)}</b></p><p className="gh-hint">{t('make.meanwhile')}</p>
      </> : <>
        {m.state !== 'none' && <p role={m.state === 'failed' ? 'alert' : undefined}><b>{stateText(m, path)}</b></p>}
        {m.state === 'failed' && m.out && (m.why === 'browser' ? <p>{m.out}</p> : <pre tabIndex={0} aria-label={t('make.output')}>{m.out}</pre>)}
        <div id={note}><p>{t('make.note')}</p><p>{t(mac ? 'make.reach.mac' : 'make.reach.linux')}</p></div>
      </>}
    </div>
  </>
}
