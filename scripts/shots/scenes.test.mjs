import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse, split } from './scenes.mjs'

test('every scene is in exactly one shard, for any number of shards', () => {
  const lines = readFileSync(new URL('./scenes.txt', import.meta.url), 'utf8').split('\n').filter((line) => line.includes('real.mjs '))
  const commands = lines.map((line) => line.replace(/^\d+ /, '')).sort()
  assert.equal(new Set(commands).size, commands.length)
  for (const shards of [1, 5, 12, 20]) {
    assert.deepEqual(split(parse(lines.join('\n')), shards).flat().map((scene) => scene.command).sort(), commands)
  }
})

test('shards are balanced by the measured seconds', () => {
  const scenes = parse('# note\n\n9 a\n5 b\n4 c\n3 d\n3 e')
  assert.deepEqual(split(scenes, 2).map((shard) => shard.map((scene) => scene.command)), [['a', 'd'], ['b', 'c', 'e']])
  assert.throws(() => parse('node a.mjs'), /measured seconds/)
})
