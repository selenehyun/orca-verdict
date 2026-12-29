/** @jsxImportSource ../vendor/react */
// The shortcuts window: every action with its key. Press a row's key, then the new one: it is saved to the action's own setting.
// Recording and the rows follow Orca's src/renderer/src/components/settings/ShortcutRecorderButton.tsx and ShortcutCommandBlock.tsx
// at commit 17667304. MIT, Copyright (c) 2026 Lovecast Inc.; the full notice is in vendor/orca-agent-icons/LICENSE.
import { type Action, ACTIONS, ariaKey, isChanged, keyOf, locale, lostKeys, recordKey, settingOf, t, unreadKeys } from '../src/i18n'
import { keyLabel } from '../src/cursor/geometry'
import { Fragment, useLayoutEffect, useRef, useState } from '../vendor/react/react.js'
import { Icon } from './icons'
import { saveKeys } from './main'
import { drawWindow as update, isEsc, openWindow, Window } from './window'

const GROUPS = ['move', 'decide', 'understand', 'view'] as const
const GROUP: Record<Action, (typeof GROUPS)[number]> = {
  nextFinding: 'move', previousFinding: 'move', nextFile: 'move', previousFile: 'move', nextNew: 'move',
  accept: 'decide', dismiss: 'decide', comment: 'decide', undo: 'decide', fixAgain: 'decide', select: 'decide',
  explain: 'understand', ask: 'understand', lineHistory: 'understand', marks: 'understand', guide: 'understand', guideLevel: 'understand',
  layout: 'view', fileLayout: 'view', list: 'view', focusView: 'view', openFile: 'view', viewed: 'view'
}
const nameOf = (a: Action) => t(ACTIONS[a][1])

let recording: Action | undefined
/** Why a key was not taken or saved, in its row until the next try. */
const notes = new Map<Action, string>()
/** Reset all was pressed once: a second press does it. */
let armed = false
/** What a screen reader hears of a save. `no` makes the same words new, so they are heard again. */
let said = { text: '', no: 0, in: '' }
const say = (text: string) => (said = { text, no: said.no + 1, in: locale() })

export function openKeys() {
  say('')
  openWindow({ draw: () => <Keys key={locale()} />, key: takeKey, dropped })
  document.querySelector<HTMLElement>('.keys-win input')?.focus()
}
function dropped() {
  recording = undefined
  armed = false
  notes.clear()
}
function record(a?: Action) {
  if (recording) notes.delete(recording)
  recording = a
  if (a) notes.delete(a)
  update()
  if (a) document.getElementById(`keys-note-${a}`)?.closest('.keys-row')?.scrollIntoView({ block: 'nearest' }) // what it says too, not the key alone
}
async function save(actions: Action[], value: string) {
  for (const a of actions) notes.delete(a)
  const failed = await saveKeys(Object.fromEntries(actions.map((a) => [settingOf(a), value])))
  for (const a of actions) if (failed.includes(settingOf(a))) notes.set(a, t('keys.notSaved'))
  say(failed.length ? '' : actions.length > 1 ? t('keys.allReset') : actions.map((a) => t('keys.saved', { action: nameOf(a), key: keyOf(a) ?? t('keys.none') })).join())
  update()
}

function Row({ a, hidden }: { a: Action; hidden: boolean }) {
  const row = useRef<HTMLDivElement>(null)
  const at = document.activeElement // before one is hidden: the browser may take its focus at once
  useLayoutEffect(() => {
    if (at?.matches('button[hidden]') && row.current!.contains(at)) row.current!.querySelector<HTMLElement>('.keys-rec')!.focus()
  })
  const action = nameOf(a)
  const on = recording === a
  const now = keyOf(a)
  const lost = lostKeys().find((x) => x.action === a)
  const unread = unreadKeys().find((x) => x.id === a)
  const bad = notes.get(a) ?? (on ? undefined : lost ? t('keys.taken', { action, key: lost.key, other: nameOf(lost.to) }) : unread && t('keys.unread', unread))
  const icon = (mark: 'close' | 'reset', label: string, cls: string, value: string, off: boolean) =>
    <button type="button" className={`icon-btn ${cls}`} title={label} aria-label={label} hidden={off} onClick={() => void save([a], value)}><Icon name={mark} size={12} /></button>
  return (
    <div ref={row} className="keys-row" role="group" aria-label={action} hidden={hidden}>
      <div className="keys-name">
        {action}
        <span className="gh-badge" hidden={!isChanged(a)}>{t('keys.changed')}</span>
        <small id={`keys-note-${a}`} role="status" className={bad ? 'bad' : undefined}>{bad && on ? t('keys.refused', { why: bad }) : bad ?? (on ? t('keys.hint') : '')}</small>
      </div>
      {icon('close', t('keys.remove', { action }), 'keys-remove', 'none', !now)}
      {icon('reset', t('keys.reset', { action }), 'keys-reset', '', !isChanged(a))}
      <button type="button" className="keys-rec" data-key={`keys.${a}`} aria-describedby={`keys-note-${a}`} aria-pressed={on}
        aria-label={on ? `${action}: ${t('keys.press')}` : t('keys.change', { action, key: now ?? t('keys.none') })} onClick={() => recording !== a && record(a)}>
        {on ? t('keys.press') : now ? now.match(/(Ctrl|Alt|Meta)\+|[⌘⌃⌥⇧]|.+/g)!.map((x, i) => <kbd key={i}>{x.length > 1 ? x.replace('+', '') : x}</kbd>) : t('keys.none')}
      </button>
    </div>
  )
}

const actions = Object.keys(ACTIONS) as Action[]
const changed = () => actions.filter(isChanged)
const resetLabel = () => (armed ? t('keys.resetConfirm', { n: changed().length }) : t('keys.resetAll'))
function resetAll() {
  if (!changed().length) return
  armed = !armed
  if (!armed) return void save(changed(), '')
  say(resetLabel())
  update()
}

function Keys() {
  // Only as they type: a row stays when its key changes.
  const [search, setSearch] = useState({ text: '', out: [] as Action[] })
  const find = (text: string) => {
    const q = text.trim().toLowerCase()
    setSearch({ text, out: q ? actions.filter((a) => ![nameOf(a), keyOf(a), ariaKey(a)].some((s) => s?.toLowerCase().includes(q))) : [] })
  }
  return (
    <Window id="keys" title={t('keys.title')} help={t('keys.help')} head={
      <input type="text" className="gh-url" placeholder={t('keys.search')} aria-label={t('keys.search')} spellCheck={false} autoComplete="off" onInput={(e) => find(e.currentTarget.value)} />
    }>
      <div className="keys-list">
        {GROUPS.map((g) => {
          const all = actions.filter((a) => GROUP[a] === g)
          return (
            <section key={g} aria-label={t(`keys.${g}`)} hidden={all.every((a) => search.out.includes(a))}>
              <h3>{t(`keys.${g}`)}</h3>
              <div className="keys-box">{all.map((a) => <Row key={a} a={a} hidden={search.out.includes(a)} />)}</div>
            </section>
          )
        })}
        <p className="gh-hint" role="status"><Fragment key={search.text}>{search.out.length === actions.length ? t('keys.noMatch') : ''}</Fragment></p>
      </div>
      <div className="keys-foot">
        <div className="gh-hint">{t('keys.orcaFirst', { key: keyLabel('⌘B') })}</div>
        <button type="button" className={`btn${armed ? ' danger' : ''}`} data-key="keys.resetAll" onClick={resetAll}>{resetLabel()}</button>
      </div>
      <p className="keys-said" role="status"><Fragment key={said.no}>{said.in === locale() ? said.text : ''}</Fragment></p>
    </Window>
  )
}

/** Any press but a second one on Reset all takes the first back. */
function disarm(e: Event) {
  if (!armed || (e.target as Element).closest?.('[data-key="keys.resetAll"]') && (!(e instanceof KeyboardEvent) || /^(Enter| )$/.test(e.key))) return
  armed = false
  update()
}
/** While a key is recorded it is the new key, and never one of the window's own. */
function takeKey(e: KeyboardEvent) {
  disarm(e)
  if (!recording) return false
  e.preventDefault()
  if (e.repeat) return true
  const a = recording
  if (isEsc(e)) return record(), true
  const got = recordKey(a, e)
  if (!got) return true
  if ('why' in got) return notes.set(a, got.why), update(), true
  record()
  void save([a], got.setting)
  return true
}
// A click elsewhere cancels; at the click, not the press, so that nothing moves from under the pointer.
addEventListener('click', (e) => {
  disarm(e)
  if (recording && !(e.target as Element).closest?.(`[data-key="keys.${recording}"]`)) record()
}, true)
