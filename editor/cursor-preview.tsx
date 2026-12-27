/** @jsxImportSource ../vendor/react */
// The six moving pictures of the cursor's settings window (cursor-settings.tsx): grey bars for code, a pointer for the person, and the
// agent's cursor in the colour it has now. Each is drawn from one number, `t` from 0 to 1.
import type { ReactNode } from '../vendor/react/react.js'
import { useEffect, useState } from '../vendor/react/react.js'
import type { Feature } from '../src/cursor/cue'
import { t as say } from '../src/i18n'

type At = [x: number, y: number]
const MS = 4000
const W = 320
const H = 180
const AGENT = 'rgb(var(--agent))'
const LINE = 'rgb(var(--agent-line))'

const clamp = (x: number) => Math.max(0, Math.min(1, x))
/** 0 before `a`, 1 after `b`, eased between them. */
const ease = (t: number, a: number, b: number) => ((x) => x * x * (3 - 2 * x))(clamp((t - a) / (b - a)))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const between = (a: At, b: At, k: number): At => [mix(a[0], b[0], k), mix(a[1], b[1], k)]
/** Where the person's pointer is, from its stops: `[time, x, y]`. */
function along(t: number, ...stops: [number, number, number][]): At {
  const i = stops.filter(([at]) => t >= at).length - 1
  const [from, x, y] = stops[i]
  const to = stops[i + 1]
  return to ? between([x, y], [to[1], to[2]], ease(t, from, to[0])) : [x, y]
}
/** All pictures leave the same way, so the next round starts from the bare code. */
const leave = (t: number) => 1 - ease(t, 0.93, 0.98)

const Bar = ({ at: [x, y], w, h = 7, o = 0.8, r = 3, fill = 'currentColor' }: { at: At; w: number; h?: number; o?: number; r?: number; fill?: string }) =>
  w > 0 ? <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} opacity={o} /> : null

/** Its indent, then its words. */
const LINES = [[40, 60, 34], [56, 44, 70], [56, 90, 28], [56, 36, 52, 40], [40, 30], [40, 74, 46], [56, 52, 60], [56, 84], [56, 40, 66], [40, 24], [40, 64, 50], [56, 70, 30], [56, 38, 44, 30], [40, 20]]
const lineTop = (i: number) => 12 + i * 18
/** `marks`: a line's colour, as an added or a questioned one has. */
const Code = ({ dy = 0, marks = {} }: { dy?: number; marks?: Record<number, string> }) => (
  <g transform={`translate(0 ${dy})`}>
    {LINES.map(([indent, ...words], i) => {
      let x = indent
      return (
        <g key={i}>
          {marks[i] && <Bar at={[26, lineTop(i)]} w={W - 26} h={18} o={0.18} r={0} fill={marks[i]} />}
          <Bar at={[10, lineTop(i) + 6]} w={9} h={5} o={0.2} />
          {words.map((w, j) => {
            const at: At = [x, lineTop(i) + 4]
            x += w + 8
            return <Bar key={j} at={at} w={w} h={8} o={j % 2 ? 0.22 : 0.34} r={4} />
          })}
        </g>
      )
    })}
  </g>
)
/** The person's pointer. `click` from 0 to 1: a ring that opens. */
const Pointer = ({ at: [x, y], click = 0 }: { at: At; click?: number }) => (
  <>
    {click > 0 && click < 1 && <circle cx={x} cy={y} r={4 + 12 * click} fill="none" stroke="currentColor" strokeWidth="1.5" opacity={1 - click} />}
    <path d={`M${x} ${y}l0 15 3.9-3.6 2.6 6 2.6-1.1-2.6-5.9 5.4-.3z`} fill="var(--orca-foreground)" stroke="var(--orca-background)" strokeWidth="1.1" />
  </>
)

const REST: At = [292, 154]
const DOT = 13
const CARD = 'color-mix(in srgb, rgb(var(--agent)) 14%, var(--orca-popover))'
/** The agent's cursor is one shape with a sharp corner; a label and a card are that shape, grown. */
function Agent({ at: [x, y], w = DOT, h = DOT, o = 1, card = false }: { at: At; w?: number; h?: number; o?: number; card?: boolean }) {
  const r = Math.min(10, h / 2, w / 2)
  return <path opacity={o} fill={card ? CARD : AGENT} stroke={LINE} strokeWidth="1.3"
    d={`M${x + 2} ${y}H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + h - r}a${r} ${r} 0 0 1 ${-r} ${r}H${x + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${y + 2}a2 2 0 0 1 2 -2z`} />
}

const FONT = 10.5
let pen: CanvasRenderingContext2D | null | undefined
/** A label is as wide as its words, in every language. */
function widthOf(text: string) {
  if (pen === undefined) {
    pen = document.createElement('canvas').getContext('2d')
    if (pen) pen.font = `600 ${FONT}px ${getComputedStyle(document.body).fontFamily}`
  }
  if (!pen) return text.length * FONT
  return Math.ceil(pen.measureText(text).width)
}
const Words = ({ at: [x, y], o = 1, fill = 'currentColor', children }: { at: At; o?: number; fill?: string; children: string }) =>
  <text x={x} y={y} fontSize={FONT} fontWeight="600" fill={fill} opacity={o}>{children}</text>

/** It travels from `from` to `at`, opens to its size, and closes at `end`. */
function Label({ t, at, text, start, end = 0.93 }: { t: number; at: At; text: string; start: number; end?: number }) {
  const w = widthOf(text) + 20
  const open = ease(t, start + 0.09, start + 0.17)
  const gone = 1 - ease(t, end, end + 0.05)
  const [x, y] = between(REST, [Math.min(at[0], W - 6 - w), at[1]], ease(t, start, start + 0.09))
  return <><Agent at={[x, y]} w={mix(DOT, w, open)} h={mix(DOT, 22, open)} o={gone} /><Words at={[x + 10, y + 15]} fill="rgb(var(--agent-ink))" o={ease(t, start + 0.15, start + 0.2) * gone}>{text}</Words></>
}
function Card({ t, from = REST, at, w, h, start, end = 0.93, children }: { t: number; from?: At; at: At; w: number; h: number; start: number; end?: number; children: ReactNode }) {
  const open = ease(t, start + 0.09, start + 0.18)
  const gone = 1 - ease(t, end, end + 0.05)
  const [x, y] = between(from, at, ease(t, start, start + 0.09))
  return <><Agent at={[x, y]} w={mix(DOT, w, open)} h={mix(DOT, h, open)} o={gone} card={open > 0.35} /><g transform={`translate(${x} ${y})`} opacity={ease(t, start + 0.16, start + 0.2) * gone}>{children}</g></>
}
/** Text that is being written: each line grows in turn. */
const Writing = ({ t, start, lines }: { t: number; start: number; lines: [x: number, y: number, w: number][] }) =>
  <>{lines.map(([x, y, w], i) => <Bar key={i} at={[x, y]} w={w * ease(t, start + i * 0.06, start + 0.08 + i * 0.06)} o={i ? 0.5 : 0.75} />)}</>

const SCENES: Record<Feature, { /** The moment that explains it, for a still picture. */ still: number; draw(t: number): ReactNode }> = {
  drag: {
    still: 0.85,
    draw(t) {
      const drag = clamp((t - 0.17) / 0.17)
      return (
        <>
          {[184, 176, 200].map((right, i) => <Bar key={i} at={[52, 28 + i * 18]} w={(right - 52) * clamp(drag * 3 - i)} h={17} o={0.35 * leave(t)} r={2} fill="var(--focus)" />)}
          <Code />
          <Card t={t} at={[92, 90]} w={176} h={58} start={0.38}>
            <Agent at={[10, 11]} w={8} h={8} />
            <Writing t={t} start={0.56} lines={[[24, 11, 136], [12, 26, 150], [12, 40, 92]]} />
          </Card>
          <Pointer at={along(t, [0, 250, 120], [0.12, 53, 34], [0.17, 53, 34], [0.34, 199, 72], [1, 240, 50])} click={(t - 0.17) / 0.08} />
        </>
      )
    }
  },
  names: {
    still: 0.8,
    draw(t) {
      const uses: [At, number][] = [[[40, 16], 60], [[56, 70], 36], [[56, 124], 52]]
      const lit = ease(t, 0.24, 0.3) * leave(t)
      return (
        <>
          <Code />
          {uses.map(([[x, y], w], i) => (
            <g key={i} opacity={lit}>
              <Bar at={[x - 3, y - 4]} w={w + 6} h={16} o={0.34} r={2} fill={AGENT} />
              <Bar at={[x - 3, y + 11]} w={w + 6} h={1.6} o={1} r={0} fill={LINE} />
            </g>
          ))}
          <Label t={t} at={[132, 80]} text={say('cue.usesDef', { n: 3 })} start={0.32} />
          <Pointer at={along(t, [0, 250, 140], [0.16, 82, 76], [0.5, 82, 76], [1, 96, 120])} click={t < 0.24 ? (t - 0.17) / 0.06 : (t - 0.22) / 0.07} />
        </>
      )
    }
  },
  answers: {
    still: 0.85,
    draw(t) {
      const waiting = 1 - ease(t, 0.3, 0.34)
      return (
        <>
          <Code marks={{ 1: 'var(--tone-info)', 2: 'var(--tone-info)' }} />
          {waiting > 0 && <Agent at={[150, 44]} w={38} h={18} o={waiting} card />}
          {waiting > 0 && [0, 1, 2].map((i) => <circle key={i} cx={161 + i * 8} cy="53" r="2.6" fill={LINE} opacity={(0.35 + 0.65 * Math.abs(Math.sin(Math.PI * (t * 7 - i * 0.18)))) * waiting} />)}
          {t > 0.3 && (
            <Card t={t} from={[150, 44]} at={[96, 74]} w={196} h={80} start={0.3}>
              <Bar at={[12, 11]} w={34} o={0.9} />
              <path d="M177 11l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.3" opacity="0.6" />
              <Writing t={t} start={0.5} lines={[[12, 28, 168], [12, 42, 150], [12, 56, 104]]} />
            </Card>
          )}
          <Pointer at={along(t, [0, 210, 110], [0.3, 226, 124], [1, 238, 134])} />
        </>
      )
    }
  },
  evidence: {
    still: 0.85,
    draw(t) {
      const dy = -92 * ease(t, 0.44, 0.62)
      const arrived = ease(t, 0.6, 0.7)
      return (
        <>
          <g transform={`translate(0 ${dy})`}>
            {[10, 11].map((i) => (
              <g key={i}>
                <Bar at={[26, lineTop(i)]} w={W - 26} h={18} o={0.13} r={0} fill="var(--tone-critical)" />
                <Bar at={[26, lineTop(i)]} w={3} h={18} o={0.9} r={0} fill="var(--tone-critical)" />
                <Bar at={[34, lineTop(i)]} w={196 * ease(t, 0.62, 0.76)} h={18} o={0.42 * leave(t)} fill={AGENT} />
              </g>
            ))}
          </g>
          <Code dy={dy} />
          {t < 0.5 && <Label t={t} at={[128, 150]} text={`↓ ${say('cue.evidence')}`} start={0.1} end={0.44} />}
          {t > 0.6 && <Agent at={between([150, 150], [238, 110], arrived)} o={ease(t, 0.6, 0.64) * leave(t)} />}
          <Pointer at={along(t, [0, 230, 60], [0.2, 230, 60], [0.38, 176, 160], [0.46, 176, 160], [0.66, 250, 110], [1, 250, 110])} click={(t - 0.4) / 0.08} />
        </>
      )
    }
  },
  summary: {
    still: 0.8,
    draw(t) {
      const wait = clamp((t - 0.17) / 0.2)
      const round = 2 * Math.PI * 9
      return (
        <>
          <Code marks={{ 2: 'var(--add)', 3: 'var(--add)', 4: 'var(--add)' }} />
          {wait > 0 && wait < 1 && (
            <g fill="none" strokeWidth="2">
              <circle cx="172" cy="84" r="9" stroke="currentColor" opacity="0.25" />
              <circle cx="172" cy="84" r="9" stroke={LINE} strokeDasharray={`${round * wait} ${round}`} transform="rotate(-90 172 84)" />
            </g>
          )}
          <Label t={t} at={[96, 112]} text={say('cursorSet.sample')} start={0.38} />
          <Pointer at={along(t, [0, 270, 150], [0.16, 150, 92], [1, 158, 96])} />
        </>
      )
    }
  },
  next: {
    still: 0.52,
    draw(t) {
      const dy = -90 * ease(t, 0.62, 0.74)
      const title = say('start.title')
      const w = Math.max(146, widthOf(title) + 22)
      return (
        <>
          <Bar at={[26, lineTop(8) + dy]} w={W - 26} h={36} o={0.26 * ease(t, 0.74, 0.82) * leave(t)} r={0} fill={AGENT} />
          <Code dy={dy} />
          <Card t={t} at={[W - 12 - w, 14]} w={w} h={94} start={0.08} end={0.6}>
            <Words at={[11, 18]}>{title}</Words>
            <Bar at={[6, 26]} w={w - 12} h={19} o={0.22 * ease(t, 0.5, 0.55)} r={4} fill={AGENT} />
            {[[62, 30], [44, 46], [54, 26]].map(([name, why], i) => (
              <g key={i}>
                <Bar at={[11, 29 + i * 20]} w={13} h={13} o={0.35} fill={AGENT} />
                <text x="17.5" y={39 + i * 20} fontSize="9" textAnchor="middle" fill="currentColor">{i + 1}</text>
                <Bar at={[31, 32 + i * 20]} w={name} />
                <Bar at={[37 + name, 32 + i * 20]} w={why} o={0.4} />
              </g>
            ))}
          </Card>
          {t > 0.66 && <Agent at={between([180, 60], [236, 72], ease(t, 0.68, 0.78))} o={ease(t, 0.66, 0.7) * leave(t)} />}
          <Pointer at={along(t, [0, 120, 150], [0.38, 120, 150], [0.54, 196, 55], [0.62, 196, 55], [0.8, 250, 130], [1, 250, 130])} click={(t - 0.57) / 0.08} />
        </>
      )
    }
  }
}

/** Give it `key={of}`: another feature starts from its beginning. */
export function Preview({ of }: { of: Feature }) {
  const { still, draw } = SCENES[of]
  const [t, setT] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? still : 0))
  useEffect(() => {
    if (t === still) return // reduced motion
    const began = performance.now()
    let frame = requestAnimationFrame(function next(now) {
      setT((Math.max(0, now - began) % MS) / MS)
      frame = requestAnimationFrame(next)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <svg className="cur-stage" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" data-of={of}>{draw(t)}</svg>
}
