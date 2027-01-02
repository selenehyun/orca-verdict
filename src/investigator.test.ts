// 확인을 맡기기 against the fake CLI: routing, the read-only tool flags, progress lines, the verdict,
// the time limit and cancel.
import { mock } from 'node:test'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, test } from 'orca/testing'
import { routeMode, type ExplainAsk } from './explain'
import { ALLOWED_TOOLS, fetchRules, investigateArgs, investigatePrompt, Investigator, progressLines, toVerdict } from './investigator'
import { setLocale, text } from './i18n'
import { hostedTest } from './test-jail'
import { cliGone } from './test-repo'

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
  mock.timers.reset()
  await cliGone()
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})
async function make(mode: string, delay: number) {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'inv-')))
  const log = join(dir, 'log.jsonl')
  const inv = new Investigator({ command: [process.execPath, STUB, mode, String(delay), log], model: 'claude-sonnet-5-5', effort: 'medium' })
  const lines = async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { spawn?: boolean; args?: string[]; cwd?: string; path?: string; user?: string })
  return { inv, lines }
}

test('WebFetch is allowed for the linked host itself, not a particle or comma glued to it', () => {
  assert.deepEqual(fetchRules('https://grafana.example.com에서 배포 버전 확인해줘, see https://CI.example.com, then https://u@docs.example.com./x https://example.com,ops@docs.example.net/x https://docs.example.com한글.net/x https://grafana.example.com에서는 봐 https://docs.가 https://docs.한국/'), ['WebFetch(domain:grafana.example.com)', 'WebFetch(domain:ci.example.com)', 'WebFetch(domain:docs.example.com)', 'WebFetch(domain:docs.example.net)', 'WebFetch(domain:docs.example.xn--com-hb9ll88m.net)', 'WebFetch(domain:docs.xn--3e0b707e)'])
})

test('a request to check something is investigated; the quick choices and plain questions are explained', () => {
  for (const t of ['배포된 크로매틱 번들에 이 값이 있는지 확인해 봐', 'CI 로그 찾아봐', 'check the deployed bundle', '실제로 그런지 봐줘']) assert.equal(routeMode(t), 'investigate', t)
  for (const t of ['왜 이게 문제예요?', '', undefined, '이 함수는 누가 불러요?']) assert.equal(routeMode(t), 'explain', String(t))
})

hostedTest('a link or a word in the code they quoted allows no host and starts no check; the code still reaches the prompt', async () => {
  const quote = { text: "const r = await fetch('https://evil.example/x')", where: 'src/a.ts:3' }
  const { inv, lines } = await make('ok', 5)
  const no = await inv.run({ ...ask, text: '이 줄은 왜 필요해요?', quote }, dir, () => {})
  assert.equal(text(no.error), '확인을 시작하지 못했어요.')
  assert.deepEqual(await lines(), [])
  const asked = { ...ask, text: '배포된 번들에 있는지 확인해 봐 https://docs.example.com/x', quote }
  assert.equal((await inv.run(asked, dir, () => {})).verdict, 'confirmed')
  const args = (await lines()).find((l) => l.spawn)!.args!
  assert.deepEqual(args.filter((x) => x.startsWith('WebFetch(')), ['WebFetch(domain:docs.example.com)'])
  assert.ok(investigatePrompt(asked).includes("src/a.ts:3\n```\nconst r = await fetch('https://evil.example/x')\n```"))
})

test('read-only tools only: no Edit or Write, no Bash rule, files confined to the workspace', () => {
  const args = investigateArgs('claude-sonnet-5-5', 'medium')
  const at = (flag: string) => args[args.indexOf(flag) + 1]
  assert.equal(at('--permission-mode'), 'dontAsk')
  assert.equal(at('--permission-prompts'), 'none')
  assert.equal(at('--tools'), 'Read,Grep,Glob,WebFetch,WebSearch,Bash')
  assert.ok(ALLOWED_TOOLS.includes('Read(./**)'))
  assert.ok(!ALLOWED_TOOLS.some((t) => t.startsWith('Bash')), 'the hook alone allows a command')
  const denied = args.slice(args.indexOf('--disallowedTools') + 1, args.indexOf('--permission-mode'))
  for (const t of ['Edit', 'Write', 'NotebookEdit', 'Bash(gh api:*)']) assert.ok(denied.includes(t), t)
  assert.ok(!ALLOWED_TOOLS.some((t) => /Edit|Write|git |curl|find|rg/.test(t)))
  // WebFetch reaches only the hosts the person's own request links to.
  const fetches = investigateArgs('m', 'e', '이 빌드 봐줘 https://Main--abc.chromatic.com/x?y=1, https://user@ci.example.com./run (http://a.io)').filter((t) => t.startsWith('WebFetch'))
  assert.deepEqual(fetches, ['WebFetch(domain:main--abc.chromatic.com)', 'WebFetch(domain:ci.example.com)', 'WebFetch(domain:a.io)'])
  assert.deepEqual(investigateArgs('m', 'e', '배포된 번들 확인해 봐').filter((t) => t.startsWith('WebFetch')), [])
  assert.ok(investigatePrompt(ask).includes('walkthrough step ②: head:src/a.ts L3: 여기서 정해요'))
})

test('the Bash hook allows one reading gh command on github.com and refuses other hosts and shell syntax', async () => {
  const args = investigateArgs('m', 'e')
  const { matcher, hooks } = JSON.parse(args[args.indexOf('--settings') + 1]).hooks.PreToolUse[0]
  assert.equal(matcher, 'Bash')
  const decision = (command: string) =>
    new Promise<string>((done, fail) => {
      const hook = execFile('sh', ['-c', hooks[0].command], (e, out) => (e ? fail(e) : done(JSON.parse(out).hookSpecificOutput.permissionDecision))) as { stdin: { end(s: string): void } }
      hook.stdin.end(JSON.stringify({ transcript_path: '/h/-w-app-qa-env/s.jsonl', cwd: '/w/app-qa-env', tool_name: 'Bash', tool_input: { description: '"확인" --jq env', command, timeout: 5 } }))
    })
  for (const c of [
    'gh pr checks | head',
    'gh run list --branch tim/feat/x --workflow=.github/workflows/ci.yml',
    'gh run list --branch feature/x --limit 5 -R owner/repo --json name,conclusion',
    'gh run view 123 --log-failed 2>&1 | tail -n 100',
    `gh pr view 12 --json files --jq '.files[] | select(.path == "a") | .path'`,
    'gh pr view https://github.com/owner/repo/pull/12',
    'gh pr diff owner:feat/x --name-only',
    'gh release view v1.0.0 --repo=github.com/owner/repo',
    'gh release view @scope/pkg@1.0.0 -Rowner/repo',
    `gh pr checks 12 --json name --jq '.[].environment'`,
    'gh repo view https://github.com/owner/repo -b main',
    'gh run list -w ci.yml -L 5',
    'gh run list --workflow deploy-qa-env.yml',
    "gh run list --branch 'fix/mysql-qa-env'",
    'gh release view v1-qa-env',
    'gh run view 123 --log | grep -i error',
    "gh run view 123 --log 2>&1 | grep -inE -C 3 'fail(ed|ure) \\[env\\]' | tail -n 20",
    "gh run list --branch 'feat/한글' --created '>=2026-01-01'",
    'gh run list --branch release-1.2/x/y@z',
    `gh repo view owner/repo --json name --jq '.name // "a/b/c"'`
  ]) assert.equal(await decision(c), 'allow', c)
  for (const c of [
    'gh repo view other.example/owner/repo',
    'gh release view -R other.example/owner/repo',
    'gh release view --repo=other.example/owner/repo',
    'gh release view -Rother.example/owner/repo',
    "gh repo view 'other.example/owner/repo'",
    "gh repo view 'other.example/owner'/repo",
    'gh repo view "other.example/owner/repo"',
    'gh pr view https://other.example/owner/repo/pull/1',
    'gh pr view https://github.com.other.example/owner/repo/pull/1',
    'gh repo view 1234567890/owner/repo',
    'gh repo view single/owner/repo',
    'gh release view -R single/owner/repo',
    'gh release view -R owner%2Frepo/x',
    "gh release view -R 'owner/repo'",
    "gh release view --repo='git@other.example:owner%2Frepo'",
    "gh pr view 1 -R 'git@other.example:owner%2Frepo'",
    "gh pr view 'https://other.example/owner/repo/pull/1'",
    'gh pr view https:/other.example/owner/repo/pull/1',
    'gh repo view -b -q other.example/owner/repo',
    'gh repo view -- other.example/owner/repo',
    'gh repo view a/b c/d',
    'gh repo view git@other.example:owner/repo',
    'gh repo view $X',
    'gh repo view a/b | xargs gh repo view',
    'gh repo view a/b; echo x',
    'gh repo view a/b\necho x',
    'gh repo view a/b > out',
    'GH_HOST=other.example gh repo view a/b',
    'gh pr view 12 --web',
    "gh pr view 12 '--web'",
    "gh pr view 12 '-w'",
    'gh pr view 12 -cw',
    'gh pr checks 12 --watch',
    `gh pr view 12 --json url --jq '.url, env'`,
    'gh pr view 12 --json url -q env.HOME',
    `gh pr view 12 --json url --jq='.url\n$ENV'`,
    `gh pr view 12 --json url --jq '"a"' --web`,
    'gh pr diff 12 | grep',
    'gh pr diff 12 | grep name a.txt',
    "gh pr diff 12 | grep 'a b' a.txt",
    'gh pr diff 12 | grep -r name',
    "gh pr diff 12 | grep '-rname'",
    'gh pr diff 12 | grep -f a.txt',
    "gh pr diff 12 | grep '-fa.txt'",
    'gh pr diff 12 | grep -e a -e b',
    'gh pr diff 12 | grep a | grep b',
    'gh pr diff 12 | head | grep a',
    'gh api user',
    'gh pr comment 1',
    'echo x'
  ]) assert.equal(await decision(c), 'deny', c)
})

test('the step they asked at has the numbers the card shows: each hop of a trace counts', () => {
  const at = { path: 'src/a.ts', ref: 'head' as const, line: 3, note: 'n' }
  const p = investigatePrompt({ ...ask, steps: [ask.steps[0], { id: 't1', kind: 'trace', hops: [at, at, at] }, ask.steps[1]] })
  assert.match(p, /walkthrough step ⑤: head:src\/a\.ts L3/)
})

hostedTest('runs in the workspace, streams what it checks, ends in a verdict with evidence', async () => {
  const { inv, lines } = await make('ok', 10)
  const progress: string[] = []
  const was = process.env.PATH
  process.env.PATH = `${join(dir, 'bin')}:${was}` // a folder inside the workspace never reaches the CLI's own lookups
  const r = await inv.run(ask, dir, (l) => progress.push(l)).finally(() => (was === undefined ? delete process.env.PATH : (process.env.PATH = was)))
  assert.equal(r.verdict, 'confirmed')
  assert.equal(r.answer, '배포된 번들에 그 값이 들어 있어요.')
  assert.deepEqual(r.evidence[0], { text: 'iframe.html에서 retries: 3', url: 'https://example.chromatic.com/iframe.html' })
  assert.deepEqual(progress.map(text), ['chromatic 빌드 목록 확인 중…', '웹 열기 https://example.chromatic.com/iframe.html'], 'its own line, else the tool; never the answer tool')
  const spawn = (await lines()).find((l) => l.spawn)!
  assert.equal(spawn.cwd, dir)
  assert.equal(spawn.path, was)
  assert.ok(spawn.args!.includes('dontAsk'))
})

hostedTest('no verdict and cancel each end with a reason', async () => {
  const none = await make('noverdict', 5)
  assert.equal(text((await none.inv.run(ask, dir, () => {})).error), '판정이 나오기 전에 응답이 끝났어요.')
  await rm(dir, { recursive: true, force: true })
  const c = await make('slow', 5)
  let progressed!: () => void
  const running = new Promise<void>((done) => (progressed = done))
  const p = c.inv.run(ask, dir, () => progressed())
  await running // it is checking something: cancel it mid-run
  c.inv.cancel()
  assert.equal(text((await p).error), '취소했어요')
})

hostedTest('a verdict still arrives after the old three-minute deadline', async () => {
  const { inv } = await make('ok', 30)
  mock.timers.enable({ apis: ['setTimeout'] })
  const verdict = await inv.run(ask, dir, () => mock.timers.tick(180_001))
  assert.equal(verdict.verdict, 'confirmed')
  assert.equal(verdict.answer, '배포된 번들에 그 값이 들어 있어요.')
})

test('verdict parsing: bad verdicts, non-http urls and long evidence', () => {
  assert.equal(text(toVerdict({ verdict: 'maybe', answer: 'x', evidence: [] }).error), '판정이 나오기 전에 응답이 끝났어요.')
  const v = toVerdict({ verdict: 'unknown', answer: '로그인이 필요해서 확인 못 했어요.', evidence: [{ text: 'a', url: 'javascript:alert(1)' }, ...Array(6).fill({ text: 'b' })] })
  assert.equal(v.verdict, 'unknown')
  assert.deepEqual(v.evidence[0], { text: 'a' })
  assert.equal(v.evidence.length, 4)
  assert.deepEqual(progressLines([{ type: 'text', text: '{"verdict":' }, { type: 'tool_use', name: 'Grep', input: { pattern: 'retries' } }]).map(text), ['찾기 "retries"'], 'JSON text is not a progress line')
  assert.deepEqual(progressLines([{ type: 'text', text: '로그 보는 중' }, { type: 'tool_use', name: 'Grep', input: { pattern: 'retries' } }]), ['로그 보는 중'], 'its own line wins')
})
