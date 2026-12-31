// A file folds under its title and comes out again, and the files below slide along (GH=remote LOCAL=fold-slide, thread-scroll).
// The motions stand still and are put at a time by hand, so no machine is too slow to see the frame in between.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT }) {
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) { const got = await ev(expr); if (got) return got; await sleep(50) }
    assert.fail(`Timed out: ${expr}`)
  }
  const file = (n) => `document.querySelector('.file[aria-label="src/widget-0${n}.tsx"]')`
  const title = (n) => `${file(n)}.querySelector('.file-head .name')`
  const box = (n) => `${file(n)}.querySelector('.gh-viewed input')`
  const frame = () => ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  const press = async (el) => { await click(...await ev(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(${el}.getBoundingClientRect())`)); await frame() }
  const top = (n) => ev(`${file(n)}.getBoundingClientRect().top`)
  const tops = () => ev(`[...document.querySelectorAll('.diff > .file')].map((x) => Math.round(x.getBoundingClientRect().top))`)
  const open = (n) => ev(`${title(n)}.ariaExpanded === 'true'`)
  const moving = () => ev('__slides.filter((x) => x.playState === "paused").length')
  /** Where the rolled part ends now, on screen. */
  const cut = (n) => ev(`(() => { const el = ${file(n)}.querySelector('.fold-picture') ?? ${file(n)}; return el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el).clipPath.split(' ')[2]) - 2 })()`)
  const at = (ms) => ev(`__slides.filter((x) => x.playState === 'paused').forEach((x) => { x.currentTime = ${ms} }); true`)
  const finish = async () => { await ev(`__slides.filter((x) => x.playState === 'paused').forEach((x) => x.finish()); true`); await frame() }
  const shot = async (name) => writeFileSync(join(OUT, `fold-slide-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const clean = async (why) => assert.deepEqual(await ev(`[document.querySelectorAll('.fold-picture').length, document.querySelectorAll('.file[style*="position"]').length, document.getAnimations().filter((x) => __slides.includes(x)).length]`), [0, 0, 0], `${why}: nothing of the motion is left`)
  const between = (now, a, b, why) => assert.ok(now > Math.min(a, b) + 2 && now < Math.max(a, b) - 2, `${why}: ${now} is not between ${a} and ${b}`)
  const near = (a, b, why) => assert.ok(Math.abs(a - b) <= 1, `${why}: ${a}, not ${b}`)

  // Picked by hand, so that the late finding below does not turn to its own tab, which folds the other files.
  await wait(`document.querySelector('[data-anchor="tab.files"]')`)
  await press(`document.querySelector('[data-anchor="tab.files"]')`)
  await wait(`${box(0)} && !${box(0)}.disabled && ${file(0)}.querySelector('.view-line') && ${file(1)}.querySelector('.view-line')`)
  await sleep(500)
  await ev(`(() => {
    window.__slides = []
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      const run = animate.call(this, frames, options)
      if (this.matches('.file, .fold-picture')) { run.pause(); run.currentTime = 0; __slides.push(run) }
      return run
    }
    return true
  })()`)

  const start = await tops()
  const [here, next, after] = [0, 1, 2]
  // Fold by the title: the layout and the focus are at the end at once, and the file below comes along.
  await press(title(here))
  assert.equal(await open(here), false)
  assert.equal(await ev(`document.activeElement === ${title(here)}`), true)
  assert.equal(await ev(`(({ inert, ariaHidden }) => inert && ariaHidden === 'true' && !${file(here)}.querySelector('.fold-picture :is([id], [data-anchor], [data-now])'))(${file(here)}.querySelector('.fold-picture'))`), true, 'the picture is only to look at')
  near(await top(next), start[1], 'the file below starts where it was')
  await at(60)
  const half = await top(next)
  near((await top(after)) - half, start[2] - start[1], 'all below go together')
  near(half - await cut(here), 24, 'the code is cut where the next file comes')
  await shot('fold')
  await finish()
  await clean('folded')
  const folded = await tops()
  assert.equal(folded[0], start[0], 'the title stays')
  between(half, start[1], folded[1], 'a frame in between')

  // Open again, and press once more on the way: it turns round where it is.
  await press(title(here))
  near(await top(next), folded[1], 'opening starts from the folded place')
  await at(60)
  await shot('open')
  const way = await top(next)
  between(way, start[1], folded[1], 'on its way')
  near(way - await cut(here), 24, 'the code is cut where the next file is')
  await press(title(here))
  assert.equal(await open(here), false, 'the second press counts at once')
  near(await top(next), way, 'it turns round where it is')
  await at(60)
  await press(title(here))
  await finish()
  assert.deepEqual(await tops(), start, 'open again, everything is where it was')
  await clean('opened')

  // A comment comes in the middle: no jump, and the place it ends at is the new one.
  await press(title(here))
  await finish()
  await press(title(here))
  await at(60)
  const before = await top(next)
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings.push({ id: 'late', file: 'src/widget-00.tsx', line: 3, severity: 'minor', title: 'A late finding', message: 'Seeded.', thread: [] }); window.__replace(JSON.stringify(r)); return true })()`)
  await wait(`${file(here)}.querySelector('.card')`)
  await sleep(300)
  near(await top(next), before, 'what comes on the way moves nothing at once')
  assert.ok(await moving(), 'it still slides')
  await finish()
  await sleep(300)
  assert.ok(await top(next) > start[1] + 20, 'the comment has its room')
  await clean('with a comment')

  // Viewed folds it; GitHub refuses, and it comes back the same way.
  const open2 = await tops()
  await ev(`(() => { const send = window.__handlers['gh.mutate']; window.__handlers['gh.mutate'] = async (input) => { await new Promise((done) => { window.__refuse = done }); window.__handlers['gh.mutate'] = send; throw new Error('\\u2063i18n:gh.err.graphql{"detail":"Seeded refusal"}') } })()`)
  await press(box(here))
  assert.equal(await open(here), false)
  await at(60)
  between(await top(next), open2[1], folded[1], 'Viewed slides too')
  await finish()
  await wait('!!window.__refuse')
  await ev('__refuse(); true')
  await wait(`${title(here)}.ariaExpanded === 'true'`)
  await frame()
  assert.ok(await moving(), 'a refused Viewed slides back')
  await finish()
  // The message about it can take room above the diff.
  assert.equal(await top(next) - await top(here), open2[1] - open2[0])
  await clean('refused')

  // A key can go anywhere in the code: everything is at its place for it.
  await press(title(here))
  assert.ok(await moving())
  await key('Shift', 'ShiftLeft')
  await clean('after a key')
  await press(title(here))
  await finish()

  // The tab hidden on the way.
  await press(title(here))
  await ev(`document.body.style.display = 'none'; true`)
  await finish()
  await ev(`document.body.style.display = ''; true`)
  await frame()
  await clean('hidden meanwhile')
  near(await top(next) - await top(here), folded[1] - folded[0], 'folded after the tab was hidden')

  // 5,000 lines, read far down: the title sticks to the top, stays there, and the next file comes from under the screen.
  const long = 3
  await ev(`document.querySelector('.diff').scrollTop += ${file(long)}.getBoundingClientRect().top + 20000; true`)
  await sleep(500)
  const stuck = await ev(`${title(long)}.getBoundingClientRect().top`)
  const view = await ev(`document.querySelector('.diff').getBoundingClientRect().bottom`)
  await press(title(long))
  near(await ev(`${title(long)}.getBoundingClientRect().top`), stuck, 'a stuck title stays')
  near(await top(long + 1), view + 24, 'the next file comes from the end of the screen')
  assert.match(await ev(`${file(long)}.querySelector('.fold-picture').textContent`), /const.widget1\d\d\d\b/, 'the lines that were read roll up')
  await at(60)
  await shot('long')
  await finish()
  await clean('a long file')
  near(await ev(`${title(long)}.getBoundingClientRect().top`), stuck, 'and after it')
  await press(title(long))
  await at(60)
  assert.ok(await cut(long) < view, 'it rolls out')
  await finish()
  await clean('a long file opened')

  // All at once: nothing slides.
  await ev('__slides.length = 0')
  await ev(`document.querySelector('[data-anchor="file-fold-all"]').click(); true`)
  await frame()
  assert.equal(await ev('__slides.length'), 0, 'all files at once do not slide')

  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await ev(`${title(here)}.click(); true`)
  await frame()
  assert.equal(await ev('__slides.length'), 0, 'with reduced motion it is there at once')
  console.log('PASS fold-slide')
}
