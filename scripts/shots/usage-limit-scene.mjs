import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const limit = "You've hit your 5-hour limit · resets 3:10pm (Asia/Seoul)"
const answer = '재시도 횟수를 지정해요.'
const before = Date.UTC(2026, 11, 28, 6)
const day = 86_400_000

export function fixture(mode) {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-limit-'))
  const checkout = join(dir, 'checkout')
  const claude = join(dir, 'claude')
  const codex = join(dir, mode === 'missing' ? 'missing-codex' : 'codex')
  mkdirSync(checkout)
  writeFileSync(claude + '.mode', mode === 'behavior' ? 'limit' : 'selection')
  writeFileSync(claude + '.starts', '')
  writeFileSync(claude + '.limits', '')
  writeFileSync(codex + '.mode', 'ok')
  writeFileSync(codex + '.turns', '')
  writeFileSync(claude, `#!${process.execPath}
const fs = require('node:fs')
if (process.argv[2] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true }))
  process.exit(0)
}
fs.appendFileSync(__filename + '.starts', 'start\\n')
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const mode = fs.readFileSync(__filename + '.mode', 'utf8')
  const selected = JSON.parse(line).message.content.startsWith('Explicit code explanation request.')
  const limited = mode === 'limit' || (mode === 'selection' && selected)
  if (limited) fs.appendFileSync(__filename + '.limits', (selected ? 'selection' : 'other') + '\\n')
  console.log(JSON.stringify(!limited && mode !== 'ordinary'
    ? { type: 'result', structured_output: { answer: 'Claude answered.', steps: [],
        cues: selected ? [{ form: 'label', target: 'L4', text: 'Claude answered.' }] : [] } }
    : { type: 'result', is_error: true, result: limited ? ${JSON.stringify(limit)} : 'API Error: Repeated 529 Overloaded errors' }))
})
`, { mode: 0o700 })
  if (mode !== 'missing') writeFileSync(codex, `#!${process.execPath}
const fs = require('node:fs')
const args = process.argv.slice(2)
const send = (message) => console.log(JSON.stringify(message))
if (args[0] === '--version') console.log('codex-cli 0.180.0')
else if (args[0] === 'mcp') send([])
else {
  process.stdin.resume()
  process.stdin.on('end', () => {
    fs.appendFileSync(__filename + '.turns', 'turn\\n')
    const mode = fs.readFileSync(__filename + '.mode', 'utf8')
    if (mode !== 'ok') {
      send({ type: 'turn.failed', error: mode === 'signed-out' ? { message: 'Not logged in' }
        : { codexErrorInfo: 'usageLimitExceeded', message: 'You’ve hit your usage limit. Try again at 4:30 PM.' } })
      return
    }
    const schema = JSON.parse(fs.readFileSync(args[args.indexOf('--output-schema') + 1], 'utf8'))
    const verdict = schema.properties.verdict ? { verdict: 'confirmed', evidence: [] } : {}
    const steps = schema.properties.steps ? { steps: [] } : {}
    send({ type: 'thread.started', thread_id: 'fixture' })
    send({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ answer: ${JSON.stringify(answer)}, ...verdict, ...steps }) } })
    send({ type: 'turn.completed', usage: { input_tokens: 40, output_tokens: 12, cached_input_tokens: 0 } })
  })
}
`, { mode: 0o700 })
  const now = Date.now
  Date.now = () => before
  const readStarts = () => readFileSync(claude + '.starts', 'utf8').trim().split('\n').filter(Boolean).length
  process.on('exit', () => {
    Date.now = now
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    checkout, claude, codex, mode, starts: readStarts,
    limited: () => readFileSync(claude + '.limits', 'utf8').trim(),
    turns: () => readFileSync(codex + '.turns', 'utf8').trim().split('\n').filter(Boolean).length,
    time: (offset) => { Date.now = () => before + offset },
    claudeMode: (value) => writeFileSync(claude + '.mode', value),
    codexMode: (value) => writeFileSync(codex + '.mode', value),
    choice: 'auto'
  }
}

export async function scene({ ev, cdp, at, drag, key, sleep, path, fixture, request, waitForCheck, storage }) {
  const bubble = "document.querySelector('.ac-selection:not(.ac-question):not([hidden])')"
  const meaning = `${bubble}?.querySelector('[role=status][aria-busy=false]')`
  const until = async (fn) => {
    for (let i = 0; i < 120; i++) {
      const value = await fn()
      if (value) return value
      await sleep(50)
    }
  }
  if (fixture.mode === 'behavior') {
    const status = "document.querySelector('.changed-behavior-list [role=status]')"
    assert.match(await until(() => ev(`${status}?.textContent`)) ?? '', /Claude.*한도.*3:10/)
    assert.equal(fixture.turns(), 0, 'Changed behavior uses only Claude')
    console.log('PASS Changed behavior shows the Claude usage limit')
    return
  }
  const select = async (line, token) => {
    await key('Escape', 'Escape')
    const a = await until(() => at(line, token))
    const b = await at(line, token, true)
    assert.ok(a && b, `Selection line is not visible: ${line}`)
    await drag(a, b)
    assert.ok(await until(() => ev(`!!${meaning}`)), 'A selection must reach its final state')
  }
  const retry = `${bubble}?.querySelector('.ac-selection-actions button:last-child')`
  await select('retries?: number', 'retries')
  assert.match(fixture.limited(), /^selection/, 'Claude hits the quota during this selection, after warm-up')
  if (process.env.LIMIT_BEFORE) {
    // The old director treats the quota as consecutive failures and shows its usual Retry button.
    for (let i = 0; i < 3 && !(await ev(`${meaning}?.textContent.includes('5-hour limit')`)); i++) {
      assert.equal(await ev(`${retry}.hidden`), false)
      await ev(`${retry}.click()`)
      assert.ok(await until(() => ev(`!!${meaning}`)))
    }
    assert.match(await ev(`${meaning}.textContent`), /5-hour limit/)
    assert.equal(await ev(`${retry}.hidden`), false)
  } else if (fixture.mode === 'missing') {
    assert.match(await ev(`${meaning}.textContent`), /Claude.*한도.*3:10/)
    assert.equal(await ev(`${retry}.hidden`), true, 'Retry is hidden until the quota resets')
    assert.equal(await ev(`${bubble}.querySelector('.agent-who')`), null)
  } else {
    assert.equal(await ev(`${meaning}.textContent`), answer)
    assert.equal(await ev(`${bubble}.querySelector('.agent-who').textContent`), 'Codex')
    assert.match(await ev(`${bubble}.innerText`), /Claude.*한도.*3:10/)
    const layout = await ev(`(() => {
      const card = ${bubble}
      const answer = ${meaning}
      const notice = [...card.querySelectorAll('small')].find(el => el.textContent.startsWith('Claude'))
      const node = notice.firstChild
      const text = node.data
      const range = document.createRange()
      const splitWords = [...text.matchAll(/\\S+/g)].filter(word => {
        range.setStart(node, word.index)
        range.setEnd(node, word.index + word[0].length)
        return range.getClientRects().length > 1
      }).map(([word]) => word)
      const spacedBelow = notice.getBoundingClientRect().top - answer.getBoundingClientRect().bottom >= 4
      node.data = 'x'.repeat(200)
      range.selectNodeContents(notice)
      const longWordFits = [...range.getClientRects()].every(rect => rect.right <= card.getBoundingClientRect().right)
      node.data = text
      return { spacedBelow, splitWords, longWordFits }
    })()`)
    assert.deepEqual(layout, { spacedBelow: true, splitWords: [], longWordFits: true }, 'The limit follows the answer with room, wrapping only between words when they fit')
    assert.equal(fixture.turns(), 1, 'The first drag gets one Codex answer')
  }
  await sleep(350)
  writeFileSync(path, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  if (process.env.LIMIT_BEFORE) return
  const starts = fixture.starts()
  await select('baseDelayMs?: number', 'baseDelayMs')
  assert.equal(fixture.starts(), starts, 'A second drag starts no Claude process during its limit')
  if (fixture.mode === 'missing') {
    console.log('PASS Claude reset time without Codex or Retry')
    return
  }
  assert.equal(await ev(`${meaning}.textContent`), answer)
  assert.doesNotMatch(await ev(`${bubble}.innerText`), /Claude.*한도/)

  const ask = {
    choice: 'more',
    finding: { id: 'retry', file: 'src/api/retry.ts', line: 2, title: 'Retry count', severity: 'major', claim: 'A retry count can be zero.', message: 'Show what zero does.' },
    steps: [], files: [{ path: 'src/api/retry.ts', ref: 'head', from: 1, text: 'export type RetryOptions = { retries?: number }' }]
  }
  const finding = (requestId) => request('explain.ask', { ask: { ...ask, requestId }, cost: 'cost:fixture' })
  fixture.time(day)
  fixture.claudeMode('limit')
  const explained = await finding('fixture-explain')
  assert.equal(explained.answer, answer)
  assert.equal(explained.agentId, 'codex')
  assert.ok(fixture.starts() > starts, 'The finding itself hits the new day’s Claude quota')

  const beforeCheck = fixture.starts()
  fixture.time(2 * day)
  const done = waitForCheck()
  assert.equal((await request('explain.investigate', { cost: 'cost:fixture', ask: { ...ask, requestId: 'fixture-check', text: 'Check whether zero is valid.' } })).started, true)
  const checked = await done
  assert.equal(checked.verdict, 'confirmed')
  assert.equal(checked.answer, answer)
  assert.equal(checked.agentId, 'codex')
  assert.ok(fixture.starts() > beforeCheck, 'The check itself hits the new day’s Claude quota')
  assert.equal(storage.get('cost:fixture')?.by.explain.codex.output, 12)
  assert.equal(storage.get('cost:fixture')?.by.investigate.codex.output, 12)

  fixture.codexMode('signed-out')
  const signedOut = await finding('fixture-signed-out')
  assert.match(signedOut.error, /cli\.usageLimitUntil/)
  fixture.codexMode('limit')
  assert.match((await finding('fixture-both-limited')).error, /"agent":"Claude"/)
  await select('signal?: AbortSignal', 'signal')
  assert.match(await ev(`${meaning}.textContent`), /Claude.*한도.*3:10/)
  assert.equal(await ev(`${retry}.hidden`), true)
  fixture.codexMode('ok')
  fixture.choice = 'claude'
  assert.match((await finding('fixture-explicit')).error, /cli\.usageLimitUntil/)
  fixture.choice = 'codex'
  assert.match((await finding('fixture-explicit-codex')).error, /"agent":"Codex"/)
  await select('export type RetryOptions', 'export')
  assert.match(await ev(`${meaning}.textContent`), /Codex.*한도.*4:30/)
  assert.equal(await ev(`${retry}.hidden`), true)
  fixture.choice = 'auto'

  fixture.time(2 * day + 600_000)
  fixture.claudeMode('ok')
  await select('timeout?: number', 'timeout')
  assert.equal(await ev(`${meaning}.textContent`), 'Claude answered.')
  assert.equal(await ev(`!!${bubble}.querySelector('.agent-who')`), false)
  const recovered = await finding('fixture-recovered')
  assert.equal(recovered.answer, 'Claude answered.')
  assert.equal(recovered.agentId, undefined)
  fixture.claudeMode('ordinary')
  assert.match((await finding('fixture-ordinary')).error, /529 Overloaded/)
  console.log('PASS Claude limit, Codex answers, Claude reset, sign-in, explicit choice, ordinary error and cost')
}
