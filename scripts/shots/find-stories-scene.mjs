// The buttons of the pictures when the tab gets its file late: two workspaces hold the review, and the person picks one (HOME_WS=ambiguous).
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Runs in the page before anything else. `case` says what the worker answers before the file is picked; `__finds`: what each question got. */
function worker() {
  const how = sessionStorage.getItem('case')
  const picture = (color) => {
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 320 }), g = c.getContext('2d')
    g.fillStyle = '#f6f6f7'
    g.fillRect(0, 0, 640, 320)
    g.fillStyle = color
    g.fillRect(200, 120, 240, 80)
    return { data: c.toDataURL('image/png') }
  }
  const files = ['OrderSummary', 'Receipt'].map((name) => [`src/ui/${name}.tsx`, [`src/ui/${name}.stories.tsx`]])
  const screens = files.map(([, [path]], i) => ({ path, name: 'Default', base: `${i}.base.png`, head: `${i}.head.png` }))
  const all = { projects: [{ key: 'k'.repeat(40), project: '', files: Object.fromEntries(files), making: { state: 'made', screens }, setup: { id: 's'.repeat(40) } }], mac: true }
  const none = { projects: [] }
  let picked = false
  window.__finds = []
  window.__late = new Promise((go) => { window.__answerLate = go })
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    const bind = v['review.bind']
    handlers = Object.assign(v, {
      'review.bind': async (input) => {
        const got = await bind(input)
        picked = !got.choose
        return got
      },
      'review.reload': async () => ({ text: window.__text }),
      'screens.find': async () => {
        const linked = picked
        const say = (what) => window.__finds.push(`${linked ? 'linked' : 'not linked'}: ${what}`)
        if (how === 'none') return say('none'), none
        if (how === 'offline' ? !window.__online : !linked && how === 'failed') { say('failed'); throw new Error('no connection') }
        if (how === 'restart' && !window.__restarted) await new Promise(() => say('no answer'))
        if (!linked) {
          if (how === 'found') return say('found'), all
          // Its answer comes after the newer one, and knows no pictures.
          if (how === 'open') return say('no answer'), await window.__late, say('late'), { ...all, projects: [{ ...all.projects[0], making: { state: 'none' } }] }
          return say('none'), none
        }
        return say('found'), all
      },
      'screens.picture': async ({ name }) => picture(name.endsWith('.base.png') ? '#8250df' : '#1f6feb')
    })
  } })
}

export async function scene({ ev, cdp, sleep, OUT, logs, name }) {
  const file = (path) => `.file[aria-label="${path}"]`
  const ui = file('src/ui/OrderSummary.tsx')
  const button = `${ui} [data-anchor^="screens:"]`
  const until = async (expr, tries = 100) => {
    for (let i = 0; i < tries; i++) {
      if (await ev(expr)) return true
      await sleep(50)
    }
    return false
  }
  const wait = async (expr) => assert.ok(await until(expr), `Timed out: ${expr}\n${logs.slice(-5).join('\n')}`)
  const finds = () => ev('window.__finds')
  const top = () => ev(`document.querySelector('${ui} .track').getBoundingClientRect().top`)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${worker})()` })
  const wrong = []
  /** Reads some code of the file, picks the tab's file, and says what the worker was asked. */
  const pick = async (how, before) => {
    await ev(`sessionStorage.setItem('case', '${how}'); true`)
    await cdp('Page.reload')
    await wait(`!!document.querySelector('${ui} .view-line') && !!document.querySelector('.hintbar button[title*="sample-fix"]')`)
    await sleep(2500) // the question goes a second after the first draw; an opening holds its place for 1.5 s
    assert.deepEqual(await finds(), before, `${how}: before the file is picked`)
    await ev(`document.querySelector('.hintbar button[title*="sample-fix"]').click(); true`)
    await wait(`!document.querySelector('.hintbar button[title*="sample-fix"]')`)
  }
  const read = async () => {
    await ev(`document.querySelector('.diff').scrollTop += ${await top()} + 200; true`)
    await sleep(100)
    return top()
  }
  const shows = async (how, reading) => {
    if (!(await until(`!!document.querySelector('${button}')`))) return wrong.push([how, 'no button', await finds()])
    if (Math.abs((await top()) - reading) > 1) wrong.push([how, 'the code moved', reading, await top()])
    if (!(await ev(`document.querySelector('${button}').innerText.includes('이미지 1')`))) wrong.push([how, 'no pictures'])
    await ev(`document.querySelector('${button}').click(); true`)
    if (!(await until(`document.querySelectorAll('${ui} .screens img').length === 2`))) wrong.push([how, 'the pictures do not show'])
  }
  const github = process.env.GH === 'remote'
  // A checkout's review asks nothing of the worker before its file is known; a pull request's does.
  for (const [how, before] of github ? [['empty', ['not linked: none']], ['open', ['not linked: no answer']], ['found', ['not linked: found']], ['failed', ['not linked: failed']], ['offline', ['not linked: failed']], ['restart', ['not linked: no answer']]] : [['refused', []]]) {
    await pick(how, before)
    const reading = await read()
    if (how === 'restart') await wait('window.__finds.length === 2'), await ev(`window.__restarted = true; window.__pon['worker.started'].forEach((f) => f({ gen: 'another-worker' })); true`)
    if (how === 'offline') {
      // Picking the file asked again, still without GitHub; no new question goes by itself.
      await until('window.__finds.length === 2', 60)
      await sleep(1500)
      const asked = await finds()
      if (asked.join() !== 'not linked: failed,linked: failed') wrong.push([how, 'asked', asked])
      await ev(`window.__online = true; document.querySelector('[data-anchor="btn.ghRefresh"]').click(); true`)
    }
    if (how === 'found') {
      // What is there stays: no second question, which would take the buttons away meanwhile.
      await sleep(2000)
      if ((await finds()).length !== 1) wrong.push([how, 'asked', await finds()])
    }
    await shows(how, reading)
    if (how === 'open') {
      await ev('window.__answerLate(); true')
      await sleep(500)
      if ((await finds()).join() !== 'not linked: no answer,linked: found,not linked: late') wrong.push([how, 'asked', await finds()])
      if (!(await ev(`!!document.querySelector('${button}')?.innerText.includes('이미지 1') && document.querySelectorAll('${ui} .screens img').length === 2`))) wrong.push([how, 'the late answer took the pictures'])
    }
    writeFileSync(join(OUT, `find-stories-${name}-${how}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  }
  // A project without a Storybook: asked once with the file, and never again.
  await pick('none', github ? ['not linked: none'] : [])
  const once = github ? ['not linked: none', 'linked: none'] : ['linked: none']
  if (!(await until(`window.__finds.length === ${once.length}`))) wrong.push(['none', 'not asked with the file', await finds()])
  for (let i = 0; i < 2; i++) {
    await ev(`window.__pon['review.reloadDisk'].forEach((f) => f({})); document.querySelector('[data-anchor="btn.ghRefresh"]')?.click(); true`)
    await sleep(1800)
  }
  if ((await finds()).join() !== once.join()) wrong.push(['none', 'asked', await finds()])
  if (await ev(`!!document.querySelector('${button}')`)) wrong.push(['none', 'a button'])
  assert.deepEqual(wrong, [])
}
