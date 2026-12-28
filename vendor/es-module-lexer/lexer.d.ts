export interface ImportSpecifier {
  /** What is imported; undefined: only known while it runs. */
  readonly n: string | undefined
  /** 3: `import.meta`. */
  readonly t: number
  /** Where the name is: without its quotes in an `import` statement, the whole expression in an `import()`. */
  readonly s: number
  readonly e: number
  /** Where the statement or the `import()` is. */
  readonly ss: number
  readonly se: number
  /** -1: a statement; -2: `import.meta`; else an `import()`. */
  readonly d: number
}
/** Throws an error with `idx`, the place, for what it cannot read. */
export function parse(source: string): readonly [imports: readonly ImportSpecifier[], exports: readonly object[]]
