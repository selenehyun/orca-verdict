import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { open, root, virtual } from './src/browser.mjs'
import { capture } from './src/fragments.mjs'
import { boards, coverBoard, page, pluginBoard } from './src/boards.mjs'
import { checkFills, film, webp } from './src/motion.mjs'

const themes = ['dark', 'light']
const readmeBoards = { hero: 'hero-a', 'how-it-works': 'how-it-works', mcp: 'feature-mcp', pr: 'feature-pr', explain: 'feature-explain' }
const pictures = [
  { path: 'assets/plugin-page/cover.png', theme: 'dark', kind: 'cover' },
  ...themes.flatMap((theme) => [
    ...Object.entries(readmeBoards).map(([name, scene]) => ({ path: `assets/readme/${name}-${theme}.png`, theme, scene, kind: 'readme' })),
    ...['ask', 'explain', 'pr'].map((scene) => ({ path: `assets/plugin-page/${scene}-${theme}.png`, theme, scene, kind: 'plugin' })),
    { path: `assets/readme/ask-${theme}.webp`, theme, kind: 'film' },
    { path: `assets/readme/ask-still-${theme}.png`, theme, kind: 'still' },
  ]),
]

export const imagePaths = pictures.map(({ path }) => path)

if (import.meta.main) await generate()

async function generate() {
  const work = mkdtempSync(join(tmpdir(), 'verdict-pictures-'))
  let browser
  try {
    execFileSync('sh', [join(root, 'scripts/shots/build.sh')], {
      stdio: 'inherit', env: { ...process.env, SHOTS_DIR: work }
    })
    virtual.set('/.shots/main.js', readFileSync(join(work, 'main.js')))
    for (const folder of ['fragments', 'plugin-capture', 'cover-v3']) mkdirSync(join(work, folder))
    browser = await open(work)
    const cover = (await capture(browser, 'cover', 'dark', join(work, 'cover-v3'))).coverTall

    for (const theme of themes) {
      const parts = {}, plugin = {}
      for (const scene of ['blocking', 'warning', 'sent', 'fixed', 'pr', 'prThread', 'explain', 'ask']) {
        Object.assign(parts, await capture(browser, scene, theme, join(work, 'fragments')))
      }
      for (const scene of ['pluginPr', 'pluginAsk']) {
        Object.assign(plugin, await capture(browser, scene, theme, join(work, 'plugin-capture')))
      }
      const readme = boards(parts)
      const { frames, still } = await film(browser, parts, theme)
      for (const picture of pictures.filter((p) => p.theme === theme)) {
        const file = join(work, picture.path)
        mkdirSync(dirname(file), { recursive: true })
        if (picture.kind === 'film') {
          webp(frames, file)
          await checkFills(browser, file, frames)
        } else if (picture.kind === 'still') {
          writeFileSync(file, still)
        } else {
          const board = picture.kind === 'cover' ? coverBoard(parts, cover)
            : picture.kind === 'readme' ? readme.find(({ id }) => id === picture.scene)
            : { w: 1600, h: 1000, html: pluginBoard(picture.scene, theme, parts, plugin) }
          writeFileSync(file, await render(browser, picture, board))
        }
        console.log(picture.path)
      }
    }

    for (const path of imagePaths) copyFileSync(join(work, path), join(root, path))
  } finally {
    try { browser?.close() }
    finally { rmSync(work, { recursive: true, force: true }) }
  }
}

async function render(browser, picture, board) {
  const url = `/${picture.path}.html`
  virtual.set(url, page(board, picture.theme))
  const tab = await browser.page({ width: board.w, height: board.h })
  try {
    await tab.go(url)
    await tab.until("document.readyState === 'complete' && document.querySelector('.board')", picture.path)
    const broken = await tab.ev(`document.fonts.ready.then(() => {
      const missing = [...document.images].filter((img) => !img.naturalWidth).map((img) => img.src)
      for (const e of document.querySelectorAll('h1, h2, .support, .brand')) {
        const r = document.createRange()
        r.selectNodeContents(e)
        const box = r.getBoundingClientRect()
        if (box.left < 0 || box.right > innerWidth || box.bottom > innerHeight) missing.push(e.innerText)
      }
      return missing
    })`)
    assert.deepEqual(broken, [], picture.path)
    assert.deepEqual(tab.errors, [], picture.path)
    const png = await tab.shot()
    if (picture.kind === 'cover') assert(png.length <= 1_024_000, 'Plugin cover exceeds the catalog size limit')
    return png
  } finally {
    await tab.close()
  }
}
