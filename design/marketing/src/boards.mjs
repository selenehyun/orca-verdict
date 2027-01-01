// 시안. 제품 조각(fragments.mjs)을 자르고 확대해 놓고, 글은 copy.json, 색과 모양은 tokens.css에서 가져옵니다.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { home } from './browser.mjs'

export const copy = JSON.parse(readFileSync(join(home, 'src/copy.json'), 'utf8'))
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const px = (o) => Object.entries(o).map(([k, v]) => `${k}:${typeof v === 'number' ? `${v}px` : v}`).join(';')

/** 기능 그림의 제목. 움직이는 그림도 씁니다. */
export const caption = ([a, b]) => `<h2 class="at" style="left:72px;top:44px;font-size:46px;line-height:1.24">${esc(a)}<br><span class="quiet" style="font-size:32px;font-weight:500;letter-spacing:-.02em">${esc(b)}</span></h2>`

/** sizes: 조각 크기 */
export function pieces(sizes) {
  const need = (name) => sizes[name] ?? (() => { throw new Error(`${name} 조각을 찍지 않았습니다`) })()
  /** 조각의 일부를 scale배로. crop은 조각 안의 [x, y, 너비, 높이](화면 px), fade는 흐려지는 쪽. */
  const frag = (name, { x, y, scale, crop, fade = '', panel = true, radius }) => {
    const s = need(name), [cx, cy, cw, ch] = crop ?? [0, 0, s.width, s.height]
    if (cx + cw > s.width + 1 || cy + ch > s.height + 1) throw new Error(`${name}: 자르는 범위(${crop})가 조각(${s.width}×${s.height})보다 큽니다`)
    const mask = [['right', '90deg'], ['bottom', '180deg'], ['top', '0deg'], ['left', '270deg']].filter(([k]) => fade.includes(k)).map(([, a]) => `linear-gradient(${a}, #000 62%, transparent)`)
    return `<div class="frag${panel ? ' panel' : ''}" style="${px({ left: x, top: y, width: cw * scale, height: ch * scale, ...(radius && { 'border-radius': radius }) })}${mask.length ? `;mask-image:${mask.join(',')};mask-composite:intersect` : ''}"><img src="/design/marketing/out/fragments/${name}-THEME.png" style="${px({ width: s.width * scale, left: -cx * scale, top: -cy * scale })}"></div>`
  }
  return { frag, need }
}

const brand = (x, y, size = 30) => `<div class="brand at" style="${px({ left: x, top: y, 'font-size': size })}"><img src="/design/marketing/src/symbol-b2.svg" width="${size * 1.35}" height="${size * 1.35}">Verdict</div>`
const text = (tag, x, y, size, lines, extra = '') => `<${tag} class="at ${extra}" style="${px({ left: x, top: y, 'font-size': size })}">${lines.map(esc).join('<br>')}</${tag}>`

export function covers(sizes) {
  const { frag, need } = pieces(sizes)
  /** 표지: 낱말마다 그 일을 하는 화면 조각을 옆에 둡니다. 1600×720은 README, 1600×1000은 플러그인 페이지. */
  const cover = ({ h, mark, top, gap, size, zoom, support }) => {
    const row = (i, name, dy, scale, more) => frag(name, { x: 600, y: top + gap * i + dy, scale, panel: false, ...more })
    const words = (i, name) => row(i, name, -4, 2.36 * zoom, { crop: [0, 0, 1000 / 2.36 / zoom, need(name).height] })
    return { w: 1600, h, html: `
    ${brand(72, mark, 34)}
    ${copy.cover.words.map((word, i) => text('h1', 72, top + gap * i, size, [word])).join('')}
    ${row(0, 'coverLines', zoom < 1 ? -4 : 0, 1000 / 452, { crop: [0, 0, 452, 40] })}
    ${words(1, 'coverAsk')}
    ${words(2, 'coverComment')}
    ${row(3, 'coverSubmit', 8, 3.4 * zoom, { radius: 24 })}
    ${text('div', 72, support, 34, [copy.cover.support], 'support')}` }
  }
  return [
    { id: 'cover', ...cover({ h: 720, mark: 40, top: 126, gap: 131, size: 94, zoom: .92, support: 650 }) },
    { id: 'cover-plugin', ...cover({ h: 1000, mark: 84, top: 226, gap: 168, size: 104, zoom: 1, support: 878 }) }
  ]
}

export function boards(sizes) {
  const { frag, need } = pieces(sizes)
  const rails = (w, h, ...paths) => `<svg class="rails" width="${w}" height="${h}">${paths.map(([d, color, extra = '']) => `<path d="${d}" stroke="var(--${color})" ${extra}/>`).join('')}</svg>`
  /** 기능 그림: 제목은 위, 화면은 그 아래 */
  const feature = (title, html) => caption(title) + `<div class="at" style="inset:126px 0 auto;height:800px">${html}</div>`
  const f = copy.features
  const steps = copy.how.map(({ who, does }) => `<span class="${who === 'Agent' ? 'quiet' : ''}">${esc(who)}</span> ${esc(does)}`)
  const say = (i, x, y) => `<h2 class="at" style="left:${x}px;top:${y}px;font-size:38px">${steps[i]}</h2>`

  return [
    ...covers(sizes),

    { id: 'how-it-works', w: 1600, h: 600,
      html: `
        ${rails(1600, 600, ['M 470 252 V 372', 'warn'], ['M 850 372 V 252', 'ink'], ['M 1264 252 V 372', 'fixed'], ['M 1510 372 V 190 H 1484', 'ink-2', 'stroke-dasharray="1 9" stroke-linecap="round" style="stroke-width:3px"'])}
        ${say(0, 72, 56)}
        ${frag('claim', { x: 72, y: 122, scale: 1.86, crop: [0, 0, 300, 69] })}
        ${say(1, 392, 494)}
        ${frag('actions', { x: 392, y: 372, scale: 1.86, crop: [0, 0, need('actions').width, 51] })}
        ${text('div', 876, 292, 24, [copy.link], 'support')}
        ${say(2, 772, 56)}
        ${frag('patch', { x: 772, y: 122, scale: 1.38, crop: [0, 0, 512, 92.7] })}
        ${say(3, 1164, 494)}
        ${frag('verdicts', { x: 1164, y: 372, scale: 1.86 })}
        ` },


    { id: 'feature-mcp', w: 1200, h: 800,
      // 위는 사람의 판단, 아래는 에이전트가 한 일. 수정은 자르지 않고 전체 너비로 둡니다.
      html: feature(f.mcp, rails(1200, 800, ['M 325 227 V 362', 'fixed'], ['M 921 227 V 336', 'ink-2'], ['M 897 338 H 945', 'ink-2']) +
        text('h2', 72, 80, 32, [copy.mcp.you]) + text('h2', 72, 306, 32, [copy.mcp.agent], 'quiet') +
        frag('sentAccepted', { x: 72, y: 135, scale: 1.3, crop: [0, 0, 390, 71] }) +
        frag('sentDismissed', { x: 621, y: 135, scale: 1.3, crop: [0, 0, 390, 71] }) +
        frag('patch', { x: 72, y: 361, scale: 1.3 }) +
        text('div', 852, 352, 32, [copy.mcp.left], 'support')) },

    { id: 'feature-pr', w: 1200, h: 800,
      html: feature(f.pr, frag('pr', { x: 72, y: 56, scale: 1056 / need('pr').width, crop: [0, 0, need('pr').width, 640] }) +
        `<div class="at" style="inset:0;background:linear-gradient(180deg, transparent 250px, var(--canvas) 600px)"></div>` +
        frag('prThread', { x: 260, y: 327, scale: 868 / need('prThread').width })) },

    { id: 'feature-explain', w: 1200, h: 800,
      html: feature(f.explain, frag('explain', { x: 72, y: 64, scale: 1056 / need('explain').width })) },
  ]
}

export const page = (b, theme) => `<!doctype html><html class="${theme}"><meta charset="utf-8"><link rel="stylesheet" href="/design/marketing/src/tokens.css"><link rel="stylesheet" href="/design/marketing/src/boards.css"><body><div class="board" style="width:${b.w}px;height:${b.h}px">${b.html.replaceAll('THEME', theme)}</div></body></html>`

export function pluginBoard(name, title, captures) {
  const { frag, need } = pieces(captures)
  const { width, height } = need(name)
  const scale = Math.min(1456 / width, 784 / height)
  return `<h2 class="at" style="left:72px;top:52px;font-size:54px">${esc(title)}</h2>` +
    frag(name, { x: (1600 - width * scale) / 2, y: 144 + (784 - height * scale) / 2, scale }).replace('/out/fragments/', '/out/plugin-capture/')
}
