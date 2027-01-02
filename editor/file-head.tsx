/** @jsxImportSource ../vendor/react */
// The head of each file in the diff, and the line in place of code that is not there. diff.ts draws both (renderDiff).
import { Fragment } from '../vendor/react/react.js'
import { countsOf, fileStatus, type Review, type ReviewFile, type SelectionExplanation } from '../src/format'
import { ariaKey, keyOf, t } from '../src/i18n'
import { sizeChange } from '../src/screens'
import { selectionChanged } from '../src/cursor/interact'
import { fileAt, hiddenLines, hiddenMoves, onlyForm, turnHidden, turnMoves, whyOnly } from './forms'
import { linesNote, markTitle, pressMark, sections, selIcon } from './diff'
import { pressFold } from './appear'
import { canComment, headMatches, refused, snapshotHead, startReason, viewed, viewedToggle, waitsFor } from './github'
import { focusFileBehavior, foldFile, hub, lineCounts, openFileSection, openInOrca, pickedBehavior, render, reserveBehaviorCount, review } from './main'
import { FileBehaviorCount } from './file-behavior-count'
import { newCodeCount } from './new-code'
import { Counts } from './panel/panel'
import { drawSlot } from './review-root'
import { pictureOf, screensIn, ScreensButton } from './screens'
import { Own, type ReactElement } from './ui'
import { FileViewSwitch, type FileViewChoice } from './file-view-switch'
export type { FileView } from './file-view-switch'

const drawn = new WeakMap<HTMLElement, { shows: string; diffNote?: HTMLElement }>()
/** Draws a head as a slot of the review root, and only when it shows something else than before, wherever that came from: everything it shows is
 *  compared, down to the elements its components make. They are called for that: none with hooks. What a press needs besides, it reads then. */
export function drawHead(head: HTMLElement, ...[r, file, reason, away, marks, behaviorCount, preview, diffNote]: Parameters<typeof fileHead>) {
  try {
    const node = fileHead(r, file, reason, away, marks, behaviorCount, preview, diffNote)
    const shows = JSON.stringify(node, (_, x) => {
      while (typeof x?.type === 'function') x = x.type(x.props)
      return x
    })
    const was = drawn.get(head)
    if (was?.shows === shows && was.diffNote === diffNote && head.firstChild) return // empty: it threw, and is tried again
    drawn.set(head, { shows, diffNote })
    drawSlot(head, node)
    return true
  } catch (e) {
    reportError(e) // Called outside React, so no slot catches it. The other files still have to be drawn; this head stays as it was until the next draw.
  }
}

/** Drawn over the last one: new elements for every file at each draw made the browser lay out the whole page again. The key gives
 *  new ones where a press means something else than before: a click that comes with a draw then still does what it was pressed for.
 *  `away`: outside the change, with no line counts and nothing on GitHub to mark viewed. `marks`: the explanations that have no line on screen. */
function fileHead(r: Review, file: ReviewFile, reason: false | 'automatic' | 'viewed' | 'manual', away: boolean, marks: SelectionExplanation[], behaviorCount: number, preview?: FileViewChoice, diffNote?: HTMLElement) {
  const collapsed = !!reason
  const prReady = hub.active()
  const prControls = !away && (prReady || !!r.github)
  const { path, previousPath, note } = file
  const status = fileStatus(file)
  // A preview shows no lines, so none are hidden there, nor left out of the counts.
  const previewed = preview?.view === 'preview'
  const hidden = away || previewed ? undefined : hiddenLines(file)
  const moves = away || previewed ? undefined : hiddenMoves(file)
  const only = !away && onlyForm(r, file)
  const picture = pictureOf(r, file)
  const size = typeof picture === 'object' && !picture.same && sizeChange(picture)
  const counts = previewed ? countsOf(file) : lineCounts(file, picture)
  return <Fragment key={JSON.stringify([collapsed, snapshotHead, viewed[path]])}>
    <span className="file-head-name"><span role="heading" aria-level={2} style={{ display: 'contents' }}><button type="button" className="name" data-anchor={`file-name.${path}`} aria-expanded={!collapsed} onClick={() => {
      foldFile(path, !collapsed)
      pressFold(path)
      if (collapsed) openFileSection(path)
      render()
      sections.get(path)?.head.querySelector<HTMLElement>('.name')?.focus({ preventScroll: true })
    }}>{path}</button></span>{!away && newCodeCount(path)}</span>
    {reason && <span className="file-status" data-fold-reason={reason}>{t(`file.fold.${reason}`)}</span>}
    {previousPath && <span className="file-status renamed" title={previousPath}>{t('file.renamedFrom', { path: previousPath })}</span>}
    {status !== 'modified' && note !== 'emptied' && <span className={`file-status ${status}`}>{t(`file.${status}`)}</span>}
    {note === 'rebuilt' && <span className="file-status" title={t('file.note.rebuiltTitle')}>{t('file.note.rebuilt')}</span>}
    {hidden ? <button type="button" className="btn forms-turn" data-anchor={`forms.turn.${path}`} title={[whyOnly(file, hidden.of), t(hidden.plus ? 'forms.show' : 'forms.hide')].filter(Boolean).join('. ')} onClick={() => turnHidden(fileAt(path)!)}>{t(!hidden.plus ? 'forms.shown' : only ? 'forms.fileHidden' : 'forms.hidden', { n: hidden.all })}</button>
      : only && <span className="file-status" title={whyOnly(file)}>{t('forms.file')}</span>}
    {!!moves?.all && <button type="button" className="btn forms-turn" data-anchor={`moved.turn.${path}`} title={t(moves.hides ? 'forms.show' : 'forms.hide')} onClick={() => turnMoves(fileAt(path)!)}>{t(!moves.hides ? 'moved.shown' : counts === 'moved' ? 'moved.fileHidden' : 'moved.hidden', { n: moves.all })}</button>}
    {!away && <span className={`counts${picture ? ' picture' : ''}${size || picture === 'reading' ? ` sized${status === 'modified' ? ' both' : ''}` : ''}`}><Counts of={counts === 'form' || counts === 'moved' ? { plus: 0, minus: 0 } : counts} />{size && <span className={`size ${size[0] === '+' ? 'plus' : 'minus'}`}>{size}</span>}</span>}
    <span className="file-head-meta">
      {!away && <><ScreensButton r={r} path={path} collapsed={collapsed} />{prControls && <Viewed path={path} ready={prReady} />}</>}
      {preview && <FileViewSwitch path={path} {...preview} />}
    </span>
    <span className={away ? 'file-head-actions away' : 'file-head-actions'}>
      {!away && (behaviorCount > 0 || (r.github?.headSha && reserveBehaviorCount(path))) && <span className="file-head-count" data-label={t('behavior.count', { n: 1 })}><FileBehaviorCount count={behaviorCount} anchor={`behavior-count:${path}`} open={!collapsed && pickedBehavior?.path === path} activate={() => focusFileBehavior(path)} fileHead /></span>}
      <span className="gh-pair btn-group">
        {(prControls ? ['comment', 'ask'] as const : ['ask'] as const).map((x) => {
          const name = t(x === 'ask' ? 'gh.askFile' : 'gh.commentFile')
          return <button key={x} type="button" className="btn icon" inert={x === 'comment' && !prReady} aria-label={name} title={name} data-anchor={`${x}-file:${path}`} onClick={() => hub.compose(path, undefined, undefined, undefined, x === 'ask' ? x : undefined)} dangerouslySetInnerHTML={{ __html: selIcon(x) }} />
        })}
      </span>
      <button type="button" className="btn" aria-label={t('file.openAria', { path })} aria-keyshortcuts={ariaKey('openFile')} onClick={() => openInOrca(path)}>{t('file.open')}{keyOf('openFile') && <kbd>{keyOf('openFile')}</kbd>}</button>
    </span>
    <span className="file-head-end">
      {marks.map((x) => {
        const title = markTitle(r, x)
        return <button key={x.id} type="button" className={`selection-mark-dot in-file${selectionChanged(r, x) ? ' changed' : ''}`} title={title} aria-label={`${t('selectionMarks.count', { n: 1 })} · ${title}`} data-line={x.line}
          onMouseDown={(e) => e.stopPropagation()} onClick={(e) => pressMark(review!.selectionExplanations?.find((y) => y.id === x.id) ?? x, e.currentTarget)}>{`L${x.line}`}</button>
      })}
      {diffNote && <Own el={diffNote} />}
    </span>
  </Fragment>
}

/** The Viewed checkbox (set only by this explicit check). */
function Viewed({ path, ready }: { path: string; ready: boolean }) {
  const state = viewed[path]
  const stuck = state !== 'VIEWED' && !headMatches()
  const held = waitsFor('pr') ? startReason('pr') : undefined
  const toggle = viewedToggle(path)
  return <>
    {ready && state === 'DISMISSED' && <span className="gh-badge warn" title={t('gh.dismissedTitle')}>{t('gh.dismissed')}</span>}
    <label className="gh-viewed" inert={!ready} title={stuck ? canComment() : t('gh.viewedTitle')}>
      {/* On the click: React's onChange comes with it too, also when the click is refused, and then misses the next one. */}
      <input type="checkbox" data-anchor={`header.viewed.${path}`} disabled={!ready || !state || stuck} defaultChecked={state === 'VIEWED'} {...held} onClick={(e) => {
        e.stopPropagation()
        if (refused('pr')) return e.preventDefault()
        const box = e.currentTarget
        toggle(box.checked)
        box.checked = viewed[path] === 'VIEWED' // refused: back to what it is
      }} />
      <span>{t('gh.viewed')}</span>
    </label>
  </>
}

let made = 0
/** Right under the head: the before and after pictures of `path`, then the threads and questions on the whole file, which are new elements each time (review-root.tsx drawAnew). */
export function underHead(path: string | undefined, threads: ReactElement | null) {
  return <>{path && screensIn(path)}<Fragment key={++made}>{threads}</Fragment></>
}

/** In place of the code: why a file has none (`why`), or that its lines are still read, or could not be, with Retry. */
export function noLines(why?: string) {
  const failed = why ? null : linesNote()
  return <div key="note" className={`hunk-head${why ? ' file-note' : ''}`}>{why ?? (failed ? <Own el={failed} /> : t('diff.loading'))}</div>
}
