/** @jsxImportSource ../vendor/react */
// Pictures a review does not have, made with the project's Storybook (src/screen-maker.ts): which files can have some, the note before a
// run, how far it is, and its end. The box and the button they stand in are those of screens.tsx.
import { fileStatus, type Review } from '../src/format'
import { t } from '../src/i18n'
import type { MadeScreen, Making, ScreenProject, SymbolWhere } from '../src/protocol'
import type { Screen } from '../src/screens'
import { sections } from './diff'
import { announce, LONG } from './github'
import { diffEl, keepScreens, render, review } from './main'
import { onFrame, tab } from './pending'
import { Btn } from './ui'
import { whereOf } from './walk'

type Found = { ask: { base: string; where: SymbolWhere; paths: string[] }; projects: ScreenProject[]; lacks?: 'sandbox' | 'browser' | 'node' }
let found: Found | undefined
let asked = ''
/** The file whose run the person started last: how far it is is said. */
let pressed = ''
export const projectOf = (path: string) => found?.projects.find((p) => path in p.files)

const shots = new Map<string, { key: string; shot: MadeScreen }>()
/** Both sides of a made picture, as screens.tsx reads pictures; undefined for any other. */
export const madeKeys = (path: string) => {
  const x = shots.get(path)
  return x && [x.shot.base, x.shot.head].map((name) => name && JSON.stringify({ made: x.key, name }))
}
export const unstable = (path: string) => !!shots.get(path)?.shot.unstable
export function madeOf(path: string): Screen[] | undefined {
  const p = projectOf(path)
  if (p?.making.state !== 'made') return
  const list = p.making.screens.flatMap((shot, i) => {
    if (!p.files[path]!.includes(shot.path)) return []
    const id = `made:${p.key}/${i}`
    shots.set(id, { key: p.key, shot })
    return [{ path: id, name: shot.name }]
  })
  return list.length ? list : undefined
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

/** Asks, once the review stands, which of `paths` have a story. Nothing of the project is run for it. */
export function lookForStories(r: Review, paths: string[]) {
  const [head, base] = [whereOf('head', '', r).where, whereOf('base', '', r).where]
  paths = paths.filter((path) => /\.(?:tsx|jsx|vue|svelte)$/.test(path) && fileStatus(r.files.find((f) => f.path === path)!) !== 'deleted')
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
      found = { ask, ...got }
      still()
      void automatic()
    } catch (e) {
      console.warn('stories not looked for', e)
      if (asked === id) asked = ''
    }
  }), 1000)
}
/** The setting that runs without a press; the worker looks at it again, and at whose pull request it is. */
async function automatic() {
  const next = found?.lacks ? undefined : found?.projects.find((p) => p.making.state === 'none')
  if (next && (await orca.settings.get('screenPictures').catch(() => null)) === 'automatic') await start(next, true)
}
async function start(p: ScreenProject, auto?: true) {
  const got = await tab('screens.make', { ...found!.ask, key: p.key, ...(auto ? { auto } : {}) }, LONG).catch((e: Error): { making: Making } => ({ making: { state: 'failed', why: 'other', out: e.message } }))
  // How far a run is comes as events, which may be ahead of this answer.
  if (got.making.state !== 'running' || p.making.state === 'none') live({ key: p.key, making: got.making })
}
function live({ key, making }: { key: string; making: Making }) {
  const ended = making.state !== 'running' && making.state !== 'none'
  const p = found?.projects.find((x) => x.key === key)
  // The run of another review was in the way.
  if (!p) return void (ended && automatic())
  const was = stateText(p.making)
  p.making = making
  if (pressed && pressed in p.files && stateText(making) !== was) announce(making.state === 'made' ? t('make.made') : stateText(making))
  const at = document.activeElement?.getAttribute('data-anchor')?.split('screens.make:')[1]
  still()
  // The pictures have no such button.
  if (at && making.state === 'made') document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`screens:${at}`)}"]`)?.focus({ preventScroll: true })
  if (ended) void automatic()
}
onFrame('screens.live', live)
// A new worker knows no run of the old one.
onFrame('worker.started', () => {
  asked = ''
  if (review && found) lookForStories(review, found.ask.paths)
})

function stateText(m: Making): string {
  if (m.state === 'running') return `${m.side ? `${t(`screens.${m.side}`)}: ` : ''}${t(`make.step.${m.step}`)}${m.of ? ` ${m.done} / ${m.of}` : ''}`
  return m.state === 'failed' ? t(`make.failed.${m.why}`) : m.state === 'stopped' ? t('make.stopped') : ''
}

/** In the box, until there are pictures. */
export function MakeScreens({ path }: { path: string }) {
  const p = projectOf(path)!
  const lacks = found!.lacks
  const m = p.making
  const running = m.state === 'running'
  const run = () => {
    pressed = path
    p.making = { state: 'running', step: 'files' }
    render()
    announce(stateText(p.making))
    void start(p)
  }
  return <>
    <div className="screens-head">
      <span className="screens-name"><b>{path.slice(path.lastIndexOf('/') + 1)}</b></span>
      {!lacks && <Btn className={running ? 'btn' : 'btn primary'} data-anchor={`screens.make:${path}`} onClick={running ? () => void tab('screens.stop', { key: p.key }).catch((e: unknown) => console.warn('not stopped', e)) : run}>{t(running ? 'make.stop' : m.state === 'none' ? 'make.run' : 'action.retry')}</Btn>}
      {!running && <Btn className="btn" data-anchor={`screens.cancel:${path}`} onClick={() => {
        keepScreens(path, { open: false })
        render()
        document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`screens:${path}`)}"]`)?.focus({ preventScroll: true })
      }}>{t(m.state === 'none' && !lacks ? 'action.cancel' : 'action.close')}</Btn>}
    </div>
    <div className="screens-make">
      {lacks ? <p>{t(`make.lacks.${lacks}`)}</p> : running ? <>
        <p><b>{stateText(m)}</b></p><p className="gh-hint">{t('make.meanwhile')}</p>
      </> : <>
        {m.state !== 'none' && <p role={m.state === 'failed' ? 'alert' : undefined}><b>{stateText(m)}</b></p>}
        {m.state === 'failed' && m.out && <pre tabIndex={0} aria-label={t('make.output')}>{m.out}</pre>}
        <p>{t('make.note')}</p><p>{t('make.reach')}</p>
      </>}
    </div>
  </>
}
