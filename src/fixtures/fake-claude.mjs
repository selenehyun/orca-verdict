// A stand-in for `claude -p --input-format stream-json --output-format stream-json`, for tests.
// node fake-claude.mjs <mode> <delayMs> <logFile> [...the real CLI's args, logged]
// A PR-mode warm-up (`fill "start"`) answers a start order and summaries.
// mode: ok | empty (every plan has no cues) | slow (the first cue, then the result once <logFile>.go exists) | slowwarm | signedout | die
// mode review: answers what <logFile>.rules.json (the REVIEW.md reader) or <logFile>.order.json (the refinement) holds; without it, an error (<logFile>.error.json's text).
// An `EXPLAIN REQUEST` turn answers walkthrough steps, one per delay (slow: the rest after 10 delays).
// A turn with `Their request:` is a check: a progress line, a tool call, then a verdict (slow: never ends;
// noverdict: ends without one).
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const [mode, delayArg, log, ...args] = process.argv.slice(2)
const delay = Number(delayArg)
const note = (o) => appendFileSync(log, JSON.stringify(o) + '\n')
note({ spawn: true, args, cwd: process.cwd(), path: process.env.PATH })
if (mode === 'die') {
  process.stderr.write('boom: cannot start\n')
  process.exit(3)
}
// The real CLI's cost fields (2.x): total_cost_usd adds up over the process, the rest is this turn's.
let spent = 0
const usage = (n, cost, model = 'claude-haiku-5-5') => {
  spent += cost
  const turn = { inputTokens: 2, outputTokens: 40, cacheReadInputTokens: 3000, cacheCreationInputTokens: 300, costUSD: cost }
  return { total_cost_usd: spent, duration_ms: 10 * n, usage: { input_tokens: 2, output_tokens: 40, cache_read_input_tokens: 3000, cache_creation_input_tokens: 300 }, modelUsage: { [model]: { ...turn, costUSD: spent } }, model_usage_since_last_result: { [model]: turn } }
}
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let turn = 0
// Turns are answered in order, one at a time, like the CLI.
let chain = Promise.resolve()
let closed = false
createInterface({ input: process.stdin }).on('close', () => (closed = true)).on('line', (line) => {
  const msg = JSON.parse(line)
  const user = msg.message.content
  const n = ++turn
  note({ turn: n, user })
  chain = chain.then(() => answer(n, user))
})

async function answer(n, user) {
  out({ type: 'system', subtype: 'init' })
  if (mode === 'behavior-slow') {
    process.once('SIGTERM', () => { note({ behaviorStopped: true }); process.exit(0) })
    note({ behaviorRunning: true })
    while (!existsSync(log + '.go')) await sleep(delay)
    out({ type: 'result', is_error: false, structured_output: { checks: [] } })
    return
  }
  if (mode === 'behavior' || mode === 'behavior-empty') {
    const failed = log + '.failed'
    if (mode === 'behavior' && !existsSync(failed)) {
      appendFileSync(failed, '')
      out({ type: 'result', is_error: true, result: 'temporary failure' })
    } else out({ type: 'result', is_error: false, structured_output: { checks: [] } })
    return
  }
  if (mode === 'review') {
    const file = `${log}.${args.some((arg) => arg.startsWith("You read a repository's REVIEW.md")) ? 'rules' : 'order'}.json`
    const error = `${log}.error.json`
    await sleep(delay)
    out(existsSync(file) ? { type: 'result', is_error: false, structured_output: JSON.parse(readFileSync(file, 'utf8')), ...usage(n, 0.001) } : { type: 'result', is_error: true, result: existsSync(error) ? JSON.parse(readFileSync(error, 'utf8')) : 'temporary failure' })
    return
  }
  if (mode === 'signedout') {
    await sleep(delay)
    out({ type: 'result', subtype: 'success', is_error: true, result: 'Invalid API key · Please run /login' })
    return
  }
  if (user.startsWith('EXPLAIN REQUEST')) return explain(user)
  if (user.includes('Their request:')) return investigate()
  const warm = user.includes('warm-up')
  // slowwarm: PR mode's structured warm-up takes 50 delays, every other turn one.
  if (mode === 'slowwarm' && user.includes('fill "start"')) await sleep(delay * 50)
  // PR mode's warm-up: a start order and hunk summaries, one of each invented (the director drops those).
  const plan = warm && user.includes('fill "start"')
    ? { cues: [], start: [{ path: 'src/api/client.ts', reason: '핵심 변경' }, { path: 'src/nope.ts', reason: '없는 파일' }, { path: 'src/api/client.test.ts', reason: '그 테스트' }], summaries: [{ hunk: 'src/api/client.ts#0', text: '재시도 횟수를 설정값으로 바꿔요' }, { hunk: 'src/nope.ts#0', text: 'x' }] }
    : user.startsWith('Explicit code explanation request.')
    ? { cues: [{ form: 'label', target: 'L5', text: mode === 'diagram' ? '선택의 흐름이에요.\n\n```mermaid\nflowchart LR\n  A[Read checkout configuration] --> B[Compare value against default]\n  B --> C[Use the selected value]\n```' : '수량을 0 이상으로 제한해요. 음수 수량 때문에 소계가 줄어들지 않아요.', durationMs: 4000, until: 'time', arrive: '', kind: '', basis: '', reason: '' }] }
    : user.includes('hunk lines:')
    ? // PR mode: one risk remark quoting the hunk, one quoting a line it does not have.
      { cues: [{ form: 'label', target: 'L2', text: '에러 · catch가 에러를 삼켜요', durationMs: 4000, until: 'time', arrive: '', kind: 'risk', basis: '} catch { return null }', reason: '실패가 null로 바뀌는지 보세요' }, { form: 'label', target: 'L3', text: '보안 · 지어낸 근거', durationMs: 4000, until: 'time', arrive: '', kind: 'risk', basis: 'eval(userInput) // not in the hunk', reason: 'x' }] }
    : warm || mode === 'empty'
    ? { cues: [] }
    : user.includes('rests on btn.launch')
      ? { cues: [{ form: 'label', target: 'btn.launch', text: '발사', durationMs: 2000, until: 'time' }, { form: 'ring', target: 'card', text: '이 카드가 지금 볼 지적', durationMs: 900, until: 'time' }] }
      : { cues: [{ form: 'highlight', target: 'L8', text: '이 범위가 지적 대상', durationMs: 1400, until: 'time' }, { form: 'label', target: 'L8', text: `근거 줄은 여기예요 (turn ${n})`, durationMs: 4000, until: 'time' }] }
  const text = JSON.stringify(plan)
  const cut = text.indexOf('},{') + 2 // the first cue complete, the second not yet
  out({ type: 'stream_event', event: { type: 'message_start', message: { usage: { cache_read_input_tokens: 3000 } } } })
  if (mode === 'slow' && !warm) {
    // Notes once each piece is in the pipe, and holds the rest until the test says go: no race with its deadline.
    await sleep(delay)
    await new Promise((done) => process.stdout.write(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(0, cut) } } }) + '\n', done))
    note({ sent: 'cue', turn: n })
    while (!existsSync(log + '.go') && !closed) await sleep(delay)
  } else {
    await sleep(delay)
    out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(0, Math.max(cut, 1)) } } })
  }
  out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(Math.max(cut, 1)) } } })
  out({ type: 'result', subtype: 'success', is_error: false, result: text, structured_output: plan, duration_api_ms: delay, ...usage(n, warm ? 0.0002 : 0.0005) })
  if (mode === 'slow' && !warm) process.stdout.write('', () => note({ sent: 'result', turn: n }))
}

async function explain(user) {
  const answer = user.includes('Math.max') ? 'Math.max가 없으면 음수 수량이 장바구니 소계에서 차감돼요.' : '5xx 응답도 fetch에서는 성공으로 끝나서 재시도 조건에 걸리지 않아요.'
  const steps = [
    { kind: 'claim', text: '답 안에 claim은 쓰면 안 돼요.' },
    { kind: 'code', path: 'src/api/client.ts', ref: 'head', line: 8, note: 'ok가 아닌 응답을 여기서 그대로 돌려줘요.', snippet: 'return res' },
    { kind: 'picture', text: 'not a step kind' },
    { kind: 'code', path: 'src/api/client.ts', ref: 'head', line: 8, note: 'ok가 아닌 응답을 그대로 돌려줘요.', snippet: 'return res' },
    { kind: 'trace', hops: [{ path: 'src/api/client.ts', ref: 'head', line: 3, note: '호출 시작', snippet: 'export async function get(url) {', symbol: 'get' }, { path: 'src/api/client.ts', ref: 'head', line: 8, note: '여기서 끝남', snippet: 'return res' }] }
  ]
  const text = JSON.stringify({ answer, steps })
  // Cut right after each step, so each one completes in its own piece.
  const cuts = []
  let depth = 0
  for (let i = text.indexOf('[') + 1; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) cuts.push(i + 1)
  }
  out({ type: 'stream_event', event: { type: 'message_start', message: {} } })
  let from = 0
  for (const [k, cut] of cuts.entries()) {
    await sleep(mode === 'slow' && k > 0 ? delay * 10 : delay)
    out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(from, cut) } } })
    from = cut
  }
  out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(from) } } })
  out({ type: 'result', subtype: 'success', is_error: false, result: text, structured_output: { answer, steps }, ...usage(turn, 0.004, 'claude-sonnet-5-5') })
}

async function investigate() {
  await sleep(delay)
  out({ type: 'assistant', message: { content: [{ type: 'text', text: 'chromatic 빌드 목록 확인 중…' }, { type: 'tool_use', name: 'Bash', input: { command: 'gh run list --workflow chromatic.yml' } }] } })
  await sleep(delay)
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebFetch', input: { url: 'https://example.chromatic.com/iframe.html' } }] } })
  if (mode === 'slow') return sleep(delay * 1000)
  await sleep(delay)
  const verdict = mode === 'noverdict' ? { answer: '' } : { verdict: 'confirmed', answer: '배포된 번들에 그 값이 들어 있어요.', evidence: [{ text: 'iframe.html에서 retries: 3', url: 'https://example.chromatic.com/iframe.html' }, { text: 'run 123: success' }] }
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'StructuredOutput', input: verdict }] } })
  out({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify(verdict), structured_output: verdict, total_cost_usd: 0.0123, usage: { input_tokens: 10, output_tokens: 200, cache_read_input_tokens: 3000, cache_creation_input_tokens: 500 }, modelUsage: { 'claude-sonnet-5-5': { inputTokens: 10, outputTokens: 200, cacheReadInputTokens: 3000, cacheCreationInputTokens: 500, costUSD: 0.0123 } }, duration_ms: delay * 3 })
}
