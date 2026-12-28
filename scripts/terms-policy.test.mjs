import assert from 'node:assert/strict'
import { test } from 'node:test'
import { manifestTexts, terms, wrong } from './terms-policy.mjs'

const row = (cells) => `## Replaced words\n\n| Language | Use | Not | Only in | Still right |\n|---|---|---|---|---|\n${cells}\n`
const list = terms(row([
  '| ko | 이미지 | `화면` | `screens.*` | elsewhere it is the screen |',
  '| ko | 판정 | `판단` | | `cue.unsure`: what a person finds hard; `old.key`: gone |',
  '| en | Explanations | `Explains` | | |',
  '| en | color | `colour` | | |'
].join('\n')))
const keys = (lang, texts, used) => wrong(list, lang, texts, used).map((l) => l.split(':')[0])

test('a replaced word fails with the word to use', () => {
  assert.deepEqual(wrong(list, 'ko', { 'a.b': '판단을 바꿔요' }), ['a.b: "판단" was replaced, use "판정": 판단을 바꿔요'])
  assert.deepEqual(keys('en', { a: 'Colours of the cursor', b: 'Your Explains', c: 'Recolor', d: 'It explains the code' }), ['a', 'b'])
})

test('a word is wrong only in its keys, and an excused key passes', () => {
  const used = new Set()
  assert.deepEqual(keys('ko', { 'screens.button': '화면 3', 'file.open': '화면을 열어요', 'cue.unsure': '판단하기 어려워요' }, used), ['screens.button'])
  assert.deepEqual([...used].map((e) => e.key), ['cue.unsure'])
})

test('an exception needs its reason, and the table must be there', () => {
  assert.throws(() => terms(row('| ko | 판정 | `판단` | | `cue.unsure` |')), /say why cue\.unsure/)
  assert.throws(() => terms('# Glossary'), /no rows/)
})

test('full stops and the -요 register', () => {
  assert.deepEqual(keys('ko', { a: '저장했습니다.', b: '언니다운 말이에요', c: '저장했어요..', d: '저장 중...' }), ['a', 'c'])
})

test('the manifest names a text by what it belongs to', () => {
  const texts = manifestTexts({ description: 'A plugin.', contributes: { commands: [{ id: 'open', title: 'Open.' }], settings: [{ key: 'tint', title: 'Tint', enumLabels: ['One colour'] }] } })
  assert.deepEqual(texts, { 'manifest description': 'A plugin.', 'open title': 'Open.', 'tint title': 'Tint', 'tint enumLabels 0': 'One colour' })
  assert.deepEqual(keys('en', texts), ['open title', 'tint enumLabels 0'])
})
