import { open } from '../../../design/marketing/src/browser.mjs'

export const openFilm = (work) => open(work, { local: true })

export function fonts(p, faces = ['400 13px "Verdict Sans"', '600 13px "Verdict Sans"', '400 12px "Verdict Mono"']) {
  return p.ev(`Promise.all(${JSON.stringify(faces)}.map(async (face) => {
    if (!(await document.fonts.load(face)).length) throw new Error('Missing font: ' + face)
  }))`)
}

export function tools(p) {
  const mouse = (type, [x, y], o = {}) => p.cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, ...o })
  const { until } = p
  /** The middle of a word in the first line on screen that holds the text. */
  const word = async (text, word = text) => {
    const at = `(() => {
      for (const line of document.querySelectorAll('.view-line')) {
        if (!line.checkVisibility() || !line.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})) continue
        const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
        for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
          const i = n.textContent.replaceAll('\\u00a0', ' ').indexOf(${JSON.stringify(word)})
          if (i < 0) continue
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + ${word.length})
          const b = r.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
          if (b.width && line.contains(document.elementFromPoint(x, y))) return [x, y, b.left, b.right]
        }
      }
    })()`
    return until(at, `line "${text}"`)
  }
  const middle = (el) => until(`(() => {
    const e = (${el}); if (!e || e.disabled) return
    const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
    if (e.contains(document.elementFromPoint(x, y))) return [x, y]
  })()`, 'press target ' + el)
  const click = async (at) => { await mouse('mouseMoved', at); await mouse('mousePressed', at); await mouse('mouseReleased', at) }
  return { mouse, until, word, middle, click, press: async (el) => { const at = await middle(el); await click(at); return at }, type: (text) => p.cdp('Input.insertText', { text }) }
}
