/** @jsxImportSource ../vendor/react */
// The finding cards: the open one with its answers, its question or comment box and its buttons, and the one-line rows of the others.
// What they show and do is in main.ts (mode, draft), walk.ts (live, walk) and cards.ts (what is unfolded, the height); they keep nothing.
import type { CSSProperties } from '../vendor/react/react.js'
import { fixAnswers, isStructured, looseHunks, needsDecision, reasonLabel, statusLine } from '../src/decisions'
import { answersOf, type Check, choiceLabel, CHOICES, claimOf, openRequests, questionLabel, questionOrigin, requestSteps, type Stop, verdictLabel, visibleRequests, walkStops } from '../src/explain'
import { type Answer, DISMISS_REASONS, type ExplainRequest, type Finding, type Hunk, placeRef } from '../src/format'
import { type Action, ariaKey, clause, codeOf, type Key, keyOf, t, text as textOf } from '../src/i18n'
import { agentQuestionError, listTitle, waitingForAgent } from '../src/panel-model'
import { isUsageLimit } from '../src/usage-limit'
import { keyLabel } from '../src/cursor/geometry'
import { earlierOpen, openSuggestions, resizeFindingCard, startComment } from './cards'
import { prepareCardOpen } from './appear'
import { agentWho, answerMarkdown, answerPlaces, askMark, elapsed, openExternal } from './github'
import { FoldArrow, Icon } from './icons'
import { accept, boxKey, cancel, choose, currentId, dismiss, draft, flash, focusBox, focusFinding, hub, lvl, mode, openInOrca, openMode, openTexts, render, review, send, setDraft, setMode, targets } from './main'
import { askingIn, NeedsYou } from './needs-you'
import { focusTerminal } from './pending'
import { Btn, keepScroll, Own, type ReactNode } from './ui'
import { AnswerAgent, limitNoticeText } from './agent-limit'
import { PartialAnswer } from './partial-answer'
import { answering, askLive, cancelAgentQuestion, cancelLive, checkOf, checkStops, CIRCLED, delta, fixPending, fixVerdict, live, type Live, lookAt, openAnswerWalk, openWalk, pendingAgentRequests, questionOf, questionStop, requestMore, retryLive, sendMore, setLive, stopKey, stopNow, unreadReply, waitingHere, walk, writtenHere } from './walk'

/** The current finding is the one open card; every other finding is a one-line row. */
export const findingCard = (f: Finding) => <Card key={`card-${f.id}`} f={f} />
export const sev = (f: Finding) => ({ '--sev': `var(--tone-${lvl(f).tone})` }) as CSSProperties

function Card({ f }: { f: Finding }) {
  const status = statusLine(f)
  if (f.id !== currentId) {
    const st = status.join(' · ') || t('status.undecided')
    return (
      <button type="button" className={`chip${f.decision ? ' muted' : ''}`} id={`card-${f.id}`} data-anchor={`chip.${f.id}`} style={sev(f)} aria-label={t('card.openAria', { level: lvl(f).label, title: f.title, status: st })} onClick={(e) => {
        const chip = e.currentTarget
        const motion = prepareCardOpen(chip, chip.querySelector('.t'))
        focusFinding(f.id, false)
        const card = document.getElementById(chip.id)
        if (card) motion?.(card, card.querySelector('h3'))
      }}>
        <span className="dot" aria-hidden="true" /><span className="t">{f.title}</span><span className="st">{st}</span>
      </button>
    )
  }
  const structured = isStructured(f)
  return (
    <article className={`card${structured ? ' parts-card' : ''}${f.decision ? ' decided' : ''}`} id={`card-${f.id}`} data-now={`card:${f.id}`} style={sev(f)} aria-label={t('card.aria', { level: lvl(f).label, title: f.title })} tabIndex={-1} data-anchor="card"
      ref={(card) => { if (card) resizeFindingCard(f, card, card.querySelector<HTMLElement>('.card-body')!, card.querySelector<HTMLElement>('.card-resize')!) }}>
      <header className="card-head">
        <h3 data-anchor="card.title">{f.title}</h3>
        <div className="meta">
          <span className="st"><span className="dot" aria-hidden="true" />{lvl(f).label}</span>
          <span className="st">{`${f.file.split('/').pop()}:${f.line}${f.endLine && f.endLine !== f.line ? `–${f.endLine}` : ''}`}</span>
          {structured && f.confidence === 'plausible' && <span className="st unverified" title={t('conf.plausibleTitle')}>{t('conf.plausible')}</span>}
          {structured && !!f.agreedBy?.length && <span className="st agreed" title={t('agreed.title', { who: f.agreedBy.join(', ') })}>{t('agreed.badge', { who: f.agreedBy.join('·') })}</span>}
          {status.map((x, i) => <span key={i} className={`st${f.fix && i === status.length - 1 ? ' fixed' : ''}`}>{x}</span>)}
        </div>
      </header>
      <div className="card-body" id={`card-body-${f.id}`}>
        <RevisitLine f={f} />
        {structured ? <><BasisLine f={f} /><CardParts f={f} /><ExplainParts f={f} /></> : <Claim f={f} />}
        <FixBlock f={f} />
        <FindingThread f={f} liveRequest={live?.id === f.id ? live.request : undefined} />
      </div>
      {mode.kind === 'comment' && mode.id === f.id && <CommentBox />}
      <CardFoot f={f} />
      <div className="card-resize" tabIndex={0} role="separator" aria-orientation="horizontal" aria-label={t('card.resize')} aria-controls={`card-body-${f.id}`} data-anchor="card.resize" />
    </article>
  )
}

/** A finding without parts: its claim, the rest behind a fold, and its suggestion. */
function Claim({ f }: { f: Finding }) {
  const claim = claimOf(f)
  const lead = claim?.text ?? f.message
  const more = claim ? [f.message, claim.suggestion].filter((x): x is string => !!x && x !== claim.text) : []
  const open = openTexts.has(f.id)
  return <>
    <p className={`claim${open ? '' : ' clamp'}`} data-anchor="card.claim">{lead}</p>
    {open && more.map((x, i) => <p key={i} className="claim-more">{x}</p>)}
    {(lead.length > 200 || more.length > 0) && (
      <button type="button" className="link more" aria-expanded={open} onClick={() => {
        open ? openTexts.delete(f.id) : openTexts.add(f.id)
        render()
      }}>{open ? t('card.less') : t('card.more')}</button>
    )}
    <ExplainParts f={f} />
    {f.suggestion && (
      <details className="sugg" open={openSuggestions.has(f.id)} data-anchor="card.suggestion" onToggle={(e) => { e.currentTarget.open ? openSuggestions.add(f.id) : openSuggestions.delete(f.id) }}>
        <summary><FoldArrow />{t('card.suggestion', { n: f.suggestion.split('\n').length })}</summary><MiniDiff text={f.suggestion} />
      </details>
    )}
  </>
}

const Row = ({ type, text }: { type: 'add' | 'del' | 'ctx'; text: string }) =>
  <div className={`row ${type}`}><span className="sign">{type === 'add' ? '+' : type === 'del' ? '−' : ' '}</span><span className="code">{text}</span></div>
function MiniDiff({ text }: { text: string }) {
  const lines = text.split('\n')
  const isDiff = lines.some((l) => /^[+-]/.test(l))
  return <div className="rows">{lines.map((l, i) => <Row key={i} type={isDiff && l[0] === '+' ? 'add' : isDiff && l[0] === '-' ? 'del' : 'ctx'} text={isDiff ? l.slice(1) : l} />)}</div>
}
export const HunksDiff = ({ hunks }: { hunks: Hunk[] }) => <div className="rows">{hunks.flatMap((hk) => hk.lines).map((l, i) => <Row key={i} type={l.type} text={l.text} />)}</div>

/** The fix, hunk by hunk, each under what it serves: another finding, or a reason (marked: it serves none),
 *  or nothing (marked: unexplained). Fixes attached before hunks were explained show plain. */
function FixHunks({ f }: { f: Finding }) {
  const fix = f.fix!
  const loose = looseHunks(fix)
  return (
    <div className="fix-hunks">
      {fix.hunks.map((hk, i) => {
        const note = fix.notes?.[i]
        const other = note?.findingId && note.findingId !== f.id ? review?.findings.find((x) => x.id === note.findingId) : undefined
        const label = other ? t('fix.serves', { title: listTitle(other) }) : note && !note.findingId && note.reason ? t('fix.reason', { reason: note.reason }) : fix.notes && !note ? t('fix.unexplained') : ''
        const isLoose = loose.includes(i)
        return <div key={i} className={`fix-hunk${isLoose ? ' loose' : ''}`} data-anchor={isLoose && loose[0] === i ? 'card.fix.loose' : undefined}>{label && <div className="hunk-note">{label}</div>}<HunksDiff hunks={[hk]} /></div>
      })}
    </div>
  )
}
/** The agent's answer on the card: its change, or why nothing needs changing; then the person's verdict on it. */
function FixBlock({ f }: { f: Finding }) {
  const fix = f.fix
  if (!fix || (!fix.hunks.length && !fix.noChange)) return null
  return (
    <div className={`fix${delta().fixed.includes(f.id) || fixPending(f) ? ' new' : ''}`} data-anchor="card.fix">
      <div className="label">
        {fixPending(f) && !fix.noChange && <b className="fixed-tag">{t('fix.fixed')}</b>}
        {fix.noChange ? t('fix.noChange', { reason: fix.noChange }) : fix.commit ? t('card.fixCommit', { hash: fix.commit.slice(0, 7) }) : t('card.fixUncommitted', { base: fix.base?.slice(0, 7) ?? 'HEAD' })}
        {/* A fix of a finding dismissed since is marked too, but nothing more is asked for it. Its 확인 holds only while it answers the decision as it is now. */}
        {fix.verdict === 'reopened' ? f.decision?.state !== 'dismissed' && <span className="verdict">{t('fix.reopenedDone')}</span>
          : fix.verdict === 'ok' && f.decision && fixAnswers(fix, f.decision) && <span className="verdict">{t('fix.okDone')}</span>}
      </div>
      {fix.hunks.length > 0 && <FixHunks f={f} />}
    </div>
  )
}
/** 배경 / 무슨 일 / 결과 / 고치려면, each only when written; exact edits under 고치려면. */
function CardParts({ f }: { f: Finding }) {
  const part = (k: Key, v: ReactNode) => v && <><dt>{t(k)}</dt><dd>{v}</dd></>
  return (
    <dl className="parts" data-anchor="card.parts">
      {part('part.background', f.background)}
      {part('part.what', f.message)}
      {part('part.result', f.consequence)}
      {part('part.fix', (f.suggestion || !!f.edits?.length) && (
        <div>
          {f.suggestion && (f.suggestion.split('\n').some((l) => /^[+-]/.test(l)) ? <MiniDiff text={f.suggestion} /> : f.suggestion)}
          {f.edits?.map((e, i) => (
            <div key={i} className="edit">
              <div className="label">{t('part.edit', { place: `${e.path.split('/').pop()}:${e.line}` })}{e.unconfirmed && <span className="unverified-why">{t('check.unconfirmed')}</span>}</div>
              <MiniDiff text={[...e.before.split('\n').map((l) => `-${l}`), ...e.after.split('\n').map((l) => `+${l}`)].join('\n')} />
            </div>
          ))}
        </div>
      ))}
    </dl>
  )
}
/** The one line the finding rests on: the rule (its place opens the guide), the requirement, or the scenario. */
function BasisLine({ f }: { f: Finding }) {
  const b = f.basis
  if (!b) return null
  const path = b.file === false ? undefined : b.file ? b.ref : placeRef(b.ref)?.path
  const label = b.sha ? `${b.ref} · ${b.sha.slice(0, 7)}` : b.ref
  return (
    <div className="basis" data-anchor="card.basis">
      <span className="k">{t(`basis.${b.kind}`)}</span><q>{b.quote.replace(/\s+/g, ' ').trim()}</q>
      {path && !b.sha ? <button type="button" className="link ref" title={t('basis.open')} onClick={() => openInOrca(path)}>{label}</button>
        : label && <span className="ref" title={b.sha || undefined}>{label}</span>}
    </div>
  )
}
function RevisitLine({ f }: { f: Finding }) {
  const v = f.revisit
  if (!v) return null
  const decision = v.state === 'chosen' ? t('revisit.chose', { choice: v.choice ?? '' }) : t('revisit.dismissed', { reason: reasonLabel(v.reason ?? 'false-positive') }) + (v.text ? ` — ${v.text}` : '')
  return <div className="revisit" role="note"><b>{v.similar ? t('revisit.similarHead') : t('row.revisit')}</b><span>{v.similar ? t('revisit.similar', { title: v.similar, decision }) : t('revisit.line', { decision, commit: v.commit.slice(0, 7) })}</span></div>
}

function questionReply(f: Finding, q: ExplainRequest, reply?: Finding['thread'][number]) {
  const answer = reply?.text.trim()
  const steps = requestSteps(f, q)
  const source = q.citationsStale || reply?.citationsStale ? null : review
  const origin = questionOrigin(q, review?.files)
  const step = q.kind === 'trace' ? steps.find((s) => s.kind === 'trace') ?? steps[0] : steps[0]
  const summary = step?.kind === 'trace'
    ? `${t('answer.steps', { n: step.hops.length })} · ${step.hops.slice(0, 3).map((hop) => hop.symbol ?? hop.path.split('/').at(-1)).join(' → ')}${step.hops.length > 3 ? ' → …' : ''}
${step.hops[0].note}`
    : step?.kind === 'claim' ? step.text : step?.note
  const body = (answer || summary) && (
    <div className="answer-text">
      {answer && answerMarkdown(answer, steps, source, origin, `finding-question:${f.id}:${q.id}`)}
      {summary && (!answer || step?.kind === 'trace') && <div>{summary}</div>}
    </div>
  )
  return { answer, steps, source, origin, step, body }
}

/** `at`: only the questions asked at that step of the walkthrough, which finds its thread again by `walkThread`. */
function FindingThread({ f, at, liveRequest, walkThread }: { f: Finding; at?: string; liveRequest?: ExplainRequest; walkThread?: string }) {
  const pending = pendingAgentRequests(f)
  const answers = new Map(f.thread.filter((m) => m.from === 'agent' && m.requestId).map((m) => [m.requestId, m]))
  const repliedHere = (q: ExplainRequest) => at !== undefined && (answers.has(q.id) || !!q.stepIds?.some((id) => f.explain?.steps.some((s) => s.id === id)))
  const questions = [
    ...visibleRequests(f, repliedHere).filter((q) => (repliedHere(q) || !pending.some(({ request }) => request.retryOf === q.id)) &&
      (q.agent || (!q.answeredLive && (q.answeredAt || (agentQuestionError(q) && !answering(q.id)))))),
    ...pending.flatMap(({ request }) => f.explain?.requests.some((q) => q.id === request.id) ? [] : [request])
  ].filter((q) => q.id !== liveRequest?.id && (repliedHere(q) || q.id !== liveRequest?.retryOf) && (at === undefined || q.walkStop === at || q.walkOrigin === at))
  if (!questions.length && (at !== undefined || !f.thread.length)) return null
  const message = (m: Finding['thread'][number]) => (
    <div key={`msg:${m.id}`} className={`msg ${m.from}`}>
      {m.from === 'human' ? <span className="who">{t(m.handoff === false ? 'who.me' : 'who.meHanded')}</span> : <Own el={agentWho(m.agentId)} />}
      {m.from === 'agent' ? answerMarkdown(m.text, [], m.citationsStale ? null : review, undefined, `finding-message:${f.id}:${m.id}`) : m.text}
    </div>
  )
  const response = (q: ExplainRequest) => {
    const reply = answers.get(q.id)
    const { answer, steps, source, origin, step, body } = questionReply(f, q, reply)
    const cited = source && answer && !steps.length ? answerPlaces(answer, source.files, [], origin) : []
    const sending = waitingForAgent(q) && pending.some(({ request, sending }) => sending && request.id === q.id)
    const waiting = sending || waitingForAgent(q)
    const asks = askingIn(q.id)
    const error = !q.answeredAt && !q.answeredLive ? agentQuestionError(q) : undefined
    const since = Date.parse(q.at)
    const retry = () => {
      lookAt({ kind: 'finding', id: f.id })
      void askLive(f, 'more', q.text ?? '', at === undefined ? undefined : stopNow()?.stepId, undefined, undefined, q)
    }
    const followAt = step ? walkStops(f).findIndex((s) => s.stepId === step.id) : -1
    return (
      <div key={`response:${q.id}`} className="msg agent question-response" data-question={q.id} data-retry-of={q.retryOf} tabIndex={-1}>
        <Own el={agentWho(waiting ? q.recipientId : reply ? reply.agentId : q.agentId)} />
        {unreadReply(f.id, q) && <span className="badge answered">{t('row.answered')}</span>}
        {body || (waiting
          ? <span className="question-progress">{t(sending ? 'handoff.sending' : 'ask.waitingReply')}{' · '}<span className="question-elapsed" data-since={since}>{elapsed(since)}</span>{' · '}<button type="button" className="link inline" onClick={() => cancelAgentQuestion(f.id, q.id)}>{t('action.cancel')}</button>{/* After Cancel, which so stays under the pointer. */}{asks && <>{' · '}<NeedsYou agent={q.recipientId} />{' · '}<button type="button" className="link inline" onClick={() => focusTerminal(asks, flash)}>{t('ask.toSession')}</button></>}</span>
          : <span className="question-progress">{error ? textOf(error) : t('answer.missing')}{' · '}<button type="button" className="link inline" onClick={retry}>{t('action.retry')}</button></span>)}
        {(followAt >= 0 || cited.length >= 2) && <button type="button" className="btn sm" onClick={() => {
          lookAt({ kind: 'finding', id: f.id })
          if (followAt >= 0) openWalk(f.id, followAt)
          else openAnswerWalk(q.id, q.text ?? '', cited)
        }}>{t('answer.follow')}</button>}
      </div>
    )
  }
  return (
    <div className="thread" {...(questions.length ? {} : { role: 'log', 'aria-live': 'off' })} aria-label={t('aria.comments')} data-anchor={at === undefined ? 'card.thread' : undefined} data-walk-thread={walkThread}>
      {[
        ...f.thread.filter((m) => at === undefined && !questions.some((q) => answers.get(q.id) === m)).map((m) => ({ at: m.at, rows: [message(m)] })),
        ...questions.map((q) => ({ at: q.at, rows: [message({ id: q.id, from: 'human', at: q.at, text: q.text || t('agent.explainFinding'), handoff: false }), response(q)] }))
      ].sort((a, b) => at === undefined ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)).flatMap(({ rows }) => rows)}
    </div>
  )
}

/** A button of the card with the key that does the same: `a`, one people can change (src/i18n.ts), or `k`. */
function KeyButton({ a, k, children, ...attrs }: { a?: Action; k?: string; children: ReactNode; className?: string; onClick(): void; [attr: `aria-${string}` | `data-${string}`]: string | boolean | undefined }) {
  const key = a ? keyOf(a) : k
  return <button type="button" className="btn" aria-keyshortcuts={a ? ariaKey(a) : k} {...attrs}>{children}{key && <kbd>{key}</kbd>}</button>
}

/** The card's last row: what to do in one sentence, then the buttons, all the same weight. */
function CardFoot({ f }: { f: Finding }) {
  if (mode.kind === 'dismiss')
    return (
      <div className="card-foot" role="group" aria-label={t('aria.dismissReason')} data-anchor="card.actions">
        <span className="say">{t('card.dismissSay', { n: mode.ids.length })}</span>
        <span className="spacer" />
        {DISMISS_REASONS.map((r, i) => <KeyButton key={r} k={String(i + 1)} data-autofocus={i === 0 ? '' : undefined} onClick={() => dismiss(i, draft)}>{reasonLabel(r)}</KeyButton>)}
        <KeyButton k="Esc" aria-keyshortcuts="Escape" onClick={cancel}>{t('action.cancel')}</KeyButton>
      </div>
    )
  const decides = needsDecision(f)
  const options = !fixPending(f) && decides && f.options?.length ? f.options : undefined
  const explain = walkStops(f).length > 0 && <KeyButton a="explain" data-anchor="btn.explain" onClick={() => openWalk(f.id)}>{t('action.explain')}</KeyButton>
  return (
    <div className={`card-foot${options ? ' options' : ''}`} role="toolbar" aria-label={t('aria.decision')} data-anchor="card.actions">
      {fixPending(f) ? <>
        <span className="say">{t(f.fix?.noChange ? 'fix.sayNoChange' : 'fix.say')}</span>
        <span className="spacer" />
        <KeyButton a="accept" data-anchor="btn.fixOk" onClick={() => fixVerdict(f.id, 'ok')}>{t('fix.ok')}</KeyButton>
        <KeyButton a="fixAgain" data-anchor="btn.reopen" onClick={() => fixVerdict(f.id, 'reopened')}>{t('fix.reopen')}</KeyButton>
      </> : options ? <>
        <span className="say">{f.decision?.choice ? keyOf('undo') && t('card.sayDecided') : t('decide.say')}</span>
        {/* Every option is a button; only the first nine have a number key. */}
        <div className="opts" data-anchor="card.options">
          {options.map((o, i) => <KeyButton key={i} k={i < 9 ? String(i + 1) : undefined} className="btn opt" aria-pressed={f.decision?.choice === o} onClick={() => choose(f.id, o)}>{o}</KeyButton>)}
        </div>
        <span className="spacer" />
        {explain}
      </> : <>
        <span className="say">{!decides ? t('outside.desc') : f.decision ? keyOf('undo') && t('card.sayDecided') : t('card.say')}</span>
        <span className="spacer" />
        {explain}
        {/* Seen outside the change: listed, not decided (decisions.ts needsDecision). */}
        {decides && <KeyButton a="accept" data-anchor="btn.accept" onClick={accept}>{t('action.accept')}</KeyButton>}
        {decides && <KeyButton a="dismiss" aria-haspopup="true" data-anchor="btn.dismiss" onClick={() => { if (targets().length) openMode({ kind: 'dismiss', ids: targets(), reason: 0 }) }}>{t('action.dismiss')}</KeyButton>}
      </>}
      <FindingComments f={f} />
    </div>
  )
}

function FindingComments({ f }: { f: Finding }) {
  const toPr = hub.findingComment(f)
  if (!toPr) return <KeyButton a="comment" data-anchor="btn.ask" onClick={startComment}>{t('action.comment')}</KeyButton>
  return <>
    <button type="button" className="btn" title={t('comment.postTitle')} data-anchor="btn.ask" onClick={startComment}>{t('agent.ask')}</button>
    <Btn className="btn" title={t('gh.toPr')} data-anchor="btn.toPr" aria-keyshortcuts={ariaKey('comment')} onClick={toPr}>{t('action.comment')}{keyOf('comment') && <kbd>{keyOf('comment')}</kbd>}</Btn>
  </>
}

/** The steps as a compact numbered chain, unverified reasons, and the way to ask for more. */
function ExplainParts({ f }: { f: Finding }) {
  const stops = walkStops(f)
  checkStops(f)
  const bad = stops.map((s) => checkOf(f, s)).filter((c): c is Extract<Check, { ok: false }> => !!c && c !== 'pending' && !c.ok)
  const asked = openRequests(f).some((q) => !q.agent && waitingHere(q))
  const l = live?.id === f.id ? live : undefined
  const choosing = mode.kind === 'more' && mode.id === f.id && !mode.stepId
  return <>
    <div className="explain-row" data-anchor="card.steps">
      {stops.length > 1 && <StopStrip f={f} stops={stops} />}
      {choosing
        ? null
        : l?.state === 'error'
          ? <LiveError f={f} l={l} />
          // While an answer is written the live row below shows the progress: the place stays, so the text does not move when it ends.
          : <span className="more-row" style={{ visibility: l?.state === 'thinking' ? 'hidden' : undefined }}>
              <button type="button" className="link" aria-keyshortcuts={ariaKey('ask')} data-anchor={l?.state === 'thinking' ? undefined : 'btn.more'} onClick={() => requestMore()}>{t('ask.button')}{keyOf('ask') && <kbd>{keyOf('ask')}</kbd>}</button>
              {asked && <span className="asked">{t('ask.alsoAgent')}</span>}
            </span>}
    </div>
    {l?.state === 'thinking' && !l.got && <LiveRow l={l} />}
    <AnswerRows f={f} />
    {choosing && <AskMore />}
    {bad.length > 0 && <div className="unverified-why">{t('check.failed', { reason: bad.map((c) => textOf(c.reason)).join(' · ') })}</div>}
  </>
}

const stopLabel = (s: Stop) => (s.kind === 'claim' ? t('step.claim') : `${s.path.split('/').pop()}:${s.line}`)
/** `① 주장 → ② client.ts:20 → …`; every stop opens the walkthrough there. */
export function StopStrip({ f, stops, at, track, select = (i) => openWalk(f.id, i, track) }: { f: Finding; stops: Stop[]; at?: number; track?: string; select?(i: number): void }) {
  return (
    <ol className="steps" aria-label={t('steps.aria')}>
      {stops.map((s, i) => {
        const c = checkOf(f, s)
        const bad = c && c !== 'pending' && !c.ok
        return (
          <li key={i}>
            {i > 0 && <span className="arrow" aria-hidden="true">→</span>}
            <button type="button" className={`step${bad ? ' unverified' : ''}`} aria-current={i === at} title={bad ? t('check.failed', { reason: textOf(c.reason) }) : s.note} onClick={() => select(i)}>{`${CIRCLED[i] ?? `${i + 1}.`} `}{stopLabel(s)}</button>
          </li>
        )
      })}
    </ol>
  )
}

/** What a failed or cut short answer offers. */
const Again = ({ f, l }: { f: Finding; l: Live }) => <>
  {!isUsageLimit(l.error) && <button type="button" className="btn" onClick={() => retryLive(f, l)}>{t('action.retry')}</button>}
  <button type="button" className="link" onClick={() => { setLive(undefined); render() }}>{t('action.close')}</button>
</>
const LiveError = ({ f, l }: { f: Finding; l: Live }) =>
  <span className="live-error" role="alert">{isUsageLimit(l.error) ? textOf(l.error) : t(l.investigate ? 'live.failedCheck' : 'live.failedExplain', { error: clause(l.error) })}<Again f={f} l={l} /></span>

/** A question still being answered, before anything landed: what it is doing now, and 취소. */
function LiveRow({ l }: { l: Live }) {
  const doing = l.quiet ? t('live.takingLonger') : textOf(l.progress?.at(-1)) || t(l.investigate ? 'live.checkStart' : 'live.explaining')
  return (
    <div className="answer-row live" data-question={l.request.id} data-retry-of={l.request.retryOf}>
      <div className="answer-head">{questionOf(l) ? `“${questionOf(l)}”` : l.choice === 'more' ? t('answer.more') : choiceLabel(l.choice)}</div>
      <div className="progress" data-say={doing}><span className="spin" aria-hidden="true" />{' '}{doing}<button type="button" className="link inline" onClick={cancelLive}>{t('action.cancel')}</button></div>
    </div>
  )
}

/** The step an answer was asked at, as its number in the finding's chain: "② 단계에서". */
function stepLabel(f: Finding, stepId?: string) {
  const at = stepId ? walkStops(f).findIndex((s) => s.stepId === stepId) : -1
  return at >= 0 ? t('answer.step', { n: CIRCLED[at] ?? at + 1 }) : ''
}

const closedPartial = new Set<string>()
function AnswerRow({ f, a }: { f: Finding; a: Answer }) {
  const stops = walkStops(f, a.id)
  const request = a.requestId ? f.explain?.requests.find((q) => q.id === a.requestId) : undefined
  const source = a.citationsStale || request?.citationsStale ? null : review
  const origin = questionOrigin(request ?? { text: a.question }, review?.files)
  const cited = stops.length || !source ? [] : answerPlaces(a.answer ?? '', source.files, [], origin)
  const l = live?.answerId === a.id ? live : undefined
  const writing = l?.state === 'thinking'
  const retried = request && (live?.request.retryOf === request.id || f.explain?.requests.some((q) => q.retryOf === request.id && (q.answeredLive || q.answeredAt)))
  const error = !writing && !retried && !closedPartial.has(a.id) && (l?.state === 'partial' ? l.error : request?.answeredLive && request.error)
  const progress = t(l?.quiet ? 'live.takingLonger' : 'answer.coming')
  const count = stops.length && !writing ? `· ${t('answer.steps', { n: stops.length })}` : ''
  const notice = limitNoticeText(a.limitNotice)
  const head = a.mode === 'investigate' ? t('answer.check', { q: a.question ?? '' }) : questionLabel(a)
  return (
    <div className="answer-row">
      <div className="answer-head">
        {stepLabel(f, a.stepId)}{head}
        {/* One place for both, as wide as the status: the head wraps the same before and after, and the text being read stays. */}
        {writtenHere.has(a.id)
          ? <span className="answer-tail">
              <span className="more-coming" style={{ visibility: writing ? undefined : 'hidden' }} data-say={writing ? progress : undefined}><span className="spin" aria-hidden="true" />{` ${progress}`}{' '}<button type="button" className="link inline" onClick={cancelLive}>{t('action.cancel')}</button></span>
              {count && <span>{`\u00a0${count}`}</span>}
            </span>
          : count && ` ${count}`}
      </div>
      {a.agentId && <AnswerAgent agent={a.agentId} />}
      {(a.answer || a.verdict) && (
        <div className="answer-text">
          {a.verdict && <><span className={`verdict v-${a.verdict}`}>{verdictLabel(a.verdict)}</span>{' '}</>}
          {a.answer && answerMarkdown(a.answer, a.steps, source, origin, `finding-answer:${f.id}:${a.id}`)}
        </div>
      )}
      {!!a.evidence?.length && (
        <ul className="evidence" aria-label={t('evidence.aria')}>
          {a.evidence.map((e, i) => (
            <li key={i}>
              {e.url ? <button type="button" className="link inline" title={t('evidence.open')} onClick={() => void openExternal(e.url!)}>{e.url}</button> : <code>{e.text}</code>}
              {e.url && e.text !== e.url && <span>{e.text}</span>}
            </li>
          ))}
        </ul>
      )}
      {notice && <small className="ac-selection-stale">{notice}</small>}
      {error && request && <PartialAnswer steps={stops.length} error={error}
        pendingId={!l && codeOf(error) === 'live.stopped' ? request.id : undefined}
        retry={() => l ? retryLive(f, l) : void askLive(f, a.choice, a.question ?? '', a.stepId, undefined, undefined, request)}
        close={l ? () => { closedPartial.add(a.id); setLive(undefined); render() } : undefined} />}
      {(stops.length > 0 || cited.length >= 2) && <button type="button" className="btn sm" data-say={writing && stops.length > 0 ? `${t('steps.aria')} · ${t('answer.follow')}` : undefined} onClick={() => {
        if (stops.length) openWalk(f.id, 0, a.id)
        else openAnswerWalk(a.id, head, cited)
      }}>{t('answer.follow')}</button>}
      {stops.length > 0 && <StopStrip f={f} stops={stops} at={walk?.id === f.id && walk.track === a.id ? walk.at : undefined} track={a.id} />}
    </div>
  )
}

/** Below the chain: the latest on-the-spot answer as its own short row (question, answer, its own steps),
 *  and the earlier ones behind a "이전 답 n개" fold. */
function AnswerRows({ f }: { f: Finding }) {
  const answers = answersOf(f)
  if (!answers.length) return null
  const earlier = answers.slice(0, -1).reverse()
  const open = earlierOpen.has(f.id)
  return <>
    <AnswerRow f={f} a={answers[answers.length - 1]} />
    {earlier.length > 0 && (
      <div className="answer-earlier">
        <button type="button" className="link" aria-expanded={open} onClick={() => { open ? earlierOpen.delete(f.id) : earlierOpen.add(f.id); render() }}><FoldArrow />{t('answer.earlier', { n: earlier.length })}</button>
        {open && earlier.map((a) => <AnswerRow key={a.id} f={f} a={a} />)}
      </div>
    )}
  </>
}

/** The one ask box: three quick choices (1/2/3) or the person's own line, which can also ask for a check
 *  ("배포된 번들에 이 값이 있는지 확인해 봐"); empty ↵ = more detail. */
export function AskMore({ atStep = false }: { atStep?: boolean }) {
  const say = atStep ? t('ask.sayStep') : t('ask.sayFinding')
  const { quote: q } = mode.kind === 'more' ? mode : {}
  // Grows with its lines up to the CSS max-height, then scrolls.
  const grow = (input: HTMLTextAreaElement) => ((input.style.height = 'auto'), (input.style.height = `${input.scrollHeight + 2}px`))
  const dropQuote = () => {
    if (mode.kind !== 'more') return
    const { quote: _q, ...rest } = mode
    setMode(rest)
    render()
    focusBox()
  }
  return (
    <div className="ask-more" role="group" aria-label={say} data-anchor="ask.box">
      <div className="composer-label"><Own el={askMark(draft)} />{t('agent.ask')}</div>
      {q && <figure className="ask-quote"><figcaption>{q.where ?? t('ask.quoted')}<button type="button" className="link" aria-label={t('ask.dropQuote')} title={t('ask.dropQuote')} onClick={dropQuote}><Icon name="close" size={12} /></button></figcaption><pre>{q.text}</pre></figure>}
      <textarea rows={1} aria-label={say} placeholder={say} aria-describedby="ask-keys" data-autofocus="" data-box={boxKey()}
        ref={(input) => {
          if (!input) return
          input.value = draft
          requestAnimationFrame(() => grow(input))
          return keepScroll(input)
        }}
        onInput={({ currentTarget: input }) => {
          setDraft(input.value)
          grow(input)
        }} />
      <div className="gh-row">
        <div className="hint" id="ask-keys" hidden>{keyLabel(t('ask.keys'))}</div>
        <span className="spacer" />
        <Btn className="btn primary sm" data-send={`${boxKey()}:ask`} onClick={() => sendMore()}>{t('agent.ask')}<kbd>{keyLabel('⌘↵')}</kbd></Btn>
      </div>
      <div className="choices">{CHOICES.map((c, i) => <KeyButton key={c.choice} k={String(i + 1)} data-send={`${boxKey()}:${c.choice}`} onClick={() => sendMore(c.choice)}>{choiceLabel(c.choice)}</KeyButton>)}</div>
    </div>
  )
}

// Typing (questions, notes, dismiss reasons) happens in the bar, outside Monaco, so the editor's own
// key handling never sees it.
/** The card's one comment box: a question or a note, the agent tells which. ⌘↵ leaves it for the agent
 *  (the finding stays the person's); ⇧⌘↵ hands the finding over (it moves to 에이전트 until a reply). */
const CommentBox = () => (
  <div className="compose in-card">
    <textarea rows={2} aria-label={t('aria.comments')} placeholder={t('comment.placeholder')} data-autofocus="" data-box={boxKey()} ref={(ta) => {
      if (!ta) return
      ta.value = draft
      return keepScroll(ta)
    }} onInput={(e) => setDraft(e.currentTarget.value)} />
    <div className="reasons">
      <span className="spacer" />
      <button type="button" className="btn" onClick={cancel}>{t('action.cancel')}<kbd>Esc</kbd></button>
      <button type="button" className="btn" title={t('comment.handOffTitle')} data-send={`${boxKey()}:handoff`} onClick={() => send(true)}>{t('comment.handOff')}<kbd>{keyLabel('⇧⌘↵')}</kbd></button>
      <button type="button" className="btn primary" title={t('comment.postTitle')} data-send={`${boxKey()}:post`} onClick={() => send(false)}>{t('comment.post')}<kbd>{keyLabel('⌘↵')}</kbd></button>
    </div>
  </div>
)

/** In the walkthrough, under the step on screen: whether its ask box is open, and below that the question being answered and its answers. */
export function stepAsk(f: Finding, stop: Stop): { asking: boolean; rest: ReactNode } {
  const at = questionStop(f, stop, walk?.track)
  const here = (q?: ExplainRequest) => !!at && (q?.walkStop === at || q?.walkOrigin === at)
  const saved = f.explain?.requests.find((q) => q.id === live?.requestId)
  const l = live?.id === f.id && here(saved ?? live.request) && !saved?.answeredAt ? live : undefined
  const draftStop = stopKey(f, stop, walk?.track)
  return {
    asking: mode.kind === 'more' && mode.id === f.id && !!mode.stop && mode.stop === draftStop,
    rest: <>
      {l?.state === 'thinking' && !l.got ? <LiveRow l={l} /> : l?.state === 'error' && <LiveError f={f} l={l} />}
      {answersOf(f).filter((a) => {
        const q = f.explain?.requests.find((q) => q.id === a.requestId)
        return q?.walkStop ? here(q) : a.stepId === stop.stepId
      }).slice(-2).map((a) => <AnswerRow key={a.id} f={f} a={a} />)}
      {at && <FindingThread f={f} at={at} liveRequest={l?.request} walkThread={JSON.stringify([f.id, walk?.track, draftStop ?? at])} />}
    </>
  }
}

export function questionAnswer(f: Finding, q: ExplainRequest) {
  return questionReply(f, q, f.thread.find((m) => m.from === 'agent' && m.requestId === q.id)).body || undefined
}
