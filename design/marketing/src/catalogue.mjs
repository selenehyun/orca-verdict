import { sleep } from './browser.mjs'
import { tools } from '../../../scripts/shots/film/capture.mjs'
import { file, openAll, seeds, typed } from '../../../scripts/shots/film/readme/seeds.mjs'
import { REVIEW_EXT } from '../../../src/build.mjs'

const el = (s) => `document.querySelector('${s}')`
const thread = el('.diff .gh-thread:has([data-anchor="edit.PRRC_pending"])')
const images = el('section[aria-label="src/ui/OrderSummary.tsx"] .screens')
const head = (path) => `${file(path)}.querySelector('.file-head')`
/** From the top of a file's header down, h px of its width, so that the code stays large on the page. */
const fromHead = (name, path, h, text) => ({ [name]: { box: [file(path), head(path), file(path), head(path)], pad: [8, 0, 8, h], text } })
const pr = { file: `readme-pr${REVIEW_EXT}`, gh: true }
const keys = 'kbd, [data-slot="keys"], [data-anchor="bar.send"] > .inline-flex, .cost-wrap, #ask-keys { display: none !important }'

/** Turn the wheel over the code until the thread ends y px down the window. */
async function wheelTo(p, y) {
  await p.until(thread)
  // The editor draws a thread only near the window: until then it has no height, so go down in small steps.
  const left = `(() => { const r = ${thread}.getBoundingClientRect(); return r.height ? Math.round(r.bottom - ${y}) : 100 })()`
  for (let i = 0, deltaY; i < 12 && (deltaY = await p.ev(left)); i++) {
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 300, deltaX: 0, deltaY })
    await p.still()
  }
  await p.until(`Math.abs(${left}) < 4`)
}

function screen(title, text, { act, before = openAll, w = 760, h = 410, stay, ...options }) {
  return {
    title, text, w, h, mode: 'unified', whole: true, css: keys, ready: el('.file'),
    async act(p) {
      const t = tools(p)
      const showList = (show) => p.ev(`document.querySelector('[data-anchor="header.list"][aria-expanded=${!show}]')?.click()`)
      await showList(true)
      await before(p, t)
      if (!options.list) await showList(false)
      await act?.(p, t)
      if (!stay) await t.mouse('mouseMoved', [2, 2]) // stay: what opens under the pointer stays open
    },
    ...options
  }
}

export const catalogue = {
  pr: screen('Files, code and comments together', ['Submit review', 'Files 4', 'Conversation', 'Viewed', 'Should VIP and TEN be combinable?'], {
    ...pr, w: 1060, h: 571, list: true, act: (p) => wheelTo(p, 518)
  }),
  moved: screen('See what only moved', [], {
    w: 720, h: 560, review: seeds.moved.review,
    cut: fromHead('moved', 'src/checkout.ts', 312, ['shippingCost', 'shipping.ts', '1 edited', 'grams / 500']),
    act: (p) => p.until(`${file('src/checkout.ts')}.querySelector('.moved-count')`)
  }),
  type: screen('Read a type where it is used', [], {
    w: 700, h: 560, stay: true, review: seeds.hover.review, init: seeds.hover.init,
    cut: fromHead('type', 'src/checkout.ts', 266, ['taxFor(region: string): number', 'Unknown regions pay none']),
    act: async (p, t) => {
      const [x, y] = await t.word('taxFor(cart.region)', 'taxFor')
      // One move can come before the editor listens: keep moving until it asks for the type.
      for (let i = 0; i < 30 && !(await p.ev(`window.__asked.some((a) => a.input.want === 'type')`)); i++) {
        await t.mouse('mouseMoved', [x + i % 2, y])
        await sleep(200)
      }
      await typed(p, t)
    }
  }),
  'line-history': screen('See how a line came to be', [], {
    w: 790, h: 640, review: seeds.history.review, init: seeds.history.init(),
    cut: fromHead('line-history', 'src/checkout.ts', 312, ['Round once, on the invoice', 'small carts']),
    act: async (p, t) => {
      const a = await t.word('shipping(cart)', 'return'), b = await t.word('shipping(cart)', 'cart')
      await p.drag([a[2] + 1, a[1]], [b[3] + 6, b[1]])
      await t.press(el('.gh-sel [aria-keyshortcuts="T"]'))
      await p.until(`document.querySelectorAll('.lh-commit').length === 3`)
      await t.press(el('.line-history .lh-of [aria-expanded]'))
      await p.until(el('.line-history .gh-c'))
    }
  }),
  images: screen('Compare the screen before and after', [], {
    w: 700, h: 640, review: seeds.pictures.review, prepare: seeds.pictures.prepare,
    cut: { images: { box: [images, images, images, images], pad: [0, 0, 0, 0], text: ['Before', 'After', 'changed area'] } },
    act: async (p, t) => {
      await t.press(el('[data-anchor^="screens:"]'))
      await p.until(`(() => {
        const panel = ${images}
        const images = panel?.querySelectorAll('img')
        return images?.length === 2 && [...images].every((img) => img.naturalWidth)
      })()`)
    }
  }),
  submit: screen('Submit your review', [], {
    ...pr, w: 900, h: 520,
    cut: { submit: { box: Array(4).fill(el('.gh-submit')), pad: [70, 24, 70, 24], text: ['1 pending comment', 'Approve', 'Request changes'] } },
    act: async (p, t) => {
      await p.until(thread)
      await t.press(el('[data-anchor="btn.ghSubmit"]'))
      await t.press(el('[data-anchor="submit.APPROVE"]'))
      await t.press(el('.gh-submit textarea'))
      await t.type('Looks good. Please add the test before you merge.')
      await p.ev('document.activeElement.blur()')
    }
  })
}
