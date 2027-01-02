/** @jsxImportSource ../vendor/react */
// Questions and boxes on the code: the card of a question and its answers, the edit an agent proposes in it, the box of a comment or a
// question on lines or a file, and a changed behavior. What they show and do is github.ts's (desk, askTurn, prepareChange).
import type { ChangeDelivery, ChangeStep, GhQuestion as Asked, GhTurn as Turn } from '../src/protocol'
import { rangeEnds, type LineAnchor } from '../src/gh-model'
import type { Mutation } from '../src/github'
import { keyLabel } from '../src/cursor/geometry'
import { codeOf, t, text as textOf } from '../src/i18n'
import { nameOf } from '../src/merge'
import { agentWho, answerAgentName, answerMarkdown, answerPlaces, askBoxes, askContext, askMark, askTitle, askTurn, asksHere, behaviorContext, behaviorDescriptions, behaviorId, type BehaviorPlace, behaviorTitle, busy, canComment, changeCards, changeState, commentFeedback, type Composer, composerKey, desk, displayAgent, draftOf, drop, dropSent, earlier, EARLIER_ROOM, elapsed, fileDiff, focusAnchor, focusOn, focusSoon, ghMark, host, isAsking, keepView, load, loadHere, LONG, moreId, nextOrder, noteId, placeOf, prepareChange, putBack, r, replyAsk, saidIn, session, sessionReady, showBox, showDelivery, startAsk, takesMore, threads, turnSources, unplace, write } from './github'
import { layOut } from './diff'
import { Icon } from './icons'
import { BehaviorChange, BehaviorSides, type Bars } from './behavior-change'
import { BehaviorLine } from './behavior-line'
import { focusBehavior } from './main'
import { NeedsYou } from './needs-you'
import { focusTerminal, sent as sentToWorker, tab, why } from './pending'
import { Btn, BusyBtn, Own, type ReactElement, type ReactNode, TextBox } from './ui'

/** Why the question in this box was not sent, until it is sent again. */
function NotSent({ box }: { box: string }) {
  const why = draftOf(box) && desk.failed.get(box)
  return why ? <p className="gh-banner err" role="alert">{textOf(why)}</p> : null
}

/** "질문" on a thread or a changed behavior: the person's question with that as context (`about`), to the agent session. */
export function CommentFeedback({ sending, text, refresh }: NonNullable<ReturnType<typeof commentFeedback>>) {
  return <span className={`gh-hint comment-feedback${sending ? '' : ' fail-note'}`} data-sending={sending || undefined} role={sending ? undefined : 'alert'}>
    {text}{refresh && <Btn className="link inline" onClick={refresh}>{t('gh.refresh')}</Btn>}
  </span>
}

export function AskBox({ id, placeholder, about, onEscape, cancel }: { id: string; placeholder: string; about(): Asked | undefined; onEscape?(): void; cancel?(): void }) {
  const key = `ask:${id}`
  const on = desk
  const send = async () => {
    const text = draftOf(key)
    if (!text || on !== desk || isAsking(key, on.drafts)) return
    // As the inline box does: a card in its place at once, the answer in it; a refused send keeps the box.
    const card = about()
    if (!card) return
    const release = startAsk(key, on.drafts)
    on.asked.push(card)
    on.askOpen.delete(id)
    const sent = await askTurn(card, text, { key }).finally(release)
    if (!sent) return void (drop(card), on === desk && !askBoxes(id).length && on.askOpen.add(id), keepView(), host.render())
    if (draftOf(key, on) === text) (dropSent(key, on), host.render()) // the draw saves the view without it
  }
  const hint = sessionReady() ? t('agent.askHint', { agent: session.agent!.agent }) : t('agent.askHintNone')
  return (
    <div className="gh-ask">
      <NotSent box={key} />
      {cancel && <div className="composer-label"><Own el={askMark()} />{t('agent.askTitle')}</div>}
      <TextBox box={key} placeholder={placeholder} onSubmit={() => void send()} onEscape={onEscape} leave={cancel} />
      <div className="gh-row">
        {!cancel && <span className="gh-hint"><Own el={askMark()} />{hint}</span>}
        <span className="spacer" />
        {cancel && <Btn className="btn sm" onClick={cancel}>{t('action.cancel')}</Btn>}
        <Btn className="btn sm primary" data-send={key} title={cancel ? hint : undefined} aria-description={cancel ? hint : undefined} onClick={() => void send()}>{t('agent.send')}<kbd>{keyLabel('⌘↵')}</kbd></Btn>
      </div>
    </div>
  )
}

export const behaviorNote = (p: BehaviorPlace, split: boolean, deleted: boolean, bars: Bars) => <BehaviorNote key={behaviorId(p)} p={p} split={split} deleted={deleted} bars={bars} />
export const behaviorRow = (p: BehaviorPlace, deleted: boolean) => {
  const id = behaviorId(p)
  return <BehaviorLine key={id} id={id} place={p} row deleted={deleted} activate={keyboard => {
    focusBehavior(p, true, true)
    if (keyboard) focusSoon(() => {
      const ask = document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`ask:${id}`)}"]`)
      if (ask) {
        layOut(ask)
        host.focusUnseen(ask)
      }
    })
  }} />
}
/** A changed behavior opened on the diff. Its question card takes its place. `deleted`: it stands behind a whole deleted run, so it names its line. */
function BehaviorNote({ p, split, deleted, bars }: { p: BehaviorPlace; split: boolean; deleted: boolean; bars: Bars }) {
  const on = desk
  const id = behaviorId(p)
  const asking = on.askOpen.has(id)
  const anchor: LineAnchor = { line: p.line, side: p.side === 'old' ? 'LEFT' : 'RIGHT' }
  const title = behaviorTitle(anchor)
  const toggle = () => {
    if (asking) on.askOpen.delete(id)
    else (on.askOpen.add(id), focusOn(`ask:${id}`))
    host.render()
    if (asking) focusAnchor(`ask:${id}`)
  }
  const about = (): Asked | undefined => {
    const review = r()
    if (!review || !host.behaviors().some((x) => behaviorId(x) === id)) return
    const code = review.files.find((f) => f.path === p.path)?.hunks?.flatMap((x) => x.lines).find((x) => x[p.side === 'old' ? 'oldNo' : 'newNo'] === p.line)?.text
    const x = { path: p.path, anchor, code, behavior: p.text }
    const { before, after } = p
    return { ...x, review: nameOf(review), title, context: behaviorContext(x, review, { before, after }), turns: [] }
  }
  return (
    <section className={`gh behavior-lines${split ? ' split' : ''}${asking ? ' asking' : ''}`} role="note" data-now={id} aria-label={title} data-side={p.side} data-line={p.line}>
      <BehaviorSides before={p.before} after={p.after} old={bars.old} now={bars.now} line={deleted ? p.line : undefined}>
        <Btn className="link" title={t('behavior.ask')} aria-expanded={asking} data-anchor={`ask:${id}`} onClick={toggle}>{t('agent.ask')}</Btn>
      </BehaviorSides>
      {asking && <div className={`behavior-ask ${p.after ? 'after' : 'before'}`}><AskBox id={id} placeholder={t('behavior.ask')} about={about} onEscape={toggle} /></div>}
    </section>
  )
}

export const composeBox = (c: Composer) => <Compose key="compose" c={c} />
/** The box of a new comment or question, on lines or on a file. */
function Compose({ c }: { c: Composer }) {
  const key = composerKey(c)
  const on = desk
  const drawnFor = r()!
  const diff = fileDiff(drawnFor, c.path)
  const shape = JSON.stringify(c)
  const sameBox = () => JSON.stringify(on.composer) === shape
  const here = () => on === desk && sameBox() && host.shows(drawnFor) && fileDiff(r()!, c.path) === diff
  const gh = !!c.gh
  /** Why a comment cannot go now: the box stays one, with its text, and its send does nothing. */
  const blocked = gh ? canComment() : undefined
  const pending = !!load?.pr.pending
  const where = c.anchor ? `${c.path}:${c.anchor.startLine ? `${c.anchor.startLine}–${c.anchor.line}` : c.anchor.line}${c.anchor.side === 'LEFT' ? ` (${t('gh.left')})` : ''}` : `${c.path} · ${t('gh.fileComment')}`
  const ends = c.anchor ? rangeEnds(c.anchor) : undefined
  const title = !gh ? askTitle({ ...c, code: c.quote?.text }) : ends ? t(ends.to ? 'gh.commentOnLines' : 'gh.commentOnLine', { from: ends.from, to: ends.to ?? '' }) : t('gh.newComment', { where })
  const close = () => {
    if (!sameBox()) return
    on.composer = undefined
    host.render()
    if (!c.anchor && !c.finding) focusAnchor(`${gh ? 'comment' : 'ask'}-file:${c.path}`)
  }
  const post = (single: boolean) => {
    const text = on.drafts.get(key) ?? ''
    if (!text.trim() || !here() || canComment()) return
    const m: Mutation = single && c.anchor ? { op: 'single', path: c.path, body: text, anchor: c.anchor } : { op: 'thread', path: c.path, body: text, ...(c.anchor ? { anchor: c.anchor } : {}) }
    void write(on, single ? 'single' : 'thread', m, key, () => sameBox() && (on.composer = undefined))
  }
  const whole = c.action === 'ask' && !c.anchor && !c.quote && !c.finding
  const canAsk = c.action === 'ask' && (!!c.quote || whole)
  const ask = async () => {
    const owner = on.drafts
    const text = draftOf(key, on)
    if (!text || !canAsk || isAsking(key, owner) || !here()) return
    if (c.finding && c.quote) {
      if (host.ask(c.finding, c.quote, text)) dropSent(key, on), close()
      return
    }
    const release = startAsk(key, owner)
    // The card takes the box's place at once; a refused send puts the box and its text back.
    const card: Asked = { review: nameOf(r()!), path: c.path, anchor: c.anchor, title, ...(c.quote ? { code: c.quote.text, context: askContext(placeOf(c), c.quote.text) } : { context: '' }), turns: [], selection: c.selection, inlineSelection: c.inlineSelection }
    on.asked.push(card)
    if (sameBox()) on.composer = undefined
    dropSent(key, on) // the card holds the question now
    let sent: boolean
    try {
      sent = await askTurn(card, text, { key, box: c })
    } finally {
      release()
    }
    if (!sent) putBack(card, text, c, on)
    host.render()
  }
  const feedback = gh ? commentFeedback(key, 'diff') : undefined
  const off = !!busy || !!blocked
  const alternate = gh && !pending && c.anchor && <Btn className="btn sm" disabled={off} data-send={`${key}:single`} title={t('gh.singleHint')} aria-description={t('gh.singleHint')} onClick={() => post(true)}>{t('gh.addSingle')}</Btn>
  const hint = gh ? t(pending ? 'gh.pendingHint' : 'gh.singleHint') : t(whole ? 'gh.askFileHint' : 'gh.askHint')
  const send = <kbd>{keyLabel('⌘↵')}</kbd>
  return (
    <section className="gh gh-compose" data-destination={gh ? 'github' : 'agent'} data-now="compose" data-anchor={canAsk ? 'ask.box' : undefined} aria-label={gh ? t('gh.composeAria', { where }) : title}>
      <header className="gh-th-head">
        <Own el={gh ? ghMark() : askMark(c.finding && draftOf(key))} /><span className="gh-where" title={title}>{title}</span>
        <Btn orca="ghost-muted" className="icon-btn composer-close" title={t('action.cancel')} aria-label={t('action.cancel')} aria-keyshortcuts="Escape" onClick={close}><Icon name="close" size={12} /></Btn>
        {gh && (c.finding || c.suggestedFinding) && <kbd className="gh-suggestion-key" aria-hidden="true">Tab</kbd>}
      </header>
      {blocked && <p className="gh-banner warn" data-say="">{blocked}</p>}
      <NotSent box={key} />
      <TextBox box={key} placeholder={t(gh ? 'gh.composePlaceholder' : whole ? 'gh.askFilePlaceholder' : 'gh.askPlaceholder')} operation={JSON.stringify([gh ? 'post' : 'ask', c.finding, c.quote])} composer={c} onSubmit={gh ? () => post(false) : ask} onEscape={close} />
      <div className="gh-row">
        {feedback ? <CommentFeedback {...feedback} /> : <span className="gh-hint composer-hint">{hint}</span>}
        <span className="spacer" />
        {canAsk && <BusyBtn className={gh ? 'btn sm' : 'btn primary sm'} data-send={`${key}:ask`} title={hint} aria-description={hint} busy={isAsking(key, on.drafts)} onClick={ask}>{t('agent.ask')}{!gh && send}</BusyBtn>}
        {alternate}
        {gh && (
          <BusyBtn className="btn primary sm" busy={!!feedback?.sending} disabled={off} data-send={`${key}:post`} title={hint + ' (' + keyLabel('⌘↵') + ')'} aria-keyshortcuts={keyLabel('⌘↵').startsWith('⌘') ? 'Meta+Enter' : 'Control+Enter'} aria-description={hint} onClick={() => post(false)}>{t(pending ? 'gh.addReviewComment' : 'gh.startReview')}{send}</BusyBtn>
        )}
      </div>
    </section>
  )
}

/** The proposal the keyboard is in, by its question, and the button there, by its anchor or else its text: a redraw takes both off the page. */
let changeFocus: { id: string; label: string; anchor?: string } | undefined
addEventListener('pointerdown', () => { changeFocus = undefined }, true)
addEventListener('focusin', ({ target }) => {
  const el = target as HTMLElement, box = el.closest<HTMLElement>('[data-change]')
  changeFocus = box ? { id: box.dataset.change!, label: el === box ? '' : el.textContent!, anchor: el.dataset.anchor } : undefined
})
function ChangeGroup({ turn, className, label, children }: { turn: Turn; className: string; label: string; children: ReactNode }) {
  // Monaco lays a card out some frames later.
  const give = (box: HTMLElement, tries: number) => requestAnimationFrame(() => {
    if (changeFocus?.id !== turn.id || !document.hasFocus() || box.contains(document.activeElement)) return
    const { label, anchor } = changeFocus
    if (box.isConnected) ([...box.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].find((x) => anchor ? x.dataset.anchor === anchor : x.textContent === label) ?? box).focus({ preventScroll: true })
    if (tries) give(box, tries - 1)
  })
  return <div className={className} role="group" aria-label={label} data-change={turn.id} tabIndex={-1} ref={(box) => { if (box && changeFocus?.id === turn.id) give(box, 30) }}>{children}</div>
}
/** The edit proposed in an answer: what approving it does, how far it is, and what came of it. */
function changeBox(card: Asked, turn: Turn): ReactElement | null {
  if (!turn.proposal || !turn.prHead || !turn.choice) return null
  const state = changeState(turn)
  const { delivery, target } = state
  if (delivery?.state === 'cancelled') return <ChangeGroup turn={turn} className="gh-hint" label={t('ask.changeTitle')}>{t('ask.changeCancelled')}</ChangeGroup>
  const changes = turn.proposal.changes.map((line, i) => <li key={i}>{line}</li>)
  const going = ({ push, branch }: { push?: string; branch: string }) =>
    push ? <li>{t('ask.changePush', { repo: push, branch })}</li> : turn.proposal!.commit ? <li>{t('ask.changeCommit')}</li> : null
  if (delivery) return (
    <ChangeGroup turn={turn} className="gh-change" label={delivery.workspace}>
      <div>{delivery.workspace}</div>
      {turn.workAnswer === undefined && <ul>{changes}{going(delivery)}</ul>}
      {turn.workAnswer !== undefined ? <div>{answerMarkdown(turn.workAnswer, [], turnSources.get(turn)?.review, undefined, `thread-work:${turn.id}`)}</div>
        : delivery.state === 'sending' ? <div data-say="">{t('agent.launchUnconfirmed', { agent: displayAgent(delivery.agent) })}</div>
          // The clock is outside: inside, a screen reader would read it out every second.
          : <div><span data-say="">{t('ask.changeDone.send')}{' · '}{displayAgent(delivery.agent)}{' '}{t(turn.late ? 'ask.late' : 'ask.changeWorking')}</span>{' '}<span data-since={delivery.since}>{elapsed(delivery.since)}</span></div>}
    </ChangeGroup>
  )
  if (!target && !state.error && !state.step && !state.loading) prepareChange(turn)
  const agent = displayAgent(turn.choice.id)
  /** A person's press on the card on screen; `act` rejects with why nothing went out. */
  const press = async (event: MouseEvent, act: () => Promise<ChangeDelivery>) => {
    if (!event.isTrusted || state.working || !asksHere().includes(card)) return
    state.working = true
    state.error = state.note = undefined
    try {
      const done = act()
      host.render()
      showDelivery(turn, await done)
    } catch (e) {
      const error = why(e), code = codeOf(error) ?? ''
      state.step = undefined
      if (code !== 'error.host.timeout') unplace(turn) // it may still go out: prepareChange finds out
      if (['ask.changeAgain', 'ask.changeBusy', 'error.host.timeout'].includes(code)) prepareChange(turn, code === 'ask.changeAgain' ? error : undefined)
      else {
        state.error = error
        if (['ask.changeHead', 'ask.changeBehind', 'ask.changeExpired'].includes(code)) state.target = undefined
      }
    } finally {
      state.working = undefined
      keepView(true)
      host.render()
    }
  }
  const approve = (event: MouseEvent) => press(event, () => {
    state.step = target!.existing ? 'send' : 'fetch'
    // Its place is the press, not the delivery: a question asked meanwhile is newer.
    turn.askedOrder ??= turn.order ?? 0
    turn.order = nextOrder()
    keepView(true)
    const live = threads.find((x) => x.id === card.thread)
    const suggest = replyAsk(live)
    turn.suggest = !!suggest
    delete turn.replied
    const context = JSON.stringify({ ...(suggest ? { replyRequest: suggest } : {}), location: card.path, lines: card.anchor, code: card.code, context: turnSources.get(turn)?.context ?? card.context, ...(live ? { comments: saidIn(live) } : {}),
      conversation: card.turns.slice(0, card.turns.indexOf(turn) + 1).map(({ q, answer, workAnswer }) => ({ q, answer, ...(workAnswer ? { result: workAnswer } : {}) })) })
    return sentToWorker('gh.changeApply', { token: target!.token, ...(state.project ? { projectId: state.project } : {}), choice: turn.choice!, context }, LONG)
  })
  const cancel = (event: MouseEvent) => press(event, () => tab('gh.changeCancel', { token: target!.token }).catch((error: unknown) => {
    state.target = undefined // a failed cancel leaves nothing to approve until the card has read the state again
    throw error
  }))
  const steps: ChangeStep[] = state.step === 'send' && (!target || target.existing) ? ['send'] : ['fetch', 'create', 'checkout', 'send']
  if (state.step) return (
    <ChangeGroup turn={turn} className="gh-change" label={t('ask.changeTitle')}>
      <div><ol>{steps.slice(0, steps.indexOf(state.step) + 1).map((step) => (
        <li key={step}>
          <span aria-hidden="true">{step === state.step ? '◌ ' : '✓ '}</span>
          <span data-say="">{step !== state.step ? t(`ask.changeDone.${step}`) : step === 'send' ? t('ask.changeSending', { agent }) : t(`gh.local.step.${step}`)}</span>
        </li>
      ))}</ol></div>
    </ChangeGroup>
  )
  const existing = target?.existing
  const noProject = target && !existing && !target.projects.length
  const status = state.error ? textOf(state.error)
    : noProject ? t('gh.local.noProject', { repo: `${loadHere()?.pr.owner}/${loadHere()?.pr.repo}` })
    : target?.busy ? t('ask.changeBusy', { agent: displayAgent(target.busy) })
    : state.note ? textOf(state.note) : target ? '' : t('gh.local.looking')
  return (
    <ChangeGroup turn={turn} className="gh-change" label={t('ask.changeTitle')}>
      <strong>{t('ask.changeTitle')}</strong>
      <ul>
        {changes}
        {target && !noProject && <>
          <li>{existing ? t('ask.changeExisting', { name: existing.name, agent }) : t('ask.changeNew', { agent })}</li>
          {going(target)}
          {target.push && existing?.ahead ? (
            <li>{t('ask.changeAhead', { n: existing.ahead })}<ul>{existing.commits!.map((commit, i) => <li key={i}>{commit}</li>)}{existing.ahead > existing.commits!.length && <li>…</li>}</ul></li>
          ) : null}
          {existing?.dirty && <li>{t('ask.changeDirty')}</li>}
          {turn.proposal.push && !target.push && <li>{t(target.forkNoPush ? 'gh.local.forkNoPush' : 'ask.changeLocalOnly')}</li>}
        </>}
      </ul>
      {target && !existing && target.projects.length > 1 && (
        <select className="gh-pick" aria-label={t('gh.local.project')} defaultValue={state.project} onChange={(e) => { state.project = e.currentTarget.value }}>
          {target.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <div data-say="" className="gh-hint">{status}</div>
      <div className="gh-row">
        {target?.busy || noProject || (!target && state.error)
          ? !['ask.changeHead', 'ask.changeExpired'].includes(codeOf(state.error ?? '') ?? '') && <Btn className="btn sm" disabled={!!state.working || !!state.loading} onClick={() => (prepareChange(turn), host.render())}>{t('action.retry')}</Btn>
          : target && <Btn className="btn sm primary" disabled={!!state.working || !!state.loading} onClick={(e) => void approve(e.nativeEvent)}>{t(target.push ? 'ask.changeApprovePush' : 'ask.changeApprove')}</Btn>}
        {target && <Btn className="btn sm" disabled={!!state.working} onClick={(e) => void cancel(e.nativeEvent)}>{t('action.cancel')}</Btn>}
      </div>
    </ChangeGroup>
  )
}

export const askedCard = (a: Asked) => <AskedCard key={`asked:${a.turns[0]?.id}`} a={a} />
/** A question and what came of it: its answers, the edits they propose, and the box for the next question. */
function AskedCard({ a }: { a: Asked }) {
  const key = `ask-more:${a.turns[0]?.id}`
  const box = moreId(a)
  const on = desk
  const last = a.turns[a.turns.length - 1]
  // One way to a session on the card: that of the last question while it has no answer, else the approved work's once it went out, else the one that answered.
  const work = last?.sent && last.answer === undefined ? undefined : a.turns.flatMap((turn) => { const d = changeCards.get(turn)?.delivery; return d && d.state !== 'cancelled' ? [d] : [] }).at(-1)
  const terminalId = work ? work.terminalId : a.terminalId
  const toSession = () => <Btn className="btn sm" onClick={() => terminalId && focusTerminal(terminalId, host.flash)}>{t('ask.toSession')}</Btn>
  const more = async () => {
    const text = draftOf(key)
    if (!text || isAsking(key, on.drafts)) return
    const release = startAsk(key, on.drafts)
    const open = on.askOpen.delete(box) // its reply box is back at once
    const sent = await askTurn(a, text, { key }).finally(release)
    if (!sent) {
      if (open && !(a.thread && askBoxes(a.thread).length)) on.askOpen.add(box) // not beside another one opened meanwhile
      return host.render() // its text is unsent again, also with its box closed
    }
    if (on.drafts.get(key)?.trim() === text) {
      dropSent(key, on)
      host.render()
    }
  }
  const open = () => {
    // Words for the thread's own box, which the answer took the button from, go on in this one.
    const own = `ask:${a.thread}`
    if (!on.drafts.get(key) && on.drafts.get(own) && !isAsking(own, on.drafts)) (on.drafts.set(key, on.drafts.get(own)!), on.drafts.delete(own))
    showBox(a.thread!, box, key)
    document.querySelector(`.wide [data-key="${CSS.escape(key)}"], .conv-item [data-key="${CSS.escape(key)}"]`)?.closest('.gh-ask')?.scrollIntoView({ block: 'nearest' })
  }
  const back = () => (showBox(a.thread!), focusAnchor(box))
  // Only in a thread is there a reply box beside it.
  const follow = !takesMore(a) ? null
    : a.thread && !on.askOpen.has(box) ? <div className="gh-row"><span className="spacer" /><Btn className="btn sm" data-anchor={box} onClick={open}>{t('ask.followUp')}</Btn></div>
    : (
      <div className="gh-ask">
        <NotSent box={key} />
        {!a.behavior && <div className="composer-label"><Own el={askMark()} />{t('ask.followUp')}</div>}
        <TextBox box={key} placeholder={t(earlier(a.turns).length <= EARLIER_ROOM ? 'ask.more' : 'ask.button')} onSubmit={() => void more()} leave={a.thread ? back : undefined} />
        <div className="gh-row">
          {a.behavior && <><Own el={askMark()} /><span className="spacer" /></>}
          {a.thread && <Btn className="btn sm" onClick={back}>{t('action.cancel')}</Btn>}
          <Btn className="btn sm primary" data-send={key} onClick={() => void more()}>{t('agent.ask')}<kbd>{keyLabel('⌘↵')}</kbd></Btn>
        </div>
      </div>
    )
  const turnRow = (x: Turn) => {
    const change = changeBox(a, x)
    const { review: source, origin } = turnSources.get(x)!
    const steps = !source || x.answer === undefined ? [] : answerPlaces(x.answer, source.files, x.steps, origin)
    return (
      <div key={x.id} className="gh-turn">
        <div className="msg human"><span className="who">{t('who.me')}</span><span className="gh-q">{x.q}</span></div>
        <div className="msg agent">
          {x.answer !== undefined ? <><Own el={agentWho(x.agentId)} />{answerMarkdown(x.answer, x.steps, source, origin, `thread-answer:${x.id}`)}</>
            : x.late
              ? <div className="gh-late"><Own el={agentWho(x.recipientId)} /><span data-say="">{t(a.stale ? 'ask.lateRestart' : 'ask.late')}</span>{terminalId && !work && toSession()}</div>
              : <div className="gh-waiting" data-say={`${answerAgentName(x.recipientId)} · ${t('ask.waitingReply')}`}><Own el={agentWho(x.recipientId)} /><span className="spin" aria-hidden="true" />{t('ask.waitingReply')}<span className="gh-elapsed" data-since={x.since}>{elapsed(x.since)}</span><NeedsYou id={x.id} agent={x.recipientId} /></div>}
          {x.answer !== undefined && source && (x.steps?.length || steps.length >= 2) && <Btn className="btn sm" onClick={() => host.follow(x.id, x.q, steps, source)}>{t('answer.follow')}</Btn>}
          {x === last && !change && follow}
        </div>
        {change}
        {x === last && change && follow}
      </div>
    )
  }
  const close = () => {
    drop(a)
    host.render()
    const id = a.behavior && noteId({ ...a, text: a.behavior })
    if (id) focusAnchor(`ask:${id}`, id, `under:${id}`, `behavior-count:${a.path}`)
  }
  const actions = <>
    {terminalId && (work || !(last?.late && last.answer === undefined)) && toSession()}
    <Btn orca={a.behavior ? undefined : 'ghost-muted'} className={a.behavior ? 'btn sm icon' : 'icon-btn composer-close'} aria-label={t('action.close')} title={t('action.close')} data-anchor={`close.${a.turns[0]?.id}`} onClick={close}><Icon name="close" size={12} /></Btn>
  </>
  const descriptions = a.behavior && behaviorDescriptions(a.context)
  return (
    <section className={`gh gh-asked${a.behavior ? ' about-behavior' : ''}`} data-now={a.thread ? undefined : a.behavior ? noteId({ ...a, text: a.behavior }) : `ask:${a.turns[0]?.id}`} aria-label={a.thread || a.behavior ? a.title : t('ask.cardAria')}>
      <header className="gh-th-head">
        <span className="gh-where">{a.thread ? t('agent.askTitle') : a.title}</span>
        <span className="spacer" />
        {a.thread ? <div className="thread-answer-actions">{actions}</div> : actions}
      </header>
      {descriptions ? <BehaviorChange {...descriptions} /> : a.behavior && <p className="gh-behavior">{a.behavior}</p>}
      {a.turns.map(turnRow)}
    </section>
  )
}
