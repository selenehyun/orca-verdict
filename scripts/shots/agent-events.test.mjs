import assert from 'node:assert/strict'
import test from 'node:test'
import { agentEvents } from './agent-events.mjs'

test('a broken NDJSON line does not hide completed agent events', () => {
  const failure = { type: 'item.completed', item: { type: 'mcp_tool_call', status: 'failed' } }
  const completion = { type: 'turn.completed' }
  const stdout = [JSON.stringify(failure), '{"broken":', JSON.stringify(completion)].join('\n')
  assert.deepEqual(agentEvents(stdout), [failure, completion])
})
