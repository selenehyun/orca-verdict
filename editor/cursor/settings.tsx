/** @jsxImportSource ../../vendor/react */
// The header's gear with its View settings menu, and the note beside it while the cursor runs on its rules alone. All are one element
// across renders (`el`), so an open menu keeps its focus and scroll.
import type { ComponentProps, ReactNode } from '../../vendor/react/react.js'
import { COLORS, type CursorColor, PALETTES } from '../../src/cursor/geometry'
import { type Level, levelLabel, LEVELS } from '../../src/cursor/screen'
import { type Action, ACTIONS, ariaKey, clause, keyOf, lostKeys, t, unreadKeys } from '../../src/i18n'
import { FEATURE_GUIDES } from '../../src/guide'
import type { GuideChoice } from '../guide'
import { appear, slideMark, unfolds } from '../appear'
import { h } from '../diff'
import { Icon } from '../icons'
import { drawSlot } from '../review-root'
import type { CursorHost } from './index'

type Settings = {
  host: Pick<CursorHost, 'view' | 'toggleLayout' | 'openKeys' | 'openEditor' | 'guideAvailable'>
  reopenGuide: CursorHost['reopenGuide']
  level(): Level
  setLevel(next: Level): void
  color(): CursorColor
  setColor(next: CursorColor): void
  /** Opens the window with a switch for each thing the cursor does. */
  details(): void
  /** Why the cursor has only its rules; nothing while its agent runs. */
  off(): string | undefined
}

export function viewSettings({ host, level, setLevel, color, setColor, reopenGuide, details, off }: Settings) {
  let shown = false
  let levelsShown = false
  let guidesShown = false
  const el = h('span', { class: 'ac-ctl' })
  const gear = () => el.querySelector<HTMLElement>('.ac-gear')!
  const place = () => {
    if (!shown) return
    const menu = el.querySelector<HTMLElement>('.ac-menu')!
    const { right, bottom } = gear().getBoundingClientRect()
    menu.style.left = `${Math.max(8, Math.min(right, innerWidth - 8) - menu.offsetWidth)}px`
    menu.style.top = `${Math.max(8, Math.min(bottom + 6, innerHeight - 8 - menu.offsetHeight))}px`
  }
  let marked: unknown[] = []
  let sliding: (Animation | undefined)[] = []
  let folds: ReturnType<typeof unfolds>
  /** What folds in the menu: the rows under it slide, and the menu's edge with them. */
  const fold = (id: string) => { folds = unfolds(el.querySelector<HTMLElement>('.ac-menu')!, `.${id}`, `[aria-controls="${id}"]`) }
  const draw = () => {
    const now = [host.view().layout, level()]
    // The mark goes to what was chosen, and on from there when it is drawn again on the way.
    const slides = ['.segmented', '.ac-levels'].map((group, i) => shown && (now[i] !== marked[i] || sliding[i]?.playState === 'running')
      ? slideMark(() => el.querySelector<HTMLElement>(`.ac-menu ${group} [aria-checked="true"]`), undefined, !i) : undefined)
    marked = now
    drawSlot(el, <Controls />)
    const started = slides.map((slide) => slide?.())
    sliding = started.map((x) => x?.motion)
    const folded = folds?.()
    folds = undefined
    place()
    folded?.()
    for (const x of started) x?.from()
  }
  const open = (on: boolean) => {
    shown = on
    draw()
    if (on) appear(el.querySelector('.ac-menu')!)
    ;(on ? el.querySelector<HTMLElement>('.ac-menu [aria-checked="true"]') : gear())?.focus({ preventScroll: true })
  }
  addEventListener('resize', place)
  document.addEventListener('pointerdown', (e) => {
    if (!shown || el.contains(e.target as Node)) return
    open(false)
    // The press itself then moves the focus: back to the gear unless it went to a control.
    setTimeout(() => document.activeElement === document.body && gear().focus())
  }, true)

  function Controls() {
    const why = off()
    const levelTitle = t('level.title', { level: levelLabel(level()) })
    return (
      <>
        <span className="ac-notice" hidden={why === undefined} title={why === undefined ? '' : t('cursor.rulesOnlyTitle', { reason: clause(why) })}>{why === undefined ? '' : t('cursor.rulesOnly')}</span>
        <button type="button" className="btn ac-gear" data-anchor="header.settings" aria-haspopup="dialog" aria-expanded={shown} title={t('view.settings')} aria-label={t('view.settings')} onClick={() => open(!shown)}>
          {/* Lucide's settings icon (ISC), the one Orca shows. */}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
        <div className="ac-menu" role="dialog" tabIndex={-1} aria-label={t('view.settings')} hidden={!shown}>
          <Row label={t('aria.changes')} a="layout">
            <Radios className="segmented" label={t('aria.changes')} keys={ariaKey('layout')} values={['unified', 'split']} chosen={() => host.view().layout} choose={host.toggleLayout} item={(m) => ({ className: 'seg', children: t(`diff.${m}`) })} />
          </Row>
          <button type="button" className="ac-row" data-anchor="editorSet.open" onClick={() => { open(false); host.openEditor() }}><span>{t('editorSet.open')}</span></button>
          <hr />
          <Row label={t('level.label')} a="guideLevel">
            <button type="button" className="btn" aria-controls="ac-levels" aria-keyshortcuts={ariaKey('guideLevel')} aria-expanded={levelsShown} title={levelTitle} aria-label={levelTitle} onClick={() => { fold('ac-levels'); levelsShown = !levelsShown; draw() }}>{levelLabel(level())}<Icon name="down" size={14} /></button>
          </Row>
          <Radios className="ac-levels" id="ac-levels" hidden={!levelsShown} label={t('level.label')} values={LEVELS} chosen={level} choose={setLevel} item={(l) => ({ children: <><span>{levelLabel(l)}</span><small>{t(`level.help.${l}`)}</small></> })} />
          <button type="button" className="ac-row" data-anchor="cursorSet.open" onClick={() => { open(false); details() }}><span>{t('cursorSet.open')}</span></button>
          <Row label={t('color.title')}>
            <Radios className="ac-swatches" label={t('color.title')} values={COLORS} chosen={color} choose={setColor} item={(c) => ({ title: t(`color.${c}`), 'aria-label': t(`color.${c}`), style: { background: c === 'accent' ? 'var(--orca-primary, #a78bfa)' : PALETTES[c].fill } })} />
          </Row>
          <hr />
          <GuideMenu shown={guidesShown} toggle={() => { fold('ac-guides'); guidesShown = !guidesShown; draw() }}
            available={(id) => shown && host.guideAvailable(id)} choose={(id) => {
              open(false)
              reopenGuide(id, () => gear().focus({ preventScroll: true }))
            }} />
          <button type="button" className="ac-row" data-anchor="keys.open" onClick={() => { open(false); host.openKeys() }}><span>{t('keys.open')}</span></button>
          {lostKeys().map(({ action, key, to }) => <small key={action} className="ac-keys">{t('keys.taken', { action: t(ACTIONS[action][1]), key, other: t(ACTIONS[to][1]) })}</small>)}
          {unreadKeys().map((u) => <small key={`unread ${u.id}`} className="ac-keys">{t('keys.unread', u)}</small>)}
        </div>
      </>
    )
  }
  draw()
  return { el, draw, place, open, isOpen: () => shown }
}

const GUIDES: readonly GuideChoice[] = ['first', 'map', ...FEATURE_GUIDES]
export function GuideMenu({ shown, toggle, available, choose }: {
  shown: boolean; toggle(): void; available(id: GuideChoice): boolean; choose(id: GuideChoice): void
}) {
  const label = t('guideMenu.label'), count = t('guideMenu.count', { n: GUIDES.length })
  return (
    <>
      <Row label={label} a="guide">
        <button type="button" className="btn" aria-controls="ac-guides" aria-expanded={shown}
          aria-label={`${label} · ${count}`} onClick={toggle}>{count}<Icon name="down" size={14} /></button>
      </Row>
      <div className="ac-guides" id="ac-guides" hidden={!shown}>
        {shown && GUIDES.map((id) => {
          const enabled = available(id)
          return <button key={id} type="button" className="ac-row" data-anchor={`guide.replay.${id}`}
            aria-keyshortcuts={id === 'first' ? ariaKey('guide') : undefined} disabled={!enabled} onClick={() => choose(id)}>
            <span>{t(`guideMenu.${id}`)}</span>{!enabled && <small>{t(id === 'definition' ? 'guideMenu.noDefinition' : 'guideMenu.missing')}</small>}
          </button>
        })}
      </div>
    </>
  )
}

export const Kbd = ({ a }: { a: Action }) => keyOf(a) && <kbd aria-hidden="true">{keyOf(a)}</kbd>
export const Row = ({ label, a, children }: { label: string; a?: Action; children: ReactNode }) => <div className="ac-row"><span>{label}{a && <Kbd a={a} />}</span>{children}</div>

/** One choice of several: Tab reaches the chosen one, the arrows, Home and End move the choice. */
/** Goes to another choice of the radio group that has the keyboard. A window calls it itself, as no element in it hears a key (window.tsx). */
export function moveRadio(e: { key: string; target: EventTarget | null; preventDefault(): void }) {
  const at = e.target as HTMLElement
  const step = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0
  if (at.role !== 'radio' || (!step && e.key !== 'Home' && e.key !== 'End')) return false
  e.preventDefault()
  const items = [...at.parentElement!.children] as HTMLElement[]
  const next = step ? items.at((items.indexOf(at) + step) % items.length)! : items.at(e.key === 'Home' ? 0 : -1)!
  next.focus()
  next.click()
  return true
}
export function Radios<T extends string>({ className, id, hidden, label, about, keys, values, chosen, choose, item }: {
  className: string; id?: string; hidden?: boolean; label: string; /** The id of its description. */ about?: string; keys?: string
  values: readonly T[]; chosen(): T; choose(v: T): void; item(v: T): ComponentProps<'button'>
}) {
  return (
    <div role="radiogroup" className={className} id={id} hidden={hidden} aria-label={label} aria-describedby={about} aria-keyshortcuts={keys} onKeyDown={moveRadio}>
      {values.map((v) => <button key={v} type="button" {...item(v)} role="radio" aria-checked={v === chosen()} tabIndex={v === chosen() ? 0 : -1} onClick={() => v !== chosen() && choose(v)} />)}
    </div>
  )
}
