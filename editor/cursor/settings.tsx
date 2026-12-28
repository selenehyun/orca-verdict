/** @jsxImportSource ../../vendor/react */
// The header's gear with its View settings menu, and the note beside it while the cursor runs on its rules alone. All are one element
// across renders (`el`), so an open menu keeps its focus and scroll.
import type { ComponentProps, ReactNode } from '../../vendor/react/react.js'
import { createRoot, flushSync } from '../../vendor/react/react-dom.js'
import { COLORS, type CursorColor, PALETTES } from '../../src/cursor/geometry'
import { type Level, levelLabel, LEVELS } from '../../src/cursor/screen'
import { type Action, ACTIONS, ariaKey, clause, keyOf, lostKeys, t, unreadKeys } from '../../src/i18n'
import { appear } from '../appear'
import { h } from '../diff'
import { Icon } from '../icons'
import { type CursorHost, FORMS, MARKS } from './index'

type Settings = {
  host: Pick<CursorHost, 'view' | 'toggleLayout' | 'toggleFocus' | 'setForms' | 'toggleNotes' | 'setMarks' | 'openKeys'>
  level(): Level
  setLevel(next: Level): void
  color(): CursorColor
  setColor(next: CursorColor): void
  /** Starts the guide again. */
  guide(): void
  /** Opens the window with a switch for each thing the cursor does. */
  details(): void
  /** Why the cursor has only its rules; nothing while its agent runs. */
  off(): string | undefined
}

export function viewSettings({ host, level, setLevel, color, setColor, guide, details, off }: Settings) {
  let shown = false
  let levelsShown = false
  const el = h('span', { class: 'ac-ctl' })
  const root = createRoot(el)
  const gear = () => el.querySelector<HTMLElement>('.ac-gear')!
  const place = () => {
    if (!shown) return
    const menu = el.querySelector<HTMLElement>('.ac-menu')!
    const { right, bottom } = gear().getBoundingClientRect()
    menu.style.left = `${Math.max(8, Math.min(right, innerWidth - 8) - menu.offsetWidth)}px`
    menu.style.top = `${Math.max(8, Math.min(bottom + 6, innerHeight - 8 - menu.offsetHeight))}px`
  }
  const draw = () => {
    flushSync(() => root.render(<Controls />))
    place()
  }
  const open = (on: boolean) => {
    shown = on
    draw()
    if (on) appear(el.querySelector('.ac-menu')!)
    ;(on ? el.querySelector<HTMLElement>('.ac-menu [aria-checked="true"]') : gear())?.focus()
  }
  addEventListener('resize', place)
  document.addEventListener('pointerdown', (e) => {
    if (!shown || el.contains(e.target as Node)) return
    open(false)
    // The press itself then moves the focus: back to the gear unless it went to a control.
    setTimeout(() => document.activeElement === document.body && gear().focus())
  }, true)

  const Kbd = ({ a }: { a: Action }) => keyOf(a) && <kbd aria-hidden="true">{keyOf(a)}</kbd>
  const Row = ({ label, a, help, children }: { label: string; a?: Action; help?: string; children: ReactNode }) => <div className="ac-row"><span>{label}{a && <Kbd a={a} />}{help && <small>{help}</small>}</span>{children}</div>
  function Controls() {
    const why = off()
    const { focus, notes } = host.view()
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
          <button type="button" className="ac-row" role="switch" aria-label={t('focus.label')} aria-describedby="ac-focus-help" aria-keyshortcuts={ariaKey('focusView')} aria-checked={focus} onClick={() => host.toggleFocus()}>
            <span>{t('focus.label')}<Kbd a="focusView" /><small id="ac-focus-help">{t('focus.title')}</small></span><i />
          </button>
          <Row label={t('forms.label')} help={t('forms.help')}>
            <Radios className="segmented" label={t('forms.label')} title={t('forms.help')} values={FORMS} chosen={() => host.view().forms} choose={host.setForms} item={(m) => ({ className: 'seg', 'data-anchor': `settings.forms.${m}`, children: t(`forms.${m}`) })} />
          </Row>
          <button type="button" className="ac-row" role="switch" data-anchor="settings.notes" aria-label={t('history.note')} aria-describedby="ac-note-help" aria-checked={notes} onClick={() => host.toggleNotes()}>
            <span>{t('history.note')}<small id="ac-note-help">{t('history.noteHelp')}</small></span><i />
          </button>
          <Row label={t('selectionMarks.title')} a="marks">
            <Radios className="segmented" label={t('selectionMarks.title')} title={t('selectionMarks.tooltip')} keys={ariaKey('marks')} values={MARKS} chosen={() => host.view().marks} choose={host.setMarks} item={(m) => ({ className: 'seg', children: t(`selectionMarks.${m}`) })} />
          </Row>
          <hr />
          <Row label={t('level.label')} a="guideLevel">
            <button type="button" className="btn" aria-controls="ac-levels" aria-keyshortcuts={ariaKey('guideLevel')} aria-expanded={levelsShown} title={levelTitle} aria-label={levelTitle} onClick={() => { levelsShown = !levelsShown; draw() }}>{levelLabel(level())}<Icon name="down" size={14} /></button>
          </Row>
          <Radios className="ac-levels" id="ac-levels" hidden={!levelsShown} label={t('level.label')} values={LEVELS} chosen={level} choose={setLevel} item={(l) => ({ children: <><span>{levelLabel(l)}</span><small>{t(`level.help.${l}`)}</small></> })} />
          <button type="button" className="ac-row" data-anchor="cursorSet.open" onClick={() => { open(false); details() }}><span>{t('cursorSet.open')}</span></button>
          <Row label={t('color.title')}>
            <Radios className="ac-swatches" label={t('color.title')} values={COLORS} chosen={color} choose={setColor} item={(c) => ({ title: t(`color.${c}`), 'aria-label': t(`color.${c}`), style: { background: c === 'accent' ? 'var(--orca-primary, #a78bfa)' : PALETTES[c].fill } })} />
          </Row>
          <hr />
          <button type="button" className="ac-row" aria-keyshortcuts={ariaKey('guide')} onClick={guide}><span>{t('help.again')}</span><Kbd a="guide" /></button>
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

/** One choice of several: Tab reaches the chosen one, the arrows, Home and End move the choice. */
export function Radios<T extends string>({ className, id, hidden, label, title, keys, values, chosen, choose, item }: {
  className: string; id?: string; hidden?: boolean; label: string; title?: string; keys?: string
  values: readonly T[]; chosen(): T; choose(v: T): void; item(v: T): ComponentProps<'button'>
}) {
  return (
    <div role="radiogroup" className={className} id={id} hidden={hidden} title={title} aria-label={label} aria-keyshortcuts={keys} onKeyDown={(e) => {
      const step = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0
      if (!step && e.key !== 'Home' && e.key !== 'End') return
      e.preventDefault()
      const items = [...e.currentTarget.children] as HTMLElement[]
      const next = step ? items.at((items.indexOf(e.target as HTMLElement) + step) % items.length)! : items.at(e.key === 'Home' ? 0 : -1)!
      next.focus()
      next.click()
    }}>
      {values.map((v) => <button key={v} type="button" {...item(v)} role="radio" aria-checked={v === chosen()} tabIndex={v === chosen() ? 0 : -1} onClick={() => v !== chosen() && choose(v)} />)}
    </div>
  )
}
