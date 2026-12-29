/** @jsxImportSource ../vendor/react */
// What stands on the `@@` row of skipped lines: its two edges and its button (gaps.ts, which has the pointer, the place and the lines).
import type { CSSProperties, ReactPortal } from '../vendor/react/react.js'
import { createPortal } from '../vendor/react/react-dom.js'
import { type GapEdge as Edge, type Opened, outward, plainReason, pullWay } from '../src/gaps'
import { t, text as textOf } from '../src/i18n'
import { lineHeight, type Section } from './diff'
import { drag, edgeGone, failure, NONE, press, type Row, slide, step } from './gaps'
import { drawSlot } from './review-root'

/** The rows of one file, over the code of both columns. Drawn with those of the other files (drawRows). */
export const rowsOf = (path: string, s: Section, rows: Map<number, Row>, waiting?: ReadonlyMap<number, unknown>) =>
  createPortal([...rows].map(([k, row]) => <GapRow key={k} path={path} k={k} row={row} open={s.gaps?.opened.get(k) ?? NONE} error={s.gaps?.failed.get(k)} both={s.split} busy={waiting?.has(k)} />), s.host, path)

let layer: Element | undefined
export const drawRows = (files: ReactPortal[]) => drawSlot(layer ??= document.createElement('div'), <>{files}</>)

type Props = { path: string; k: number; row: Row; open: Opened; error?: string; both: boolean; busy?: boolean }
/** The elements stay while lines open under the pointer or the keyboard. gaps.ts places the box and sets `--rest` and `--grip`. */
function GapRow({ path, k, row, open, error, both, busy }: Props) {
  const { size } = row.gap
  const left = size - open.top - open.bottom
  const name = left ? t('gap.open', { n: left }) : t('gap.fold', { n: size })
  const title = [name, ...(error === undefined ? [] : [failure(error)]), ...(error && textOf(error) !== plainReason(error) ? [textOf(error)] : [])].join('\n')
  const button = { type: 'button', 'aria-label': name, title, 'aria-busy': busy || undefined, onClick: (e: { detail: number }) => press(path, k, e.detail === 0) } as const
  const edge = (at: Edge) => {
    const [n, way] = [open[at], pullWay(open, at, 0)]
    const has = { extended: way === outward(at), n: way === 1 ? n > 0 : left > 0, s: way === -1 ? n > 0 : left > 0, dragging: row.dragging === at }
    return (
      <div /* own-control: it lies on the edge of a row of code, beside its buttons in both columns, and Orca's divider only sets widths */ role="separator" className={['gap-edge', at, ...Object.entries(has).flatMap(([x, on]) => (on ? x : []))].join(' ')}
        tabIndex={0} aria-orientation="horizontal" aria-valuemin={0} aria-valuenow={n} aria-valuemax={n + left} aria-busy={busy || undefined} data-anchor={`gap.${path}.${k}.${at}`}
        aria-label={t(at === 'top' ? 'gap.down' : 'gap.up')} title={t(way === undefined ? 'gap.drag' : way === -1 ? 'gap.topBoth' : 'gap.bottomBoth')} hidden={edgeGone(row.gap, k, open, at)} ref={(el) => { if (el) row.bars[at] = el }}
        onPointerDown={(e) => drag(e.nativeEvent, path, k, at, e.currentTarget)} onKeyDown={(e) => slide(e.nativeEvent, path, k, at)} onClick={(e) => { if (!e.detail) step(path, k, at) }}>
        <i /><i /><i /><i />
      </div>
    )
  }
  return (
    <div className="gap-row-on" style={{ '--row': `${lineHeight()}px` } as CSSProperties} ref={(el) => { if (el) row.box = el }}>
      {edge('top')}
      <button /* own-control: it stands in the line-number column, one line of code high */ {...button} className="gap-btn" data-anchor={`gap.${path}.${k}.all`} ref={(el) => { if (el) row.own = el }}><Unfold fold={!left} /></button>
      {/* The button of the old side, for the pointer alone: it takes no focus. */}
      <button /* own-control: the same in the old column */ {...button} className="gap-btn old" tabIndex={-1} aria-hidden="true" hidden={!both} onMouseDown={(e) => e.preventDefault()}><Unfold fold={!left} /></button>
      {edge('bottom')}
    </div>
  )
}

/** Lucide unfold-vertical and fold-vertical (ISC). */
const Unfold = ({ fold }: { fold: boolean }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={`M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2${fold ? 'M15 19l-3-3-3 3M15 5l-3 3-3-3' : 'M15 19l-3 3-3-3M15 5l-3-3-3 3'}`} /></svg>
