export const FILE_VIEWS = ['code', 'preview'] as const
export type FileView = (typeof FILE_VIEWS)[number]
export const DEFAULT_FILE_VIEWS = [...FILE_VIEWS, 'last'] as const
export type DefaultFileView = (typeof DEFAULT_FILE_VIEWS)[number]

export class FileViews {
  mode: DefaultFileView = 'code'
  last: FileView = 'code'
  #fallback: FileView = 'code'
  #picked = new Map<string, FileView>()

  restore(mode: unknown, last: unknown) {
    this.last = last === 'preview' ? 'preview' : 'code'
    this.setDefault(DEFAULT_FILE_VIEWS.find((value) => value === mode) ?? 'code')
  }

  setDefault(mode: DefaultFileView) {
    this.mode = mode
    // In an open review, a choice in one file must not also change the untouched files.
    this.#fallback = mode === 'last' ? this.last : mode
  }

  newReview() {
    this.#picked.clear()
    this.setDefault(this.mode)
  }

  of(path: string) {
    return this.#picked.get(path) ?? this.#fallback
  }

  hasPick(path: string) { return this.#picked.has(path) }

  pick(path: string, view: FileView) {
    this.#picked.set(path, view)
  }
}
