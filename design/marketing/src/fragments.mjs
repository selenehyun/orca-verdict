// 제품 화면 조각. 실제 에디터(editor/frame.ts)를 예제 리뷰로 띄우고 data-anchor 이름으로 잘라 냅니다.
// 요소가 없거나, 가려졌거나, 있어야 할 글자가 없으면 실패합니다. 빈 그림을 만들지 않습니다.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { root, sleep, virtual } from './browser.mjs'
import { REVIEW_EXT } from '../../../src/build.mjs'

const AT = '2026-12-18T09:00:00Z'
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'))
const sample = () => json(`examples/sample-en${REVIEW_EXT}`)
const finding = (r, id) => r.findings.find((f) => f.id === id) ?? (() => { throw new Error(`예제에 ${id} 지적이 없습니다`) })()

// 카드가 그림에 들어가도록 설명 칸 일부를 뺀 데이터. 화면은 그대로 제품이 그립니다.
const brief = (f, ...drop) => { for (const k of drop) delete f[k] }

const only = (r, ...ids) => { r.findings = ids.map((id) => finding(r, id)); return r }

const SEEDS = {
  /** 아직 판단하지 않은 리뷰 */
  open() {
    const r = sample(), post = finding(r, 'post-not-idempotent')
    brief(finding(r, 'retry-on-4xx'), 'fix', 'decision', 'background', 'consequence', 'suggestion', 'explain', 'basis')
    brief(post, 'background', 'consequence', 'basis', 'edits', 'suggestion', 'explain', 'agreedBy', 'endLine') // 근거를 인용한 20번 줄 하나로
    return r
  },
  cover() {
    const r = sample(), post = finding(r, 'post-not-idempotent')
    const client = r.files.find((file) => file.path === 'src/api/client.ts')
    const hunk = client.hunks[1]
    const source = client.content.head.split('\n')
    hunk.header = '@@ -15,15 +16,18 @@ export class ApiClient {'
    hunk.lines.unshift(...[16, 17, 18].map((newNo) => ({ type: 'ctx', oldNo: newNo - 1, newNo, text: source[newNo - 1] })))
    brief(finding(r, 'retry-on-4xx'), 'fix', 'decision', 'background', 'consequence', 'suggestion', 'explain', 'basis')
    brief(post, 'background', 'consequence', 'basis', 'edits', 'suggestion', 'explain', 'agreedBy', 'endLine') // 근거를 인용한 20번 줄 하나로
    return only(r, 'post-not-idempotent')
  },
  /** 수락해서 넘긴 뒤 에이전트가 수정을 붙인 리뷰 */
  fixed() {
    const r = sample(), f = finding(r, 'retry-on-4xx')
    brief(f, 'background', 'consequence', 'suggestion', 'explain', 'basis')
    f.decision.submitted = true
    delete f.fix.commit
    f.fix.base = 'a1b2c3d' // 커밋하지 않은 수정: review_attach_fix의 기본 동작
    r.status = 'done'
    return r
  },
  /** 세 가지 판단: 수락, 기각, 질문. 넘기기 전 */
  judged() {
    const r = only(sample(), 'retry-on-4xx', 'sleep-already-aborted', 'abort-listener-leak', 'lost-attempts'), no = finding(r, 'sleep-already-aborted')
    delete finding(r, 'retry-on-4xx').fix
    no.decision = { state: 'dismissed', reason: 'out-of-scope', at: AT }
    no.confidence = 'confirmed' // Unverified 표시가 판단보다 먼저 읽히지 않게
    brief(no, 'explain')
    finding(r, 'abort-listener-leak').thread.length = 1
    return r
  },
  /** 같은 판단을 에이전트에게 넘긴 뒤 */
  sent() {
    const r = SEEDS.judged()
    for (const f of r.findings) if (f.decision) f.decision.submitted = true
    r.status = 'submitted'
    return r
  },
  /** 질문 하나를 주고받을 리뷰 */
  question() {
    const r = only(sample(), 'abort-listener-leak'), f = r.findings[0]
    brief(f, 'background', 'suggestion', 'explain', 'basis', 'consequence', 'edits', 'agreedBy')
    f.thread = []
    return r
  }
}

const line = (n, within = 'document') => `[...${within}.querySelectorAll('.line-numbers')].filter(e => e.checkVisibility() && e.textContent.trim() === '${n}').at(-1)`
const foot = `document.querySelector('[data-anchor="card.actions"]')`
const card = `document.querySelector('article.card')`
const collapse = (p) => p.ev(`document.querySelector('.top .icon-btn').click()`)
const pick = (id) => async (p) => {
  await p.ev(`document.querySelector('[data-anchor="chip.${id}"], [data-anchor="finding.${id}"], #card-${id}')?.click()`)
  await p.until(`document.querySelector('article#card-${id}')`, id)
}
const focus = (id) => async (p) => { await pick(id)(p); await collapse(p) }

/** box: 잘라 낼 네모의 [왼쪽, 위, 오른쪽, 아래]를 정하는 요소와 변. text: 네모 안에 꼭 보여야 할 글자. marks: 선을 이을 자리. */
const all = (e) => Array(4).fill(e)
const anchor = (n) => `document.querySelector('[data-anchor="${n}"]')`
const thread = `document.querySelector('.gh-thread:not(.folded)')`
// 새 줄 번호부터 카드 오른쪽 끝까지. 옛 줄 번호 칸은 자릅니다.
const GUTTER = 44

/** 지적을 열고 카드의 머리(제목과 상태)만 */
const top = (id, ...text) => ({ act: pick(id), center: true, box: [card, card, card, `document.querySelector('.card-head')`], pad: [0, 0, 0, 2], text })

export const QUESTION = "Isn't the listener collected once sleep ends?"
const ANSWER = finding(sample(), 'abort-listener-leak').thread[1].text
/** 연속 화면은 모두 같은 자리, 같은 크기로 자릅니다. */
const frame = { box: [card, line(7), card, line(7)], pad: [GUTTER, 0, 0, 380], marks: { cursor: `document.querySelector('.ac')`, row: `(document.querySelector('.question-response') ?? document.querySelector('.ask-more'))` } }
/** 기다리는 점은 제품의 움직임(ac-wait)을 at초에서 멈춰 찍습니다. */
const dots = (p, at) => p.ev(`(document.querySelector('#dots') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'dots' }))).textContent = ${JSON.stringify([0, .15, .3].map((d, i) => `.ac-question-dots i:nth-child(${i + 1}) { animation: ac-wait 1s ease-in-out ${(d - at).toFixed(2)}s infinite paused !important }`).join(''))}`)

/** 지적에 질문을 쓰고, 에이전트를 기다리고, 답을 받는 연속 화면. 키 입력, 대기 표시, 답이 열리는 자리는 모두 제품이 그립니다. 답 문장만 예제입니다.
 *  답변 카드의 아이콘과 이름도 제품이 그립니다. */
const asking = {
  seed: 'question', w: 860, h: 1300, level: 'quiet',
  act: async (p) => {
    await focus('abort-listener-leak')(p)
    await p.ev(`window.__handlers['agent.attach'] = async () => ({ workspace: { id: 'ws1', name: 'sample' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } })
      window.__edit = (change) => { const r = JSON.parse(window.__text); change(r.findings[0]); window.__replace(JSON.stringify(r)) }
      window.__handlers['agent.ask'] = async ({ request }) => { window.__edit((f) => { f.explain ??= { steps: [], requests: [] }; f.explain.requests.push(request) }); return { workspace: { id: 'ws1', name: 'sample' }, terminalId: 't1', agent: 'claude' } }`)
    await p.ev(`${anchor('header.agent')}.click()`)
    await p.until(`${anchor('header.agent')}.querySelector('.agent-dot')`, '에이전트 연결')
    await p.ev(`document.activeElement.blur()`)
    await p.key('?', 'Slash', 8)
    await p.until(`document.activeElement.matches('.ask-more textarea')`, '질문 칸')
    await p.cdp('Input.insertText', { text: QUESTION })
  },
  cut: {
    asking: { ...frame, keep: true, text: ['Every retry leaves'] },
    // 움직이는 그림의 배경: 카드 위와 아래의 코드
    codeAbove: { box: [card, line(10), card, line(13)], pad: [GUTTER, 0, 0, 12], text: ['addEventListener', 'reject(signal.reason)'] },
    codeBelow: { box: [card, line(14), card, line(21)], pad: [GUTTER, 0, 0, 0], text: ['withRetry'] },
    waiting1: { ...frame, keep: true, act: async (p) => {
      await p.key('Enter', 'Enter', process.platform === 'darwin' ? 4 : 2)
      await p.until(`document.querySelector('.ac-question.waiting:not([hidden])')`, '기다리는 커서')
      await p.ev(`window.__at += 1000`)
      await p.until(`document.querySelector('.question-elapsed')?.textContent.includes('0:01')`, '기다린 시간')
      await dots(p, .3)
    }, text: ['Claude', 'Waiting for a reply', '0:01', QUESTION] },
    landed: { ...frame, keep: true, act: async (p) => {
      await p.ev(`window.__edit((f) => { const q = f.explain.requests[0]; q.answeredAt = new Date().toISOString(); f.thread.push({ id: 'a1', requestId: q.id, from: 'agent', agentId: 'claude', at: q.answeredAt, text: ${JSON.stringify(ANSWER)} }) })`)
      await p.until(`document.querySelector('.ac-question:not([hidden]):not(.waiting)')?.innerText.includes('The caller keeps')`, '그 자리에 열린 답')
      await p.ev(`document.querySelector('.ac-question-close').click()`)
      await p.until(`document.querySelector('.ac-question[hidden]') && document.querySelector('.question-response .answer-text')`, '카드로 돌아간 답')
      // 답이 돌아온 뒤 1초쯤 켜지는 강조와 커서의 안내는 시간에 따라 바뀌므로 뺍니다.
      await p.ev(`document.head.append(Object.assign(document.createElement('style'), { textContent: '.ac, .ac-dim, .ac-cap { visibility: hidden !important } .monaco-editor .ac-hl { background: none !important }' }))`)
      await p.until(`!document.querySelector('.question-landed')`, '강조가 꺼짐')
    }, text: ['Claude', 'The caller keeps the signal', QUESTION] }
  }
}

/** 예제 답. 실제로는 모델이 씁니다. basis는 diff의 줄 그대로여야 제품이 받습니다. */
const BEHAVIOR = { hunk: 'src/cart.ts#0', basis: '    sum += item.price * item.qty', text: 'Negative quantities used to lower the subtotal, but now count as zero.' }

/** 화면 하나에서 여러 조각을 자릅니다.
 *  box: 네모의 [왼쪽, 위, 오른쪽, 아래]를 정하는 요소. pad: 변마다 바깥으로 넓힐 px. text: 네모 안에 꼭 보여야 할 글자.
 *  marks: 시안이 조각 안에서 다시 짚어야 하는 요소. center: 찍기 전에 화면 가운데로 옮김. */
const SCREENS = {
  /** 막아야 하는 지적을 연 화면 */
  blocking: {
    seed: 'open', w: 760, h: 1700, css: '.card-head, .card-body { max-width: 470px }', act: focus('post-not-idempotent'), // 카드는 그림 밖으로 이어져도 글은 그 안에서 줄을 바꿉니다
    cut: { hero: { box: [card, line(19), card, line(24)], pad: [GUTTER, 0, 0, 0], text: ['A retry after a timeout can create the same order up to 6 times', 'Accept', 'Dismiss', 'Comment', 'withRetry'] } }
  },
  cover: {
    seed: 'cover', w: 820, h: 1700, css: '.card-head, .card-body { max-width: 470px }', act: focus('post-not-idempotent'), // 카드는 그림 밖으로 이어져도 글은 그 안에서 줄을 바꿉니다
    cut: { coverTall: { box: [card, line(16), card, line(28)], pad: [GUTTER, 0, 0, 15], text: ['A retry after a timeout can create the same order up to 6 times', 'Accept', 'Dismiss', 'Comment', 'withRetry', 'Creates a resource', 'retries: 5'] } }
  },
  /** 이야기를 끌고 가는 지적: 5xx는 다시 시도하지 않음 */
  warning: {
    seed: 'open', w: 760, h: 1700, act: focus('retry-on-4xx'),
    cut: {
      claim: { box: [card, card, card, `document.querySelector('.card-head')`], pad: [0, 0, 0, 2], text: ['A 500 from the server is never retried', 'client.ts:8'] },
      actions: { box: [card, foot, anchor('btn.ask'), foot], pad: [0, 0, 18, 0], text: ['Accept', 'Dismiss', 'Comment'] }
    }
  },
  /** 같은 판단을 에이전트에게 넘긴 뒤의 카드 머리 */
  sent: {
    seed: 'sent', w: 760, h: 1700, act: collapse,
    cut: {
      sentAccepted: top('retry-on-4xx', 'A 500 from the server is never retried', 'Accepted', 'handed over'),
      sentDismissed: top('sleep-already-aborted', 'A cancelled request still waits out the full delay', 'Dismissed', 'handed over')
    }
  },
  ask: asking,
  /** 지적이 없는 PR에서 코드를 끌어 선택하고 Explain을 받은 화면. 드래그는 실제 마우스 입력이고, 답 문장만 예제입니다. */
  explain: {
    file: `readme-pr${REVIEW_EXT}`, gh: true, w: 1000, h: 900, level: 'quiet', director: '',
    act: async (p) => {
      await p.until(thread, 'PR 대화'); await collapse(p); await p.still()
      await p.ev(`(() => { window.__handlers['director.plan'] = async (i) => i.selectionId ? { cues: [{ form: 'label', text: ${JSON.stringify(EXPLAIN)} }], dropped: [], source: 'director', ms: 1 } : { cues: [], dropped: [], source: 'director', ms: 1 } })()`)
      // 5번 줄 처음부터 끝까지
      const [a, b] = await p.ev(`(() => { const l = [...document.querySelectorAll('.view-line')].find((e) => e.checkVisibility() && e.textContent.includes('Math.max(0,') && e.textContent.includes('reduce')); const f = [...document.querySelectorAll('.view-line')].find((e) => e.checkVisibility() && e.textContent.includes('Quantities'))
        const r = (e) => { const s = document.createRange(); s.selectNodeContents(e); return s.getBoundingClientRect() }
        const x = r(f.querySelector('span span:last-child') ?? f), y = r(l); return [[x.left + 1, x.top + x.height / 2], [y.right - 1, y.top + y.height / 2]] })()`)
      await p.drag(a, b)
      await p.until(`document.querySelector('.ac-selection:not([hidden]) [aria-busy=false]')`, 'Explain 답')
      await p.until(`document.querySelector('.selection-mark-dot')`, '저장된 Explain 점')
    },
    cut: { explain: { box: [`document.querySelector('.selection-mark-dot')`, line(1, `${thread}.closest('.file')`), `[...document.querySelectorAll('button')].filter((e) => e.checkVisibility() && e.textContent.trim() === 'Comment').at(-1)`, line(11, `${thread}.closest('.file')`)], pad: [14, 0, 24, 0], text: ['Adds up price', 'Ask about the selection', 'Quantities below zero count as zero.'] } }
  },
  fixed: {
    seed: 'fixed', w: 760, h: 1700, act: focus('retry-on-4xx'),
    cut: {
      patch: { box: all(anchor('card.fix')), text: ['New fix', 'r.status >= 500'] },
      verdicts: { box: [anchor('btn.fixOk'), foot, anchor('btn.reopen'), foot], pad: [18, 0, 7, 0], text: ['Fix OK', 'Fix again'] }
    }
  },
  /** GitHub PR 화면 전체: 파일 목록과 Viewed, split diff, 줄에 달린 대화 */
  pr: {
    file: `readme-pr${REVIEW_EXT}`, gh: true, whole: true, mode: 'split', w: 1280, h: 760, act: (p) => p.until(thread, 'PR 대화'),
    cut: {
      pr: { box: all('document.body'), text: ['1 pending', 'Submit review', 'cart.ts', 'Viewed', 'Files 4', 'Conversation'] }
    }
  },
  prThread: {
    file: `readme-pr${REVIEW_EXT}`, gh: true, w: 840, h: 1300, act: async (p) => { await p.until(thread, 'PR 대화'); await collapse(p) },
    cut: { prThread: { box: all(thread), text: ['Should VIP and TEN be combinable?', 'Pending', 'Resolve', 'Edit'] } }
  }
}

SCREENS.pluginPr = {
  ...SCREENS.pr, w: 2000, h: 785,
  act: async (p) => {
    await SCREENS.pr.act(p)
    // 기본으로 켜진 Changed behavior. README의 좁은 화면에서는 문장이 잘려 여기서만 보여 줍니다. 하네스는 꺼 두므로 켜고, 답 문장만 예제로 줍니다.
    await p.ev(`(window.__handlers['explain.changedBehavior'] = async () => ({ checks: ${JSON.stringify([BEHAVIOR])} }), orca.settings.set('changedBehavior', true))`)
    await p.until(`document.querySelector('.changed-behavior-inline')?.checkVisibility()`, '달라진 동작')
    // 달라진 동작이 오면 목록이 Findings로 바뀝니다. 이 그림은 바뀐 파일 목록을 보여 줍니다.
    await p.ev(`${anchor('tab.files')}.click()`)
    await p.until(`${anchor('tab.files')}.getAttribute('aria-selected') === 'true'`, 'Files 탭')
  },
  cut: { pr: { ...SCREENS.pr.cut.pr, marks: { thread } } }
}
const askLine = `[...document.querySelectorAll(".line-numbers")].find(e => e.checkVisibility() && e.textContent.trim() === "12")`
SCREENS.pluginAsk = {
  ...SCREENS.ask, whole: true,
  cut: {
    waiting1: SCREENS.ask.cut.waiting1,
    landed: {
      box: [askLine, askLine, card, card],
      pad: [9, 0, 0, 3],
      act: SCREENS.ask.cut.landed.act,
      text: [QUESTION, 'The caller keeps the signal', 'Claude', 'Accept', 'Dismiss', 'Comment']
    }
  }
}

// 단순화는 이것뿐입니다: 카드 아래 줄의 안내 문장과 높이 조절 손잡이를 숨겨 버튼이 한 줄에 놓이게 합니다. 창 전체 화면(whole)은 그대로 둡니다.
const TRIM = '.card-foot .say, .card-foot .spacer, .card-resize { display: none !important }'

/** 예제 답. 실제로는 모델이 씁니다. 5번 줄의 코드가 하는 일만 말합니다. */
const EXPLAIN = 'Adds up price × quantity. Math.max turns a negative quantity into 0, so a bad row cannot lower the total.'

const INIT = `{
  const D = Date; globalThis.__at = D.parse('${AT}') // 연속 화면만 앞으로 돌립니다
  globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(globalThis.__at) } }
  let n = 0; crypto.randomUUID = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0')
  D.now = Date.now = () => globalThis.__at
  addEventListener('DOMContentLoaded', () => document.head.append(
    Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/design/marketing/src/tokens.css' }),
    Object.assign(document.createElement('style'), { textContent: '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; font-variant-ligatures: none !important }' })))
}`

/** 화면 하나를 띄워 조각을 모두 dir에 씁니다. 조각마다 { width, height, marks }(화면 px)를 돌려줍니다. */
export async function capture(browser, name, theme, dir) {
  const f = SCREENS[name]
  const file = f.file ?? `marketing-${f.seed}${REVIEW_EXT}`
  if (f.seed) virtual.set(`/scripts/shots/${file}`, JSON.stringify(SEEDS[f.seed]()))
  const p = await browser.page({ width: f.w, height: f.h, scale: 3, init: INIT })
  try {
    await p.go(`/scripts/shots/index.html?file=${file}&level=${f.level ?? 'off'}&mode=${f.mode ?? 'unified'}&theme=${theme}&locale=en&color=purple&director=${f.director ?? 'off'}&gh=${f.gh ? 'remote' : ''}&rec=readme-pr.rec.json`)
    await p.until(f.gh ? thread : `document.querySelector('.card, .chip')`, name)
    await p.ev(`Promise.all(['400 13px "Verdict Sans"', '600 13px "Verdict Sans"', '400 12px "Verdict Mono"'].map((x) => document.fonts.load(x).then((l) => { if (!l.length) throw new Error('글꼴을 읽지 못했습니다: ' + x) })))`)
    if (!f.whole) await p.ev(`document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(TRIM + (f.css ?? ''))} }))`)
    // Monaco가 문법을 읽기 전에 그린 지운 줄은 색이 없는 채로 남습니다. 문법을 읽은 뒤 보기를 바꿨다 돌아와 다시 그립니다.
    if (!f.mode) for (const to of ['Split', 'Unified']) {
      await p.ev(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${to}').click()`)
      await p.until(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '${to}' && b.getAttribute('aria-checked') === 'true')`, to)
      await sleep(400)
    }
    await f.act(p)
    await p.still()
    const sizes = {}
    for (const [cut, { box, pad = [0, 0, 0, 0], text, center, act, keep, marks = {} }] of Object.entries(f.cut)) {
      if (act) { await act(p); await p.still() }
      if (center) { await p.ev(`${box[0]}?.scrollIntoView({ block: 'center' })`); await p.still() }
      const at = await p.ev(`(() => {
        const el = [${box.join(', ')}]
        const none = el.findIndex((e) => !e)
        if (none >= 0) return { missing: ${JSON.stringify(box)}[none] }
        const r = el.map((e) => e.getBoundingClientRect())
        const x = r[0].left - ${pad[0]}, y = r[1].top - ${pad[1]}, right = r[2].right + ${pad[2]}, bottom = r[3].bottom + ${pad[3]}
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        let words = ''
        for (let n; (n = walk.nextNode());) {
          const range = document.createRange(); range.selectNodeContents(n)
          const b = range.getBoundingClientRect()
          if (b.width && b.bottom > y && b.top < bottom && b.right > x && b.left < right && n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
            // 다른 것에 가려진 글자는 보이는 것으로 세지 않습니다.
            const top = document.elementFromPoint((Math.max(b.left, x) + Math.min(b.right, right)) / 2, (b.top + b.bottom) / 2)
            if (top && (top.contains(n.parentElement) || n.parentElement.contains(top))) words += n.data
          }
        }
        words = words.replace(/\\s+/g, ' ')
        return { x, y, width: right - x, height: bottom - y, inside: x >= -1 && y >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1, lost: ${JSON.stringify(text)}.filter((w) => !words.includes(w)) }
      })()`)
      if (at.missing) throw new Error(`${cut}: 자를 자리를 찾지 못했습니다: ${at.missing}`)
      if (!(at.width > 40 && at.height > 16)) throw new Error(`${cut}: 자른 크기가 ${at.width}×${at.height}입니다`)
      if (!at.inside) throw new Error(`${cut}: 자를 자리가 창 밖으로 나갔습니다 ${JSON.stringify(at)}`)
      if (at.lost.length) throw new Error(`${cut}: 있어야 할 글자가 없습니다: ${at.lost.join(' / ')}`)
      const clip = { x: Math.round(at.x), y: Math.round(at.y), width: Math.round(at.width), height: Math.round(at.height) }
      writeFileSync(join(dir, `${cut}-${theme}.png`), await p.shot(clip).catch((e) => { throw new Error(`${cut}: ${e.message}`) }))
      // keep: 움직이는 그림이 다시 쓰도록 카드의 HTML도 남깁니다.
      sizes[cut] = { ...(keep && { html: (await p.ev(`${card}.outerHTML`)).replace(/http:\/\/127\.0\.0\.1:\d+/g, '') }), width: clip.width, height: clip.height, marks: await p.ev(`Object.fromEntries(Object.entries({ ${Object.entries(marks).map(([k, v]) => `${k}: ${v}`).join(', ')} }).map(([k, e]) => { const r = e.getBoundingClientRect(); return [k, [r.x - ${clip.x}, r.y - ${clip.y}, r.width, r.height]] }))`) }
    }
    // 밝은 테마의 --orca-* 값은 html의 style에 있으므로 함께 옮깁니다.
    if (f.cut.asking) sizes.css = await p.ev(`[...document.styleSheets].filter((x) => !x.href).map((x) => [...x.cssRules].map((r) => r.cssText).join('\\n')).filter((x) => /\\.card-head|--orca-ring:/.test(x)).join('\\n') + '\\nhtml {' + document.documentElement.style.cssText + '}'`)
    if (p.errors.length) throw new Error(`${name}: ${p.errors[0]}`)
    return sizes
  } catch (e) {
    throw new Error(`${name} (${theme}): ${e.message}`, { cause: e })
  } finally { await p.close() }
}
