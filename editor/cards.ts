// The finding cards, the comment and dismiss boxes and the bottom bar; 마치기 and the hand-off to an agent
// (summary, 다시 리뷰 요청, the header's status); and the editor's keys.
import { type Answer, type ExplainRequest, DISMISS_REASONS, type Finding, type HandoffResult, type Hunk, type Note, parseReview, placeRef, type Review, type ReviewFile, serializeReview } from '../src/format'
import { answersOf, type Check, choiceLabel, CHOICES, claimOf, openRequests, questionLabel, questionOrigin, requestSteps, type Stop, visibleRequests, verdictLabel, walkStops } from '../src/explain'
import { ASK_AGAIN_MS, canAskAgain, finishSummary, fixAnswers, needsDecision, newSend, orderFindings, progress, reasonLabel, resend, roundDone, sendBlocked, statusLine, submissionKey, unfixed, isStructured, looseHunks } from '../src/decisions'
import { unread } from '../src/gh-model'
import { agentQuestionError, listTitle, waitingForAgent } from '../src/panel-model'
import { type Named, nameOf, sameReview, spotOf } from '../src/merge'
import { type Action, actionOf, ariaKey, coded, codeOf, type Key, keyOf, locale, t, text as textOf } from '../src/i18n'
import { heightScope } from '../src/storage'
import { discardUnsent, dropSubmission, holdSubmission, revertToDisk, storeSubmission, submissionAway, submitOnto, unsent } from './sync'
import { onFrame, focusTerminal, ofTab, pendingActions, sent, tab, waits, whole, why, store } from './pending'
import { announce, answerPlaces, agentWho, askMark, answerAgentName, answerMarkdown, busyBtn, elapsed, failNote, LONG } from './github'
import { accept, act, backToFinding, boxKey, briefMessage, keptFile, cancel, choose, clearSelected, closeBehavior, current, currentId, currentLine, cursor, dismiss, docApi, endRestore, draft, drawn, flash, focusBox, focusFinding, hub, inBox, keyMode, lineCounts, listTab, lvl, message, mode, openInOrca, openMode, openTexts, prefs, render, RETRY_IN_WORKSPACE, review, selected, send, setDraft, setMode, setReview, sevVar, showFile, stepFile, submissionBack, stepFinding, targets, toggleFileSplit, toggleFocus, toggleLayout, toggleList, undo } from './main'
import { button, codeSel, fileFolded, filesShown, filesToReadFirst, h, keyTag, lineComment, now, selHere } from './diff'
import { inPopup, keyLabel, modEnter, modKey } from '../src/cursor/geometry'
import { askLive, cancelAgentQuestion, cancelLive, checkOf, checkStops, CIRCLED, closeWalk, costButton, delta, fixPending, fixVerdict, live, type Live, lookAt, openAnswerWalk, openWalk, pendingAgentRequests, questionOf, questionStop, requestMore, retryLive, sendMore, setLive, stepDelta, stopKey, stopNow, stopStrip, unreadReply, walk, walkStep } from './walk'


// 에이전트에게 고치게 하기: what the worker says while it waits for the save, then who took the fix.
let handoff: { text?: string; terminalId?: string; result?: HandoffResult; error?: string; unrecorded?: true } | undefined
const handoffBusy = () => !!handoff && !handoff.result && !handoff.error
/** The review in flight, and whether a worker started since it was sent: the worker that took it may have typed the prompt
 *  already, so a restart never re-enables Send; 확인 reads the file instead. */
let sending: Review | undefined
/** The review the last hand-off here was of: how that ended says nothing of another review that took the tab since, but one still
 *  on its way or unchecked does (Send waits for it), and that it was refused for the other review. */
let handoffOf: Review | undefined
const lastHere = () => (handoff && (handoffBusy() || unsure || codeOf(handoff.error) === 'handoff.otherReview' || !handoffOf || !review || sameReview(handoffOf, review)) ? handoff : undefined)
/** When the hand-off the file already records was made, for decisions asked again: that record is no sign this one landed. */
let askedAfter: string | undefined
/** This press of Send (Review.sends): what the file's mark and record of it name. */
let sendId: string | undefined
let restarted = false
let unwatch: (() => void) | undefined
/** Sent or unsure (no answer): a start of another generation than the one running at the press is noted for 확인. Taken (the
 *  answer's `gen`, which names the worker that has it): that worker's restart ends the wait on the check path. */
let sentGen: string | undefined
function watchHandoff(gen = sentGen, taken = false) {
  unwatch?.()
  if (taken) restarted = false
  unwatch = waits.watch(gen, () => ((restarted = true), taken && toCheck()))
}
function sendHandoff(r: Review, send: string, after?: string) {
  sending = handoffOf = r
  sendId = send
  askedAfter = after
  restarted = false
  sentGen = waits.now()
  watchHandoff()
  handoff = { text: coded('handoff.sending') }
  render()
}
/** Delivery unknown: Send stays off until 확인 tells whether the agent got it. */
function toCheck() {
  if (!sending || !handoffBusy()) return
  unsure = sending
  handoff = { error: coded('handoff.restarted') }
  watchHandoff()
  render()
}
/** The last hand-off: this session's, else the one the file records. Its key is the set of decisions it sent. */
const lastHandoff = () => lastHere()?.result ?? review?.handoff
/** Send is refused while one is in flight, while an unconfirmed one is unchecked, and for the same decisions again. */
const blocked = () => (review && !unsure ? sendBlocked(review, lastHandoff()?.key, handoffBusy(), unknownKey()) : 'busy') // unsure: 확인 first, never twice
/** The submission a gone worker was delivering (the file says so, for every tab): nobody knows whether the agent got it. */
const unknownKey = () => (review?.delivering && waits.now() !== undefined && review.delivering.gen !== waits.now() ? review.delivering.key : undefined) // no gen yet: it may be running
/** The decisions on screen are the ones nobody knows arrived: a send or an ask-again of them is refused until Retry. */
const unknownNow = () => { const k = unknownKey(); return !!review && k !== undefined && !resend(review, k).changed }
/** Nothing new to send, but the agent stopped with answers still owed: it can be asked again (the worker refuses while it works). */
const again = () => {
  const last = lastHandoff()
  return !!review && !!last && blocked() === 'same' && canAskAgain(review, last, Date.now())
}
let againTimer: ReturnType<typeof setTimeout> | undefined
/** What the send buttons say: 마치기, 변경 n개 다시 보내기 after a hand-off, 수정 n건 다시 요청 once the agent had its time, or 전달됨 (off). */
function sendLabel(first: string) {
  const last = review && lastHandoff()
  if (!last) return first
  const { changed } = resend(review!, last.key)
  if (changed) return t('handoff.resend', { n: changed })
  const owed = unfixed(review!).length
  if (again()) return t('handoff.again', { n: owed })
  clearTimeout(againTimer)
  // Drawn again when the agent's time is up.
  const wait = Date.parse(last.at) + ASK_AGAIN_MS - Date.now()
  if (owed && wait > 0) againTimer = setTimeout(render, wait)
  return t('handoff.sent')
}
/** ⌘↵, the finish command: nothing new to send says so instead of opening the dialog again. */
export function openFinish() {
  if (blocked() === 'same' && !again()) return flash(t('handoff.duplicate'), 2500, false)
  openMode({ kind: 'finish' })
}
/** `resendUnknown`: the person sends again a submission whose delivery is unknown (the worker refuses it otherwise). */
function finish(resendUnknown = false) {
  if (!drawn) return // pressed on the review before this one
  if (again()) return askAgain(review!, resendUnknown)
  const refused = blocked()
  if (refused === 'same') flash(t('handoff.duplicate'), 2500, false)
  if (unsure) flash(t('handoff.unsure'), 4000, false)
  if (refused === 'unknown' && !resendUnknown) flash(textOf(coded('handoff.unknown')), 6000)
  if ((refused && !(refused === 'unknown' && resendUnknown)) || !review) return
  const send = newSend()
  if (!act({ type: 'submit', at: now(), send })) return // not on screen yet: nothing goes
  const r = review
  holdSubmission(r)
  sendHandoff(r, send)
  // The worker writes the file; the tab goes back to the file's text first so Orca shows no unsaved dot.
  // A failure puts the review back into the tab (a refused revert: the submitted one), so nothing is lost.
  let asked = false
  let mine = r
  // `base` is the merge base of the worker's write. The worker answers only with a text the tab has (its tags; an agent
  // answer the tab has not shown yet is waited for briefly, else refused), so what it holds is in the review sent.
  const letGo = async () => {
    // Kept first, as shown (the tab may go before the worker wrote it): the tab is put back to the disk's text only with nothing
    // waited for, and nothing done, since. The first read also binds the tab, whose file it is kept for.
    for (let kept = '', tries = 0; tries < 6; tries++) {
      const { text: base } = await ofTab((tags) => whole('review.diskText', { tags }))
      const shown = review ?? r
      const text = serializeReview(shown)
      if (kept === text) return base
      await storeSubmission(keptFile(), shown)
      kept = text
    }
    throw new Error(coded('handoff.notKept')) // the review changed at every read
  }
  letGo()
    .then(async (base) => {
      const disk = parseReview(base)
      if (!disk.ok) throw new Error(coded('handoff.notSubmitted')) // the worker could not write onto it: the tab keeps its edits
      mine = submitOnto(disk.review, review)
      await revertToDisk(docApi, base).catch(() => submissionAway() || setReview(review ?? mine))
      sending = mine
      // An agent write that lands right here is waited for and asked again (ofTab), with the same submission on the same base:
      // the worker merges the two.
      return ofTab((tags) => ((asked = false), sent('review.handoff', { tags, send, submitted: { text: serializeReview(mine), base }, ...(resendUnknown ? { resend: true as const } : {}) }, LONG, () => (asked = true)))).then(({ gen }) => watchHandoff(gen, true))
    })
    .catch((e: Error) => {
      submissionBack() // a later worker write merges into it as usual
      // Orca stopped waiting on the hand-off, not the worker: it may still land, so sending stays off until
      // 확인 reads the file (or handoff.done comes).
      if (asked && (e as { code?: unknown }).code === 'timeout') return noAnswer(mine)
      handoffEnded({ error: why(e) })
    })
}
function noAnswer(r: Review) {
  unsure = r
  handoff = { error: coded('handoff.unsure') }
  watchHandoff()
  render()
}
/** ofTab for a press on `r`: no try of it goes out once the tab shows another review (its tags would name that one's text). The
 *  worker checks `of` against the file too. */
const ofReview = <T>(r: Review, ask: (tags: string[], of: Named) => Promise<T>) =>
  ofTab(async (tags) => {
    if (!review || !sameReview(r, review)) throw new Error(coded('handoff.otherReview'))
    return ask(tags, nameOf(r))
  })
/** The same decisions to the agent once more. Nothing is written first: the file holds them since they were sent. */
function askAgain(r: Review, resendUnknown = false) {
  const send = newSend()
  sendHandoff(r, send, lastHandoff()?.at)
  let asked = false
  ofReview(r, (tags, of) => sent('review.handoff', { tags, of, send, again: true, ...(resendUnknown ? { resend: true as const } : {}) }, LONG, () => (asked = true)))
    .then(({ gen }) => watchHandoff(gen, true))
    .catch((e: Error) => (asked && (e as { code?: unknown }).code === 'timeout' ? noAnswer(r) : handoffEnded({ error: why(e) })))
}
/** The review sent when Orca gave up waiting on the hand-off: 확인 tells whether it landed. */
let unsure: Review | undefined
const presses = pendingActions(() => render())
/** 확인: the file on disk says whether the hand-off landed (the agent has it), is on its way (the decisions are
 *  written, the agent not reached yet), or never arrived (send again: the review is still in the tab). */
const checkHandoff = () =>
  presses.run('check', async () => {
    const r = unsure
    if (!r) return
    const { text } = await ofTab((tags) => whole('review.diskText', { tags }))
    const disk = parseReview(text)
    if (unsure !== r) return // handoff.done came meanwhile
    if (disk.ok && !sameReview(r, disk.review)) return handoffEnded({ error: coded('handoff.unknown') }) // the file no longer tells
    // Landed: the tab already has the worker's write (an outside write), whose hand-off the dialog shows.
    if (disk.ok && disk.review.handoff && (disk.review.handoff.send === sendId || (disk.review.handoff.at !== askedAfter && !resend(r, disk.review.handoff.key).changed))) return (unsure = handoff = undefined), dropSubmission(), mode.kind === 'finish' && setMode({ kind: 'none' }), render()
    // Written, not recorded as delivered: still going, unless the worker restarted since (it may have typed it before it went).
    // Asked again: nothing is written first, so the earlier record still there says the same, whatever the agent's status.
    const waiting = disk.ok && (disk.review.delivering?.send === sendId || askedAfter !== undefined && disk.review.handoff?.at === askedAfter || disk.review.status === 'submitted' && !resend(r, submissionKey(disk.review)).changed)
    if (waiting) return restarted ? handoffEnded({ error: coded('handoff.unknown') }) : flash(t('handoff.stillGoing'), 6000)
    handoffEnded({ error: coded('handoff.notLanded') })
  })
function handoffEnded(done: { of?: Named; result?: HandoffResult; error?: string; unrecorded?: true }) {
  // Another review's decisions: nothing of this tab's comes back.
  if (done.of && review && !sameReview(done.of, review)) done = { ...done, unrecorded: undefined }
  const of = unsure ?? sending
  unsure = sending = undefined
  if (done.error) submissionBack() // not in the file, or in one that no longer parses
  else dropSubmission()
  unwatch?.()
  // The worker refused a duplicate: a short note, nothing else changes.
  if (codeOf(done.error) === 'handoff.duplicate') {
    handoff = undefined
    flash(t('handoff.duplicate'), 2500, false)
  } else if (of && review && !sameReview(of, review) && codeOf(done.error) !== 'handoff.otherReview') {
    // Another review took the tab meanwhile: neither this end nor its Retry is that one's.
    handoff = undefined
    if (done.error) flash(textOf(done.error), 12_000)
  } else handoff = done
  // Sent: the dialog closes; the header says who has it. Decisions not kept for the next review: it stays and says so (renderHandoff).
  if (done.unrecorded && handoff && !(handoff.result && mode.kind === 'finish')) flash(t('handoff.unrecorded'), 12_000)
  else if (done.result && !done.unrecorded && mode.kind === 'finish') setMode({ kind: 'none' })
  render()
}
const sentText = (last: { agent: string; at: string }) => t('handoff.sentChip', { agent: last.agent, time: new Date(last.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })
/** The review's state in words: after a hand-off, who has it and since when (unless sentChip already says so). */
export function statusPill(r: Review) {
  if (r.status === 'open') return null
  const last = lastHandoff()
  if (r.status === 'submitted' && last && !resend(r, last.key).changed) return null
  const label = r.status === 'submitted' && last ? sentText(last) : t(`reviewStatus.${r.status}`)
  return h('span', { class: 'st', 'aria-label': t('header.status', { status: label }) }, h('span', { class: 'dot', style: 'background: var(--add)', 'aria-hidden': 'true' }), label)
}
// ---- 다시 리뷰 요청: a finished round asks the same agent session for the next one ----
export let againBusy = false
let unwatchAgain: (() => void) | undefined
function againEnded(error?: string) {
  unwatchAgain?.()
  if (!againBusy) return
  againBusy = false
  if (error) flash(textOf(error), 12_000)
  render()
}
export function againButton(r: Review) {
  if (!roundDone(r) && !againBusy) return null
  return button(againBusy ? t('again.busy') : t('again.offer'), { class: 'btn cta', title: t(againBusy ? 'again.busyHow' : 'again.offerHow'), disabled: againBusy, 'data-anchor': 'header.again' }, () => {
    againBusy = true
    render()
    ofReview(r, (tags, of) => sent('review.again', { tags, of }, LONG))
      .then(({ gen }) => {
        // Its worker restarting ends it like review.againEnded would (unless that already came).
        unwatchAgain?.()
        if (againBusy) unwatchAgain = waits.watch(gen, () => againEnded(coded('worker.restarted')))
        flash(t('again.busyHow'), 4000, false)
      })
      .catch((e: Error) => ((againBusy = false), flash(textOf(why(e))), render()))
  })
}
/** The header's hand-off state: sent and unchanged (who has it, since when), or how many decisions changed since. */
export function sentChip(r: Review) {
  const last = lastHandoff()
  if (!last || handoffBusy() || unsure) return null
  const { changed } = resend(r, last.key)
  if (changed) return button([t('handoff.resend', { n: changed }), h('kbd', {}, keyLabel('⌘↵'))], { class: 'btn primary cta', 'aria-keyshortcuts': modEnter(), 'data-anchor': 'header.status' }, () => openMode({ kind: 'finish' }))
  return h('span', { class: 'progress', 'data-say': true, 'data-anchor': 'header.status' }, sentText(last))
}
export function listenHandoff() {
  onFrame('handoff.progress', ({ text, terminalId }) => {
    if (handoffBusy()) (handoff = { text, terminalId }), render()
  })
  // A re-review the worker gave up on (or finished): the button comes back, with why it stopped.
  onFrame('review.againEnded', ({ error }) => againEnded(error))
  onFrame('handoff.done', handoffEnded)
}
const unsentText = new Map<string, HTMLElement>()
/** What a hand-off could not put back (editor/sync.ts recallSubmission), above the diff, to copy or discard. */
export const unsentBoxes = () =>
  unsent.map(({ key, text }) => {
    // The same box at each redraw, so what the person selected in it to copy stays.
    const box = unsentText.get(key) ?? h('textarea', { class: 'gh-input', rows: String(Math.min(8, text.split('\n').length + 1)), readonly: true, 'aria-label': t('gh.lostText') }, text)
    unsentText.set(key, box)
    const at = box.scrollTop
    if (document.activeElement === box) queueMicrotask(() => (box.focus({ preventScroll: true }), (box.scrollTop = at)))
    return h(
      'section',
      { class: 'gh gh-thread gh-lost', 'aria-label': t('gh.lostText') },
      h('header', { class: 'gh-th-head' }, h('b', {}, t('gh.lostText'))),
      box,
      h('div', { class: 'gh-row' }, h('span', { class: 'gh-hint' }, t('handoff.unsentHint')), h('span', { class: 'spacer' }), button(t('gh.lostTextDiscard'), { class: 'btn sm' }, () => (discardUnsent(key), unsentText.delete(key), render())))
    )
  })
function renderHandoff(r: Review) {
  const last = lastHere()
  // Nobody knows whether the agent got these decisions: said before any earlier hand-off's record. Send of them stays off
  // (the worker refuses them for every tab); sending them again is a choice made here.
  // A Retry that failed says why (the workspace not focused…); the file still says unknown, so Retry stays.
  const failed = last?.error && codeOf(last.error) !== 'handoff.unknown' ? last.error : undefined
  if (!unsure && unknownNow())
    return h('div', { class: 'warn', role: 'alert' }, h('span', {}, textOf(coded('handoff.unknown'))), failed ? h('span', {}, ' ', textOf(failed)) : null, ' ', button(t('action.retry'), { class: 'btn sm' }, () => ((handoff = undefined), finish(true))))
  const done = last?.result ?? (r.status === 'submitted' && !last ? r.handoff : undefined) // asked again: how that goes
  if (done)
    return h(
      'div',
      { class: 'handoff' },
      h('span', { 'data-say': true }, t('handoff.where', { path: t(done.queued ? 'handoff.queued' : `handoff.path.${done.path}`), workspace: done.workspace })),
      h('span', { class: 'who' }, `${done.agent}${done.sessionId ? ` · ${t('handoff.session', { id: done.sessionId.slice(0, 8) })}` : ''} · ${new Date(done.at).toLocaleTimeString(locale())}`),
      button(t('handoff.showTerminal'), { class: 'btn' }, () => focusTerminal(done.terminalId, flash)),
      // The worker wrote the file and the tab reloaded it: nothing to save.
      h('span', { class: 'who' }, t('handoff.noSave')),
      last?.unrecorded ? h('span', { class: 'warn', 'data-say': true }, t('handoff.unrecorded')) : null
    )
  const code = codeOf(last?.error)
  // Only the focus was wrong, or nobody knows whether the agent got it: said as it is, not as a failed hand-off.
  // Another review took the file: telling the agent to read this file's decisions would not hand over the ones sent.
  if (code && (['handoff.otherReview', 'handoff.notSubmitted', 'handoff.nothingLeft', 'handoff.notKept'].includes(code) || RETRY_IN_WORKSPACE.includes(code))) return h('div', { class: 'warn', role: 'alert' }, textOf(last!.error))
  // Decisions changed since: they can go, but what the agent may already have is still said.
  // (Or the tab has not merged the file's mark yet: Retry is offered here too, so 확인 never ends without a way on.)
  if (code === 'handoff.unknown') return h('div', { class: 'warn', role: 'alert' }, h('span', {}, textOf(last!.error)), ' ', button(t('action.retry'), { class: 'btn sm' }, () => ((handoff = undefined), finish(true))))
  if (code === 'handoff.unsure' || code === 'handoff.restarted')
    return h(
      'div',
      { class: 'warn' },
      h('span', { 'data-say': true }, textOf(last!.error)),
      ' ',
      busyBtn(t('handoff.check'), { class: 'btn sm', 'data-anchor': 'handoff.check' }, presses.busy('check'), () => void checkHandoff()),
      failNote(presses, 'check', () => void checkHandoff())
    )
  if (last?.error) return h('div', { class: 'warn', role: 'alert' }, t('handoff.failed', { error: textOf(last.error).replace(/[.。．]\s*$/, '') || 'none' }))
  if (last?.text) {
    const term = last.terminalId
    // The agent waits for an answer in its terminal: the way there sits next to the wait.
    const go = term && button(t('handoff.showTerminal'), { class: 'btn' }, () => focusTerminal(term, flash))
    return h('p', { class: 'hint', 'data-say': textOf(last.text) }, h('span', { class: 'spin', 'aria-hidden': 'true' }), textOf(last.text), go || null)
  }
  return null
}

function miniDiff(text: string) {
  const lines = text.split('\n')
  const isDiff = lines.some((l) => /^[+-]/.test(l))
  return h(
    'div',
    { class: 'rows' },
    ...lines.map((l) => {
      const t = isDiff && l[0] === '+' ? 'add' : isDiff && l[0] === '-' ? 'del' : 'ctx'
      return h('div', { class: `row ${t}` }, h('span', { class: 'sign' }, t === 'add' ? '+' : t === 'del' ? '−' : ' '), h('span', { class: 'code' }, isDiff ? l.slice(1) : l))
    })
  )
}
export function hunksDiff(hunks: Hunk[]) {
  return h(
    'div',
    { class: 'rows' },
    ...hunks.flatMap((hk) => hk.lines.map((l) => h('div', { class: `row ${l.type}` }, h('span', { class: 'sign' }, l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '), h('span', { class: 'code' }, l.text))))
  )
}

/** The fix, hunk by hunk, each under what it serves: another finding, or a reason (marked: it serves none),
 *  or nothing (marked: unexplained). Fixes attached before hunks were explained show plain. */
function fixHunks(f: Finding) {
  const fix = f.fix!
  const loose = looseHunks(fix)
  return h(
    'div',
    { class: 'fix-hunks' },
    ...fix.hunks.map((hk, i) => {
      const note = fix.notes?.[i]
      const other = note?.findingId && note.findingId !== f.id ? review?.findings.find((x) => x.id === note.findingId) : undefined
      const label = other ? t('fix.serves', { title: listTitle(other) }) : note && !note.findingId && note.reason ? t('fix.reason', { reason: note.reason }) : fix.notes && !note ? t('fix.unexplained') : ''
      const isLoose = loose.includes(i)
      return h('div', { class: `fix-hunk${isLoose ? ' loose' : ''}`, 'data-anchor': isLoose && loose[0] === i ? 'card.fix.loose' : undefined }, label ? h('div', { class: 'hunk-note' }, label) : null, hunksDiff([hk]))
    })
  )
}
/** The agent's answer on the card: its change, or why nothing needs changing; then the person's verdict on it. */
function fixBlock(f: Finding) {
  const fix = f.fix
  if (!fix || (!fix.hunks.length && !fix.noChange)) return null
  const said = fix.noChange ? t('fix.noChange', { reason: fix.noChange }) : fix.commit ? t('card.fixCommit', { hash: fix.commit.slice(0, 7) }) : t('card.fixUncommitted', { base: fix.base?.slice(0, 7) ?? 'HEAD' })
  return h(
    'div',
    { class: `fix${delta().fixed.includes(f.id) || fixPending(f) ? ' new' : ''}`, 'data-anchor': 'card.fix' },
    h(
      'div',
      { class: 'label' },
      fixPending(f) && !fix.noChange ? h('b', { class: 'fixed-tag' }, t('fix.fixed')) : null,
      said,
      // A fix of a finding dismissed since is marked too, but nothing more is asked for it. Its 확인 holds only while it answers the decision as it is now.
      fix.verdict === 'reopened' ? (f.decision?.state !== 'dismissed' ? h('span', { class: 'verdict' }, t('fix.reopenedDone')) : null) : fix.verdict === 'ok' && f.decision && fixAnswers(fix, f.decision) ? h('span', { class: 'verdict' }, t('fix.okDone')) : null
    ),
    fix.hunks.length ? fixHunks(f) : null
  )
}
/** 배경 / 무슨 일 / 결과 / 고치려면, each only when written; exact edits under 고치려면. */
function cardParts(f: Finding) {
  const part = (k: Key, v?: string | HTMLElement | null) => (v ? [h('dt', {}, t(k)), h('dd', {}, v)] : [])
  const sugg = f.suggestion ? (f.suggestion.split('\n').some((l) => /^[+-]/.test(l)) ? miniDiff(f.suggestion) : f.suggestion) : null
  const edits = (f.edits ?? []).map((e) =>
    h('div', { class: 'edit' }, h('div', { class: 'label' }, t('part.edit', { place: `${e.path.split('/').pop()}:${e.line}` }), e.unconfirmed ? h('span', { class: 'unverified-why' }, t('check.unconfirmed')) : null), miniDiff([...e.before.split('\n').map((l) => `-${l}`), ...e.after.split('\n').map((l) => `+${l}`)].join('\n')))
  )
  return h(
    'dl',
    { class: 'parts', 'data-anchor': 'card.parts' },
    ...part('part.background', f.background),
    ...part('part.what', f.message),
    ...part('part.result', f.consequence),
    ...part('part.fix', sugg || edits.length ? h('div', {}, sugg, ...edits) : null)
  )
}
/** The one line the finding rests on: the rule (its place opens the guide), the requirement, or the scenario. */
function basisLine(f: Finding) {
  const b = f.basis
  if (!b) return null
  const path = b.file === false ? undefined : b.file ? b.ref : placeRef(b.ref)?.path
  const label = b.sha ? `${b.ref} · ${b.sha.slice(0, 7)}` : b.ref
  const ref = path && !b.sha
    ? button(label!, { class: 'link ref', title: t('basis.open') }, () => openInOrca(path))
    : label ? h('span', { class: 'ref', ...(b.sha ? { title: b.sha } : {}) }, label) : null
  return h('div', { class: 'basis', 'data-anchor': 'card.basis' }, h('span', { class: 'k' }, t(`basis.${b.kind}`)), h('q', {}, b.quote.replace(/\s+/g, ' ').trim()), ref)
}
function revisitLine(f: Finding) {
  const v = f.revisit
  if (!v) return null
  const decision = v.state === 'chosen' ? t('revisit.chose', { choice: v.choice ?? '' }) : t('revisit.dismissed', { reason: reasonLabel(v.reason ?? 'false-positive') }) + (v.text ? ` — ${v.text}` : '')
  return h('div', { class: 'revisit', role: 'note' }, h('b', {}, v.similar ? t('revisit.similarHead') : t('row.revisit')), h('span', {}, v.similar ? t('revisit.similar', { title: v.similar, decision }) : t('revisit.line', { decision, commit: v.commit.slice(0, 7) })))
}

/** `kbtn` for an action whose key people can change (src/i18n.ts). */
export const keyBtn = (label: string, a: Action, attrs: Record<string, string | boolean | undefined>, onClick: () => void) =>
  button([label, keyTag(a)], { class: 'btn', 'aria-keyshortcuts': ariaKey(a), ...attrs }, onClick)
const kbtn = (label: string, key: string, attrs: Record<string, string | boolean | undefined>, onClick: () => void) =>
  button([label, h('kbd', {}, key)], { class: 'btn', ...attrs }, onClick)
export const openSuggestions = new Set<string>() // the person opened the suggestion; kept across re-renders

/** The current finding is the one open card; every other finding is a one-line row. */
export function renderCard(f: Finding) {
  const where = `${f.file.split('/').pop()}:${f.line}${f.endLine && f.endLine !== f.line ? `–${f.endLine}` : ''}`
  const status = statusLine(f)
  if (f.id !== currentId) {
    const st = status.join(' · ') || t('status.undecided')
    return button(
      [h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 't' }, f.title), h('span', { class: 'st' }, st)],
      { class: `chip${f.decision ? ' muted' : ''}`, id: `card-${f.id}`, 'data-anchor': `chip.${f.id}`, style: sevVar(f), 'aria-label': t('card.openAria', { level: lvl(f).label, title: f.title, status: st }) },
      () => focusFinding(f.id, false)
    )
  }
  if (isStructured(f)) return findingCard(f, where, status, [
    revisitLine(f), basisLine(f), cardParts(f), ...explainParts(f), fixBlock(f), findingThread(f)
  ], true)
  const claim = claimOf(f)
  const lead = claim?.text ?? f.message
  const more = claim ? [f.message, claim.suggestion].filter((x): x is string => !!x && x !== claim.text) : []
  const textOpen = openTexts.has(f.id)
  const long = lead.length > 200 || more.length > 0
  const suggLines = f.suggestion?.split('\n').length ?? 0
  const sugg = f.suggestion ? h('details', { class: 'sugg', open: openSuggestions.has(f.id), 'data-anchor': 'card.suggestion' }, h('summary', {}, t('card.suggestion', { n: suggLines })), miniDiff(f.suggestion)) : null
  sugg?.addEventListener('toggle', () => ((sugg as HTMLDetailsElement).open ? openSuggestions.add(f.id) : openSuggestions.delete(f.id)))
  return findingCard(f, where, status, [
    revisitLine(f),
    h('p', { class: `claim${textOpen ? '' : ' clamp'}`, 'data-anchor': 'card.claim' }, lead),
    ...(textOpen ? more.map((x) => h('p', { class: 'claim-more' }, x)) : []),
    long
      ? button(textOpen ? t('card.less') : t('card.more'), { class: 'more', 'aria-expanded': String(textOpen) }, () => {
          textOpen ? openTexts.delete(f.id) : openTexts.add(f.id)
          render()
        })
      : null,
    ...explainParts(f),
    sugg,
    fixBlock(f),
    findingThread(f)
  ])
}

function findingCard(f: Finding, where: string, status: string[], contents: (HTMLElement | null)[], structured = false) {
  const body = h('div', { class: 'card-body', id: `card-body-${f.id}` }, ...contents)
  const handle = h('div', {
    class: 'card-resize', tabindex: '0', role: 'separator', 'aria-orientation': 'horizontal',
    'aria-label': t('card.resize'), 'aria-controls': body.id, 'data-anchor': 'card.resize'
  })
  const card = h(
    'article',
    { class: `card${structured ? ' parts-card' : ''}${f.decision ? ' decided' : ''}`, id: `card-${f.id}`, 'data-now': `card:${f.id}`, style: sevVar(f), 'aria-label': t('card.aria', { level: lvl(f).label, title: f.title }), tabindex: '-1', 'data-anchor': 'card' },
    h('header', { class: 'card-head' },
      h('h3', { 'data-anchor': 'card.title' }, f.title),
      h('div', { class: 'meta' },
        h('span', { class: 'st' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), lvl(f).label),
        h('span', { class: 'st' }, where),
        structured && f.confidence === 'plausible' ? h('span', { class: 'st unverified', title: t('conf.plausibleTitle') }, t('conf.plausible')) : null,
        structured && f.agreedBy?.length ? h('span', { class: 'st agreed', title: t('agreed.title', { who: f.agreedBy.join(', ') }) }, t('agreed.badge', { who: f.agreedBy.join('·') })) : null,
        ...status.map((x, i) => h('span', { class: `st${f.fix && i === status.length - 1 ? ' fixed' : ''}` }, x))
      )
    ),
    body,
    mode.kind === 'comment' && mode.id === f.id ? renderComment() : null,
    cardFoot(f),
    handle
  )
  resizeFindingCard(f, card, body, handle)
  return card
}

const heightKey = (r: Review, f: Finding, scope = heightScope(r)) => `card-height:${scope}:${JSON.stringify(r.id ? f.id : spotOf(f))}`
type CardHeight = { value?: number; ready?: Promise<void>; read?: boolean }
const heights = new Map<string, CardHeight>()
const heightWrites = new Map<string, number>()
let heightTimer = 0
function flushHeights() {
  clearTimeout(heightTimer)
  for (const [key, height] of heightWrites) {
    void store(key, height).catch((e: unknown) => console.warn('finding card height not saved', e))
  }
  heightWrites.clear()
}
addEventListener('pagehide', flushHeights)
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushHeights())

const storedHeight = async (key: string) => {
  const value = await orca.storage.get(key).catch(() => null)
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined
}

function readHeight(key: string) {
  const height = heights.get(key) ?? {}
  if (height.read || height.value !== undefined) return height
  height.read = true
  height.ready = Promise.resolve(height.ready).then(async () => {
    if (height.value !== undefined) return
    const value = await storedHeight(key)
    height.value ??= value
  })
  heights.set(key, height)
  return height
}

function rememberHeight(key: string, value: number) {
  const height = heights.get(key) ?? {}
  height.value = value
  heights.set(key, height)
  heightWrites.set(key, value)
  clearTimeout(heightTimer)
  heightTimer = window.setTimeout(flushHeights, 300)
}

export function carryCardHeights(was: Review, next: Review) {
  const fromScope = heightScope(was), toScope = heightScope(next)
  if (was.id && next.id && fromScope === toScope) return
  const previous = new Map(was.findings.map(f => [f.id, f]))
  let storedKeys: Promise<Set<string>> | undefined
  for (const f of next.findings) {
    const from = previous.get(f.id)
    if (!from) continue
    const oldKey = heightKey(was, from, fromScope)
    const newKey = heightKey(next, f, toScope)
    if (oldKey === newKey) continue
    const source = heights.get(oldKey)
    const target = heights.get(newKey) ?? {}
    const waiting = [source?.ready, target.ready]
    const keys = source ? undefined : storedKeys ??= orca.storage.keys().catch(() => []).then(keys => new Set(keys))
    target.ready = Promise.all(waiting).then(async () => {
      const old = source?.value ?? ((await keys)?.has(oldKey) ? await storedHeight(oldKey) : undefined)
      if (old === undefined || target.value !== undefined) return
      const saved = await storedHeight(newKey)
      target.value ??= saved
      if (target.value === undefined) rememberHeight(newKey, old)
    })
    heights.set(newKey, target)
  }
}

const activeResizes = new WeakMap<HTMLElement, { of: Review; file: string; redraw?: boolean }>()

export function deferFindingCardRedraw(section: HTMLElement, next: Review) {
  const card = document.getElementById(`card-${currentId}`)
  const active = card && activeResizes.get(card)
  if (!active || !section.contains(card) || !sameReview(active.of, next) ||
      !next.findings.some(f => f.id === currentId && f.file === active.file)) return false
  return active.redraw = true
}

function resizeFindingCard(f: Finding, card: HTMLElement, body: HTMLElement, handle: HTMLElement) {
  const of = review
  const remembered = of ? readHeight(heightKey(of, f)) : undefined
  let chosen = remembered?.value ?? 0
  let edited = false
  const applyHeight = (height: number) => {
    if (height) card.style.setProperty('--finding-card-height', `${height}px`)
    else card.style.removeProperty('--finding-card-height')
    card.classList.toggle('finding-height-set', !!height)
  }
  applyHeight(chosen)
  // Measure to the handle even if the card is already clipping its controls.
  const chromeHeight = () => Math.round(handle.getBoundingClientRect().bottom - card.getBoundingClientRect().top - body.getBoundingClientRect().height)
    + card.offsetHeight - card.clientHeight - card.clientTop
  const bodyMin = () => Math.min(48, body.scrollHeight)
  const min = () => chromeHeight() + bodyMin()
  const max = (minimum: number) => Math.max(minimum, Math.round(innerHeight * .85))
  const sync = () => {
    const chrome = chromeHeight()
    const bodyHeight = bodyMin()
    card.style.setProperty('--finding-card-controls', `${chrome}px`)
    card.style.setProperty('--finding-card-body-min', `${bodyHeight}px`)
    handle.setAttribute('aria-valuemin', String(chrome + bodyHeight))
    handle.setAttribute('aria-valuemax', String(max(chrome + bodyHeight)))
    handle.setAttribute('aria-valuenow', String(card.offsetHeight))
  }
  const observer = new ResizeObserver(() => card.isConnected ? sync() : observer.disconnect())
  observer.observe(card)
  for (const child of card.children) if (child !== body) observer.observe(child)

  const clamp = (height: number) => {
    const minimum = min()
    return Math.min(max(minimum), Math.max(minimum, Math.round(height)))
  }
  const showHeight = (height: number) => {
    chosen = height
    applyHeight(height)
    sync()
    card.dispatchEvent(new Event('finding-card-resize', { bubbles: true }))
  }
  let drag: { pointer: number; y: number; height: number; previous: number } | undefined
  const restoreHeight = () => {
    if (card.isConnected && !edited && !drag && remembered?.value !== undefined && remembered.value !== chosen) showHeight(remembered.value)
  }
  void remembered?.ready?.then(restoreHeight)
  const resize = (height: number) => {
    endRestore()
    edited = true
    const finding = of === review ? f : review?.findings.find(next => next.id === f.id)
    if (of && review && finding && (of === review || sameReview(of, review))) rememberHeight(heightKey(review, finding), height)
    showHeight(height)
  }
  handle.addEventListener('lostpointercapture', (e) => {
    if (drag?.pointer !== e.pointerId) return
    drag = undefined
    restoreHeight()
    const active = activeResizes.get(card)
    activeResizes.delete(card)
    if (active?.redraw) setTimeout(() => render())
  })
  handle.addEventListener('pointerdown', (e) => {
    if (drag || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    handle.focus({ preventScroll: true })
    handle.setPointerCapture(e.pointerId)
    drag = { pointer: e.pointerId, y: e.clientY, height: card.offsetHeight, previous: chosen }
    if (of) activeResizes.set(card, { of, file: f.file })
  })
  handle.addEventListener('pointermove', (e) => {
    if (drag?.pointer !== e.pointerId) return
    const delta = e.clientY - drag.y
    const height = clamp(drag.height + delta)
    if (!delta && drag.previous !== chosen) resize(drag.previous)
    else if (delta && height !== card.offsetHeight) resize(height)
  })
  const reset = () => resize(0)
  handle.addEventListener('dblclick', reset)
  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'Enter') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Enter') return reset()
    const height = clamp(card.offsetHeight + (e.key === 'ArrowDown' ? 24 : -24))
    if (height === card.offsetHeight) return
    resize(height)
  })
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
  const body = answer || summary ? () => h('div', { class: 'answer-text' }, answer ? answerMarkdown(answer, steps, source, origin, `finding-question:${f.id}:${q.id}`) : null, summary && (!answer || step?.kind === 'trace') ? h('div', {}, summary) : null) : undefined
  return { answer, steps, source, origin, step, body }
}

export function questionAnswer(f: Finding, q: ExplainRequest) {
  return questionReply(f, q, f.thread.find((m) => m.from === 'agent' && m.requestId === q.id)).body?.()
}

function findingThread(f: Finding, at?: string, liveRequest?: ExplainRequest) {
  const pending = pendingAgentRequests(f)
  const answers = new Map(f.thread.filter((m) => m.from === 'agent' && m.requestId).map((m) => [m.requestId, m]))
  const repliedHere = (q: ExplainRequest) => at !== undefined && (answers.has(q.id) || !!q.stepIds?.some((id) => f.explain?.steps.some((s) => s.id === id)))
  const questions = [
    ...visibleRequests(f, repliedHere).filter((q) => (repliedHere(q) || !pending.some(({ request }) => request.retryOf === q.id)) &&
      (q.agent || (!q.answeredLive && (q.answeredAt || agentQuestionError(q))))),
    ...pending.flatMap(({ request }) => f.explain?.requests.some((q) => q.id === request.id) ? [] : [request])
  ].filter((q) => q.id !== liveRequest?.id && (repliedHere(q) || q.id !== liveRequest?.retryOf) && (at === undefined || q.walkStop === at || q.walkOrigin === at))
  if (!questions.length && (at !== undefined || !f.thread.length)) return null
  const message = (m: Finding['thread'][number]) =>
    h('div', { class: `msg ${m.from}` }, m.from === 'human' ? h('span', { class: 'who' }, t(m.handoff === false ? 'who.me' : 'who.meHanded')) : agentWho(m.agentId), m.from === 'agent' ? answerMarkdown(m.text, [], m.citationsStale ? null : review, undefined, `finding-message:${f.id}:${m.id}`) : m.text)
  return h('div', { class: 'thread', ...(questions.length ? {} : { role: 'log', 'aria-live': 'off' }), 'aria-label': t('aria.comments'), 'data-anchor': at === undefined ? 'card.thread' : undefined, 'data-walk-thread': at === undefined ? undefined : '' },
    ...[
      ...f.thread.filter((m) => at === undefined && !questions.some((q) => answers.get(q.id) === m)).map((m) => ({ at: m.at, rows: [message(m)] })),
      ...questions.map((q) => {
        const reply = answers.get(q.id)
        const { answer, steps, source, origin, step, body } = questionReply(f, q, reply)
        const cited = source && answer && !steps.length ? answerPlaces(answer, source.files, [], origin) : []
        const sending = waitingForAgent(q) && pending.some(({ request, sending }) => sending && request.id === q.id)
        const waiting = sending || waitingForAgent(q)
        const error = !q.answeredAt && !q.answeredLive ? agentQuestionError(q) : undefined
        const since = Date.parse(q.at)
        const retry = () => {
          lookAt({ kind: 'finding', id: f.id })
          void askLive(f, 'more', q.text ?? '', at === undefined ? undefined : stopNow()?.stepId, undefined, undefined, q)
        }
        const followAt = step ? walkStops(f).findIndex((s) => s.stepId === step.id) : -1
        const response = h('div', { class: 'msg agent question-response', 'data-question': q.id, 'data-retry-of': q.retryOf, tabindex: '-1' },
            agentWho(waiting ? q.recipientId : reply ? reply.agentId : q.agentId),
            unreadReply(f.id, q) ? h('span', { class: 'badge answered' }, t('row.answered')) : null,
            body ? body()
              : waiting ? h('span', { class: 'question-progress' }, t(sending ? 'handoff.sending' : 'ask.waitingReply'), ' · ',
                  h('span', { class: 'question-elapsed', 'data-since': String(since) }, elapsed(since)), ' · ',
                  button(t('action.cancel'), { class: 'link' }, () => cancelAgentQuestion(f.id, q.id)))
              : h('span', { class: 'question-progress' }, error ? textOf(error) : t('answer.missing'), ' · ',
                  button(t('action.retry'), { class: 'link' }, retry)),
            followAt >= 0 || cited.length >= 2 ? button(t('answer.follow'), { class: 'btn sm' }, () => {
              lookAt({ kind: 'finding', id: f.id })
              if (followAt >= 0) openWalk(f.id, followAt)
              else openAnswerWalk(q.id, q.text ?? '', cited)
            }) : null)
        return { at: q.at, rows: [
          message({ id: q.id, from: 'human', at: q.at, text: q.text || t('agent.explainFinding'), handoff: false }),
          response
        ] }
      })
    ].sort((a, b) => at === undefined ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)).flatMap(({ rows }) => rows))
}

const announcedQuestions = new Set<string>()
let questionClock: number | undefined
/** How many answers each finding had when it was last drawn. */
let answersBefore: { of: Review; count: Map<string, number> } | undefined
function announceAnswers(r: Review) {
  const count = new Map(r.findings.map((f) => [f.id, f.thread.filter((e) => e.from === 'agent').length +
    (f.explain?.requests ?? []).filter((q) => q.answeredLive || (q.answeredAt && !f.thread.some((e) => e.requestId === q.id))).length]))
  if (answersBefore && sameReview(answersBefore.of, r))
    for (const f of r.findings) {
      const n = count.get(f.id)! - (answersBefore.count.get(f.id) ?? Infinity)
      if (n > 0) announce(`${t('delta.answered', { n })}: ${f.title}`, 'answer')
    }
  answersBefore = { of: r, count }
}
export function updateQuestionFeedback() {
  window.clearTimeout(questionClock)
  if (review) announceAnswers(review)
  const waiting = review?.findings.flatMap((f) => [
    ...(f.explain?.requests.filter((q) => (q.agent || q.kind === 'question') && waitingForAgent(q)) ?? []),
    ...pendingAgentRequests(f).flatMap(({ request, sending }) => sending || waitingForAgent(request) ? [request] : [])
  ]) ?? []
  if (!waiting.length) return
  const next = [...document.querySelectorAll<HTMLElement>('.question-response:has([data-since])')].reverse()
    .find((row) => !announcedQuestions.has(row.dataset.question!))?.dataset.question
  if (next) {
    announcedQuestions.add(next)
    announce(`${answerAgentName(waiting.find((q) => q.id === next)?.recipientId)} · ${t('ask.waitingReply')}`, 'waiting')
  }
  questionClock = window.setTimeout(() => {
    if (waiting.some((q) => !waitingForAgent(q))) return render()
    for (const el of document.querySelectorAll<HTMLElement>('.question-elapsed')) el.textContent = elapsed(Number(el.dataset.since))
    updateQuestionFeedback()
  }, 1000)
}

/** The card's last row: what to do in one sentence, then the buttons, all the same weight. */
function cardFoot(f: Finding) {
  if (mode.kind === 'dismiss') {
    const m = mode
    return h(
      'div',
      { class: 'card-foot', role: 'group', 'aria-label': t('aria.dismissReason'), 'data-anchor': 'card.actions' },
      h('span', { class: 'say' }, t('card.dismissSay', { n: m.ids.length })),
      h('span', { class: 'spacer' }),
      ...DISMISS_REASONS.map((r, i) => kbtn(reasonLabel(r), String(i + 1), { 'aria-keyshortcuts': String(i + 1), 'data-autofocus': i === 0 }, () => dismiss(i, draft))),
      kbtn(t('action.cancel'), 'Esc', { 'aria-keyshortcuts': 'Escape' }, cancel)
    )
  }
  const stops = walkStops(f)
  if (fixPending(f))
    return h(
      'div',
      { class: 'card-foot', role: 'toolbar', 'aria-label': t('aria.decision'), 'data-anchor': 'card.actions' },
      h('span', { class: 'say' }, t(f.fix?.noChange ? 'fix.sayNoChange' : 'fix.say')),
      h('span', { class: 'spacer' }),
      keyBtn(t('fix.ok'), 'accept', { 'data-anchor': 'btn.fixOk' }, () => fixVerdict(f.id, 'ok')),
      keyBtn(t('fix.reopen'), 'fixAgain', { 'data-anchor': 'btn.reopen' }, () => fixVerdict(f.id, 'reopened')),
      ...findingComments(f)
    )
  if (f.options?.length && needsDecision(f))
    return h(
      'div',
      { class: 'card-foot options', role: 'toolbar', 'aria-label': t('aria.decision'), 'data-anchor': 'card.actions' },
      h('span', { class: 'say' }, f.decision?.choice ? keyOf('undo') && t('card.sayDecided') : t('decide.say')),
      h(
        'div',
        { class: 'opts', 'data-anchor': 'card.options' },
        // Every option is a button; only the first nine have a number key.
        ...f.options.map((o, i) => (i < 9 ? kbtn(o, String(i + 1), { class: 'btn opt', 'aria-keyshortcuts': String(i + 1), 'aria-pressed': String(f.decision?.choice === o) }, () => choose(f.id, o)) : button(o, { class: 'btn opt', 'aria-pressed': String(f.decision?.choice === o) }, () => choose(f.id, o))))
      ),
      h('span', { class: 'spacer' }),
      stops.length ? keyBtn(t('action.explain'), 'explain', { 'data-anchor': 'btn.explain' }, () => openWalk(f.id)) : null,
      ...findingComments(f)
    )
  return h(
    'div',
    { class: 'card-foot', role: 'toolbar', 'aria-label': t('aria.decision'), 'data-anchor': 'card.actions' },
    h('span', { class: 'say' }, !needsDecision(f) ? t('outside.desc') : f.decision ? keyOf('undo') && t('card.sayDecided') : t('card.say')),
    h('span', { class: 'spacer' }),
    stops.length ? keyBtn(t('action.explain'), 'explain', { 'data-anchor': 'btn.explain' }, () => openWalk(f.id)) : null,
    // Seen outside the change: listed, not decided (decisions.ts needsDecision).
    needsDecision(f) ? keyBtn(t('action.accept'), 'accept', { 'data-anchor': 'btn.accept' }, accept) : null,
    needsDecision(f) ? keyBtn(t('action.dismiss'), 'dismiss', { 'aria-haspopup': 'true', 'data-anchor': 'btn.dismiss' }, () => targets().length && openMode({ kind: 'dismiss', ids: targets(), reason: 0 })) : null,
    ...findingComments(f)
  )
}

function findingComments(f: Finding) {
  const pr = hub.findingButton(f)
  return pr
    ? [button(t('agent.ask'), { class: 'btn', title: t('comment.postTitle'), 'data-anchor': 'btn.ask' }, startComment), pr]
    : [keyBtn(t('action.comment'), 'comment', { 'data-anchor': 'btn.ask' }, startComment)]
}

/** The steps as a compact numbered chain, unverified reasons, and the way to ask for more. */
function explainParts(f: Finding): HTMLElement[] {
  const stops = walkStops(f)
  checkStops(f)
  const bad = stops.map((s) => checkOf(f, s)).filter((c): c is Extract<Check, { ok: false }> => !!c && c !== 'pending' && !c.ok)
  const asked = openRequests(f).some((q) => !q.agent && waitingForAgent(q))
  const l = live?.id === f.id ? live : undefined
  const choosing = mode.kind === 'more' && mode.id === f.id && !mode.stepId
  const parts: (HTMLElement | null)[] = [
    h(
      'div',
      { class: 'explain-row', 'data-anchor': 'card.steps' },
      stops.length > 1 ? stopStrip(f, stops) : null,
      choosing || l?.state === 'thinking'
        ? null // the live row below shows the progress
        : l?.state === 'error'
          ? liveError(f, l)
          : h(
              'span',
              { class: 'more-row' },
              button([t('ask.button'), keyTag('ask')], { class: 'link', 'aria-keyshortcuts': ariaKey('ask'), 'data-anchor': 'btn.more' }, () => requestMore()),
              asked ? h('span', { class: 'asked' }, t('ask.alsoAgent')) : null
            )
    ),
    l?.state === 'thinking' && !l.got ? liveRow(l) : null,
    ...answerRows(f),
    choosing ? askMoreRow() : null,
    bad.length ? h('div', { class: 'unverified-why' }, t('check.failed', { reason: bad.map((c) => textOf(c.reason)).join(' · ') })) : null
  ]
  return parts.filter((x): x is HTMLElement => !!x)
}

function liveError(f: Finding, l: Live) {
  return h(
    'span',
    { class: 'live-error', role: 'alert' },
    t(l.investigate ? 'live.failedCheck' : 'live.failedExplain', { error: textOf(l.error) }),
    button(t('action.retry'), { class: 'btn' }, () => retryLive(f, l)),
    button(t('action.close'), { class: 'link' }, () => (setLive(undefined), render()))
  )
}

/** A question still being answered, before anything landed: what it is doing now, and 취소. */
function liveRow(l: Live) {
  const doing = textOf(l.progress?.at(-1)) || t(l.investigate ? 'live.checkStart' : 'live.explaining')
  return h(
    'div',
    { class: 'answer-row live', 'data-question': l.request.id, 'data-retry-of': l.request.retryOf },
    h('div', { class: 'answer-head' }, questionOf(l) ? `“${questionOf(l)}”` : l.choice === 'more' ? t('answer.more') : choiceLabel(l.choice)),
    h('div', { class: 'progress', 'data-say': doing }, h('span', { class: 'spin', 'aria-hidden': 'true' }), ' ', doing, button(t('action.cancel'), { class: 'link' }, cancelLive))
  )
}

/** The step an answer was asked at, as its number in the finding's chain: "② 단계에서". */
function stepLabel(f: Finding, stepId?: string) {
  const at = stepId ? walkStops(f).findIndex((s) => s.stepId === stepId) : -1
  return at >= 0 ? t('answer.step', { n: CIRCLED[at] ?? at + 1 }) : ''
}

function answerRow(f: Finding, a: Answer) {
  const stops = walkStops(f, a.id)
  const request = a.requestId ? f.explain?.requests.find((q) => q.id === a.requestId) : undefined
  const source = a.citationsStale || request?.citationsStale ? null : review
  const origin = questionOrigin(request ?? { text: a.question }, review?.files)
  const cited = stops.length || !source ? [] : answerPlaces(a.answer ?? '', source.files, [], origin)
  const l = live?.answerId === a.id ? live : undefined
  const head = a.mode === 'investigate' ? t('answer.check', { q: a.question ?? '' }) : questionLabel(a)
  return h(
    'div',
    { class: 'answer-row' },
    h(
      'div',
      { class: 'answer-head' },
      `${stepLabel(f, a.stepId)}${head}${stops.length ? ` · ${t('answer.steps', { n: stops.length })}` : ''}`,
      l?.state === 'thinking' ? h('span', { class: 'more-coming', 'data-say': t('answer.coming') }, h('span', { class: 'spin', 'aria-hidden': 'true' }), ` ${t('answer.coming')}`) : null
    ),
    a.answer || a.verdict ? h('div', { class: 'answer-text' }, a.verdict ? h('span', { class: `verdict v-${a.verdict}` }, verdictLabel(a.verdict)) : null, a.verdict ? ' ' : null, a.answer ? answerMarkdown(a.answer, a.steps, source, origin, `finding-answer:${f.id}:${a.id}`) : null) : null,
    a.evidence?.length
      ? h(
          'ul',
          { class: 'evidence', 'aria-label': t('evidence.aria') },
          ...a.evidence.map((e) =>
            h('li', {}, e.url ? button(e.url, { class: 'link', title: t('evidence.open') }, () => void orca.shell?.openExternal(e.url!).catch(() => null)) : null, e.url && e.text !== e.url ? h('span', {}, e.text) : e.url ? null : h('code', {}, e.text))
          )
        )
      : null,
    l?.state === 'partial'
      ? h(
          'div',
          { class: 'live-error', role: 'alert' },
          t('answer.partial', { n: stops.length, error: textOf(l.error) }),
          button(t('action.retry'), { class: 'btn' }, () => retryLive(f, l)),
          button(t('action.close'), { class: 'link' }, () => (setLive(undefined), render()))
        )
      : null,
    stops.length || cited.length >= 2 ? button(t('answer.follow'), { class: 'btn sm' }, () => {
      if (stops.length) openWalk(f.id, 0, a.id)
      else openAnswerWalk(a.id, head, cited)
    }) : null,
    stops.length ? stopStrip(f, stops, walk?.id === f.id && walk.track === a.id ? walk.at : undefined, a.id) : null
  )
}

/** Findings whose earlier answers are unfolded. */
export const earlierOpen = new Set<string>()
/** Below the chain: the latest on-the-spot answer as its own short row (question, answer, its own steps),
 *  and the earlier ones behind a "이전 답 n개" fold. */
function answerRows(f: Finding): HTMLElement[] {
  const answers = answersOf(f)
  if (!answers.length) return []
  const earlier = answers.slice(0, -1)
  const open = earlierOpen.has(f.id)
  const rows: (HTMLElement | null)[] = [
    answerRow(f, answers[answers.length - 1]),
    earlier.length
      ? h(
          'div',
          { class: 'answer-earlier' },
          button(`${open ? '▾' : '▸'} ${t('answer.earlier', { n: earlier.length })}`, { class: 'link', 'aria-expanded': String(open) }, () => (open ? earlierOpen.delete(f.id) : earlierOpen.add(f.id), render())),
          ...(open ? earlier.reverse().map((a) => answerRow(f, a)) : [])
        )
      : null
  ]
  return rows.filter((x): x is HTMLElement => !!x)
}

/** In the walkthrough, under the step on screen: its ask box, the question being answered, its answers. */
export function stepAsk(f: Finding, stop: Stop): HTMLElement[] {
  const at = questionStop(f, stop, walk?.track)
  const here = (q?: ExplainRequest) => !!at && (q?.walkStop === at || q?.walkOrigin === at)
  const saved = f.explain?.requests.find((q) => q.id === live?.requestId)
  const l = live?.id === f.id && here(saved ?? live.request) && !saved?.answeredAt ? live : undefined
  const draftStop = stopKey(f, stop, walk?.track)
  const asking = mode.kind === 'more' && mode.id === f.id && !!mode.stop && mode.stop === draftStop
  const thread = at ? findingThread(f, at, l?.request) : null
  if (thread) thread.dataset.walkThread = JSON.stringify([f.id, walk?.track, draftStop ?? at])
  return [
    asking ? askMoreRow(true) : null,
    l?.state === 'thinking' && !l.got ? liveRow(l) : l?.state === 'error' ? liveError(f, l) : null,
    ...answersOf(f).filter((a) => {
      const q = f.explain?.requests.find((q) => q.id === a.requestId)
      return q?.walkStop ? here(q) : a.stepId === stop.stepId
    }).slice(-2).map((a) => answerRow(f, a)),
    thread
  ].filter((x): x is HTMLElement => !!x)
}

/** The one ask box: three quick choices (1/2/3) or the person's own line, which can also ask for a check
 *  ("배포된 번들에 이 값이 있는지 확인해 봐"); empty ↵ = more detail. */
function askMoreRow(atStep = false) {
  const say = atStep ? t('ask.sayStep') : t('ask.sayFinding')
  const input = h('textarea', { rows: '1', 'aria-label': say, placeholder: say, 'aria-describedby': 'ask-keys', 'data-autofocus': true, 'data-box': boxKey() })
  const example = mode.kind === 'more' ? mode.example : undefined
  input.value = draft || example || ''
  if (example) input.addEventListener('focus', () => input.select(), { once: true })
  // Grows with its lines up to the CSS max-height, then scrolls.
  const grow = () => ((input.style.height = 'auto'), (input.style.height = `${input.scrollHeight + 2}px`))
  input.addEventListener('input', () => {
    const same = !!example && input.value === example // undone back to it
    if (mode.kind === 'more') mode.example = same ? example : undefined
    setDraft(same ? '' : input.value)
    grow()
  })
  requestAnimationFrame(grow)
  const q = mode.kind === 'more' ? mode.quote : undefined
  const dropQuote = () => {
    if (mode.kind !== 'more') return
    const { quote: _q, ...rest } = mode
    setMode(rest)
    render()
    focusBox()
  }
  return h(
    'div',
    { class: 'ask-more', role: 'group', 'aria-label': say, 'data-anchor': 'ask.box' },
    q ? h('figure', { class: 'ask-quote' }, h('figcaption', {}, q.where ?? t('ask.quoted'), button('×', { class: 'link', 'aria-label': t('ask.dropQuote'), title: t('ask.dropQuote') }, dropQuote)), h('pre', {}, q.text)) : null,
    input,
    h('div', { class: 'hint', id: 'ask-keys' }, askMark(draft), keyLabel(t('ask.keys'))),
    h('div', { class: 'choices' }, ...CHOICES.map((c, i) => kbtn(choiceLabel(c.choice), String(i + 1), { 'aria-keyshortcuts': String(i + 1), 'data-send': `${boxKey()}:${c.choice}` }, () => sendMore(c.choice))))
  )
}

export function renderNote(n: Note) {
  return h('div', { class: 'note', role: 'note' }, h('b', {}, t('note.label')), n.text, n.exportToPr ? t('note.export') : '', n.unconfirmed ? h('span', { class: 'unverified-why' }, t('check.unconfirmed')) : null)
}

// Typing (questions, notes, dismiss reasons) happens in the bar, outside Monaco, so the editor's own
// key handling never sees it.
/** The card's one comment box: a question or a note, the agent tells which. ⌘↵ leaves it for the agent
 *  (the finding stays the person's); ⇧⌘↵ hands the finding over (it moves to 에이전트 until a reply). */
function renderComment() {
  const ta = h('textarea', { rows: '2', 'aria-label': t('aria.comments'), placeholder: t('comment.placeholder'), 'data-autofocus': true, 'data-box': boxKey() })
  ta.value = draft
  ta.addEventListener('input', () => setDraft(ta.value))
  const k = (key: string) => h('kbd', {}, key)
  return h(
    'div',
    { class: 'compose in-card' },
    ta,
    h(
      'div',
      { class: 'reasons' },
      h('span', { class: 'spacer' }),
      button([t('action.cancel'), k('Esc')], { class: 'btn' }, cancel),
      button([t('comment.handOff'), k(keyLabel('⇧⌘↵'))], { class: 'btn', title: t('comment.handOffTitle'), 'data-send': `${boxKey()}:handoff` }, () => send(true)),
      button([t('comment.post'), k(keyLabel('⌘↵'))], { class: 'btn primary', title: t('comment.postTitle'), 'data-send': `${boxKey()}:post` }, () => send(false))
    )
  )
}
function renderDismiss() {
  if (mode.kind !== 'dismiss') return null
  const input = h('input', { type: 'text', 'aria-label': t('dismiss.noteAria'), placeholder: t('dismiss.notePlaceholder'), 'data-box': boxKey() })
  input.value = draft
  input.addEventListener('input', () => setDraft(input.value))
  return h('div', { class: 'compose' }, input)
}

function nextUncheckedFile(r: Review, unchecked: string[], after?: string) {
  if (unchecked.length <= 1) return unchecked[0]
  const remaining = new Set(unchecked)
  const ordered = filesShown(r)
  const at = ordered.findIndex((f) => f.path === after)
  // Rules that come late put files above the one being read: those are next, not last.
  const first = filesToReadFirst().find((path) => remaining.has(path))
  return first ?? (ordered.slice(at + 1).find((f) => remaining.has(f.path)) ?? ordered.find((f) => remaining.has(f.path)))?.path
}

export function renderBar() {
  const keys = (...a: Action[]) => a.map(keyOf).filter(Boolean).join('/')
  const k = (key: string) => h('kbd', {}, key)
  const p = review ? progress(review) : undefined
  const done = !!p && p.total > 0 && p.decided === p.total
  const left = p ? p.total - p.decided : 0
  const next = done && !blocked() ? keyLabel(t('cue.allDone')) : undefined
  const opened = currentLine?.file
  const unchecked = review && !currentId && opened && prefs.opened.includes(opened) ? finishSummary(review, new Set(prefs.opened)).unopenedFiles : []
  const nextUnchecked = review && nextUncheckedFile(review, unchecked, opened)
  const status = t('bar.status', { selected: selected.size, decided: p?.decided ?? 0, left })
  const picked = selected.size ? status.indexOf(' · ') : 0 // where what X picked ends: a narrow bar shows only that
  return h(
    'footer',
    { class: 'bar-wrap', 'data-anchor': 'bar' },
    renderDismiss(),
    h(
      'div',
      { class: 'bar' },
      h('span', { class: 'keys', 'data-anchor': 'bar.keys' }, ...(
        [[keys('nextFinding', 'previousFinding'), 'keys.finding'], [keys('nextFile', 'previousFile'), 'keys.file'], [keys('select'), 'keys.select'], ['Enter', 'keys.expand'], [keys('explain'), 'keys.explain'], [keys('comment'), 'keys.comment'], [keys('undo'), 'keys.undo']] as const
      ).filter(([key]) => key).flatMap(([key, label], i) => [i ? ' · ' : '', k(key), ` ${t(label)}`])),
      h('span', { class: `msg-line${!message ? ' next' : briefMessage ? ' passing' : ''}`, 'data-anchor': 'bar.message', 'data-say': next }, (typeof message === 'string' ? message : message()) || (mode.kind === 'none' && next)),
      h('span', { class: 'spacer' }),
      hub.startSign(),
      costButton(),
      nextUnchecked ? button(t('summary.nextUnchecked'), { class: 'btn sm', 'data-anchor': 'bar.nextUnchecked' }, () => {
        showFile(nextUnchecked)
        document.querySelector<HTMLElement>('[data-anchor="bar.nextUnchecked"], [data-anchor="bar.send"]')?.focus({ preventScroll: true })
      }) : null,
      h('span', { class: `st${picked ? ' picked' : ''}` }, status.slice(0, picked), h('span', {}, status.slice(picked))),
      sendButton(done)
    )
  )
}
function sendButton(done: boolean) {
  const same = blocked() === 'same' && !again()
  return button([sendLabel(t('finish')), h('kbd', {}, keyLabel('⌘↵'))], { class: `btn send${done && !same && !again() ? ' primary' : ''}`, 'aria-keyshortcuts': modEnter(), 'data-anchor': 'bar.send', disabled: same || handoffBusy() }, () => openMode({ kind: 'finish' }))
}
function startComment() {
  if (!currentId) return
  if (walk) closeWalk() // the box is in the card
  openMode({ kind: 'comment', id: currentId })
}

function uncheckedFiles(r: Review, paths: string[], jump: (path: string) => void) {
  const unopened = new Set(paths)
  const folders = new Map<string, ReviewFile[]>()
  for (const file of r.files) {
    if (!unopened.has(file.path)) continue
    const folder = file.path.slice(0, Math.max(0, file.path.lastIndexOf('/'))) || '.'
    const group = folders.get(folder)
    if (group) group.push(file)
    else folders.set(folder, [file])
  }
  const list = h('details', { open: !!document.querySelector('.summary details[open]') },
    h('summary', { 'data-anchor': 'finish.files' }, t('summary.showFiles', { n: paths.length })),
    h('div', { class: 'summary-files files' }, ...Array.from(folders, ([folder, group]) =>
      h('section', {},
        h('h3', { class: 'dir', title: folder }, folder),
        ...group.map((file) => {
          const { path } = file
          const counts = unread(file) || file.note === 'binary' ? undefined : lineCounts(file)
          return h('div', { class: 'frow' },
            button([
              h('span', { class: 't' }, path.slice(path.lastIndexOf('/') + 1)),
              h('span', { class: 'sp' }),
              counts ? h('span', { class: 'plus' }, `+${counts.plus}`) : null,
              counts ? h('span', { class: 'minus' }, `−${counts.minus}`) : null,
              h('span', { class: 'file-open', 'aria-hidden': 'true' }, '↗')
            ], { class: 'fname', title: path, 'data-anchor': `finish.file:${path}` }, () => jump(path))
          )
        })
      )
    ))
  )
  list.addEventListener('keydown', (e) => {
    if (!list.open || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const row = (e.target as HTMLElement).closest<HTMLButtonElement>('.fname')
    if (e.key === 'Enter' && row) {
      e.preventDefault()
      row.click()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const rows = [...list.querySelectorAll<HTMLButtonElement>('.fname')]
      const at = row ? rows.indexOf(row) : -1
      const next = rows[at + (e.key === 'ArrowDown' ? 1 : -1)]
      next?.focus({ preventScroll: true })
      next?.scrollIntoView({ block: 'nearest' })
    }
  })
  return list
}

export function renderSummary(r: Review) {
  const s = finishSummary(r, new Set(prefs.opened))
  const first = s.undecided ? orderFindings(r).find((f) => !f.decision && needsDecision(f)) : undefined
  const nextFile = nextUncheckedFile(r, s.unopenedFiles, currentLine?.file ?? current()?.file)
  const jumpFile = (path: string) => { cancel(); showFile(path) }
  const off = !!blocked() && !again()
  const handOff = button(sendLabel(t('summary.handOff')), {
    class: first ? 'btn send-review' : 'btn primary send-review',
    'data-autofocus': !first,
    'data-anchor': 'finish.send',
    disabled: off
  }, () => finish())
  const counts = [['accepted', s.accepted], ['dismissed', s.dismissed], ['comments', s.comments]] as const
  return h(
    'div',
    { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sum-title' },
    h(
      'div',
      { class: 'summary', tabindex: '-1' },
      h('h2', { id: 'sum-title' }, t('finish')),
      h('div', { class: 'summary-counts' },
        h('span', { class: 'summary-dot', 'aria-hidden': 'true' }),
        [...counts.map(([kind, n]) => `${t(`summary.${kind}`)} ${n}`),
          ...(s.acceptedWithSuggestion ? [t('summary.suggested', { n: s.acceptedWithSuggestion })] : [])].join(' · ')
      ),
      first || nextFile ? h('div', { class: 'summary-remaining' },
        first ? h('div', { class: 'summary-row' },
          `${t('summary.undecided')} ${s.undecided}`,
          button(t('summary.undecidedJump'), { class: 'btn primary', 'data-autofocus': true, 'data-anchor': 'finish.finding' }, () => { cancel(); focusFinding(first.id) })
        ) : null,
        nextFile ? h('div', { class: 'summary-row' },
          t('summary.unseen', { n: s.unopenedFiles.length }),
          button(t('summary.nextUnchecked'), { class: 'btn', 'data-autofocus': !first && off, 'data-anchor': 'finish.nextFile' }, () => jumpFile(nextFile))
        ) : null,
        nextFile ? uncheckedFiles(r, s.unopenedFiles, jumpFile) : null
      ) : null,
      renderHandoff(r),
      h('div', { class: 'actions' },
        button(t('action.cancel'), { class: 'link', 'data-anchor': 'finish.cancel' }, cancel),
        handOff
      )
    )
  )
}

// ---- keys ----
const reasonsOpen = () => mode.kind === 'dismiss'
/** Whether one of the keys that first go back (backToFinding), an action's or an option's number, does something on the finding. */
function acts(key: string, f = current()): boolean {
  if (!f) return false
  if (key === 'explain') return walkStops(f).length > 0
  // A fix waiting for its verdict shows only the fix buttons: a number would change the choice behind it.
  if (/\d/.test(key)) return !!f.options?.[Number(key) - 1] && needsDecision(f) && !fixPending(f)
  if (key !== 'dismiss' && fixPending(f)) return true
  return key !== 'fixAgain' && !f.options?.length && targets().length > 0
}
// One capturing listener on the frame, so these keys win over Monaco's bindings. Monaco's own input area
// (focused when the person clicks into code) is read-only and is not typing; its find box is.
export function bindKeys() {
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement
    // A held Enter presses a button once (the browser would press it again and again), in the Open PR form too.
    if (e.repeat && e.key === 'Enter' && t.closest('button, a, summary')) return e.preventDefault()
    if (!review || e.defaultPrevented) return
    /** What a held key does once: decisions, sends and toggles. Moves (J/K, N, the walkthrough's steps) and text repeat. */
    const once = (act: () => unknown) => void (e.repeat || act())
    const typing = t.matches('textarea, input') && !t.classList.contains('inputarea')
    const mod = e.metaKey || e.ctrlKey // any modifier: 1-9 stay off
    const plain = !mod && !e.altKey
    const digit = plain && /^[1-9]$/.test(e.key) ? e.key : undefined
    const action = actionOf(e)
    const isOne = (...of: Action[]) => !!action && of.includes(action)
    if (mode.kind !== 'finish' && inPopup(e)) {
      // Esc closes an open popover or menu from anywhere (a modal dialog has its own Esc).
      const openers = () => [...document.querySelectorAll<HTMLElement>('[aria-haspopup]')]
      const at = openers().findIndex((x) => x.getAttribute('aria-expanded') === 'true')
      if (e.key !== 'Escape' || at < 0 || document.querySelector('[aria-modal="true"]')) return
      openers()[at].click()
      openers()[at]?.focus()
      e.preventDefault()
      return e.stopPropagation()
    }
    if (typing && t.closest('.gh')) return
    // A list's own keys: arrows, Space and the letters that find an entry.
    if (plain && e.key !== 'Escape' && t.matches('select')) return
    // A cursor redraw can replace the focused reply button before the browser dispatches its click.
    if (!mod && !e.altKey && (e.key === 'Enter' || e.key === ' ')) {
      const replyButton = t.closest<HTMLButtonElement>('.walk .question-response button')
      if (replyButton) {
        e.preventDefault()
        e.stopPropagation()
        if (!replyButton.disabled) once(() => replyButton.click())
        return
      }
    }
    // A comment open over the code: moves close it on their way, the keys that decide first go back to the finding (backToFinding), and any
    // other review key only closes it, as what it acts on is hidden. Over a walkthrough they all only close it: that is still open behind.
    const goesBack = !walk && mode.kind !== 'more' && (typing || !!digit || isOne('accept', 'dismiss', 'explain', 'fixAgain'))
    if (!hub.wideEl.hidden && !goesBack && !document.querySelector('[aria-modal="true"]')) {
      if (typing ? mode.kind === 'dismiss' && e.key === 'Enter' : digit || (plain && e.key === 'Escape') || (modKey(e) && e.key === 'Enter' && (mode.kind === 'comment' || mode.kind === 'more'))
        || isOne('accept', 'dismiss', 'fixAgain', 'comment', 'select', 'undo', 'explain', 'viewed', 'layout', 'fileLayout', 'focusView', 'openFile', 'ask')) {
        once(() => (hub.closeWide(e.key === 'Escape'), render()))
        e.preventDefault()
        return e.stopPropagation()
      }
      if (plain && !typing && !action) return
    }
    // Space on a button presses it, as everywhere.
    if (e.key === ' ' && t.closest('button, a, summary, .walk [data-question][tabindex]')) return
    const kind = keyMode()
    if (walk?.answer && kind === 'none' && !typing && isOne('comment', 'undo', 'select', 'ask')) return
    if (walk && kind === 'none' && !typing && !mod && !e.altKey && (walk.answer?.trail ? ['Escape'] : [' ', 'ArrowRight', 'ArrowLeft', 'Escape']).includes(e.key)) {
      if (e.key === 'Escape') once(closeWalk)
      else walkStep(e.key === 'ArrowLeft' ? -1 : 1)
    } else if (e.key === 'Escape') {
      if (kind === 'none' && !selected.size) {
        const asking = document.querySelector<HTMLButtonElement>('.changed-behavior-box.asking [aria-expanded]')
        if (typing || !(asking ? (asking.click(), true) : closeBehavior())) return
      } else once(kind === 'none' ? clearSelected : cancel)
    } else if (modKey(e) && e.key === 'Enter') {
      if (kind === 'finish' && !t.closest('.summary')) return
      once(() => (kind === 'comment' ? send(e.shiftKey) : kind === 'more' ? sendMore() : kind !== 'finish' ? openFinish() : document.querySelector<HTMLButtonElement>('.summary .primary')?.click()))
    } else if (typing) {
      if (mode.kind === 'dismiss' && t.closest('.compose') && e.key === 'Enter' && !e.isComposing) once(() => backToFinding(reasonsOpen) ? document.querySelector<HTMLElement>('.bar-wrap .compose input')?.focus({ preventScroll: true }) : mode.kind === 'dismiss' && dismiss(mode.reason, draft))
      else if (mode.kind === 'more' && inBox(t) && e.key === 'Enter' && !e.isComposing && !e.shiftKey && !draft.trim() && !mode.example) once(sendMore)
      else if (mode.kind === 'more' && inBox(t) && /^[123]$/.test(e.key) && !draft && !mode.example) once(() => sendMore(CHOICES[Number(e.key) - 1].choice))
      else return
    } else if (!plain && !action) return
    else if (plain && mode.kind === 'dismiss' && /^[123]$/.test(e.key)) once(() => backToFinding(reasonsOpen) || dismiss(Number(e.key) - 1, draft))
    else if (plain && kind === 'more' && /^[123]$/.test(e.key)) once(() => sendMore(CHOICES[Number(e.key) - 1].choice))
    else if (mode.kind === 'finish') {
      if (e.key !== 'Enter' || !t.matches('.summary .primary')) return
      once(() => t.click())
    }
    else {
      const files = listTab() === 'files'
      const fix = !!current() && fixPending(current()!)
      const deciding = digit ?? (isOne('accept', 'dismiss', 'fixAgain') ? action : undefined)
      const goes = deciding ?? (!walk && action === 'explain' ? action : undefined)
      if (goes && !e.repeat && backToFinding((f) => acts(goes, f), !!digit || goes === 'fixAgain')) { /* the next press acts */ }
      // A folded file hides the finding these keys would decide: it opens first.
      // With findings picked, Dismiss and Accept act on those, but Accept on a fix that waits for its verdict acts on this one.
      else if (current() && deciding && !walk && !(selected.size && (action === 'dismiss' || (action === 'accept' && !fix))) && fileFolded(review!, current()!.file)) once(() => focusFinding(currentId))
      else if (digit && acts(digit)) once(() => choose(currentId!, current()!.options![Number(digit) - 1]))
      else if (action === 'nextFinding') files ? stepFile(1) : stepFinding(1)
      else if (action === 'previousFinding') files ? stepFile(-1) : stepFinding(-1)
      else if (action === 'viewed' && hub.active()) once(() => hub.toggleViewed(currentLine?.file ?? current()?.file ?? review!.files[0].path))
      else if (action === 'nextFile') stepFile(1)
      else if (action === 'previousFile') stepFile(-1)
      else if (action === 'accept' && fix) once(() => fixVerdict(currentId!, 'ok'))
      else if (action === 'fixAgain' && fix) once(() => fixVerdict(currentId!, 'reopened'))
      else if (action === 'nextNew') stepDelta()
      // A decide card is decided by picking an option, not by Accept or Dismiss.
      else if ((action === 'accept' || action === 'dismiss') && current()?.options?.length) return
      else if (action === 'accept') once(accept)
      else if (action === 'dismiss') once(() => targets().length && openMode({ kind: 'dismiss', ids: targets(), reason: 0 }))
      else if (action === 'comment') once(() => {
        const onLine = lineComment()
        if (onLine) return onLine()
        const f = current()
        if (f && hub.active() && walk) closeWalk()
        if (!f || !hub.composeFinding(f)) startComment()
      })
      else if (action === 'undo') once(undo)
      else if (action === 'select') {
        if (!currentId) return
        once(() => (selected.has(currentId!) ? selected.delete(currentId!) : selected.add(currentId!), render()))
      } else if (action === 'layout') once(() => toggleLayout(true))
      else if (action === 'fileLayout') once(toggleFileSplit)
      else if (action === 'openFile') once(openInOrca)
      else if (action === 'focusView') once(() => toggleFocus(true))
      else if (action === 'list') once(toggleList)
      else if (action === 'explain') once(() => (walk ? closeWalk() : currentId && openWalk(currentId)))
      else if (action === 'ask') once(() => (codeSel && selHere() ? codeSel.open() : requestMore()))
      // Here, before Monaco, which has keys of its own.
      else if (action === 'marks' || action === 'guide' || action === 'guideLevel') { if (!cursor?.key(action, e.repeat)) return }
      else return
    }
    e.preventDefault()
    e.stopPropagation()
  }, true)
}
