/** Diff layout: the unified/split toggle state. Pure. */

export type DiffMode = 'unified' | 'split'
/** `mode` is the whole review's choice; `overrides` flips single files away from it. */
export type ViewState = { mode: DiffMode; overrides: Record<string, DiffMode> }

export const isSplit = (s: ViewState, path: string) => (s.overrides[path] ?? s.mode) === 'split'

/** S: switch the whole review; per-file overrides are cleared, as GitHub's toggle does. */
export const toggleAll = (s: ViewState): ViewState => ({ mode: s.mode === 'split' ? 'unified' : 'split', overrides: {} })

/** ⇧S or the file's button: flip one file; an override equal to the review's mode is dropped. */
export function toggleFile(s: ViewState, path: string): ViewState {
  const next: DiffMode = isSplit(s, path) ? 'unified' : 'split'
  const { [path]: _drop, ...rest } = s.overrides
  return { ...s, overrides: next === s.mode ? rest : { ...rest, [path]: next } }
}

export const asMode = (v: unknown): DiffMode | undefined => (v === 'split' || v === 'unified' ? v : undefined)

/** Where the person had scrolled the diff and the list, and when, kept per review: a tab Orca tore down comes
 *  back there. */
export type Scroll = { diff: number; list: number; at: number }
const offset = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
/** Storage holds what an older build or another hand wrote: anything but two offsets and a time is no scroll. */
export function asScroll(v: unknown): Scroll | undefined {
  const s = v && typeof v === 'object' ? (v as Partial<Record<keyof Scroll, unknown>>) : {}
  return offset(s.diff) && offset(s.list) && offset(s.at) ? { diff: s.diff, list: s.list, at: s.at } : undefined
}

/** For showing a restored layout only once it holds still: the returned check is true when `sig` has not
 *  changed for `quietMs`, or `capMs` after its first call, whichever comes first. */
export function stillness(quietMs: number, capMs: number) {
  let last: string | undefined
  let since = 0
  let start: number | undefined
  return (sig: string, now: number): boolean => {
    start ??= now
    if (sig !== last) ((last = sig), (since = now))
    return now - since >= quietMs || now - start >= capMs
  }
}
