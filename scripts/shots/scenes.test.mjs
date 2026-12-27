import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { choose, jobs, parse, split } from './scenes.mjs'

test('every scene is in exactly one shard, for any number of shards', () => {
  const lines = readFileSync(new URL('./scenes.txt', import.meta.url), 'utf8').split('\n').filter((line) => line.includes('real.mjs '))
  const commands = lines.map((line) => line.replace(/^\d+ /, '')).sort()
  assert.equal(new Set(commands).size, commands.length)
  for (const shards of [1, 5, 12, 20]) {
    assert.deepEqual(split(parse(lines.join('\n')), shards).flat().map((scene) => scene.command).sort(), commands)
  }
})

test('every listed scene is one the harness knows: a wrong name would play nothing and pass', () => {
  const at = new URL('./', import.meta.url)
  const code = readdirSync(at).filter((file) => /^real\.mjs$|-scene\.mjs$/.test(file)).map((file) => readFileSync(new URL(file, at), 'utf8')).join('\n')
  const names = parse(readFileSync(new URL('scenes.txt', at), 'utf8')).flatMap(({ command }) => command.match(/real\.mjs \S+ \S+ \S+ (?:gh )?(\S+)/)?.[1] ?? [])
  assert.ok(names.length > 100)
  assert.deepEqual(names.filter((name) => !code.includes(`'${name}'`)), [])
})

test('shards are balanced by the measured seconds', () => {
  const scenes = parse('# note\n\n9 a\n5 b\n4 c\n3 d\n3 e')
  assert.deepEqual(split(scenes, 2).map((shard) => shard.map((scene) => scene.command)), [['a', 'd'], ['b', 'c', 'e']])
  assert.throws(() => parse('node a.mjs'), /measured seconds/)
})

test('a choice takes the matching scenes once, and fails when any pattern matches nothing', () => {
  const scenes = parse('9 a ask\n5 a ask-delete\n4 b viewed')
  const names = (patterns) => choose(scenes, patterns).map((scene) => scene.command)
  assert.deepEqual(names(''), ['a ask', 'a ask-delete', 'b viewed'])
  assert.deepEqual(names('ask$, viewed'), ['a ask', 'b viewed'])
  assert.deepEqual(names('ask,delete'), ['a ask', 'a ask-delete'])
  assert.throws(() => names('ask,typo'), /matches: typo/)
  for (const empty of ['ask,', ' ', ',']) assert.throws(() => names(empty), /empty scene pattern/)
})

test('a choice gets only the jobs its seconds need', () => {
  assert.equal(jobs(parse('20 a\n30 b')), 1)
  assert.equal(jobs(parse('200 a\n101 b')), 2)
  assert.equal(jobs(parse('9000 a')), 12)
})
