// Harness only: waits until parts.ts says its page is ready, then writes one picture per part and, for all of them, one sheet.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, OUT, logs, theme, only }) {
  const page = () => ev('({ ...document.documentElement.dataset })')
  let now = await page()
  for (let i = 0; i < 400 && !now?.partState; i++) (await sleep(50), (now = await page()))
  const problems = () => logs.filter((line) => line?.startsWith('EXC '))
  if (now?.partState !== 'ready' || problems().length) throw new Error([now?.partError ?? 'The parts page did not get ready', ...problems()].join('\n'))
  await cdp('DOM.enable')
  await cdp('CSS.enable')
  const { root } = await cdp('DOM.getDocument')
  for (const state of ['hover', 'focus']) {
    const { nodeIds } = await cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: `[data-force="${state}"]` })
    for (const nodeId of nodeIds) await cdp('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: state === 'focus' ? ['focus', 'focus-visible'] : ['hover'] })
  }
  const width = await ev('innerWidth')
  const height = await ev("document.getElementById('parts').offsetHeight")
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: Number(process.env.DSF ?? 1), mobile: false })
  await sleep(300)
  const boxes = await ev("[...document.querySelectorAll('[data-part]')].map((e) => { const { x, y, width, height } = e.getBoundingClientRect(); return [e.dataset.part, { x, y, width, height, scale: 1 }] })")
  if (!only) boxes.push(['sheet', undefined])
  for (const [name, clip] of boxes) {
    const { data } = await cdp('Page.captureScreenshot', { clip })
    const file = join(OUT, `${name}-${theme}.png`)
    writeFileSync(file, Buffer.from(data, 'base64'))
    console.log(`${name}  ${file}`)
  }
  if (problems().length) throw new Error(problems().join('\n'))
}
