// The shortcuts window: every action with its key. Press a row's key, then the new one: it is saved to the action's own setting.
// Recording and the rows follow Orca's src/renderer/src/components/settings/ShortcutRecorderButton.tsx and ShortcutCommandBlock.tsx
// at commit 17667304. MIT, Copyright (c) 2026 Lovecast Inc.; the full notice is in vendor/orca-agent-icons/LICENSE.
import { type Action, ACTIONS, ariaKey, isChanged, keyOf, locale, lostKeys, recordKey, settingOf, t, unreadKeys } from '../src/i18n'
import { keyLabel } from '../src/cursor/geometry'
import { button, h } from './diff'
import { render, saveKeys } from './main'

const GROUPS = ['move', 'decide', 'understand', 'view'] as const
const GROUP: Record<Action, (typeof GROUPS)[number]> = {
  nextFinding: 'move', previousFinding: 'move', nextFile: 'move', previousFile: 'move', nextNew: 'move',
  accept: 'decide', dismiss: 'decide', comment: 'decide', undo: 'decide', fixAgain: 'decide', select: 'decide',
  explain: 'understand', ask: 'understand', marks: 'understand', guide: 'understand', guideLevel: 'understand',
  layout: 'view', fileLayout: 'view', list: 'view', focusView: 'view', openFile: 'view', viewed: 'view'
}
const nameOf = (a: Action) => t(ACTIONS[a][1])

/** The window while it is open: one element across renders. */
let el: HTMLElement | undefined
let drawnIn = ''
let updates: (() => void)[] = []
let said: HTMLElement
let recording: Action | undefined
/** Why a key was not taken or saved, in its row until the next try. */
const notes = new Map<Action, string>()
/** Reset all was pressed once: a second press does it. */
let armed = false

export const keysOpen = () => !!el
export function openKeys() {
  build()
  render()
  el?.querySelector('input')?.focus()
}
/** Without a redraw: the finish dialog takes its place (render). */
export function dropKeys() {
  el = recording = undefined
  armed = false
  notes.clear()
}
function close() {
  dropKeys()
  render()
  document.querySelector<HTMLElement>('.ac-gear')?.focus()
}
/** For render(). */
export function keysDialog(): HTMLElement | undefined {
  if (el && drawnIn !== locale()) build()
  else update()
  return el
}
const update = () => updates.forEach((run) => run())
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
  said.textContent = failed.length ? '' : actions.length > 1 ? t('keys.allReset') : actions.map((a) => t('keys.saved', { action: nameOf(a), key: keyOf(a) ?? t('keys.none') })).join()
  update()
}

function row(a: Action) {
  const action = nameOf(a)
  const badge = h('span', { class: 'gh-badge' }, t('keys.changed'))
  const note = h('small', { id: `keys-note-${a}`, role: 'status' })
  const icon = (mark: string, label: string, cls: string, value: string) => button(mark, { class: `icon-btn ${cls}`, title: label, 'aria-label': label }, () => void save([a], value))
  const reset = icon('↺', t('keys.reset', { action }), 'keys-reset', '')
  const remove = icon('×', t('keys.remove', { action }), 'keys-remove', 'none')
  const key = button('', { class: 'keys-rec', 'data-key': `keys.${a}`, 'aria-describedby': note.id }, () => recording !== a && record(a))
  updates.push(() => {
    const on = recording === a
    const now = keyOf(a)
    const at = document.activeElement // before one is hidden: the browser may take its focus at once
    badge.hidden = reset.hidden = !isChanged(a)
    remove.hidden = !now
    if ([reset, remove].some((b) => b.hidden && b === at)) key.focus()
    key.replaceChildren(...(on ? [t('keys.press')] : now ? now.match(/(Ctrl|Alt|Meta)\+|[⌘⌃⌥⇧]|.+/g)!.map((x) => h('kbd', {}, x.length > 1 ? x.replace('+', '') : x)) : [t('keys.none')]))
    key.ariaPressed = String(on)
    key.ariaLabel = on ? `${action}: ${t('keys.press')}` : t('keys.change', { action, key: now ?? t('keys.none') })
    const lost = lostKeys().find((x) => x.action === a)
    const unread = unreadKeys().find((x) => x.id === a)
    const bad = notes.get(a) ?? (on ? undefined : lost ? t('keys.taken', { action, key: lost.key, other: nameOf(lost.to) }) : unread && t('keys.unread', unread))
    const text = bad && on ? t('keys.refused', { why: bad }) : bad ?? (on ? t('keys.hint') : '')
    if (note.textContent !== text) note.textContent = text // spoken once
    note.classList.toggle('bad', !!bad)
  })
  return h('div', { class: 'keys-row', role: 'group', 'aria-label': action }, h('div', { class: 'keys-name' }, action, badge, note), remove, reset, key)
}

function build() {
  drawnIn = locale()
  updates = []
  const actions = Object.keys(ACTIONS) as Action[]
  const rows = new Map(actions.map((a) => [a, row(a)]))
  const groups = GROUPS.map((g) => h('section', { 'aria-label': t(`keys.${g}`) }, h('h3', {}, t(`keys.${g}`)), h('div', { class: 'keys-box' }, ...actions.filter((a) => GROUP[a] === g).map((a) => rows.get(a)!))))
  const none = h('p', { class: 'gh-hint', role: 'status' })
  const search = h('input', { type: 'text', class: 'gh-url', placeholder: t('keys.search'), 'aria-label': t('keys.search'), spellcheck: 'false', autocomplete: 'off' })
  // Only as they type: a row stays when its key changes.
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase()
    for (const [a, x] of rows) x.hidden = ![nameOf(a), keyOf(a), ariaKey(a)].some((s) => s?.toLowerCase().includes(q)) && !!q
    for (const g of groups) g.hidden = !g.querySelector('.keys-row:not([hidden])')
    none.textContent = groups.every((g) => g.hidden) ? t('keys.noMatch') : ''
  })
  said = h('p', { class: 'keys-said', role: 'status' })
  const changed = () => actions.filter(isChanged)
  const resetAll = button('', { class: 'btn', 'data-key': 'keys.resetAll' }, () => {
    if (!changed().length) return
    armed = !armed
    if (!armed) return void save(changed(), '')
    update()
    said.textContent = resetAll.textContent
  })
  updates.push(() => {
    resetAll.textContent = armed ? t('keys.resetConfirm', { n: changed().length }) : t('keys.resetAll')
    resetAll.classList.toggle('danger', armed)
  })
  el = h('div', { class: 'overlay' }, h('div', { class: 'gh gh-submit keys-win', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'keys-title', 'aria-describedby': 'keys-help' },
    h('div', { class: 'keys-head' },
      h('h2', { id: 'keys-title' }, t('keys.title')),
      h('div', { class: 'gh-hint', id: 'keys-help' }, t('keys.help')),
      search,
      button('×', { class: 'icon-btn', 'data-key': 'keys.close', title: t('action.close'), 'aria-label': t('action.close') }, close)),
    h('div', { class: 'keys-list' }, ...groups, none),
    h('div', { class: 'keys-foot' },
      h('div', { class: 'gh-hint' }, t('keys.orcaFirst', { key: keyLabel('⌘B') })),
      resetAll),
    said))
  update()
}

/** Any press but a second one on Reset all takes the first back. */
function disarm(e: Event) {
  if (!armed || (e.target as Element).closest?.('[data-key="keys.resetAll"]') && (!(e instanceof KeyboardEvent) || /^(Enter| )$/.test(e.key))) return
  armed = false
  update()
}
// On the window, in capture, and added as this module loads: before every other handler of the review's keys. While the window is open
// none of them hears a key, so one that is recorded never decides a finding.
addEventListener('keydown', (e) => {
  if (!el?.isConnected) return
  e.stopImmediatePropagation()
  disarm(e)
  const esc = e.key === 'Escape' && !e.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
  if (recording) {
    e.preventDefault()
    if (e.repeat) return
    if (esc) return record()
    const a = recording
    const got = recordKey(a, e)
    if (!got) return
    if ('why' in got) return notes.set(a, got.why), update()
    record()
    void save([a], got.setting)
  } else if (esc) {
    e.preventDefault()
    if (!e.repeat) close()
  } else if (e.repeat && e.key === 'Enter' && (e.target as Element).matches('button')) e.preventDefault() // a held Enter presses once
}, true)
// A click elsewhere cancels; at the click, not the press, so that nothing moves from under the pointer.
addEventListener('click', (e) => {
  disarm(e)
  if (recording && !(e.target as Element).closest?.(`[data-key="keys.${recording}"]`)) record()
}, true)
