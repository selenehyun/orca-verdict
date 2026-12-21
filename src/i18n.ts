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
  // The wrapper's own prefix ("Error: ") is dropped: the message says what happened.
  return t(key, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'string' ? text(v) : v])))
}

export function t(key: Key, params: Params = {}, loc: Locale = current): string {
  return format(CATALOGS[loc][key] ?? en[key], params, loc)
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
