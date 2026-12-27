// How a repository's Storybook is built, on the real screen: not known, looked for by an agent, found, typed, and what goes wrong. The
// worker's answers stand in for the agent and for a run.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Runs in the page before anything else. `__asked`: what was asked of the worker; `__tell`: what is known of the build now. */
function worker() {
  const id = 's'.repeat(40)
  window.__asked = []
  window.__tell = (setup) => { for (const tell of window.__pon['screens.setup']) tell({ id, ...setup }) }
  window.__say = (making) => { for (const tell of window.__pon['screens.live']) tell({ key: 'k'.repeat(40), making }) }
  const asked = (name, answer) => async ({ verdictFrame: _, ...input }) => (window.__asked.push([name, input]), answer(input))
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'screens.find': async () => ({ projects: [{ key: 'k'.repeat(40), project: 'apps/web', files: { 'src/ui/OrderSummary.tsx': ['src/ui/OrderSummary.stories.tsx'], 'src/ui/Receipt.tsx': ['src/ui/Receipt.stories.tsx'] }, making: { state: 'none' }, setup: { id } }], mac: true }),
      'screens.search': asked('search', () => ({ id, finding: {} })),
      'screens.stopSearch': asked('stopSearch', () => ({ id })),
      'screens.build': asked('build', ({ build }) => (build.output.startsWith('..') ? { id, refused: true } : { id, build })),
      'screens.make': asked('make', () => ({ making: { state: 'running', step: 'files' } })),
      'review.focusTerminal': asked('agent', () => ({ focused: true }))
    })
  } })
}

export async function scene({ ev, cdp, key, sleep, OUT, logs, name }) {
  const shot = async (stage) => (await sleep(200), writeFileSync(join(OUT, `make-setup-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64')))
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    await shot('timeout')
    throw new Error(`Timed out: ${expr}\n${logs.slice(-5).join('\n')}`)
  }
  const ui = '.file[aria-label="src/ui/OrderSummary.tsx"]'
  const box = `${ui} .screens`
  const has = (words) => wait(`document.querySelector('${box}')?.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(words)})`)
  const focused = () => ev(`document.activeElement.dataset.anchor?.replace(':src/ui/OrderSummary.tsx', '')`)
  const buttons = () => ev(`[...document.querySelectorAll('${box} .screens-head button')].map((b) => b.textContent)`)
  const asked = () => ev('window.__asked')
  const tell = (setup) => ev(`window.__tell(${JSON.stringify(setup)}); true`)
  const top = () => ev(`document.querySelector('${ui} .track').getBoundingClientRect().top`)
  const press = async (button) => {
    if (button) await ev(`document.querySelector('${box} [data-anchor^="screens.${button}:"]').focus(); true`)
    const field = await ev(`document.activeElement.matches('input')`) // it takes the key itself, so no letter follows
    await key('Enter', 'Enter')
    if (!field) await cdp('Input.dispatchKeyEvent', { type: 'char', text: '\r' })
    await sleep(150)
  }
  const type = async (field, text) => {
    await ev(`(() => { const e = document.querySelector('${box} [data-anchor^="screens.${field}:"]'); e.focus(); e.select() })(); true`)
    await cdp('Input.insertText', { text })
  }
  /** Where a button is, in a box of every width. */
  const places = (button) => ev(`(() => {
    const e = document.querySelector('${box}'), out = []
    for (let w = 200; w <= 1400; w += 20) {
      e.style.width = w + 'px'
      const b = e.getBoundingClientRect(), r = e.querySelector('[data-anchor^="screens.${button}:"]').getBoundingClientRect()
      out.push([w, r.left - b.left, r.top - b.top, r.right - b.left, r.bottom - b.top])
    }
    e.style.width = ''
    return out
  })()`)
  const turbo = { command: 'yarn turbo run build-storybook --filter=web', output: 'apps/web/storybook-static' }

  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${worker})()` })
  await cdp('Page.reload')
  await wait(`!!document.querySelector('${ui} [data-anchor^="screens:"]')`)
  await ev(`document.querySelector('${ui}').scrollIntoView(); true`)
  await sleep(300)

  // One box, whatever is in it: nothing under it moves, however many rows the buttons take.
  const height = () => ev(`document.querySelector('${box}').offsetHeight`)

  // Not known: nothing can be run, only found or typed.
  await ev(`document.querySelector('${ui} [data-anchor^="screens:"]').click(); true`)
  await has('이 저장소의 Storybook을 어떻게 빌드하는지 아직 몰라요.')
  assert.deepEqual(await buttons(), ['에이전트로 빌드 방법 찾기', '직접 입력', '취소'])
  const [code, tall] = [await top(), await height()]
  await shot('unknown')

  // An agent looks for it.
  await press('search')
  await has('에이전트가 빌드 방법을 찾는 중')
  await tell({ finding: { terminalId: 't1' } })
  assert.deepEqual([await buttons(), await focused()], [['중지'], 'screens.stopSearch'])
  const search = (await asked())[0]
  assert.deepEqual([search[0], search[1].project, search[1].where.github.repo], ['search', 'apps/web', 'widgets'])
  assert.deepEqual([await top(), await height()], [code, tall], 'the search moves no code')
  await shot('finding')
  await press('agent')
  assert.deepEqual((await asked()).slice(1), [['agent', { terminalId: 't1' }]])
  await press('stopSearch')
  await has('아직 몰라요')
  assert.deepEqual([(await asked()).length, await focused()], [3, 'screens.search'])

  // Its answer is only shown. The next press of the same key opens the fields: it does not run the command.
  await tell({ finding: { terminalId: 't1' } })
  await has('에이전트 보기')
  const before = [await places('stopSearch'), await places('agent')]
  await tell({ build: turbo })
  await has(`명령 ${turbo.command} 결과 폴더 ${turbo.output}`)
  assert.deepEqual([await buttons(), await focused()], [['실행하고 만들기', '빌드 방법 고치기', '취소'], 'screens.edit'])
  // A press meant for a button of the search that lands as the answer comes does not run it.
  const run = await places('make')
  for (const [i, was] of before.entries()) assert.deepEqual(was.filter(([, l, t, r, b], n) => l < run[n][3] && r > run[n][1] && t < run[n][4] && b > run[n][2]).map(([w]) => w), [], `the run comes to lie where ${['Stop', 'the agent'][i]} was, at these widths`)
  assert.ok(await ev(`document.getElementById(document.querySelector('${box} [data-anchor^="screens.make:"]').getAttribute('aria-describedby')).innerText.includes(${JSON.stringify(turbo.command)})`), 'the button is read with the command')
  await has('이 PR의 코드를 이 컴퓨터에서 실행해요')
  assert.deepEqual([(await asked()).length, await height()], [3, tall], 'an answer runs nothing')
  await shot('found')
  await press()

  // Typed: refused with a word on it, then kept.
  assert.deepEqual([await buttons(), await focused()], [['저장', '에이전트로 다시 찾기', '취소'], 'screens.command'])
  await type('command', 'npm run storybook:build')
  await type('output', '../out')
  await tell({ build: turbo }) // drawn again meanwhile
  assert.deepEqual(await ev(`[...document.querySelectorAll('${box} input')].map((x) => x.value)`), ['npm run storybook:build', '../out'])
  await press()
  await has('폴더는 저장소 안의 경로로 적으세요')
  await shot('typing')
  await type('output', 'storybook-static')
  await press()
  const typed = { command: 'npm run storybook:build', output: 'storybook-static' }
  await has(`명령 ${typed.command} 결과 폴더 ${typed.output}`)
  assert.deepEqual([(await asked()).slice(3).map(([, x]) => x.build), await focused()], [[{ ...typed, output: '../out' }, typed], 'screens.edit'])

  // What an agent finds then stands beside it.
  await tell({ build: typed, found: turbo })
  await has('위의 것은 직접 입력한 것이라 바꾸지 않았어요.')
  await shot('beside')
  await press('use')
  await has(`명령 ${turbo.command}`)
  assert.deepEqual((await asked()).at(-1), ['build', { id: 's'.repeat(40), build: turbo }])

  // Only this runs it, as it is on the screen.
  await press('make')
  assert.deepEqual([(await asked()).at(-1)[0], (await asked()).at(-1)[1].build, (await asked()).filter(([x]) => x === 'make').length], ['make', turbo, 1])
  await ev(`window.__say({ state: 'failed', why: 'output', side: 'after', out: 'Tasks: 2 successful, 2 total', build: ${JSON.stringify(turbo)} }); true`)
  await has('이후: 명령은 끝났지만 결과 폴더에 빌드된 Storybook이 없어요')
  await has('Tasks: 2 successful')
  assert.deepEqual(await buttons(), ['다시 시도', '빌드 방법 고치기', '닫기'])
  await shot('no-output')
  // Corrected: what was wrong with the one before is not said of this one.
  await tell({ build: { ...turbo, output: 'apps/web/out' } })
  await has('결과 폴더 apps/web/out')
  assert.deepEqual([await buttons(), await ev(`document.querySelector('${box}').innerText.includes('Tasks: 2 successful')`)], [['실행하고 만들기', '빌드 방법 고치기', '취소'], false])
  await ev(`window.__say({ state: 'failed', why: 'memory', gb: 8, out: '' }); true`)
  await has('메모리를 8 GB 넘게')
  await ev(`window.__say({ state: 'none' }); true`)

  // The agent ends without one, or says why there is none.
  await tell({ failed: { why: 'ended' } })
  await has('에이전트가 답 없이 끝났어요')
  assert.deepEqual(await buttons(), ['에이전트로 빌드 방법 찾기', '직접 입력', '닫기'])
  await shot('ended')
  await tell({ failed: { why: 'answer', out: 'There is no Storybook in this folder.' } })
  await has('There is no Storybook in this folder.')
  assert.deepEqual(await ev(`[...document.querySelectorAll('.screens, .screens-make')].filter((x) => x.scrollWidth > x.clientWidth).length`), 0, 'nothing runs out sideways')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC')), [])
}
