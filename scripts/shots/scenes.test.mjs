import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { elsewhere } from '../../src/hosted.mjs'
import { choose, jobs, parse, runScene, runScenes, sceneBudget, split } from './scenes.mjs'

test('every scene is in exactly one shard, for any number of shards', () => {
  const lines = readFileSync(new URL('./scenes.txt', import.meta.url), 'utf8').split('\n').filter((line) => line.includes('real.mjs '))
  const commands = lines.map((line) => line.replace(/^\d+!?@? /, '')).sort()
  assert.equal(new Set(commands).size, commands.length)
  for (const shards of [1, 5, 12, 20]) {
    assert.deepEqual(split(parse(lines.join('\n')), shards).flat().map((scene) => scene.command).sort(), commands)
  }
})

// Scenes that check nothing: shots.sh, inputs.sh, align.sh and waits.sh take pictures with them, parts.sh and flow.mjs run their
// own, and tabswitch prints a log. A scene that checks something goes in scenes.txt instead.
const BY_HAND = ['gh files', 'gh apart', 'gh comment', 'gh submit', 'gh resolve', 'gh finding', 'gh dialog', 'gh filecomment', 'gh ask', 'gh inputs', 'gh align', 'gh waits', 'gh diff', 'gh norepo', 'gh handoff', 'parts', 'flow', 'tabswitch']

test('scenes.txt runs every scene of the harness but those by hand, and names no other', () => {
  const at = new URL('./', import.meta.url)
  const code = readFileSync(new URL('real.mjs', at), 'utf8')
  const names = (value) => [
    ...code.matchAll(new RegExp(`${value} === '([\\w-]+)'`, 'g')),
    ...[...code.matchAll(new RegExp(`\\[([^\\]\\n]+)\\]\\.includes\\(${value}\\)`, 'g'))].flatMap(([, list]) => [...list.matchAll(/'([\w-]+)'/g)])
  ].map(([, name]) => name)
  const known = new Set([...names('process\\.argv\\[5\\]').filter((name) => name !== 'gh'), ...names('\\bscene').map((name) => `gh ${name}`)])
  // Scenes behind `gh` in files of their own.
  for (const name of ['screens', 'make-screens', 'find-stories', 'make-setup']) if (names('process\\.argv\\[6\\]').includes(name)) known.add(`gh ${name}`)
  const listed = parse(readFileSync(new URL('scenes.txt', at), 'utf8')).flatMap(({ command }) => command.match(/real\.mjs \S+ \S+ \S+ ((?:gh )?\S+)/)?.[1] ?? [])
  assert.deepEqual([...known].filter((name) => !listed.includes(name) && !BY_HAND.includes(name)), [], 'in real.mjs, but in neither list')
  assert.deepEqual([...listed, ...BY_HAND].filter((name) => !known.has(name)), [], 'in a list, but not in real.mjs')
})

test('shards are balanced by the measured seconds', () => {
  const scenes = parse('# note\n\n9 a\n5 b\n4 c\n3 d\n3 e')
  assert.deepEqual(split(scenes, 2).map((shard) => shard.map((scene) => scene.command)), [['a', 'd'], ['b', 'c', 'e']])
  assert.throws(() => parse('node a.mjs'), /measured seconds/)
})

test('a solo scene runs alone and the remaining scenes share the workers', async () => {
  const active = new Set()
  const overlaps = new Map()
  const scenes = parse('9 a\n8! b\n7 c\n6 d')
  const results = await runScenes(scenes, 2, async ({ command }) => {
    active.add(command)
    await Promise.resolve()
    overlaps.set(command, [...active].sort())
    active.delete(command)
    return command
  })
  assert.deepEqual(results, ['a', 'b', 'c', 'd'])
  assert.deepEqual([...overlaps], [['b', ['b']], ['a', ['a', 'c']], ['c', ['c']], ['d', ['d']]])
})

test('a shard deadline must fit in a Node timer', () => {
  assert.equal(sceneBudget('2147483648', 1), 2147483647)
  assert.throws(() => sceneBudget('2147483649', 1), /exceeds the maximum timer delay/)
})

test('an expired shard starts neither its solo nor its queued scenes', async () => {
  const results = await runScenes(parse('9! solo\n8 queued'), 2, () => assert.fail('started after the cutoff'), 0)
  assert.deepEqual(results, [])
})

test('an exit failure and a handled timeout keep their own logs and the shard goes on', { skip: elsewhere }, async () => {
  const output = mkdtempSync(join(tmpdir(), 'verdict-scene-results-'))
  try {
    writeFileSync(join(output, 'main.js'), '')
    const scenes = parse([
      `1 node -e 'console.log("expired"); process.on("SIGTERM", () => process.exit(0)); setInterval(() => {}, 100)'`,
      `1 node -e 'console.error("broken"); process.exit(1)'`,
      `1 node -e 'console.log("passed")'`
    ].join('\n'))
    const results = await runScenes(scenes, 1, (scene, i) => runScene(scene, String(i), output, 1000))
    assert.deepEqual(results.map((result) => result.ok), [false, false, true])
    const log = (i) => readFileSync(join(output, 'failed', String(i), 'log.txt'), 'utf8')
    assert.match(log(0), /^expired\n[\s\S]+\(timeout\)\n$/)
    assert.match(log(1), /^broken\n[\s\S]+\(1\)\n$/)
    assert.equal(existsSync(join(output, 'failed', '2')), false)
    const deadline = Date.now() + 1000
    const cutoff = await runScenes(scenes.slice(0, 2), 1, (scene, i) => runScene(scene, String(i + 3), output, 10_000, deadline), deadline)
    assert.deepEqual(cutoff.map((result) => result.ok), [false])
    assert.match(log(3), /^expired\n[\s\S]+\(shard deadline\)\n$/)
    assert.equal(existsSync(join(output, 'failed', '4')), false)
  } finally {
    rmSync(output, { recursive: true, force: true })
  }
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

test('anchored choices see explicit HOME and do not see the execution-only marker', () => {
  const scenes = parse('7@ GH=checkout node example.mjs\n6 HOME=$SCENE_HOME GH=remote node example.mjs')
  assert.deepEqual(choose(scenes, '^GH=checkout'), [{ seconds: 7, command: 'GH=checkout node example.mjs', solo: false, ownHome: true }])
  assert.deepEqual(choose(scenes, '^HOME=\\$SCENE_HOME '), [{ seconds: 6, command: 'HOME=$SCENE_HOME GH=remote node example.mjs', solo: false, ownHome: false }])
})

test('a choice gets only the jobs its seconds need', () => {
  assert.equal(jobs(parse('20 a\n30 b')), 1)
  assert.equal(jobs(parse('200 a\n101 b')), 2)
  assert.equal(jobs(parse('9000 a')), 12)
})
