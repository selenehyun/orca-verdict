import { answer, hostAnswer, jsonBody, requestBody } from './wire.mjs'
// The flow's Orca boundary. Browser GitHub requests stay in gh-stub.js.
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { REVIEW_EXT, MCP_NAME } from '../../src/build.mjs'
import { agentEvents } from './agent-events.mjs'

const run = promisify(execFile)
const verdictCall = (e) => e.type === 'item.completed' && e.item?.type === 'mcp_tool_call' && e.item.server === MCP_NAME
const rejectedCall = (item) => item.status === 'failed' || item.error || item.result?.isError || item.result?.is_error
const diagnostic = (text) => /authorization|bearer|(?:access|refresh|id)[_-]?token|api[_ -]?key|secret|password|credential|cookie|auth\.json/i.test(text)
  ? '[redacted diagnostic]'
  : text.replace(/https?:\/\/\S+/gi, '[redacted URL]').replace(/[A-Za-z0-9_+=.\/-]{24,}/g, (word) =>
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(word) ? word : '[redacted value]'
    ).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 900)

function reportRejected(events, label, files) {
  const trim = (value) => {
    for (const [panel, file] of files) value = value.replaceAll(file, `<${panel} review>`)
    return diagnostic(value)
  }
  return events.filter(verdictCall).map((e) => e.item).filter(rejectedCall).map((item) => {
    const text = item.result?.content?.filter((part) => part.type === 'text').map((part) => part.text).join(' / ') || item.error?.message
    const detail = `${item.tool} — args: ${trim(JSON.stringify(item.arguments) ?? '(unavailable)')}; error: ${trim(text || '(unavailable)')}`
    console.log(`MCP CALL FAILED [${label}] ${detail}`)
    return detail
  })
}

export async function flowHost(root, temp, out) {
  assert.equal(process.env.HOME, join(temp, 'home'))
  const progress = process.env.VERDICT_FLOW_PROGRESS === '1'
  const sandbox = join(temp, 'verdict-sandbox')
  const fixture = (name) => JSON.parse(readFileSync(join(root, 'scripts/shots', name), 'utf8'))
  const rev = (ref) => execFileSync('git', ['rev-parse', ref], { cwd: sandbox, encoding: 'utf8' }).trim()
  const baseSha = rev('flow-base'), headSha = rev('HEAD')
  const review = fixture('sandbox-pr1-finding' + REVIEW_EXT)
  const github = { ...review.github, baseSha, headSha, mergeBase: baseSha }
  delete review.github // Local agent review, with the recorded PR available in the GitHub tab.
  review.repo = { base: baseSha, head: headSha, headSha, mergeBase: baseSha }
  review.createdBy = { agent: 'codex', sessionId: 'flow-session' }
  const first = review.findings[0]
  first.message += '\n\n' + 'Recorded review context for the discount branches. '.repeat(95)
  if (progress) first.explain = { steps: [{ id: 'discount-trace', kind: 'trace', hops: [{ path: first.file, ref: 'head', line: first.line, note: '할인 적용 후 합계를 확인합니다.' }] }], requests: [] }
  review.findings.push(
    { ...first, id: 'checkout', file: 'src/checkout.ts', line: 5, endLine: 5, title: 'Checkout discount input', message: 'Inspect the checkout call to discount.' },
    { ...first, id: 'format', file: 'src/text.ts', line: 2, endLine: 2, title: 'Amount formatting', message: 'Inspect displayed currency precision.' }
  )
  const dir = join(sandbox, '.orca', 'reviews')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, review.id + REVIEW_EXT)
  writeFileSync(file, JSON.stringify(review))
  const self = join(dir, 'flow-self' + REVIEW_EXT)
  const prFile = join(dir, 'flow-pr' + REVIEW_EXT)
  const files = new Map([['initial', file], ['reopened', file], ['self', self], ['pr', prFile]])
  const text = (path = file) => readFileSync(path, 'utf8')
  const bin = join(temp, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\necho flow: live gh is disabled >&2\nexit 1\n', { mode: 0o700 })
  process.env.PATH = bin + ':' + process.env.PATH
  const { default: activate, MCP_POINTER } = await import(join(out, 'worker.mjs'))
  const { contributes } = fixturePlugin(root)
  const launcher = contributes.mcpServers.find((s) => s.name === MCP_NAME)
  const ws = { id: 'flow', name: 'verdict-sandbox', path: sandbox, branch: 'flow', hostId: 'local' }
  // Orca addresses all editor frames of this contribution through the same host panel.
  const contribution = 'review'
  const agent = { terminalId: 'flow-agent', sessionId: 'flow-session', agent: 'codex', state: 'idle', stateStartedAt: 0, workspaceId: ws.id }
  const requests = new Map(), commands = new Map(), storage = new Map([['welcome.seen', true]]), posts = new Map(), logs = [], usage = [], listeners = new Set()
  const reported = new Set()
  let job, opened, unavailable, receiving = file
  let phase = 'plain'
  let permitSend, permitAnswer, readGuide = false
  let holdReload = false, permitReload, wakeWatcher = false, watcherOnly = false
  const agentEnv = { ...process.env, CODEX_HOME: process.env.VERDICT_FLOW_CODEX_HOME }
  delete process.env.VERDICT_FLOW_CODEX_HOME
  for (const key of ['VERDICT_FLOW_CODEX_HOME', 'CODEX_THREAD_ID', 'CODEX_SESSION_ID', 'CODEX_TOOL_CALL_ID', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED']) delete agentEnv[key]
  const decide = () => JSON.parse(text()).findings.map((f) => f.decision?.state ?? null)
  const steps = [['src/cart.ts', 10], ['src/cart.ts', 11], ['src/checkout.ts', 5]].map(([path, line]) => ({ path, line, ref: 'head', snippet: readFileSync(join(sandbox, path), 'utf8').split('\n')[line - 1] }))
  async function askMcp(name, args) {
    const child = run(process.execPath, launcher.args, { cwd: sandbox, env: { ...process.env, ...launcher.env }, timeout: 5000 })
    child.child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) + '\n')
    const reply = JSON.parse((await child).stdout)
    assert.ok(!reply.error && !reply.result.isError, JSON.stringify(reply))
    return reply.result.structuredContent
  }
  async function agentTurn(prompt) {
    assert.ok(prompt.includes(receiving), 'agent prompt did not name its own tab file: ' + receiving)
    if (unavailable) return { unavailable }
    const instructions = phase === 'handoff'
      ? 'Call review_get_decisions with the path above and confirm in one short sentence. Do not apply findings or edit files.'
      : phase === 'trace'
        ? 'For the walkthrough above, supply one trace step with these hops in order: ' + JSON.stringify(steps) + '. Add one short note to each hop. Start the first note with FLOW-TRACE. Do not run shell commands.'
        : 'Use review_get_explain_requests as asked, then review_answer with one short sentence starting with FLOW-ANSWER. Do not run shell commands.'
    const config = {
      model_reasoning_effort: 'low', approval_policy: 'never', web_search: 'disabled', 'features.plugins': false, 'features.apps': false, 'features.hooks': false,
      [`mcp_servers.${MCP_NAME}.command`]: process.execPath,
      [`mcp_servers.${MCP_NAME}.args`]: launcher.args,
      [`mcp_servers.${MCP_NAME}.env`]: { ...launcher.env, HOME: process.env.HOME, USERPROFILE: process.env.HOME },
      [`mcp_servers.${MCP_NAME}.cwd`]: sandbox,
      [`mcp_servers.${MCP_NAME}.required`]: true,
      // Only the fresh local review's allowlisted MCP tools can run without an interactive prompt.
      [`mcp_servers.${MCP_NAME}.default_tools_approval_mode`]: 'approve',
      [`mcp_servers.${MCP_NAME}.enabled_tools`]: ['review_guide', 'review_get_decisions', 'review_get_explain_requests', 'review_answer', 'review_add_explain_steps']
    }
    const args = ['exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--no-subagents', '--sandbox', 'read-only', '--json', '-m', 'gpt-6-luna', ...Object.entries(config).flatMap(([k, v]) => ['-c', k + '=' + (typeof v === 'object' && !Array.isArray(v) ? '{' + Object.entries(v).map(([a, b]) => a + '=' + JSON.stringify(b)).join(',') + '}' : JSON.stringify(v))]), '-']
    const panel = phase === 'handoff' ? 'reopened' : [...files].find(([, path]) => path === receiving)?.[0] ?? 'unknown'
    const label = `${phase}/${panel}`
    agent.state = 'working'
    try {
      const child = run('codex', args, { cwd: sandbox, env: agentEnv, timeout: 90_000, maxBuffer: 2 ** 20 })
      child.child.stdin?.on('error', () => {}) // A CLI that exits before reading stdin is reported by execFile.
      child.child.stdin?.end(prompt + '\n\n' + instructions)
      const { stdout } = await child
      const events = agentEvents(stdout)
      usage.push(...events.filter((e) => e.type === 'turn.completed').map((e) => e.usage))
      const rejected = reportRejected(events, label, files)
      const calls = events.filter(verdictCall).map((e) => e.item).filter((item) => item.status === 'completed' && !rejectedCall(item))
      const result = calls.findLast((call) => call.tool === 'review_get_decisions')?.result
      const decisions = result?.structured_content ?? result?.structuredContent
        ?? JSON.parse(result?.content?.find((part) => part.type === 'text')?.text ?? 'null')
      return { tools: calls.map((call) => call.tool), decisions, rejected }
    } catch (e) {
      // A failed CLI can still have delivered complete tool events before exiting.
      reportRejected(agentEvents(e.stdout), label, files)
      const output = (e.stderr ?? '') + '\n' + (e.stdout ?? '')
      const stderr = (e.stderr ?? '').split(/\r?\n/).filter(Boolean).map((line) =>
        /authorization|bearer|(?:access|refresh|id)[_-]?token|api[_ -]?key|secret|password|credential|cookie|auth\.json/i.test(line)
          ? '[redacted diagnostic line]'
          : line.replace(/https?:\/\/\S+/gi, '[redacted URL]').replace(/[A-Za-z0-9_+=.-]{24,}/g, '[redacted value]').replace(/[\x00-\x1f\x7f]/g, ' ')
      ).join(' / ').slice(0, 1200)
      const detail = `Codex exit ${e.code ?? e.signal ?? 'unknown'}; stderr: ${stderr || '(empty)'}`
      const reason = /^(ENOENT|EACCES|ENOEXEC|EPERM)$/.test(e.code) ? 'Codex CLI could not start'
        : /401|not logged in|sign.?in required|missing.*api key|run codex login|failed to (?:load|refresh).*auth/i.test(output) ? 'Codex authentication is unavailable'
        : /error finding codex home|could not (?:find|create|resolve).*codex.home|error loading config|unexpected argument|unrecognized subcommand|sandbox-exec|not allowed to execute/i.test(output) ? 'Codex CLI could not start'
        : /failed to connect|error sending request|network (?:error|unreachable)|failed to resolve|dns error|stream disconnected|connection refused/i.test(output) && !/failed to connect to MCP/i.test(output) ? 'Codex model network is unavailable'
        : undefined
      if (reason) return { unavailable: (unavailable = reason + ' (' + detail + ')') }
      return { error: detail }
    } finally {
      agent.state = 'idle'
      for (const fn of listeners) fn(agent)
    }
  }
  const log = (line) => logs.push(String(line))
  activate({
    log, settings: { get: async (key) => key === 'agentRunner' ? 'codex' : undefined, onDidChange: () => ({ dispose() {} }) },
    storage: { keys: async () => [...storage.keys()], get: async (key) => storage.get(key), set: async (key, value) => { jsonBody(value); storage.set(key, value) }, delete: async (key) => void storage.delete(key), onDidChange: () => ({ dispose() {} }) },
    events: { on: (name, fn) => (name === 'agent.status.changed' && listeners.add(fn), { dispose: () => listeners.delete(fn) }) },
    hooks: { on: () => ({ dispose() {} }) },
    panels: { handle: (name, fn) => requests.set(name, fn), post: (name, input, to) => {
      if (input !== undefined) answer(name, input)
      if (!to?.panel || to.panel === contribution) for (const queue of posts.values()) queue.push({ name, input })
    } },
    commands: { register: (name, fn) => commands.set(name, fn) },
    host: { async call(name, input) {
      switch (name) {
        case 'workspace.list': return { workspaces: [ws] }
        case 'workspace.readContext': return { workspaceId: ws.id }
        case 'workspace.open': case 'statusBar.update': return {}
        case 'notifications.show': log('notification: ' + input.title + ' ' + input.body); return {}
        case 'editor.open': opened = join(sandbox, input.path); assert.equal(opened, file); return {}
        case 'agents.list': return { agents: [agent] }
        case 'agent.listSessions': return { sessions: [] }
        case 'terminal.list': return { terminals: [{ id: agent.terminalId }], truncated: false }
        case 'terminal.sendText': case 'agent.launch': {
          const prompt = input.text ?? input.prompt
          if (prompt.length > 4096) throw Object.assign(new Error('terminal input exceeds 4096 characters'), { code: 'too_large' })
          if (progress) {
            const args = JSON.parse(prompt.split('review_get_explain_requests with ')[1].split(' for the full question')[0])
            await new Promise((resolve) => { permitSend = resolve })
            job = (async () => {
              if (!readGuide) { await askMcp('review_guide', {}); readGuide = true }
              const { requests } = await askMcp('review_get_explain_requests', args)
              assert.equal(requests[0].requestId, args.requestId)
              await new Promise((resolve) => { permitAnswer = resolve })
              const answer = '음수 합계가 결제에 전달되지 않도록 막습니다.'
              if (requests[0].kind === 'trace') await askMcp('review_add_explain_steps', {
                ...args, answers: [args.requestId], steps: [{ kind: 'trace', hops: [{ ...steps[0], note: answer }] }]
              })
              else await askMcp('review_answer', { ...args, text: `${answer}\n\n**검증 순서**\n\n\`\`\`mermaid\nflowchart LR\n  A[Discount] --> B[Total]\n\`\`\`\n\n${'할인 전후 값을 순서대로 확인합니다.\n\n'.repeat(14)}검토가 끝났습니다.` })
              for (const fn of listeners) fn({ ...agent, state: 'idle' })
            })().catch((e) => ({ error: e.message }))
          } else job = agentTurn(prompt).catch((e) => ({ error: e.message }))
          return { accepted: true, terminalId: agent.terminalId }
        }
        default: throw new Error('headless host: ' + name)
      }
    } }
  })
  // The worker writes a pointer relative to its bundled entry, just as in Orca.
  mkdirSync(join(temp, 'mcp'))
  mkdirSync(join(temp, 'src'))
  for (const entry of ['mcp/server.mjs', 'mcp/tools.mjs', 'src/build.mjs']) copyFileSync(join(root, entry), join(temp, entry))
  const rpc = async ({ name, input, panel }) => {
    const path = files.get(panel)
    assert.ok(path, 'unknown flow panel')
    if (name === 'host.read') { posts.set(panel, []); reported.delete(panel); return text(path) }
    if (name === 'host.write') {
      const disk = text(path)
      if (disk !== input.base) return { disk }
      writeFileSync(path + '.tmp', input.text)
      renameSync(path + '.tmp', path)
      return {}
    }
    // Simulate an external file replacement whose host watcher has not notified the open editor.
    if (name === 'host.events') {
      const events = posts.get(panel).splice(0)
      const update = { text: !progress || wakeWatcher ? text(path) : undefined, posts: watcherOnly ? events.filter(({ name }) => name !== 'review.diskChanged') : events }
      wakeWatcher = false
      return update
    }
    const fn = requests.get(name)
    if (!fn || /^gh\./.test(name)) throw new Error('headless request unavailable: ' + name)
    if (name === 'agent.ask') receiving = path
    try {
      const keep = name === 'review.reload' && holdReload
      if (keep) holdReload = false
      if (input !== undefined) requestBody(input)
      const result = hostAnswer(name, await fn(input, { panel: { id: contribution, surface: 'editor' } }))
      if (name === 'review.status' && input.review) reported.add(panel)
      if (keep) await new Promise((resolve) => { permitReload = resolve })
      return result
    } catch (e) { log(name + ': ' + e.message); throw e }
  }
  return { rpc, logs, usage, decide, steps, reported: (panel) => reported.has(panel), read: (panel) => JSON.parse(text(files.get(panel))),
    holdReload: (watchOnly) => { holdReload = true; watcherOnly = watchOnly },
    reloadHeld: () => !!permitReload,
    releaseReload: () => { permitReload?.(); permitReload = undefined },
    wakeWatcher: () => { wakeWatcher = true },
    saveOtherTab: () => writeFileSync(file, JSON.stringify({ ...JSON.parse(text()), summary: 'A separate tab saved this review.' })),
    releaseSend: () => { if (permitSend) { const release = permitSend; permitSend = undefined; release(); return true } },
    releaseAnswer: () => { if (permitAnswer) { const release = permitAnswer; permitAnswer = undefined; release(); return true } },
    seedTabs() {
    writeFileSync(self, JSON.stringify({ ...review, id: 'flow-self', title: 'Sandbox self-review' }))
    writeFileSync(prFile, JSON.stringify({ ...review, id: 'flow-pr', title: 'Sandbox PR review', github }))
  }, job: () => job, phase: (value) => { phase = value; job = undefined; receiving = file },
    async open() {
      opened = undefined
      await commands.get('review.openLatest')()
      assert.equal(opened, file, 'open-latest did not open the seeded review')
      for (let i = 0; i < 50 && !existsSync(MCP_POINTER); i++) await new Promise((r) => setTimeout(r, 20))
      assert.ok(existsSync(MCP_POINTER), 'worker did not register the MCP launcher')
    }, finish: () => commands.get('review.finish')() }
}

function fixturePlugin(root) {
  return JSON.parse(readFileSync(join(root, 'orca-plugin.json'), 'utf8'))
}
