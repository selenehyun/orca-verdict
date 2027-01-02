import type { QuestionWindow } from './question-wait'
// The editor <-> worker contract, declared once: editor/main.ts and src/worker.ts both read it.
import type { AnswerAgentId, Came, CitedFile, Hunk, Repo, Review, ReviewFile, SelectionRange, Step, ProjectCheck, HandoffResult, ExplainRequest, GithubSource } from './format'
import type { FormSpan, Shown } from './form-spans'
import type { Skill } from './skills'
import type { ExplainAsk, ExplainResult } from './explain'
import type { InvestigateResult } from './investigator'
import type { Named } from './merge'
import type { ReviewRule } from './panel-model'
import type { Cue } from './cursor/cue'
import type { ScreenState } from './cursor/screen'
import type { Used } from './cursor/use'
import type { PlanSource, ReviewBrief } from './director'
import type { CheckHunk, PrCheck, PrIntent, PrWarm } from './pr-digest'
import type { NewCodeInput, NewCodeMark } from './new-code'
import type { GhLoad, GhThread, LineAnchor, LostMerge, Maps, MergeInfo, PrStack, StackMergeResult, StackOffer, Parts, Versions } from './gh-model'
import type { ChangeProposal } from './ask-reply'
import type { Applied, Mutation, Seen } from './github'
import type { FeatureGuide, Guides } from './guide'

// Orca may assign one panel id to every editor of this contribution in a window.
export const FRAME_KEY = 'verdictFrame'

/** A request input too big for one frame message, sent in pieces (editor/pending.ts sent, src/handoff.ts unpack). */
export type Uploaded = { upload: string }
export type AnswerOrigin = { agentId?: AnswerAgentId; limitNotice?: string }
/** A file that holds a tab's review: its full path, its path in its workspace, and the workspace's name. */
export type Candidate = { file: string; rel: string; ws: string }
/** Requests whose input can pass Orca's frame message limits (64 KiB, 10,000 values): the editor sends those in pieces and
 *  the handler joins them (unpack), whatever the input's declared type says. */
export type Grows = 'review.reload' | 'review.handoff' | 'review.again' | 'explain.ask' | 'explain.investigate' | 'agent.ask' | 'gh.view' | 'gh.changeApply' | 'review.bind' | 'review.own' | 'review.status' | 'gh.mutate' | 'gh.fresh' | 'gh.lines' | 'skills.run' | 'review.order' | 'director.open' | 'director.plan' | 'cursor.trace' | 'explain.changedBehavior' | 'explain.newCode'
/** A PR opened by URL: its repo, head branch and number (src/agent-session.ts workspaceForPr). */
export type PrWhere = { owner: string; repo: string; headRef?: string; number?: number }
/** Where the session and the review are: agent.attach's place, the review's identity, and its own workspace. */
export type SkillsWhere = { github?: PrWhere; home?: string; /** The editor's file folder as review.bind found it. */ bound?: string; /** Which file the tab is: the texts it last had from disk (editor/sync.ts diskTags), checked against its bound file. */ review: { tags?: string[] } }

export type GhTurn = { id: string; q: string; since: number; /** Its place among the questions, asked or approved: a clock can go back. */ order?: number; /** Its place before an approval that is still being sent. */ askedOrder?: number; sent?: boolean; answer?: string; /** It asked for a GitHub reply. */ suggest?: boolean; /** The GitHub reply its last answer suggests. */ githubReply?: string; /** A reply was posted after it was asked: an answer that comes later suggests none. */ replied?: true; recipientId?: AnswerAgentId; agentId?: AnswerAgentId; steps?: Step[]; late?: boolean; prHead?: string; choice?: AgentChoice; proposal?: ChangeProposal; workId?: string; workAnswer?: string }
export type GhQuestion = { /** The review it was asked in: another round of the same PR does not show it. */ review: Named; path: string; anchor?: LineAnchor; thread?: string; title: string; /** The lines asked about. */ code?: string; /** The changed-behavior sentence it was asked from. */ behavior?: string; context: string; turns: GhTurn[]; terminalId?: string; stale?: boolean; selection?: SelectionRange; inlineSelection?: true; fallback?: true; /** The lines its file had when it was kept without a PR (linesTag). */ diff?: string }
export type GhView = { resolved: string[]; /** What is shown whole in the conversation tab. */ more?: string[]; /** Pictures whose comment gives no size: asset, width, height. A tab that comes back keeps their room. */ sizes?: [string, number, number][]; picker: boolean; drafts: [string, string][]; composer?: string; editing?: string; submit?: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES'; focus?: string; draftFocus?: string; askOpen?: string[]; questions?: GhQuestion[]; /** The open box whole (`composer` is its key): a question's box needs the lines it is about. */ box?: object; sending?: GhSending[]; /** Why a box's question was not sent, by its draft key. */ failed?: [string, string][]; /** The write on its way with all that `drafts` has for `key`: once GitHub took it, that is not unsent. */ write?: { id: string; key: string } }
/** A question on its way: the draft it is from (`key`) and, for one about lines or a whole file, the box its card took the place of (without its selection, which the card has). */
export type GhSending = { id: string; key: string; text: string; box?: object }
/** What approving a proposal would do now. The card shows it, and the worker sends only while it still holds. */
export type ChangePlan = {
  pr: string; viewer: string; branch: string; projects: { id: string; name: string }[]
  /** The repository the push goes to; without one the work stays local. */
  push?: string
  forkNoPush?: true
  /** The PR's workspace: its commit, the local commits a push would include (the newest 20 of `ahead`), uncommitted changes. */
  existing?: { id: string; name: string; head: string; ahead?: number; commits?: string[]; dirty?: true }
}
/** `busy`: the agent at work in that workspace; approval waits for it. */
export type ChangeTarget = ChangePlan & { token: string; busy?: string }
export type ChangeDelivery = { state: 'cancelled'; since: number } | { state: 'sending' | 'sent'; workId: string; workspaceId: string; workspace: string; /** The approval made this worktree. */ created?: true; agent: string; since: number; terminalId?: string; /** Where the approved push goes; without one the work stays local. */ push?: string; branch: string }
export type ChangeStep = 'fetch' | 'create' | 'checkout' | 'send'
type GhLoaded = GhLoad & { view?: GhView }
/** The tab and split pane a page is in, for what it had unsent (editor/pending.ts tabIdentity). None: an Orca before 1.4.324, where all tabs of a review share one. */
export type TabIdentity = { tab?: string }

export type AgentChoice = { id: string; model?: string; effort?: string }
export type InstalledAgent = { id: string; name: string; default: boolean; tools?: 'settings' | 'terminal' }
export type AgentPicker = { /** None: the person chose none, and Orca's default is not known. */ choice?: AgentChoice; agents?: InstalledAgent[]; /** The level last chosen for each model, by `agent/model`; empty: its default. */ efforts?: Record<string, string>; error?: string; stale?: true }
export type AgentModel = { id: string; label: string; efforts: { value: string; label: string }[] }

export type SelectionTrace = {
  commits: { sha: string; author: string; date: string; subject: string; pull?: { number: number; title: string; url: string } }[]
  decisions: { title: string; state: 'accepted' | 'dismissed'; line: number; date: string; reason?: import('./format').DismissReason; text?: string }[]
  notes: { line: number; text: string }[]
}

/** A REVIEW.md draft in its worktree: being written (`asks`: that agent waits for the person; `starting`: it has not reported yet), there, or the agent
 *  stopped without the file. `none`: it found nothing to add. */
export type ReviewMdDraft = { kind: 'writing' | 'ready' | 'stopped' | 'none'; project: string; terminalId?: string; asks?: string; starting?: true }
/** The looks for repeated remarks in one repository (src/review-md-looks.ts). */
export type ReviewMdLook = {
  /** What happens after ten more reviews: the agent looks by itself, or the person is only told. */
  mode: 'auto' | 'tell'
  /** The last look (none: never), how it ended, how many suggestions it made, and how many pull requests were looked through. */
  at?: number; result?: 'running' | 'found' | 'none' | 'stopped'; found?: number; read?: number
  /** A stage confirmed by the worker, and the elapsed milliseconds when a result was recorded. */
  phase?: 'collect' | 'open' | 'search'; elapsed?: number; localOnly?: true
  /** A suggestion the person has not yet seen in the menu or opened. */
  unread?: true
  /** Why it stopped, as a coded message, when it did before an agent worked. */
  why?: string
  /** Pull requests of other people reviewed since; missing: not counted yet. */
  reviewed?: number
  /** The person is offered a look. */
  due?: true
  /** The first look that started by itself here: the person is told once. */
  started?: true
  /** No agent to look with. */
  noAgent?: true
  /** The worktree made for the last look, which stays. */
  left?: string
}

/** The director as the editor sees it: whether plans can come, and from what. */
export type DirectorStatus = { available: boolean; cli?: string; model: string; effort: string; reason?: string; trace?: string; /** PR mode: the start order and hunk summaries for this head (static order when the model could not answer). */ prWarm?: PrWarm; /** PR mode: the model's start order and summaries are still coming; `director.open` again answers once they are there. */ warming?: boolean }

/** A side of the review as file.read names it, and the review's files: usages in them come first. */
export type SymbolWhere = { ref: string; owners?: string[]; github?: Pick<GithubSource, 'owner' | 'repo' | 'number'>; files?: string[] }
/** A name where the person sees it, 1-based. */
export type SymbolSpot = { path: string; line: number; col: number; word: string }
export type SymbolPlace = { path: string; line: number; col: number; /** What is written there. */ name: string; /** The line, trimmed. */ text: string }
/** An export that is another one now for the code that uses it (src/changed-exports.mjs), or a package of a package.json (src/changed-packages.mjs). The spot is on the `side` where its name stands: the old one when it is gone. `old`, `new`: the first
 *  and last line of what differs. `what`: only where the syntax proves it. */
export type SymbolChange = Omit<SymbolSpot, 'path'> & { side: 'old' | 'new'; what?: 'renamed' | 'gone' | 'added' | 'dropped' | 'params' | 'type' | 'version' | 'unlisted'; old?: [number, number]; new?: [number, number] }
export type SymbolRows = { rows: SymbolPlace[]; searched: number; files: number; /** Places with that name whose meaning could not be told. */ unsure: number }
/** `found`: the definitions (`self`: the name asked about is one), or the end of a usages search, `more` when a limit stopped it
 *  and it can go on. `library`: defined in that package. `unknown`: no certain answer. `none`: no name there. `gone`: a stopped
 *  search the worker no longer holds. `limit`: memory or file limits ended it. */
export type NpmTypeCause = 'npmOwner' | 'npmExcluded' | 'npmNetwork' | 'npmNoTypes' | 'npmLimit' | 'npmProject' | 'npmVersion' | 'npmConsent'
export type SymbolCause = NpmTypeCause | 'packages' | 'remote' | 'limit' | 'fetch' | 'fetchLimit'
export type SymbolPackageNotice = true | { name: string; installed: string; expected: string }
export type SymbolAnswer = { packagesDiffer?: SymbolPackageNotice; npmMissing?: string[]; npmOffer?: true } & (
  | { state: 'found'; places?: SymbolPlace[]; self?: true; more?: true; resume?: number; limit?: true; stopped?: true; scope?: 'pr'; /** No usages, and the name stands in a file of a kind that is not searched. */ elsewhere?: true; unsure?: number; searched?: number; files?: number; /** Rows this search sent as `symbols.live`, which may arrive after the answer. */ sent?: number }
  | { state: 'library'; name: string }
  /** `cause`: why, where that is certain. */
  | { state: 'unknown'; limit?: true; stopped?: true; cause?: SymbolCause }
  | { state: 'none' | 'gone' | 'cancelled' }
  /** What a hover shows: the signature as TypeScript writes it, and its JSDoc as Markdown. It is text of the reviewed code. `unsure`: the best
   *  type there is, which may be another; `cause`: it comes from what that names. `passing`: an install may change it, so it is not kept. */
  | { state: 'type'; signature: string; docs: string; unsure?: true; limit?: true; cause?: SymbolCause | 'version'; passing?: true }
)

/** Lines whose history is asked for, as `path` has them at `ref`. `since`: only the commits after that one. `skip`: those shown already. */
export type HistoryAsk = { id: string; path: string; line: number; endLine: number; ref: string; since?: string; github?: Pick<GithubSource, 'owner' | 'repo'>; skip?: number }
export type HistoryPull = { number: number; title: string; url: string }
/** A commit that changed the lines. `hunks`: its diff of them; from GitHub `lines` instead, the ones it wrote last (`history.patch` has its diff). */
export type HistoryRow = { sha: string; author: string; date: string; subject: string; path: string; hunks?: Hunk[]; lines?: string[]; pull?: HistoryPull }
/** `next`: the `skip` that goes on. `cut`: a limit ended it. `last`: then, the last commits of some lines, older than `rows`. `older`: why commits before these are not known here. */
export type HistoryAnswer = { rows: HistoryRow[]; last?: HistoryRow[]; next?: number; cut?: true; older?: 'noClone' | 'shallow' }

/** One side of a commit's file: the commits it is of (a merge has several before it, one that starts a history none), its name there, and its text or why there is none. */
export type HistorySide = { shas: string[]; path: string } & ({ text: string } | { why: 'none' | 'binary' | 'large' })

/** The commits that changed a file, newest first: all from the first one on, each time. Their PRs come with `history.file`. `more`: there are older ones. */
export type HistoryCommits = { rows: HistoryRow[]; more?: true } & Pick<HistoryAnswer, 'cut' | 'older'>

/** A commit of the line history in a tab of its own (src/history-tab.ts): the lines and the commit asked for. `at`: when; a later one goes
 *  before where the tab was left. `split`: as the review showed the file. */
export type CommitTab = { id: string; at: number; split: boolean; lines: Omit<HistoryAsk, 'id' | 'skip'>; row: Pick<HistoryRow, 'sha' | 'path' | 'author' | 'date' | 'subject'> }

/** A story's pictures before and after, made by src/screen-maker.ts: `base` and `head` name the files, one alone for a story the other
 *  side does not have. `errors` names a side whose capture failed. `unstable`: two pictures of one commit differ. */
export type MadeScreen = { /** The story's file. */ path: string; name: string; base?: string; head?: string; /** Both PNG encodings are identical. */ same?: true; unstable?: true; errors?: Partial<Record<'base' | 'head', 'freeze'>> }
/** How far the pictures of a Storybook's stories are, for the two commits of a review. */
export type Making =
  | { state: 'none' }
  | { state: 'running'; step: 'files' | 'install' | 'scripts' | 'build' | 'pictures'; side?: 'before' | 'after'; done?: number; of?: number }
  | { state: 'made'; screens: MadeScreen[] }
  | { state: 'stopped' }
  | { state: 'failed'; why: 'busy' | 'browser' | 'node' | 'files' | 'lock' | 'tool' | 'corepack' | 'install' | 'scripts' | 'build' | 'refused' | 'output' | 'stories' | 'time' | 'memory' | 'other'; side?: 'before' | 'after'; /** What the project's tools printed last. */ out?: string; /** The most memory a run may use on this computer, in GB. */ gb?: number; /** What was run. */ build?: ScreenBuild }
/** How a repository builds a Storybook: a line of shell, run in its root, and the folder that then holds the build. */
export type ScreenBuild = { command: string; output: string }
/** What is known of it on this computer (src/screen-setup.ts). `ran`: the person has run it by hand. `found`: an agent's answer, beside what
 *  the person typed. `finding`: an agent looks for it. `failed`: why the last one found nothing, with its own words or Orca's. */
export type ScreenSetup = { id: string; build?: ScreenBuild & { ran?: true }; found?: ScreenBuild; finding?: { terminalId?: string }; failed?: { why: 'ended' | 'answer' | 'checkout' | 'start'; out?: string } }
/** A Storybook of the reviewed repository: the changed UI files with a story in it, each with its story files. */
export type ScreenProject = { key: string; project: string; files: Record<string, string[]>; making: Making; setup: ScreenSetup }

/** Why a file of an HTML page was not loaded. From the worker: `address` (not https), `site` (it can't be checked), `local` (of this computer or its
 *  network), `plugins` (of Tailwind), `sheet` (a style sheet from outside asks for another package),
 *  `version` or `missing` (npm, the package or the commit has none), `link` (in the commit), `integrity` (not the published file, or not the one
 *  the page names), `large`, `offline` (could not be asked), `new` and `little` (used). From the page (editor/page.tsx): `kind` (a video, a page
 *  in the page), `name` (a module's name that says no address), `json` (JSON that is imported as a script), `running` (a module's address that is
 *  made while the page runs), `syntax` (no module), `failed` (a module that stopped, by its error), `network` and `eval`. */
export type NotLoaded = 'address' | 'site' | 'local' | 'name' | 'json' | 'running' | 'syntax' | 'failed' | 'plugins' | 'sheet' | 'version' | 'missing' | 'link' | 'integrity' | 'large' | 'offline' | 'new' | 'little' | 'kind' | 'network' | 'eval'
/** A file for an HTML page: its bytes in base64, or why it is `not` loaded. `name` and `version`: the package it is from; `name` alone: its sites. `ask`: the person may let it load.
 *  `at`: where it is, with the version it has, or the address on another site it was sent on to. `via`: the hosts that were asked for a file of a site.
 *  `needs`: saved permissions used to load it. `type`: what its site says it is. `notKept`: the person let this version load, and is asked again the next time. */
export type PageFile = { notKept?: true; data?: string; at?: string; via?: string[]; needs?: string[]; type?: string; not?: NotLoaded; name?: string; version?: string; ask?: true }
/** What the person lets an HTML page load, kept on this computer. `loads`: addresses, for this page of this pull request or branch. Always, in the
 *  whole repository: `sites`, by host, and `versions` of packages (`kit@1.0.0`). `repo`: which list these two are, only to be compared; none before the
 *  worker knows the repository. */
export type PageAllowed = { loads: string[]; sites: string[]; versions: string[]; repo?: string }
/** `page`: who asks; `page.stop` ends all it waits for. `preview`: what it is a side of; of a local review its commits stay those of its first answer.
 *  `commits`: both sides of the review. `room`: how much base64 the page may be sent in all, with what it has. */
type PageRead = { page: string; preview: string; commits: { base: string; head: string }; room: number }

declare module 'orca' {
  interface PluginRequests {
    /** The tab is still open: its review's records are in use. */
    'review.used': { input: Record<string, never>; output: { ok: true } }
    /** Orca refused a write because storage is full: makes room (src/storage.ts). */
    'storage.free': { input: Record<string, never>; output: { ok: true } }
    'guide.state': { input: Record<string, never>; output: { state: Guides | null } }
    'guide.claim': { input: { first?: boolean; feature?: FeatureGuide }; output: { state: Guides | null; accepted: boolean } }
    'guide.used': { input: { first?: boolean; feature?: FeatureGuide }; output: void }
    /** Opens one of the review's files in Orca's editor. `path` is relative to the workspace. */
    /** `shown`: the tag of the text on screen. When the file on disk holds something else, it is not opened and the answer says so. */
    'review.openFile': { input: { path: string; shown?: string }; output: { opened: true } | { opened: false; disk: 'missing' | 'differs' } }
    /** Mirrors the review's progress on the status bar item. */
    'review.status': {
      input: { text: string; tone: 'neutral' | 'warning' | 'success'; tooltip?: string; /** The editor's language (the worker has none of its own) and which review it shows: the status item's click goes back to it. */ locale?: string; review?: { title: string; findingIds: string[]; id?: string; tags?: string[] } }
      output: { ok: true }
    }
    /** Rebuilds the diff with `git diff base...head` in the review's workspace. */
    'review.refreshDiff': {
      input: { base: string; head: string }
      output: { files: ReviewFile[] } | Parts
    }
    /** The next part of an answer too big for one (Parts); the editor joins them (editor/pending.ts whole). */
    'answer.part': { input: { token: string; offset: number }; output: { text: string; next?: number } }
    /** One file's whole text at a git ref, for the walkthrough. A pinned PR can also read from GitHub. */
    'file.read': {
      input: { ref: string; path: string; resolveSuffix?: boolean; github?: Pick<GithubSource, 'owner' | 'repo' | 'number'> }
      output: Omit<CitedFile, 'path'> & { /** With `resolveSuffix`. */ path?: string } | Parts
    }
    /** Go to definition, or usages, of a name: by meaning, in the reviewed commit (src/symbols.ts). Usages arrive as
     *  `symbols.live` while they are confirmed; aborting the request ends the search. `resume` goes on with one a limit cut. `type`: what a hover
     *  shows of it, from a process of its own. */
    'symbols.npmTypes': { input: { id: string }; output: SymbolAnswer | { reason: NpmTypeCause } | { confirmed: true } | null }
    'symbols.find': { input: { id: string; want: 'definition' | 'usages' | 'type'; where: SymbolWhere; spot: SymbolSpot; resume?: number; /** Only when the service has this commit loaded already (a pointer resting on a name); otherwise `gone`. */ loaded?: true; /** Nobody asked: it ends as `cancelled` when somebody asks for anything. */ quiet?: true }; output: SymbolAnswer }
    'symbols.server': { input: { action: import('./shared-server-release').SharedServerAction; agreement?: { version: string; sha256: string } }; output: import('./shared-server-release').SharedServerStatus }
    'symbols.close': { input: Record<string, never>; output: void }
    /** `changes`: null when the usages of a review's exports cannot be looked for, none when a search came first. */
    'symbols.changed': { input: { was: SymbolWhere & { path: string }; now: SymbolWhere & { path: string } }; output: { changes?: SymbolChange[] | null; missing?: true } }
    /** Whether the changed lines `spans` of a file differ only in form, one answer for each (src/forms.mjs): all no when its texts are not the ones the review shows (`shown`). `was`, `now`: where each side is, as for `symbols.find`. */
    'forms.prove': { input: { was: SymbolWhere & { path: string }; now: SymbolWhere & { path: string }; spans: Pick<FormSpan, 'old' | 'new'>[]; shown: Shown }; output: { same: boolean[] } }
    /** A file as the review shows it, uncommitted lines included. */
    'symbols.text': { input: { where: SymbolWhere; path: string }; output: { text: string } | Parts }
    /** The commits that changed some lines, newest first (src/line-history.ts). The last commit of each line also arrives as `history.live`, all known so far each time, before their PRs are. */
    'history.find': { input: HistoryAsk; output: HistoryAnswer | Parts }
    /** The last commit of some lines alone, for the text at a line's end: no `row` where none is known. `late`: its PR is not known yet. */
    'history.line': { input: Omit<HistoryAsk, 'id' | 'since' | 'skip'>; output: { row?: HistoryRow; late?: true } | Parts }
    'history.patch': { input: { github?: HistoryAsk['github']; sha: string; path: string; lines: string[] }; output: /** `path`: the file's name in that commit. `on`: which of its new lines they surely are. */ { hunks: Hunk[]; path: string; on: number[] } | Parts }
    /** The commits that changed a file, `path` as it is at `ref`, also under the names it had before: `n` of them, or more to have `until` among them. */
    'history.commits': { input: Pick<HistoryAsk, 'github' | 'path' | 'ref'> & { n: number; until?: string }; output: HistoryCommits | Parts }
    /** The whole file before and after a commit, `path` as the commit has it. `from`: lines as another commit has them, whose numbers on each
     *  side are `lines`; one that is not there as it was has none. `pull`: also the PR it came with, unless that takes long. */
    'history.file': { input: { github?: HistoryAsk['github']; sha: string; path: string; from?: { sha: string; path: string; lines: number[] }; pull?: true }; output: { before: HistorySide; after: HistorySide; lines?: { old: number[]; new: number[] }; pull?: HistoryPull } | Parts }
    /** Opens that commit in a tab of its own, or in the one these lines of the review have already. `read`: the file's name in that commit, where it is known: it is read meanwhile. */
    'history.open': { input: Omit<CommitTab, 'id' | 'at'> & { read?: string }; output: { ok: true } }
    /** Such a tab, by the text Orca gave it: what its file says now. */
    'history.tab': { input: { text: string }; output: CommitTab }
    'history.threads': { input: { github?: HistoryAsk['github']; number: number; path: string }; output: { threads: GhThread[] } | Parts }
    'review.orderStatus': { input: { reason: 'cursor_off' | 'workspace_pending' | 'diff_pending' | 'empty_diff' | 'restored'; files: number; ms: number }; output: { ok: true } }
    /** The project's REVIEW.md at the tip of the base branch: its hash ('' when there is none), its text, and the order rules an
     *  agent read out of it, once per content. No `rules`: none stored and `ask` is off, or the agent did not answer. Null: the
     *  file could not be read. `draftable`: there is no such file, and `skills.draftReviewMd` can make a worktree to draft it in. */
    'review.rules': { input: { /** Named again in `review.ordering`. */ key?: string; github?: Pick<GithubSource, 'owner' | 'repo' | 'baseSha' | 'baseRef'>; base?: string; ask: boolean; author?: string; cost?: string }; output: { hash: string; text?: string; rules?: ReviewRule[]; draftable?: true } | null }
    /** Starts (or keeps) this editor's director process and warms it up. Answers once it is warm. */
    'review.order': { input: { key: string; /** REVIEW.md's text, for guidance that depends on what changed. */ guide?: string; author?: string; language: string; files: { path: string; step: number; excerpt: string }[]; relations: [string, string][]; cost?: string }; output: { result: unknown; ms: number } }
    'director.open': { input: { brief: ReviewBrief; /** The tab's frame and the cursor's generation in it: an older one is refused. */ turn?: [string, number]; /** The review's ledger key: what the call costs is booked there. */ cost?: string }; output: DirectorStatus }
    /** A cue plan for the screen within the turn deadline; `fallback` (no cues) when there is none. */
    'cursor.selectionTrace': {
      input: { path: string; side: 'old' | 'new'; line: number; endLine: number; ref: string; base?: string }
      output: SelectionTrace
    }
    'director.plan': {
      input: { screen: ScreenState; key: string; prefetch?: boolean; selectionId?: string; context?: string; /** The PR loaded in the tab, whatever its head. */ pr?: PrIntent & { url: string }; turn?: [string, number]; cost?: string }
      output: AnswerOrigin & { cues: Cue[]; source: PlanSource; ms: number; firstCueMs?: number; dropped: string[]; reason?: string; answer?: string }
    }
    /** Starts this editor's explainer process early (the person opened the "이해 안 됨" question). */
    'explain.warm': { input: { cost?: string }; output: { ok: boolean; reason?: string } }
    /** Answers "이해 안 됨" on the spot; the answer and each step also arrive as `explain.live` while they stream. */
    'explain.changedBehavior': { input: { url: string; head: string; title: string; locale?: string; hunks: CheckHunk[]; omitted: number; cost?: string } | Uploaded; output: { checks?: PrCheck[]; reason?: string; retryIn?: number } }
    /** The potential issues in new code. `reason`: why there is no answer; `retryIn`: when a usage limit ends. */
    'explain.newCode': { input: ({ url: string; head: string; base: string; title: string; locale?: string; cost?: string } & NewCodeInput) | Uploaded; output: { marks?: NewCodeMark[]; reason?: string; retryIn?: number } }
    'question.wait': { input: { id: string }; output: QuestionWindow }
    'question.stop': { input: { id: string }; output: { ok: boolean } }
    'explain.ask': { input: { ask: ExplainAsk; cost?: string } | Uploaded; output: ExplainResult & AnswerOrigin & { model: string } }
    /** 확인을 맡기기: starts a read-only check in the review's workspace. It can outlast a request, so it
     *  streams `explain.live` progress lines and ends as `explain.done`. */
    'explain.investigate': { input: { ask: ExplainAsk; cost?: string } | Uploaded; output: { started: boolean; error?: string; /** The worker generation running it (worker.started). */ gen?: string; result?: InvestigateResult } }
    /** Cancels the question or check being answered for this editor. */
    'explain.cancel': { input: { requestId: string; finding?: { id: string; tags: string[] } }; output: { ok: boolean } }
    /** Binds the tab to its review file: the one local file that holds the review with the tab's text. Several: `choose`. */
    'review.bind': { input: { title: string; findingIds: string[]; workspacePath?: string; id?: string; tags?: string[]; /** The file the tab was bound to before it lost the binding (handoff.rebind): that file or nothing. */ rebound?: string; /** The file the person picked from `choose`. */ chosen?: string; /** The tab's frame and the number of this bind in it. */ turn?: [string, number] }; output: { workspacePath?: string; /** The worker generation answering (worker.started). */ gen?: string; /** The file it bound (kept by the editor for a rebind). */ file?: string; diskTag?: string; openedElsewhere?: { workspace: string; expires: number }; /** Nothing bound: these files all hold the review, and the person picks one (`rel` in workspace `ws`). */ choose?: Candidate[] } }
    /** How many decisions and comments in the tab's bound file came with the branch; none: no `came`. */
    'review.came': { input: Record<string, never>; output: { came?: Came } }
    /** What the person just decided, wrote or asked (decisions.ts ownMarks): remembered on this machine as theirs. */
    'review.own': { input: { marks: string[] } | Uploaded; output: { ok: true } }
    /** 다시 리뷰 요청: the agent session that made this review reviews HEAD again; the new round opens by itself. */
    'review.again': { input: { tags?: string[]; /** The review it was pressed on: refused when the file holds another by now. */ of?: Named } | Uploaded; output: { ok: true; gen: string } }
    /** The text of the tab's bound file on disk, once the tab has it (tags). */
    'review.diskText': { input: { tags?: string[] }; output: { text: string } | Parts }
    /** 에이전트에게 고치게 하기: in the tab's bound file, starts the handoff (it waits for the save, so
     *  it ends later as `handoff.done`): the session that wrote it, resumed, or a new agent. Once per submission. */
    'review.reload': { input: { title: string; findingIds: string[]; id?: string; draft?: string } | Uploaded; output: { text: string; backup?: string } | Parts }
    'review.handoff': { input: { /** This press of Send (Review.sends). */ send?: string; /** Fingerprints of the texts the tab last had from disk (editor/sync.ts diskTags): which copy it is. */ tags?: string[]; submitted?: { text: string; base: string }; /** 수정 n건 다시 요청: the same decisions once more. */ again?: true; /** With `again`: the review it was pressed on, as in review.again. */ of?: Named; /** Sends a submission whose delivery is unknown again, on purpose. */ resend?: true } | Uploaded; output: { file: string; gen: string } }
    /** One piece of a request input too big for one message (editor/pending.ts sent); the first gets its token back. */
    'upload.part': { input: { token?: string; name: Grows; text: string }; output: { token: string } }
    /** Shows the handoff agent's terminal. */
    'review.focusTerminal': { input: { terminalId: string }; output: { focused: boolean } }
    /** With directorTrace on: appends what the cursor did (shown, ended and why, dropped) to this editor's trace file. */
    'cursor.trace': { input: { entries: Record<string, unknown>[] }; output: { ok: boolean } }
    /** Adds to the cursor's usage record (src/cursor/use.ts), or deletes it when that is off. */
    'cursor.use': { input: { events: Used[] }; output: { ok: boolean } }
    'cursor.debug': { input: { reason: string }; output: { ok: boolean } }
    /** "마지막으로 본 이후": the working tree now, as a commit sha to diff against later. */
    'delta.snap': { input: Record<string, never>; output: { snap: string } }
    /** What changed in the working tree since that sha (tracked files, no context lines). */
    'delta.changes': { input: { snap: string; /** A later snapshot to diff to instead of the working tree. */ to?: string }; output: { files: ReviewFile[] } | Parts }
    /** GitHub's checks (`gh pr checks`) for the review's PR: `github` when it names one, else the PR of `head`; `available: false` without gh or a PR. */
    'checks.pr': { input: { head: string; mode?: 'restore' | 'peek'; github?: Pick<GithubSource, 'owner' | 'repo' | 'number'>; expected?: Pick<GithubSource, 'owner' | 'repo' | 'number'> }; output: { available: boolean; reason?: 'noGh' | 'noPr'; /** The commit the checks ran on (the PR head). */ sha?: string; items: ProjectCheck[]; stale?: true } }
    /** GitHub PR sync (src/gh-worker.ts, through the person's gh). A review opened by URL names its PR
     *  (`github`); else `repo` (a checkout review's): the PR of its head branch in the review's workspace
     *  (`gh pr view`), its pinned head resolved there and its pinned merge base compared with GitHub's, to tell
     *  whether the review's diff is the PR's. */
    'gh.changePrepare': { input: { key: string; id: string; head: string; proposal: ChangeProposal; suggest?: boolean }; output: ChangeTarget | { delivery: ChangeDelivery } | { step: ChangeStep } | { replacement: { proposal?: ChangeProposal; text: string; githubReply?: string } } }
    'gh.changeCancel': { input: { token: string }; output: ChangeDelivery }
    'gh.changeApply': { input: { token: string; projectId?: string; choice: AgentChoice; context: string } | Uploaded; output: ChangeDelivery }
    'gh.peek': { input: { github?: GithubSource; repo?: Repo; review: string; tag?: string }; output: GhLoaded | null }
    /** `ok` is false when it was not kept. Without `key` (no load of the PR) only its questions are. */
    'gh.view': { input: TabIdentity & { key?: string; review: string; view: GhView; at: number } | Uploaded; output: { ok: boolean } }
    'gh.asks': { input: TabIdentity & { review: string }; output: { view?: GhView } | Parts }
    'gh.load': { input: TabIdentity & { mode?: 'restore' | 'force'; review?: string; tag?: string; previous?: string; /** The load whose PR was just read, for the new diff 새로고침 put in: its threads are used unless a write came between. */ carry?: string; github?: GithubSource; repo?: Repo; /** The PR the person picked of those the branch fits. */ pick?: { owner: string; repo: string; number: number }; /** The person picks again: `whichPr` with all that fit, nothing is loaded. */ ask?: true }; output: GhLoaded | Parts }
    'gh.checkout': { input: { github: GithubSource }; output: { ok: boolean } }
    'gh.readFailed': { input: { request: 'gh.load' | 'gh.reload' | 'gh.page' | 'gh.checkChoice' | 'gh.peek' | 'agent.peek' | 'gh.fresh' | 'review.bind'; code: string; ms?: number }; output: { ok: true } }
    /** Re-reads the PR, its threads and Viewed states after a write (same key). */
    'gh.checkChoice': { input: { key: string; hold?: { id: string; deadline: number }; release?: string }; output: { ok: true } }
    'gh.reload': { input: { key: string; /** The review's base tip and merge base: a moved tip reads the merge base again (PrMeta.mergeBase). */ since?: { baseSha: string; mergeBase?: string } }; output: GhLoad }
    /** The loaded threads, Viewed states or general comments and review texts, in pages under Orca's 1 MiB answer limit. */
    'gh.page': { input: { snap: string; kind: 'threads' | 'viewed' | 'posts'; offset: number }; output: { items: unknown[]; next?: number } }
    /** Whether and how the loaded PR can be merged; none while merging is not offered (not open, no approval, no write access). `unapproved`: only an approval is missing. */
    'gh.stackOffer': { input: { key: string }; output: { offer?: StackOffer } }
    'gh.stack': { input: { key: string; refresh?: true }; output: { stack?: PrStack; result?: StackMergeResult; unread?: true } }
    'gh.stackPoll': { input: { key: string; uuid: string }; output: StackMergeResult }
    'gh.mergeInfo': { input: { key: string; /** A merge this tab knows to have no outcome. */ lost?: LostMerge }; output: { info?: MergeInfo; unapproved?: true } }
    /** One write; refused when GitHub no longer matches what the person saw (src/github.ts changedSince), or while
     *  another write to the PR runs. `id` names the write: `again` asks for its outcome after a lost answer, never sends it. */
    'gh.mutate': { input: Seen & { key: string; id: string; again?: true; mutation: Mutation }; output: Applied }
    /** 새로고침: the PR's review built from GitHub at its current head; nothing written. `checkout` (a checkout review): its
     *  clone gets the head too, since the review then reads code there at that commit; refused when it cannot. */
    'gh.fresh': { input: { github: { owner: string; repo: string; number: number }; /** Read the commits in the tab's checkout. */ checkout?: true; /** The files something of the person's or the agent's is on: their lines are the last to be left out. */ keep?: string[]; key?: string }; output: { review: Review; key?: string } | Parts }
    /** 새로고침: the diffs of single files between the two commits, where the PR's two diffs cannot tell a place; one that cannot be read is missing. */
    'gh.lines': { input: { github: { owner: string; repo: string; number: number }; checkout?: true; asks: Record<string, Versions>; key?: string }; output: { maps: Maps; key?: string } | Parts }
    'gh.isPrLauncher': { input: {}; output: boolean }
    /** Builds the PR's review from GitHub (no checkout) in the workspace and opens it. */
    'gh.openPr': { input: { url: string; newRound?: true; /** The standalone form: in the focused workspace. Otherwise the tab's file's workspace. */ focused?: true; /** One of those the branch fits: kept as its pick. */ picked?: true; /** The workspace that supplied those choices. */ workspacePath?: string }; output: { file: string } }
    /** A comment author's avatar (GhComment.avatarUrl) as a data URI; none when it cannot be read. */
    'gh.avatar': { input: { url: string }; output: { data?: string } }
    /** A picture attached to the comment `id` (src/github.ts fetchPicture); without `data` it could not be read now (it rejects while GitHub wants us to wait), or `never` shows (another kind of file, too large). `moves`: it can be animated. */
    'gh.picture': { input: { id: string; asset: string }; output: { data?: string; moves?: true; never?: true } | Parts }
    /** The changed UI files with a story, by their Storybook (src/screen-requests.ts). Reads the file tree of the commit, no code.
     *  `lacks`: what this computer has not got to make pictures; `mac`: what its sandbox does is said by system. */
    'screens.find': { input: { base: string; where: SymbolWhere; paths: string[] }; output: { projects: ScreenProject[]; lacks?: 'sandbox' | 'browser' | 'node'; mac?: true } }
    /** Runs the project's code in the jail to make its pictures; it goes on when the tab is closed, and is told as `screens.live`.
     *  `build`: the one on the screen; when another is kept by now, nothing runs. `auto`: no person pressed. It then runs only where the
     *  setting allows it, the PR is not from a fork, and the person has run this build by hand before. */
    'screens.make': { input: { base: string; where: SymbolWhere; paths: string[]; key: string; build: ScreenBuild; auto?: true }; output: { making: Making } }
    /** Keeps how a Storybook is built, as the person typed it. `refused`: not a command and a folder of the repository. */
    'screens.build': { input: { id: string; build: ScreenBuild }; output: ScreenSetup & { refused?: true } }
    /** Has an agent look for it, in a checkout of the repository; ends as `screens.setup`. */
    'screens.search': { input: { id: string; project: string; where: SymbolWhere }; output: ScreenSetup }
    'screens.stopSearch': { input: { id: string }; output: ScreenSetup }
    'screens.stop': { input: { key: string }; output: { ok: true } }
    'screens.picture': { input: { key: string; name: string }; output: { data?: string; never?: true } | Parts }
    /** One side of a changed picture file (src/github.ts pictureFile), answered as gh.picture is. `ref` as in file.read. */
    'file.picture': { input: { ref: string; path: string; github?: { owner: string; repo: string; number: number } }; output: { data?: string; moves?: true; never?: true } | Parts }
    /** A file of a commit that an HTML page shown in the review needs, in base64. `ref`: one of the open review's two. */
    'page.file': { input: { ref: string; path: string; github?: { owner: string; repo: string; number: number } } & PageRead; output: PageFile | Parts }
    /** A library an HTML page asks for by `address` (src/libraries.ts).
     *  `allow`: this version of the package, which the person lets load in this repository from now on. `sites`: they let the address load, though
     *  it can't be checked, from these hosts. Those they always allow (`page.allowed`) come on top. `within`: the style sheet from outside that names
     *  the address, and the version of its package that was read. Of npm it gets files of that one only. */
    'page.library': { input: { address: string; github?: { owner: string; repo: string; number: number }; allow?: string; sites?: string[]; within?: { address: string; version?: string } } & PageRead; output: PageFile | Parts }
    /** What the person lets the HTML page at `path` load, after this change: `load`, these addresses in this page; `always`, these hosts in all pages
     *  of the repository; `takeBack`, this host or version of a package no more. */
    'page.allowed': { input: { preview: string; github?: { owner: string; repo: string; number: number }; commits: { base: string; head: string }; path: string; load?: string[]; always?: string[]; takeBack?: string }; output: PageAllowed & { /** There was no room for it: nothing changed. */ full?: true } }
    /** Ends that page of a preview, or without `page` the preview with all that is of it. */
    'page.stop': { input: { preview: string; page?: string }; output: Record<string, never> }
    'gh.prInfo': { input: { url: string }; output: { github: { owner: string; repo: string; number: number }; title: string; headRef: string; cross: boolean; canPush: boolean; projects: { id: string; name: string }[]; existing?: { id: string; name: string; path: string } } }
    'gh.openLocal': { input: { github: { owner: string; repo: string; number: number }; projectId?: string }; output: { file: string; workspaceId: string; created: boolean } }
    /** 에이전트 열기: the Orca workspace for this review and its live agent; `start` focuses it, or launches one. */
    'agent.attach': {
      input: { github?: PrWhere; start: boolean; pr?: string; /** With `start`: the agent the button names, told to a page that comes meanwhile. */ agent?: string; /** With `start`: only waits for one on its way, and opens none. */ join?: true; /** With `start`: what the person just chose. It opens as chosen, and no closed session of another agent or model is resumed in its place. */ fresh?: AgentChoice }
      output: { workspace: { id: string; name: string }; /** An agent is on its way: its `agent`, empty when none was named. */ opening?: string; /** The last start here failed; told once. */ failed?: { agent: string; error: string; /** It was chosen in the menu. */ fresh?: true }; agent?: { terminalId: string; agent: string; state: string }; launched?: boolean
        /** No live agent: whose closed session a question resumes, null when it starts a new agent. Missing: could not be read. */ next?: string | null }
    }
    'welcome.github': { input: { workspacePath: string }; output: { error?: string } }
    'welcome.review': { input: { workspacePath: string; action?: 'start' | 'open' }; output: { branch?: string; count?: number; state?: 'working' | 'ready'; error?: string } }
    'agent.peek': { input: { workspacePath?: string; review?: string; tag?: string }; output: { picker?: AgentPicker; models?: AgentModel[] } }
    'agent.picker': { input: { workspacePath?: string; github?: PrWhere; choice?: AgentChoice; restore?: true }; output: AgentPicker }
    'agent.models': { input: { workspacePath?: string; github?: PrWhere; agent: string; restore?: true }; output: { models?: AgentModel[]; stale?: true } }
    /** Finding questions go to the attached terminal and use review_answer; other questions can resume or launch. */
    'agent.ask': {
      input: { /** A question about lines: asked again under its id, it is not sent again (agent.asked says how it ended). */ id?: string; github?: PrWhere; prompt: string; /** The loaded PR, and how much of `prompt` its description must leave whole (the question; its context may be cut). */ pr?: PrIntent & { keep: number }; terminalId?: string; review?: { tags?: string[] }; findingId?: string; /** The card's question as an explain request: written to the file first, and review_answer marks it answered. */ request?: ExplainRequest } | Uploaded
      output: { path: string; agent: string; terminalId: string; queued?: boolean; workspace: { id: string; name: string } }
    }
    /** How the question sent under `id` ended, once it has: for a tab that lost sight of it. Never sends anything. */
    'agent.asked': { input: { id: string }; output: { path: string; agent: string; terminalId: string; queued?: boolean; workspace: { id: string; name: string } } }
    /** Answers that arrived (review_reply) for these question ids; each is handed over once. */
    'ask.replies': { input: { ids: string[]; /** Those whose question asked for a GitHub reply. */ suggest?: string[]; sessions?: { terminalId: string; workspaceId?: string; since: number; id: string }[] }; output: { ended?: string[]; /** Whether its session asks the person something in its terminal, of each that could be looked at. */ asking?: Record<string, boolean>; replies: Record<string, { text: string; at: string; agentId?: AnswerAgentId; steps?: unknown; proposal?: ChangeProposal; githubReply?: string }> } | Parts }
    /** 리뷰 스킬 (src/skills.ts): asks the session (`session`, its terminal) for its review skills; the answer
     *  comes back into the review file through review_skills_report. `home`: the review's own workspace. */
    'skills.ask': { input: SkillsWhere & { session: string; force?: boolean; /** The person just opened this session. Without it or `force`, Orca's focus stays put and a session in an unfocused workspace is not asked. */ pressed?: boolean }; output: { agent?: string; terminalId?: string; skipped?: true } }
    /** Starts running `names` one at a time in that session: written to the review, the first one sent. */
    'skills.run': { input: (SkillsWhere & { session: string; names: string[]; typed?: string[] }) | Uploaded; output: { agent: string; terminalId: string } }
    /** The review skills in the folders `agent` reads for the workspace (src/agent-session.ts), user-only ones marked. */
    'skills.scan': { input: { agent: string }; output: { list: Skill[] } }
    /** Before a session reports: one claude -p in the review's workspace lists the review skills it can invoke. */
    'skills.list': { input: { locale: string; cost?: string; force?: true }; output: { list: Skill[]; agent: string } }
    /** Opens the chosen agent on a REVIEW.md draft in a new worktree of the repository, in the background. `workspace`: its name. */
    'skills.draftReviewMd': { input: { github?: Pick<GithubSource, 'owner' | 'repo'>; /** Only additions to the REVIEW.md that is there, from the person's own reviews. */ adds?: true }; output: { workspace?: string; /** A draft was there already: nothing was started. */ ready?: true; /** Too few remarks for a repeated one: no agent and no worktree. */ none?: true } }
    /** The REVIEW.md draft of the review's repository, and `notice`: a finished one the person was not told of (`name`: of that other project).
     *  `away`: the file list no longer suggests one in this repository; as input, puts that away first. `local`: Orca has a project of it here. `found`: how many additions are suggested.
     *  `look`: how the looks for repeated remarks stand; as input, for a repository with a REVIEW.md: the person's choice (`mode`), the line over
     *  the review put away (`later`), the reviews to be counted (`count`), or one the person just handed over (`reviewed`; `pr`: of that pull
     *  request of someone else), after which a look may start. */
    'skills.draft': { input: { github?: Pick<GithubSource, 'owner' | 'repo'>; away?: true; look?: { mode?: ReviewMdLook['mode']; later?: true; count?: true; reviewed?: true; pr?: string; seen?: number } }; output: { draft?: ReviewMdDraft; notice?: { project: string; name?: string; found?: number }; away?: true; local?: true; look?: ReviewMdLook } }
    /** The person was told of the project's draft; `open` takes them there. */
    'skills.draftSeen': { input: { project: string; open?: true }; output: { ok: true } }
    /** Cancels run `run` ('' for one written before runs had ids) in the editor's bound file (`bound`) only: its queued skills are
     *  dropped, the running one finishes. */
    'skills.cancel': { input: SkillsWhere & { run: string }; output: { ok: true } }
    /** Whether that terminal's session started before its Verdict tools had review_reply (needs a restart). */
    'ask.session': { input: { terminalId: string; since?: number }; output: { stale?: boolean; ended?: boolean } }
    /** Ends this editor's director process. */
    'director.close': { input: { turn?: [string, number] }; output: { ok: true } }
  }
  interface PluginPanelEvents {
    'welcome.done': { workspacePath: string }
    'guide.claimed': { owner: string; state: Guides | null; used?: FeatureGuide }
    /** A REVIEW.md draft moved on: ask skills.draft how it stands. */
    'skills.draftChanged': Record<string, never>
    'gh.choiceHeld': { id: string }
    /** An agent really started on the order made from REVIEW.md, in review.rules or review.order: for the editor that asked with this `key`. */
    'review.ordering': { key: string }
    'gh.openedElsewhere': { file: string; workspace: string; expires: number }
    /** The sidebar opened this PR's kept review file: a tab already showing it reads GitHub again. */
    'gh.reopened': { owner: string; repo: string; number: number }
    /** What is always allowed in some repository changed, or the worker knows by now which one a review is of: an open HTML page asks `page.allowed` again.
     *  `takenBack`: this host or version of a package is what changed, so what came by it goes. */
    'page.allowedNow': { takenBack?: string }
    /** The "Review: finish" palette command: open review editors show their finish screen. */
    'review.finish': Record<string, never>
    /** The status bar item was clicked while this editor's review is open: show the next finding to decide. */
    'review.focusNext': Record<string, never>
    /** The tab lost its binding (the status item found it so): bind again, to the same file only. */
    'review.rebind': Record<string, never>
    'review.diskChanged': { tag?: string }
    /** A record was not saved: storage is full and no more may go. */
    'storage.full': Record<string, never>
    'review.reloadDisk': Record<string, never>
    /** For the editor that asked, as soon as each streamed: the answer sentence, then each step that
     *  passed the format and no-repeat checks. */
    'cursor.selectionAnswer': { id: string; text: string }
    'screens.live': { key: string; making: Making }
    'screens.setup': ScreenSetup
    'symbols.npmLoading': { id: string; name: string }
    'symbols.live': SymbolRows & { id: string }
    'history.live': { id: string; rows: HistoryRow[] }
    'explain.live': { requestId: string; answer?: string; step?: Step; progress?: string }
    /** How an investigation ended: a verdict with evidence, or why there is none. */
    'explain.done': { requestId: string; result: InvestigateResult }
    /** A finding's question waits, and its session asks the person something in `terminalId`; without one it does not.
     *  To every editor and at each look, both ways: a tab that opened meanwhile or missed one learns it too. Not when Orca could not tell. */
    'ask.asking': { id: string; terminalId?: string }
    /** While review.handoff waits (for the save, or for a busy agent): what it is waiting for. */
    'handoff.progress': { text: string; terminalId?: string }
    /** A re-review (review.again) ended: its new round opened, or why it stopped. To every review editor. */
    'review.againEnded': { error?: string }
    /** How far an approved edit is, by question, to every editor; `end`: ask gh.changePrepare how it went. */
    'gh.changeStep': { id: string; step: ChangeStep | 'end' }
    /** "로컬 워크트리로 열기" in progress: fetching the PR head, creating the workspace, checking out, opening. */
    'gh.localStep': { step: 'fetch' | 'create' | 'checkout' | 'open' }
    /** The worker (re)started, to every editor: a wait for one of its events (explain.done, handoff.done, review.againEnded)
     *  started by another generation never ends otherwise. */
    'worker.started': { gen: string }
    /** How review.handoff ended: the agent that took the fix, or why none did. `of`: the review it was. `unrecorded`: its dismissals and choices are
     *  not in the decision ledger, so the next review can raise them again. */
    'handoff.done': { of?: Named; result?: HandoffResult; error?: string; unrecorded?: true }
  }
}
