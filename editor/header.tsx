/** @jsxImportSource ../vendor/react */
// The header: the PR, the agent session, the review skills, the progress and the checks. render() draws it (showHeader) from the state as
// it is then. The menus of the agent and of the way to merge are their own elements on the page (github.ts); the gear is the cursor's.
import { useState } from '../vendor/react/react.js'
import { MCP_NAME } from '../src/build.mjs'
import { keyLabel, modEnter } from '../src/cursor/geometry'
import { progress } from '../src/decisions'
import { panelTurns, waitingCount } from '../src/panel-model'
import type { CheckStatus, Review } from '../src/format'
import { ariaKey, t, text as textOf, withKey } from '../src/i18n'
import { appear, fills } from './appear'
import { againBusy, lastHandoff, requestAgain, offersAgain, sentState } from './cards'
import { FailNote, StateChip } from './controls'
import { agentMark, openExternal } from './github'
import { Icon } from './icons'
import { DraftRow, LookSpin } from './invite'
import { cursor, hub, openMode, skills, slots, toggleList } from './main'
import { StackHeader } from './stack'
import { Btn, BusyBtn } from './ui'
import { checksPill, waitingHere } from './walk'
import { drawSlot } from './review-root'

let made = 0
/** With new elements each time (the key), as showBar. What asks for more is asked here, not while React draws. */
export function showHeader(r: Review, folded: boolean) {
  const parts = { gh: hub.header(), session: hub.sessionChip(), menu: skills.button(), chips: skills.chips(), checks: checksPill(r), gear: cursor?.controls() }
  const popover = () => slots.top.querySelector<HTMLElement>('.skills-pop, .checks-pop')
  const old = popover(), was = old?.className, at = old?.scrollTop ?? 0
  // An open skills list keeps its box while its rows change, so Run stays under the pointer.
  const rows = old?.querySelector('.skills-rows[style], .skills-list:has(li)')
  const kept = rows && { width: getComputedStyle(old!).width, height: getComputedStyle(rows).height, scroll: old!.querySelector('.skills-list')!.scrollTop }
  const fill = fills(() => slots.top.querySelector<HTMLElement>('.meter span'))
  drawSlot(slots.top, <Header key={++made} r={r} folded={folded} {...parts} />)
  fill()
  const now = popover()
  placeChecks()
  const rowsNow = now?.querySelector<HTMLElement>('.skills-rows')
  if (kept && rowsNow) {
    now!.style.width = kept.width
    rowsNow.style.height = kept.height
    rowsNow.querySelector('.skills-list')!.scrollTop = kept.scroll
  }
  if (now && now.className !== was) appear(now)
  else if (now) now.scrollTop = at
}
/** Under its button and in the window, wherever the header wrapped. */
function placeChecks() {
  const pop = slots.top.querySelector<HTMLElement>('.checks-pop')
  if (!pop) return
  const { right, bottom } = slots.top.querySelector('.checks')!.getBoundingClientRect()
  pop.style.left = `${Math.max(12, Math.min(right, innerWidth - 12) - pop.offsetWidth)}px`
  pop.style.top = `${bottom + 2}px`
  pop.style.maxHeight = `${innerHeight - bottom - 10}px`
}
addEventListener('resize', placeChecks)
export const clearHeader = () => drawSlot(slots.top, null)

type Shown<T> = NonNullable<T>
type Parts = {
  r: Review; folded: boolean; gh: ReturnType<typeof hub.header>; session: ReturnType<typeof hub.sessionChip>
  menu: ReturnType<typeof skills.button>; chips: ReturnType<typeof skills.chips>; checks: ReturnType<typeof checksPill>; gear?: HTMLElement
}
function Header({ r, folded, gh, session, menu, chips, checks, gear }: Parts) {
  const p = progress(r)
  const waiting = waitingCount(r, panelTurns(r, lastHandoff(r), waitingHere))
  const waitingText = waiting ? t('progress.waiting', { n: waiting }) : ''
  const decided = p.decided ? t('progress.decided', { decided: p.decided, total: p.total }) : ''
  const blocking = p.blockingLeft ? t('progress.left', { label: p.mustLabel, n: p.blockingLeft }) : ''
  const text = [decided, blocking, waitingText].filter(Boolean).join(' · ')
  const listLabel = folded ? t('list.expand') : t('list.collapse')
  const { sent, pill, done: roundDone } = sentState(r)
  const done = p.total > 0 && p.decided === p.total
  return (
    // The gear is one element, never drawn again: it goes before the meter.
    <header className="top" data-anchor="header" ref={(el) => void (el && gear && el.insertBefore(gear, el.lastChild))}>
      <button type="button" className="icon-btn" data-anchor="header.list" aria-label={listLabel} title={withKey(listLabel, 'list')} aria-keyshortcuts={ariaKey('list')} aria-expanded={!folded} onClick={toggleList}><Icon name="list" /></button>
      <div className="top-title">
        <h1 title={r.summary || r.title} data-anchor="header.title">{r.title}</h1>
        {text && <span className="review-numbers" title={text} data-say="" data-anchor={sent || done ? undefined : 'header.status'}>
          {decided && <span className="decided">{decided}</span>}
          {blocking && <span className="blocking">{blocking}</span>}
          {waitingText && <span className="waiting">{waitingText}</span>}
        </span>}
      </div>
      {gh && <Pr {...gh} />}
      {session && <Session {...session} />}
      {menu && <SkillsMenu {...menu} />}
      {chips && <Chips {...chips} />}
      {(againBusy || roundDone) && <button type="button" className="btn cta" title={t(againBusy ? 'again.busyHow' : 'again.offerHow')} disabled={againBusy || !offersAgain(r)} data-anchor="header.again" onClick={() => requestAgain(r)}>{againBusy ? t('again.busy') : t('again.offer')}</button>}
      <Progress sent={sent} done={!!p.total && p.decided === p.total} />
      {checks && <Checks {...checks} />}
      {pill && <span className="st" aria-label={t('header.status', { status: pill })}><span className="dot" style={{ background: 'var(--add)' }} aria-hidden="true" />{pill}</span>}
      <div className="meter" role={p.total ? 'progressbar' : undefined} aria-label={p.total ? t('meter.aria') : undefined} aria-valuemin={p.total ? 0 : undefined} aria-valuemax={p.total || undefined} aria-valuenow={p.total ? p.decided : undefined}>{p.total > 0 && <span style={{ width: `${(100 * p.decided) / p.total}%` }} />}</div>
    </header>
  )
}

/** How far the decisions are, the way to finish, or who has them and how many changed since. */
function Progress({ sent, done }: { sent: ReturnType<typeof sentState>['sent']; done: boolean }) {
  if (sent?.changed || (!sent && done))
    return <button type="button" className="btn primary cta" aria-keyshortcuts={modEnter()} data-anchor="header.status" onClick={() => openMode({ kind: 'finish' })}>{sent ? t('handoff.resend', { n: sent.changed }) : t('finish')}<kbd>{keyLabel('⌘↵')}</kbd></button>
  return sent?.text ? <span className="progress" data-say="" data-anchor="header.status">{sent.text}</span> : null
}

/** Octicons link-external-16 (MIT). The host only opens the default browser (shell.openExternal); it has no built-in-browser call. */
export const ExtIcon = () => <span className="ic" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z" /></svg></span>
const Chevron = () => <Icon name="down" size={14} />

function Pr(gh: Shown<Parts['gh']>) {
  if (gh.wait !== undefined) return <span className="gh-pr muted" data-say="">{gh.wait}</span>
  const { pr, openPrPage, merging, stack, stackPreview, openStackPr, busy, count, changing, submit, refreshing, refresh } = gh
  // With no merge button to say it, the reason is read with this one, which then gets the focus.
  const alone = merging?.note && !merging.method
  return (
    <div className="gh-pr" data-anchor="header.github">
      <Btn className="link" data-anchor="btn.ghPr" aria-label={t('gh.openInBrowser', { n: pr.number })} title={pr.url} aria-describedby={alone ? 'gh-merge-why' : undefined} onClick={openPrPage}>{`#${pr.number}`}<ExtIcon /></Btn>
      <StateChip pr={pr} />
      {stack && <StackHeader stack={stack} current={pr.number} open={openStackPr} />}
      {changing && <BusyBtn className="link" title={t('gh.changePrTitle')} busy={changing.busy} onClick={changing.press}>{t('gh.changePr')}</BusyBtn>}
      {pr.reviewDecision && <span className="gh-decision">{t(`gh.decision.${pr.reviewDecision as 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED'}`)}</span>}
      <Btn className={merging?.main ? 'btn' : 'btn primary cta'} data-anchor="btn.ghSubmit" disabled={busy} onClick={submit}>{count ? t('gh.pendingSubmit', { n: count }) : t('gh.submit')}</Btn>
      {stackPreview ? <span className="stack-offer-wrap">
        {merging && <Merge {...merging} openPrPage={openPrPage} />}
        <Btn className="link stack-offer" data-anchor="stack.offer" aria-haspopup="dialog" onClick={stackPreview}><Icon name="pullRequest" size={14} />{t('gh.stack.preview')}</Btn>
      </span> : merging && <Merge {...merging} openPrPage={openPrPage} />}
      <BusyBtn className="icon-btn" data-anchor="btn.ghRefresh" aria-label={t('gh.refresh')} title={t('gh.refresh')} disabled={busy} busy={refreshing} onClick={refresh}>{!refreshing && <Icon name="refresh" />}</BusyBtn>
    </div>
  )
}
export type Merging = Shown<Extract<Parts['gh'], { pr: unknown }>['merging']>
export function Merge({ note, role, queue, method, off, menuOpen, merge, pick, openPrPage }: Merging & { openPrPage: () => void }) {
  if (queue) return <Btn className="btn primary cta" data-anchor="btn.ghMerge" onClick={openPrPage}>{t('gh.merge.queue')}<ExtIcon /></Btn>
  // aria-disabled, not disabled: the focus can reach it, and the reason is read with it.
  const main = method && <Btn className="btn primary cta" data-anchor="btn.ghMerge" aria-haspopup="dialog" aria-disabled={off || undefined} aria-describedby={note ? 'gh-merge-why' : undefined} onClick={merge}>{t(`gh.merge.${method}`)}</Btn>
  return (
    <span className="gh-merge-line">
      {pick ? <span className="btn-group">{main}<Btn className="btn primary icon gh-merge-toggle" data-anchor="btn.ghMergeMenu" aria-label={t('gh.merge.choose')} title={t('gh.merge.choose')} aria-haspopup="menu" aria-expanded={menuOpen} disabled={off} onClick={(e) => pick(e.currentTarget)}><Chevron /></Btn></span> : main}
      {note && <span className="gh-merge-why" id="gh-merge-why" role={role}>{note}</span>}
    </span>
  )
}

function AgentIcon({ agent }: { agent: string }) {
  const mark = agentMark(agent)
  if (!mark) return <span className="agent-picker-mark neutral" aria-hidden="true">?</span>
  return mark.theme ? <span className="agent-picker-mark monochrome" aria-hidden="true" style={{ maskImage: `url("${mark.url}")` }} /> : <img className="agent-picker-mark" aria-hidden="true" src={mark.url} alt="" width={16} height={16} />
}
function Session({ icon, dot, label, chosen, effort, title, opening, open, needs, problem, note, picking, pick, drawn }: Shown<Parts['session']>) {
  const go = (press: () => void) => () => { if (!needs?.refuses()) press() }
  return (
    <div className="agent-picker-control btn-group">
      <BusyBtn className="btn agent-chip" title={title} data-anchor="header.agent" busy={opening} {...needs?.look} onClick={go(open)}>
        {icon !== undefined && <AgentIcon agent={icon} />}
        {dot !== undefined && <span className={`agent-dot ${dot}`} aria-hidden="true" />}
        <span className="agent-chip-label" data-say={opening && dot === undefined ? label : undefined}>{label}{chosen}</span>
        {effort && <span className="agent-chip-effort">{effort}</span>}
      </BusyBtn>
      <Btn ref={drawn} className="btn icon agent-picker-toggle" aria-label={t('agent.choose')} title={t('agent.choose')} aria-haspopup="dialog" aria-expanded={picking} {...needs?.look}
        onClick={(e) => { const at = e.currentTarget; go(() => pick(at))() }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.repeat) (e.preventDefault(), e.currentTarget.click()) }}><Chevron /></Btn>
      {problem && <span className="agent-picker-error" data-say="" title={problem}>{problem}</span>}
      {note && <span className="agent-picker-error note" data-say="" title={note}>{note}</span>}
    </div>
  )
}

const SkillsMenu = ({ open, running, unread, step, press }: Shown<Parts['menu']>) => (
  <span className="skills-wrap">
    <Btn className="btn skills-btn" aria-haspopup="dialog" aria-expanded={!!open} aria-description={unread ? t('skills.draftReady') : step} data-say={step} title={t('skills.title')} onClick={press}>
      <span className="skills-indicator" aria-hidden="true">{running && <LookSpin />}</span>
      {t('skills.button')}<Chevron />
      <span className="skills-indicator" aria-hidden="true">{unread && <span className="skills-unread" />}</span>
    </Btn>
    {open && <SkillsPopover {...open} />}
  </span>
)
type Popover = Shown<Shown<Parts['menu']>['open']>
const Spin = () => <span className="spin" aria-hidden="true" />
function SkillsPopover(p: Popover) {
  const { list, refreshing, refresh, pending, failed, session, openFailed, opening, openAgent, needs } = p
  return (
    // The review's own keys (A, D, J, ...) stay out of it.
    <div className="skills-pop" role="dialog" tabIndex={-1} aria-label={t('skills.aria')} onKeyDown={(e) => e.stopPropagation()}>
      <div className="skills-head"><b>{t('skills.button')}</b>{refreshing ? <span className="hint" data-say={t('skills.refreshing')}><Spin />{' '}{t('skills.refreshing')}</span> : <Btn className="link" onClick={refresh}>{t('skills.refresh')}</Btn>}</div>
      {list ? <SkillList {...p} list={list} /> : (
        <>
          {pending ? <p className="hint" data-say={t('skills.loading')}><Spin />{' '}{t('skills.loading')}</p> : failed && <p className="hint" role="alert">{failed}</p>}
          {session && <p className="hint">{t('skills.mcpHelp', { server: MCP_NAME })}</p>}
          {/* Nothing to list and nothing on its way (no workspace for the background call): open the agent. */}
          {!session && !pending && (
            <>
              <p className="hint">{t('skills.noSession')}</p>
              <div className="skills-foot">
                {openFailed && <span className="hint fail-note" role="alert">{textOf(openFailed)}</span>}<span className="spacer" />
                <BusyBtn className="btn sm primary" busy={opening} {...needs?.look} onClick={() => { if (!needs?.refuses()) openAgent() }}>{t(openFailed ? 'action.retry' : 'agent.open')}</BusyBtn>
              </div>
            </>
          )}
        </>
      )}
      <DraftRow id="skills-md" />
    </div>
  )
}
function SkillList({ list, session, running, sending, needs, run, runKey, presses, ticked, tick }: Popover & { list: Shown<Popover['list']> }) {
  const [, count] = useState(0)
  const n = list.filter((x) => ticked(x.name)).length
  return (
    <>
      <div className="skills-rows">
        {!list.length && <p className="hint">{t('skills.empty')}</p>}
        <ul className="skills-list">
          {list.map((sk) => (
            <li key={sk.name}><label>
              <input type="checkbox" defaultChecked={ticked(sk.name)} onChange={(e) => { tick(sk.name, e.currentTarget.checked); count((x) => x + 1) }} />
              {/* A user-only skill: Verdict types /name into the session, as the person would. */}
              <span className="skills-name">{sk.name}{sk.userOnly && <span className="skills-typed" title={t('skills.typedTitle')} aria-label={t('skills.typedTitle')}>{t('skills.typed')}</span>}</span>
              {sk.description && <span className="skills-desc">{sk.description}</span>}
            </label></li>
          ))}
        </ul>
      </div>
      <div className="skills-foot">
        {running ? <span className="hint">{t('skills.running')}</span> : !session && <span className="hint">{t('skills.opensAgent')}</span>}
        <span className="spacer" />
        <FailNote p={presses} of={runKey} retry={run} />
        <BusyBtn className="btn sm primary" title={running ? t('skills.running') : undefined} busy={sending} disabled={!n || running} {...needs?.look} onClick={() => { if (!needs?.refuses()) run() }}><span>{t('skills.run', { n })}</span></BusyBtn>
      </div>
    </>
  )
}
const Chips = ({ say, shows, note, queued, cancel, presses, terminal }: Shown<Parts['chips']>) => (
  <span className="skill-chips" role="group" aria-label={t('skills.chipsAria')} data-say={say}>
    {shows.map((c, i) => (
      <Btn key={i} className={`skill-chip ${c.status}`} aria-pressed={c.pressed} title={c.title} onClick={c.press}>{c.icon === undefined ? <Spin /> : <span className="ic" aria-hidden="true">{c.icon}</span>}{c.text}</Btn>
    ))}
    {note !== undefined && <span className="hint" data-say="">{note}</span>}
    {queued && <BusyBtn className="btn sm" busy={presses.busy('cancel')} onClick={cancel}>{t('skills.cancel')}</BusyBtn>}
    {terminal && <Btn className="btn sm" onClick={terminal}>{t('handoff.showTerminal')}</Btn>}
    {queued && <FailNote p={presses} of="cancel" retry={cancel} />}
  </span>
)

const CHECK_GLYPH: Record<CheckStatus, string> = { pass: '✓', fail: '✕', pending: '◌', skipped: '–' }
const Checks = ({ state, label, open, toggle, groups, noGh }: Shown<Parts['checks']>) => (
  <span className="checks-wrap" data-anchor="header.checks">
    <button type="button" className={`btn checks ${state}`} aria-expanded={open} aria-haspopup="dialog" title={t('checks.aria')} onClick={toggle}><span className={`cdot ${state}`} aria-hidden="true" />{label}</button>
    {open && (
      <div className="checks-pop" role="dialog" tabIndex={-1} aria-label={t('checks.aria')}>
        <div className="cost-head"><b>{label}</b><button type="button" className="link" onClick={toggle}>{t('action.close')}</button></div>
        {groups.map(({ title, items }) => (
          <div key={title} className="ck-group">
            <div className="ck-title">{title}</div>
            <ul>
              {items.map((c, i) => (
                <li key={i} className={`ck ${c.status}`}>
                  <span className="g" aria-hidden="true">{CHECK_GLYPH[c.status]}</span>
                  {c.url ? <Btn className="link inline" title={c.url} onClick={() => void openExternal(c.url!)}>{c.name}</Btn> : <span>{c.name}</span>}
                  <span className="st">{t(`checks.st.${c.status}`)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {noGh && <p className="hint">{t('checks.noGh')}</p>}
      </div>
    )}
  </span>
)
