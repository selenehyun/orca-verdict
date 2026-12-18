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
