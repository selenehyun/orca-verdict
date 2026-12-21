/** PR-mode digest (design item 169, §2): one line per hunk plus a static risk and test-gap scan, built once per
 *  `url@headSha` and put in the PR-mode director's system prompt. The scan only nominates; the model phrases.
 *  Every `basis` is a changed line copied verbatim (trimmed), so `validatePlan` can check it against the hunk.
 *  Pure: no DOM, no `orca`, no Node. */
import type { Hunk, ReviewFile } from './format'

export type RiskTag = 'migration' | 'error' | 'concurrency' | 'security' | 'api' | 'schema'
export type Risk = { tag: RiskTag; basis: string }
/** A short stable id of a text (FNV-1a). */
export function textId(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

export type DigestHunk = { path: string; index: number; header: string; add: number; del: number; symbols: string[]; functions: string[]; risks: Risk[] }
/** A changed function in a source file with no changed test file for it and no test hunk naming it. */
export type TestGap = { path: string; index: number; symbol: string }
export type PrDigest = { hunks: DigestHunk[]; gaps: TestGap[]; skipped: string[]; text: string }

/** ~3k tokens at ~4 chars a token. */
export const DIGEST_MAX_CHARS = 12_000

const SKIP = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|Gemfile\.lock|poetry\.lock|composer\.lock|go\.sum)$|\.lock$|(^|\/)\.env(\.[^/]*)?$|\.min\.(js|css)$|\.map$|(^|\/)(dist|build|vendor|node_modules|__generated__)\/|\.generated\.|\.pb\.go$|_pb2\.py$|\.snap$/
/** A test file, for the digest's gaps and the static start order (src/pr-prompt.ts). */
export const TEST = /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[a-z]+$|_test\.\w+$|(^|\/)test_[^/]+\.py$/
// Symbols and test gaps only for code; prose like "the type of change" would read as a declaration.
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|swift|rb|php|cs|c|cc|cpp|h|hpp|scala|vue|svelte)$/
const escaped = (c: string) => Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, '0')}`).join('')
/** Text a PR brings, as a JSON string: on one line, and its end is ours to write. */
export const quoted = (text: string) => JSON.stringify(text).replace(/[\p{C}\p{Z}]/gu, (c) => (c === ' ' ? c : escaped(c)))
/** A path as every prompt has it: as it is when nothing in it could be read as anything else, else a JSON string. Different
 *  paths stay different, and realPath reads it back. */
export const promptPath = (path: string) => (/^[^\s"\\\p{C}\p{Z}]+$/u.test(path) ? path : quoted(path))
/** The path a model's answer names, as promptPath wrote it. */
export function realPath(said: string): string {
  if (!said.startsWith('"')) return said
  try {
    return String(JSON.parse(said))
  } catch {
    return said
  }
}
export const PATH_NOTE = 'A path in double quotes is a JSON string, as its name has unusual characters; where you answer with a path, copy it as shown.'
/** One line of a PR's code in a prompt: what would break the line is escaped (a tab stays, a CRLF file's \r goes). */
export const codeLine = (text: string) => text.replace(/\r$/, '').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (c) => (c === '\t' ? c : escaped(c)))
export const codeLines = (text: string) => text.split('\n').map(codeLine).join('\n')
const SCHEMA_PATH = /(^|\/)(routes?|schemas?|migrations?)(\/|\.)|\.(proto|graphql|gql|sql|prisma)$|openapi|swagger/i

const LINE_RISKS: [RiskTag, RegExp][] = [
  ['migration', /\b(CREATE|ALTER|DROP|TRUNCATE)\s+(TABLE|INDEX|COLUMN|SCHEMA|VIEW)\b|\bADD\s+COLUMN\b|\bRENAME\s+(COLUMN|TO)\b/i],
  ['error', /\bcatch\b|\bthrow\b|\.catch\(|\bexcept\b|\braise\b|\bpanic\(/],
  ['concurrency', /\bPromise\.(all|allSettled|race|any)\b|\b(mutex|semaphore|lock|unlock|tryLock|acquire|release)\b|\bgo func\b|\bsync\.(Mutex|RWMutex|WaitGroup)\b/],
  ['security', /\b(auth|authn|authz|authenticat\w*|authoriz\w*|crypto\w*|createHash|createHmac|exec|execSync|execFile|spawn|eval|password|secret|sanitiz\w*|innerHTML|dangerouslySetInnerHTML)\b/i],
  ['api', /^\s*(export\s+(default\s+)?(async\s+)?(function|const|let|class|type|interface|enum)\b|pub\s+(fn|struct|enum|trait)\b|func\s+(\([^)]*\)\s*)?[A-Z])/],
]

// Declarations on a changed line, and git's function context after the second `@@`.
const DECLS = [
  /\b(?:function\*?|def|fn|func)\s+(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)/,
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
  /^\s*(?:(?:public|private|protected|static|async|override|readonly)\s+)*([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*(?::\s*[^={]+)?\{\s*$/,
]
const NOT_NAMES = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'constructor', 'else', 'do', 'try'])

const TYPE_DECL = /\b(?:class|interface|enum|type)\s+([A-Za-z_$][\w$]*)/

function declOf(text: string, functionsOnly: boolean): string | undefined {
  for (const re of DECLS) {
    const m = re.exec(text)
    if (m && !NOT_NAMES.has(m[1])) return m[1]
  }
  return functionsOnly ? undefined : TYPE_DECL.exec(text)?.[1]
}

function symbolsOf(h: Hunk, functionsOnly = false): string[] {
  const out = new Set<string>()
  const ctx = /^@@[^@]*@@\s*(.*)$/.exec(h.header)?.[1]
  const fromCtx = ctx ? declOf(ctx, functionsOnly) : undefined
  if (fromCtx) out.add(fromCtx)
  for (const l of h.lines) {
    if (l.type === 'ctx') continue
    const s = declOf(l.text, functionsOnly)
    if (s) out.add(s)
  }
  return [...out]
}

function risksOf(path: string, h: Hunk): Risk[] {
  const changed = h.lines.filter((l) => l.type !== 'ctx' && l.text.trim())
  const out: Risk[] = []
  for (const [tag, re] of LINE_RISKS) {
    const hit = changed.find((l) => re.test(l.text))
    if (hit) out.push({ tag, basis: hit.text.trim() })
  }
  if (SCHEMA_PATH.test(path) && changed[0] && !out.some((r) => r.tag === 'migration')) out.push({ tag: 'schema', basis: changed[0].text.trim() })
  return out
}

const stem = (path: string) => (path.split('/').pop() ?? path).replace(/^test_/, '').replace(/(\.(test|spec))?\.[^.]+$|_test\.[^.]+$/, '')
/** `src/a/__tests__/x.test.ts` → `src/a/x`; a test under a top-level `test/` keeps only its stem. */
const testKey = (path: string) => [...path.split('/').slice(0, -1).filter((d) => !/^(tests?|__tests__|spec)$/.test(d)), stem(path)].join('/')
const atHeader = (header: string) => /^@@[^@]*@@/.exec(header)?.[0] ?? header

export function prDigest(files: ReviewFile[], maxChars = DIGEST_MAX_CHARS): PrDigest {
  const skipped: string[] = []
  const hunks: DigestHunk[] = []
  const tests: ReviewFile[] = []
  for (const f of files) {
    if (SKIP.test(f.path)) {
      skipped.push(f.path)
      continue
    }
    if (TEST.test(f.path)) tests.push(f)
    ;(f.hunks ?? []).forEach((h, index) => {
      const add = h.lines.filter((l) => l.type === 'add').length
      const del = h.lines.filter((l) => l.type === 'del').length
      const code = CODE.test(f.path)
      hunks.push({ path: f.path, index, header: h.header, add, del, symbols: code ? symbolsOf(h) : [], functions: code ? symbolsOf(h, true) : [], risks: risksOf(f.path, h) })
    })
  }

  const testKeys = new Set(tests.map((f) => testKey(f.path)))
  // Only added test lines count: a deleted assertion or untouched context does not test the change.
  const tested = new Set(tests.flatMap((f) => (f.hunks ?? []).flatMap((h) => h.lines.filter((l) => l.type === 'add').flatMap((l) => l.text.match(/[\w$]+/g) ?? []))))
  const gaps: TestGap[] = []
  const seen = new Set<string>()
  for (const h of hunks) {
    if (TEST.test(h.path) || testKeys.has(testKey(h.path)) || testKeys.has(stem(h.path))) continue
    for (const symbol of h.functions) {
      const key = `${h.path}|${symbol}`
      if (seen.has(key) || tested.has(symbol)) continue
      seen.add(key)
      gaps.push({ path: h.path, index: h.index, symbol })
    }
  }

  const lines = hunks.map((h) => {
    const syms = h.symbols.length ? ` · ${h.symbols.join(', ')}` : ''
    const tags = h.risks.length ? ` [${h.risks.map((r) => r.tag).join(', ')}]` : ''
    return `${promptPath(h.path)}#${h.index} ${codeLine(atHeader(h.header))} +${h.add} −${h.del}${syms}${tags}`
  })
  if (gaps.length) lines.push(...gaps.map((g) => `test gap: ${promptPath(g.path)}#${g.index} changed ${g.symbol}, no matching test change`))
  if (skipped.length) lines.push(`skipped: ${skipped.map(promptPath).join(', ')}`)
  let text = ''
  for (let i = 0; i < lines.length; i++) {
    const left = lines.length - i
    const rest = `… ${left} more line${left === 1 ? '' : 's'}`
    const last = i === lines.length - 1
    if (text.length + lines[i].length + (last ? 0 : 1 + rest.length + 1) > maxChars) {
      text += rest
      break
    }
    text += lines[i] + '\n'
  }
  return { hunks, gaps, skipped, text: text.trimEnd() }
}
