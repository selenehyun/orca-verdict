// A test that may end a process has to say so (hostedTest, jailTest or `elsewhere`, src/hosted.mjs), else it runs on people's computers.
// By text, one top-level block at a time: it knows the names below, what a file's own helpers do with them, and nothing else.
// shortcut: it does not see a start behind another module's helper or an imported `make`, a computed name, or what a function
// chooses as it runs. Add the name here when a new way to start a CLI or to end a process is written.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const ENDS = [
  String.raw`process\.kill\b|\bkill\(-|(?:\b|\\n)kill (?:-|\$\$)|\b(?:pkill|killall|taskkill)\b|'SIG(?:KILL|TERM|ABRT)'`,
  // Each of these starts a CLI or a program that is ended by its group, or signals one itself.
  String.raw`\b(?:endsGroup|spawnCli|starts|findCli|runnerOf|CliProcess|CodexProcess|Director|Explainer|Investigator|jailed)\(`,
  // The worker's requests that do. With `ask: false` REVIEW.md is only read.
  String.raw`request\('(?:director\.(?:open|plan)|explain\.(?:ask|warm|investigate|changedBehavior|newCode)|review\.order|skills\.list|prs\.ask|review\.rules'(?!.*ask: false))`
].join('|')
/** Read one by one: these signal nothing on any computer. */
const FINE = {
  'src/git.test.ts: an agent CLI that lies in the checkout by the time it starts (a link moved) is not started': 'spawnCli refuses, so there is no process',
  'src/pr-ask.test.ts: a login GitHub does not know changes nothing: leaving that author out would empty the list': 'its own `ask` answers, no CLI starts',
  'src/pr-ask.test.ts: a refusal is passed on and changes nothing, also beside changes, and an unusable answer says so': 'its own `ask` answers, no CLI starts',
  'src/pr-ask.test.ts: a checked date order can accompany a filter, and a bad order refuses both': 'its own `ask` answers, no CLI starts',
  'src/pr-ask.test.ts: an explicit request still names Claude when neither CLI is installed': 'both CLI file lookups are stubbed to fail before any process starts',
  'src/pr-ask.test.ts: sidebar questions switch agents at a usage limit only with automatic selection': 'each CLI turn is a fixed answer or usage-limit error, no CLI starts',
  'src/worker.test.ts: a CLI path set inside the review’s checkout starts for no role: the director and the explainer refuse it too': 'a set path is not tried, and it is refused before a start',
  'src/worker.test.ts: no REVIEW.md, a huge one or a link gives today’s order and no model call': 'without a text to read no CLI is looked for'
}

/** The unguarded tests of a file that name one of ENDS, or a helper of the file that does. */
function unguarded(source) {
  // A script a test writes has lines in the first column: moved in, so that the test stays one block.
  // Only a jailTest closes with `}, true)`: in another one that is a line of the script.
  const whole = source.replace(/^( *)(?:(?:test|it|hostedTest)\([^]*?^\1\}|jailTest\([^]*?^\1\}(?:, true)?)\)$/gm, (one) => one.replace(/\n(?=\S)(?!\}\)$)/g, '\n '))
  const blocks = whole.split(/^(?=[^\s})\]])/m).filter((block) => !/^(?:import|\/\/|\/?\*)/.test(block))
  const isTest = (block) => /(?<![.\w])(?:test|it)\(/.test(block)
  const names = new Set()
  const ends = (block) => new RegExp([ENDS, ...[...names].map((name) => String.raw`(?<![.\w'])${name.replaceAll('$', '\\$')}\b(?!['?]?:)`)].join('|')).test(block)
  for (let before = -1; before < names.size;) {
    before = names.size
    for (const block of blocks) {
      const name = /^(?:export )?(?:async )?(?:const|let|function\*?|class) ([\w$]+)/.exec(block)?.[1]
      if (name && !isTest(block) && ends(block)) names.add(name)
    }
  }
  return blocks.filter((block) => isTest(block) && !/\bskip: elsewhere\b/.test(block) && ends(block)).map((block) => /(?<![.\w])(?:test|it)\((['"`])(.*?)\1,/.exec(block)?.[2] ?? block.split('\n')[0])
}

test('every test that may end a process runs on GitHub only', () => {
  const files = execFileSync('git', ['ls-files', '*.test.ts', '*.test.tsx', '*.test.mjs'], { encoding: 'utf8' }).trim().split('\n')
  const found = files.filter((file) => file !== 'scripts/hosted.test.mjs').flatMap((file) => unguarded(readFileSync(file, 'utf8')).map((name) => `${file}: ${name}`))
  assert.deepEqual(found.sort(), Object.keys(FINE).sort(), 'Use hostedTest (src/test-jail.ts), or, if it signals nothing on any computer, add it to FINE with the reason. Do not run it here before that.')
})

test('a line of its script does not end a test for this check', () => {
  assert.deepEqual(unguarded("test('writes a script', () => {\n  run(`\nlisten(() => {\n}, true)\nprocess.kill(1)\n`)\n})\n"), ['writes a script'])
})
