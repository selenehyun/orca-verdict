/** @jsxImportSource ../vendor/react */
// Pictures a review does not have, made with the project's Storybook (src/screen-maker.ts): which files can have some, how the Storybook is
// built (src/screen-setup.ts), the note before a run, how far it is, and its end. The box and the button they stand in are those of screens.tsx.
import { fileStatus, type Review, type ReviewFile } from '../src/format'
import { t, text as textOf } from '../src/i18n'
import { sameReview } from '../src/merge'
import type { MadeScreen, Making, ScreenBuild, ScreenProject, ScreenSetup, SymbolWhere } from '../src/protocol'
import type { Screen } from '../src/screens'
import { sections } from './diff'
import { announce, LONG } from './github'
import { binding, diffEl, flash, keepScreens, keptFile, render, review } from './main'
import { focusTerminal, onFrame, paced, tab, why } from './pending'
import { Btn } from './ui'
import { whereOf } from './walk'

type Found = { r: Review; ask: { base: string; where: SymbolWhere; paths: string[] }; projects: ScreenProject[]; lacks?: 'sandbox' | 'browser' | 'node'; mac?: true }
let found: Found | undefined
/** The last question which files have a story. `file`: there once it is sent, with the tab's file then (undefined before the tab has one). */
let looked: { id: string; files: ReviewFile[]; file?: string; got?: 'found' | 'none' | 'failed' } | undefined
/** The file whose run the person started last: how far it is is said. */
let pressed = ''
/** What the person types about a Storybook's build, by its id, until it is kept. `refused`: they pressed Save on it. */
const typing = new Map<string, ScreenBuild & { refused?: true }>()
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
/** Both sides are the same file: known before they are read. */
export const madeSame = (path: string) => !!shots.get(path)?.shot.same
export const madeErrors = (path: string) => shots.get(path)?.shot.errors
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
  if (!head || !base || !paths.length || (!r.github && !r.repo?.headSha)) return void (found = looked = undefined)
  const ask = { base: base.ref, where: { ref: head.ref, ...(head.github ? { github: head.github } : {}) }, paths }
  const id = JSON.stringify(ask)
  if (looked?.id === id && looked.got !== 'failed') return
  const mine: typeof looked = (looked = { id, files })
  found = undefined
  setTimeout(() => requestIdleCallback(async () => {
    await binding
    if (looked !== mine) return
    mine.file = keptFile()
    try {
      const got = await tab('screens.find', ask, LONG)
      if (looked !== mine) return
      // None to make, or a worker that does not know the question.
      if (!got?.projects.length) return void (mine.got = 'none')
      mine.got = 'found'
      found = { r, ask, ...got }
      for (const { key, making } of got.projects) if (making.state === 'made') last.set(key, making.screens)
      else if (making.state === 'none') last.delete(key)
      still()
      void automatic()
    } catch (e) {
      console.warn('stories not looked for', e)
      if (looked === mine) mine.got = 'failed'
    }
  }), 1000)
}
/** Asks once more when the tab got its file or GitHub could be read: a question that failed, or that found none or is still open without this file. */
export function lookAgain() {
  if (!review || !looked || looked.got === 'found') return
  if (looked.got !== 'failed' && (!('file' in looked) || !keptFile() || keptFile() === looked.file)) return
  const { files } = looked
  looked = undefined
  lookForStories(review, files)
}
const stop = (p: ScreenProject) => void tab('screens.stop', { key: p.key }).catch((e: unknown) => console.warn('not stopped', e))
/** The setting that runs without a press; the worker looks at it again, and at whose pull request it is. */
async function automatic() {
  const next = found?.lacks ? undefined : found?.projects.find((p) => p.making.state === 'none' && p.setup.build?.ran)
  if (next && (await paced(() => orca.settings.get('screenPictures')).catch(() => null)) === 'automatic') await start(next)
}
/** `path`: the file whose button was pressed. A run takes so many stories, those of the first file first. */
async function start(p: ScreenProject, path?: string) {
  const { ask } = found!
  const { command, output } = p.setup.build!
  const got = await tab('screens.make', { ...ask, key: p.key, build: { command, output }, ...(path ? { paths: [path, ...ask.paths.filter((x) => x !== path)] } : { auto: true as const }) }, LONG).catch((e: Error): { making: Making } => ({ making: { state: 'failed', why: 'other', out: e.message } }))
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
const focusOn = (name: string, path: string) => document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`screens.${name}:${path}`)}"]`)?.focus({ preventScroll: true })
/** What is known of a build, wherever it was changed: by the person, by an agent's answer, in another tab. */
function known(setup: ScreenSetup) {
  const all = found?.projects.filter((p) => p.setup.id === setup.id) ?? []
  if (!all.length) return
  const said = (s: ScreenSetup) => s.finding ? t('make.setup.finding') : s.failed ? t(`make.setup.failed.${s.failed.why}`) : s.found ? t('make.setup.found') : s.build ? t('make.setup.runs') : ''
  const was = said(all[0]!.setup)
  const [, name, at] = /^screens\.(\w+):(.*)$/s.exec(document.activeElement?.getAttribute('data-anchor') ?? '') ?? []
  for (const p of all) p.setup = setup
  if (pressed && all.some((p) => pressed in p.files) && said(setup) !== was) announce(said(setup))
  still()
  // Its button went: on to what comes next, and never to the one that runs, which a second press of the same key would press.
  if (name && at && all.some((p) => at in p.files) && !document.querySelector(`[data-anchor="${CSS.escape(`screens.${name}:${at}`)}"]`)) focusOn(setup.finding ? 'stopSearch' : setup.build ? 'edit' : 'search', at)
}
onFrame('screens.setup', known)
// A new worker knows no run of the old one.
onFrame('worker.started', () => {
  if (!review || !looked) return
  if (looked.got === 'none') return void (looked.id = '')
  const { files } = looked
  looked = undefined
  lookForStories(review, files)
})

/** '' where the box shows the pictures of `path` or nothing has run. */
function stateText(m: Making, path: string): string {
  const side = 'side' in m && m.side ? `${t(`screens.${m.side}`)}: ` : ''
  if (m.state === 'running') return `${side}${t(`make.step.${m.step}`)}${m.of ? ` ${m.done} / ${m.of}` : ''}`
  if (m.state === 'made') return madeOf(path) ? '' : t('make.none')
  return m.state === 'failed' ? `${side}${t(`make.failed.${m.why}`, { gb: m.gb ?? 4 })}` : m.state === 'stopped' ? t('make.stopped') : ''
}

const Build = ({ build }: { build: ScreenBuild }) => <dl className="screens-build">
  <div><dt>{t('make.setup.command')}</dt><dd>{build.command}</dd></div>
  <div><dt>{t('make.setup.output')}</dt><dd>{build.output}</dd></div>
</dl>

/** In the box, until there are pictures. */
export function MakeScreens({ path }: { path: string }) {
  const p = projectOf(path)!
  const { lacks, mac } = found!
  const note = `make.note:${encodeURIComponent(path)}`
  const { id, build, found: other, finding, failed } = p.setup
  // What was wrong with another build than the one kept now says nothing about this one.
  const old = p.making.state === 'failed' ? p.making.build : undefined
  const m: Making = old && (old.command !== build?.command || old.output !== build.output) ? { state: 'none' } : p.making
  const running = m.state === 'running'
  const typed = running || finding ? undefined : typing.get(id)
  const at = (name: string) => ({ 'data-anchor': `screens.${name}:${path}` })
  const run = () => {
    pressed = path
    p.making = { state: 'running', step: 'files' }
    render()
    announce(stateText(p.making, path))
    void start(p, path)
  }
  /** What the worker answers it also tells every tab. */
  const send = (asked: Promise<ScreenSetup & { refused?: true }>, done?: (s: ScreenSetup & { refused?: true }) => void) => {
    pressed = path
    asked.then((s) => (done?.(s), known(s)), (e: unknown) => flash(textOf(why(e))))
  }
  const search = () => {
    typing.delete(id)
    send(tab('screens.search', { id, project: p.project, where: found!.ask.where }))
  }
  const save = (as: ScreenBuild) => send(tab('screens.build', { id, build: { command: as.command, output: as.output } }), (s) => {
    if (s.refused) return void typing.set(id, { ...as, refused: true })
    typing.delete(id)
    announce(t('make.setup.saved'))
  })
  const edit = () => {
    typing.set(id, { command: build?.command ?? '', output: build?.output ?? '' })
    render()
    focusOn('command', path)
  }
  const field = (name: 'command' | 'output') => <label>
    <span>{t(`make.setup.${name}`)}</span>
    <input type="text" className="gh-url" {...at(name)} data-box={`screens.${name}:${id}`} spellCheck={false} autoComplete="off" aria-describedby={name === 'output' ? `${note}.hint` : undefined} aria-invalid={typed!.refused} defaultValue={typed![name]}
      onInput={(e) => { typing.get(id)![name] = e.currentTarget.value }} onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) (e.preventDefault(), save(typing.get(id)!))
      }} />
  </label>
  const back = <Btn className="btn" {...at('cancel')} onClick={() => {
    if (typed) {
      typing.delete(id)
      render()
      return focusOn(build ? 'edit' : 'type', path)
    }
    keepScreens(path, { open: false })
    render()
    document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`screens:${path}`)}"]`)?.focus({ preventScroll: true })
  }}>{t(typed || (m.state === 'none' && !failed && !lacks) ? 'action.cancel' : 'action.close')}</Btn>
  return <div className="screens-box">
    <div className="screens-head">
      <span className="screens-name"><b>{path.slice(path.lastIndexOf('/') + 1)}</b></span>
      {lacks ? back : running ? <Btn className="btn" {...at('make')} onClick={() => stop(p)}>{t('make.stop')}</Btn> : finding ? <Btn className="btn" {...at('stopSearch')} onClick={() => send(tab('screens.stopSearch', { id }))}>{t('make.stop')}</Btn> : <span className="screens-do">{typed ? <>
        <Btn className="btn primary" {...at('save')} onClick={() => save(typed)}>{t('make.setup.save')}</Btn>
        <Btn className="btn" {...at('search')} onClick={search}>{t(build ? 'make.setup.again' : 'make.setup.find')}</Btn>
        {back}
      </> : build ? <>
        <Btn className="btn primary" {...at('make')} aria-describedby={note} onClick={run}>{t(m.state === 'none' ? 'make.run' : 'action.retry')}</Btn>
        <Btn className="btn" {...at('edit')} onClick={edit}>{t('make.setup.edit')}</Btn>
        {back}
      </> : <>
        <Btn className="btn primary" {...at('search')} aria-describedby={note} onClick={search}>{t('make.setup.find')}</Btn>
        <Btn className="btn" {...at('type')} onClick={edit}>{t('make.setup.type')}</Btn>
        {back}
      </>}</span>}
    </div>
    <div className="screens-make">
      {lacks ? <p>{t(`make.lacks.${lacks}`)}</p> : running ? <>
        <p><b>{stateText(m, path)}</b></p><p className="gh-hint">{t('make.meanwhile')}</p>
      </> : finding ? <>
        <p><span className="spin" aria-hidden="true" />{' '}<b>{t('make.setup.finding')}</b></p><p className="gh-hint">{t('make.setup.wait')}</p>
        {finding.terminalId && <p><Btn className="btn" {...at('agent')} onClick={() => focusTerminal(finding.terminalId!, flash)}>{t('make.setup.see')}</Btn></p>}
      </> : typed ? <>
        {field('command')}
        {field('output')}
        {typed.refused && <p role="alert">{t('make.setup.refused')}</p>}
        <p id={`${note}.hint`} className="gh-hint">{t('make.setup.outputHint')}</p>
      </> : <>
        {m.state !== 'none' && <p role={m.state === 'failed' ? 'alert' : undefined}><b>{stateText(m, path)}</b></p>}
        {m.state === 'failed' && m.out && (m.why === 'browser' ? <p>{m.out}</p> : <pre tabIndex={0} aria-label={t('make.output')}>{m.out}</pre>)}
        {failed && <div role="alert"><p><b>{t(`make.setup.failed.${failed.why}`)}</b></p>{failed.out && <p>{textOf(failed.out)}</p>}</div>}
        {build ? <div id={note}>
          <p><b>{t('make.setup.runs')}</b></p>
          <Build build={build} />
          {other && <><p>{t('make.setup.found')}</p><Build build={other} /><p><Btn className="btn sm" {...at('use')} onClick={() => save(other)}>{t('make.setup.use')}</Btn></p></>}
          <p>{t('make.note')}</p><p>{t(mac ? 'make.reach.mac' : 'make.reach.linux')}</p>
        </div> : <div id={note}>
          {!failed && <p><b>{t('make.setup.unknown')}</b></p>}
          <p>{t('make.setup.how')}</p><p className="gh-hint">{t('make.setup.once')}</p>
        </div>}
      </>}
    </div>
  </div>
}
