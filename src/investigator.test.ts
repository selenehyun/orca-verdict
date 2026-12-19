// 확인을 맡기기 against the fake CLI: routing, the read-only tool flags, progress lines, the verdict,
// the time limit and cancel.
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, test } from 'orca/testing'
import { routeMode, type ExplainAsk } from './explain'
import { ALLOWED_TOOLS, investigateArgs, investigatePrompt, Investigator, progressLines, toVerdict } from './investigator'
import { setLocale, text } from './i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

const STUB = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url))
const ask: ExplainAsk = {
  requestId: 'req-inv-1',
  choice: 'more',
  text: '실제로 배포된 크로매틱 번들에 retries 값이 있는지 확인해 봐',
  finding: { id: 'retry', title: 'retries', severity: 'warning', file: 'src/a.ts', line: 3, message: 'm', claim: 'retries가 3이에요.' },
  steps: [{ id: 'c1', kind: 'claim', text: 'retries가 3이에요.' }, { id: 's2', kind: 'code', path: 'src/a.ts', ref: 'head', line: 3, note: '여기서 정해요' }],
  files: [],
  stepId: 's2',
  mode: 'investigate'
}
let dir = ''
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})
async function make(mode: string, delay: number, totalMs?: number) {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'inv-')))
  const log = join(dir, 'log.jsonl')
  const inv = new Investigator({ command: [process.execPath, STUB, mode, String(delay), log], model: 'claude-sonnet-5-5', effort: 'medium', ...(totalMs ? { totalMs } : {}) })
  const lines = async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { spawn?: boolean; args?: string[]; cwd?: string; user?: string })
  return { inv, lines }
}

test('a request to check something is investigated; the quick choices and plain questions are explained', () => {
  for (const t of ['배포된 크로매틱 번들에 이 값이 있는지 확인해 봐', 'CI 로그 찾아봐', 'check the deployed bundle', '실제로 그런지 봐줘']) assert.equal(routeMode(t), 'investigate', t)
  for (const t of ['왜 이게 문제예요?', '', undefined, '이 함수는 누가 불러요?']) assert.equal(routeMode(t), 'explain', String(t))
})

test('read-only tools only: no Edit or Write, Bash only for gh reads, files confined to the workspace', () => {
  const args = investigateArgs('claude-sonnet-5-5', 'medium')
  const at = (flag: string) => args[args.indexOf(flag) + 1]
  assert.equal(at('--permission-mode'), 'dontAsk')
  assert.equal(at('--permission-prompts'), 'none')
  assert.equal(at('--tools'), 'Read,Grep,Glob,WebFetch,WebSearch,Bash')
  assert.ok(ALLOWED_TOOLS.includes('Read(./**)'))
  for (const t of ALLOWED_TOOLS.filter((t) => t.startsWith('Bash('))) assert.match(t, /^Bash\(gh (run|pr|release|repo) (list|view|checks|diff):\*\)$/, t)
  const denied = args.slice(args.indexOf('--disallowedTools') + 1, args.indexOf('--permission-mode'))
  for (const t of ['Edit', 'Write', 'NotebookEdit', 'Bash(gh api:*)']) assert.ok(denied.includes(t), t)
  assert.ok(!ALLOWED_TOOLS.some((t) => /Edit|Write|git |curl|find|rg/.test(t)))
  // WebFetch reaches only the hosts the person's own request links to.
  const fetches = investigateArgs('m', 'e', '이 빌드 봐줘 https://Main--abc.chromatic.com/x?y=1, https://user@ci.example.com./run (http://a.io)').filter((t) => t.startsWith('WebFetch'))
  assert.deepEqual(fetches, ['WebFetch(domain:main--abc.chromatic.com)', 'WebFetch(domain:ci.example.com)', 'WebFetch(domain:a.io)'])
  assert.deepEqual(investigateArgs('m', 'e', '배포된 번들 확인해 봐').filter((t) => t.startsWith('WebFetch')), [])
  assert.ok(investigatePrompt(ask).includes('walkthrough step ②: head:src/a.ts L3: 여기서 정해요'))
})

test('runs in the workspace, streams what it checks, ends in a verdict with evidence', async () => {
  const { inv, lines } = await make('ok', 10)
  const progress: string[] = []
  const r = await inv.run(ask, dir, (l) => progress.push(l))
  assert.equal(r.verdict, 'confirmed')
  assert.equal(r.answer, '배포된 번들에 그 값이 들어 있어요.')
  assert.deepEqual(r.evidence[0], { text: 'iframe.html에서 retries: 3', url: 'https://example.chromatic.com/iframe.html' })
  assert.deepEqual(progress.map(text), ['chromatic 빌드 목록 확인 중…', '웹 열기 https://example.chromatic.com/iframe.html'], 'its own line, else the tool; never the answer tool')
  const spawn = (await lines()).find((l) => l.spawn)!
  assert.equal(spawn.cwd, dir)
  assert.ok(spawn.args!.includes('dontAsk'))
})

test('no verdict, the time limit and cancel each end with a reason', async () => {
  const none = await make('noverdict', 5)
  assert.equal(text((await none.inv.run(ask, dir, () => {})).error), '결론 없이 끝남')
  await rm(dir, { recursive: true, force: true })
  const slow = await make('slow', 5, 300)
  assert.match(text((await slow.inv.run(ask, dir, () => {})).error), /시간 초과/)
  await rm(dir, { recursive: true, force: true })
  const c = await make('slow', 5)
  let progressed!: () => void
  const running = new Promise<void>((done) => (progressed = done))
  const p = c.inv.run(ask, dir, () => progressed())
  await running // it is checking something: cancel it mid-run
  assert.equal(c.inv.cancel('req-inv-1'), true)
  assert.equal(text((await p).error), '취소')
  assert.equal(c.inv.cancel('req-inv-1'), false)
})

test('verdict parsing: bad verdicts, non-http urls and long evidence', () => {
  assert.equal(text(toVerdict({ verdict: 'maybe', answer: 'x', evidence: [] }).error), '결론 없이 끝남')
  const v = toVerdict({ verdict: 'unknown', answer: '로그인이 필요해서 확인 못 했어요.', evidence: [{ text: 'a', url: 'javascript:alert(1)' }, ...Array(6).fill({ text: 'b' })] })
  assert.equal(v.verdict, 'unknown')
  assert.deepEqual(v.evidence[0], { text: 'a' })
  assert.equal(v.evidence.length, 4)
  assert.deepEqual(progressLines([{ type: 'text', text: '{"verdict":' }, { type: 'tool_use', name: 'Grep', input: { pattern: 'retries' } }]).map(text), ['찾기 "retries"'], 'JSON text is not a progress line')
  assert.deepEqual(progressLines([{ type: 'text', text: '로그 보는 중' }, { type: 'tool_use', name: 'Grep', input: { pattern: 'retries' } }]), ['로그 보는 중'], 'its own line wins')
})
