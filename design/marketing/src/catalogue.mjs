import { tools } from '../../../scripts/shots/film/capture.mjs'
import { file, openAll, seeds } from '../../../scripts/shots/film/readme/seeds.mjs'
import { tours } from '../../../scripts/shots/film/readme/tours.mjs'
import { REVIEW_EXT } from '../../../src/build.mjs'

const el = (s) => `document.querySelector('${s}')`
const thread = el('.diff .gh-thread:has([data-anchor="edit.PRRC_pending"])')
const images = el('section[aria-label="src/ui/OrderSummary.tsx"] .screens')
const diff = el('.diff')
const pr = { file: `readme-pr${REVIEW_EXT}`, gh: true }
const keys = 'kbd, [data-slot="keys"], [data-anchor="bar.send"] > .inline-flex, .cost-wrap, #ask-keys { display: none !important }'

function screen(title, text, { act, before = openAll, w = 760, h = 410, ...options }) {
  return {
    title, text, w, h, mode: 'unified', whole: true, css: keys, ready: el('.file'),
    async act(p) {
      const t = tools(p)
      const showList = (show) => p.ev(`document.querySelector('[data-anchor="header.list"][aria-expanded=${!show}]')?.click()`)
      await showList(true)
      await before(p, t)
      if (!options.list) await showList(false)
      await act?.(p, t)
      await t.mouse('mouseMoved', [2, 2])
    },
    ...options
  }
}

export const catalogue = {
  pr: screen('Review a pull request', ['Submit review', 'Files 4', 'Conversation', 'Viewed', 'Should VIP and TEN be combinable?'], {
    ...pr, w: 1280, h: 680, list: true, mode: 'split', act: (p) => p.until(thread)
  }),
  moved: screen('Follow moved code', ['shippingCost', 'shipping.ts', '1 edited'], {
    review: seeds.moved.review, act: (p) => p.until(`${file('src/checkout.ts')}.querySelector('.moved-count')`)
  }),
  formatting: screen('Fold formatting changes', ['Only line breaks', 'days > 7'], {
    review: tours.formatting.review, init: seeds.formatting.init, before: tours.formatting.before
  }),
  'line-history': screen('Trace line history', ['Round once, on the invoice', 'Read the tax rate from the settings', 'small carts'], {
    w: 875, h: 525, review: seeds.history.review, init: seeds.history.init(), act: async (p, t) => {
      const a = await t.word('shipping(cart)', 'return'), b = await t.word('shipping(cart)', 'cart')
      await p.drag([a[2] + 1, a[1]], [b[3] + 6, b[1]])
      await t.press(el('.gh-sel [aria-keyshortcuts="T"]'))
      await p.until(`document.querySelectorAll('.lh-commit').length === 3`)
      await t.press(el('.line-history .lh-of [aria-expanded]'))
      await p.until(el('.line-history .gh-c'))
    }
  }),
  images: screen('Compare original and modified images', ['Original', 'Modified', 'changed area'], {
    h: 620, review: seeds.pictures.review, prepare: seeds.pictures.prepare,
    cut: { images: { box: [diff, images, diff, images], pad: [0, 40, 0, 12], text: ['Original', 'Modified', 'changed area'] } },
    act: async (p, t) => {
      await t.press(el('[data-anchor^="screens:"]'))
      await p.until(`(() => {
        const panel = ${images}
        const images = panel?.querySelectorAll('img')
        return images?.length === 2 && [...images].every((img) => img.naturalWidth)
      })()`)
    }
  }),
  thread: screen('Read a GitHub thread', [], {
    ...pr, h: 980,
    cut: { thread: { box: [diff, thread, diff, thread], pad: [0, 106, 0, 20], text: ['Should VIP and TEN be combinable?', 'Pending', 'Resolve'] } },
    act: (p) => p.until(thread)
  })
}
