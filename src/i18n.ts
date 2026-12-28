/** The UI's language: one English source catalog (en.ts), one catalog per Orca locale, and a small
 *  ICU-like formatter (`{name}`, `{n, plural, =0 {…} one {# …} other {# …}}`, `{x, select, a {…} other {…}}`).
 *  Pure and global: the editor sets the locale from Orca, and everything that renders calls `t`. */
import { en } from './i18n/en'
import { es } from './i18n/es'
import { fr } from './i18n/fr'
import { ja } from './i18n/ja'
import { ko } from './i18n/ko'
import { pt } from './i18n/pt'
import { zh } from './i18n/zh'

export type Key = keyof typeof en
export type Catalog = Record<Key, string>
export type Params = Record<string, string | number>

/** Orca's own UI languages (src/shared/ui-language.ts in Orca): the plugin follows exactly these. */
export const LOCALES = ['en', 'ko', 'ja', 'zh', 'es', 'fr', 'pt'] as const
export type Locale = (typeof LOCALES)[number]
export const CATALOGS: Record<Locale, Catalog> = { en, ko, ja, zh, es, fr, pt }
/** For prompts: the language the models should write in. */
export const LANGUAGE_NAME: Record<Locale, string> = { en: 'English', ko: 'Korean', ja: 'Japanese', zh: 'Simplified Chinese', es: 'Spanish', fr: 'French', pt: 'Brazilian Portuguese' }

/** A BCP-47 tag as Orca resolves it: zh only for Simplified (zh, zh-Hans, zh-CN…), anything else unknown → en. */
export function resolveLocale(tag: string | undefined): Locale {
  const [lang = '', ...rest] = (tag ?? '').toLowerCase().split(/[-_]/)
  if (lang === 'zh') return rest.includes('hant') || rest.some((r) => ['tw', 'hk', 'mo'].includes(r)) ? 'en' : 'zh'
  return (LOCALES as readonly string[]).includes(lang) ? (lang as Locale) : 'en'
}

let current: Locale = 'en'
export const locale = () => current
/** Returns whether it changed (the caller re-renders). */
export function setLocale(tag: string | undefined): boolean {
  const next = resolveLocale(tag)
  if (next === current) return false
  current = next
  return true
}

/** Coded text: a message that crosses the worker boundary (errors, progress, reasons) as a plain string,
 *  so the editor shows it in its own language and code compares codes, never wording. */
const MARK = '\u2063i18n:'
export const coded = (key: Key, params?: Params) => `${MARK}${key}${params ? JSON.stringify(params) : ''}`
/** The key of coded text, or undefined for plain text (e.g. an error straight from git or the CLI). */
export function codeOf(s: unknown): Key | undefined {
  // Anywhere in the string: a request error may arrive wrapped ("Error: …").
  const at = typeof s === 'string' ? s.indexOf(MARK) : -1
  if (at < 0) return undefined
  const key = (s as string).slice(at + MARK.length).split('{')[0]
  return key in en ? (key as Key) : undefined
}
/** What coded text came with. */
export function paramsOf(s: string): Params {
  const raw = s.slice(s.indexOf(MARK) + MARK.length + (codeOf(s) ?? '').length)
  try {
    return raw ? (JSON.parse(raw) as Params) : {}
  } catch {
    return {} // shortcut: a malformed tail shows the message without params; only our own code writes these.
  }
}
/** Shows text that may be coded (params may be coded too); plain text passes through. */
export function text(s: string | undefined): string {
  if (!s) return ''
  const key = codeOf(s)
  if (!key) return s
  const params = paramsOf(s)
  if ((key === 'cli.usageLimitUntil' || key === 'cli.usageLimitNotice') && typeof params.at === 'number' && Number.isFinite(params.at) && Math.abs(params.at) <= 8.64e15) {
    const normal = new Date(params.at).toDateString() === new Date().toDateString()
    params.time = new Intl.DateTimeFormat(current, { ...(normal ? {} : { dateStyle: 'medium' }), timeStyle: 'short' }).format(params.at)
  }
  // The wrapper's own prefix ("Error: ") is dropped: the message says what happened.
  return t(key, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'string' ? text(v) : v])))
}

/** A message for the middle of another one, which ends the sentence itself: without its own full stop. */
export const clause = (s: string | undefined) => text(s).replace(/[.。．]\s*$/, '')

export function t(key: Key, params: Params = {}, loc: Locale = current): string {
  const msg = CATALOGS[loc][key] ?? en[key]
  return msg.includes('{key.') ? withKeys(msg, params, loc) : format(msg, params, loc)
}
/** `{key.undo}` is the action's key now. Without one, `(…)` and the part between two ` · ` that name it go;
 *  a sentence names the action instead. */
function withKeys(msg: string, params: Params, loc: Locale): string {
  const named = (s: string) => [...s.matchAll(/\{key\.(\w+)\}/g)].map((m) => m[1] as Action)
  const whole = (s: string) => named(s).every(keyOf)
  let text = msg.replace(/\s?[（(]\{key\.\w+\}[）)]/g, (s) => (whole(s) ? s : ''))
  if (!text.includes('{step}')) text = text.split(' · ').filter(whole).join(' · ') || text
  const keys = Object.fromEntries(named(text).map((a) => [`key.${a}`, keyOf(a) ?? `“${t(ACTIONS[a][1], {}, loc)}”`]))
  return format(text, { ...keys, ...params }, loc)
}

/** Formats one message. Unknown or missing params show as empty, never as `{name}`. */
export function format(msg: string, params: Params, loc: Locale = current, hash?: string): string {
  let out = ''
  for (let i = 0; i < msg.length; i++) {
    const c = msg[i]
    if (c === '#' && hash !== undefined) {
      out += hash
      continue
    }
    if (c !== '{') {
      out += c
      continue
    }
    const end = closing(msg, i)
    const body = msg.slice(i + 1, end)
    i = end
    const [name, kind, ...rest] = splitTop(body)
    const v = params[name.trim()]
    if (kind === undefined) {
      out += v === undefined ? '' : String(v)
      continue
    }
    const cases = parseCases(rest.join(','))
    if (kind.trim() === 'plural') {
      const n = Number(v ?? 0)
      const exact = cases.get(`=${n}`)
      const pick = exact ?? cases.get(new Intl.PluralRules(loc).select(n)) ?? cases.get('other') ?? ''
      out += format(pick, params, loc, String(n))
    } else {
      out += format(cases.get(String(v)) ?? cases.get('other') ?? '', params, loc, hash)
    }
  }
  return out
}

function closing(s: string, open: number): number {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++
    else if (s[i] === '}' && --depth === 0) return i
  }
  return s.length - 1
}
/** `name, kind, cases…` split on commas outside braces (at most three parts). */
function splitTop(body: string): string[] {
  const parts: string[] = []
  let depth = 0
  let from = 0
  for (let i = 0; i < body.length && parts.length < 2; i++) {
    if (body[i] === '{') depth++
    else if (body[i] === '}') depth--
    else if (body[i] === ',' && !depth) {
      parts.push(body.slice(from, i))
      from = i + 1
    }
  }
  parts.push(body.slice(from))
  return parts
}
function parseCases(s: string): Map<string, string> {
  const cases = new Map<string, string>()
  let i = 0
  while (i < s.length) {
    const open = s.indexOf('{', i)
    if (open < 0) break
    const end = closing(s, open)
    cases.set(s.slice(i, open).trim(), s.slice(open + 1, end))
    i = end + 1
  }
  return cases
}

/** The placeholders a message uses (names, plural/select variables): the catalog test compares them per key. */
export function placeholders(msg: string): string[] {
  const names = new Set<string>()
  for (let i = 0; i < msg.length; i++) {
    if (msg[i] !== '{') continue
    const end = closing(msg, i)
    const [name, kind, ...rest] = splitTop(msg.slice(i + 1, end))
    names.add(name.trim())
    if (kind !== undefined) for (const body of parseCases(rest.join(',')).values()) for (const n of placeholders(body)) names.add(n)
    i = end
  }
  return [...names].sort()
}

// ---- the review's keys ----
// One table for the settings (orca-plugin.json `key…`), the key handlers, the buttons, tooltips and every text that names
// a key (`{key.undo}`, withKeys above). Here and not in a file of its own: validate reads only 64 files (AGENTS.md).

/** In the order the settings list them, which is also who keeps a key that two of them ask for. */
export const ACTIONS = {
  nextFinding: ['J', 'key.nextFinding'],
  previousFinding: ['K', 'key.previousFinding'],
  nextFile: ['Shift+J', 'key.nextFile'],
  previousFile: ['Shift+K', 'key.previousFile'],
  accept: ['A', 'action.accept'],
  dismiss: ['D', 'action.dismiss'],
  comment: ['C', 'action.comment'],
  undo: ['U', 'keys.undo'],
  nextNew: ['N', 'key.nextNew'],
  fixAgain: ['R', 'fix.reopen'],
  select: ['X', 'keys.select'],
  layout: ['S', 'key.layout'],
  fileLayout: ['Shift+S', 'key.fileLayout'],
  list: ['B', 'key.list'],
  focusView: ['F', 'focus.label'],
  openFile: ['O', 'key.openFile'],
  explain: ['E', 'action.explain'],
  ask: ['?', 'ask.button'],
  lineHistory: ['T', 'history.title'],
  marks: ['M', 'selectionMarks.title'],
  guide: ['H', 'help.again'],
  guideLevel: ['L', 'level.label'],
  viewed: ['V', 'gh.viewed']
} as const satisfies Record<string, readonly [string, Key]>
export type Action = keyof typeof ACTIONS
const IDS = Object.keys(ACTIONS) as Action[]
export const settingOf = (a: Action) => `key${a[0].toUpperCase()}${a.slice(1)}`
export const isKeySetting = (key: string) => IDS.some((a) => settingOf(a) === key)

export const mac = () => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')

// shortcut: which symbol Shift gives, and where a symbol sits under Cmd, Ctrl or Alt, is the US keyboard's, and one typed with AltGr or Option is not heard; read the layout if people on others ask.
const BASE = "`1234567890-=[]\\;',./"
const SHIFTED = '~!@#$%^&*()_+{}|:"<>?'
const CODES = ['Backquote', ...[...'1234567890'].map((d) => `Digit${d}`), 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash']
/** Orca's names for symbols (its src/shared/keybindings/parser.ts). */
const NAMED: Record<string, string> = { plus: '+', minus: '-', equal: '=', underscore: '_', comma: ',', period: '.', slash: '/', backslash: '\\', semicolon: ';', quote: "'", backquote: '`', bracketleft: '[', bracketright: ']' }
const MODIFIER: Record<string, 'Mod' | 'Control' | 'Alt' | 'Shift'> = {
  mod: 'Mod', cmd: 'Mod', command: 'Mod', meta: 'Mod', cmdorctrl: 'Mod', commandorcontrol: 'Mod',
  ctrl: 'Control', control: 'Control', alt: 'Alt', option: 'Alt', opt: 'Alt', shift: 'Shift'
}
const GLYPH: Record<string, string> = { '⌘': 'Cmd+', '⌃': 'Ctrl+', '⌥': 'Alt+', '⇧': 'Shift+' }

/** The keys of definitions and usages (editor/symbols.ts, historyKey), which hears them first. They are VSCode's, so no setting changes them. */
const kept = () => ['F12', 'Shift+F12', 'Alt+F12', 'F4', 'Shift+F4', ...(mac() ? ['Control+-', 'Control+Shift+-'] : [])]
/** A setting's text as one key: the character it types (`a`, `A` for Shift+A, `?`), or `Meta+Shift+k`. '' is no key; undefined cannot be used.
 *  1-9 alone pick an option on the card, so they are never a key here. */
function parseKey(text: string): string | undefined {
  const s = text.trim().replace(/[⌘⌃⌥⇧]/g, (g) => GLYPH[g])
  if (s.toLowerCase() === 'none') return ''
  const parts = s.split('+').map((x) => x.trim()).filter(Boolean)
  if (/(^|\+)\s*\+$/.test(s)) parts.push('+')
  const mods = new Set<string>()
  let key = ''
  for (const part of parts) {
    const mod = Object.hasOwn(MODIFIER, part.toLowerCase()) ? MODIFIER[part.toLowerCase()] : undefined
    if (mod) mods.add(mod !== 'Mod' ? mod : mac() ? 'Meta' : 'Control')
    else if (key) return undefined
    else key = Object.hasOwn(NAMED, part.toLowerCase()) ? NAMED[part.toLowerCase()] : part
  }
  const f = /^f([1-9]|1\d|2[0-4])$/i.test(key)
  if (!f && !/^[!-~]$/.test(key)) return undefined
  key = f ? key.toUpperCase() : key.toLowerCase()
  if (f || mods.has('Meta') || mods.has('Control') || mods.has('Alt')) {
    const at = SHIFTED.indexOf(key)
    if (at >= 0) (mods.add('Shift'), (key = BASE[at]))
    const chord = withMods((m) => mods.has(m), key)
    return kept().includes(chord) ? undefined : chord
  }
  if (!mods.has('Shift')) return /[1-9]/.test(key) ? undefined : key
  return /[a-z]/.test(key) ? key.toUpperCase() : SHIFTED[BASE.indexOf(key)] ?? key
}
const withMods = (has: (m: string) => boolean, key: string) => [...['Meta', 'Control', 'Alt', 'Shift'].filter(has), key].join('+')

type Bound = { key: string; /** Its setting says another key than the default, or one that cannot be used. */ changed: boolean; /** Its key went to this action. */ lost?: { key: string; to: Action }; /** What its setting says, when that is no key. */ unread?: string }
/** Each action's key: a chosen one wins over a default, and of two chosen ones the first in the table. */
function resolveKeys(settings: Record<string, unknown>): Map<Action, Bound> {
  const wants = IDS.map((a) => {
    const own = parseKey(ACTIONS[a][0])!
    const value = settings[settingOf(a)]
    const read = typeof value === 'string' && value.trim() ? parseKey(value) : own
    const key = read ?? own
    return { a, key, chosen: key !== own, ...(read === undefined ? { unread: value as string } : {}) }
  })
  const owner = new Map<string, Action>()
  const out = new Map<Action, Bound>()
  for (const { a, key, chosen, unread } of [...wants.filter((w) => w.chosen), ...wants.filter((w) => !w.chosen)]) {
    const to = key ? owner.get(key) : undefined
    if (key && !to) owner.set(key, a)
    out.set(a, { ...(to ? { key: '', lost: { key, to } } : { key }), changed: chosen || !!unread, ...(unread ? { unread } : {}) })
  }
  return out
}

let bound = resolveKeys({})
let keysRead = false
/** Changes with the keys: for what is drawn once and kept. */
export let keyStamp = ''
/** Takes the settings; returns whether a key, or what is said of one, changed (the caller draws again). `undefined`: they could
 *  not be read. The last read keys stay; before any were read no action has a key, as a default may be another action's now. */
export function setKeys(settings: Record<string, unknown> | undefined): boolean {
  if (!settings && keysRead) return false
  keysRead = !!settings
  bound = resolveKeys(settings ?? Object.fromEntries(IDS.map((a) => [settingOf(a), 'none'])))
  const was = keyStamp
  const changed = IDS.filter((a) => bound.get(a)!.changed || bound.get(a)!.key !== parseKey(ACTIONS[a][0]))
  keyStamp = changed.map((a) => `${a}=${JSON.stringify(bound.get(a))}`).join()
  return keyStamp !== was
}

const show = (key: string) => {
  if (/^[a-z]$/.test(key)) return key.toUpperCase()
  if (/^[A-Z]$/.test(key)) return `⇧${key}`
  if (key.length === 1) return key
  const glyph = mac() ? { Meta: '⌘', Control: '⌃', Alt: '⌥' } : { Meta: 'Meta+', Control: 'Ctrl+', Alt: 'Alt+' }
  return key.replace(/(Meta|Control|Alt)\+/g, (_, m: keyof typeof glyph) => glyph[m]).replace('Shift+', '⇧').toUpperCase().replace(/(CTRL|ALT|META)\+/g, (m) => m[0] + m.slice(1).toLowerCase())
}
/** The action's key as people read it (`⇧J`, `⌘⇧K`), or undefined when it has none. */
export const keyOf = (a: Action): string | undefined => show(bound.get(a)!.key) || undefined
/** For `aria-keyshortcuts`. */
export function ariaKey(a: Action): string | undefined {
  const { key } = bound.get(a)!
  if (/^[A-Z]$/.test(key)) return `Shift+${key}`
  return key === '+' ? 'Plus' : key.replace(/[a-z]$/, (c) => c.toUpperCase()) || undefined
}
/** A tooltip with its key: `Fold the list (B)`. */
export const withKey = (label: string, a: Action) => (keyOf(a) ? `${label} (${keyOf(a)})` : label)
export const isChanged = (a: Action) => bound.get(a)!.changed
/** Actions whose key another one took. */
export const lostKeys = () => IDS.flatMap((a) => { const { lost } = bound.get(a)!; return lost ? [{ action: a, key: show(lost.key), to: lost.to }] : [] })
/** Settings that cannot be used, for `keys.unread`: the text cut to one short line, and the key that works instead. */
export const unreadKeys = () => IDS.flatMap((a) => {
  const text = [...(bound.get(a)!.unread ?? '').replace(/[\p{C}\s]+/gu, ' ').trim()]
  return text.length ? [{ id: a, action: t(ACTIONS[a][1]), text: text.length > 12 ? `${text.slice(0, 11).join('').trim()}…` : text.join(''), key: keyOf(a) ?? 'none' }] : []
})
/** What a person changed, for the director's prompt: '' while every key is its own. */
export const changedKeys = () => IDS.filter((a) => bound.get(a)!.key !== parseKey(ACTIONS[a][0])).map((a) => `${t(ACTIONS[a][1], {}, 'en')}: ${keyOf(a) ?? 'no key'}`).join('; ')

type Press = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'> & { getModifierState?: (k: string) => boolean }
/** The letter or symbol printed at a key's place on a US keyboard. */
const placed = (code: string) => (/^Key[A-Z]$/.test(code) ? code[3].toLowerCase() : BASE[CODES.indexOf(code)] ?? '')
/** What a press is, written as the bound keys are; '' for one that can be no key. */
function heard(e: Press): string {
  const f = /^F\d+$/.test(e.key)
  if (!(e.metaKey || e.ctrlKey || e.altKey || f)) return e.key
  if (!mac() && e.getModifierState?.('AltGraph')) return '' // AltGr types a character
  // Option types another character, and a non-Latin layout has no Latin letter: the key's place says which it is.
  const key = f ? e.key : /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : placed(e.code)
  return key && withMods((m) => ({ Meta: e.metaKey, Control: e.ctrlKey, Alt: e.altKey, Shift: e.shiftKey })[m]!, key)
}
/** The action this press is the key of. A letter with Shift is its plain key's too, unless something is on Shift+letter. */
export function actionOf(e: Press): Action | undefined {
  const key = heard(e)
  if (!key) return undefined
  const find = (k: string) => IDS.find((a) => bound.get(a)!.key === k)
  return find(key) ?? (/^[A-Z]$/.test(key) ? find(key.toLowerCase()) : undefined)
}

const NAMES: Record<string, string> = { ' ': 'Space', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }
/** A press while `a`'s key is recorded: the text for its setting, or why it cannot be. Undefined: not a key yet (a modifier alone, composing). */
export function recordKey(a: Action, e: Press & { isComposing?: boolean; keyCode?: number }): { setting: string } | { why: string } | undefined {
  if (e.isComposing || e.keyCode === 229 || /^(Shift|Control|Alt|AltGraph|Meta|CapsLock|Fn|FnLock|Hyper|Super)$/.test(e.key)) return undefined
  let key = heard(e)
  // With Hangul or another script on, the key's place says which letter it is. A Latin letter that is not A-Z (é, ñ) is a key of its own.
  if (/^\p{L}$/u.test(key) && !/^\p{Script=Latin}$/u.test(key)) {
    key = placed(e.code)
    if (key && e.shiftKey) key = SHIFTED[BASE.indexOf(key)] ?? key
  }
  if (/^[a-z]$/i.test(key)) key = e.shiftKey ? key.toUpperCase() : key.toLowerCase() // whatever Caps Lock says
  const setting = key.replace(/^[A-Z]$/, 'Shift+$&').replace('Meta+', 'Cmd+').replace('Control+', 'Ctrl+').replace(/[a-z]$/, (c) => c.toUpperCase())
  if (!key || parseKey(setting) !== key) {
    const fixed = kept().includes(key) ? show(key) : (/^[1-9 ]$/.test(key) || /^(Escape|Tab|Enter|Arrow\w+)$/.test(e.key)) && (NAMES[e.key] ?? e.key)
    return { why: fixed ? t('keys.fixed', { key: fixed }) : t('keys.unusable') }
  }
  const other = IDS.find((x) => x !== a && bound.get(x)!.key === key)
  return other ? { why: t('keys.inUse', { key: show(key), other: t(ACTIONS[other][1]) }) } : { setting }
}
