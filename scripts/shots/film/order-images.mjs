import { virtual } from '../../../design/marketing/src/browser.mjs'
import { fonts } from './capture.mjs'

// The invented component whose snapshots are compared in both films.
const summary = (after, dark) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design/marketing/src/tokens.css"><style>
  * { box-sizing: border-box; margin: 0 } body { width: 420px; height: 286px; padding: 20px 24px; background: ${dark ? '#1b1b1f' : '#eef0f3'}; font: 400 15px 'Verdict Sans'; color: ${dark ? '#f1f1f3' : '#1c1c1f'} }
  main { height: 246px; padding: 18px 22px; border-radius: 10px; background: ${dark ? '#2b2b32' : '#fff'} } h3 { display: flex; align-items: center; justify-content: space-between; height: 28px; font-size: 18px; font-weight: 600; margin-bottom: 14px }
  p { display: flex; justify-content: space-between; line-height: 34px } .vip { color: ${dark ? '#4cc764' : '#1a7f37'}; font-weight: 600 } .total { font-weight: 600 }
  em { padding: 0 9px; border-radius: 9px; background: #6d4aff; color: #fff; font: 600 13px/22px 'Verdict Sans' }
  button { width: 100%; height: 42px; margin-top: 14px; border: 0; border-radius: 8px; background: ${dark ? '#f1f1f3' : '#1c1c1f'}; color: ${dark ? '#1c1c1f' : '#fff'}; font: 600 15px 'Verdict Sans' }</style>
  <main><h3>Order summary${after ? '<em>VIP</em>' : ''}</h3><p><span>2 items</span><span>$48.00</span></p><p><span>Shipping</span>${after ? '<span class="vip">Free</span>' : '<span>$4.99</span>'}</p>
  <p class="total"><span>Total</span><span>${after ? '$48.00' : '$52.99'}</span></p><button>Pay now</button></main>`

export async function orderImages(browser, theme, scale) {
  const data = []
  for (const after of [false, true]) {
    const url = `/component-${theme}-${after}.html`
    virtual.set(url, summary(after, theme === 'dark'))
    const page = await browser.page({ width: 420, height: 286, scale })
    try {
      await page.go(url)
      await page.until(`document.readyState === 'complete' && document.querySelector('h3')`, 'sample order summary')
      await fonts(page, ['400 15px "Verdict Sans"', '600 18px "Verdict Sans"'])
      if (page.errors.length) throw new Error(page.errors.join('\n'))
      data.push(`data:image/png;base64,${(await page.shot()).toString('base64')}`)
    } finally { await page.close() }
  }
  return data
}
