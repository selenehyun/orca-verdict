/** @jsxImportSource ../vendor/react */
// The walkthrough around its code: the lines above it (what it is about, the steps, the buttons, the ask box and the answers), the choice
// among several files, the changed lines while the file is read, and the note under the step's lines. walk.ts has the state, the editor
// and its motion, and says when each is drawn.
import { Fragment, memo } from '../vendor/react/react.js'
import { answerOf, answersOf, type Check, citationRef, claimOf, questionLabel, questionOrigin, type Stop } from '../src/explain'
import type { CodeRef, Finding, Review } from '../src/format'
import { ariaKey, keyOf, locale, t, text as textOf } from '../src/i18n'
import { backKey } from '../src/cursor/geometry'
import { openFileButton } from './diff'
import { AskMore, HunksDiff, sev, stepAsk, StopStrip } from './finding-card'
import { announce, answerMarkdown } from './github'
import { mode, review } from './main'
import { apart, drawAnew, drawSlot } from './review-root'
import { Own } from './ui'
import { CIRCLED, closeWalk, type FileText, pickMatch, requestMore, stepOf, stopWhere, type Trail, walk, walkStep } from './walk'

/** The finding's claim, or on an answer track the question and its answer. */
function Headline({ f, track }: { f: Finding; track?: string }) {
  const a = track ? answerOf(f, track) : undefined
  const request = a?.requestId ? f.explain?.requests.find((q) => q.id === a.requestId) : undefined
  return (
    <div className="claim-line" data-anchor="walk.claim">
      <span className="dot" aria-hidden="true" />
      {a ? <>
        <span className="track-q">{questionLabel(a)}</span>{' '}
        {a.answer && answerMarkdown(a.answer, a.steps, a.citationsStale || request?.citationsStale ? null : review, questionOrigin(request ?? { text: a.question }, review?.files), `walk-answer:${f.id}:${a.id}`)}
      </> : claimOf(f)?.text ?? f.title}
    </div>
  )
}

/** After a jump to a definition or a usage. */
const TrailNav = ({ stop, trail }: { stop: Stop; trail: Trail }) => (
  <div className="nav trail">
    <span className="where">{`${stop.path}:${stop.line}`}</span>
    {stop.ref === 'base' && <span className="side">{t('side.base')}</span>}
    <span className="spacer" />
    <Own el={openFileButton(stop.path)} />
    <button type="button" className="btn" aria-keyshortcuts={backKey(true)} onClick={trail.back}><kbd>{backKey()}</kbd>{` ${t('symbols.back')}`}</button>
    <button type="button" className="btn" aria-keyshortcuts="Escape" onClick={trail.leave}><kbd>Esc</kbd>{` ${t('symbols.leave')}`}</button>
  </div>
)

/** `chip`: walk.ts's own element, which says for a moment that the file changed. */
const Nav = ({ stops, at, chip }: { stops: Stop[]; at: number; chip: HTMLElement }) => (
  <div className="nav" data-anchor="walk.nav">
    <span className="walk-location"><span className="where" data-say="">{stopWhere(at, stops.length, stops[at])}</span><Own el={chip} /></span>
    <span className="spacer" />
    <button type="button" className="btn" disabled={at === 0} aria-keyshortcuts="ArrowLeft" onClick={() => walkStep(-1)}>{t('walk.prev')}</button>
    {at === stops.length - 1
      ? <button type="button" className="btn primary" aria-keyshortcuts="Space" onClick={() => closeWalk(true)}>{t('walk.close')}</button>
      : <button type="button" className="btn primary" aria-keyshortcuts="Space ArrowRight" data-anchor="walk.next" onClick={() => walkStep(1)}>{t('walk.next')}</button>}
    {!walk!.answer && <button type="button" className="btn" aria-keyshortcuts={ariaKey('ask')} onClick={() => requestMore()}>{keyOf('ask') && <kbd>{keyOf('ask')}</kbd>}{` ${t('ask.button')}`}</button>}
    <button type="button" className="btn" aria-keyshortcuts="Escape" onClick={() => closeWalk()}><kbd>Esc</kbd>{` ${t('walk.back')}`}</button>
  </div>
)

const AskBox = memo(AskMore, () => true)
let made = 0
/** What the ask box was drawn for, and its key. */
let asked: { mode: unknown; locale: string; key: number } | undefined
/** New elements each time, but for an open ask box, each part on its own (`apart`): taken out of the page, even to be put back, it loses the focus and what is being composed. */
export function showNarration(box: Element, f: Finding, stops: Stop[], at: number, chip: HTMLElement) {
  const { track, answer } = walk!
  if (asked?.mode !== mode || asked.locale !== locale()) asked = { mode, locale: locale(), key: ++made }
  const ask = answer ? undefined : stepAsk(f, stops[at])
  const draw = ++made
  drawSlot(box, apart([
    ...(answer?.trail ? [<TrailNav key={draw} stop={stops[at]} trail={answer.trail} />] : [
      <Headline key={draw} f={f} track={track} />,
      <StopStrip key={draw} f={f} stops={stops} at={at} track={track} select={(i) => walkStep(i - at)} />,
      <Nav key={draw} stops={stops} at={at} chip={chip} />
    ]),
    ask?.asking && <AskBox key={asked.key} atStep />,
    <Fragment key={draw}>{ask?.rest}</Fragment>
  ]))
}

/** Which of several files is on screen, and the others to take instead. The list stays the same element, so it keeps the focus. */
export function showMatches(box: HTMLElement, { path, matches, partial }: FileText, f: Finding, stop: Stop) {
  box.dataset.step = stepOf(f, stop)
  const wasHidden = box.hidden
  box.hidden = !matches
  if (!matches) return
  const says = t(partial ? 'cited.partial' : 'cited.several', { n: matches.length, path: stop.path })
  drawSlot(box, (
    <Fragment key={JSON.stringify([says, matches])}>
      <span>{says}</span>
      {/* No `value`: React would put the old file back while the one just picked is read. */}
      <select className="gh-pick" aria-label={says} ref={(list) => { if (list) list.value = path! }} onChange={(e) => pickMatch(stop, e.currentTarget.value)}>
        {matches.map((at) => <option key={at} value={at}>{at}</option>)}
      </select>
    </Fragment>
  ))
  // Spoken here, not as `data-say`: the file is read after the redraw.
  const line = `${says} ${path}`
  if (wasHidden || box.dataset.said !== line) announce(line, 'cited')
  box.dataset.said = line
}

/** Why the step's file cannot be shown. `missingIn`: the review whose repository does not have it. */
export function showUnreadable(box: Element, stop: Stop, error: string, { retry, missingIn }: { retry?(): void; missingIn?: Review }) {
  const url = missingIn && browseUrl(stop.ref, missingIn)
  drawAnew(box, <>
    {t('walk.unreadable', { ref: stop.ref, path: stop.path, error: textOf(error) })}
    {retry && <button type="button" className="btn sm" onClick={retry}>{t('action.retry')}</button>}
    {url && <button type="button" className="btn sm" onClick={() => void orca.shell?.openExternal(url).catch(() => null)}>{t('cited.browse')}</button>}
  </>)
}
/** The repository's files on GitHub at the commit the step cites. */
function browseUrl(ref: CodeRef, source: Review) {
  const at = citationRef(source, ref)?.split('...')[0]
  if (!at || !source.github) return
  const { owner, repo } = source.github
  return `https://github.com/${owner}/${repo}/tree/${at}`
}

/** The review already has the changed lines while git is reading the whole file. */
export function previewStop(stop: Stop) {
  const file = (walk?.answer?.review ?? review)?.files.find((f) => f.path === stop.path)
  const line = stop.ref === 'base' ? 'oldNo' : 'newNo'
  for (const hunk of file?.hunks ?? []) {
    const at = hunk.lines.findIndex((row) => row[line] === stop.line)
    if (at >= 0) return <HunksDiff hunks={[{ ...hunk, lines: hunk.lines.slice(Math.max(0, at - 12), at + 24) }]} />
  }
}

/** The note under the step's lines. `ref`: the side that was read. */
export function showNote(box: Element, f: Finding, stop: Stop, { at, total, ref, check }: { at: number; total: number; ref: CodeRef; check?: Check | 'pending' }) {
  const failed = check && check !== 'pending' && !check.ok ? check : undefined
  const kind = t(stop.kind === 'claim' ? 'step.claim' : stop.kind === 'code' ? 'step.code' : 'step.path')
  const isLive = [...(f.explain?.steps ?? []), ...answersOf(f).flatMap((a) => a.steps)].find((x) => x.id === stop.stepId)?.live
  const suggestion = stop.kind === 'claim' && claimOf(f)?.suggestion
  drawAnew(box, (
    <div className={`walk-note${failed ? ' unverified' : ''}`} style={sev(f)} data-anchor="walk.note" data-now="step">
      <div className="walk-note-head">
        <span className="sev">{`${CIRCLED[at] ?? at + 1} ${kind}`}</span>
        {isLive && <span className="live-tag" title={t('walk.liveTagTitle')}>{t('walk.liveTag')}</span>}
        {stop.symbol && <code>{stop.symbol}</code>}
        <span className="loc">{`${t(ref === 'base' ? 'side.base' : 'side.head')} · ${at + 1}/${total}`}</span>
      </div>
      <p>{stop.note}</p>
      {failed && <div className="unverified-why">{t('check.failed', { reason: textOf(failed.reason) })}</div>}
      {suggestion && <p className="suggestion">{suggestion}</p>}
    </div>
  ))
}
