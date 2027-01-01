// 움직이는 그림. 제품의 카드 HTML과 CSS를 그대로 놓고, seek(초)가 그 시각의 모습을 정합니다.
// 프레임마다 시각을 지정해 찍으므로 같은 입력이면 같은 프레임이 나옵니다.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { virtual } from './browser.mjs'
import { caption, copy } from './boards.mjs'
import { QUESTION } from './fragments.mjs'

const FPS = 25
/** 장면의 시각(초). 움직임을 고칠 때는 여기만 고칩니다. */
const TIME = {
  type: [0.3, 1.3], // 질문 입력
  send: [1.5, 1.9], // 입력 칸이 질문 줄로
  agent: [2.0, 2.35], // 아이콘과 대기 줄이 나타남
  work: [2.35, 3.75], // 아이콘이 한 번 숨 쉼
  swap: [3.75, 3.95], // 대기 글이 사라짐
  open: [3.9, 4.3], // 답변 상자가 열림
  text: [4.0, 4.55], // 답이 위에서부터 나타남
  back: [6.5, 7.0], // 처음으로
  end: 7
}
const W = 1200, H = 800, PANEL = { x: 72, y: 190, w: 1056, h: 557 }, GUTTER = 44, CARD = 600, SCALE = PANEL.w / (GUTTER + CARD)
/** 카드 위에 보이는 코드 줄 수와 한 줄의 높이. 카드 글자를 크게 두려고 두 줄만 둡니다. */
const ABOVE = 2, LINE = 20

/** 브라우저 안에서 돕니다. */
function scene({ T, QUESTION, waiting, landed }) {
  const $ = (s, el = document) => el.querySelector(s) ?? (() => { throw new Error('움직이는 그림: 카드에 ' + s + '가 없습니다') })()
  const part = (html, s) => { const d = document.createElement('div'); d.innerHTML = html; return $(s, d) }
  const el = (cls, ...kids) => { const d = document.createElement('div'); d.className = cls; d.append(...kids); return d }
  const panel = $('.m-panel'), card = $('article.card'), ask = $('.ask-more', card), input = $('textarea', ask)
  $('.parts', card).remove(); $('.explain-row', card).remove()
  const me = part(waiting, '.msg.human'), row = part(waiting, '.question-response'), wait = $('.question-progress', row), text = part(landed, '.question-response .answer-text')
  const turn = el('m-turn', ask, me), box = el('m-agent', row)
  row.append(text)
  $('.card-body', card).append(el('m-thread', turn, box))
  input.focus({ preventScroll: true })
  const mark = $('.who .agent-picker-mark', row)
  const full = (e) => e.getBoundingClientRect().height / SCALE_
  const SCALE_ = card.getBoundingClientRect().width / card.offsetWidth
  const h = { ask: full(ask), me: full(me), done: 0, wait: 0 }
  h.done = full(row); text.style.display = 'none'; h.wait = full(row); text.style.display = ''
  if (!(h.done > h.wait + 20 && h.ask > h.me && h.wait > 20)) throw new Error('움직이는 그림: 줄 높이가 이상합니다 ' + JSON.stringify(h))
  const clamp = (x) => Math.min(1, Math.max(0, x))
  const at = (t, [a, b]) => { const x = clamp((t - a) / (b - a)); return 1 - (1 - x ** 1.5) ** 3 } // 부드럽게 출발해 길게 감속
  const mix = (a, b, x) => a + (b - a) * x
  const cut = ([a, b], from, to) => [mix(a, b, from), mix(a, b, to)]
  window.seek = (t) => {
    const back = at(t, cut(T.back, .3, 1)), send = at(t, T.send) * (1 - back), agent = at(t, T.agent), open = at(t, T.open)
    const gone = at(t, cut(T.back, 0, .65)), fresh = at(t, cut(T.back, .45, 1))
    input.value = t >= T.back[0] ? '' : QUESTION.slice(0, Math.round(clamp((t - T.type[0]) / (T.type[1] - T.type[0])) * QUESTION.length))
    turn.style.height = ask.style.maxHeight = mix(h.ask, h.me, send) + 'px'
    ask.style.opacity = t >= T.back[0] ? fresh : 1 - at(t, cut(T.send, 0, .6))
    me.style.opacity = at(t, cut(T.send, .25, .85)) * (1 - gone)
    const size = mix(h.wait, h.done, open)
    row.style.height = size + 'px'
    box.style.height = (size + 8) * agent * (1 - back) + 'px'
    box.style.opacity = agent * (1 - gone)
    const w = clamp((t - T.work[0]) / (T.work[1] - T.work[0]))
    mark.style.opacity = 1 - .55 * (1 - Math.cos(2 * Math.PI * w)) / 2
    wait.style.opacity = 1 - at(t, T.swap)
    const shown = at(t, T.text) * 140
    // 카드 아래의 코드는 한 줄이 온전히 들어올 때만 보입니다.
    const bounds = panel.getBoundingClientRect(), rect = card.getBoundingClientRect()
    if (rect.left < bounds.left || rect.top < bounds.top || rect.right > bounds.right + .01 || rect.bottom > bounds.bottom)
      throw new Error(t + '초: 카드가 그림 틀 밖으로 나갔습니다')
    const floor = bounds.bottom
    for (const line of document.querySelectorAll('.m-line')) line.style.opacity = clamp((floor - line.getBoundingClientRect().bottom) / 8)
    text.style.maskImage = `linear-gradient(#000 ${shown - 40}%, transparent ${shown}%)`
  }
}

/** 글자가 없어야 하는 자리(그림 px). card는 언제나 한 색, answer는 다 나타난 뒤(full)로 언제나 한 색이어야 합니다. */
function plain() {
  const box = (s) => document.querySelector(s).getBoundingClientRect()
  const agent = document.querySelector('.m-agent'), opacity = Number(getComputedStyle(agent).opacity)
  const c = box('article.card'), head = box('.card-head'), foot = box('.card-foot'), clip = agent.getBoundingClientRect(), a = box('.question-response')
  const bottom = Math.min(a.bottom, clip.bottom), sides = (r, top, end, inner) => [[r.left + inner[0], top, r.left + inner[1], end], [r.right - inner[1], top, r.right - inner[0], end]]
  return {
    card: [...sides(c, head.top + 8, foot.top - 5, [9, 26]), ...sides(c, foot.top + 6, foot.bottom - 6, [9, 26])],
    answer: opacity > 0 && bottom - a.top > 40 ? [...sides(a, a.top + 16, bottom - 16, [4, 15]), ...(bottom === a.bottom ? [[a.left + 16, bottom - 12, a.right - 16, bottom - 5]] : [])] : [],
    opacity
  }
}

const STYLE = `
h2.at { position: absolute; margin: 0; white-space: nowrap; color: var(--ink); font-family: var(--sans); font-weight: var(--head-weight); letter-spacing: var(--head-track); -webkit-font-smoothing: antialiased; } .quiet { color: var(--ink-2); }
html, body { margin: 0; height: 100%; overflow: hidden; background: var(--canvas) !important; }
*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
.m-panel { position: absolute; left: ${PANEL.x}px; top: ${PANEL.y}px; width: ${PANEL.w}px; height: ${PANEL.h}px; overflow: hidden; border-radius: var(--radius); background: var(--panel); outline: 1px solid var(--hair); }
.m-view, .m-view .file { padding: 0 !important; margin: 0; }
.m-view .m-card { margin-left: ${GUTTER}px; }
.m-view { display: block !important; width: ${GUTTER + CARD}px; transform: scale(${SCALE}); transform-origin: 0 0; font-family: var(--sans); }
.m-code { overflow: hidden; } .m-code img { display: block; }
.m-view .zone, .m-view .zone-inner { position: static !important; width: auto !important; height: auto !important; padding: 0 !important; }
.m-view .m-card { position: relative; margin-top: -4px; /* 카드까지 내려오는 심각도 선을 잇습니다 */ padding: 0 0 8px !important; border: 0; overflow: visible; }
.m-card article.card { height: auto !important; max-height: none !important; margin: 0 !important; }
.m-card .card-body { height: auto !important; max-height: none !important; overflow: visible !important; }
.card-foot .say, .card-foot .spacer, .card-resize { display: none !important; }
.m-turn { position: relative; } .m-turn > * { position: absolute !important; inset: 0 0 auto; margin: 0 !important; }
.m-turn .ask-more { overflow: hidden; }
.m-agent { padding-top: 8px; box-sizing: border-box; overflow: hidden; }
.m-agent .question-response { position: relative; box-sizing: border-box; overflow: hidden; min-height: 0; }
.m-agent .question-progress { position: absolute; }
`
/** Chrome은 드물게 깨진 그림을 줍니다. 잇달아 두 번 같은 그림만 받습니다. */
async function steady(p) {
  for (let i = 0, last; i < 20; i++) {
    const { data } = await p.cdp('Page.captureScreenshot')
    if (data === last) return Buffer.from(data, 'base64')
    last = data
  }
  throw new Error('움직이는 그림: 프레임이 멈추지 않습니다')
}

/** 프레임을 모두 찍어 [{ png, ms }]로. 이어진 같은 프레임은 하나로 합칩니다. */
export async function film(browser, known, theme) {
  const { css, codeAbove, codeBelow, asking, waiting1, landed } = known
  /** 찍은 코드의 from px부터 height px만큼 */
  const code = (name, from, height, cls = '') => `<div class="m-code ${cls}" style="height:${height}px;margin:0"><img src="/design/marketing/out/fragments/${name}-${theme}.png" width="${known[name].width}" style="margin-top:${-from}px"></div>`
  const hidden = codeAbove.height - 12 - ABOVE * LINE // 12: 마지막 줄에서 카드까지 내려오는 선
  const url = `/motion/${theme}.html`
  virtual.set(url, `<!doctype html><html class="${theme}"><meta charset="utf-8"><style>${css}</style><link rel="stylesheet" href="/design/marketing/src/tokens.css"><style>${STYLE}</style>
<body>${caption(copy.features.ask)}<div class="m-panel"><div class="m-view diff">${code('codeAbove', hidden, codeAbove.height - hidden)}<div class="m-card file current"><div class="zone"><div class="zone-inner">${asking.html}</div></div></div>${Array.from({ length: Math.floor(codeBelow.height / LINE) }, (_, i) => code('codeBelow', i * LINE, LINE, 'm-line')).join('')}</div></div></body></html>`)
  const p = await browser.page({ width: W, height: H })
  try {
    await p.go(url)
    await p.until(`document.readyState === 'complete' && document.querySelector('article.card')`, '움직이는 그림')
    await p.ev(`Promise.all([...['400 13px "Verdict Sans"', '600 13px "Verdict Sans"'].map((x) => document.fonts.load(x)), ...[...document.images].map((i) => i.decode())])`)
    await p.ev(`window.plain = ${plain}`)
    await p.ev(`(${scene})(${JSON.stringify({ T: TIME, QUESTION, waiting: waiting1.html, landed: landed.html })})`)
    const frames = []
    let was
    const seek = (t) => p.ev(`new Promise((r) => { seek(${t}); requestAnimationFrame(() => requestAnimationFrame(() => r(document.querySelector('.m-view').innerHTML + document.querySelector('textarea').value))) })`)
    await seek(0); await p.shot() // 글꼴과 아이콘이 다 그려진 뒤부터
    for (let i = 0; i < TIME.end * FPS; i++) {
      const now = await seek(i / FPS)
      if (now === was) { frames.at(-1).ms += 1000 / FPS; continue } // 멈춘 동안은 다시 찍지 않습니다
      was = now
      const png = await steady(p), key = createHash('sha1').update(png).digest('hex')
      if (frames.at(-1)?.key === key) frames.at(-1).ms += 1000 / FPS
      else frames.push({ png, key, ms: 1000 / FPS, t: i / FPS, plain: await p.ev('plain()') })
    }
    if (p.errors.length) throw new Error(p.errors[0])
    // 움직임을 줄인 사람을 위한 정지 이미지: 답이 다 나온 순간
    return { frames, still: frames.findLast((f) => f.t < TIME.back[0]).png }
  } finally { await p.close() }
}

/** 반복하는 animated WebP(무손실). img2webp는 libwebp에 들어 있습니다. */
export function webp(frames, file) {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-film-'))
  try {
    const args = frames.flatMap(({ png, ms }, i) => { const f = join(dir, `${String(i).padStart(4, '0')}.png`); writeFileSync(f, png); return ['-d', String(ms), '-lossless', '-m', '4', f] })
    execFileSync(process.env.IMG2WEBP ?? 'img2webp', ['-loop', '0', '-min_size', ...args, '-o', file], { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (e) { throw new Error(`${file}: img2webp가 실패했습니다(brew install webp): ${e.stderr || e.message}`) } finally { rmSync(dir, { recursive: true, force: true }) }
}

/** 다 만든 파일을 다시 풀어, 모든 프레임에서 카드와 답변 상자의 바탕이 한 색인지 봅니다. */
export async function checkFills(browser, file, frames) {
  const path = `/motion/check/${basename(file)}`
  virtual.set(path, readFileSync(file)); virtual.set('/motion/check.html', '<!doctype html>')
  const p = await browser.page({ width: 100, height: 100 })
  try {
    await p.go('/motion/check.html')
    await p.until(`location.pathname === '/motion/check.html' && document.readyState === 'complete'`, '색 검사')
    const bad = await p.ev(`(async (want) => {
      const d = new ImageDecoder({ type: 'image/webp', data: await (await fetch('${path}')).arrayBuffer() })
      await d.tracks.ready; await d.completed
      if (d.tracks.selectedTrack.frameCount !== want.length) return '프레임이 ' + d.tracks.selectedTrack.frameCount + '장입니다. ' + want.length + '장이어야 합니다'
      const g = new OffscreenCanvas(${W}, ${H}).getContext('2d', { willReadFrequently: true }), seen = {}
      for (let i = 0; i < want.length; i++) {
        const { image } = await d.decode({ frameIndex: i }); g.drawImage(image, 0, 0); image.close()
        for (const part of ['card', 'answer']) {
          const found = new Set()
          for (const [l, t, r, b] of want[i].plain[part]) {
            const x = Math.ceil(l), y = Math.ceil(t), w = Math.floor(r) - x, h = Math.floor(b) - y
            if (w < 1 || h < 1) continue
            for (const v of new Uint32Array(g.getImageData(x, y, w, h).data.buffer)) found.add(v)
          }
          // 답변 상자가 반투명한 동안에는 Chrome이 타일마다 반올림을 달리해 채널이 1씩 다를 수 있습니다.
          const { opacity } = want[i].plain
          const fading = part === 'answer' && opacity > 0 && opacity < 1
          if (found.size > 1 && !(fading && [0, 8, 16, 24].every((bits) => {
            const channel = [...found].map((v) => v >>> bits & 255)
            return Math.max(...channel) - Math.min(...channel) <= (bits === 24 ? 0 : 1)
          }))) return want[i].t + '초: ' + part + ' 바탕에 색이 ' + found.size + '가지입니다'
          if (!found.size || fading) continue
          const [c] = found
          if ((seen[part] ??= c) !== c) return want[i].t + '초: ' + part + ' 바탕색이 앞 프레임과 다릅니다'
        }
      }
      return seen.card && seen.answer ? '' : '바탕을 찾지 못했습니다'
    })(${JSON.stringify(frames.map(({ t, plain }) => ({ t, plain })))})`)
    if (bad) throw new Error(`${file}: ${bad}`)
  } finally { await p.close() }
}
