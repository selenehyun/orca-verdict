// Fails when a text on the screen has a word the glossary replaced: node scripts/terms-policy.mjs
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const GLOSSARY = 'src/i18n/GLOSSARY.md'

const quoted = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1])
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const glob = (pattern) => new RegExp(`^${literal(pattern).replace('\\*', '.*')}$`)
/** The rows of the glossary's "Replaced words": language, the word to use, the words it replaced, the only keys they are wrong in, and
 *  the keys where one is still right, each with its reason. */
export function terms(glossary) {
  const rows = (glossary.split('## Replaced words')[1] ?? '').split('\n').filter((l) => /^\| (?:ko|en) \|/.test(l))
  if (!rows.length) throw new Error(`${GLOSSARY}: no rows under "Replaced words"`)
  return rows.map((row) => {
    const [lang, use, not, only, right] = row.split('|').slice(1, -1).map((c) => c.trim())
    if (!use || !quoted(not ?? '').length || right === undefined) throw new Error(`${GLOSSARY}: a row needs five cells and a word in backticks: ${row}`)
    const except = [...right.matchAll(/`([^`]+)`:?([^;`]*)/g)].map(([, key, why]) => ({ key, why: why.trim() }))
    for (const { key, why } of except) if (!why) throw new Error(`${GLOSSARY}: say why ${key} may keep its word: ${row}`)
    return { lang, use, not: quoted(not), only: quoted(only).map(glob), except }
  })
}

/** A Korean word anywhere (particles follow it, compounds hold it); an English one from its start, with any ending. Small letters stand for both. */
const has = (text, word, lang) => lang === 'ko' ? text.includes(word)
  : new RegExp(`(?<!\\w)${literal(word)}`, /[A-Z]/.test(word) ? '' : 'i').test(text)

/** What is wrong in the texts of one language, one line each. `used` collects the exceptions that were needed. */
export function wrong(list, lang, texts, used = new Set()) {
  const out = []
  for (const [key, text] of Object.entries(texts)) {
    for (const row of list) {
      if (row.lang !== lang || row.only.length && !row.only.some((r) => r.test(key))) continue
      for (const word of row.not) if (has(text, word, lang)) {
        const excused = row.except.find((e) => e.key === key)
        if (excused) used.add(excused)
        else out.push(`${key}: "${word}" was replaced, use "${row.use}": ${text}`)
      }
    }
    if (/(?<!\.)\.\.(?!\.)/.test(text)) out.push(`${key}: two full stops in a row: ${text}`)
    if (/니다(?![가-힣])/.test(text)) out.push(`${key}: a Korean sentence ends in -요, not -니다: ${text}`)
    // Only the manifest says which text is a title: in the catalogs a key like focus.title can hold a sentence.
    if (key.endsWith(' title') && /[^.]\.$/.test(text)) out.push(`${key}: a title has no full stop: ${text}`)
  }
  return out
}

/** Titles, descriptions and choices of orca-plugin.json by the key or id of what they belong to. */
export function manifestTexts(node, at = 'manifest') {
  if (Array.isArray(node)) return Object.assign({}, ...node.map((n) => manifestTexts(n, at)))
  if (!node || typeof node !== 'object') return {}
  const own = node.key ?? node.id ?? at
  const out = {}
  for (const [name, value] of Object.entries(node)) {
    if (['title', 'description'].includes(name) && typeof value === 'string') out[`${own} ${name}`] = value
    else if (name === 'enumLabels') value.forEach((v, i) => { out[`${own} ${name} ${i}`] = v })
    else Object.assign(out, manifestTexts(value, own))
  }
  return out
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const root = join(import.meta.dirname, '..')
  const read = (file) => readFileSync(join(root, file), 'utf8')
  const list = terms(read(GLOSSARY)), used = new Set()
  const catalog = async (lang) => (await import(pathToFileURL(join(root, `src/i18n/${lang}.ts`)).href))[lang]
  const bad = [
    ...wrong(list, 'ko', await catalog('ko'), used).map((l) => `src/i18n/ko.ts ${l}`),
    ...wrong(list, 'en', await catalog('en'), used).map((l) => `src/i18n/en.ts ${l}`),
    ...wrong(list, 'en', manifestTexts(JSON.parse(read('orca-plugin.json'))), used).map((l) => `orca-plugin.json ${l}`),
    ...list.flatMap((r) => r.except).filter((e) => !used.has(e)).map((e) => `${GLOSSARY} ${e.key} no longer has the word it was excused for: remove the exception`)
  ]
  if (bad.length) {
    console.error(`${bad.join('\n')}\nThe words are in ${GLOSSARY}, Replaced words. A word that is right in one text gets an exception there, with its reason.`)
    process.exit(1)
  }
  console.log('Every text uses the words of the glossary')
}
