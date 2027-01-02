// The agent cursor's director: one long-lived `claude -p --input-format stream-json` process per open
// review, asked on each screen change for a cue plan in the cue catalog. Runs in the worker (the
// signed-in CLI needs no API key). Turns are serial: one in flight, the newest waiting request
// replaces an older waiting one, and a prefetch never delays a real request. A turn that misses the
// deadline resolves as a fallback (with any cues already streamed); its late answer still fills the
// cache, so a prefetched or repeated screen is answered at once.
import type { spawn } from 'node:child_process'
import { usageOf, type CallUsage } from './cost'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { ELEMENT_ANCHORS, PLAN_MAX, PLAN_SCHEMA, SELECTION_DIAGRAM_MAX, TEXT_MAX, validatePlan, type Cue, type Feature } from './cursor/cue'
import { summarize, type ScreenState } from './cursor/screen'
import { findPrograms, onEnd, pathOr, spawnCli, starts, usable } from './git'
import { coded, codeOf, LANGUAGE_NAME, resolveLocale } from './i18n'
import { isUsageLimit, noteUsageLimit, usageLimit } from './usage-limit'
import { codeLine, cursorIntent, promptPath, PR_SCHEMA, prWarmTurn, systemPromptPr, validateWarm, type PrBrief, type PrIntent, type PrWarm } from './pr-digest'

export type ReviewBrief = {
  title: string
  /** Orca's UI language (BCP-47): the language the cursor's labels are written in. */
  locale?: string
  findings: { id: string; severity: string; title: string; claim: string; file: string; line: number; endLine?: number }[]
  /** The review keys the person changed (src/i18n.ts changedKeys): the prompt's are the defaults. */
  keys?: string
  /** The agent that wrote the review (`createdBy.agent`): `auto` runs the plugin's calls on it when it can. */
  agent?: string
  /** The code the review shows (codeKey, src/cursor/pr-signals.ts): another one is another session. */
  code?: string
  /** PR mode (a GitHub PR with no findings): its own prompt, schema and warm-up. Absent: a normal review. */
  pr?: PrBrief
  /** Of AI_FEATURES, what the person turned off: nothing is asked for it. */
  off?: Feature[]
}
/** What the warm-up asks for: its start order and its summaries each have a switch. */
export const warmParts = ({ off = [] }: Pick<ReviewBrief, 'off'>) => [...(off.includes('next') ? [] : ['start' as const]), ...(off.includes('summary') ? [] : ['summaries' as const])]
export type DirectorOptions = {
  /** The CLI and any leading args (tests run a stub script through node). */
  command: string[]
  model: string
  effort: string
  brief: ReviewBrief
  turnTimeoutMs?: number
  /** Fresh process after this many turns: the session's history grows with each one. */
  maxTurns?: number
  /** PR mode: the warm-up already stored for this head; the warm-up turn then only warms the cache. */
  prWarm?: PrWarm
  /** The review's checkout: the CLI runs elsewhere, but its PATH keeps none of this folder's. */
  checkout?: string
}
/** A turn's usage (cost, tokens, time); `warm` for the warm-up turn. */
export type UsageListener = (u: CallUsage, warm: boolean) => void
export type PlanSource = 'director' | 'cache' | 'partial' | 'fallback'
export type PlanResult = {
  cues: Cue[]
  source: PlanSource
  /** Wall time of this request. */
  ms: number
  /** When the first complete cue had streamed, for turns this request sent. */
  firstCueMs?: number
  dropped: string[]
  reason?: string
  /** What the model wrote, for traces. */
  raw?: unknown
}

export const DEFAULT_MODEL = 'claude-haiku-5-5'
export const TURN_TIMEOUT_MS = 2500
export const MAX_TURNS = 30
const CACHE_SIZE = 40
const PREFETCH_TIMEOUT_MS = 20_000
/** PR mode's structured warm-up (start order, summaries) runs this long at most; then the static order stands. */
export const PR_WARM_TIMEOUT_MS = 60_000
/** A director turn still running this long is stuck: its process is killed and the next turn gets a fresh one. */
const STUCK_MS = 60_000

// ---------- prompt ----------

/** After the prompt, so a person who changed no key has the same prompt as before. */
const ownKeys = ({ keys }: ReviewBrief) => (keys ? `\n\n## Keys\nThis person changed the keys of these actions: ${keys}. Name these, not the ones above; for an action with no key, name its button.\n` : '')
const anchorList = Object.entries(ELEMENT_ANCHORS)
  .map(([id, what]) => `- ${id}: ${what}`)
  .concat('- row.<findingId>, group.<findingId>, file.<path>: one finding row, a same-cause group row, a file row in Files or in the clean-files fold', '- chip.<findingId>: a closed finding card in the diff, under its lines (the open one is card)')
  .join('\n')

/** Stable for the whole review session (prompt cache): no timestamps or per-request ids. */
export function systemPrompt(brief: ReviewBrief): string {
  return `You direct the "agent cursor" in Verdict, a desktop code review inbox.
A person judges an AI reviewer's findings one at a time. Each finding is a card placed under the code
lines it is about (its evidence lines), with buttons Step-by-step E (walkthrough), Accept A,
Dismiss D, Comment C (a question or a note, left for the agent or handed over; a handed-over finding
stays in the list with a "waiting for the agent" badge). The bottom bar has Finish review ⌘↵, which
hands the decisions back to the reviewing agent. The screen shows these names in the person's language.

The agent cursor is one small purple shape that shows the person WHERE to look and WHICH key does
what. It never says WHAT is right. It moves only when something happened, never follows the mouse,
and stands still as a small dot beside the open card when it has nothing to show.

On every event you get a short snapshot of the screen. Answer with a cue plan: 0 to ${PLAN_MAX} cues the
cursor plays in order. An empty plan ({"cues": []}) is a good and common answer: the dot stays put.

## Principles (in order)
1. Point, do not judge. Never say or imply that a finding is right, wrong, likely, unlikely,
   important or minor. Never recommend accepting or dismissing. People hand their judgement over to
   a talkative agent; AI review findings are dismissed more often than accepted, so the person's own
   reading of the code is the point.
2. No new claims. Words may only restate what is already on the card (its title or claim), say where
   something is ("근거 줄은 여기예요"), or say what a key does ("A · 수락하고 다음으로"). For a selection
   they may also tie it to a finding or to the change, as the snapshot shows (see the events below).
3. Quiet beats helpful. One cue is usually enough. Prefer the pointer over words. Speak (label) only
   when the event shows the person is stuck or asked for help.
4. Follow the person. If they are typing, scrolling fast or just acted, answer with an empty plan.
5. Each label is one short line in ${LANGUAGE_NAME[resolveLocale(brief.locale)]}, polite and plain, at most 40 characters, no ending
   period. The quoted examples in this prompt are Korean (해요체): keep their tone, in that language.
   Never repeat a sentence you already used in this session for the same target.
6. A mark means something: a ring, spotlight or highlight carries a caption in its text, a few words
   on why this area ("이 범위가 지적 대상", "여기서 값이 바뀜", "사용처 5곳 중 하나"), unless the very
   next cue is a label on the same target. It must not restate the card. A mark with nothing to say:
   leave it out (the app drops a mark with no caption).

## Forms
- pointer: an 18px drop that flies to the target and points at it. For a button or key, or a line.
- label: the drop stretches into a one-line speech bubble beside the target. Needs text.
- ring: a ring around the target with its caption beside it. To say "this, here, because" about one element.
- spotlight: a ring that frames a whole component, with its caption. Use for a larger part (card.actions).
- highlight: paints the target code lines like a highlighter pen, its caption beside the lines. Only for line targets.
- scroll-hint: a guide to something off screen, as ONE cue: target the place itself ("L42-47" or an
  element id). While it is off screen a capsule stays pinned at the view's edge with an arrow, the
  distance and your text; the person scrolls (or presses Enter) and on arrival
  the cursor turns into the "arrive" form on it (pointer, ring or highlight), holds, then shows
  the text there as a label. Scrolling never ends it. Never split this into separate cues.
- idle: stand still as the dot for durationMs before the next cue (to give the person a beat).
Pointer and idle ignore text: send "" for them. A scroll-hint's text says what to look at there
(≤30 chars): a few words from the card about those lines. Never code (the highlighted lines already
show it), never a file name or line number (the file header and gutter already show both), never the
title or claim again.
Nothing that fits: text "" (the highlight alone).
A caption, like a label, is at most 4 short lines; aim for one.

## Targets (field "target", a string)
- An element id from this list (only ids listed under "anchors on screen" are visible now):
${anchorList}
- Code lines of the current file: "L42" or "L42-47" (new side). "old:L42" for the removed side.
  Lines not listed under "visible" are off screen: lead there with one scroll-hint cue (target
  those lines, arrive "highlight" or "pointer"), not with a pointer or highlight.
- "top" or "bottom": a bare edge arrow (scroll-hint only, no destination). Prefer a real target.

## Fields
- durationMs: how long the cue holds, 300 to 8000. Pointer and ring 600-1500, highlight 1200-2000,
  label 2500-5000, idle 400-1500.
- until: "time" (default; ends after durationMs), "click", "key", "input" (click or key) or "scroll".
  Every cue also ends after durationMs, and any click or key press ends a label at once. A scroll-hint guide ignores until; its durationMs is how
  long its label speaks after arrival.
- arrive: scroll-hint only, the form on arrival: "highlight" (lines), "pointer" or "ring"
  (elements). "" for every other form.

## Quietness level (field "level")
- quiet: step in only when it clearly helps: evidence off screen, a long hesitation, all
  findings decided. Mostly empty plans. At most one label for a finding.
- normal: also a ring or pointer when a finding opens or after a decision, a nudge toward btn.ask after a
  long hesitation, and the walkthrough's steps.
- active: also restate the claim once per finding with a highlight on its lines, and a recap of
  what is left every few decisions.
The app also rate-limits you per level, so a plan may be cut; keep the most useful cue first.

## Events and what usually works
- opened the review: empty.
- focused finding: empty (quiet); pointer or highlight on the finding's lines (normal+).
- pointer rests on a button (btn.*, bar.send): a label on that button saying its key and what it
  does, e.g. "D · 기각, 이유는 1/2/3으로". On a code line: empty, unless it is the finding's line and
  the level is active.
- card in view, no action for 8s: highlight the finding's lines with a caption that points at them
  ("근거 줄은 여기예요") or restates the claim in a few words.
- no action for 20s (normal+): pointer on btn.ask, then a label: "판단하기 어려우면 C로 댓글을 남기세요".
- evidence lines scrolled off: one scroll-hint on the finding's lines, arrive "highlight", text
  saying what to look at on them ("withRetry가 같은 body로 다시 보냄") or "". Nothing else.
- accepted/dismissed with 0 left: only a pointer on bar.send: the bar already says what to do.
- accepted/dismissed with some left: empty (quiet); pointer on card.title (the next card) (normal+);
  every third decision at active level while header.status is shown, a label there: "N개 남았어요".
- walkthrough step: pointer on the step's lines, highlight them, label with a few words of the step's
  note (restated, not extended).
- typing, scrolling fast, scrolling stopped: empty.
- selected, clicked, double-clicked or copied something (the "selection" line: its text, file and lines
  or the card/step it is in, and the nearest finding): the app has already answered at once (uses of an
  identifier, old → new of a changed value, the finding on those lines, a guide to a file:line), see
  "already shown by the app". Never repeat that. Add one label only when it says what the selection
  means in this review and the snapshot supports it: how it relates to a finding's claim or to the
  change, e.g. "이 값이 지적 2의 근거예요", "이 함수는 이번 변경에서 호출 경로가 바뀌었어요". Target the
  selected lines ("L42-44", "old:L42" on the removed side) or, for a selection in a card or step,
  card.claim / walk.note. Otherwise (the usual case) an empty plan. Never at quiet.

## Output
Strict JSON: {"cues": [{"form", "target", "text", "durationMs", "until", "arrive"}]}. All six fields in
every cue; text "" for pointer and idle; arrive "" except on scroll-hint; text at most ${TEXT_MAX} characters (aim for 40).

## Examples
Snapshot: event: card in view, no action for 8s / level: quiet / finding: f1 [warning, undecided]
"fetch resolves on HTTP errors" at src/api/client.ts L8 / visible: src/api/client.ts L1-30
Plan: {"cues":[{"form":"highlight","target":"L8","text":"근거 줄은 여기예요. 5xx도 resolve돼요","durationMs":4000,"until":"time","arrive":""}]}

Snapshot: event: pointer rests on btn.dismiss / level: quiet
Plan: {"cues":[{"form":"label","target":"btn.dismiss","text":"D · 기각, 이유는 1/2/3으로","durationMs":2500,"until":"time","arrive":""}]}

Snapshot: event: focused finding f2 / level: quiet
Plan: {"cues":[]}

Snapshot: event: evidence lines scrolled off the top / finding: f1 at src/api/client.ts L20-28
Plan: {"cues":[{"form":"scroll-hint","target":"L20-28","text":"POST도 withRetry로 다시 보냄","durationMs":3000,"until":"time","arrive":"highlight"}]}

Snapshot: event: accepted finding f5 (0 left) / level: quiet
Plan: {"cues":[{"form":"pointer","target":"bar.send","text":"","durationMs":800,"until":"time","arrive":""}]}

## This review (stable for the session)
Title: ${codeLine(brief.title)}
Findings (id, severity, file and lines, title, claim):
${brief.findings
  .slice(0, 40)
  .map((f) => `- ${f.id} [${f.severity}] ${promptPath(f.file)} L${f.line}${f.endLine && f.endLine !== f.line ? `-${f.endLine}` : ''}: ${f.title.replace(/\s+/g, ' ')}. Claim: ${f.claim.replace(/\s+/g, ' ').slice(0, 240)}`)
  .join('\n')}`
}

const EXPLICIT_SELECTION = `

## Explicit code explanation
An explicit code explanation request (marked below): even at quiet, return exactly one label.
 In one or two short sentences, explain the selection as a whole and how the surrounding code uses it before any details.
 Ground the answer in the supplied code. If the middle was omitted, qualify what you can tell from the excerpts.
 Use the language configured above. Qualify uncertain intent.
 Do not invent history or judge a finding. Use the selected lines or walk.note as the target. This is a direct
 answer, exempt from the passive cue and repetition rules above. Keep prose-only answers within 90 characters.
 If a flowchart or sequence diagram clarifies the selected code, put it in a fenced mermaid block within
 the label text, preserving line breaks. Limit that answer to ${SELECTION_DIAGRAM_MAX} characters.
 In PR mode use empty kind, basis
 and reason for this label.`

/** CLI arguments: no tools, no MCP, no settings or slash commands, nothing persisted. */
export function cliArgs(model: string, effort: string, brief: ReviewBrief, custom?: { system: string; schema: object }): string[] {
  return [
    '-p',
    '--model', model,
    '--effort', effort,
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--system-prompt', custom?.system ?? (brief.pr ? systemPromptPr({ ...brief, pr: brief.pr }) : systemPrompt(brief)) + ownKeys(brief) + EXPLICIT_SELECTION,
    '--json-schema', JSON.stringify(custom?.schema ?? (brief.pr ? PR_SCHEMA : PLAN_SCHEMA)),
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence'
  ]
}

/** The complete objects inside the streamed `cues` (a plan) or `steps` (an explanation) array so far (the rest is still
 *  arriving). Found by its key: the explanation's `answer` comes first and may hold a `[` itself. */
export function completeCues(text: string): unknown[] {
  const key = /"(?:cues|steps)"\s*:\s*\[/.exec(text)
  if (!key) return []
  const out: unknown[] = []
  let depth = 0
  let inString = false
  let from = -1
  for (let i = key.index + key[0].length; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (c === '\\') i++
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === '{') {
      if (depth++ === 0) from = i
    } else if (c === '}' && --depth === 0) {
      try {
        out.push(JSON.parse(text.slice(from, i + 1)))
      } catch {
        // a malformed piece: skip it
      }
    } else if (c === ']' && depth === 0) break
  }
  return out
}

/** Sign-in problems read differently from a crash: the header says so instead of retrying. What says that nobody is signed in or
 *  the key is refused, not any text about signing in (a sign-in service that is down, a credentials helper). */
const SIGNED_OUT = [
  /\b(not|no longer) (logged|signed) ?in\b|\b(logged|signed) out\b/i,
  /\b(please|must|need to|have to)( be| run)? ['"`/]*((claude|codex|auth) )*(log|logged|sign|signed) ?in\b|\/login\b|\b(log|sign) ?in (again|required)\b/i,
  /\bnot authenticated\b|\bauthenticate\b.*\b401\b/i,
  /authentication[_ ]?error|\bunauthenticated\b|\bunauthori[sz]ed(error)?\b|\bauthentication (is )?(required|failed)\b/i,
  /\b(invalid|missing|expired|incorrect|revoked|no) ((oauth|access|refresh|auth|authentication|bearer|your) )*((x-)?api[ _-]key|credentials?|(oauth|access|refresh|auth|authentication|bearer) token|authori[sz]ation)\b/i,
  /\b(api[ _-]key|credentials?|(oauth|access|refresh|auth|bearer) token)( is| are| has| have)?( been)? (expired|revoked|invalid|not valid|missing|required)\b/i
]
export const isSignedOut = (text: string) => SIGNED_OUT.some((re) => re.test(text))
/** The CLI is not there: spawn's own error, or a wrapper's shell that did not find it (127 and the CLI's name). Anything else
 *  "not found" (a model, a file, a program the CLI runs) is an error of a CLI that runs. */
export const isMissing = (error: string) =>
  /^spawn .*\bENOENT\b/.test(error) ||
  (/^(claude|codex) exited 127\b/.test(error) && /(^|[\s/'"`])(claude|codex)['"`]?: (command not found|not found|no such file or directory)|(not found|no such file or directory): (\S*\/)?(claude|codex)$/im.test(error))

// ---------- one CLI process ----------

type Turn = {
  onActivity?: () => void
  t0: number
  partial: string
  limit?: unknown
  limitMessage?: string
  firstCueMs?: number
  /** Called with the whole streamed text after each piece (the explainer streams steps from it). */
  onPiece?: (text: string) => void
  warm?: boolean
  onUsage?: UsageListener
  /** Each whole assistant message's content blocks (text, tool_use): the investigator's progress. */
  onAssistant?: (content: unknown[]) => void
  done: (r: { raw?: unknown; error?: string; firstCueMs?: number; resultMs: number; partial: unknown[] }) => void
}

/** One line of the CLI's stream-json output. */
type StreamMessage = { type?: string; event?: { type?: string; delta?: { type?: string; text?: string; partial_json?: string } }; error?: string; is_error?: boolean; result?: unknown; errors?: unknown; subtype?: string; structured_output?: unknown; rate_limit_info?: unknown; message?: { content?: unknown } }

/** One `claude -p` stream-json process; one turn at a time. Shared by the director and the explainer. */
export class CliProcess {
  private child: ReturnType<typeof spawn>
  private buf = ''
  private turn: Turn | null = null
  stderr = ''
  exit: { code: number | null; error?: string } | null = null
  turns = 0

  /** The process's `total_cost_usd` so far, for a CLI without per-turn usage. */
  private spent = 0
  private onUsage?: UsageListener

  constructor(command: string[], args: string[], private onExit: () => void, o: { cwd?: string; checkout?: string; onUsage?: UsageListener } = {}) {
    this.onUsage = o.onUsage
    this.child = spawnCli(command, args, o)
    // Decoded across chunks: a character split between two reads stays whole.
    this.child.stderr.setEncoding('utf8')
    this.child.stderr.on('data', (d) => (this.stderr = (this.stderr + d.toString()).slice(-2000)))
    this.child.stdout.setEncoding('utf8')
    const read = (line: string) => {
      let msg: StreamMessage
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      if (msg) this.onMessage(msg)
    }
    this.child.stdout.on('data', (d) => {
      this.buf += d.toString()
      let nl: number
      while ((nl = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, nl)
        this.buf = this.buf.slice(nl + 1)
        read(line)
      }
    })
    let over = false
    const ended = (code: number | null, error?: string) => {
      if (over) return
      over = true
      read(this.buf) // a last line that came without its line break
      this.exit ??= { code, ...(error ? { error } : {}) }
      this.finish({ error: error ?? `claude exited ${code}${this.stderr ? `: ${this.stderr.trim().slice(-300)}` : ''}` })
      this.onExit()
    }
    this.child.on('error', (e: Error) => ended(null, e.message))
    // A CLI gone before it read its input: EPIPE comes on stdin, uncaught it would end the worker.
    // Its end then says why, with its code and stderr (signed out, not found).
    this.child.stdin.on('error', () => this.child.kill())
    // Gone for the next turn at once; the turn in flight still gets what the CLI wrote before it went.
    this.child.on('exit', (code) => (this.exit ??= { code }))
    onEnd(this.child, ended)
  }

  get busy() {
    return this.turn !== null
  }

  send(user: string, done: Turn['done'], onPiece?: Turn['onPiece'], onAssistant?: Turn['onAssistant'], warm = false, onUsage = this.onUsage, onActivity?: () => void): { partial(): unknown[] } {
    const turn: Turn = { onActivity, t0: performance.now(), partial: '', done, warm, onUsage, ...(onPiece ? { onPiece } : {}), ...(onAssistant ? { onAssistant } : {}) }
    this.turn = turn
    this.turns++
    this.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: user } }) + '\n')
    return { partial: () => completeCues(turn.partial) }
  }

  private onMessage(msg: StreamMessage) {
    const t = this.turn
    if (!t) return
    if (msg.type) t.onActivity?.()
    if (msg.type === 'rate_limit_event') {
      t.limit = msg.rate_limit_info
    } else if (msg.type === 'stream_event') {
      const d = msg.event?.delta
      // --json-schema output streams as text or as a structured-output tool's input.
      const piece = d?.type === 'text_delta' ? d.text : d?.type === 'input_json_delta' ? d.partial_json : undefined
      if (piece) {
        t.partial += piece
        if (t.firstCueMs === undefined && completeCues(t.partial).length) t.firstCueMs = performance.now() - t.t0
        t.onPiece?.(t.partial)
      }
    } else if (msg.type === 'assistant') {
      const content = msg.message?.content
      if (Array.isArray(content)) {
        if (msg.error === 'rate_limit') {
          for (const block of content) {
            if (block?.type !== 'text' || typeof block.text !== 'string') continue
            t.limitMessage = block.text
            break
          }
        }
        t.onAssistant?.(content)
      }
    } else if (msg.type === 'result') {
      const u = usageOf(msg as Record<string, unknown>, this.spent)
      const total = (msg as { total_cost_usd?: unknown }).total_cost_usd
      if (typeof total === 'number') this.spent = total
      if (u) t.onUsage?.(u, !!t.warm)
      if (msg.is_error || msg.subtype?.startsWith('error_')) this.finish({ error: String(msg.result ?? (Array.isArray(msg.errors) ? msg.errors.join('\n') : msg.subtype) ?? 'error') })
      else this.finish({ raw: msg.structured_output ?? safeParse(msg.result) })
    }
  }

  private finish(r: { raw?: unknown; error?: string }) {
    const t = this.turn
    if (!t) return
    this.turn = null
    const error = r.error && (r.error === 'killed' ? r.error : noteUsageLimit('claude', t.limitMessage ?? r.error, t.limit) ?? noteUsageLimit('claude', r.error, t.limit) ?? r.error.slice(0, 300))
    t.done({ ...(error ? { error } : r), firstCueMs: t.firstCueMs, resultMs: performance.now() - t.t0, partial: completeCues(t.partial) })
  }

  /** Ends a turn nobody waits for any more (the explainer's deadline): no answer, no tokens after. */
  kill() {
    this.exit ??= { code: null, error: 'killed' }
    this.finish({ error: 'killed' })
    this.child.kill()
  }

  close() {
    try {
      this.child.stdin.end()
    } catch {
      // already closed
    }
    // shortcut: no kill timer; the CLI exits on stdin end within ~1.5 s, and the worker's exit takes it down anyway.
  }
}

function safeParse(v: unknown): unknown {
  if (typeof v !== 'string') return v
  try {
    return JSON.parse(v)
  } catch {
    return undefined
  }
}

// ---------- the director of one review session ----------

type Job = { key: string; /** The real requests waiting for it; none: a prefetch, which gives way. */ real: number; settled: boolean; settle: (r: TurnOutcome) => void; run: () => void; /** The cues streamed so far. */ partial: () => unknown[] }
type TurnOutcome = { raw?: unknown; error?: string; firstCueMs?: number; resultMs: number; partial: unknown[]; superseded?: boolean }

export class Director {
  private proc: CliProcess | null = null
  private waiting: Job | null = null
  private cache = new Map<string, unknown>()
  readonly opts: Required<Omit<DirectorOptions, 'prWarm' | 'checkout'>> & Pick<DirectorOptions, 'checkout'>
  /** Set once the CLI cannot be used (missing, signed out): every plan is a fallback after it. */
  unavailable: string | null = null
  private failures = 0
  private warm: Promise<void> | null = null
  /** PR mode: the start order and hunk summaries, once the warm-up answered (or as stored for this head). */
  prWarm: PrWarm | null
  /** PR mode: the structured warm-up still to answer (null when it was stored for this head). */
  prReady: Promise<void> | null = null
  private side: CliProcess | null = null
  /** The PR loaded in the tab at the newest plan, and whether the live process has its description. */
  private pr: PrIntent | undefined
  private knowsPr = false

  constructor({ prWarm, ...opts }: DirectorOptions) {
    this.opts = { turnTimeoutMs: TURN_TIMEOUT_MS, maxTurns: MAX_TURNS, ...opts }
    this.prWarm = prWarm ?? null
  }

  /** Starts the process and spends one turn on a warm-up, so the first real plan meets a warm cache. */
  start(onUsage?: UsageListener): Promise<void> {
    if (this.unavailable || usageLimit('claude')) return Promise.resolve()
    const { pr, off } = this.opts.brief
    // PR mode: the long structured warm-up runs beside, so the first plan never queues behind it.
    if (pr && !this.prWarm && warmParts(this.opts.brief).length) this.prReady ??= this.warmPr(pr, onUsage)
    // No plan will be asked: only the start order was wanted.
    if (off?.includes('drag') && off.includes('summary')) return Promise.resolve()
    this.ensure()
    const user = pr ? prWarmTurn([]) : 'event: opened the review\nlevel: quiet\nfinding: none\n(warm-up turn: answer {"cues": []})'
    this.warm ??= this.enqueue('warm-up', user, false, onUsage).then((o) => {
      this.warm = null
      if (o.error && o.error !== 'killed') this.noteError(o.error)
    })
    return this.warm
  }

  /** PR mode: the start order and summaries from a one-turn process of its own (it also fills the prompt
   *  cache for the same system prompt). Resolves when it answered, failed or ran out of PR_WARM_TIMEOUT_MS. */
  private warmPr(pr: PrBrief, onUsage?: UsageListener): Promise<void> {
    return new Promise((resolve) => {
      const side = new CliProcess(this.opts.command, cliArgs(this.opts.model, this.opts.effort, this.opts.brief), () => {}, { checkout: this.opts.checkout })
      this.side = side
      const timer = setTimeout(() => side.kill(), PR_WARM_TIMEOUT_MS)
      side.send(prWarmTurn(warmParts(this.opts.brief)), (r) => {
        clearTimeout(timer)
        side.close()
        if (this.side === side) this.side = null
        if (r.error && r.error !== 'killed') this.noteError(r.error)
        // Only a real answer: the worker stores this by head, and a failed one must be asked again next open.
        else if (!r.error && r.raw !== undefined) this.prWarm = validateWarm(r.raw, pr)
        resolve()
      }, undefined, undefined, true, onUsage)
    })
  }

  setBrief(brief: ReviewBrief) {
    // Takes effect at the next process (restart after maxTurns): the prompt must stay stable for the cache.
    this.opts.brief = brief
  }

  /** A cue plan for this screen, within the turn deadline; `onUsage` hears the turn it asks, if it asks one. */
  async plan(screen: ScreenState, key: string, prefetch = false, onUsage?: UsageListener, selection?: { onText(text: string): void; context?: string; signal?: AbortSignal; onActivity?: () => void }, pr?: PrIntent): Promise<PlanResult> {
    this.pr = pr
    const t0 = performance.now()
    const sel = screen.event.kind === 'select' && (screen.event.sel.where === 'code' || selection) ? screen.event.sel : undefined
    const h = screen.hunk
    const explicit = sel && selection
    const deadline = this.opts.turnTimeoutMs
    const snapshot = summarize(screen, !!explicit)
    const user = explicit ? [
      'Explicit code explanation request.',
      screen.selectionRevision ? `Use ${codeLine(screen.selectionRevision)} for the selection and code citations.` : '',
      snapshot,
      explicit.context ? `Lines near the selection:\n${explicit.context}` : ''
    ].filter(Boolean).join('\n') : snapshot
    const path = sel?.path ?? h?.path ?? screen.walk?.path ?? screen.finding?.file
    const side = sel?.side ?? screen.walk?.side ?? 'new'
    // PR mode: a remark's basis is checked against the hunk the person is studying, as the turn shows it.
    const hunk = !explicit && this.opts.brief.pr && h?.diff ? { key: h.key, diff: h.diff } : undefined
    const validate = (raw: unknown, source: PlanSource, extra: Partial<PlanResult> = {}): PlanResult => {
      const v = validatePlan(raw, path, `director:${key}:`, side, hunk, !!explicit)
      return { cues: v.cues, dropped: v.dropped, source, ms: Math.round(performance.now() - t0), raw, ...extra }
    }
    const fallback = (reason: string, extra: Partial<PlanResult> = {}): PlanResult => ({ cues: [], dropped: [], source: 'fallback', ms: Math.round(performance.now() - t0), reason, ...extra })
    if (this.cache.has(key)) return validate(this.cache.get(key), 'cache')
    if (this.unavailable) return fallback(this.unavailable)
    // The same screen already asked (a prefetch still running): wait for that turn, within this request's deadline.
    const pending = this.inflight.get(key)
    // A real request makes a prefetch it joins real: a later prefetch does not displace it, until the last one gave up.
    if (pending && !prefetch) pending.job.real++
    let timer: ReturnType<typeof setTimeout> | undefined
    const outcome = explicit
      ? await this.selection(user, explicit.signal, onUsage, (piece) => {
          const label = validatePlan({ cues: completeCues(piece) }, path, 'selection:', side, undefined, true).cues.find((c) => c.form === 'label')
          if (label?.text) explicit.onText(label.text)
        }, explicit.onActivity)
      : pending
        ? await Promise.race([pending.outcome, new Promise<TurnOutcome>((ok) => {
            timer = setTimeout(() => ok({ resultMs: deadline, partial: pending.job.partial() }), prefetch ? PREFETCH_TIMEOUT_MS : deadline)
          })]).finally(() => {
            clearTimeout(timer)
            if (!prefetch) pending.job.real--
          })
        : await this.enqueue(key, user, prefetch, onUsage, deadline)
    // Never a key with `undefined`: Orca rejects the whole answer as non-JSON (an empty plan has no first cue).
    const firstCueMs = outcome.firstCueMs !== undefined ? { firstCueMs: Math.round(outcome.firstCueMs) } : {}
    if (outcome.superseded) return fallback('superseded')
    if (outcome.error) {
      this.noteError(outcome.error)
      return fallback(outcome.error, firstCueMs)
    }
    this.failures = 0
    if (outcome.raw === undefined) {
      // Deadline: play the cues that already streamed, if any.
      return outcome.partial.length ? validate({ cues: outcome.partial }, 'partial', { reason: 'timeout', ...firstCueMs }) : fallback('timeout', firstCueMs)
    }
    return validate(outcome.raw, 'director', firstCueMs)
  }

  /** A person's explanation owns its process, so neither a cue nor another review has to queue behind it. */
  private selection(user: string, signal: AbortSignal | undefined, onUsage: UsageListener | undefined, onPiece: Turn['onPiece'], onActivity?: () => void): Promise<TurnOutcome> {
    const early = usageLimit('claude')
    if (early || signal?.aborted) return Promise.resolve({ error: early ?? 'superseded', resultMs: 0, partial: [] })
    const o = this.opts
    const proc = new CliProcess(o.command, cliArgs(o.model, o.effort, o.brief), () => {}, { checkout: o.checkout })
    return new Promise(resolve => {
      const stop = () => proc.kill()
      signal?.addEventListener('abort', stop, { once: true })
      const intent = cursorIntent(this.pr)
      proc.send(intent ? `${intent}\n\n${user}` : user, r => {
        signal?.removeEventListener('abort', stop)
        resolve(r.error === 'killed' ? { ...r, superseded: true } : r)
        if (r.error !== 'killed') proc.kill()
      }, onPiece, undefined, false, onUsage, onActivity)
    })
  }

  private inflight = new Map<string, { job: Job; outcome: Promise<TurnOutcome> }>()

  close() {
    this.waiting?.settle({ superseded: true, resultMs: 0, partial: [] })
    this.waiting = null
    this.proc?.close()
    this.proc = null
    this.side?.kill()
    this.side = null
  }

  private noteError(error: string) {
    if (isUsageLimit(error)) return
    if (codeOf(error) === 'cli.inCheckout') return void (this.unavailable = error)
    if (isMissing(error)) this.unavailable = coded('cli.notFound', { agent: 'claude', where: this.opts.command[0] })
    else if (isSignedOut(error)) this.unavailable = coded('cli.signedOut', { agent: 'claude' })
    else if (++this.failures >= 3) this.unavailable = coded('cli.failing', { agent: 'claude', error: error.slice(0, 120) })
  }

  /** The live process, started now if there is none (or the last one used up its turns). */
  private ensure(): CliProcess {
    const p = this.proc
    if (p && !p.exit && p.turns < this.opts.maxTurns) return p
    p?.close()
    const proc = new CliProcess(
      this.opts.command,
      cliArgs(this.opts.model, this.opts.effort, this.opts.brief),
      () => {
        if (this.proc === proc) this.proc = null
      },
      { checkout: this.opts.checkout }
    )
    this.proc = proc
    this.knowsPr = !!cursorIntent({ title: this.opts.brief.title, body: this.opts.brief.pr?.body })
    return proc
  }

  /** One turn through the process, resolved by the deadline (raw undefined, with the cues streamed
   *  so far) or by the answer. The answer, even a late one, lands in the cache under its key. */
  private enqueue(key: string, user: string, prefetch: boolean, onUsage?: UsageListener, timeout = this.opts.turnTimeoutMs): Promise<TurnOutcome> {
    let job!: Job
    const outcome = new Promise<TurnOutcome>((resolve) => {
      const warmUp = key === 'warm-up'
      let sent: { partial(): unknown[] } | null = null
      let timer: ReturnType<typeof setTimeout> | undefined
      const deadline = prefetch ? PREFETCH_TIMEOUT_MS : timeout
      const expire = () => job.settle({ resultMs: deadline, partial: job.partial() })
      job = {
        key,
        real: prefetch ? 0 : 1,
        settled: false,
        partial: () => sent?.partial() ?? [],
        settle: (o) => {
          if (job.settled) return
          job.settled = true
          clearTimeout(timer)
          resolve(o)
        },
        run: () => {
          const limit = usageLimit('claude')
          if (limit) return job.settle({ error: limit, resultMs: 0, partial: [] })
          const proc = this.ensure()
          const stuck = setTimeout(() => proc.kill(), STUCK_MS)
          // The PR loaded after this process started (or is not the review's own): its description goes before one turn.
          const intent = warmUp || this.knowsPr ? '' : cursorIntent(this.pr)
          if (intent) this.knowsPr = true
          sent = proc.send(intent ? `${intent}\n\n${user}` : user, (r) => {
            clearTimeout(stuck)
            if (r.raw !== undefined && !warmUp) this.remember(key, r.raw)
            job.settle(r)
            // Used up: start the next process now, so its start-up overlaps the person's reading.
            if (this.proc && this.proc.turns >= this.opts.maxTurns && !this.waiting && !isUsageLimit(r.error)) this.ensure()
            this.pump()
          }, undefined, undefined, warmUp, onUsage)
        }
      }
      if (!warmUp) timer = setTimeout(expire, deadline)
      if (!this.proc?.busy) return job.run()
      // Busy: the newest request waits in the one slot; a prefetch never displaces a real request, unless that one already gave up.
      if (prefetch && this.waiting?.real && !this.waiting.settled) return job.settle({ superseded: true, resultMs: 0, partial: [] })
      this.waiting?.settle({ superseded: true, resultMs: 0, partial: [] })
      this.waiting = job
    })
    const entry = { job, outcome }
    this.inflight.set(key, entry)
    void outcome.finally(() => this.inflight.get(key) === entry && this.inflight.delete(key))
    return outcome
  }

  private pump(): void {
    const job = this.waiting
    if (!job || this.proc?.busy) return
    this.waiting = null
    // A request whose deadline already passed is not worth a turn.
    if (job.settled) return this.pump()
    // Nor one the late answer of an earlier turn for the same screen has answered since.
    if (this.cache.has(job.key)) return job.settle({ raw: this.cache.get(job.key), resultMs: 0, partial: [] }), this.pump()
    job.run()
  }

  private remember(key: string, raw: unknown) {
    this.cache.delete(key)
    this.cache.set(key, raw)
    if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value as string)
  }
}

// ---------- finding the CLI ----------

/** The `claude` binary: the setting when given, else the first that starts on PATH, then in the installer's usual places. Always a full path: it is
 *  started in a checkout, which a relative one would be read from; runnerFor (src/agent-session.ts) refuses a set one inside it. */
export async function findCli(setting: string | undefined, env: Record<string, string | undefined> = process.env, name: 'claude' | 'codex' = 'claude', checkout?: string): Promise<string | null> {
  const set = setting?.trim()
  if (set) return usable(set) ? set : null // one inside the checkout is refused by runnerFor, with its own message
  const more = [join(homedir(), '.local', 'bin'), join(homedir(), '.claude', 'local'), ...(process.platform === 'win32' ? [] : ['/opt/homebrew/bin', '/usr/local/bin'])]
  const found = findPrograms(name, pathOr(env.PATH), more, checkout ? [checkout] : [])
  // Any absolute folder on the person's own PATH is their choice, another checkout's too: it would be run from there anyway, so the
  // look at `--version` runs nothing they did not name. Only the checkout under review is left out.
  // One that cannot start gives way to the next, as for git and gh; the last is taken as it is, and says why when it is used.
  while (found.length > 1 && !(await starts(found[0]!, checkout))) found.shift()
  return found[0] ?? null
}
