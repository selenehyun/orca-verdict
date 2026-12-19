// Test stub for `codex exec --json`: echoes its args, reads the prompt from stdin, answers like codex 0.179
// (a dropped stream prints `error` events and the turn goes on).
const args = process.argv.slice(2)
let input = ''
process.stdin.on('data', (d) => (input += d))
process.stdin.on('end', () => {
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')
  out({ type: 'thread.started', thread_id: 't1' })
  out({ type: 'turn.started' })
  if (input.includes('FAIL')) return out({ type: 'turn.failed', error: { message: 'model not found' } })
  out({ type: 'error', message: 'Reconnecting... 1/5 (stream disconnected before completion)' })
  if (input.includes('GONE')) return process.exit(1)
  out({ type: 'item.started', item: { id: 'i0', type: 'command_execution', command: 'rg retries' } })
  out({ type: 'item.completed', item: { id: 'i1', type: 'agent_message', text: JSON.stringify({ args, prompt: input.slice(0, 40) }) } })
  out({ type: 'turn.completed', usage: { input_tokens: 1000, cached_input_tokens: 800, output_tokens: 20, reasoning_output_tokens: 5 } })
})
