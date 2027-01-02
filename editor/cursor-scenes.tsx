/** @jsxImportSource ../vendor/react */
// What the six pictures of the cursor's settings window show at a moment `t` from 0 to 1 (cursor-preview.tsx runs the clock): grey bars
// for code, a pointer for the person, and the agent's cursor in the colour it has now, as the review itself draws them
// (cursor/renderer.ts). Every mark is worked out from LINES, so it is where its words are.
import type { ReactNode } from '../vendor/react/react.js'
import type { Feature } from '../src/cursor/cue'
import { t as say } from '../src/i18n'

type At = [x: number, y: number]
/** A stretch of one line: from `x0` to `x1`. */
type Row = { line: number; x0: number; x1: number }
export const W = 320
export const H = 180
const LINE_H = 18
/** Where the code starts, and the edge of the line numbers before it. */
const CODE = 40
const GUTTER = 26
const AGENT = 'rgb(var(--agent))'
const LINE = 'rgb(var(--agent-line))'

const clamp = (x: number) => Math.max(0, Math.min(1, x))
/** 0 before `a`, 1 after `b`, eased between them. */
const ease = (t: number, a: number, b: number) => ((x) => x * x * (3 - 2 * x))(clamp((t - a) / (b - a)))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** Where the person's pointer is, from its stops: `[time, x, y]`. The last is where it began, so the next round has no jump. */
function along(t: number, ...stops: [number, number, number][]): At {
  const i = stops.filter(([at]) => t >= at).length - 1
  const [from, x, y] = stops[i]
  const to = stops[i + 1]
  const k = to ? ease(t, from, to[0]) : 0
  return to ? [mix(x, to[1], k), mix(y, to[2], k)] : [x, y]
}
/** What a round adds goes before the next one starts. */
const stay = (t: number) => 1 - ease(t, 0.94, 0.98)
/** For code that scrolls: what the round added goes, then the code scrolls back. It never leaves the picture. */
const until = (t: number) => 1 - ease(t, 0.86, 0.89)
const scrolled = (t: number, by: number, a: number, b: number) => -by * (ease(t, a, b) - ease(t, 0.89, 0.99))

/** Its indent, then its words. */
const LINES = [[40, 24, 44], [56, 38, 76], [56, 90, 28], [56, 36, 44, 40], [40, 30], [40, 74, 46], [56, 44, 60], [56, 84], [56, 40, 66], [40, 24], [40, 28, 52], [56, 70, 30], [56, 38, 52, 30], [40, 64, 50], [56, 72, 30], [40, 20]]
const ROWS = 21
const top = (line: number) => 6 + line * LINE_H
/** Where each word of a line starts and ends. */
function words(line: number): At[] {
  let [x, ...widths] = LINES[line % LINES.length]
  return widths.map((w) => ((x += w + 8), [x - w - 8, x - 8]))
}
const endOf = (line: number) => words(line).at(-1)![1]
const word = (line: number, i: number): Row => ({ line, x0: words(line)[i][0], x1: words(line)[i][1] })
const whole = (from: number, to: number): Row[] => Array.from({ length: to - from + 1 }, (_, i) => ({ line: from + i, x0: GUTTER, x1: W }))
/** As the editor selects: from the press to the line's end, whole lines, and on the last line up to the pointer. */
function selected([x, y]: At, [toX, toY]: At): Row[] {
  const from = Math.floor((y - top(0)) / LINE_H)
  const to = Math.floor((toY - top(0)) / LINE_H)
  return Array.from({ length: to - from + 1 }, (_, i) => ({ line: from + i, x0: i ? CODE : x, x1: from + i === to ? toX : endOf(from + i) }))
}

const Bar = ({ at: [x, y], w, h = 7, o = 0.8, r = 3, fill = 'currentColor' }: { at: At; w: number; h?: number; o?: number; r?: number; fill?: string }) =>
  w > 0 ? <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} opacity={o} /> : null
/** A colour behind code, in one shape: two boxes that touch would show a seam. */
const Fill = ({ rows, fill, o }: { rows: Row[]; fill: string; o: number }) =>
  <path d={rows.map(({ line, x0, x1 }) => `M${x0} ${top(line)}H${x1}v${LINE_H}H${x0}z`).join('')} fill={fill} opacity={o} shapeRendering="crispEdges" />
/** `gap`: room that a box takes under a line. */
const Code = ({ gap = [0, 0] }: { gap?: [after: number, height: number] }) => (
  <>
    {Array.from({ length: ROWS }, (_, i) => (
      <g key={i} transform={i > gap[0] ? `translate(0 ${gap[1]})` : undefined}>
        <Bar at={[10, top(i) + 6]} w={9} h={6} o={0.2} />
        {words(i).map(([x0, x1], j) => <Bar key={j} at={[x0, top(i) + 5]} w={x1 - x0} h={8} o={j % 2 ? 0.22 : 0.34} r={4} />)}
      </g>
    ))}
  </>
)
/** The person's pointer. `clicks`: when it presses; a ring opens each time. */
function Pointer({ t, at: [x, y], clicks }: { t: number; at: At; clicks: number[] }) {
  return (
    <>
      {clicks.map((at) => ((k) => k > 0 && k < 1 && <circle key={at} cx={x} cy={y} r={4 + 10 * k} fill="none" stroke="currentColor" strokeWidth="1.5" opacity={1 - k} />)((t - at) / 0.05))}
      <path d={`M${x} ${y}l0 15 3.9-3.6 2.6 6 2.6-1.1-2.6-5.9 5.4-.3z`} fill="var(--orca-foreground)" stroke="var(--orca-background)" strokeWidth="1.1" />
    </>
  )
}
/** The buttons beside a selection: ask, and the lines' history. */
const Buttons = ({ line, o }: { line: number; o: number }) => (
  <g transform={`translate(${endOf(line) + 12} ${top(line) + 1})`} opacity={o} fill="none" stroke="currentColor">
    <path d="M4 .5h32a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1-3.5 3.5h-32a3.5 3.5 0 0 1-3.5-3.5v-8a3.5 3.5 0 0 1 3.5-3.5zM20 .5v15" fill="var(--orca-background)" strokeOpacity="0.4" />
    <path d="M14 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0M8.8 7a1.2 1.2 0 1 1 1.8 1.1q-.6.3-.6.9M10 10.3v.1M26.4 6.4a4 4 0 1 1-.4 2.2M26 4.5v2.2h2.2M30 6v2.2l1.5.8" strokeWidth="0.9" strokeLinecap="round" />
  </g>
)

const DOT = 13
/** The agent's cursor is one shape: a drop whose sharp corner is its point, a label, or a card. `open` from 0 to 1: how far it has grown
 *  from the drop. `card`: on the way its colour turns to a card's. */
function Agent({ at: [x, y], w = DOT, h = DOT, open = 0, o = 1, sharp = true, card = false }: { at: At; w?: number; h?: number; open?: number; o?: number; sharp?: boolean; card?: boolean }) {
  const [a, b] = [mix(DOT, w, open), mix(DOT, h, open)]
  const r = Math.min(9, a / 2, b / 2)
  const c = sharp ? 2 : r
  return <path className="cur-agent" opacity={o} fill={card ? `color-mix(in srgb, var(--orca-popover) ${88 * open}%, ${AGENT})` : AGENT}
    d={`M${x + c} ${y}h${a - r - c}a${r} ${r} 0 0 1 ${r} ${r}v${b - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - a}a${r} ${r} 0 0 1 ${-r} ${-r}v${r + c - b}a${c} ${c} 0 0 1 ${c} ${-c}z`} />
}

const FONT = 10.5
let pen: CanvasRenderingContext2D | null | undefined
/** A label is as wide as its words, in every language. */
function widthOf(text: string) {
  if (pen === undefined) {
    pen = document.createElement('canvas').getContext('2d')
    if (pen) pen.font = `600 ${FONT}px ${getComputedStyle(document.body).fontFamily}`
  }
  return pen ? Math.ceil(pen.measureText(text).width) : text.length * FONT
}
const Words = ({ at: [x, y], o = 1, fill = 'currentColor', children }: { at: At; o?: number; fill?: string; children: string }) =>
  <text x={x} y={y} fontSize={FONT} fontWeight="600" fill={fill} opacity={o}>{children}</text>
const LABEL_H = 22
/** `aside`: smaller words after a label's own. */
const labelWidth = (text: string, aside?: string) => widthOf(text) + 20 + (aside ? 6 + Math.ceil(widthOf(aside) * 0.86) : 0)
/** A label comes up as a drop at `start`, then opens around its words. */
function Label({ t, at: [x, y], text, aside, start }: { t: number; at: At; text: string; aside?: string; start: number }) {
  const o = ease(t, start + 0.09, start + 0.13)
  const w = labelWidth(text, aside)
  const at: At = [Math.min(x, W - 6 - w), y]
  return (
    <>
      <Agent at={at} w={w} h={LABEL_H} open={ease(t, start + 0.03, start + 0.1)} o={ease(t, start, start + 0.02)} sharp={false} />
      <Words at={[at[0] + 10, at[1] + 15]} fill="rgb(var(--agent-ink))" o={o}>{text}</Words>
      {aside && <text x={at[0] + 16 + widthOf(text)} y={at[1] + 15} fontSize="9" fontWeight="500" fill="rgb(var(--agent-ink))" opacity={0.72 * o}>{aside}</text>}
    </>
  )
}

type Scene = { /** The moment that explains it, for a still picture. */ still: number; draw(t: number): ReactNode }
export const SCENES: Record<Feature | 'newCode', Scene> = {
  newCode: {
    still: 1,
    draw: () => (
      <>
        <Fill rows={[...whole(2, 3), ...whole(6, 7)]} fill="var(--add)" o={0.18} />
        <Fill rows={[4, 5].flatMap((line) => [{ line, x0: 0, x1: W }])} fill="var(--risk)" o={0.3} />
        <Fill rows={[4, 5].flatMap((line) => [{ line, x0: 0, x1: 3 }])} fill="var(--risk)" o={1} />
        <Code />
        {[4, 5].map((line) => <path key={line} d={`M14.5 ${top(line) + 4}l5.5 10h-11zm0 4v2.5m0 1.8v.1`} fill="var(--orca-background)" stroke="var(--risk-ink)" strokeWidth="1.3" strokeLinejoin="round" />)}
        {[4, 5].map((line) => <Bar key={line} at={[endOf(line) + 14, top(line) + 5]} w={line === 4 ? 92 : 70} h={8} r={4} fill="var(--risk)" />)}
      </>
    )
  },
  drag: {
    still: 0.85,
    draw(t) {
      const press: At = [words(1)[0][0], top(1) + 9]
      const end: At = [endOf(3), top(3) + 9]
      const at = along(t, [0, 270, 46], [0.12, ...press], [0.16, ...press], [0.36, ...end], [0.4, ...end], [0.46, 214, 46], [0.54, 270, 46])
      const open = ease(t, 0.52, 0.6)
      return (
        <>
          {t >= 0.16 && <Fill rows={selected(press, t < 0.36 ? at : end)} fill="var(--focus)" o={0.35 * stay(t)} />}
          <Code />
          <g opacity={stay(t)}>
            <Buttons line={3} o={ease(t, 0.38, 0.41)} />
            <Agent at={[108, top(4) + 4]} w={176} h={64} open={open} o={ease(t, 0.42, 0.45)} card />
            <g transform={`translate(108 ${top(4) + 4})`} opacity={ease(t, 0.58, 0.63)}>
              <Agent at={[11, 11]} w={8} h={8} open={1} />
              <Bar at={[25, 12]} w={138} />
              <Bar at={[12, 26]} w={104} />
              <path d="M13 44l5 3.5-5 3.5z" fill="currentColor" opacity="0.5" />
              <Bar at={[24, 44]} w={62} o={0.4} />
            </g>
          </g>
          <Pointer t={t} at={at} clicks={[0.13]} />
        </>
      )
    }
  },
  names: {
    still: 0.8,
    draw(t) {
      const uses = [word(0, 1), word(3, 1), word(6, 0)]
      const lit = ease(t, 0.25, 0.29) * stay(t)
      const { line, x0, x1 } = uses[1]
      const on: [number, number] = [(x0 + x1) / 2, top(line) + 10]
      return (
        <>
          <Fill rows={[uses[1]]} fill="var(--focus)" o={t < 0.22 ? 0 : 0.35 * stay(t)} />
          <Fill rows={uses} fill={AGENT} o={0.22 * lit} />
          <Code />
          <g opacity={lit}>{uses.map((u) => <Bar key={u.line} at={[u.x0, top(u.line) + 16.5]} w={u.x1 - u.x0} h={1.5} o={0.85} r={0} fill={AGENT} />)}</g>
          <g opacity={stay(t)}>
            <Buttons line={line} o={ease(t, 0.27, 0.3)} />
            <Label t={t} at={[endOf(0) + 12, top(0) - 2]} text={say('cue.usesDef', { n: uses.length })} start={0.36} />
          </g>
          <Pointer t={t} at={along(t, [0, 268, 124], [0.13, ...on], [0.32, ...on], [0.46, 268, 124])} clicks={[0.15, 0.21]} />
        </>
      )
    }
  },
  answers: {
    still: 0.85,
    draw(t) {
      const box = ease(t, 0.02, 0.06) * (1 - ease(t, 0.31, 0.35))
      const send: [number, number] = [214, top(3) + 18]
      const beside: At = [endOf(3) + 4, top(1)]
      const open = ease(t, 0.62, 0.7)
      return (
        <>
          <Fill rows={whole(1, 2).map((r) => ({ ...r, x1: GUTTER + 2 }))} fill={LINE} o={stay(t) * ease(t, 0.02, 0.06)} />
          <Code gap={[2, 38 * box]} />
          {box > 0 && (
            <g opacity={box}>
              <rect x={CODE} y={top(3) + 4} width="192" height="28" rx="6" fill="var(--orca-popover)" stroke="var(--focus)" strokeWidth="1.3" />
              <Bar at={[50, top(3) + 14]} w={120 * clamp((t - 0.07) / 0.14)} />
              <Bar at={[202, top(3) + 10]} w={24} h={16} o={1} r={4} fill="var(--orca-foreground)" />
              <path d={`M214 ${top(3) + 22}v-8m-3.5 3.5l3.5-3.5 3.5 3.5`} fill="none" stroke="var(--orca-background)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          )}
          <g opacity={ease(t, 0.36, 0.39) * stay(t)}>
            <Agent at={beside} w={mix(34, 116, open)} h={mix(18, 56, open)} open={1} sharp={false} card />
            {[0, 1, 2].map((i) => <circle key={i} cx={beside[0] + 9 + i * 8} cy={beside[1] + 9} r="2.4" fill={LINE} opacity={(0.3 + 0.7 * Math.abs(Math.sin(Math.PI * (t * 9 - i * 0.15)))) * (1 - ease(t, 0.6, 0.63))} />)}
            <g transform={`translate(${beside[0]} ${beside[1]})`} opacity={ease(t, 0.68, 0.73)}>
              <Bar at={[11, 13]} w={74} />
              <Bar at={[11, 26]} w={92} />
              <Bar at={[11, 39]} w={58} />
              <path d="M99 13l6 6m0-6l-6 6" stroke="currentColor" strokeWidth="1.3" opacity="0.6" />
            </g>
          </g>
          <Pointer t={t} at={along(t, [0, 268, 148], [0.12, 268, 148], [0.24, ...send], [0.32, ...send], [0.44, 268, 148])} clicks={[0.26]} />
        </>
      )
    }
  },
  evidence: {
    still: 0.85,
    draw(t) {
      const lines: [number, number] = [13, 14]
      const dy = scrolled(t, 126, 0.48, 0.64)
      const text = `${say('cue.linesAway', { arrow: '↓', n: 4 })} · ${say('cue.evidence')}`
      const jump = say('cue.jump')
      const w = labelWidth(text, jump)
      const at: At = [(W - w) / 2, H - LABEL_H - 10]
      const press: [number, number] = [W / 2 + w / 4, at[1] + 13]
      const sweep = ease(t, 0.68, 0.8)
      return (
        <>
          <g transform={`translate(0 ${dy})`}>
            <Fill rows={whole(...lines).map((r) => ({ ...r, x1: mix(GUTTER, W, sweep) }))} fill={AGENT} o={0.3 * until(t)} />
            <Code />
            <Fill rows={whole(...lines).map((r) => ({ ...r, x1: GUTTER + 3 }))} fill="var(--tone-critical)" o={0.9} />
          </g>
          <g opacity={1 - ease(t, 0.44, 0.48)}><Label t={t} at={at} text={text} aside={jump} start={0.1} /></g>
          <Pointer t={t} at={along(t, [0, 262, 60], [0.24, 262, 60], [0.37, ...press], [0.46, ...press], [0.6, 262, 60])} clicks={[0.4]} />
        </>
      )
    }
  },
  summary: {
    still: 0.85,
    draw(t) {
      const dy = scrolled(t, 90, 0.06, 0.22)
      return (
        <>
          <g transform={`translate(0 ${dy})`}>
            <Fill rows={whole(7, 9)} fill="var(--add)" o={0.18} />
            <Code />
            <g opacity={until(t)}><Label t={t} at={[endOf(9) + 12, top(9) - 2]} text={say('cursorSet.sample')} start={0.5} /></g>
          </g>
          <Pointer t={t} at={[262, 60]} clicks={[]} />
        </>
      )
    }
  },
  next: {
    still: 0.52,
    draw(t) {
      const NAME = 62
      const file = 10
      const dy = scrolled(t, 186, 0.62, 0.76)
      const title = say('start.title')
      const w = Math.max(150, widthOf(title) + 24)
      const at: At = [W - 10 - w, 10 - 6 * (1 - ease(t, 0.1, 0.15))]
      const row = (i: number) => at[1] + 28 + i * 20
      const press: [number, number] = [at[0] + 60, 10 + 28 + 11]
      const [x, y] = along(t, [0, 236, 150], [0.34, 236, 150], [0.48, ...press], [0.6, ...press], [0.72, 236, 150])
      return (
        <>
          <g transform={`translate(0 ${dy})`}>
            <Code />
            <Bar at={[0, top(file) - 1]} w={W} h={20} o={1} r={0} fill="var(--orca-background)" />
            <Bar at={[0, top(file) - 1]} w={W} h={20} o={0.08} r={0} />
            <Bar at={[12, top(file) + 5]} w={NAME} />
          </g>
          {t < 0.62 && (
            <g opacity={ease(t, 0.1, 0.15) * (1 - ease(t, 0.58, 0.61))}>
              <rect className="cur-start" x={at[0]} y={at[1]} width={w} height="104" rx="10" />
              <Words at={[at[0] + 12, at[1] + 18]}>{title}</Words>
              {[[NAME, 38], [44, 50], [54, 30]].map(([name, why], i) => (
                <g key={i}>
                  {x > at[0] + 6 && x < at[0] + w - 6 && y >= row(i) && y < row(i) + 20 && <Bar at={[at[0] + 6, row(i)]} w={w - 12} h={20} o={0.16} r={6} fill={AGENT} />}
                  <Bar at={[at[0] + 12, row(i) + 3.5]} w={13} h={13} o={0.22} fill={AGENT} />
                  <text x={at[0] + 18.5} y={row(i) + 13.5} fontSize="9" fontWeight="600" textAnchor="middle" fill="currentColor">{i + 1}</text>
                  <Bar at={[at[0] + 32, row(i) + 6.5]} w={name} />
                  <Bar at={[at[0] + 38 + name, row(i) + 6.5]} w={why} o={0.35} />
                </g>
              ))}
              <Bar at={[at[0] + 12, at[1] + 93]} w={88} h={5} o={0.3} />
            </g>
          )}
          <Pointer t={t} at={[x, y]} clicks={[0.52]} />
        </>
      )
    }
  }
}
