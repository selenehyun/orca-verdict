/** @jsxImportSource ../vendor/react */
// The hint line: what stands between the header and the code. render() draws it (showHint) from the state as it is then; the line of
// unsent texts comes after the diff, whose boxes it asks for (drawAway).
import { Fragment, type ReactNode } from '../vendor/react/react.js'
import { cameText, type Review } from '../src/format'
import type { PrChoice } from '../src/gh-model'
import { ariaKey, codeOf, type Key, keyOf, t, text as textOf } from '../src/i18n'
import { failed, FailNote, StateChip } from './controls'
import { h } from './diff'
import { HunksDiff } from './finding-card'
import { awayLine } from './github'
import { FoldArrow, Icon } from './icons'
import { bindTo, binding, boundFile, came, choices, diskChanged, openedElsewhere, type hub, rebind, refusal, reload, reloadDisk, render, skills, slots } from './main'
import { discardUnsent, submitting, unsent } from './sync'
import { Btn, BusyBtn } from './ui'
import { deltaLine, stepDelta } from './walk'
import { drawSlot } from './review-root'

let made = 0
let awayMade = 0
let above: ReactNode
let below: ReactNode
/** It keeps the last draw's line until this draw's boxes are there to ask (drawAway), so the diff keeps its height. */
let away: ReactNode
const draw = () => drawSlot(slots.hint,
  <Fragment key={made}>{above}<div className="gh-away-room">{away}</div>{below}</Fragment>
)
/** With new elements each time (the key), as showBar. `lost`: texts no key opens here; `narrow`: why the list or the split view is folded. */
export function showHint(r: Review, gh: ReturnType<typeof hub.banners>, lost: LostText[], narrow?: 'narrow.folded' | 'narrow.split') {
  made++
  const delta = deltaLine()
  above = <><Brief r={r} />{came && <div className="hintbar came">{cameText(came)}</div>}<LeftOut all={r.leftOut ?? []} /><DraftReady /><Unread {...gh} /></>
  const moved = openedElsewhere?.file === boundFile && openedElsewhere && openedElsewhere.expires > Date.now()
    ? t('gh.openedElsewhere', { workspace: openedElsewhere.workspace }) : undefined
  below = <>{moved && <div className="hintbar" data-say={moved}>{moved}</div>}<Banners {...gh} />{lost.map((x, i) => <Lost key={i} {...x} />)}<Tab /><Unsent boxes={unsentBoxes()} />{narrow && <Narrow say={narrow} />}{delta && <Delta {...delta} />}</>
  draw()
}
export function drawAway(later?: Set<string>) {
  const line = awayLine(later)
  away = line && <Away key={++awayMade} {...line} />
  draw()
}

/** The review's header lines, each only when the agent wrote it: what the change does, the verdict, what it could not check;
 *  then what a review skill's run said of the last two. */
function Brief({ r }: { r: Review }) {
  const run = skills.said(r)
  const of = (v?: string) => (v && run?.name ? `${run.name} · ${v}` : v)
  const lines = ([['does', 'head.whatItDoes', r.whatItDoes], ['verdict', 'head.verdict', r.verdict], ['nc', 'head.notChecked', r.notChecked], ['verdict', 'head.verdict', of(run?.verdict)], ['nc', 'head.notChecked', of(run?.notChecked)]] as const).filter(([, , v]) => v)
  return lines.length ? <section className="brief" data-anchor="header.brief" aria-label={t('head.aria')}>{lines.map(([cls, k, v], i) => <p key={i} className={cls}><b>{t(k)}</b><span>{v}</span></p>)}</section> : null
}

let leftOutOpen = false
/** The findings the agent left out for a decision that came with the branch, to look at. */
function LeftOut({ all }: { all: NonNullable<Review['leftOut']> }) {
  if (!all.length) return null
  const from = [...new Set(all.map((x) => x.from))]
  const title = t('head.leftOut', { n: all.length, file: from.join(', ') })
  return (
    <section className="gh-apart left-out">
      <Btn className="fold-toggle" data-anchor="btn.leftOut" aria-expanded={leftOutOpen} onClick={() => ((leftOutOpen = !leftOutOpen), render())}><FoldArrow /><b>{title}</b></Btn>
      {leftOutOpen && <div className="gh-apart-list" role="region" tabIndex={0} aria-label={title}><ul>{all.map((x, i) => <li key={i}>{x.title} <code>{`${x.file}:${x.line}`}</code>{from.length > 1 && <> <code>{x.from}</code></>}</li>)}</ul></div>}
    </section>
  )
}

/** Why the list or the split view is folded, with the icon of the header's list button where the words name it. */
function Narrow({ say }: { say: 'narrow.folded' | 'narrow.split' }) {
  const button = t(say === 'narrow.folded' ? 'list.expand' : 'list.collapse')
  const listKey = keyOf('list') ?? 'none'
  const [before, after] = t(say, { button: '\n', listKey }).split('\n')
  return <div className="hintbar" data-say={t(say, { button: t('narrow.button', { name: button }), listKey })}>{before}<span className="narrow-icon" role="img" aria-label={button}><Icon name="list" size={14} /></span>{after}</div>
}

/** The one line about REVIEW.md (skills.ts notice), until the person presses its button or puts it away. */
function DraftReady() {
  const n = skills.notice()
  return n && <div className="hintbar draft-ready" data-say={n.said}>{n.said}{' '}<BusyBtn className="btn sm" busy={n.busy} onClick={n.press}>{n.label}</BusyBtn><Close onClick={n.close} /></div>
}

const Close = ({ onClick }: { onClick: () => void }) => <Btn className="icon-btn" aria-label={t('action.close')} onClick={onClick}><Icon name="close" /></Btn>
type Gh = ReturnType<typeof hub.banners>
/** Why GitHub is not reachable, with the fix, and which PR to take. */
function Unread({ unread, choosing, unasked, take, choose, pending }: Gh) {
  const prs = (list: PrChoice[]) => list.map((pr, i) => <Btn key={i} className="btn sm gh-choice" title={pr.title} onClick={() => take(pr)}><b>{`${pr.owner}/${pr.repo}#${pr.number}`}</b><span className="gh-choice-title">{pr.title}</span><StateChip pr={pr} /></Btn>)
  return (
    <>
      {unread && <div className="gh-banner err" role="alert"><b>GitHub</b><span>{unread.text}</span>{prs(unread.prs)}<Btn className="btn sm" onClick={unread.retry}>{t('gh.retry')}</Btn></div>}
      {choosing && <div className="gh-banner" role="region" aria-label={t('gh.changePr')}><span>{choosing.text}</span>{prs(choosing.prs)}<Close onClick={choosing.close} /></div>}
      {failed(pending, unasked) && <div className="gh-banner err"><FailNote p={pending} of={unasked} retry={choose} /></div>}
    </>
  )
}
/** The 3,000-file cap, a moved head, the last refused write, a write on its way, and texts and questions whose place is gone. */
function Banners({ capped, moved, active, fresh, freshen, notice, busy, lost, asks, pending }: Gh) {
  return (
    <>
      {capped && <div className="gh-banner warn">{t('gh.capped', capped)}</div>}
      {moved ? (
        <div className="gh-banner warn">
          <span data-say="">{moved}</span>
          <BusyBtn className="btn sm" data-anchor="btn.ghFresh" disabled={busy} busy={pending.busy(fresh)} onClick={freshen}>{t('gh.rebuild')}</BusyBtn>
          <FailNote p={pending} of={fresh} retry={freshen} />
        </div>
      ) : active && pending.error(fresh) && <div className="gh-banner err"><FailNote p={pending} of={fresh} retry={freshen} /></div>}
      {notice && <div className="gh-banner err" role="alert"><span>{textOf(notice.text)}</span>{notice.stale && <Btn className="btn sm" onClick={freshen}>{t('gh.refresh')}</Btn>}<Close onClick={notice.close} /></div>}
      {busy && <div className="gh-banner" data-say="">{t('gh.sending')}</div>}
      {lost.length + asks.length > 0 && <div className="gh-apart"><div className="gh-apart-list">{lost.map((x, i) => <Lost key={i} {...x} />)}{asks}</div></div>}
    </>
  )
}

/** A text whose place is gone, to copy or discard. `stop`: its press is not a click elsewhere. */
export type LostText = { text: string; where?: string; why: Key; discard: () => void; stop?: true }
const Lost = ({ text, where, why, discard, stop }: LostText) => (
  <section className="gh gh-thread gh-lost" aria-label={t('gh.lostText')}>
    <header className="gh-th-head"><b>{t('gh.lostText')}</b>{where !== undefined && <span className="gh-where">{where}</span>}</header>
    <textarea className="gh-input" rows={2} readOnly aria-label={t('gh.lostText')} defaultValue={text} />
    <Discard why={why} discard={discard} stop={stop} />
  </section>
)
const Discard = ({ why, discard, stop }: Pick<LostText, 'why' | 'discard' | 'stop'>) =>
  <div className="gh-row"><span className="gh-hint">{t(why)}</span><span className="spacer" /><button type="button" className="btn sm" onClick={(e) => { if (stop) e.stopPropagation(); discard() }}>{t('gh.lostTextDiscard')}</button></div>

/** The tab's file: changed on disk, or not bound. A refused bind says what to do, and its 다시 시도 binds again (the kept file only) once the person did it. */
function Tab() {
  const changed = diskChanged || codeOf(refusal) === 'handoff.notThisFile'
  const error = reload.error('disk')
  return (
    <>
      {changed && (
        <div className="hintbar" data-say={t('sync.changed')}>
          {t('sync.changed')}{' '}{boundFile && <code title={boundFile}>{boundFile.split(/[/\\]/).at(-1)}</code>}{' '}
          <button type="button" className="btn sm" disabled={reload.busy('disk') || submitting()} onClick={reloadDisk}>{t('sync.reload')}</button>
          {error && <span data-say="">{textOf(error)}</span>}
        </div>
      )}
      {refusal && (!changed || choices.length > 0) && (
        <div className="hintbar" data-say={textOf(refusal)}>
          {textOf(refusal)}{' '}
          {choices.map((c) => <button key={c.file} type="button" className="btn sm" title={c.file} disabled={!!binding} onClick={() => bindTo(c.file)}>{`${c.ws}: ${c.rel}`}</button>)}
          <button type="button" className="btn sm" disabled={!!binding} onClick={() => void rebind()}>{t('action.retry')}</button>
        </div>
      )}
    </>
  )
}

const unsentText = new Map<string, HTMLTextAreaElement>()
/** What a hand-off could not put back (editor/sync.ts recallSubmission), to copy or discard. */
const unsentBoxes = () =>
  unsent.map(({ key, text }) => {
    // The same box at each redraw, so what the person selected in it to copy stays.
    const box = unsentText.get(key) ?? h('textarea', { class: 'gh-input', rows: String(Math.min(8, text.split('\n').length + 1)), readonly: true, 'aria-label': t('gh.lostText') }, text)
    unsentText.set(key, box)
    const at = box.scrollTop
    if (document.activeElement === box) queueMicrotask(() => (box.focus({ preventScroll: true }), (box.scrollTop = at)))
    return { key, box }
  })
const Unsent = ({ boxes }: { boxes: ReturnType<typeof unsentBoxes> }) => boxes.map(({ key, box }) => (
  <section key={key} className="gh gh-thread gh-lost" aria-label={t('gh.lostText')} ref={(el) => void el?.insertBefore(box, el.lastChild)}>
    <header className="gh-th-head"><b>{t('gh.lostText')}</b></header>
    <Discard why="handoff.unsentHint" discard={() => (discardUnsent(key), unsentText.delete(key), render())} />
  </section>
))

/** Texts whose box is not on screen, by PR and account, to read and copy. Folded until asked for, open when the PR failed to load. */
function Away({ title, open, toggle, texts }: NonNullable<ReturnType<typeof awayLine>>) {
  return (
    <section className="gh-apart" id="gh-away">
      <Btn className="fold-toggle" aria-expanded={open} onClick={toggle}><FoldArrow /><b>{title}</b></Btn>
      {open && (
        <div className="gh-apart-list" role="region" tabIndex={0} aria-label={title}>
          {texts.map(({ id, whose, what, text, off, copy, discard }) => {
            let box: HTMLTextAreaElement | null = null
            return (
              <section key={id} className="gh gh-thread gh-lost" aria-label={what}>
                <header className="gh-th-head"><b>{whose}</b><span className="gh-where">{what}</span></header>
                {text.trim() && <textarea className="gh-input" rows={3} readOnly aria-label={`${whose} · ${what}`} defaultValue={text} ref={(el) => void (box = el)} onKeyDown={(e) => e.stopPropagation()} />}
                <div className="gh-row">
                  <span className="spacer" />
                  {text.trim() && <Btn className="btn sm" data-anchor={`copy.away:${id}`} onClick={() => copy(box!)}>{t('gh.copy')}</Btn>}
                  <Btn className="btn sm" data-anchor={`discard.away:${id}`} disabled={off} onClick={discard}>{t('gh.lostTextDiscard')}</Btn>
                </div>
              </section>
            )
          })}
        </div>
      )}
    </section>
  )
}

/** What changed since the person last looked. */
function Delta({ fixed, answers, outside, left, open, openAnswer, clear }: NonNullable<ReturnType<typeof deltaLine>>) {
  return (
    <div className="delta" role="region" aria-label={t('delta.since')} data-anchor="delta">
      <div className="delta-row">
        <b>{t('delta.since')}</b>
        {fixed > 0 && <span className="chip-n fixed">{t('delta.fixed', { n: fixed })}</span>}
        {answers > 0 && <button type="button" className="btn sm chip-n answered" data-anchor="btn.newAnswer" onClick={openAnswer}>{t('delta.answered', { n: answers })}</button>}
        {outside !== undefined && <span className="chip-n outside">{t('delta.outside', { n: outside })}</span>}
        <span className="spacer" />
        {left > 0 && <button type="button" className="btn" aria-keyshortcuts={ariaKey('nextNew')} data-anchor="btn.deltaNext" onClick={stepDelta}>{t('delta.next', { n: left })}{keyOf('nextNew') && <kbd>{keyOf('nextNew')}</kbd>}</button>}
        {(open || left > 0) && <button type="button" className="link" onClick={clear}>{t('delta.clear')}</button>}
      </div>
      {open && (open.cut
        ? <div className="delta-hunk"><div className="label">{t('delta.outsideCut', { path: open.path, line: open.line })}</div></div>
        : <div className="delta-hunk"><div className="label">{t('delta.outsideAt', { path: open.path, line: open.line, adds: open.adds, dels: open.dels })}</div><HunksDiff hunks={[{ header: '', lines: open.lines }]} /></div>)}
    </div>
  )
}
