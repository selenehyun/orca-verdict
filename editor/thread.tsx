/** @jsxImportSource ../vendor/react */
// A GitHub thread and a GitHub comment: on the diff, in the conversation tab and at full width. What they show and do is github.ts's
// (desk, threads, write); they keep nothing of their own.
import { useLayoutEffect, useRef, useState } from '../vendor/react/react.js'
import { flushSync } from '../vendor/react/react-dom.js'
import { commentTime, type GhComment, type GhThread, threadState } from '../src/gh-model'
import { textTag } from '../src/format'
import { nameOf } from '../src/merge'
import { t, text as textOf } from '../src/i18n'
import { prepareCardOpen } from './appear'
import { Cut, markEntry, wideId } from './conversation'
import { active, askBoxes, avatarEl, busy, cards, checkCheckout, checkoutFailure, choose, type CommentArea, commentFeedback, desk, detailsState, draftOf, editComment, focusAnchor, focusKey, fullTime, ghMark, hasCheckout, host, hover, keepFolded, lineLabel, load, loadSource, markdown, markdownSummary, nowAt, openResolved, picked, placementOf, r, remote, replyTurn, reveal, showBox, stateLabel, takesMore, threadContext, threads, write } from './github'
import { FoldArrow, Icon } from './icons'
import { apart } from './review-root'
import { Btn, BusyBtn, Own, type ReactElement, type ReactNode, TextBox } from './ui'
import { AskBox, askedCard, CommentFeedback } from './questions'

/** How the conversation tab shows a comment, in its list or at full width. */
type InTab = {
  /** In the list: its code as rows, and only its start when it is long. */
  short?: boolean
  /** The id of the entry that is named by its author and time. */
  names?: string
  /** It is on the page twice, and the other one has its id. */
  twice?: boolean
  threadWide?: boolean
  /** The buttons at the end of its head, which stays in view at full width (`wide`). */
  end?: ReactNode
  wide?: boolean
}
export const commentCard = (c: GhComment, readOnly: boolean, tab?: InTab) => (
  <div key={c.id} className="gh-c" id={tab?.twice ? undefined : `ghc-${c.id}`}>
    <Comment c={c} readOnly={readOnly} {...tab} />
  </div>
)
function Comment({ c, readOnly, short, names, end, wide, threadWide }: { c: GhComment; readOnly: boolean } & InTab) {
  const on = desk
  const own = !readOnly && (c.viewerCanUpdate || c.viewerCanDelete)
  const key = `edit:${c.id}`
  const isEditing = !readOnly && on.editing === c.id
  const feedback = isEditing ? commentFeedback(key, wide || threadWide ? 'wide' : short ? 'conv' : 'diff') : undefined
  const disclosure = `hidden-comment:${on.scope}:${short ? 'list:' : ''}${c.id}`
  const hidden = detailsState(disclosure, c.hidden)
  const words = () => markdown(c.body, { cardId: `comment:${c.id}`, compact: short })
  const said = () => short ? <Cut c={c} words={words()} /> : words()
  // What an edit or a delete goes by: the comment as this card shows it.
  const was = { body: c.body, state: c.state }
  const save = () => {
    const text = draftOf(key)
    if (text) void write(on, 'edit', { op: 'edit', commentId: c.id, body: text, was }, key, () => (on.editing = undefined))
  }
  const bin = `delete.${c.id}`
  // A redraw makes the card anew while the one before is still on the page: a question the person is at goes on in the new one, about the same text only.
  const asks = `${c.id}:${textTag(JSON.stringify(was))}`
  const [deleting, setDeleting] = useState(() => document.activeElement?.closest<HTMLElement>('.comment-delete:not([inert])')?.dataset.asks === asks)
  const actions = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (deleting) actions.current?.querySelector<HTMLButtonElement>('[data-cancel-delete]')?.focus({ preventScroll: true })
  }, [deleting])
  const cancelDelete = () => {
    setDeleting(false)
    focusAnchor(bin)
  }
  const deleteComment = () => {
    if (!deleting) return
    const row = actions.current?.closest('.gh-c')
    const thread = row?.closest('.gh-thread')
    const threadId = thread?.id.slice('ght-'.length)
    const next = [...(thread?.querySelectorAll<HTMLElement>('button[data-anchor]:not([inert] *)') ?? [])]
      .filter((el) => row && !row.contains(el) && (row.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))
      .map((el) => el.dataset.anchor!)
    const file = row?.closest('.file')?.getAttribute('aria-label')
    const fallback = file ? [`comment-file:${file}`, `ask-file:${file}`] : ['tab.conversation', 'header.list']
    flushSync(() => setDeleting(false)) // `write` redraws at once: the new card is not to go on asking
    void write(on, 'delete', { op: 'delete', commentId: c.id, was }, undefined, undefined,
      (failed, stillHere) => { if (stillHere) focusAnchor(...(failed ? [bin] : threads.some((x) => x.id === threadId) ? next : []), ...fallback) })
  }
  return (
    <>
      <div className={`gh-meta${wide ? ' wide-head' : ''}`}>
        <Own el={avatarEl(c.author, c.avatarUrl)} />
        <b id={names && `conv-who-${names}`}>{c.author ?? t('gh.ghost')}</b>
        {c.author && c.author === load?.pr.author && <span className="gh-badge">{t('gh.authorBadge')}</span>}
        <time id={names && `conv-when-${names}`} dateTime={c.createdAt} title={fullTime(c.createdAt)}>{commentTime(c.createdAt)}</time>
        {c.bot && <span className="gh-badge">bot</span>}
        {c.review && <span className={`gh-badge${c.review === 'APPROVED' ? ' ok' : c.review === 'CHANGES_REQUESTED' ? ' warn' : ''}`}>{t(`gh.review.${c.review}`)}</span>}
        {c.state === 'PENDING' && <span className="gh-badge pending">{t('gh.pendingBadge')}</span>}
        <span className="spacer" />
        {own && !isEditing && <span className="composer-own-actions" ref={actions}
          onBlur={(e) => { if (deleting && (e.target as HTMLElement).matches('[data-cancel-delete], [data-confirm-delete]') && !e.currentTarget.contains(e.relatedTarget)) setDeleting(false) }}
          onKeyDown={(e) => {
            if (!deleting || e.key !== 'Escape') return
            e.preventDefault()
            e.stopPropagation()
            cancelDelete()
          }}>
          <span className="comment-actions" inert={!!deleting}>
            {c.viewerCanUpdate && <Btn orca="ghost-muted" title={t('gh.edit')} aria-label={t('gh.edit')} data-anchor={`edit.${c.id}`} disabled={!!busy} data-write="" onClick={(e) => editComment(c, e.currentTarget)}><Icon name="edit" size={12} /></Btn>}
            {c.viewerCanDelete && <Btn orca="ghost-muted" title={t('gh.delete')} aria-label={t('gh.delete')} needs="pr" data-anchor={bin} disabled={!!busy} data-write="" onClick={() => setDeleting(true)}><Icon name="trash" size={12} /></Btn>}
          </span>
          {c.viewerCanDelete && <span className="comment-delete" data-asks={asks} inert={!deleting} role="group" aria-label={t('gh.deleteConfirm')}>
            <Btn needs="pr" className="btn sm danger" data-confirm-delete="" disabled={!!busy} data-write="" onClick={deleteComment}>{t('gh.delete')}</Btn>
            <Btn className="btn sm" data-cancel-delete="" onClick={cancelDelete}>{t('action.cancel')}</Btn>
          </span>}
        </span>}
        {end}
      </div>
      {/* Edited on GitHub while its box is open here: that text too, as saving replaces it. */}
      {isEditing && on.editFrom !== c.body && said()}
      {isEditing ? (
        <div className="gh-edit">
          <TextBox box={key} placeholder={t('gh.editPlaceholder')} onSubmit={save} initial={c.body} />
          <div className="gh-row">
            {feedback && <CommentFeedback {...feedback} />}
            {/* By the comment too: saving replaces it, so a press is not made again (beforePress) on a text the person has not seen. */}
            <Btn needs="pr" className="btn primary sm" disabled={!!busy} data-write="" data-send={`${key}:${textTag(JSON.stringify(was))}`} onClick={save}>{t('gh.save')}</Btn>
            <Btn className="btn sm" onClick={() => { desk.editing = undefined; desk.drafts.delete(key); host.render() }}>{t('action.cancel')}</Btn>
          </div>
        </div>
      ) : c.hidden !== undefined ? <details {...hidden}><summary data-anchor={disclosure}><FoldArrow />{t('gh.hidden', { reason: c.hidden.toLowerCase() || '–' })}</summary>{words()}</details> : said()}
    </>
  )
}

/** In the conversation tab (`open`, the button that opens it at full width), or at full width (`close`): why it has no line, and the code it was written on. */
type Tab = { reason?: string; code?: ReactNode; open?: ReactNode; close?: ReactNode }
export const threadCard = (x: GhThread, tab?: Tab) => <Thread key={x.id} x={x} tab={tab} />
/** A thread as a card on the diff, or whole in the conversation tab (`tab`: it has no line there). At full width it is drawn there alone,
 *  and its card on the diff behind is an empty one as high. */
function Thread({ x, tab }: { x: GhThread; tab?: Tab }) {
  if (!tab && wideId() === x.id) {
    const was = document.querySelector<HTMLElement>(`.diff :is([id="ght-${CSS.escape(x.id)}"], [data-held="${CSS.escape(x.id)}"])`)
    return <div className={was?.className ?? 'gh gh-thread'} data-held={x.id} style={{ boxSizing: 'border-box', height: `${was?.offsetHeight ?? 0}px` }} />
  }
  const on = desk
  const state = threadState(x)
  const folded = x.isResolved && !openResolved.has(x.id) && !tab?.close
  const readOnly = x.isResolved && remote() && !hasCheckout()
  const checkoutError = readOnly && checkoutFailure?.source === loadSource(r()!) ? checkoutFailure.message : ''
  const mine = cards().filter((a) => a.thread === x.id)
  const asks = mine.map(askedCard)
  const firstLine = (x.comments[0]?.body ?? '').split('\n')[0]!
  const firstWords = folded ? markdownSummary(firstLine) : undefined
  const heading = <>
    {!tab && <><Own el={ghMark()} /><span className="gh-where" title={lineLabel(x)}>{!folded ? t('gh.kind.comment') : lineLabel(x)}</span></>}
    {x.isOutdated && <span className="gh-badge">{t('gh.state.outdated')}</span>}
    {x.isResolved && <span className="gh-badge ok">{t('gh.state.resolved')}</span>}
    {tab?.reason && tab.reason !== 'outdated' && <span className="gh-badge">{t(`gh.apart.${tab.reason as 'unanchored' | 'headDiffers' | 'noFile'}`)}</span>}
    {folded && <span className="gh-sum">{`${x.comments[0]?.author ?? t('gh.ghost')}: ${(firstWords || firstLine).slice(0, 80)}`}</span>}
  </>
  const unfold = (head: HTMLElement) => {
    const focused = document.activeElement === head
    const box = folded && !tab && head.closest<HTMLElement>('.gh-thread')
    const motion = box && prepareCardOpen(box)
    if (folded) (openResolved.add(x.id), void checkCheckout())
    else {
      openResolved.delete(x.id)
      const top = tab ? undefined : head.parentElement?.getBoundingClientRect().top
      if (top !== undefined) host.keepZonePosition(() => document.getElementById(`ght-${x.id}`), top)
    }
    host.render()
    const thread = document.getElementById(`ght-${x.id}`)
    if (focused) thread?.querySelector<HTMLButtonElement>('.gh-disclosure')?.focus({ preventScroll: true })
    if (thread && motion) motion(thread)
  }
  const unresolve = x.viewerCanUnresolve && x.isResolved && !readOnly && (
    <BusyBtn needs="pr" className="btn sm" busy={busy === 'unresolve'} disabled={!!busy} data-write="" onClick={(e) => {
      e.currentTarget.focus({ preventScroll: true }) // as Resolve does
      void write(on, 'unresolve', { op: 'unresolve', threadId: x.id })
    }}>{t('gh.unresolve')}</BusyBtn>
  )
  return (
    <section className={`gh gh-thread ${state}${folded ? ' folded' : ''}`} id={`ght-${x.id}`} data-now={`thread:${x.id}`} aria-label={t('gh.threadAria', { where: lineLabel(x), state: stateLabel(state) })}
      onClick={tab ? undefined : () => (choose(x.id), markEntry(x.id, true))} ref={(el) => { if (el) follow(el, x.id, !tab) }}>
      <header className={`gh-th-head${tab?.close ? ' wide-head' : ''}`}>
        {tab?.close ? <Place x={x} /> : tab && <PlaceHead x={x} open={tab.open} />}
        {tab?.reason && tab.reason !== 'noFile' && !nowAt(x) && <span className="gh-hint">{t('gh.toFile')}</span>}
        {x.isResolved && !tab?.close
          ? <Btn className="gh-disclosure" data-anchor={`ghfold.${x.id}`} aria-expanded={!folded} onClick={(e) => unfold(e.currentTarget)}>{heading}<span className="spacer" /><span className="link"><FoldArrow />{t(folded ? 'gh.expand' : 'gh.fold')}</span></Btn>
          : heading}
        {folded && unresolve}
        {tab?.close && <><span className="spacer" />{tab.close}</>}
      </header>
      {folded ? asks /* a question in flight stays in view when the thread folds */ : <>
        {checkoutError
          ? <div className="gh-row"><span className="gh-hint">{textOf(checkoutError)}</span><Btn className="btn sm" onClick={() => void checkCheckout()}>{t('action.retry')}</Btn></div>
          : readOnly && <p className="gh-hint">{t('gh.resolvedReadOnly')}</p>}
        {tab?.code}
        {x.comments.map((c, i) => commentCard(c, readOnly, tab?.open ? { short: true, names: i ? undefined : x.id } : tab?.close ? { threadWide: true } : undefined))}
        {asks}
        <Foot x={x} area={tab?.close ? 'wide' : tab ? 'conv' : 'diff'} mine={mine} canReply={!readOnly && x.viewerCanReply}>{unresolve}</Foot>
      </>}
    </section>
  )
}
const followed = new WeakSet<HTMLElement>()
/** The lines of the thread the person is on are strong in the code, and on the diff it is the chosen one. Listened to on the element: React
 *  tells nothing of a focus that its own drawing took. */
function follow(el: HTMLElement, id: string, onDiff: boolean) {
  if (followed.has(el)) return // each redraw calls `ref` with the same one again
  followed.add(el)
  for (const [on, off] of [['mouseenter', 'mouseleave'], ['focusin', 'focusout']] as const) {
    el.addEventListener(on, () => hover(id))
    el.addEventListener(off, (e) => (e as FocusEvent).relatedTarget instanceof Node && el.contains((e as FocusEvent).relatedTarget as Node) ? null : hover(undefined))
  }
  if (onDiff) el.addEventListener('focusin', () => {
    // Each redraw gives the focus back to the box typed in: that is no new choice.
    if (picked === id) return
    choose(id)
    markEntry(id, true)
  })
}

/** A thread's end: its question box, its reply box, and what it can do. */
function Foot({ x, area, mine, canReply, children }: { x: GhThread; area: CommentArea; mine: ReturnType<typeof cards>; canReply: boolean; children: ReactNode }) {
  const on = desk
  const replyKey = `reply:${x.id}`
  const tab = area !== 'diff'
  const feedback = commentFeedback(replyKey, area)
  // Never under the words being typed or sent.
  const oneLine = askBoxes(x.id).length > 0 && focusKey !== replyKey && on.inflight?.key !== replyKey && !feedback
  // A card with no follow-up of its own (its last answer is late, or its change waits for the person) leaves asking to the foot.
  // Length first: a card whose only question just failed to send has none for one draw.
  const answered = mine.some((a) => takesMore(a) || (a.turns.length > 1 && a.turns.at(-1)!.answer === undefined && !a.turns.at(-1)!.late))
  const reply = (button?: HTMLButtonElement) => {
    const text = draftOf(replyKey)
    if (!text) return
    button?.focus({ preventScroll: true })
    void write(on, 'reply', { op: 'reply', threadId: x.id, body: text }, replyKey)
  }
  const openAsk = () => {
    showBox(x.id, x.id, `ask:${x.id}`)
    // At the end of the pane its buttons would open below the edge. On the diff the card is in Monaco, which scrolls itself.
    if (tab) document.querySelector(`[data-key="${CSS.escape(`ask:${x.id}`)}"]`)?.closest('.gh-foot')?.scrollIntoView({ block: 'nearest' })
  }
  const closeAsk = () => (showBox(x.id), focusAnchor(`ask:${x.id}`))
  const pending = load?.pr.pending
  const controls = <>
        {!answered && <Btn className="btn sm" title={t('agent.askTitle')} aria-expanded={on.askOpen.has(x.id)} data-anchor={`ask:${x.id}`} onClick={() => (on.askOpen.has(x.id) ? closeAsk() : openAsk())}>{t('agent.ask')}</Btn>}
        {x.viewerCanResolve && !x.isResolved && <Btn needs="pr" className="btn sm" disabled={!!busy} data-write="" onClick={(e) => {
          e.currentTarget.focus({ preventScroll: true }) // out of the reply box, or the keyboard would be held for it after it is gone
          void write(on, 'resolve', { op: 'resolve', threadId: x.id }, undefined, tab ? undefined : () => keepFolded(x.id))
        }}>{t('gh.resolve')}</Btn>}
        {children}
  </>
  return (
    <div className="gh-foot">
      {on.askOpen.has(x.id) && <AskBox id={x.id} placeholder={t('agent.askPlaceholder')} cancel={closeAsk} about={() => {
        const thread = active() ? threads.find((y) => y.id === x.id) : undefined
        return thread && { review: nameOf(r()!), path: thread.path, thread: thread.id, title: t('ask.aboutThread'), context: threadContext(thread), turns: [] }
      }} />}
      {canReply && (
        <div className="gh-reply">
          {oneLine
            ? <Btn className="gh-input one-line" data-kept={replyKey} data-box-scope={on.scope} onClick={() => showBox(x.id, undefined, replyKey)}>{t(draftOf(replyKey) ? 'gh.replyKept' : pending ? 'gh.replyPending' : 'gh.replyNow')}</Btn>
            : <ReplyBox box={replyKey} placeholder={t(pending ? 'gh.replyPending' : 'gh.replyNow')} onSubmit={reply} />}
        </div>
      )}
      {/* An empty reply box shrinks when it loses the focus: the button would move from under the pointer before the click. */}
      <div className="gh-row composer-thread-actions" onMouseDown={(e) => { if (document.activeElement?.matches('textarea') && e.currentTarget.parentElement!.contains(document.activeElement)) e.preventDefault() }}>
        {controls}
        {canReply && !oneLine && <>
          {!pending && <span className="gh-hint composer-reply-risk">{t('gh.replyNowHint')}</span>}
          {feedback && <CommentFeedback {...feedback} />}
          {!feedback?.sending && <span className="spacer composer-reply-spacer" />}
          <BusyBtn needs="pr" className="btn sm primary composer-reply-send" busy={on.inflight?.key === replyKey} disabled={!!busy} data-write="" data-send={replyKey}
            title={t(pending ? 'gh.replyPendingHint' : 'gh.replyNowHint')} aria-description={t(pending ? 'gh.replyPendingHint' : 'gh.replyNowHint')}
            onClick={(e) => reply(e.currentTarget)}>{t('gh.reply')}</BusyBtn>
        </>}
      </div>
    </div>
  )
}
/** The reply box, with the suggestion written out in grey, however long, and its Tab key to press. Accepted by the box alone (wireBox). */
function ReplyBox(props: { box: string; placeholder: string; onSubmit(): void }) {
  const text = replyTurn(props.box)?.githubReply
  if (!text) return <TextBox {...props} />
  return (
    <div className="gh-box">
      <TextBox {...props} />
      <div className="gh-ghost">
        <span aria-hidden="true">{text}</span>{' '}
        <Btn className="gh-take" tabIndex={-1} title={t('gh.replyUse')} aria-label={t('gh.replyUse')} onMouseDown={(e) => e.preventDefault()} onClick={(e) => {
          const ta = e.currentTarget.closest('.gh-box')!.querySelector('textarea')!
          ta.focus({ preventScroll: true })
          ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
        }}><kbd>Tab</kbd></Btn>
      </div>
    </div>
  )
}

/** Where a thread is, pressed to see it in the code. Only words when its file is not in this diff. `short`: what it shows of that place. */
function Place({ x, short }: { x: GhThread; short?: string }) {
  const p = placementOf(x)
  if (p.kind === 'apart' && p.reason === 'noFile') return <span className="gh-where">{short ?? lineLabel(x)}</span>
  return <Btn className="link gh-where" title={t(p.kind !== 'apart' ? 'gh.toCode' : nowAt(x) ? 'gh.toCodeNow' : 'gh.toFile')} aria-label={short && lineLabel(x)} data-anchor={`ghrow.${x.id}`} onClick={(e) => {
    if (e.currentTarget.closest('.plist')) host.readFromList(x.path, (closing) => reveal(x.id, closing))
    else reveal(x.id)
  }}>{short ?? lineLabel(x)}</Btn>
}
/** The same in the narrow list: the file's name and line, with the folder below. A screen reader hears the whole path. */
function PlaceHead({ x, open }: { x: GhThread; open?: ReactNode }) {
  const name = x.path.lastIndexOf('/') + 1
  return <div className="gh-place"><Place x={x} short={lineLabel(x).slice(name)} />{open}{name > 0 && <div className="gh-folder" title={x.path}>{x.path.slice(0, name - 1)}</div>}</div>
}

/** Under a file's header: the threads on the whole file, then `rest`: question cards and the box being written. */
export const fileCards = (list: GhThread[], rest: ReactElement[]) => <div className="gh-file-threads">{apart([...list.map((x) => threadCard(x)), ...rest])}</div>
/** In the conversation tab, a thread that is read on the diff: its place and its first comment. */
export const threadStart = (x: GhThread, open: ReactNode) => <><div className="gh-th-head"><PlaceHead x={x} open={open} /></div>{commentCard(x.comments[0]!, true, { short: true, names: x.id, twice: true })}</>
