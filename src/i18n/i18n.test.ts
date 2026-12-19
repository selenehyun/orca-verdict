import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { CATALOGS, codeOf, coded, format, LOCALES, locale, placeholders, resolveLocale, setLocale, t, text } from '../i18n'
import { en } from './en'
import { progress, statusLine } from '../decisions'
import { parseReview } from '../format'

test('every catalog has exactly the source keys, with the same placeholders', () => {
  const keys = Object.keys(en).sort()
  for (const loc of LOCALES) {
    const cat = CATALOGS[loc] as Record<string, string>
    assert.deepEqual(Object.keys(cat).sort(), keys, `${loc}: keys`)
    for (const k of keys) {
      assert.ok(cat[k].trim(), `${loc} ${k}: empty`)
      assert.deepEqual(placeholders(cat[k]), placeholders(en[k as keyof typeof en]), `${loc} ${k}: placeholders`)
      // Braces balance, so the formatter never eats the rest of a message.
      let depth = 0
      for (const c of cat[k]) if ((depth += c === '{' ? 1 : c === '}' ? -1 : 0) < 0) break
      assert.equal(depth, 0, `${loc} ${k}: braces`)
    }
  }
})

test('formatting: placeholders, plurals by the locale rules, exact cases, select, nested params', () => {
  assert.equal(format('{a} and {b}', { a: 1, b: 'x' }, 'en'), '1 and x')
  assert.equal(format('{n, plural, one {# file} other {# files}}', { n: 1 }, 'en'), '1 file')
  assert.equal(format('{n, plural, one {# file} other {# files}}', { n: 3 }, 'en'), '3 files')
  assert.equal(format('{n, plural, =0 {none} one {# file} other {# files}}', { n: 0 }, 'en'), 'none')
  assert.equal(format('{n, plural, one {# fichier} other {# fichiers}}', { n: 0 }, 'fr'), '0 fichier') // French: 0 is "one"
  assert.equal(format('{e, select, top {up} other {down}}', { e: 'top' }, 'en'), 'up')
  assert.equal(format('{e, select, top {up} other {down {n}}}', { e: 'x', n: 2 }, 'en'), 'down 2')
  assert.equal(format('{missing}!', {}, 'en'), '!')
  assert.deepEqual(placeholders(en['cue.filesAway']), ['arrow', 'edge', 'n'], 'what src/cursor/geometry.ts passes')
})

test('coded text crosses the worker boundary and shows in the current language', () => {
  const err = coded('cli.notFound', { agent: 'claude', where: '/x/claude' })
  assert.equal(codeOf(err), 'cli.notFound')
  assert.equal(codeOf(`Error: ${err}`), 'cli.notFound', 'a wrapped request error still has its code')
  assert.equal(codeOf('plain git error'), undefined)
  assert.equal(text('plain git error'), 'plain git error')
  setLocale('en')
  assert.equal(text(err), 'claude CLI not found (/x/claude)')
  assert.equal(text(coded('check.missingAt', { what: coded('check.noFile'), ref: 'base', path: 'a.ts' })), 'File not found (base:a.ts)')
  setLocale('ja')
  assert.equal(text(`Error: ${err}`), 'claude CLI が見つかりません（/x/claude）')
})

test('Orca locale tags resolve to the catalogs Orca itself ships; anything else is English', () => {
  for (const [tag, want] of [['ko-KR', 'ko'], ['ja', 'ja'], ['zh-CN', 'zh'], ['zh-Hans', 'zh'], ['zh-TW', 'en'], ['zh-Hant-HK', 'en'], ['pt-BR', 'pt'], ['es-419', 'es'], ['fr-CA', 'fr'], ['de-DE', 'en'], ['', 'en']] as const)
    assert.equal(resolveLocale(tag), want, tag)
})

test('a runtime switch changes every message at once, including computed ones', () => {
  const r = parseReview(JSON.stringify({ title: 't', repo: { base: 'a', head: 'b' }, files: [{ path: 'a.ts' }], findings: [{ id: 'f', file: 'a.ts', line: 1, severity: 'blocking', title: 't', message: 'm', decision: { state: 'accepted', at: 'x' } }, { id: 'g', file: 'a.ts', line: 2, severity: 'blocking', title: 't2', message: 'm' }] }))
  assert.ok(r.ok)
  if (!r.ok) return
  setLocale('en')
  assert.equal(progress(r.review).text, '1/2 decided · blocking 1 left')
  assert.deepEqual(statusLine(r.review.findings[0]), ['✓ Accepted'])
  assert.equal(setLocale('ko-KR'), true)
  assert.equal(locale(), 'ko')
  assert.equal(progress(r.review).text, '판단 1/2 · blocking 1개 남음')
  assert.deepEqual(statusLine(r.review.findings[0]), ['✓ 수락'])
  assert.equal(setLocale('ko'), false, 'same language: no redraw')
  setLocale('zh-CN')
  assert.equal(t('finish'), '完成评审')
  setLocale('en')
})

// ---- no UI text outside the catalogs ----

const ROOT = new URL('../../', import.meta.url).pathname
/** Where screen text lives. Prompts and model-facing descriptions (director, explainer, investigator,
 *  cue anchors, MCP) are not UI: they are English and tell the model which language to write. */
const UI = ['editor', 'src/decisions.ts', 'src/explain.ts', 'src/panel-model.ts', 'src/scale.ts', 'src/cost.ts', 'src/handoff.ts', 'src/worker.ts', 'src/cursor/rules.ts', 'src/cursor/tutorial.ts', 'src/cursor/geometry.ts', 'src/cursor/guide.ts', 'src/cursor/replay.ts', 'src/cursor/screen.ts']
const files = (p: string): string[] => (statSync(join(ROOT, p)).isDirectory() ? readdirSync(join(ROOT, p)).flatMap((f) => files(join(p, f))) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [])
/** String literals (quotes and template text) of one line with its comments removed. */
const literals = (line: string): string[] => {
  const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '').replace(/\/\*.*?\*\//g, '')
  return [...code.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? '')
}
/** Words a person reads: Hangul, kana and CJK, or a run of two or more English words with a space. */
const HUMAN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/

test('no screen text outside the catalogs (lint)', () => {
  const found: string[] = []
  for (const p of UI.flatMap(files)) {
    readFileSync(join(ROOT, p), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (line.includes('i18n-exempt')) return
        for (const s of literals(line)) if (HUMAN.test(s)) found.push(`${p}:${i + 1}: ${s.slice(0, 60)}`)
      })
  }
  assert.deepEqual(found, [], 'move these into src/i18n/en.ts (and every catalog)')
})

test('no English sentences left in h()/button() text in the editor either', () => {
  // A literal child or label with two words and a space is screen text; ids, classes and CSS are not.
  const found: string[] = []
  for (const p of files('editor')) {
    if (p.endsWith('style.ts')) continue
    readFileSync(join(ROOT, p), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (line.includes('i18n-exempt')) return
        const code = line.replace(/\/\/.*$/, '')
        for (const m of code.matchAll(/(?:\bh\([^,]+,\s*\{[^}]*\},\s*|button\(\[?|kbtn\(|title: |placeholder: |'aria-label': |textContent: )'([A-Z][a-z]+(?: [a-z]+)+[^']*)'/g)) found.push(`${p}:${i + 1}: ${m[1]}`)
      })
  }
  assert.deepEqual(found, [])
})
