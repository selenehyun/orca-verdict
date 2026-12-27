// Generated from mcp/tools.ts by esbuild (scripts/build-mcp.sh). Do not edit.

// mcp/tools.ts
import { MCP_NAME as MCP_NAME7, REVIEW_EXT as EXT } from "../src/build.mjs";

// src/format.ts
import { MCP_NAME as MCP_NAME6 } from "../src/build.mjs";

// src/i18n/en.ts
import { REVIEW_EXT, MCP_NAME } from "../src/build.mjs";
var en = {
  // Toasts and plain errors
  "toast.accepted": "{n, plural, one {Accepted} other {Accepted #}} \xB7 {key.undo} to undo",
  "toast.dismissed": "{n, plural, one {Dismissed} other {Dismissed #}} ({reason}) \xB7 {key.undo} to undo",
  "toast.pressAgain": "The review changed. Press again.",
  "toast.backToFinding": "Back to the finding.{again, select, true { Press again.} other {}}",
  "toast.otherReview": "Another review took this file. Your unsaved changes to the review before it were not carried over.",
  "toast.undone": "Undone",
  "toast.undoStale": "Nothing undone: it was decided again or the agent answered since",
  "error.openFile": "Can't open the file: {error}",
  "error.outsideWorkspace": "{path} is outside the workspace {workspace}",
  "error.openTerminal": "Can't open the terminal: {error}",
  "error.diff": "Couldn't load the changes: {error}",
  "error.diffMoved": "These files' findings sit on lines the diff no longer shows (the branch moved): {files}",
  "error.tooBig": "With the lines that findings, notes and open boxes are on, this is more than a review file takes (8 MiB). The review stays as it was.",
  "error.linesTooBig": "A review file takes 8 MiB, so these files' lines were left out: {files}",
  "error.mergeTooBig": "This file was changed outside the tab, but together with this tab's review it is more than a review file takes (8 MiB). The tab keeps its review as it was; saving it writes over that change.",
  "error.host.timeout": "Verdict's worker didn't answer in time. It may still finish; if nothing changes, try again.",
  "error.host.consent": "Verdict is off or this version isn't approved yet. Approve it under Settings \u2192 Plugins, then try again.",
  "error.noSource": "The review has neither repository info nor file contents",
  "error.cantShow": "Can't show this review file",
  "error.fixInSource": "Fix it in the source view and it shows again right away.",
  // Handing the fix to an agent
  "handoff.sending": "Handing over to the agent",
  "handoff.path.live": "Handed to the open session",
  "handoff.path.resume": "Reopened the earlier session and handed it over",
  "handoff.path.launch": "Started a new agent and handed it over",
  "handoff.queued": "Handed to the working agent \xB7 it reads it when it finishes what it's doing",
  "handoff.where": "{path} \xB7 {workspace} terminal",
  "handoff.session": "session {id}",
  "handoff.showTerminal": "Show terminal",
  "handoff.noSave": "Handed over \xB7 no need to save",
  "handoff.unrecorded": "Verdict couldn't keep your decisions for the next review, so findings you dismissed here can come back.",
  "handoff.failed": `{error, select, none {Couldn't hand it to the agent.} other {Couldn't hand it to the agent: {error}.}} To do it yourself, tell this workspace's agent: "Read the decisions with review_get_decisions and fix only the accepted findings."`,
  "handoff.retryInWorkspace": "Open the review workspace, then press it again.",
  "handoff.notFocused": "The review workspace ({workspace}) isn't open, so it can't go to the earlier session. Open the review workspace, then press it again.",
  "handoff.otherReview": "The file now holds another review, so nothing was sent or written to it. The decisions you sent were for the review before it.",
  "handoff.unreadable": "The review file couldn't be read right before sending, so nothing was sent",
  "handoff.notSubmitted": "Couldn't write the decisions into the review file{detail, select, undefined {} other { \u2014 {detail}}}",
  "handoff.notTyped": "Orca didn't take the text in the agent's terminal",
  "handoff.agentBusy": "The agent that wrote the review is waiting for an answer in its terminal, so it wasn't handed over",
  "handoff.agentBusyWait": "The agent that wrote the review is waiting for an answer in its terminal. It's handed over once that's answered",
  "handoff.noFile": `No ${REVIEW_EXT} file with this review's title and findings was found in the open workspaces`,
  "handoff.choose": "{n, plural, one {This review is in # file} other {This review is in # files}}. Choose the one this tab has open; Verdict reads and writes only that file",
  "handoff.olderTab": "This tab is from an older Verdict, so its request cannot be told apart from a new hand-off. Reload the tab, then send or ask again",
  "sync.changed": "The review file changed on disk.",
  "sync.reload": "Reload from disk",
  "sync.backup": "Your previous tab contents were kept at {path}.",
  "sync.readOnly": "Orca opened this review as read-only, so this was not saved.",
  "handoff.notThisFile": "The review file on disk is not the text this tab has open: it changed or moved since ({files}). Save the tab, or wait a moment, then try again",
  "handoff.rebind": "This tab lost track of its review file (Verdict restarted, or the file moved or was deleted). It is finding it again: try once more",
  "handoff.reopen": "This tab can no longer find its review file as it had it ({files}). Reopen the review file",
  "handoff.duplicate": "These decisions were already handed to the agent",
  "handoff.unsure": "Orca stopped waiting, but the hand-off may still be running. Check before sending again; it isn't sent twice.",
  "handoff.check": "Check",
  "handoff.stillGoing": "The decisions are in the review file; the agent hasn't picked them up yet. It shows here when it does.",
  "handoff.notLanded": "it never reached the review file. Your decisions are still in the tab; send it again",
  "handoff.recalled": "The tab closed during a hand-off. Your decisions are back, unsaved: send them again.",
  "handoff.nothingLeft": "Every decision in this hand-off was undone before the agent got it, so nothing was sent.",
  "handoff.notKept": "Your decisions couldn't be kept for the hand-off, so nothing was sent. They are still in this tab, unsaved: save the tab, then send again.",
  "handoff.unsentHint": "From a hand-off that didn't finish. Verdict can't put it back in the review: copy what you need, then discard it.",
  "handoff.sentChip": "Sent \xB7 {agent} working \xB7 {time}",
  "handoff.resend": "{n, plural, one {Resend # change} other {Resend # changes}}",
  "handoff.sent": "Sent",
  "handoff.again": "{n, plural, one {Ask again for # fix} other {Ask again for # fixes}}",
  "handoff.working": "{agent} is still working on these. Ask again once it stops.",
  "worker.noWorkspace": "Couldn't find the review's workspace in Orca",
  "worker.restarted": "Verdict's worker restarted and dropped this",
  "handoff.restarted": "Verdict's worker restarted while handing this over, so the agent may already have it. Check before sending again.",
  "handoff.unknown": "Verdict lost track of the hand-off before it was recorded, so the agent may already have your decisions. Look at its terminal before you send again.",
  // claude CLI problems (cursor, explanations, checks)
  "cli.notFound": "{agent, select, codex {codex} other {claude}} CLI not found ({where})",
  "cli.inCheckout": "{cli} is inside this workspace, so it is not run: set a CLI path outside it",
  "cli.signedOut": "{agent, select, codex {codex} other {claude}} CLI is not signed in",
  "cli.error": "{agent, select, codex {codex} other {claude}} CLI error: {error}",
  "cli.codexOld": "Verdict needs codex {min} or newer to explain and check (found: {version})",
  "cli.mcpList": "codex did not say which MCP servers it has, so it was not started: {error}",
  "cli.mcpChanged": "codex was stopped: its MCP servers changed, or could not be read again, as it started",
  "cli.tempFile": "Couldn't write to the temp folder: {error}",
  "cli.failing": "{agent, select, codex {codex} other {claude}} CLI keeps failing: {error}",
  // Header and layout
  "aria.changes": "Changes",
  "aria.walk": "Step-by-step explanation",
  "list.expand": "Expand the finding list",
  "list.collapse": "Collapse the finding list",
  "finish": "Finish review",
  "progress.decided": "{decided}/{total} decided",
  "progress.left": "{label} {n} left",
  "header.status": "Status: {status}",
  "reviewStatus.submitted": "Submitted",
  "reviewStatus.fixing": "Being fixed",
  "reviewStatus.done": "Done",
  "view.settings": "View settings",
  "focus.label": "Focus view",
  "focus.title": "Light up only where to look",
  "focus.on": "Focus view: On",
  "focus.off": "Focus view: Off",
  "forms.label": "Fold formatting changes",
  "forms.help": "Changed lines that differ only in white space, line breaks or quotes become one row. The row shows:",
  "forms.off": "Off",
  "forms.lines": "Line counts",
  "forms.code": "First line of code",
  "forms.row": "{n, plural, one {# line} other {# lines}} with only formatting changes",
  "forms.checking": "Checking {n, plural, one {# changed line} other {# changed lines}} for more than formatting\u2026",
  "forms.open": "Show these lines",
  "forms.only": "Only {what} changed",
  "forms.many": "{n, plural, one {# line} other {# lines}} \xB7 {why}",
  "forms.counts": "Removed lines: {del}, added lines: {add}",
  "forms.list": "{list}, {next}",
  "forms.tip": "Folded because the code does the same. Press to open.",
  "forms.tipSpaces": "Folded because only spaces and tabs at the start or end of lines changed. Press to open.",
  "forms.kind.indent": "indentation",
  "forms.kind.spaces": "spaces",
  "forms.kind.breaks": "line breaks",
  "forms.kind.commas": "commas",
  "forms.kind.semicolons": "semicolons",
  "forms.kind.quotes": "quotes",
  "forms.kind.parens": "parentheses",
  "forms.kind.more": "other formatting",
  "forms.file": "Only formatting changes",
  "diff.unified": "Unified",
  "diff.split": "Split",
  "meter.aria": "Decision progress",
  "narrow.folded": "The window is narrow, so the list is folded \xB7 \u2261 or {key.list} to open",
  "narrow.split": "Split view needs a wider window \xB7 \u2261 or {key.list} to fold the list \xB7 {key.layout} for unified",
  "diff.loading": "Loading the changes\u2026",
  "file.added": "New file",
  "file.untracked": "New file \xB7 not tracked by Git",
  "file.deleted": "Deleted file",
  "file.open": "\u2197 Open file",
  "file.openAria": "Open file: {path}",
  "file.differs": "On disk, {path} is another version than the one shown here. Press again to open it anyway.",
  "file.missing": "{path} is not on disk in this checkout, so it can't be opened.",
  "file.unread": "Press again to open {path} from disk: it couldn't be read here, so the two versions were not compared.",
  // Step-by-step explanation
  "step.claim": "Claim",
  "step.code": "Code",
  "step.path": "Path",
  "steps.aria": "Explanation steps",
  "check.failed": "Verification failed: {reason}",
  "check.noFile": "File not found",
  "check.missingAt": "{what} ({ref}:{path})",
  "check.noLines": "Line {range} missing (the file has {n})",
  "check.mismatch": "Line {line} differs from the quote",
  "check.unconfirmed": "Place not confirmed after the refresh",
  "walk.done": "You've seen the explanation. Now decide",
  "walk.where": "Step {at}/{n} \xB7 {place}",
  "walk.prev": "\u2190 Previous",
  "walk.close": "Close explanation",
  "walk.next": "Next \u2192",
  "walk.back": "Back to changes",
  "walk.unreadable": "// Can't read {ref}:{path}: {error}",
  "cited.several": "{n} files end with {path}. Showing:",
  "cited.partial": "{n, plural, one {# file ends} other {# files end}} with {path}. GitHub sent only part of its file list, so there may be more. Showing:",
  "cited.none": "No file at this commit ends with {path}",
  "cited.truncated": "GitHub sent only part of its file list, and no file in it ends with {path}",
  "cited.browse": "Browse files on GitHub",
  "walk.liveTag": "Instant explanation",
  "walk.liveTagTitle": "Made on the spot for your question. Not a step the agent wrote.",
  "symbols.definitions": "Definitions",
  "symbols.searching": "Looking for the definition",
  "symbols.usages": "Confirmed usages",
  "symbols.searchingUsages": "Looking for usages of {name}",
  "symbols.progress": "{done} of {files, plural, one {# file} other {# files}} searched",
  "symbols.done": "Search finished.",
  "symbols.more": "Stopped at the limit after {done} of {files, plural, one {# file} other {# files}}. There may be more.",
  "symbols.keepSearching": "Keep searching",
  "symbols.memory": "Stopped early: the search used all the memory it may use. There may be more.",
  "symbols.prOnly": "Only this PR's files were searched, because its commit isn't in a local clone.",
  "symbols.prLimit": "This PR's commit isn't in a local clone, so a search reads at most 80 files from GitHub, and it needed more. There may be more usages.",
  "symbols.unsure": "{n, plural, one {# more place with this name couldn't be checked.} other {# more places with this name couldn't be checked.}}",
  "symbols.library": "{name} is defined in {library}, outside this repository.",
  "symbols.unknown": "Couldn't determine where {name} is defined. Its type is missing or not known here.",
  "symbols.noType": "Couldn't determine the type of {name}.",
  "symbols.unknownLimit": "Couldn't determine where {name} is defined within the limit on files and memory.",
  "symbols.unknownPr": "Couldn't determine where {name} is defined: without a local clone of this PR's commit, a search reads at most 80 files from GitHub.",
  "symbols.none": "No definition found for '{name}'",
  "symbols.noUsages": "No usages found for '{name}'.",
  "symbols.noPreview": "This file couldn't be read.",
  "symbols.language": "{file}: this language isn't supported yet. Definitions and usages work in TypeScript and JavaScript.",
  "symbols.failed": "Couldn't search: {error}",
  "symbols.stopped": "Search stopped.",
  "symbols.back": "Back",
  "symbols.leave": "Back to the line you were on",
  "symbols.went": "Went to {place}",
  "symbols.pickName": "Click a name in the code first, then press F12",
  "history.title": "Line history",
  "history.count": "{n, plural, one {# commit} other {# commits}}",
  "history.reading": "Reading the history of these lines\u2026",
  "history.new": "{pr, select, yes {New here in this pull request} other {New here in this change}}: no history at this place before it.",
  "history.own": "{pr, select, yes {New in this pull request} other {New in this change}}. These are its own commits to these lines.",
  "history.none": "No commit found for these lines.",
  "history.noClone": "From GitHub: only the last commit of each line. Older history needs a local clone.",
  "history.shallow": "This clone is shallow. Older history needs a full clone.",
  "history.cut": "Stopped at the limit. There may be more.",
  "history.more": "Show older commits",
  "history.failed": "Couldn't read the history: {error}",
  "history.said": "{n, plural, one {# review comment} other {# review comments}} on these lines",
  "history.otherComments": "{n, plural, one {# review comment on this file isn't surely about these lines. It is} other {# review comments on this file aren't surely about these lines. They are}} in the pull request.",
  "history.commentsFailed": "Couldn't read the review comments: {error}",
  "history.diffReading": "Reading the diff\u2026",
  "history.noDiff": "GitHub gives no diff of these lines for this commit.",
  "history.diffFailed": "Couldn't read the diff: {error}",
  "history.openPr": "Open #{n} on GitHub",
  "history.copyHash": "Copy the commit hash",
  "history.open": "Open line history",
  "history.note": "Who last changed a line",
  "history.noteHelp": "At the end of the line you click: author, age and commit.",
  "history.pickLine": "Click a line in the code first, then press {key.lineHistory}",
  "history.file": "Open the whole file's diff",
  "history.older": "Older commit",
  "history.newer": "Newer commit",
  "history.place": "{at} of {of}",
  "history.noFile": "No file",
  "history.fileReading": "Reading the file\u2026",
  "history.fileFailed": "Couldn't read the file: {error}",
  "history.binary": "A binary file: there is no text to compare.",
  "history.large": "This file is over 1 MB, too large to show here.",
  "history.order": "Commits to go through",
  "history.order.line": "Changed this line",
  "history.order.file": "Changed this file",
  "history.still": "The line did not change here.",
  "history.noList": "Couldn't get this file's commits. Press \u201C{name}\u201D to try again. ({error})",
  "side.base": "Before",
  "side.head": "After",
  // Asking (an explanation on the spot, or a check run for you)
  "ask.button": "Ask",
  "ask.sayStep": "Ask about this step, or ask for a check",
  "ask.sayFinding": "Ask about this finding, or ask for a check",
  "ask.keys": "\u2318\u21B5 send \xB7 \u21B5 new line \xB7 empty \u21B5 for more detail \xB7 Esc to cancel",
  "ask.quoted": "Selected code",
  "ask.dropQuote": "Remove the quote",
  "ask.alsoAgent": "Also asked the agent",
  "ask.checking": "Checking",
  "choice.why": "Why it is a problem",
  "choice.path": "How it breaks",
  "choice.fix": "How to fix it",
  "answer.to": "Answer: \u201C{q}\u201D",
  "answer.more": "More detail",
  "answer.choice": "Answer: {choice}",
  "answer.check": "Check: \u201C{q}\u201D",
  "answer.step": "Step {n} \xB7 ",
  "diagram.source": "Show source",
  "diagram.picture": "Show diagram",
  "diagram.error": "Could not render diagram",
  "answer.follow": "Follow walkthrough",
  "answer.missing": "The answer was recorded but could not be shown.",
  "answer.steps": "{n, plural, one {# step} other {# steps}}",
  "answer.coming": "answer coming",
  "answer.partial": "Partial answer ({n, plural, one {# step} other {# steps}}) \xB7 {error}",
  "answer.earlier": "Earlier answers ({n})",
  "evidence.aria": "Evidence",
  "evidence.open": "Open in browser",
  "verdict.confirmed": "True",
  "verdict.refuted": "Not true",
  "verdict.unknown": "Couldn't tell",
  "live.failedCheck": "Couldn't check it: {error}. The agent has the request too.",
  "live.failedExplain": "Couldn't write the explanation: {error}. The agent has the request too.",
  "live.checkStart": "Starting the check\u2026",
  "live.explaining": "Writing the explanation\u2026",
  "live.timeout": "Timed out ({s}s)",
  "live.unfinished": "The answer didn't finish in time ({s}s)",
  "live.superseded": "Stopped for a new question",
  "live.stopped": "Stopped",
  "live.cancelled": "Cancelled",
  "live.noAnswer": "No usable answer",
  "live.noAnswerWhy": "No usable answer: {why}",
  "live.noVerdict": "Ended without a conclusion",
  "live.notStarted": "Couldn't start the check",
  "tool.webFetch": "Open {url}",
  "tool.webSearch": "Search: {q}",
  "tool.read": "Read {path}",
  "tool.grep": 'Find "{p}"',
  "tool.glob": "Find files {p}",
  "tool.bash": "Run: {cmd}",
  // The finding card
  "status.undecided": "\u25CB Undecided",
  "status.accepted": "\u2713 Accepted",
  "status.dismissed": "\u2715 Dismissed \xB7 {reason}",
  "status.submitted": " \xB7 handed over",
  "status.question": "? Waiting for the agent",
  "status.answered": "\u2022 New answer",
  "status.fix": "\u25D0 Fix commit {hash}",
  "status.fixUncommitted": "\u25D0 Fix (uncommitted)",
  "status.noChange": "\u25D0 No change needed",
  "statusbar.open": "Review \xB7 {progress}",
  "statusbar.openTitle": "{title}. Click: the next finding to decide",
  "finish.noReview": "No open review",
  "finish.openLatest": "Run \u201CVerdict: open latest review\u201D.",
  "finish.multipleReviews": "Several review tabs",
  "finish.useTab": "Select the review you want and use its Finish button.",
  "statusbar.none": "No review to open",
  "statusbar.noneHow": "Ask the agent in this workspace to review the branch into Verdict.",
  "again.offer": "Request another review",
  "again.offerHow": "The fixes are in: ask the agent session that wrote this review to review the branch again. The new round opens here and keeps your decisions.",
  "again.busy": "Agent is reviewing again",
  "again.busyHow": "The new round opens here once the agent writes it.",
  "again.notDone": "This round still has findings to decide or fix: finish it before asking for another review.",
  "notify.answered": "{n, plural, one {The agent answered} other {The agent answered # times}}",
  "notify.fixed": "{n, plural, one {The agent attached a fix} other {The agent attached # fixes}}",
  "notify.again": "The agent's new review round is ready",
  "notify.body": "{review} \xB7 {workspace}",
  "statusbar.noWorkspace": "Pick a workspace first",
  "statusbar.noWorkspaceHow": "Verdict opens the focused workspace's reviews. Choose a workspace in the sidebar, then click again.",
  "statusbar.converting": "Agent is moving the review into Verdict",
  "statusbar.convertingHow": "The {target} self-review went to an agent. The review opens here once it exists.",
  "statusbar.failed": "Couldn't open a review",
  "statusbar.importFailed": "Couldn't import the self-review",
  "statusbar.importFailedHow": "Click again to open the newest review instead. {error}",
  "statusbar.remote": "Remote workspace: not supported",
  "statusbar.noneFolder": "This is a folder, not a git worktree. A review an agent writes here still opens; the branch's pull request, 'Since you last looked' and diff refresh need a git workspace.",
  "workspace.remote": "{name} is on {host}. Verdict reads review files and runs git on this machine only, so it can't open or check reviews in a remote (SSH) workspace. Open a local worktree of the same branch instead.",
  "reason.false-positive": "False positive",
  "reason.intended": "Intended",
  "reason.out-of-scope": "Out of scope",
  "card.openAria": "Open {level} finding: {title}, {status}",
  "card.resize": "Resize finding card height",
  "card.aria": "{level} finding: {title}",
  "card.suggestion": "Suggested change ({n, plural, one {# line} other {# lines}})",
  "card.less": "Less",
  "card.more": "More",
  "card.fixCommit": "Fix commit {hash}",
  "card.fixUncommitted": "Uncommitted change \xB7 on {base}",
  "card.say": "Accept if the claim holds, dismiss if not. Deciding moves to the next finding.",
  "card.sayDecided": "To change it, pick again or press {key.undo} to undo.",
  "card.dismissSay": "{n, plural, one {Pick the reason by number.} other {Pick the reason for these # by number.}}",
  "aria.comments": "Comments",
  "aria.dismissReason": "Dismiss reason",
  "aria.decision": "Decision",
  "who.me": "Me",
  "who.meHanded": "Me \xB7 handed over",
  "who.agent": "Agent",
  "action.explain": "Step-by-step",
  "action.accept": "Accept",
  "action.dismiss": "Dismiss",
  "action.comment": "Comment",
  "action.cancel": "Cancel",
  "action.retry": "Try again",
  "action.close": "Close",
  "note.label": "Note",
  "note.export": " \xB7 for the PR export",
  "comment.placeholder": "Leave a question or a note. The agent answers questions and uses notes when fixing.",
  "comment.post": "Post",
  "comment.postTitle": "The agent reads it. The finding stays your turn",
  "comment.handOff": "Post and hand over",
  "comment.handOffTitle": "The finding becomes the agent's turn until it answers",
  "dismiss.noteAria": "Note for the dismiss reason (optional)",
  "dismiss.notePlaceholder": "Optional note. Pick a reason with 1/2/3 and it goes along",
  // Bottom bar and cost
  "keys.finding": "Finding",
  "keys.file": "File",
  "keys.select": "Select",
  "keys.expand": "Expand",
  "keys.explain": "Step-by-step",
  "keys.comment": "Comment",
  "keys.undo": "Undo",
  "key.nextFinding": "Next finding",
  "key.previousFinding": "Previous finding",
  "key.nextFile": "Next file",
  "key.previousFile": "Previous file",
  "key.nextNew": "Next new",
  "key.layout": "Unified / split",
  "key.fileLayout": "Unified / split, this file",
  "key.list": "Fold or open the list",
  "key.openFile": "Open file",
  "cursorSet.open": "Cursor details\u2026",
  "cursorSet.title": "Cursor details",
  "cursorSet.help": "Choose what the agent cursor helps with.",
  "cursorSet.asked": "When you select code or ask",
  "cursorSet.first": "On its own while you review",
  "cursorSet.ai": "Uses AI",
  "cursorSet.often": "Cursor guide in View settings decides how often these appear.",
  "cursorSet.guideOff": "Cursor guide is off in View settings: apart from answers, nothing here appears. Turn the guide on to get what you chose.",
  "cursorSet.notSaved": "Couldn\u2019t save the change, so the switch is back as it was. Try again.",
  "cursorSet.sample": "Raises retries from 3 to 5",
  "cursorSet.drag": "Explain what you select",
  "cursorSet.drag.about": "Drag over code to open an explanation beside it. The comment and ask buttons stay when this is off.",
  "cursorSet.names": "Usages and definition of a name",
  "cursorSet.names.about": "Double-click a name to mark where it is used; with \u201CExplain what you select\u201D off, it also points to the definition. Click a changed value to see it before and after.",
  "cursorSet.answers": "Show answers as they come",
  "cursorSet.answers.about": "Waits at the line you asked about, and opens the answer in a bubble when its card is off the screen.",
  "cursorSet.evidence": "Point to a finding\u2019s evidence",
  "cursorSet.evidence.about": "Tells you which way a finding\u2019s lines are when they are off the screen, and highlights them when you get there.",
  "cursorSet.summary": "One-line summary of a change",
  "cursorSet.summary.about": "Stay on changed code for a moment to see in one line what changed.",
  "cursorSet.next": "Where to look next",
  "cursorSet.next.about": "Tells you where to start, and where to go after a decision.",
  "cursorSet.use": "Last 30 days",
  "cursorSet.use.shown": "Shown",
  "cursorSet.use.followed": "Followed",
  "cursorSet.use.closed": "Closed",
  "cursorSet.use.passed": "Passed by",
  "cursorSet.use.took": "Following took {seconds} s on average.",
  "cursorSet.use.rest": "It is not known whether you followed the rest ({n}).",
  "cursorSet.use.keep": "Keep a usage record",
  "cursorSet.use.keep.about": "Keeps only counts and times, for 30 days, on this computer. No code, file names or text. Turning it off also deletes what was kept.",
  "keys.open": "Change shortcuts\u2026",
  "keys.title": "Shortcuts",
  "keys.help": "Select a key, then press the new one. It changes at once.",
  "keys.search": "Search actions or keys",
  "keys.noMatch": "No shortcut matches.",
  "keys.move": "Move",
  "keys.decide": "Decide",
  "keys.understand": "Understand",
  "keys.view": "View",
  "keys.press": "Press a key\u2026",
  "keys.hint": "Press the new key. Esc cancels.",
  "keys.refused": "{why} Esc cancels.",
  "keys.change": "Change the key for {action}, now {key}",
  "keys.changed": "Changed",
  "keys.reset": "Reset {action} to its default key",
  "keys.remove": "Remove the key for {action}",
  "keys.none": "No key",
  "keys.inUse": "{key} is used for {other}. Press another key.",
  "keys.fixed": "{key} always does the same thing in a review. Press another key.",
  "keys.unusable": "This key can't be used. Press a letter, a symbol or F1\u2013F24.",
  "keys.notSaved": "Couldn't save the key. Try again.",
  "keys.saved": "{action}: {key}",
  "keys.allReset": "All keys are back to their defaults.",
  "keys.orcaFirst": "Keys Orca uses first, such as {key}, can't be set here.",
  "keys.resetAll": "Reset all",
  "keys.resetConfirm": "Press again to reset {n, plural, one {# key} other {# keys}}",
  "keys.taken": "{action} has no key: {key} is used for {other}.",
  "keys.unread": "{action}: \u201C{text}\u201D in settings can't be used.{key, select, none {} other { {key} works for now.}}",
  "bar.status": "{selected, plural, =0 {} other {# selected \xB7 }}Decided {decided} \xB7 {left} left",
  "bar.starting": "Getting ready: {names}",
  "bar.starting.file": "review file",
  "cost.label": "Est. cost",
  "cost.estimate": "An estimate at API list prices, as the claude CLI reports them. On a subscription it isn't what you're billed.",
  "cost.aria": "Estimated cost breakdown",
  "cost.head": "Estimated cost {usd}",
  "cost.col.model": "Model",
  "cost.col.calls": "Calls",
  "cost.col.tokens": "Tokens",
  "cost.col.cache": "Cache",
  "cost.col.time": "Time",
  "cost.col.cost": "Cost",
  "cost.warm": "incl. {n, plural, one {# warm-up} other {# warm-ups}} {usd}",
  "cost.seconds": "{s}s",
  "cost.none": "No model calls yet.",
  "cost.where": "{estimate} It adds up per review file and stays on this device.",
  "source.cursor": "Cursor",
  "source.cursor\xB7pr": "Cursor \xB7 PR",
  "source.explain": "Explain",
  "source.investigate": "Check",
  "source.skills": "Review skills list",
  "source.other": "Other",
  "source.review": "Review agent",
  "source.fix": "Fix agent",
  // Finish
  "summary.handOff": "Hand to agent",
  "summary.accepted": "Accepted",
  "summary.dismissed": "Dismissed",
  "summary.comments": "Comments",
  "summary.undecided": "Undecided",
  "summary.unseen": "{n, plural, one {# file} other {# files}} not checked",
  "summary.suggested": "{n} with suggested changes",
  "summary.undecidedJump": "Go to first finding",
  "summary.showFiles": "{n, plural, one {Show # file} other {Show # files}}",
  "summary.nextUnchecked": "Next unchecked file",
  // The finding list
  "panel.widthAria": "List width",
  "panel.widthTitle": "Drag to resize",
  "panel.seenFiles": "Seen files {seen}/{total}",
  "panel.cleanOpen": "Open the files without findings",
  "panel.count": "to decide \xB7 {agent} waiting for the agent \xB7 {done} decided",
  "row.places": "Same cause, {n} places \xB7 {files}",
  "row.verify": "\u25D0 Check the fix",
  "row.answered": "\u2022 New answer",
  "row.waiting": "\u22EF Waiting for the agent",
  "sec.done": "{n} done",
  "sec.allDone": "\u2713 {level}: all {n} decided",
  "fold.decided": "Decided",
  "fold.drafts": "{n} to hand over",
  "fold.clean": "Files without findings",
  "clean.unseen": "{n} unseen",
  "clean.allSeen": "All seen",
  "clean.seen": "Seen",
  // The agent cursor
  "cursor.tag": "Agent",
  "cursor.basisHead": "Basis (quoted from the diff, not generated)",
  "cursor.detailKeys": "Esc close \xB7 Tab then Enter, or click the quote = its line",
  "cursor.quieter": "I'll keep quiet on this PR",
  "cursor.preparing": "Getting ready",
  "cursor.noCli": "claude CLI isn't available",
  "cursor.rulesOnly": "Cursor: basic guide only",
  "cursor.rulesOnlyTitle": "{reason}. The cursor gives only the basic guide.",
  "cursor.explaining": "Writing the explanation\u2026{what, select, none {} other { \xB7 {what}}}{n, plural, =0 {} =1 {} other { (try #)}}",
  "start.finding": "Start with this finding",
  "cursor.testGap": "{symbol}: no matching test change",
  "cursor.testGapReason": "Look for a test change that covers this code.",
  "start.title": "Where to start?",
  "start.keys": "Click = open \xB7 {n, plural, =1 {1} other {1\u2013#}} \xB7 Esc: don't show again",
  "selectionMarks.title": "Explains",
  "selectionMarks.label": "Explains: {mode}",
  "selectionMarks.tooltip": "Choose how to show explains on code you dragged ({key.marks})",
  "selectionMarks.count": "{n, plural, one {# explain} other {# explains}}",
  "selectionMarks.off": "Off",
  "selectionMarks.dot": "Dots",
  "selectionMarks.highlight": "Highlight",
  "selectionMarks.guide": "How explains look on code you dragged is here too ({key.marks}).",
  "selectionMarks.changed": "Code changed",
  "help.again": "Show the guide again",
  "level.label": "Cursor guide",
  "level.button": "Cursor guide: {level}",
  "level.title": "Cursor guide level: {level} ({key.guideLevel})",
  "level.off": "Off",
  "level.quiet": "Minimal",
  "level.normal": "Normal",
  "level.active": "Detailed",
  "level.help.off": "Hides the cursor",
  "level.help.quiet": "Only when the evidence is off screen, after a long pause, and at the end",
  "level.help.normal": "Also when a finding opens and after each decision",
  "level.help.active": "Also progress recaps and evidence highlights",
  "hint.btn.accept": "{key.accept} \xB7 Accept and go to the next finding",
  "hint.btn.dismiss": "{key.dismiss} \xB7 Dismiss (reason 1/2/3)",
  "hint.btn.ask": "{key.comment} \xB7 Comment (a question or a note)",
  "hint.btn.explain": "{key.explain} \xB7 Step-by-step",
  "hint.btn.more": "{key.ask} \xB7 Ask, or ask for a check",
  "hint.bar.send": "\u2318\u21B5 \xB7 Finish review",
  "cue.levelGuide": "The cursor guides often. Too busy? Pick Minimal or Off here in View settings ({key.guideLevel}).",
  "cue.evidence": "evidence",
  "cue.unsure": "Not sure? Press {key.comment} to leave a comment and ask",
  "cue.lines": "The evidence lines are here. {key.accept} if right, {key.dismiss} if not",
  "cue.allDone": "All decided. Press \u2318\u21B5 to finish the review",
  "cue.left": "{n} left",
  "cue.filesAway": "{arrow} {n, plural, one {# file} other {# files}} {edge, select, top {above} other {below}}",
  "cue.linesAway": "{arrow} {n, plural, one {# line} other {# lines}}",
  "cue.jump": "Enter to go there",
  "cue.retryFixed": "The retry count is fixed here",
  "cue.twoLines": "These two lines are the evidence",
  "cue.askC": "Not sure? Press {key.comment} to ask",
  "cue.uses": "{n, plural, one {# use} other {# uses}} in this diff",
  "cue.useOne": "One of {n} uses in this diff",
  "cue.flagged": "Finding is about this range",
  "color.title": "Cursor colour",
  "color.purple": "Purple",
  "color.blue": "Blue",
  "color.teal": "Teal",
  "color.green": "Green",
  "color.amber": "Amber",
  "color.orange": "Orange",
  "color.pink": "Pink",
  "color.accent": "Theme accent",
  "cue.usesDef": "{n, plural, one {# use} other {# uses}} \xB7 to the definition",
  "cue.value": "Was {was} \u2192 now {now}",
  "cue.keyValue": "{key}: was {was} \u2192 now {now}",
  "cue.findingHere": "Finding on these lines: {title}",
  "cue.ref": "Mentioned: {place}",
  "select.explanation": "Explain",
  "select.reading": "Reading\u2026",
  "select.explainAgain": "Explain again",
  "select.retry": "Retry",
  "select.trace": "Code history",
  "select.noHistory": "No history found",
  "select.askAgent": "Ask the agent",
  "select.noAnswer": "The explanation is unavailable.",
  "select.partial": "Only part of the selection was read.",
  "select.accepted": "Accepted",
  "select.dismissed": "Dismissed",
  "select.ask": "Ask about the selection",
  "select.askTitle": "Opens Ask with the selected text quoted ({key.ask})",
  "tut.1": "{n, plural, one {# finding} other {# findings}} to decide. I'll show them in order, most important first {step} \xB7 Esc to skip",
  "tut.drag": "Drag over code you wonder about, like this. The agent explains it right away {step} \xB7 Esc to skip",
  "tut.ask": "Want to know more? Press {key.ask} or the question mark icon beside the code to ask about it {step}",
  "tut.question": "Why is this code needed?",
  "tut.example": "An example question is in the box. Send it and the answer comes here. Only practicing? Esc closes it {step}",
  "tut.own": "Send it and the answer comes here {step}",
  "tut.2": "A finding is a claim about this line. Look at the code and decide if it holds {step}",
  "tut.3": "{key.accept} to accept if it holds, {key.dismiss} to dismiss if not. Try one now {step}",
  "tut.4": "Moved to the next finding. Pressed the wrong one? {key.undo} undoes it {step}",
  "tut.comment": "Not sure? {key.comment} opens a comment. 'Post and hand over' sends it to the agent, and the finding shows 'Waiting for the agent' until it answers {step}",
  "tut.focus": "To light up only where to look now, press {key.focusView} or turn it on here in View settings. {key.focusView} again turns it off {step}",
  "tut.5": "When everything is decided, finish the review here. {key.guide} shows the guide again {step}",
  "tut.pr.files": "Changed files. {key.nextFile}/{key.previousFile} moves between them; {key.viewed} or the Viewed box marks one viewed on GitHub {step} \xB7 Esc to skip",
  "tut.pr.plus": "Hover a line number for +, or drag down the gutter over several lines, to write a comment {step}",
  "tut.pr.threads": "The PR's comments, reviews and threads. Press a thread's place to see it in the code, and reply or resolve there {step}",
  "tut.pr.submit": "New comments wait here as pending. Submit them as one review: comment, approve or request changes {step}",
  "tut.pr.agent": "Open an agent session for this PR to ask about it or have it fixed {step}",
  "tut.pr.open": "\u2318\u2325G opens another pull request. {key.guide} shows the guide again {step}",
  "fix.fixed": "New fix",
  "fix.ok": "Fix OK",
  "fix.reopen": "Fix again",
  "fix.okDone": "Fix confirmed",
  "fix.reopenedDone": "Needs another fix",
  "fix.say": "Look at the agent's fix, then confirm it or ask for another fix.",
  "fix.noChange": "No change needed: {reason}",
  "fix.sayNoChange": "The agent changed nothing here. Confirm if you agree, or ask for a fix.",
  "fix.okToast": "Fix confirmed.",
  "fix.reopenToast": "It goes back to the agent with the next hand-off.",
  "delta.since": "Since you last looked",
  "delta.fixed": "{n, plural, one {# new fix} other {# new fixes}}",
  "delta.answered": "{n, plural, one {# new answer} other {# new answers}}",
  "delta.outside": "{n, plural, one {# changed line outside findings} other {# changed lines outside findings}}",
  "delta.next": "Next new ({n})",
  "delta.clear": "Mark all as seen",
  "delta.outsideAt": "Outside findings \xB7 {path}:{line} (+{adds} \u2212{dels})",
  "delta.outsideCut": "Outside findings \xB7 {path}:{line} \xB7 too large to show here",
  "checks.pass": "Checks passed",
  "checks.skipped": "Checks skipped",
  "checks.fail": "{n, plural, one {# check failed} other {# checks failed}}",
  "checks.pending": "Checks running",
  "checks.aria": "Project checks",
  "checks.agent": "Run by the fix agent \xB7 {time}",
  "checks.agentEarlier": "Run by the fix agent on an earlier commit \xB7 {time}",
  "checks.earlier": "Checks from before",
  "checks.github": "GitHub \xB7 PR of {head}",
  "checks.noGh": "GitHub checks aren't shown: gh wasn't found.",
  "checks.st.pass": "passed",
  "checks.st.fail": "failed",
  "checks.st.pending": "running",
  "checks.st.skipped": "skipped",
  "bulk.desc": "Fine to decide together",
  "bulk.descInfo": "Don't need fixing",
  "bulk.accept": "Accept all {n}",
  "bulk.dismiss": "Dismiss all {n}\u2026",
  "section.fix": "To fix",
  "section.decide": "Needs a decision",
  "section.note": "For reference",
  "section.together": "Might happen",
  "section.outside": "Seen outside the change",
  "outside.desc": "Listed, not decided",
  "part.background": "Background",
  "part.what": "What happens",
  "part.result": "Result",
  "part.fix": "To fix",
  "part.edit": "Exact edit \xB7 {place}",
  "basis.rule": "Rule",
  "basis.requirement": "Requirement",
  "basis.scenario": "Scenario",
  "basis.open": "Open the guide",
  "conf.plausible": "Unverified",
  "conf.plausibleTitle": "The reviewer did not verify this one",
  "agreed.badge": "also {who}",
  "agreed.title": "Also raised by {who}",
  "row.revisit": "Decide again",
  "revisit.line": "Decided before: {decision} at {commit}. This place changed since.",
  "revisit.similarHead": "Decided before",
  "revisit.similar": "You decided a similar finding here: \u201C{title}\u201D \u2014 {decision}. This may be another problem.",
  "revisit.dismissed": "dismissed ({reason})",
  "revisit.chose": "chose \u201C{choice}\u201D",
  "decide.say": "Pick one",
  "status.chosen": "\u2713 Chose: {choice}",
  "toast.chosen": "Chose: {choice} \xB7 {key.undo} to undo",
  "fix.serves": "For: {title}",
  "fix.reason": "Serves no finding: {reason}",
  "fix.unexplained": "Not explained",
  "cue.looseFix": "This change serves no finding",
  "head.whatItDoes": "What this change does",
  "head.verdict": "Verdict",
  "head.notChecked": "Not checked",
  "head.aria": "Review summary",
  // GitHub PR sync (src/github.ts errors cross from the worker as coded text)
  "welcome.title": "What would you like to review first?",
  "welcome.desc": "Open a GitHub pull request or ask an agent to review your changes.",
  "welcome.github": "View a GitHub PR",
  "welcome.ghDesc": "Open it directly in Verdict.",
  "welcome.agent": "Ask an agent to review",
  "welcome.agentDesc": "Review this branch\u2019s changes and see the result here.",
  "welcome.checking": "Checking\u2026",
  "welcome.ghReady": "GitHub CLI signed in",
  "welcome.recheck": "Check again",
  "welcome.ghAuth": "gh isn't signed in to GitHub. Run gh auth login in a terminal, then click \u201C{recheck}\u201D.",
  "welcome.ghMissing": "GitHub CLI (gh) isn't installed. Install it (brew install gh), run gh auth login, then click \u201C{recheck}\u201D.",
  "welcome.prInput": "PR URL or number",
  "welcome.open": "Open",
  "welcome.start": "Start review with {agent}",
  "welcome.target": "Branch {branch} \xB7 Changed files {count}",
  "welcome.noGit": "This workspace is outside a Git repository.",
  "welcome.noChanges": "This branch has no changes to review.",
  "welcome.working": "Review in progress\u2026",
  "welcome.openReview": "Open review",
  "welcome.keys": "Review shortcuts",
  "welcome.reopen": "Reopen from the command palette with {command}",
  "welcome.docs": "Read the guide",
  "gh.err.noGh": "GitHub CLI (gh) isn't installed. Install it (brew install gh), then run gh auth login.",
  "gh.err.auth": "gh isn't signed in to GitHub. Run gh auth login in a terminal, then refresh.",
  "gh.err.sso": "Your organization's SAML single sign-on blocks gh's token. Authorize it for the organization, then refresh: {url}",
  "gh.err.forbidden": "GitHub refused: {detail}",
  "gh.err.notFound": "Not found on GitHub, or gh's account can't see it: {detail}",
  "gh.err.rateLimited": "GitHub's rate limit is used up. Try again after {at}.",
  "gh.err.network": "Couldn't reach GitHub: {detail}",
  "gh.err.invalid": "GitHub refused the request: {detail}",
  "gh.err.graphql": "GitHub error: {detail}",
  "gh.err.stale": "The PR has new commits (head {detail}). Refresh before you write; your text is kept.",
  "gh.err.localAhead": "This review's diff isn't the PR head ({detail}). Refresh to continue on the PR head (push your own commits first); your text is kept.",
  "gh.err.unknownOutcome": "Not sure it reached GitHub ({detail}). Refresh to check before you send it again; your text is kept.",
  "gh.err.changed": "This changed on GitHub since it was shown here, so nothing was sent. The latest is shown now: check it, then try again. Your text is kept.",
  "gh.err.busy": "Still sending the previous request.",
  "gh.err.noPr": "This branch has no pull request on GitHub.",
  "gh.err.whichPr": "Verdict can't tell which pull request this branch belongs to: {detail}. {gone, select, none {} other {The one you picked, {gone}, is no longer this branch's. }}{full, select, none {} other {{full} has too many open pull requests from branches of this name to read them all. }}{shown, plural, =0 {} other {Showing the first # choices. }}Pick one, or open it by its URL.",
  "gh.err.account": "gh now uses the account {detail}, not the one this PR was read with, so nothing was sent. What you wrote stays with the earlier account: it is here again once gh uses that account.",
  "gh.err.oldDraft": "Your pending review was started on an older commit ({detail}), so its comments sit on that commit's lines and nothing was sent. Discard it (Submit review \u2192 Discard) or submit it on GitHub, then try again. Your text is kept.",
  "gh.err.draftCommit": "GitHub doesn't say which commit your pending review is on, so nothing was sent. Discard it (Submit review \u2192 Discard) or submit it on GitHub, then try again. Your text is kept.",
  "gh.err.draftLarge": "Your pending review has {detail} comments, more than Verdict can check in one read, so nothing was sent. Submit or discard it on GitHub. Your text is kept.",
  "gh.err.mergeChanged": "The merge conditions changed on GitHub since they were shown here, so nothing was merged. Refresh, check them, then try again.",
  "gh.err.mergePolicy": "Couldn't read the merge rules of {detail}, so no merge method is offered.",
  "gh.err.mergeBypass": "You may bypass the rules of {detail}, and a merge from here could skip one without saying so. Merge it on GitHub.",
  "gh.badUrl": "That isn't a pull request: use a PR URL, owner/repo#123, owner/repo 123 or 123.",
  "gh.noRepo": "This workspace has no GitHub repo gh can find: type owner/repo#123.",
  "file.renamedFrom": "from {path}",
  "moved.to": "Moved to {place}",
  "moved.from": "Moved from {place}",
  "moved.toFile": "Moved to another file",
  "moved.fromFile": "Moved from another file",
  "moved.toHere": "Moved to another place in this file",
  "moved.fromHere": "Moved from another place in this file",
  "moved.changed": "{changed} of {n} lines changed",
  "moved.same": "No lines changed",
  "moved.short": "{changed}/{n} changed",
  "moved.seeNew": "View new place",
  "moved.seeOld": "View old place",
  "screens.button": "Screens {n}",
  "screens.title": "Before and after pictures of the screens this file changes",
  "screens.views": "How to compare",
  "screens.view.side": "Side by side",
  "screens.view.swipe": "Swipe",
  "screens.view.changes": "Changes",
  "screens.before": "Before",
  "screens.after": "After",
  "screens.added": "New picture: there is no before.",
  "screens.deleted": "Deleted picture: there is no after.",
  "screens.areas": "{n, plural, one {# changed area} other {# changed areas}}",
  "screens.same": "No visible difference",
  "screens.same.frames": "First frame compared: the same",
  "screens.same.colours": "The same, small colour changes left out",
  "screens.same.both": "First frame compared: the same, small colour changes left out",
  "screens.uncompared": "Couldn't compare the pictures",
  "screens.split": "Line between before and after",
  "screens.previous": "Previous picture",
  "screens.next": "Next picture",
  "screens.reading": "Reading the pictures\u2026",
  "screens.failed": "Couldn't read the picture.",
  "screens.never": "This picture can't be shown here. Verdict shows PNG, JPEG, GIF and WebP of up to 5 MiB and 50 million pixels.",
  "make.button": "Make before/after pictures",
  "make.title": "Before and after pictures, made with the project's Storybook",
  "make.making": "Making pictures\u2026",
  "make.note": "This runs the pull request's code on this computer: its packages are installed and its Storybook is built, before and after the change, in temporary folders. It takes minutes; you can go on reviewing.",
  "make.reach.mac": "A sandbox keeps the code away from your other files, your sign-ins and other programs. While it installs packages it reaches the internet and your local network, and could send out the pull request's source code and packages copied from your checkout. Install scripts run only if the build fails without them. A process can stay afterwards, in the sandbox and without a network.",
  "make.reach.linux": "A sandbox keeps the code away from your other files and your sign-ins. While it installs packages it reaches the internet, your local network and servers on this computer, and could send out the pull request's source code and packages copied from your checkout. Install scripts run only if the build fails without them.",
  "make.run": "Run and make",
  "make.stop": "Stop",
  "make.meanwhile": "You can go on reviewing. This goes on when you leave the tab.",
  "make.made": "The pictures are there.",
  "make.none": "This run made no picture of this file: Storybook does not list its story, or the run reached its limit of 60 stories. Make it from here to take this file first.",
  "make.stopped": "Stopped. Nothing was kept.",
  "make.output": "What the project's tools printed",
  "make.unstable": "Not stable",
  "make.unstableTitle": "Two pictures of the same commit came out different, so what differs here may not come from the change.",
  "make.step.files": "Writing both commits to work folders",
  "make.step.install": "Installing packages",
  "make.step.scripts": "Running the packages' install scripts",
  "make.step.build": "Building Storybook",
  "make.step.pictures": "Taking pictures",
  "make.lacks.sandbox": "Making pictures needs a sandbox for the pull request's code: macOS, or Linux with bubblewrap (bwrap) installed. Then open the review again.",
  "make.lacks.browser": "Making pictures needs Chrome, Edge, Brave or Chromium on this computer. Then open the review again.",
  "make.lacks.node": "Making pictures needs Node.js on this computer. Then open the review again.",
  "make.failed.busy": "Other pictures are being made. Try again when they are done.",
  "make.failed.browser": "The browser ended or did not answer.",
  "make.failed.node": "Node.js was not found on this computer.",
  "make.failed.files": "The two commits could not be written to work folders.",
  "make.failed.lock": "The project has no lockfile, so its packages can't be installed as it means them.",
  "make.failed.tool": "Bun can't be used yet: Verdict knows npm, Yarn and pnpm.",
  "make.failed.corepack": "Yarn and pnpm need Corepack here. Install it (`npm install -g corepack`) and try again.",
  "make.failed.install": "The packages could not be installed. A private registry can't be used, as the code gets none of your sign-ins. Packages of a checkout with the same lockfile are used instead, if they were installed after that lockfile last changed.",
  "make.failed.scripts": "The build failed without the packages' install scripts. Run it to try with them.",
  "make.failed.build": "Storybook could not be built.",
  "make.failed.refused": "The build tried something the sandbox does not allow, such as the network or files outside its work folder.",
  "make.failed.storybook": "The project has no Storybook 7 or newer.",
  "make.failed.stories": "Storybook was built, but has none of these stories.",
  "make.failed.time": "It took more than 20 minutes and was ended.",
  "make.failed.memory": "It used more than 4 GB of memory and was ended.",
  "make.failed.other": "The pictures could not be made.",
  "file.note.binary": "Binary file: no lines to show or comment on.",
  "file.note.missing": "This file's diff isn't here: GitHub sent no patch for it, or the PR is too big for one review file. Open it on GitHub.",
  "file.note.renamed": "Renamed without changes.",
  "file.note.rebuilt": "rebuilt diff",
  "file.note.rebuiltTitle": "GitHub sent no patch; this diff was rebuilt from the base and head files. GitHub may refuse comments on lines outside its own diff.",
  "gh.loading": "GitHub: loading the PR\u2026",
  "gh.failed": "GitHub: not connected",
  "gh.cachedReadFailed": "Could not refresh this pull request. The information shown may be out of date.",
  "gh.readFailed": "Could not load pull request information.",
  "gh.retry": "Try again",
  "gh.refresh": "Refresh from GitHub",
  "gh.changePr": "Change PR",
  "gh.changePrTitle": "Pick another pull request this branch belongs to",
  "gh.pickPr": "Pick the pull request this review goes with:",
  "gh.onlyPr": "No other pull request fits this branch.",
  "gh.openInBrowser": "Open PR #{n} in the browser",
  "gh.sending": "Sending to GitHub\u2026",
  "gh.reconciled": "The connection dropped, but GitHub shows it went through.",
  "gh.pr.open": "Open",
  "gh.pr.draft": "Draft",
  "gh.pr.closed": "Closed",
  "gh.pr.merged": "Merged",
  "gh.decision.APPROVED": "Approved",
  "gh.decision.CHANGES_REQUESTED": "Changes requested",
  "gh.decision.REVIEW_REQUIRED": "Review required",
  "gh.pendingSubmit": "{n} pending \xB7 Submit review",
  "gh.capped": "GitHub lists at most 3,000 files: showing {shown} of {total}. The rest are not in this review.",
  "gh.headMoved": "The PR has new commits (head {head}; this review shows {mine}), so line comments are blocked. Refresh to continue on the new diff with your decisions and text kept.",
  "gh.rebuild": "Refresh",
  "gh.headDiffers": "This review's diff isn't the PR head on GitHub (new commits on the PR, the local branch is behind, or the agent wrote this diff itself), so line comments are blocked. Refresh to continue on the PR head with your decisions and text kept.",
  "gh.unpushed": "{n, plural, one {The local branch has a commit} other {The local branch has # commits}} GitHub doesn't have, so this review shows code the PR doesn't. Push, then refresh. Line comments are blocked until then.",
  "gh.refreshed": "Now on the PR head. {n, plural, one {One file changed; its Viewed mark was cleared} other {# files changed; their Viewed marks were cleared}}: {list}",
  "gh.refreshedSame": "Now on the PR head. No file's diff changed.",
  "gh.refreshRaced": "The review's diff kept changing while it refreshed (an agent or another tab is writing it). Refresh again once that is done.",
  "gh.diffMoved": "The review's diff changed while this was being checked, so nothing was sent. Your text is kept: check where it sits now, then send it again.",
  "gh.prLoading": "This review's pull request is still loading, so nothing was sent. Your text is kept: send it again once it is here.",
  "gh.linesUnread": "This file's lines aren't here yet, so nothing was sent. Your text keeps its place: refresh, or copy it into a file comment.",
  "gh.refreshedApart": "Some findings point at lines the new diff no longer shows, so the new head opened as its own review; this one stays as it was.",
  "gh.refreshedBig": "With the lines that findings, notes and open boxes are on, the new diff is more than a review file takes (8 MiB), so it was not swapped in. This review stays as it was.",
  "gh.notReady": "GitHub isn't loaded yet.",
  "gh.conversation": "Conversation",
  "gh.noConversation": "No comments or threads yet",
  "gh.kind.comment": "Comment",
  "gh.kind.thread": "Thread",
  "gh.review.APPROVED": "Approved",
  "gh.review.CHANGES_REQUESTED": "Changes requested",
  "gh.review.COMMENTED": "Commented",
  "gh.review.DISMISSED": "Dismissed",
  "gh.replies": "{n, plural, one {# reply} other {# replies}}",
  "gh.hidden": "Hidden on GitHub ({reason})",
  "gh.toCode": "Show in the code",
  "gh.toCodeNow": "Written on earlier code. Goes to the same line as it is now.",
  "gh.toFile": "Line not found for certain: opens the file only",
  "gh.moreCode": "Show more code",
  "gh.lessCode": "Show less code",
  "gh.codeLines": "{n, plural, one {# line of code} other {# lines of code}}",
  "gh.wide": "Open wide",
  "gh.wideHere": "Open on the right",
  "gh.backToCode": "Back to the code",
  "gh.unread.comments": "Could not read the general comments.",
  "gh.unread.reviews": "Could not read the review summaries.",
  "gh.unread.slow": "GitHub is still sending them. The rest is shown meanwhile; try again in a moment.",
  "gh.state.unresolved": "Unresolved",
  "gh.state.outdated": "Outdated",
  "gh.state.resolved": "Resolved",
  "gh.resolvedReadOnly": "Open the PR in a worktree to reply or reopen this thread.",
  "gh.apart.unanchored": "No current line",
  "gh.apart.headDiffers": "Other version",
  "gh.apart.noFile": "File not in this review",
  "gh.originalHunk": "The code this thread was written on",
  "gh.threadAria": "GitHub thread on {where}, {state}",
  "gh.left": "old",
  "gh.ghost": "deleted user",
  "gh.authorBadge": "Author",
  "gh.pendingBadge": "Pending",
  "gh.edit": "Edit",
  "gh.delete": "Delete",
  "gh.save": "Save",
  "gh.editPlaceholder": "Edit the comment (Markdown)",
  "gh.expand": "Show",
  "gh.fold": "Hide",
  "gh.resolve": "Resolve",
  "gh.unresolve": "Unresolve",
  "gh.reply": "Reply",
  "gh.replyNow": "Reply (posts now)",
  "gh.replyPending": "Reply (added to your pending review)",
  "gh.replyKept": "Reply: your text is kept here",
  "gh.replyNowHint": "Posts right away; everyone on the PR sees it.",
  "gh.replyPendingHint": "Goes into your pending review; others see it when you submit.",
  "gh.replySuggested": "Suggested reply: {text} In the empty reply box, press Tab to use it or Esc to hide it.",
  "gh.replyUse": "Use the suggested reply (Tab)",
  "gh.comment": "Comment",
  "gh.commentTitle": "Comment on the selected lines (added to your pending review)",
  "gh.crossHunk": "A comment can't span two hunks",
  "gh.notInDiff": "That line isn't in GitHub's diff: it becomes a file comment.",
  "gh.newComment": "New comment \xB7 {where}",
  "gh.composeAria": "New GitHub comment on {where}",
  "gh.composePlaceholder": "Write a comment (Markdown). Nothing posts until you submit the review.",
  "gh.pendingHint": "Added to your pending review: only you see it until you submit.",
  "gh.commentOnLine": "Comment on line {from}",
  "gh.commentOnLines": "Comment on lines {from} to {to}",
  "gh.askOnLine": "Ask about line {from}",
  "gh.askOnLines": "Ask about lines {from} to {to}",
  "gh.askPlaceholder": "Ask the agent about these lines",
  "gh.askHint": "The agent answers about these lines.",
  "gh.singleHint": "Add single comment posts now; Start a review keeps it pending until you submit.",
  "gh.addSingle": "Add single comment",
  "gh.startReview": "Start a review",
  "gh.addReviewComment": "Add review comment",
  "gh.fileComment": "file",
  "gh.commentFile": "Comment on the whole file",
  "gh.askFile": "Ask about the whole file",
  "gh.askOnFile": "Ask about the whole file {path}",
  "gh.askFilePlaceholder": "Ask the agent about this file",
  "gh.askFileHint": "The answer shows here.",
  "gh.lostText": "Unsent text",
  "gh.lostThread": "Deleted comment or thread",
  "gh.lostTextHint": "Its place is no longer in the pull request. Copy what you need, then discard it.",
  "storage.full": "Verdict's storage on this machine is full, and the reviews in it are all in use. Reading place, seen files and costs are not saved until one goes unused for a day.",
  "draft.failed": "Could not save this draft on this machine. {detail}",
  "draft.tooLong": "This draft is too long to store. Copy the text before leaving the tab.",
  "box.unknownHint": "Send result unknown. This text stays here until the saved question appears.",
  "box.lostHint": "It has no place in this review any more. Copy what you need, then discard it.",
  "box.otherHint": "Written in another review. It goes back there when that review is open. Copy what you need, or discard it.",
  "box.noteHint": "A dismiss note for other findings than the ones picked now. It comes back when you dismiss exactly those.",
  "box.keysHeld": "The box you were typing in is not here any more. Press Esc or click to use the keys.",
  "gh.lostTextDiscard": "Discard text",
  "gh.away": "{n, plural, one {# unsent draft} other {# unsent drafts}}",
  "gh.awayAccount": "account {account}",
  "gh.copy": "Copy",
  "gh.copied": "Copied.",
  "gh.viewed": "Viewed",
  "gh.viewedTitle": "Mark as viewed on GitHub",
  "gh.dismissed": "Changed since viewed",
  "gh.dismissedTitle": "You marked this viewed, then it changed: look again.",
  "gh.toPr": "As PR comment",
  "gh.toPrTitle": "Opens a GitHub comment with this finding's text for you to edit; it goes into your pending review only when you add it.",
  "gh.suggestion": "Suggested change",
  "gh.submitTitle": "Submit review",
  "gh.submitPending": "{n, plural, one {# pending comment is} other {# pending comments are}} published with it.",
  "gh.submitNoPending": "No pending comments: only the summary below is posted.",
  "gh.submitUnsent": "{n, plural, one {# unsent comment is} other {# unsent comments are}} not part of this review.",
  "gh.submitUnsentShow": "View comment",
  "gh.submitPlaceholder": "Summary (optional for Comment; Markdown)",
  "gh.event.COMMENT": "Comment",
  "gh.event.APPROVE": "Approve",
  "gh.event.REQUEST_CHANGES": "Request changes",
  "gh.eventDesc.COMMENT": "Feedback without approving.",
  "gh.eventDesc.APPROVE": "Approve merging these changes.",
  "gh.eventDesc.REQUEST_CHANGES": "Feedback that must be addressed before merging.",
  "gh.submit": "Submit review",
  "gh.merge.MERGE": "Create merge commit",
  "gh.merge.SQUASH": "Squash and merge",
  "gh.merge.REBASE": "Rebase and merge",
  "gh.merge.title.MERGE": "Merge #{n} with a merge commit?",
  "gh.merge.title.SQUASH": "Squash and merge #{n}?",
  "gh.merge.title.REBASE": "Rebase and merge #{n}?",
  "gh.merge.choose": "Choose how to merge",
  "gh.merge.queue": "Add to the merge queue on GitHub",
  "gh.merge.queued": "In the merge queue",
  "gh.merge.none": "The rules of this branch allow no merge method.",
  "gh.merge.why.conflicts": "Conflicts with the base branch",
  "gh.merge.why.changes": "Changes requested",
  "gh.merge.why.approvals": "Approvals missing",
  "gh.merge.why.failed": "{n, plural, one {# required check failed} other {# required checks failed}}",
  "gh.merge.why.running": "{n, plural, one {# required check not finished} other {# required checks not finished}}",
  "gh.merge.why.threads": "{n, plural, one {# unresolved conversation} other {# unresolved conversations}}",
  "gh.merge.why.behind": "Behind the base branch",
  "gh.merge.why.checking": "Checking whether it can be merged",
  "gh.merge.why.blocked": "Blocked by a GitHub rule",
  "gh.merge.why.moved": "The review isn't on the PR's latest commit: refresh",
  "gh.merge.why.method": "This method is no longer allowed. Cancel and choose again.",
  "gh.merge.why.changed": "The merge conditions changed after this opened. Cancel and check them again.",
  "gh.merge.why.unknown": "The merge was sent, but its outcome isn't known yet. Still checking GitHub.",
  "gh.merge.over": "GitHub still shows this PR open, so it wasn't merged as far as Verdict can see. You can merge it again.",
  "gh.merge.unapproved": "No approval yet from someone with write access",
  "gh.merge.older": "Commits were added after the approval.",
  "gh.merge.checks": "{n, plural, =0 {No checks passed} one {# check passed} other {# checks passed}}",
  "gh.merge.running": "{n} still running",
  "gh.merge.approvals": "{n, plural, one {# approval} other {# approvals}}",
  "gh.merge.noConflicts": "No conflicts",
  "gh.merge.optional": "Optional checks failed: {names}",
  "gh.merge.pending": "{n, plural, one {# pending comment isn't submitted. Merging doesn't publish it.} other {# pending comments aren't submitted. Merging doesn't publish them.}}",
  "gh.discard": "Discard pending review",
  "gh.discardConfirm": "Press again to delete {n} pending comments",
  "gh.openTitle": "Open a pull request",
  "gh.openDesc": "Paste a PR URL, or type owner/repo#123, owner/repo 123, or just 123 for this workspace's repo.",
  "gh.local.open": "Open as local worktree",
  "gh.local.remote": "View without checkout",
  "gh.local.noProject": "No Orca project has {repo} as a remote, so it can't open as a local worktree. You can view it without checkout.",
  "gh.local.pick": "Several Orca projects have {repo} as a remote. Pick one.",
  "gh.local.project": "Project",
  "gh.local.existing": "Workspace {name} is already on this PR's branch; it opens there.",
  "gh.local.forkPush": "A fork's PR: pushes go to the author's fork branch (they allow maintainer edits).",
  "gh.local.forkNoPush": "A fork's PR and the author does not allow maintainer edits: your pushes will not reach the PR.",
  "ask.changeTitle": "Apply this to the PR?",
  "ask.changeAwaiting": "Waiting for your approval",
  "ask.changeNew": "Create a worktree for {agent}",
  "ask.changePush": "Commit and push to {branch} in {repo}",
  "ask.changeCommit": "Commit locally",
  "ask.changeApprovePush": "Approve and push",
  "ask.changeApprove": "Approve and start edits",
  "ask.changeSending": "Sending the request to {agent}\u2026",
  "ask.changeWorking": "Working on the request",
  "ask.changeCancelled": "Change request cancelled",
  "ask.changeHead": "The PR changed. Refresh the review and ask again.",
  "ask.changeDone.fetch": "PR head fetched",
  "ask.changeDone.create": "Workspace created",
  "ask.changeDone.checkout": "PR branch checked out",
  "ask.changeDone.send": "Request sent",
  "ask.changeLocalOnly": "Push access could not be confirmed. Changes will stay local.",
  "ask.changeExisting": "A new {agent} session works in workspace {name}",
  "ask.changeBusy": "{agent} is working in this workspace. You can approve once it finishes.",
  "ask.changeBehind": "Workspace {workspace} is behind the PR. Bring it up to the PR's latest commit, then try again.",
  "ask.changeAhead": "The push also includes the local commits in this workspace ({n}):",
  "ask.changeDirty": "This workspace has uncommitted changes. The agent is told to leave them out.",
  "ask.changeExpired": "This proposal can no longer be approved. Ask again.",
  "ask.changeAgain": "Something changed before the approval, so nothing was sent. Check the request below and approve it again.",
  "ask.changeNotSaved": "This could not be saved. Nothing was sent to the agent. Try again.",
  "gh.local.step.fetch": "Fetching the PR head\u2026",
  "gh.local.step.create": "Creating the workspace (setup runs)\u2026",
  "gh.local.step.checkout": "Checking out the PR branch\u2026",
  "gh.local.step.open": "Opening the review\u2026",
  "gh.local.done": "Opened the review in the local worktree.",
  "gh.local.lost": "The new workspace could not be found.",
  "gh.local.looking": "Looking up the PR\u2026",
  "gh.openUrlAria": "Pull request URL",
  "gh.opening": "Reading the PR from GitHub\u2026",
  "gh.opened": "Opened in a new tab.",
  "tabs.aria": "List",
  "behavior.title": "Changed behavior",
  "behavior.ask": "Ask the agent about this change",
  "tabs.findings": "Findings {n}",
  "tabs.files": "Files {n}",
  "tabs.conversation": "Conversation {n}",
  "order.title": "Review order",
  "order.collapse": "Collapse map",
  "order.expand": "Expand map",
  "order.current": "Current",
  "order.viewed": "Viewed",
  "order.more": "+{n} more",
  "order.startTitle": "Where to start",
  "order.intro": "Open the map to see how changed files connect.",
  "order.show": "Show me the map",
  "order.start": "Start with file 1",
  "order.later": "Later",
  "order.first": "Look first",
  "order.types": "Types and API",
  "order.typesReason": "Read the contracts that shape the change.",
  "order.core": "Core logic",
  "order.coreReason": "Read how the behavior changes.",
  "order.callers": "Callers",
  "order.callersReason": "See where the new behavior is used.",
  "order.tests": "Tests",
  "order.testsReason": "Check which cases the change covers.",
  "order.skim": "Safe to skim",
  "order.skimReason": "Skim generated files, lockfiles, mocks, stories, images, renames and import changes.",
  "files.viewedAria": "Viewed on GitHub: {path} ({key.viewed})",
  "files.threads": "{n, plural, one {# open thread} other {# open threads}}",
  "agent.choose": "Choose an agent and model",
  "agent.openChoice": "Open {agent}",
  "agent.opening": "Opening {agent}\u2026",
  "agent.searchChoice": "Search agents and models",
  "agent.modelDefault": "Default",
  "agent.effort": "Effort",
  "agent.loadingList": "Loading agents\u2026",
  "agent.loadingModels": "Loading models\u2026",
  "agent.modelsMissing": "Could not read models for this agent.",
  "agent.listMissing": "Could not read the installed agents list.",
  "agent.choiceNext": "Applies to the next new agent.",
  "agent.toolsSettings": "Enable Verdict for this agent in Orca Settings \u2192 MCP servers. Otherwise, answers stay in the terminal.",
  "agent.toolsTerminal": "Answers stay in the terminal.",
  "agent.noChoiceMatches": "No matching agents or models.",
  "agent.choiceUnavailable": "{agent} could not be opened. Choose an installed agent.{detail}",
  "agent.openFailed": "{agent} could not be opened: {error}",
  "agent.defaultUnknown": "Could not read which agent Orca opens by default ({reason}), so nothing was opened. Try again, or choose an agent in the review header or in Verdict's settings.",
  "agent.modelUnavailable": "{agent} could not use {model}. Choose another model.",
  "agent.launchUnconfirmed": "{agent} may not have opened. Check its terminal before trying again.",
  "agent.open": "Open agent",
  "agent.openTitle": "Starts an agent session in {workspace} for this review (or focuses the one running there). Questions then go to it.",
  "agent.chip": "{agent} \xB7 {state}",
  "agent.chipTitle": "The agent session in {workspace} that gets your questions. Press to show its terminal.",
  "agent.state.working": "working",
  "agent.state.blocked": "needs you",
  "agent.state.waiting": "needs you",
  "agent.state.done": "ready",
  "agent.noWorkspace": "{remote, select, none {No Orca workspace has this PR of {repo} checked out. Add one (or open its folder) to ask an agent about this PR.} other {{repo} is checked out only in {remote}, a remote (SSH) workspace. Verdict runs agents and git on this machine only: add a local workspace of {repo} to ask an agent about this PR.}}",
  "agent.blocked": "{agent} needs your input",
  "agent.blockedHow": "It's waiting for an answer in its terminal. Click Verdict in the status bar to go there.",
  "agent.blockedAsk": "{agent} is waiting for an answer in its terminal, so this wasn't sent. Its terminal is open now: answer it, then ask again.",
  "agent.stopped": "{agent} stopped without writing the review",
  "agent.exited": "{agent} exited without writing the review",
  "agent.timeout": "No review from {agent} after 30 minutes",
  "agent.stoppedHow": "{tail, select, none {Click Verdict in the status bar to open its terminal and see why, then ask again.} other {Its last lines: \u201C{tail}\u201D. Click Verdict in the status bar to open its terminal, then ask again.}}",
  "agent.gaveUp": "{what}. {how}",
  "agent.questionNoSession": "The agent session is unavailable. Open or start an agent from the review header, then ask again.",
  "agent.notKept": "Verdict couldn't keep this question safe while Orca shows the agent, so it wasn't sent. Select fewer lines or close some question cards, then ask again.",
  "agent.notShown": "Orca didn't show {workspace}, where the agent runs, so your question wasn't sent. Ask again.",
  "agent.askUnknown": "Verdict lost track of this question, so the agent may already have it. Look at its terminal before you ask again.",
  "agent.findingGone": "This finding is no longer in the review file, so the question wasn't sent. Reopen the review and ask again.",
  "statusbar.more": "{text} \xB7 {n} more",
  "skills.fail.lastLines": "Its last lines: \u201C{tail}\u201D.",
  "skills.refreshing": "Refreshing\u2026",
  "skills.opensAgent": "Runs in a new agent session",
  "skills.typed": "/ typed",
  "skills.typedTitle": "Runs as if you typed /name in the session (the agent cannot start it)",
  "skills.fail.gone": "The agent's terminal closed",
  "skills.fail.notStarted": "The agent did not start the skill within a minute",
  "skills.fail.noDone": "The agent finished without review_skill_done: check its terminal (a skill may refuse to run, for example on uncommitted changes)",
  "skills.fail.timeout": "No result within two hours",
  "skills.fail.lost": "Verdict lost track of what it sent for this run: run it again",
  "skills.button": "Review skills",
  "skills.title": "Run review skills of the agent session on this review",
  "skills.aria": "Review skills",
  "skills.loading": "Getting the list\u2026",
  "skills.refresh": "Refresh",
  "skills.empty": "This session reported no review skills",
  "skills.run": "Run ({n})",
  "skills.importing": "Importing {name} findings",
  "skills.importFailed": "Import failed: {reason}",
  "skills.waitFocus": "Goes on once you open the {workspace} workspace",
  "skills.running": "Skills are still running",
  "skills.otherReview": "The tab shows another review or file now, so the skills were not sent",
  "skills.mcpHelp": "If {server} is missing, enable it for this agent and workspace in Orca\u2019s MCP Servers settings. Start a fresh terminal here, check /mcp in Claude Code, and click Refresh.",
  "skills.noSession": "No agent session is open. Open the agent first and it sends its skill list.",
  "skills.sent": "Sent {name} to {agent}",
  "skills.noReviewMd": "No REVIEW.md yet",
  "skills.noReviewMdWhy": "It says what to read first and what is safe to skim. An agent reads the repository, its past PRs and your own reviews in a new worktree and writes a draft. This uses your agent\u2019s tokens.",
  "skills.draftReviewMd": "Draft REVIEW.md",
  "skills.addTitle": "Add to REVIEW.md",
  "skills.addWhy": "In a new worktree, an agent reads your reviews on GitHub and in Verdict and suggests a sentence for each remark you made in at least three PRs, if it finds any. This uses your agent\u2019s tokens.",
  "skills.addReviewMd": "Suggest additions from my reviews",
  "skills.addNone": "The agent stopped without suggesting additions",
  "skills.addNoFile": "The repository\u2019s default branch has no REVIEW.md, so no agent was started.",
  "skills.draftAway": "Don\u2019t suggest a REVIEW.md in this repository again",
  "skills.draftStarted": "An agent is working on REVIEW.md in the new worktree {workspace}",
  "skills.draftLeft": "{error} The worktree {workspace} made for the draft is still there.",
  "skills.draftStarting": "The agent may still be starting. Check its terminal, or try again in a minute.",
  "skills.draftExists": "The repository\u2019s default branch already has a REVIEW.md, so no agent was started.",
  "skills.draftNoProject": "Orca has no local project of this repository, so there is nowhere to draft it.",
  "skills.draftWriting": "An agent is working on REVIEW.md",
  "skills.draftReady": "The proposal for REVIEW.md is ready",
  "skills.viewDraft": "View proposal",
  "skills.draftStopped": "The agent stopped without writing REVIEW.md",
  "skills.draftGone": "The draft is no longer there.",
  "skills.cancel": "Cancel the rest",
  "skills.chipsAria": "Review skill runs",
  "skills.chipTitle": "{name} \xB7 {status} \xB7 press to show only its findings",
  "skills.status.queued": "Queued",
  "skills.status.running": "Running",
  "skills.status.done": "Done",
  "skills.status.none": "No findings",
  "skills.status.failed": "Failed",
  "skills.status.cancelled": "Cancelled",
  "git.noPath": "{path} is not in {ref}",
  "git.notFile": "Cannot read {path} as a file",
  "agent.ask": "Ask",
  "agent.askTitle": "Ask the agent session about this thread",
  "agent.askPlaceholder": "Your question (the thread and its code go with it)",
  "agent.askHint": "Goes to {agent}; it answers in its terminal.",
  "agent.askHintNone": "Starts an agent in this PR's workspace, or uses the one running there.",
  "agent.send": "Send",
  "agent.sentCard": "Sent to {agent}. Its answer comes into this finding's thread.",
  "agent.sentTerminal": "Sent to {agent}. It answers in its terminal: press the agent button to read it.",
  "ask.waitingReply": "Waiting for a reply",
  "ask.waiting": "The agent is answering\u2026 ",
  "ask.late": `No answer here yet. If its session has no ${MCP_NAME} MCP tools, the answer is in its terminal.`,
  "ask.lateRestart": "No answer here yet. This session may have started before Verdict had the tool that answers here (review_reply): its answer is then in the terminal, and a restarted session answers here.",
  "ask.aboutThread": "Question about this thread",
  "ask.toSession": "View in session",
  "ask.more": "Ask a follow-up (this thread goes with it)",
  "ask.followUp": "Ask a follow-up",
  "ask.cardAria": "Question about the selected lines",
  "agent.explainFinding": "Explain this finding.",
  "prs.title": "Pull requests",
  "prs.requested": "Review requested",
  "prs.requestedHint": "PRs waiting for a review from you or your team",
  "prs.mine": "Mine",
  "prs.mineHint": "PRs you opened",
  "prs.unapproved": "Not approved yet",
  "prs.unapprovedHint": "Other people's PRs, not drafts, not approved",
  "prs.wip": "Hide work in progress",
  "prs.wipHint": "Hides PRs labelled {labels}",
  "prs.filters": "Filters",
  "prs.filterOn": "On",
  "prs.filterOff": "Off",
  "prs.showAny": "PRs to show \xB7 several are joined",
  "prs.showNone": "PRs to show \xB7 none is on, so every open PR",
  "prs.narrow": "Narrow down",
  "prs.keep": "Put {name} above the list",
  "prs.unkeep": "Take {name} away from above the list",
  "prs.edit": "Edit {name}",
  "prs.editing": "Edit \u201C{name}\u201D",
  "prs.name": "Name",
  "prs.description": "Description (shown on hover)",
  "prs.condition": "What it really checks",
  "prs.deleteFilter": "Delete filter",
  "prs.deleted": "\u201C{name}\u201D deleted",
  "prs.noFilters": "No filters left, so every open PR shows",
  "prs.condRequested": "Your review or your team's was requested",
  "prs.condNotRequested": "Neither your review nor your team's was requested",
  "prs.condMine": "You opened it",
  "prs.condOthers": "Someone else opened it",
  "prs.condDraft": "It is a draft",
  "prs.condNoDraft": "It is not a draft",
  "prs.condReview": "Its review state is one of: {states}",
  "prs.condNoReview": "Its review state is none of: {states}",
  "prs.condNone": "No review yet",
  "prs.condLabel": "It has any of these labels: {labels}",
  "prs.condNoLabel": "It has none of these labels: {labels}",
  "prs.ask": "Write what to add, change or remove",
  "prs.askShort": "What to change?",
  "prs.asking": "Working on the filters\u2026",
  "prs.askUnusable": "The agent's answer could not be used, so nothing changed. Try other words.",
  "prs.askUnknown": "GitHub does not know this account, so nothing changed: {people}",
  "prs.askStale": "The filters changed meanwhile, so nothing was done. Send it again.",
  "prs.askNothing": "Nothing had to change: the filters already do this.",
  "prs.checkNames": "Check the spelling, as GitHub does not report an unknown label or branch: {names}",
  "prs.added": "Added \u201C{name}\u201D, on and above the list. {description}",
  "prs.addedOnly": "Added \u201C{name}\u201D. {description}",
  "prs.renamed": "Renamed \u201C{old}\u201D to \u201C{name}\u201D",
  "prs.changed": "Changed \u201C{name}\u201D. {description}",
  "prs.turnedOn": "Turned on \u201C{name}\u201D",
  "prs.turnedOff": "Turned off \u201C{name}\u201D",
  "prs.nowKept": "Put \u201C{name}\u201D above the list",
  "prs.nowUnkept": "Took \u201C{name}\u201D away from above the list",
  "prs.reordered": "Changed the order",
  "prs.left": "PRs left: {count}",
  "prs.me": "you",
  "prs.condNot": "Not: {condition}",
  "prs.condAskedOf": "A review was requested from any of: {people}",
  "prs.condBy": "Opened by any of: {people}",
  "prs.condReviewedBy": "Reviewed by any of: {people}",
  "prs.condCommenter": "Commented on by any of: {people}",
  "prs.condMentions": "Mentions any of: {people}",
  "prs.condAssignee": "Assigned to any of: {people}",
  "prs.condPending": "Checks not finished, or none",
  "prs.condTitle": "Its title has any of: {words}",
  "prs.condBase": "Merges into any of: {branches}",
  "prs.condCommentsMin": "At least this many comments: {count}",
  "prs.condCommentsMax": "At most this many comments: {count}",
  "prs.condOpenedBefore": "Opened longer ago than {time}",
  "prs.condOpenedWithin": "Opened within the last {time}",
  "prs.condUpdatedBefore": "Last updated longer ago than {time}",
  "prs.condUpdatedWithin": "Updated within the last {time}",
  "prs.noneLeft": "No PRs match the filters that are on",
  "prs.refresh": "Refresh",
  "prs.search": "Title, number, author, project",
  "prs.refreshFailed": "Refresh failed. Showing the previous list.",
  "prs.loading": "Reading pull requests\u2026",
  "prs.open": "Open",
  "prs.required": "Review required",
  "prs.approved": "Approved",
  "prs.passed": "Checks passed",
  "prs.running": "Checks running",
  "prs.comments": "Comments",
  "prs.openedByAt": "opened {time} by {author}",
  "prs.openedAt": "opened {time}",
  "prs.openedBy": "opened by {author}",
  "prs.updatedAt": "updated {time}",
  "prs.failed": "Checks failed",
  "prs.changes": "Changes requested",
  "prs.commits": "New commits",
  "prs.draft": "Draft",
  "prs.opening": "Opening\u2026",
  "prs.openFailed": "Could not open the review",
  "prs.more": "Load more",
  "prs.partial": "Could not read some projects",
  "prs.noMatch": "No matching pull requests",
  "prs.noAll": "No open pull requests",
  "prs.hideRepo": "Hide {repo} from the sidebar",
  "prs.show": "Show",
  "prs.showRepo": "Show {repo} in the sidebar",
  "prs.hiddenRepos": "Hidden repositories ({count})",
  "prs.allHidden": "Every repository is hidden",
  "prs.allHiddenHint": "Show one from Hidden repositories below.",
  "prs.unreadable": "Check project access and refresh.",
  "prs.workspace": "No main workspace is available for this project.",
  "prs.account": "The GitHub account changed. Refresh the list.",
  "prs.previous": "Previous",
  "prs.next": "Next",
  "prs.truncated": "Orca returned only part of the project list.",
  "prs.searchLimit": "GitHub lists only the 1,000 most recently updated pull requests per project here."
};

// src/i18n/es.ts
import { REVIEW_EXT as REVIEW_EXT2 } from "../src/build.mjs";
var es = {
  "toast.accepted": "{n, plural, one {Aceptado} other {# aceptados}} \xB7 {key.undo} para deshacer",
  "toast.dismissed": "{n, plural, one {Descartado} other {# descartados}} ({reason}) \xB7 {key.undo} para deshacer",
  "toast.pressAgain": "La revisi\xF3n cambi\xF3. Pulsa de nuevo.",
  "toast.backToFinding": "De vuelta al hallazgo.{again, select, true { Pulsa de nuevo.} other {}}",
  "toast.otherReview": "Otra revisi\xF3n ocup\xF3 este archivo. Los cambios sin guardar de la revisi\xF3n anterior no se trasladaron.",
  "toast.undone": "Deshecho",
  "toast.undoStale": "No se deshizo nada: se volvi\xF3 a decidir o el agente respondi\xF3 despu\xE9s",
  "error.openFile": "No se puede abrir el archivo: {error}",
  "error.outsideWorkspace": "{path} est\xE1 fuera del espacio de trabajo {workspace}",
  "error.openTerminal": "No se puede abrir la terminal: {error}",
  "error.diff": "No se pudieron cargar los cambios: {error}",
  "error.diffMoved": "Los hallazgos de estos archivos est\xE1n en l\xEDneas que el diff ya no muestra (la rama cambi\xF3): {files}",
  "error.tooBig": "Con las l\xEDneas que tienen hallazgos, notas y cuadros abiertos, se supera lo que admite un archivo de revisi\xF3n (8 MiB). La revisi\xF3n queda como estaba.",
  "error.linesTooBig": "Un archivo de revisi\xF3n admite 8 MiB, as\xED que se omitieron las l\xEDneas de estos archivos: {files}",
  "error.mergeTooBig": "Este archivo cambi\xF3 fuera de la pesta\xF1a, pero junto con la revisi\xF3n de esta pesta\xF1a supera lo que admite un archivo de revisi\xF3n (8 MiB). La pesta\xF1a conserva su revisi\xF3n; al guardarla se sobrescribe ese cambio.",
  "error.host.timeout": "El worker de Verdict no respondi\xF3 a tiempo. Puede que a\xFAn termine; si nada cambia, int\xE9ntalo de nuevo.",
  "error.host.consent": "Verdict est\xE1 desactivado o esta versi\xF3n a\xFAn no est\xE1 aprobada. Apru\xE9bala en Ajustes \u2192 Plugins y vuelve a intentarlo.",
  "error.noSource": "La revisi\xF3n no tiene ni datos del repositorio ni contenido de archivos",
  "error.cantShow": "No se puede mostrar este archivo de revisi\xF3n",
  "error.fixInSource": "Corr\xEDgelo en la vista de c\xF3digo fuente y se volver\xE1 a mostrar al instante.",
  "handoff.sending": "Entregando al agente",
  "handoff.path.live": "Entregado a la sesi\xF3n abierta",
  "handoff.path.resume": "Se reabri\xF3 la sesi\xF3n anterior y se entreg\xF3",
  "handoff.path.launch": "Se inici\xF3 un agente nuevo y se entreg\xF3",
  "handoff.queued": "Entregado al agente que est\xE1 trabajando \xB7 lo leer\xE1 cuando termine lo que est\xE1 haciendo",
  "handoff.where": "{path} \xB7 terminal de {workspace}",
  "handoff.session": "sesi\xF3n {id}",
  "handoff.showTerminal": "Mostrar terminal",
  "handoff.noSave": "Entregado \xB7 no hace falta guardar",
  "handoff.unrecorded": "Verdict no pudo guardar tus decisiones para la pr\xF3xima revisi\xF3n, as\xED que los hallazgos que descartaste aqu\xED pueden volver a aparecer.",
  "handoff.failed": '{error, select, none {No se pudo entregar al agente.} other {No se pudo entregar al agente: {error}.}} Para hacerlo t\xFA, dile al agente de este espacio de trabajo: "Lee las decisiones con review_get_decisions y corrige solo las observaciones aceptadas."',
  "handoff.retryInWorkspace": "Abre el espacio de trabajo de la revisi\xF3n y vuelve a pulsarlo.",
  "handoff.notFocused": "El espacio de trabajo de la revisi\xF3n ({workspace}) no est\xE1 abierto, as\xED que no puede ir a la sesi\xF3n anterior. Abre el espacio de trabajo de la revisi\xF3n y vuelve a pulsarlo.",
  "handoff.otherReview": "El archivo contiene ahora otra revisi\xF3n, as\xED que no se envi\xF3 ni se escribi\xF3 nada. Las decisiones que enviaste eran de la revisi\xF3n anterior.",
  "handoff.unreadable": "No se pudo leer el archivo de revisi\xF3n justo antes de enviar, as\xED que no se envi\xF3 nada",
  "handoff.notSubmitted": "No se pudieron escribir las decisiones en el archivo de la revisi\xF3n{detail, select, undefined {} other { \u2014 {detail}}}",
  "handoff.notTyped": "Orca no acept\xF3 el texto en la terminal del agente",
  "handoff.agentBusy": "El agente que escribi\xF3 la revisi\xF3n espera una respuesta en su terminal, as\xED que no se entreg\xF3",
  "handoff.agentBusyWait": "El agente que escribi\xF3 la revisi\xF3n espera una respuesta en su terminal. Se entregar\xE1 cuando se responda",
  "handoff.noFile": `No se encontr\xF3 en los espacios de trabajo abiertos ning\xFAn archivo ${REVIEW_EXT2} con el t\xEDtulo y las observaciones de esta revisi\xF3n`,
  "handoff.choose": "{n, plural, one {Esta revisi\xF3n est\xE1 en # archivo} other {Esta revisi\xF3n est\xE1 en # archivos}}. Elige el que tiene abierto esta pesta\xF1a; Verdict solo lee y escribe ese archivo",
  "handoff.olderTab": "Esta pesta\xF1a es de una versi\xF3n anterior de Verdict y su solicitud no se distingue de una entrega nueva. Recarga la pesta\xF1a y vuelve a enviar o a pedir",
  "sync.changed": "La revisi\xF3n cambi\xF3 en el disco.",
  "sync.reload": "Volver a cargar desde el disco",
  "sync.backup": "El contenido anterior de la pesta\xF1a se guard\xF3 en {path}.",
  "sync.readOnly": "Orca abri\xF3 esta revisi\xF3n en modo de solo lectura, as\xED que esto no se guard\xF3.",
  "handoff.notThisFile": "El archivo de revisi\xF3n en disco no es el texto que tiene abierto esta pesta\xF1a: cambi\xF3 o se movi\xF3 ({files}). Guarda la pesta\xF1a o espera un momento y vuelve a intentarlo",
  "handoff.rebind": "Esta pesta\xF1a perdi\xF3 su archivo de revisi\xF3n (Verdict se reinici\xF3, o el archivo se movi\xF3 o se borr\xF3). Lo est\xE1 buscando de nuevo: int\xE9ntalo otra vez",
  "handoff.reopen": "Esta pesta\xF1a ya no encuentra su archivo de revisi\xF3n tal como lo ten\xEDa ({files}). Vuelve a abrir el archivo de revisi\xF3n",
  "handoff.duplicate": "Estas decisiones ya se entregaron al agente",
  "handoff.unsure": "Orca dej\xF3 de esperar, pero la entrega puede seguir en curso. Compru\xE9balo antes de volver a enviar; no se env\xEDa dos veces.",
  "handoff.check": "Comprobar",
  "handoff.stillGoing": "Las decisiones est\xE1n en el archivo de revisi\xF3n; el agente a\xFAn no las ha recogido. Aparecer\xE1 aqu\xED cuando lo haga.",
  "handoff.notLanded": "nunca lleg\xF3 al archivo de revisi\xF3n. Tus decisiones siguen en la pesta\xF1a; env\xEDalo de nuevo",
  "handoff.recalled": "La pesta\xF1a se cerr\xF3 durante la entrega. Tus decisiones han vuelto, sin guardar: env\xEDalas de nuevo.",
  "handoff.nothingLeft": "Todas las decisiones de esta entrega se deshicieron antes de que el agente las recibiera, as\xED que no se envi\xF3 nada.",
  "handoff.notKept": "No se pudo guardar una copia de tus decisiones para la entrega, as\xED que no se envi\xF3 nada. Siguen en esta pesta\xF1a, sin guardar: guarda la pesta\xF1a y vuelve a enviarlas.",
  "handoff.unsentHint": "De una entrega que no termin\xF3. Verdict no puede devolverlo a la revisi\xF3n: copia lo que necesites y desc\xE1rtalo.",
  "handoff.sentChip": "Enviado \xB7 {agent} trabajando \xB7 {time}",
  "handoff.resend": "{n, plural, one {Reenviar # cambio} other {Reenviar # cambios}}",
  "handoff.sent": "Enviado",
  "handoff.again": "{n, plural, one {Volver a pedir # correcci\xF3n} other {Volver a pedir # correcciones}}",
  "handoff.working": "{agent} sigue trabajando en esto. Vuelve a pedirlo cuando pare.",
  "worker.noWorkspace": "No se encontr\xF3 el espacio de trabajo de la revisi\xF3n en Orca",
  "worker.restarted": "El proceso de Verdict se reinici\xF3 y lo dej\xF3 a medias",
  "handoff.restarted": "El proceso de Verdict se reinici\xF3 durante la entrega, as\xED que el agente quiz\xE1 ya la tenga. Compru\xE9balo antes de volver a enviar.",
  "handoff.unknown": "Verdict perdi\xF3 el rastro de la entrega antes de registrarla, as\xED que el agente quiz\xE1 ya tenga tus decisiones. Mira su terminal antes de volver a enviar.",
  "cli.notFound": "No se encontr\xF3 {agent, select, codex {codex} other {claude}} CLI ({where})",
  "cli.inCheckout": "{cli} est\xE1 dentro de este espacio de trabajo y no se ejecuta: indica una ruta de CLI fuera de \xE9l",
  "cli.signedOut": "{agent, select, codex {codex} other {claude}} CLI no tiene la sesi\xF3n iniciada",
  "cli.error": "Error de {agent, select, codex {codex} other {claude}} CLI: {error}",
  "cli.codexOld": "Para explicar y comprobar se necesita codex {min} o posterior (encontrado: {version})",
  "cli.mcpList": "No se pudo leer la lista de servidores MCP de codex, as\xED que no se inici\xF3 codex: {error}",
  "cli.mcpChanged": "Se detuvo codex: sus servidores MCP cambiaron al iniciarse, o no se pudieron volver a leer",
  "cli.tempFile": "No se pudo escribir en la carpeta temporal: {error}",
  "cli.failing": "{agent, select, codex {codex} other {claude}} CLI sigue fallando: {error}",
  "aria.changes": "Cambios",
  "aria.walk": "Explicaci\xF3n paso a paso",
  "list.expand": "Expandir la lista de observaciones",
  "list.collapse": "Contraer la lista de observaciones",
  "finish": "Terminar revisi\xF3n",
  "progress.decided": "{decided}/{total} decididas",
  "progress.left": "{label}: quedan {n}",
  "header.status": "Estado: {status}",
  "reviewStatus.submitted": "Enviada",
  "reviewStatus.fixing": "En correcci\xF3n",
  "reviewStatus.done": "Terminada",
  "view.settings": "Ajustes de vista",
  "focus.label": "Vista de enfoque",
  "focus.title": "Ilumina solo d\xF3nde mirar",
  "focus.on": "Vista de enfoque: Activada",
  "focus.off": "Vista de enfoque: Desactivada",
  "forms.label": "Plegar cambios de formato",
  "forms.help": "Las l\xEDneas en las que solo cambian espacios, saltos de l\xEDnea o comillas se reducen a una fila. La fila muestra:",
  "forms.off": "No",
  "forms.lines": "Recuento",
  "forms.code": "Primera l\xEDnea",
  "forms.row": "{n, plural, one {# l\xEDnea} other {# l\xEDneas}} solo con cambios de formato",
  "forms.checking": "Comprobando si {n, plural, one {# l\xEDnea cambiada} other {# l\xEDneas cambiadas}} solo cambian de formato\u2026",
  "forms.open": "Mostrar estas l\xEDneas",
  "forms.only": "Solo cambia: {what}",
  "forms.many": "{n, plural, one {# l\xEDnea} other {# l\xEDneas}} \xB7 {why}",
  "forms.counts": "L\xEDneas eliminadas: {del}, l\xEDneas a\xF1adidas: {add}",
  "forms.list": "{list}, {next}",
  "forms.tip": "Plegado porque el c\xF3digo hace lo mismo. Pulsa para abrirlo.",
  "forms.tipSpaces": "Plegado porque solo cambian espacios y tabulaciones al principio o al final de las l\xEDneas. Pulsa para abrirlo.",
  "forms.kind.indent": "sangr\xEDa",
  "forms.kind.spaces": "espacios",
  "forms.kind.breaks": "saltos de l\xEDnea",
  "forms.kind.commas": "comas",
  "forms.kind.semicolons": "puntos y coma",
  "forms.kind.quotes": "comillas",
  "forms.kind.parens": "par\xE9ntesis",
  "forms.kind.more": "otro formato",
  "forms.file": "Solo cambios de formato",
  "diff.unified": "Unificada",
  "diff.split": "Dividida",
  "meter.aria": "Progreso de las decisiones",
  "narrow.folded": "La ventana es estrecha, as\xED que la lista est\xE1 plegada \xB7 \u2261 o {key.list} para abrirla",
  "narrow.split": "La vista dividida necesita una ventana m\xE1s ancha \xB7 \u2261 o {key.list} para plegar la lista \xB7 {key.layout} para la vista unificada",
  "diff.loading": "Cargando los cambios\u2026",
  "file.added": "Archivo nuevo",
  "file.untracked": "Archivo nuevo \xB7 sin seguimiento en Git",
  "file.deleted": "Archivo eliminado",
  "file.open": "\u2197 Abrir archivo",
  "file.openAria": "Abrir archivo: {path}",
  "file.differs": "En el disco, {path} es otra versi\xF3n que la que se muestra aqu\xED. Pulsa otra vez para abrirlo de todos modos.",
  "file.missing": "{path} no est\xE1 en el disco en esta copia de trabajo, as\xED que no se puede abrir.",
  "file.unread": "Pulsa otra vez para abrir {path} desde el disco: no se pudo leer aqu\xED, as\xED que no se compararon las dos versiones.",
  "step.claim": "Afirmaci\xF3n",
  "step.code": "C\xF3digo",
  "step.path": "Ruta",
  "steps.aria": "Pasos de la explicaci\xF3n",
  "check.failed": "Verificaci\xF3n fallida: {reason}",
  "check.missingAt": "{what} ({ref}:{path})",
  "check.noFile": "Archivo no encontrado",
  "check.noLines": "Falta la l\xEDnea {range} (el archivo tiene {n})",
  "check.mismatch": "La l\xEDnea {line} no coincide con la cita",
  "check.unconfirmed": "Posici\xF3n sin confirmar tras actualizar",
  "walk.done": "Ya viste la explicaci\xF3n. Ahora decide",
  "walk.where": "Paso {at}/{n} \xB7 {place}",
  "walk.prev": "\u2190 Anterior",
  "walk.close": "Cerrar explicaci\xF3n",
  "walk.next": "Siguiente \u2192",
  "walk.back": "Volver a los cambios",
  "walk.unreadable": "// No se puede leer {ref}:{path}: {error}",
  "cited.several": "{n} archivos terminan en {path}. Se muestra:",
  "cited.partial": "{n, plural, one {# archivo termina} other {# archivos terminan}} en {path}. GitHub envi\xF3 solo parte de su lista de archivos, as\xED que puede haber m\xE1s. Se muestra:",
  "cited.none": "Ning\xFAn archivo de este commit termina en {path}",
  "cited.truncated": "GitHub envi\xF3 solo parte de su lista de archivos y ninguno de ellos termina en {path}",
  "cited.browse": "Ver los archivos en GitHub",
  "walk.liveTag": "Explicaci\xF3n al momento",
  "walk.liveTagTitle": "Creada al momento para tu pregunta. No es un paso que escribi\xF3 el agente.",
  "symbols.definitions": "Definiciones",
  "symbols.searching": "Buscando la definici\xF3n",
  "symbols.usages": "Usos confirmados",
  "symbols.searchingUsages": "Buscando usos de {name}",
  "symbols.progress": "{done} de {files, plural, one {# archivo} other {# archivos}} revisados",
  "symbols.done": "B\xFAsqueda terminada.",
  "symbols.more": "Se detuvo en el l\xEDmite tras {done} de {files, plural, one {# archivo} other {# archivos}}. Puede haber m\xE1s.",
  "symbols.keepSearching": "Seguir buscando",
  "symbols.memory": "Se detuvo antes de tiempo: la b\xFAsqueda agot\xF3 la memoria permitida. Puede haber m\xE1s.",
  "symbols.prOnly": "Solo se busc\xF3 en los archivos de este PR, porque su commit no est\xE1 en un clon local.",
  "symbols.prLimit": "El commit de este PR no est\xE1 en un clon local, as\xED que la b\xFAsqueda ley\xF3 solo 80 archivos de GitHub como m\xE1ximo. Puede haber m\xE1s usos.",
  "symbols.unsure": "{n, plural, one {No se pudo comprobar # lugar m\xE1s con este nombre.} other {No se pudieron comprobar # lugares m\xE1s con este nombre.}}",
  "symbols.library": "{name} est\xE1 definido en {library}, fuera de este repositorio.",
  "symbols.unknown": "No se pudo determinar d\xF3nde se define {name}. Falta su tipo o no se conoce aqu\xED.",
  "symbols.noType": "No se pudo determinar el tipo de {name}.",
  "symbols.unknownLimit": "No se pudo determinar d\xF3nde se define {name} dentro del l\xEDmite de archivos y memoria.",
  "symbols.unknownPr": "No se pudo determinar d\xF3nde se define {name}: sin el commit de este PR en un clon local, una b\xFAsqueda lee como m\xE1ximo 80 archivos de GitHub.",
  "symbols.none": "No se encontr\xF3 ninguna definici\xF3n de \xAB{name}\xBB",
  "symbols.noUsages": "No se encontraron usos de \xAB{name}\xBB.",
  "symbols.noPreview": "No se pudo leer este archivo.",
  "symbols.language": "{file}: este lenguaje a\xFAn no es compatible. Las definiciones y los usos funcionan en TypeScript y JavaScript.",
  "symbols.failed": "No se pudo buscar: {error}",
  "symbols.stopped": "B\xFAsqueda detenida.",
  "symbols.back": "Atr\xE1s",
  "symbols.leave": "Volver a la l\xEDnea donde estabas",
  "symbols.went": "Se abri\xF3 {place}",
  "symbols.pickName": "Primero haz clic en un nombre del c\xF3digo y luego pulsa F12",
  "history.title": "Historial de l\xEDneas",
  "history.count": "{n, plural, one {# commit} other {# commits}}",
  "history.reading": "Leyendo el historial de estas l\xEDneas\u2026",
  "history.new": "{pr, select, yes {Nuevas aqu\xED en esta pull request} other {Nuevas aqu\xED en este cambio}}: no hay historial anterior en este lugar.",
  "history.own": "{pr, select, yes {Nuevas en esta pull request} other {Nuevas en este cambio}}. Estos son sus propios commits en estas l\xEDneas.",
  "history.none": "No se encontr\xF3 ning\xFAn commit para estas l\xEDneas.",
  "history.noClone": "Desde GitHub: solo el \xFAltimo commit de cada l\xEDnea. El historial anterior requiere un clon local.",
  "history.shallow": "Este clon es superficial. El historial anterior requiere un clon completo.",
  "history.cut": "Se detuvo al llegar al l\xEDmite. Puede haber m\xE1s.",
  "history.more": "Mostrar commits anteriores",
  "history.failed": "No se pudo leer el historial: {error}",
  "history.said": "{n, plural, one {# comentario de revisi\xF3n} other {# comentarios de revisi\xF3n}} en estas l\xEDneas",
  "history.otherComments": "{n, plural, one {# comentario de revisi\xF3n de este archivo no es con seguridad sobre estas l\xEDneas. Est\xE1} other {# comentarios de revisi\xF3n de este archivo no son con seguridad sobre estas l\xEDneas. Est\xE1n}} en la pull request.",
  "history.commentsFailed": "No se pudieron leer los comentarios de revisi\xF3n: {error}",
  "history.diffReading": "Leyendo el diff\u2026",
  "history.noDiff": "GitHub no ofrece un diff de estas l\xEDneas para este commit.",
  "history.diffFailed": "No se pudo leer el diff: {error}",
  "history.openPr": "Abrir #{n} en GitHub",
  "history.copyHash": "Copiar el hash del commit",
  "history.open": "Abrir el historial de l\xEDneas",
  "history.note": "Qui\xE9n cambi\xF3 la l\xEDnea por \xFAltima vez",
  "history.noteHelp": "Al final de la l\xEDnea en la que haces clic: autor, antig\xFCedad y commit.",
  "history.pickLine": "Haz clic primero en una l\xEDnea del c\xF3digo y luego pulsa {key.lineHistory}",
  "history.file": "Abrir el diff de todo el archivo",
  "history.older": "Commit anterior",
  "history.newer": "Commit siguiente",
  "history.place": "{at} de {of}",
  "history.noFile": "Sin archivo",
  "history.fileReading": "Leyendo el archivo\u2026",
  "history.fileFailed": "No se pudo leer el archivo: {error}",
  "history.binary": "Es un archivo binario: no hay texto que comparar.",
  "history.large": "El archivo supera 1 MB y es demasiado grande para mostrarlo aqu\xED.",
  "history.order": "Commits que recorrer",
  "history.order.line": "Cambian la l\xEDnea",
  "history.order.file": "Cambian el archivo",
  "history.still": "La l\xEDnea no cambi\xF3 aqu\xED.",
  "history.noList": "No se pudieron obtener los commits de este archivo. Pulsa \xAB{name}\xBB para volver a intentarlo. ({error})",
  "side.base": "Antes",
  "side.head": "Despu\xE9s",
  "ask.button": "Preguntar",
  "ask.sayStep": "Pregunta sobre este paso o pide una comprobaci\xF3n",
  "ask.sayFinding": "Pregunta sobre esta observaci\xF3n o pide una comprobaci\xF3n",
  "ask.keys": "\u2318\u21B5 enviar \xB7 \u21B5 nueva l\xEDnea \xB7 \u21B5 vac\xEDo para m\xE1s detalle \xB7 Esc para cancelar",
  "ask.quoted": "C\xF3digo seleccionado",
  "ask.dropQuote": "Quitar la cita",
  "ask.alsoAgent": "Tambi\xE9n se le pidi\xF3 al agente",
  "ask.checking": "Comprobando",
  "choice.why": "Por qu\xE9 es un problema",
  "choice.path": "C\xF3mo falla",
  "choice.fix": "C\xF3mo corregirlo",
  "answer.to": "Respuesta: \xAB{q}\xBB",
  "answer.more": "M\xE1s detalle",
  "answer.choice": "Respuesta: {choice}",
  "answer.check": "Comprobaci\xF3n: \xAB{q}\xBB",
  "answer.step": "Paso {n} \xB7 ",
  "diagram.source": "Mostrar c\xF3digo fuente",
  "diagram.picture": "Mostrar diagrama",
  "diagram.error": "No se pudo mostrar el diagrama",
  "answer.follow": "Seguir recorrido",
  "answer.missing": "La respuesta se registr\xF3, pero no se pudo mostrar.",
  "answer.steps": "{n, plural, one {# paso} other {# pasos}}",
  "answer.coming": "respuesta en camino",
  "answer.partial": "Respuesta parcial ({n, plural, one {# paso} other {# pasos}}) \xB7 {error}",
  "answer.earlier": "Respuestas anteriores ({n})",
  "evidence.aria": "Evidencia",
  "evidence.open": "Abrir en el navegador",
  "verdict.confirmed": "Cierto",
  "verdict.refuted": "No es cierto",
  "verdict.unknown": "No se pudo saber",
  "live.failedCheck": "No se pudo comprobar: {error}. El agente tambi\xE9n tiene la solicitud.",
  "live.failedExplain": "No se pudo escribir la explicaci\xF3n: {error}. El agente tambi\xE9n tiene la solicitud.",
  "live.checkStart": "Iniciando la comprobaci\xF3n\u2026",
  "live.explaining": "Escribiendo la explicaci\xF3n\u2026",
  "live.timeout": "Tiempo de espera agotado ({s} s)",
  "live.unfinished": "La respuesta no termin\xF3 a tiempo ({s} s)",
  "live.superseded": "Detenida por una pregunta nueva",
  "live.stopped": "Detenida",
  "live.cancelled": "Cancelada",
  "live.noAnswer": "Sin respuesta utilizable",
  "live.noAnswerWhy": "Sin respuesta utilizable: {why}",
  "live.noVerdict": "Termin\xF3 sin conclusi\xF3n",
  "live.notStarted": "No se pudo iniciar la comprobaci\xF3n",
  "tool.webFetch": "Abrir {url}",
  "tool.webSearch": "Buscar: {q}",
  "tool.read": "Leer {path}",
  "tool.grep": 'Buscar "{p}"',
  "tool.glob": "Buscar archivos {p}",
  "tool.bash": "Ejecutar: {cmd}",
  "status.undecided": "\u25CB Sin decidir",
  "status.accepted": "\u2713 Aceptada",
  "status.dismissed": "\u2715 Descartada \xB7 {reason}",
  "status.submitted": " \xB7 entregada",
  "status.question": "? Esperando al agente",
  "status.answered": "\u2022 Respuesta nueva",
  "status.fix": "\u25D0 Commit de correcci\xF3n {hash}",
  "status.fixUncommitted": "\u25D0 Correcci\xF3n (sin commit)",
  "status.noChange": "\u25D0 Sin cambios necesarios",
  "statusbar.open": "Revisi\xF3n \xB7 {progress}",
  "statusbar.openTitle": "{title}. Clic: la siguiente observaci\xF3n por decidir",
  "finish.noReview": "No hay ninguna revisi\xF3n abierta",
  "finish.openLatest": "Ejecuta \xABVerdict: open latest review\xBB.",
  "finish.multipleReviews": "Hay varias pesta\xF1as de revisi\xF3n",
  "finish.useTab": "Selecciona la revisi\xF3n que quieras y pulsa su bot\xF3n de finalizar.",
  "statusbar.none": "No hay ninguna revisi\xF3n para abrir",
  "statusbar.noneHow": "Pide al agente de este espacio de trabajo que revise la rama en Verdict.",
  "again.offer": "Pedir otra revisi\xF3n",
  "again.offerHow": "Las correcciones ya est\xE1n: pide a la sesi\xF3n del agente que escribi\xF3 esta revisi\xF3n que revise la rama otra vez. La nueva ronda se abre aqu\xED y conserva tus decisiones.",
  "again.busy": "El agente est\xE1 revisando de nuevo",
  "again.busyHow": "La nueva ronda se abre aqu\xED en cuanto el agente la escriba.",
  "again.notDone": "A esta ronda a\xFAn le quedan hallazgos por decidir o corregir: term\xEDnala antes de pedir otra revisi\xF3n.",
  "notify.answered": "{n, plural, one {El agente respondi\xF3} other {El agente respondi\xF3 # veces}}",
  "notify.fixed": "{n, plural, one {El agente adjunt\xF3 una correcci\xF3n} other {El agente adjunt\xF3 # correcciones}}",
  "notify.again": "La nueva ronda de revisi\xF3n del agente est\xE1 lista",
  "notify.body": "{review} \xB7 {workspace}",
  "statusbar.noWorkspace": "Elige primero un espacio de trabajo",
  "statusbar.noWorkspaceHow": "Verdict abre las revisiones del espacio de trabajo enfocado. Elige uno en la barra lateral y vuelve a pulsar.",
  "statusbar.converting": "El agente est\xE1 pasando la revisi\xF3n a Verdict",
  "statusbar.convertingHow": "La autorrevisi\xF3n de {target} pas\xF3 a un agente. La revisi\xF3n se abrir\xE1 aqu\xED cuando exista.",
  "statusbar.failed": "No se pudo abrir una revisi\xF3n",
  "statusbar.importFailed": "No se pudo importar la autorrevisi\xF3n",
  "statusbar.importFailedHow": "Haz clic de nuevo para abrir la revisi\xF3n m\xE1s reciente. {error}",
  "statusbar.remote": "Espacio de trabajo remoto: no compatible",
  "statusbar.noneFolder": "Esto es una carpeta, no un worktree de git. Una revisi\xF3n que un agente escriba aqu\xED se abre igual; el PR de la rama, los cambios desde la \xFAltima vista y la actualizaci\xF3n del diff necesitan un espacio de trabajo git.",
  "workspace.remote": "{name} est\xE1 en {host}. Verdict lee los archivos de revisi\xF3n y ejecuta git solo en esta m\xE1quina, as\xED que no puede abrir revisiones de un espacio de trabajo remoto (SSH). \xC1brela desde un worktree local de la misma rama.",
  "reason.false-positive": "Falso positivo",
  "reason.intended": "Intencionado",
  "reason.out-of-scope": "Fuera de alcance",
  "card.openAria": "Abrir observaci\xF3n {level}: {title}, {status}",
  "card.resize": "Ajustar la altura de la tarjeta de observaci\xF3n",
  "card.aria": "Observaci\xF3n {level}: {title}",
  "card.suggestion": "Cambio sugerido ({n, plural, one {# l\xEDnea} other {# l\xEDneas}})",
  "card.less": "Menos",
  "card.more": "M\xE1s",
  "card.fixCommit": "Commit de correcci\xF3n {hash}",
  "card.fixUncommitted": "Cambio sin commit \xB7 sobre {base}",
  "card.say": "Acepta si la afirmaci\xF3n es cierta y descarta si no. Al decidir pasas a la siguiente observaci\xF3n.",
  "card.sayDecided": "Para cambiarla, elige otra vez o pulsa {key.undo} para deshacer.",
  "card.dismissSay": "{n, plural, one {Elige el motivo con un n\xFAmero.} other {Elige con un n\xFAmero el motivo para estas #.}}",
  "aria.comments": "Comentarios",
  "aria.dismissReason": "Motivo del descarte",
  "aria.decision": "Decisi\xF3n",
  "who.me": "Yo",
  "who.meHanded": "Yo \xB7 entregado",
  "who.agent": "Agente",
  "action.explain": "Paso a paso",
  "action.accept": "Aceptar",
  "action.dismiss": "Descartar",
  "action.comment": "Comentar",
  "action.cancel": "Cancelar",
  "action.retry": "Reintentar",
  "action.close": "Cerrar",
  "note.label": "Nota",
  "note.export": " \xB7 para exportar al PR",
  "comment.placeholder": "Deja una pregunta o una nota. El agente responde las preguntas y usa las notas al corregir.",
  "comment.post": "Publicar",
  "comment.postTitle": "El agente la lee. La observaci\xF3n sigue siendo tu turno",
  "comment.handOff": "Publicar y entregar",
  "comment.handOffTitle": "La observaci\xF3n pasa a ser turno del agente hasta que responda",
  "dismiss.noteAria": "Nota para el motivo del descarte (opcional)",
  "dismiss.notePlaceholder": "Nota opcional. Elige un motivo con 1/2/3 y se env\xEDa junto",
  "keys.finding": "Observaci\xF3n",
  "keys.file": "Archivo",
  "keys.select": "Seleccionar",
  "keys.expand": "Expandir",
  "keys.explain": "Paso a paso",
  "keys.comment": "Comentar",
  "keys.undo": "Deshacer",
  "key.nextFinding": "Observaci\xF3n siguiente",
  "key.previousFinding": "Observaci\xF3n anterior",
  "key.nextFile": "Archivo siguiente",
  "key.previousFile": "Archivo anterior",
  "key.nextNew": "Siguiente novedad",
  "key.layout": "Unificada / dividida",
  "key.fileLayout": "Unificada / dividida, este archivo",
  "key.list": "Plegar o abrir la lista",
  "key.openFile": "Abrir archivo",
  "cursorSet.open": "Detalles del cursor\u2026",
  "cursorSet.title": "Detalles del cursor",
  "cursorSet.help": "Elige en qu\xE9 ayuda el cursor del agente.",
  "cursorSet.asked": "Al seleccionar c\xF3digo o preguntar",
  "cursorSet.first": "Por su cuenta durante la revisi\xF3n",
  "cursorSet.ai": "Usa IA",
  "cursorSet.often": "La Gu\xEDa del cursor, en los ajustes de vista, decide con qu\xE9 frecuencia aparecen.",
  "cursorSet.guideOff": "La Gu\xEDa del cursor est\xE1 apagada en los ajustes de vista: salvo las respuestas, nada de esto aparece. Enci\xE9ndela para ver lo que elegiste.",
  "cursorSet.notSaved": "No se pudo guardar el cambio y el interruptor ha vuelto a como estaba. Int\xE9ntalo de nuevo.",
  "cursorSet.sample": "Sube los reintentos de 3 a 5",
  "cursorSet.drag": "Explicar lo que seleccionas",
  "cursorSet.drag.about": "Arrastra sobre el c\xF3digo para abrir una explicaci\xF3n al lado. Los botones de comentar y preguntar siguen ah\xED aunque lo apagues.",
  "cursorSet.names": "Usos y definici\xF3n de un nombre",
  "cursorSet.names.about": "Haz doble clic en un nombre para marcar d\xF3nde se usa; con \xABExplicar lo que seleccionas\xBB apagado, tambi\xE9n se\xF1ala la definici\xF3n. Haz clic en un valor modificado para ver el antes y el despu\xE9s.",
  "cursorSet.answers": "Mostrar las respuestas al llegar",
  "cursorSet.answers.about": "Espera en la l\xEDnea de tu pregunta y abre la respuesta en un globo si su tarjeta no est\xE1 en pantalla.",
  "cursorSet.evidence": "Se\xF1alar la evidencia de una observaci\xF3n",
  "cursorSet.evidence.about": "Indica hacia d\xF3nde est\xE1n las l\xEDneas de una observaci\xF3n cuando no se ven, y las resalta al llegar.",
  "cursorSet.summary": "Resumen del cambio en una l\xEDnea",
  "cursorSet.summary.about": "Qu\xE9date un momento en el c\xF3digo modificado para ver en una l\xEDnea qu\xE9 cambi\xF3.",
  "cursorSet.next": "D\xF3nde mirar despu\xE9s",
  "cursorSet.next.about": "Indica por d\xF3nde empezar y ad\xF3nde ir despu\xE9s de una decisi\xF3n.",
  "cursorSet.use": "\xDAltimos 30 d\xEDas",
  "cursorSet.use.shown": "Mostrado",
  "cursorSet.use.followed": "Seguido",
  "cursorSet.use.closed": "Cerrado",
  "cursorSet.use.passed": "Pasado por alto",
  "cursorSet.use.took": "Seguirlo llev\xF3 {seconds} s de media.",
  "cursorSet.use.rest": "No se sabe si seguiste el resto ({n}).",
  "cursorSet.use.keep": "Guardar un registro de uso",
  "cursorSet.use.keep.about": "Guarda solo recuentos y tiempos, durante 30 d\xEDas, en este ordenador. Sin c\xF3digo, nombres de archivo ni texto. Al apagarlo tambi\xE9n se borra lo guardado.",
  "keys.open": "Cambiar atajos\u2026",
  "keys.title": "Atajos",
  "keys.help": "Elige una tecla y pulsa la nueva. Cambia al instante.",
  "keys.search": "Buscar acciones o teclas",
  "keys.noMatch": "Ning\xFAn atajo coincide.",
  "keys.move": "Moverse",
  "keys.decide": "Decidir",
  "keys.understand": "Entender",
  "keys.view": "Vista",
  "keys.press": "Pulsa una tecla\u2026",
  "keys.hint": "Pulsa la tecla nueva. Esc cancela.",
  "keys.refused": "{why} Esc cancela.",
  "keys.change": "Cambiar la tecla de {action}, ahora {key}",
  "keys.changed": "Cambiada",
  "keys.reset": "Restablecer la tecla de {action}",
  "keys.remove": "Quitar la tecla de {action}",
  "keys.none": "Sin tecla",
  "keys.inUse": "{key} se usa para {other}. Pulsa otra tecla.",
  "keys.fixed": "{key} siempre hace lo mismo en una revisi\xF3n. Pulsa otra tecla.",
  "keys.unusable": "Esta tecla no se puede usar. Pulsa una letra, un s\xEDmbolo o F1\u2013F24.",
  "keys.notSaved": "No se pudo guardar la tecla. Int\xE9ntalo de nuevo.",
  "keys.saved": "{action}: {key}",
  "keys.allReset": "Todas las teclas vuelven a sus valores predeterminados.",
  "keys.orcaFirst": "Las teclas que Orca usa primero, como {key}, no se pueden asignar.",
  "keys.resetAll": "Restablecer todo",
  "keys.resetConfirm": "Pulsa otra vez para restablecer {n, plural, one {# tecla} other {# teclas}}",
  "keys.taken": "{action} no tiene tecla: {key} se usa para {other}.",
  "keys.unread": "{action}: \xAB{text}\xBB, en los ajustes, no se puede usar.{key, select, none {} other { Por ahora funciona {key}.}}",
  "bar.status": "{selected, plural, =0 {} one {# seleccionada \xB7 } other {# seleccionadas \xB7 }}Decididas {decided} \xB7 quedan {left}",
  "bar.starting": "Preparando: {names}",
  "bar.starting.file": "archivo de revisi\xF3n",
  "cost.label": "Costo est.",
  "cost.estimate": "Estimaci\xF3n a precio de lista de la API, seg\xFAn lo informa claude CLI. Con una suscripci\xF3n no es lo que se te factura.",
  "cost.aria": "Desglose del costo estimado",
  "cost.head": "Costo estimado {usd}",
  "cost.col.model": "Modelo",
  "cost.col.calls": "Llamadas",
  "cost.col.tokens": "Tokens",
  "cost.col.cache": "Cach\xE9",
  "cost.col.time": "Tiempo",
  "cost.col.cost": "Costo",
  "cost.warm": "incl. {n, plural, one {# preparaci\xF3n} other {# preparaciones}} {usd}",
  "cost.seconds": "{s} s",
  "cost.none": "A\xFAn no hay llamadas al modelo.",
  "cost.where": "{estimate} Se acumula por archivo de revisi\xF3n y se queda en este dispositivo.",
  "source.cursor": "Cursor",
  "source.cursor\xB7pr": "Cursor \xB7 PR",
  "source.explain": "Explicaci\xF3n",
  "source.investigate": "Comprobaci\xF3n",
  "source.skills": "Lista de habilidades",
  "source.other": "Otros",
  "source.review": "Agente revisor",
  "source.fix": "Agente de correcci\xF3n",
  "summary.handOff": "Entregar al agente",
  "summary.accepted": "Aceptadas",
  "summary.dismissed": "Descartadas",
  "summary.comments": "Comentarios",
  "summary.undecided": "Sin decidir",
  "summary.unseen": "{n, plural, one {# archivo sin ver} other {# archivos sin ver}}",
  "summary.suggested": "{n} con cambio sugerido",
  "summary.undecidedJump": "Ir al primer hallazgo",
  "summary.showFiles": "{n, plural, one {Ver # archivo} other {Ver # archivos}}",
  "summary.nextUnchecked": "Siguiente archivo sin ver",
  "panel.widthAria": "Ancho de la lista",
  "panel.widthTitle": "Arrastra para cambiar el ancho",
  "panel.seenFiles": "Archivos vistos {seen}/{total}",
  "panel.cleanOpen": "Abrir los archivos sin observaciones",
  "panel.count": "por decidir \xB7 {agent} esperando al agente \xB7 {done} decididas",
  "row.places": "Misma causa, {n} lugares \xB7 {files}",
  "row.verify": "\u25D0 Revisa la correcci\xF3n",
  "row.answered": "\u2022 Respuesta nueva",
  "row.waiting": "\u22EF Esperando al agente",
  "sec.done": "{n} hechas",
  "sec.allDone": "\u2713 {level}: las {n} decididas",
  "fold.decided": "Decididas",
  "fold.drafts": "{n} por entregar",
  "fold.clean": "Archivos sin observaciones",
  "clean.unseen": "{n} sin ver",
  "clean.allSeen": "Todos vistos",
  "clean.seen": "Visto",
  "cursor.tag": "Agente",
  "cursor.basisHead": "Base (citada del diff, no generada)",
  "cursor.detailKeys": "Esc cerrar \xB7 Tab y luego Enter, o clic en la cita = su l\xEDnea",
  "cursor.quieter": "Me quedo en silencio en este PR",
  "cursor.preparing": "Preparando",
  "cursor.noCli": "claude CLI no est\xE1 disponible",
  "cursor.rulesOnly": "Cursor: solo gu\xEDa b\xE1sica",
  "cursor.rulesOnlyTitle": "{reason}. El cursor solo da la gu\xEDa b\xE1sica.",
  "cursor.explaining": "Escribiendo la explicaci\xF3n\u2026{what, select, none {} other { \xB7 {what}}}{n, plural, =0 {} =1 {} other { (intento #)}}",
  "start.finding": "Empieza por este hallazgo",
  "cursor.testGap": "{symbol}: sin cambios de pruebas asociados",
  "cursor.testGapReason": "Busca un cambio de pruebas que cubra este c\xF3digo.",
  "start.title": "\xBFPor d\xF3nde empezar?",
  "start.keys": "Clic = abrir \xB7 {n, plural, =1 {1} other {1\u2013#}} \xB7 Esc: no volver a mostrar",
  "selectionMarks.title": "Explicaciones",
  "selectionMarks.label": "Explicaciones: {mode}",
  "selectionMarks.tooltip": "Elige c\xF3mo mostrar las explicaciones en el c\xF3digo seleccionado ({key.marks})",
  "selectionMarks.count": "{n, plural, one {# explicaci\xF3n} other {# explicaciones}}",
  "selectionMarks.off": "Desactivadas",
  "selectionMarks.dot": "Puntos",
  "selectionMarks.highlight": "Resaltado",
  "selectionMarks.guide": "Aqu\xED tambi\xE9n cambias c\xF3mo se marcan las explicaciones ({key.marks}).",
  "selectionMarks.changed": "El c\xF3digo cambi\xF3",
  "help.again": "Ver la gu\xEDa otra vez",
  "level.label": "Gu\xEDa del cursor",
  "level.button": "Gu\xEDa del cursor: {level}",
  "level.title": "Nivel de gu\xEDa del cursor: {level} ({key.guideLevel})",
  "level.off": "Apagada",
  "level.quiet": "M\xEDnima",
  "level.normal": "Normal",
  "level.active": "Detallada",
  "level.help.off": "Oculta el cursor",
  "level.help.quiet": "Solo cuando la evidencia est\xE1 fuera de pantalla, tras una pausa larga y al final",
  "level.help.normal": "Tambi\xE9n al abrir una observaci\xF3n y despu\xE9s de cada decisi\xF3n",
  "level.help.active": "Tambi\xE9n res\xFAmenes de progreso y resaltado de la evidencia",
  "hint.btn.accept": "{key.accept} \xB7 Aceptar e ir a la siguiente",
  "hint.btn.dismiss": "{key.dismiss} \xB7 Descartar (motivo 1/2/3)",
  "hint.btn.ask": "{key.comment} \xB7 Comentar (pregunta o nota)",
  "hint.btn.explain": "{key.explain} \xB7 Paso a paso",
  "hint.btn.more": "{key.ask} \xB7 Preguntar o pedir una comprobaci\xF3n",
  "hint.bar.send": "\u2318\u21B5 \xB7 Terminar revisi\xF3n",
  "cue.levelGuide": "El cursor gu\xEDa a menudo. \xBFDemasiado? Elige M\xEDnima o Apagada aqu\xED, en Ajustes de vista ({key.guideLevel}).",
  "cue.evidence": "evidencia",
  "cue.unsure": "\xBFNo est\xE1s seguro? Pulsa {key.comment} para comentar y preguntar",
  "cue.lines": "Aqu\xED est\xE1n las l\xEDneas de evidencia. {key.accept} si es correcto, {key.dismiss} si no",
  "cue.allDone": "Todo decidido. Pulsa \u2318\u21B5 para terminar la revisi\xF3n",
  "cue.left": "Quedan {n}",
  "cue.filesAway": "{arrow} {n, plural, one {# archivo} other {# archivos}} {edge, select, top {arriba} other {abajo}}",
  "cue.linesAway": "{arrow} {n, plural, one {# l\xEDnea} other {# l\xEDneas}}",
  "cue.jump": "Enter para ir",
  "cue.retryFixed": "Aqu\xED se fija el n\xFAmero de reintentos",
  "cue.twoLines": "Estas dos l\xEDneas son la evidencia",
  "cue.askC": "\xBFNo est\xE1s seguro? Pulsa {key.comment} para preguntar",
  "cue.uses": "{n, plural, one {# uso} other {# usos}} en este diff",
  "cue.useOne": "Uno de {n} usos en este diff",
  "cue.flagged": "El hallazgo trata de este rango",
  "color.title": "Color del cursor",
  "color.purple": "Morado",
  "color.blue": "Azul",
  "color.teal": "Verde azulado",
  "color.green": "Verde",
  "color.amber": "\xC1mbar",
  "color.orange": "Naranja",
  "color.pink": "Rosa",
  "color.accent": "Acento del tema",
  "cue.usesDef": "{n, plural, one {# uso} other {# usos}} \xB7 a la definici\xF3n",
  "cue.value": "Antes {was} \u2192 ahora {now}",
  "cue.keyValue": "{key}: antes {was} \u2192 ahora {now}",
  "cue.findingHere": "Observaci\xF3n sobre estas l\xEDneas: {title}",
  "cue.ref": "Mencionado: {place}",
  "select.explanation": "Explicaci\xF3n de la selecci\xF3n",
  "select.reading": "Leyendo\u2026",
  "select.explainAgain": "Otra explicaci\xF3n",
  "select.retry": "Reintentar",
  "select.trace": "\xBFPor qu\xE9 est\xE1 aqu\xED?",
  "select.noHistory": "No se encontr\xF3 historial",
  "select.askAgent": "Preguntar al agente",
  "select.noAnswer": "La explicaci\xF3n no est\xE1 disponible.",
  "select.partial": "Solo se ha le\xEDdo parte de la selecci\xF3n.",
  "select.accepted": "Aceptado",
  "select.dismissed": "Descartado",
  "select.ask": "Preguntar sobre la selecci\xF3n",
  "select.askTitle": "Abre Preguntar con el texto seleccionado citado ({key.ask})",
  "tut.1": "{n, plural, one {# observaci\xF3n} other {# observaciones}} por decidir. Te las muestro en orden, de la m\xE1s importante a la menos {step} \xB7 Esc para saltar",
  "tut.drag": "Arrastra as\xED sobre el c\xF3digo que quieras entender. El agente lo explica al momento {step} \xB7 Esc para omitir",
  "tut.ask": "\xBFQuieres saber m\xE1s? Pulsa {key.ask} o el icono de interrogaci\xF3n junto al c\xF3digo para preguntar por este c\xF3digo {step}",
  "tut.question": "\xBFPor qu\xE9 hace falta este c\xF3digo?",
  "tut.example": "Hay una pregunta de ejemplo. Si la env\xEDas, la respuesta llega aqu\xED. Si solo practicas, Esc cierra {step}",
  "tut.own": "Al enviarla, la respuesta llega aqu\xED {step}",
  "tut.2": "Una observaci\xF3n es una afirmaci\xF3n sobre esta l\xEDnea. Mira el c\xF3digo y decide si se sostiene {step}",
  "tut.3": "{key.accept} para aceptar si se sostiene, {key.dismiss} para descartar si no. Prueba una ahora {step}",
  "tut.4": "Pasaste a la siguiente observaci\xF3n. \xBFTe equivocaste? {key.undo} lo deshace {step}",
  "tut.comment": "\xBFNo est\xE1s seguro? {key.comment} abre un comentario. 'Publicar y entregar' lo env\xEDa al agente y la observaci\xF3n muestra 'Esperando al agente' hasta que responda {step}",
  "tut.focus": "Para iluminar solo d\xF3nde mirar ahora, pulsa {key.focusView} o act\xEDvalo aqu\xED, en Ajustes de vista. Con {key.focusView} otra vez se desactiva {step}",
  "tut.5": "Cuando todo est\xE9 decidido, termina la revisi\xF3n aqu\xED. {key.guide} muestra la gu\xEDa otra vez {step}",
  "tut.pr.files": "Archivos cambiados. {key.nextFile}/{key.previousFile} para moverte; {key.viewed} o la casilla Visto lo marca como visto en GitHub {step} \xB7 Esc para omitir",
  "tut.pr.plus": "Pasa sobre un n\xFAmero de l\xEDnea para ver +, o arrastra por varias l\xEDneas, para escribir un comentario {step}",
  "tut.pr.threads": "Los comentarios, revisiones e hilos del PR. Pulsa la ubicaci\xF3n de un hilo para verlo en el c\xF3digo, y responde o resuelve all\xED {step}",
  "tut.pr.submit": "Los comentarios nuevos quedan pendientes y se env\xEDan aqu\xED como una revisi\xF3n: comentar, aprobar o pedir cambios {step}",
  "tut.pr.agent": "Abre una sesi\xF3n del agente para este PR y preg\xFAntale o p\xEDdele que lo corrija {step}",
  "tut.pr.open": "\u2318\u2325G abre otro pull request. {key.guide} muestra la gu\xEDa otra vez {step}",
  "fix.fixed": "Correcci\xF3n nueva",
  "fix.ok": "Correcci\xF3n correcta",
  "fix.reopen": "Pedir otra correcci\xF3n",
  "fix.okDone": "Correcci\xF3n confirmada",
  "fix.reopenedDone": "Devuelta para otra correcci\xF3n",
  "fix.say": "Mira la correcci\xF3n del agente y conf\xEDrmala o pide otra.",
  "fix.noChange": "No hace falta cambiar nada: {reason}",
  "fix.sayNoChange": "El agente no cambi\xF3 nada aqu\xED. Conf\xEDrmalo si est\xE1s de acuerdo o pide una correcci\xF3n.",
  "fix.okToast": "Correcci\xF3n confirmada.",
  "fix.reopenToast": "Vuelve al agente en la pr\xF3xima entrega.",
  "delta.since": "Desde la \xFAltima vez",
  "delta.fixed": "{n, plural, one {# correcci\xF3n nueva} other {# correcciones nuevas}}",
  "delta.answered": "{n, plural, one {# respuesta nueva} other {# respuestas nuevas}}",
  "delta.outside": "{n, plural, one {# l\xEDnea cambiada fuera de los hallazgos} other {# l\xEDneas cambiadas fuera de los hallazgos}}",
  "delta.next": "Siguiente novedad ({n})",
  "delta.clear": "Marcar todo como visto",
  "delta.outsideAt": "Fuera de los hallazgos \xB7 {path}:{line} (+{adds} \u2212{dels})",
  "delta.outsideCut": "Fuera de los hallazgos \xB7 {path}:{line} \xB7 demasiado grande para mostrarlo aqu\xED",
  "checks.pass": "Comprobaciones superadas",
  "checks.skipped": "Comprobaciones omitidas",
  "checks.fail": "{n, plural, one {# comprobaci\xF3n fall\xF3} other {# comprobaciones fallaron}}",
  "checks.pending": "Comprobaciones en curso",
  "checks.aria": "Comprobaciones del proyecto",
  "checks.agent": "Ejecutadas por el agente de correcci\xF3n \xB7 {time}",
  "checks.agentEarlier": "Ejecutadas por el agente de correcci\xF3n en un commit anterior \xB7 {time}",
  "checks.earlier": "Comprobaciones anteriores",
  "checks.github": "GitHub \xB7 PR de {head}",
  "checks.noGh": "No se muestran las comprobaciones de GitHub: no se encontr\xF3 gh.",
  "checks.st.pass": "superada",
  "checks.st.fail": "fall\xF3",
  "checks.st.pending": "en curso",
  "checks.st.skipped": "omitida",
  "bulk.desc": "Se pueden decidir juntas",
  "bulk.descInfo": "No necesitan correcci\xF3n",
  "bulk.accept": "Aceptar las {n}",
  "bulk.dismiss": "Descartar las {n}\u2026",
  "section.fix": "Por corregir",
  "section.decide": "Requiere una decisi\xF3n",
  "section.note": "Para tener en cuenta",
  "section.together": "Solo posible",
  "section.outside": "Visto fuera del cambio",
  "outside.desc": "Se listan, no se deciden",
  "part.background": "Contexto",
  "part.what": "Qu\xE9 pasa",
  "part.result": "Resultado",
  "part.fix": "Para corregirlo",
  "part.edit": "Edici\xF3n exacta \xB7 {place}",
  "basis.rule": "Regla",
  "basis.requirement": "Requisito",
  "basis.scenario": "Escenario",
  "basis.open": "Abrir la gu\xEDa",
  "conf.plausible": "Sin verificar",
  "conf.plausibleTitle": "El revisor no verific\xF3 esta observaci\xF3n",
  "agreed.badge": "tambi\xE9n {who}",
  "agreed.title": "Tambi\xE9n lo se\xF1al\xF3 {who}",
  "row.revisit": "Decidir de nuevo",
  "revisit.line": "Decisi\xF3n anterior: {decision} en {commit}. Este lugar cambi\xF3 desde entonces.",
  "revisit.similarHead": "Decisi\xF3n anterior",
  "revisit.similar": "Ya decidiste una observaci\xF3n parecida aqu\xED: \u201C{title}\u201D \u2014 {decision}. Puede ser otro problema.",
  "revisit.dismissed": "descartada ({reason})",
  "revisit.chose": "elegiste \u201C{choice}\u201D",
  "decide.say": "Elige una",
  "status.chosen": "\u2713 Elegido: {choice}",
  "toast.chosen": "Elegido: {choice} \xB7 {key.undo} para deshacer",
  "fix.serves": "Para: {title}",
  "fix.reason": "No responde a ninguna observaci\xF3n: {reason}",
  "fix.unexplained": "Sin explicar",
  "cue.looseFix": "Este cambio no responde a ninguna observaci\xF3n",
  "head.whatItDoes": "Qu\xE9 hace este cambio",
  "head.verdict": "Veredicto",
  "head.notChecked": "Sin comprobar",
  "head.aria": "Resumen de la revisi\xF3n",
  "welcome.title": "\xBFQu\xE9 quieres revisar primero?",
  "welcome.desc": "Abre un PR de GitHub o pide a un agente que revise tus cambios.",
  "welcome.github": "Ver un PR de GitHub",
  "welcome.ghDesc": "\xC1brelo directamente en Verdict.",
  "welcome.agent": "Pedir una revisi\xF3n a un agente",
  "welcome.agentDesc": "Revisa los cambios de esta rama y consulta aqu\xED el resultado.",
  "welcome.checking": "Comprobando\u2026",
  "welcome.ghReady": "Sesi\xF3n iniciada en GitHub CLI",
  "welcome.recheck": "Volver a comprobar",
  "welcome.ghAuth": "gh no ha iniciado sesi\xF3n en GitHub. Ejecuta gh auth login en una terminal y luego pulsa \xAB{recheck}\xBB.",
  "welcome.ghMissing": "GitHub CLI (gh) no est\xE1 instalado. Inst\xE1lalo con brew install gh en una terminal, ejecuta gh auth login y luego pulsa \xAB{recheck}\xBB.",
  "welcome.prInput": "URL o n\xFAmero del PR",
  "welcome.open": "Abrir",
  "welcome.start": "Iniciar revisi\xF3n con {agent}",
  "welcome.target": "Rama {branch} \xB7 Archivos modificados {count}",
  "welcome.noGit": "Este espacio de trabajo est\xE1 fuera de un repositorio Git.",
  "welcome.noChanges": "Esta rama no tiene cambios que revisar.",
  "welcome.working": "Revisi\xF3n en curso\u2026",
  "welcome.openReview": "Abrir revisi\xF3n",
  "welcome.keys": "Atajos de revisi\xF3n",
  "welcome.reopen": "Para volver, ejecuta {command} en la paleta de comandos",
  "welcome.docs": "Leer la gu\xEDa",
  "gh.err.noGh": "GitHub CLI (gh) no est\xE1 instalado. Inst\xE1lalo (brew install gh) y luego ejecuta gh auth login.",
  "gh.err.auth": "gh no ha iniciado sesi\xF3n en GitHub. Ejecuta gh auth login en una terminal y actualiza.",
  "gh.err.sso": "El SSO SAML de tu organizaci\xF3n bloquea el token de gh. Autor\xEDzalo para la organizaci\xF3n y actualiza: {url}",
  "gh.err.forbidden": "GitHub lo rechaz\xF3: {detail}",
  "gh.err.notFound": "No est\xE1 en GitHub, o la cuenta de gh no puede verlo: {detail}",
  "gh.err.rateLimited": "Se agot\xF3 el l\xEDmite de peticiones de GitHub. Vuelve a intentarlo despu\xE9s de las {at}.",
  "gh.err.network": "No se pudo conectar con GitHub: {detail}",
  "gh.err.invalid": "GitHub rechaz\xF3 la petici\xF3n: {detail}",
  "gh.err.graphql": "Error de GitHub: {detail}",
  "gh.err.stale": "El PR tiene commits nuevos (head {detail}). Actualiza antes de escribir; tu texto se conserva.",
  "gh.err.localAhead": "El diff de esta revisi\xF3n no es el head del PR ({detail}). Actualiza para seguir en el head del PR (antes haz push de tus commits); tu texto se conserva.",
  "gh.err.unknownOutcome": "No es seguro que llegara a GitHub ({detail}). Actualiza para comprobarlo antes de reenviar; tu texto se conserva.",
  "gh.err.changed": "Esto cambi\xF3 en GitHub desde que se mostr\xF3 aqu\xED, as\xED que no se envi\xF3 nada. Ahora se muestra lo \xFAltimo: rev\xEDsalo y vuelve a intentarlo. Tu texto se conserva.",
  "gh.err.busy": "Todav\xEDa se est\xE1 enviando la petici\xF3n anterior.",
  "gh.err.noPr": "Esta rama no tiene pull request en GitHub.",
  "gh.err.whichPr": "No est\xE1 claro a qu\xE9 pull request pertenece esta rama: {detail}. {gone, select, none {} other {La que elegiste, {gone}, ya no es de esta rama. }}{full, select, none {} other {{full} tiene demasiadas pull requests abiertas desde ramas con este nombre para leerlas todas. }}{shown, plural, =0 {} other {Se muestran las primeras # opciones. }}Elige una o \xE1brela por su URL.",
  "gh.err.account": "gh usa ahora la cuenta {detail}, no la que ley\xF3 esta PR, as\xED que no se envi\xF3 nada. Lo que escribiste queda con la cuenta anterior: vuelve a aparecer aqu\xED cuando gh use esa cuenta.",
  "gh.err.oldDraft": "Tu revisi\xF3n pendiente se empez\xF3 en un commit anterior ({detail}): sus comentarios est\xE1n en las l\xEDneas de ese commit y no se envi\xF3 nada. Desc\xE1rtala (Enviar revisi\xF3n \u2192 Descartar) o env\xEDala en GitHub y vuelve a intentarlo. Tu texto se conserva.",
  "gh.err.draftCommit": "GitHub no indica en qu\xE9 commit est\xE1 tu revisi\xF3n pendiente, as\xED que no se envi\xF3 nada. Desc\xE1rtala (Enviar revisi\xF3n \u2192 Descartar) o env\xEDala en GitHub y vuelve a intentarlo. Tu texto se conserva.",
  "gh.err.draftLarge": "Tu revisi\xF3n pendiente tiene {detail} comentarios, m\xE1s de los que Verdict puede comprobar en una lectura, as\xED que no se envi\xF3 nada. Env\xEDala o desc\xE1rtala en GitHub. Tu texto se conserva.",
  "gh.err.mergeChanged": "Las condiciones de fusi\xF3n cambiaron en GitHub desde que se mostraron aqu\xED, as\xED que no se fusion\xF3 nada. Actualiza, compru\xE9balas e int\xE9ntalo de nuevo.",
  "gh.err.mergePolicy": "No se pudieron leer las reglas de fusi\xF3n de {detail}, as\xED que no se ofrece ning\xFAn m\xE9todo.",
  "gh.err.mergeBypass": "Puedes omitir las reglas de {detail}, y una fusi\xF3n desde aqu\xED podr\xEDa saltarse una sin avisar. Fusi\xF3nalo en GitHub.",
  "gh.badUrl": "Eso no es un pull request: usa una URL de PR, owner/repo#123, owner/repo 123 o 123.",
  "gh.noRepo": "gh no encuentra un repo de GitHub en este espacio de trabajo: escribe owner/repo#123.",
  "file.renamedFrom": "desde {path}",
  "moved.to": "Movido a {place}",
  "moved.from": "Movido desde {place}",
  "moved.toFile": "Movido a otro archivo",
  "moved.fromFile": "Movido desde otro archivo",
  "moved.toHere": "Movido a otro lugar de este archivo",
  "moved.fromHere": "Movido desde otro lugar de este archivo",
  "moved.changed": "{changed} de {n} l\xEDneas con cambios",
  "moved.same": "Ninguna l\xEDnea cambi\xF3",
  "moved.short": "{changed}/{n} con cambios",
  "moved.seeNew": "Ver lugar nuevo",
  "moved.seeOld": "Ver lugar original",
  "screens.button": "Pantallas {n}",
  "screens.title": "Im\xE1genes de antes y despu\xE9s de las pantallas que cambia este archivo",
  "screens.views": "C\xF3mo comparar",
  "screens.view.side": "En paralelo",
  "screens.view.swipe": "Deslizar",
  "screens.view.changes": "Cambios",
  "screens.before": "Antes",
  "screens.after": "Despu\xE9s",
  "screens.added": "Imagen nueva: no hay un antes.",
  "screens.deleted": "Imagen eliminada: no hay un despu\xE9s.",
  "screens.areas": "{n, plural, one {# zona cambiada} other {# zonas cambiadas}}",
  "screens.same": "Sin diferencias visibles",
  "screens.same.frames": "Solo se compar\xF3 el primer fotograma: igual",
  "screens.same.colours": "Igual, sin contar peque\xF1os cambios de color",
  "screens.same.both": "Solo se compar\xF3 el primer fotograma: igual, sin contar peque\xF1os cambios de color",
  "screens.uncompared": "No se pudieron comparar las im\xE1genes",
  "screens.split": "L\xEDnea entre antes y despu\xE9s",
  "screens.previous": "Imagen anterior",
  "screens.next": "Imagen siguiente",
  "screens.reading": "Leyendo las im\xE1genes\u2026",
  "screens.failed": "No se pudo leer la imagen.",
  "screens.never": "Esta imagen no se puede mostrar aqu\xED. Verdict muestra PNG, JPEG, GIF y WebP de hasta 5 MiB y 50 millones de p\xEDxeles.",
  "make.button": "Crear im\xE1genes de antes y despu\xE9s",
  "make.title": "Im\xE1genes de antes y despu\xE9s, creadas con el Storybook del proyecto",
  "make.making": "Creando im\xE1genes\u2026",
  "make.note": "Esto ejecuta el c\xF3digo del pull request en este equipo: se instalan sus paquetes y se compila su Storybook, antes y despu\xE9s del cambio, en carpetas temporales. Tarda unos minutos; puedes seguir revisando.",
  "make.reach.mac": "Un sandbox mantiene el c\xF3digo lejos de tus otros archivos, tus sesiones y otros programas. Mientras instala paquetes accede a internet y a tu red local, y podr\xEDa enviar fuera el c\xF3digo fuente del pull request y los paquetes copiados de tu checkout. Los scripts de instalaci\xF3n solo se ejecutan si la compilaci\xF3n falla sin ellos. Un proceso puede quedarse despu\xE9s, en el sandbox y sin red.",
  "make.reach.linux": "Un sandbox mantiene el c\xF3digo lejos de tus otros archivos y tus sesiones. Mientras instala paquetes accede a internet, a tu red local y a los servidores de este equipo, y podr\xEDa enviar fuera el c\xF3digo fuente del pull request y los paquetes copiados de tu checkout. Los scripts de instalaci\xF3n solo se ejecutan si la compilaci\xF3n falla sin ellos.",
  "make.run": "Ejecutar y crear",
  "make.stop": "Detener",
  "make.meanwhile": "Puedes seguir revisando. Contin\xFAa aunque salgas de la pesta\xF1a.",
  "make.made": "Las im\xE1genes est\xE1n listas.",
  "make.none": "Esta ejecuci\xF3n no cre\xF3 ninguna imagen de este archivo: Storybook no incluye su historia, o se lleg\xF3 al l\xEDmite de 60 historias. Cr\xE9alas desde aqu\xED para empezar por este archivo.",
  "make.stopped": "Detenido. No se guard\xF3 nada.",
  "make.output": "Salida de las herramientas del proyecto",
  "make.unstable": "No estable",
  "make.unstableTitle": "Dos im\xE1genes del mismo commit salieron distintas, as\xED que lo que difiere aqu\xED puede no deberse al cambio.",
  "make.step.files": "Escribiendo ambos commits en carpetas de trabajo",
  "make.step.install": "Instalando paquetes",
  "make.step.scripts": "Ejecutando los scripts de instalaci\xF3n de los paquetes",
  "make.step.build": "Compilando Storybook",
  "make.step.pictures": "Tomando im\xE1genes",
  "make.lacks.sandbox": "Crear im\xE1genes necesita un sandbox para el c\xF3digo del pull request: macOS, o Linux con bubblewrap (bwrap) instalado. Despu\xE9s, vuelve a abrir la revisi\xF3n.",
  "make.lacks.browser": "Crear im\xE1genes necesita Chrome, Edge, Brave o Chromium en este equipo. Despu\xE9s, vuelve a abrir la revisi\xF3n.",
  "make.lacks.node": "Crear im\xE1genes necesita Node.js en este equipo. Despu\xE9s, vuelve a abrir la revisi\xF3n.",
  "make.failed.busy": "Se est\xE1n creando otras im\xE1genes. Int\xE9ntalo de nuevo cuando terminen.",
  "make.failed.browser": "El navegador se cerr\xF3 o no respondi\xF3.",
  "make.failed.node": "No se encontr\xF3 Node.js en este equipo.",
  "make.failed.files": "No se pudieron escribir los dos commits en carpetas de trabajo.",
  "make.failed.lock": "El proyecto no tiene lockfile, as\xED que no se pueden instalar sus paquetes tal como los define.",
  "make.failed.tool": "Bun todav\xEDa no se puede usar: Verdict admite npm, Yarn y pnpm.",
  "make.failed.corepack": "Aqu\xED Yarn y pnpm necesitan Corepack. Inst\xE1lalo (`npm install -g corepack`) e int\xE9ntalo de nuevo.",
  "make.failed.install": "No se pudieron instalar los paquetes. No se puede usar un registro privado, ya que el c\xF3digo no recibe tus sesiones. En su lugar se usan los paquetes de un checkout con el mismo lockfile, si se instalaron despu\xE9s del \xFAltimo cambio de ese lockfile.",
  "make.failed.scripts": "La compilaci\xF3n fall\xF3 sin los scripts de instalaci\xF3n de los paquetes. Ejec\xFAtala para probar con ellos.",
  "make.failed.build": "No se pudo compilar Storybook.",
  "make.failed.refused": "La compilaci\xF3n intent\xF3 algo que el sandbox no permite, como la red o archivos fuera de su carpeta de trabajo.",
  "make.failed.storybook": "El proyecto no tiene Storybook 7 o posterior.",
  "make.failed.stories": "Storybook se compil\xF3, pero no contiene estas historias.",
  "make.failed.time": "Tard\xF3 m\xE1s de 20 minutos y se termin\xF3.",
  "make.failed.memory": "Us\xF3 m\xE1s de 4 GB de memoria y se termin\xF3.",
  "make.failed.other": "No se pudieron crear las im\xE1genes.",
  "file.note.binary": "Archivo binario: no hay l\xEDneas que mostrar ni comentar.",
  "file.note.missing": "El diff de este archivo no est\xE1 aqu\xED: GitHub no envi\xF3 su parche, o el PR es demasiado grande para un solo archivo de revisi\xF3n. \xC1brelo en GitHub.",
  "file.note.renamed": "Renombrado sin cambios.",
  "file.note.rebuilt": "diff reconstruido",
  "file.note.rebuiltTitle": "GitHub no envi\xF3 parche; este diff se reconstruy\xF3 con los archivos base y head. GitHub puede rechazar comentarios en l\xEDneas fuera de su propio diff.",
  "gh.loading": "GitHub: cargando el PR\u2026",
  "gh.failed": "GitHub: sin conexi\xF3n",
  "gh.cachedReadFailed": "No se pudo actualizar la solicitud de cambios. Los datos mostrados pueden estar desactualizados.",
  "gh.readFailed": "No se pudo cargar la informaci\xF3n de la solicitud de cambios.",
  "gh.retry": "Reintentar",
  "gh.refresh": "Actualizar desde GitHub",
  "gh.changePr": "Cambiar PR",
  "gh.changePrTitle": "Elegir otra pull request a la que pertenece esta rama",
  "gh.pickPr": "Elige la pull request de esta revisi\xF3n:",
  "gh.onlyPr": "Ninguna otra pull request corresponde a esta rama.",
  "gh.openInBrowser": "Abrir la PR #{n} en el navegador",
  "gh.sending": "Enviando a GitHub\u2026",
  "gh.reconciled": "Se cort\xF3 la conexi\xF3n, pero GitHub muestra que se aplic\xF3.",
  "gh.pr.open": "Abierto",
  "gh.pr.draft": "Borrador",
  "gh.pr.closed": "Cerrado",
  "gh.pr.merged": "Fusionado",
  "gh.decision.APPROVED": "Aprobado",
  "gh.decision.CHANGES_REQUESTED": "Cambios solicitados",
  "gh.decision.REVIEW_REQUIRED": "Revisi\xF3n requerida",
  "gh.pendingSubmit": "{n} pendientes \xB7 Enviar revisi\xF3n",
  "gh.capped": "GitHub lista como m\xE1ximo 3.000 archivos: se muestran {shown} de {total}. El resto no est\xE1 en esta revisi\xF3n.",
  "gh.headMoved": "El PR tiene commits nuevos (head {head}; esta revisi\xF3n muestra {mine}), as\xED que los comentarios de l\xEDnea est\xE1n bloqueados. Actualiza para seguir en el diff nuevo conservando tus decisiones y tu texto.",
  "gh.rebuild": "Actualizar",
  "gh.headDiffers": "El diff de esta revisi\xF3n no es el head del PR en GitHub (commits nuevos en el PR, la rama local va atr\xE1s, o el agente escribi\xF3 este diff), as\xED que los comentarios de l\xEDnea est\xE1n bloqueados. Actualiza para seguir en el head del PR conservando tus decisiones y tu texto.",
  "gh.unpushed": "{n, plural, one {La rama local tiene un commit} other {La rama local tiene # commits}} que GitHub no tiene, as\xED que esta revisi\xF3n muestra c\xF3digo que el PR no tiene. Haz push y actualiza. Hasta entonces los comentarios de l\xEDnea est\xE1n bloqueados.",
  "gh.refreshed": "Ahora en el head del PR. {n, plural, one {Cambi\xF3 un archivo; se quit\xF3 su marca de visto} other {Cambiaron # archivos; se quitaron sus marcas de visto}}: {list}",
  "gh.refreshedSame": "Ahora en el head del PR. El diff de ning\xFAn archivo cambi\xF3.",
  "gh.refreshRaced": "El diff de la revisi\xF3n sigui\xF3 cambiando mientras se actualizaba (un agente u otra pesta\xF1a la est\xE1 escribiendo). Actualiza de nuevo cuando termine.",
  "gh.diffMoved": "El diff de la revisi\xF3n cambi\xF3 mientras se comprobaba, as\xED que no se envi\xF3 nada. Tu texto se conserva: mira d\xF3nde est\xE1 ahora y env\xEDalo de nuevo.",
  "gh.prLoading": "La pull request de esta revisi\xF3n a\xFAn se est\xE1 cargando, as\xED que no se envi\xF3 nada. Tu texto se conserva: env\xEDalo de nuevo cuando est\xE9 lista.",
  "gh.linesUnread": "Las l\xEDneas de este archivo a\xFAn no est\xE1n aqu\xED, as\xED que no se envi\xF3 nada. Tu texto conserva su lugar: actualiza, o c\xF3pialo en un comentario de archivo.",
  "gh.refreshedApart": "Algunos hallazgos apuntan a l\xEDneas que el diff nuevo ya no muestra, as\xED que el head nuevo se abri\xF3 como revisi\xF3n aparte; esta queda como estaba.",
  "gh.refreshedBig": "Con las l\xEDneas que tienen hallazgos, notas y cuadros abiertos, el diff nuevo supera lo que admite un archivo de revisi\xF3n (8 MiB), as\xED que no se cambi\xF3. Esta revisi\xF3n queda como estaba.",
  "gh.notReady": "GitHub a\xFAn no se ha cargado.",
  "gh.conversation": "Conversaci\xF3n",
  "gh.noConversation": "A\xFAn no hay comentarios ni hilos",
  "gh.kind.comment": "Comentario",
  "gh.kind.thread": "Hilo",
  "gh.review.APPROVED": "Aprob\xF3",
  "gh.review.CHANGES_REQUESTED": "Solicit\xF3 cambios",
  "gh.review.COMMENTED": "Coment\xF3",
  "gh.review.DISMISSED": "Revisi\xF3n descartada",
  "gh.replies": "{n, plural, one {# respuesta} other {# respuestas}}",
  "gh.hidden": "Comentario oculto en GitHub ({reason})",
  "gh.toCode": "Ver en el c\xF3digo",
  "gh.toCodeNow": "Escrito sobre c\xF3digo anterior. Va a la misma l\xEDnea tal como est\xE1 ahora.",
  "gh.toFile": "No es seguro cu\xE1l es la l\xEDnea: abre solo el archivo",
  "gh.moreCode": "Ver m\xE1s c\xF3digo",
  "gh.lessCode": "Ver menos c\xF3digo",
  "gh.codeLines": "{n, plural, one {# l\xEDnea de c\xF3digo} other {# l\xEDneas de c\xF3digo}}",
  "gh.wide": "Ver en grande",
  "gh.wideHere": "Abierto a la derecha",
  "gh.backToCode": "Volver al c\xF3digo",
  "gh.unread.comments": "No se pudieron leer los comentarios generales.",
  "gh.unread.reviews": "No se pudieron leer los res\xFAmenes de las revisiones.",
  "gh.unread.slow": "GitHub a\xFAn los est\xE1 enviando. Mientras tanto se muestra el resto; int\xE9ntalo de nuevo en un momento.",
  "gh.state.unresolved": "Sin resolver",
  "gh.state.outdated": "Desactualizados",
  "gh.state.resolved": "Resueltos",
  "gh.resolvedReadOnly": "Abre la PR en un \xE1rbol de trabajo para responder o reabrir este hilo.",
  "gh.apart.unanchored": "Sin l\xEDnea actual",
  "gh.apart.headDiffers": "Otra versi\xF3n",
  "gh.apart.noFile": "Archivo fuera de esta revisi\xF3n",
  "gh.originalHunk": "El c\xF3digo sobre el que se escribi\xF3 este hilo",
  "gh.threadAria": "Hilo de GitHub en {where}, {state}",
  "gh.left": "antiguo",
  "gh.ghost": "usuario eliminado",
  "gh.authorBadge": "Autor",
  "gh.pendingBadge": "Pendiente",
  "gh.edit": "Editar",
  "gh.delete": "Eliminar",
  "gh.save": "Guardar",
  "gh.editPlaceholder": "Edita el comentario (Markdown)",
  "gh.expand": "Mostrar",
  "gh.fold": "Ocultar",
  "gh.resolve": "Resolver",
  "gh.unresolve": "Reabrir",
  "gh.reply": "Responder",
  "gh.replyNow": "Responder (se publica ya)",
  "gh.replyPending": "Responder (se a\xF1ade a tu revisi\xF3n pendiente)",
  "gh.replyKept": "Respuesta: tu texto sigue aqu\xED",
  "gh.replyNowHint": "Se publica al instante; todos en el PR lo ven.",
  "gh.replyPendingHint": "Entra en tu revisi\xF3n pendiente; los dem\xE1s lo ven al enviarla.",
  "gh.replySuggested": "Respuesta sugerida: {text} En el cuadro de respuesta vac\xEDo, pulsa Tab para usarla o Esc para ocultarla.",
  "gh.replyUse": "Usar la respuesta sugerida (Tab)",
  "gh.comment": "Comentar",
  "gh.commentTitle": "Comentar las l\xEDneas seleccionadas (se a\xF1ade a tu revisi\xF3n pendiente)",
  "gh.crossHunk": "Un comentario no puede abarcar dos hunks",
  "gh.notInDiff": "Esa l\xEDnea no est\xE1 en el diff de GitHub: ser\xE1 un comentario de archivo.",
  "gh.newComment": "Nuevo comentario \xB7 {where}",
  "gh.composeAria": "Nuevo comentario de GitHub en {where}",
  "gh.composePlaceholder": "Escribe un comentario (Markdown). No se publica nada hasta que env\xEDes la revisi\xF3n.",
  "gh.pendingHint": "Se a\xF1ade a tu revisi\xF3n pendiente: solo t\xFA lo ves hasta enviarla.",
  "gh.commentOnLine": "Comentar la l\xEDnea {from}",
  "gh.commentOnLines": "Comentar las l\xEDneas {from} a {to}",
  "gh.askOnLine": "Preguntar por la l\xEDnea {from}",
  "gh.askOnLines": "Preguntar por las l\xEDneas {from} a {to}",
  "gh.askPlaceholder": "Pregunta al agente por estas l\xEDneas",
  "gh.askHint": "El agente responde sobre estas l\xEDneas.",
  "gh.singleHint": "Un comentario \xFAnico se publica ya; Iniciar revisi\xF3n lo deja pendiente hasta que la env\xEDes.",
  "gh.addSingle": "A\xF1adir comentario \xFAnico",
  "gh.startReview": "Iniciar revisi\xF3n",
  "gh.addReviewComment": "A\xF1adir comentario de revisi\xF3n",
  "gh.fileComment": "archivo",
  "gh.commentFile": "Comentar todo el archivo",
  "gh.askFile": "Preguntar por todo el archivo",
  "gh.askOnFile": "Preguntar por todo el archivo {path}",
  "gh.askFilePlaceholder": "Pregunta al agente por este archivo",
  "gh.askFileHint": "La respuesta aparece aqu\xED.",
  "gh.lostText": "Texto sin enviar",
  "gh.lostThread": "Comentario o hilo eliminado",
  "gh.lostTextHint": "Su lugar ya no est\xE1 en el pull request. Copia lo que necesites y desc\xE1rtalo.",
  "storage.full": "El almacenamiento de Verdict en este equipo est\xE1 lleno y todas sus revisiones est\xE1n en uso. La posici\xF3n de lectura, los archivos vistos y los costes no se guardar\xE1n hasta que alguna lleve un d\xEDa sin usarse.",
  "draft.failed": "No se pudo guardar este borrador en este equipo. {detail}",
  "draft.tooLong": "El borrador es demasiado largo para guardarlo. Copia el texto antes de salir de la pesta\xF1a.",
  "box.unknownHint": "Resultado del env\xEDo desconocido. El texto se conserva aqu\xED hasta que aparezca la pregunta guardada.",
  "box.lostHint": "Ya no tiene lugar en esta revisi\xF3n. Copia lo que necesites y desc\xE1rtalo.",
  "box.otherHint": "Escrito en otra revisi\xF3n. Vuelve a su sitio cuando esa revisi\xF3n est\xE9 abierta. Copia lo que necesites o desc\xE1rtalo.",
  "box.noteHint": "Nota de descarte para otros hallazgos, no los elegidos ahora. Vuelve cuando descartes exactamente esos.",
  "box.keysHeld": "El cuadro donde escrib\xEDas ya no est\xE1 aqu\xED. Pulsa Esc o haz clic para usar las teclas.",
  "gh.lostTextDiscard": "Descartar texto",
  "gh.away": "{n, plural, one {# borrador sin enviar} other {# borradores sin enviar}}",
  "gh.awayAccount": "cuenta {account}",
  "gh.copy": "Copiar",
  "gh.copied": "Copiado.",
  "gh.viewed": "Visto",
  "gh.viewedTitle": "Marcar como visto en GitHub",
  "gh.dismissed": "Cambi\xF3 tras verlo",
  "gh.dismissedTitle": "Lo marcaste como visto y luego cambi\xF3: vuelve a mirarlo.",
  "gh.toPr": "Como comentario del PR",
  "gh.toPrTitle": "Abre un comentario de GitHub con el texto de esta observaci\xF3n para que lo edites; solo entra en tu revisi\xF3n pendiente cuando lo a\xF1ades.",
  "gh.suggestion": "Cambio sugerido",
  "gh.submitTitle": "Enviar revisi\xF3n",
  "gh.submitPending": "{n, plural, one {Se publica # comentario pendiente} other {Se publican # comentarios pendientes}} con ella.",
  "gh.submitNoPending": "No hay comentarios pendientes: solo se publica el resumen de abajo.",
  "gh.submitUnsent": "{n, plural, one {# comentario sin enviar no forma} other {# comentarios sin enviar no forman}} parte de esta revisi\xF3n.",
  "gh.submitUnsentShow": "Ver comentario",
  "gh.submitPlaceholder": "Resumen (opcional para Comentar; Markdown)",
  "gh.event.COMMENT": "Comentar",
  "gh.event.APPROVE": "Aprobar",
  "gh.event.REQUEST_CHANGES": "Solicitar cambios",
  "gh.eventDesc.COMMENT": "Opini\xF3n sin aprobar.",
  "gh.eventDesc.APPROVE": "Aprueba fusionar estos cambios.",
  "gh.eventDesc.REQUEST_CHANGES": "Opini\xF3n que debe atenderse antes de fusionar.",
  "gh.submit": "Enviar revisi\xF3n",
  "gh.merge.MERGE": "Crear commit de fusi\xF3n",
  "gh.merge.SQUASH": "Squash y fusionar",
  "gh.merge.REBASE": "Rebase y fusionar",
  "gh.merge.title.MERGE": "\xBFFusionar #{n} con un commit de fusi\xF3n?",
  "gh.merge.title.SQUASH": "\xBFHacer squash y fusionar #{n}?",
  "gh.merge.title.REBASE": "\xBFHacer rebase y fusionar #{n}?",
  "gh.merge.choose": "Elegir c\xF3mo fusionar",
  "gh.merge.queue": "A\xF1adir a la cola de fusi\xF3n en GitHub",
  "gh.merge.queued": "En la cola de fusi\xF3n",
  "gh.merge.none": "Las reglas de esta rama no permiten ning\xFAn m\xE9todo de fusi\xF3n.",
  "gh.merge.why.conflicts": "Conflictos con la rama base",
  "gh.merge.why.changes": "Cambios solicitados",
  "gh.merge.why.approvals": "Faltan aprobaciones",
  "gh.merge.why.failed": "{n, plural, one {# comprobaci\xF3n obligatoria fallida} other {# comprobaciones obligatorias fallidas}}",
  "gh.merge.why.running": "{n, plural, one {# comprobaci\xF3n obligatoria sin terminar} other {# comprobaciones obligatorias sin terminar}}",
  "gh.merge.why.threads": "{n, plural, one {# conversaci\xF3n sin resolver} other {# conversaciones sin resolver}}",
  "gh.merge.why.behind": "Por detr\xE1s de la rama base",
  "gh.merge.why.checking": "Comprobando si se puede fusionar",
  "gh.merge.why.blocked": "Bloqueado por una regla de GitHub",
  "gh.merge.why.moved": "La revisi\xF3n no est\xE1 en el \xFAltimo commit de la PR: actualiza",
  "gh.merge.why.method": "Este m\xE9todo ya no est\xE1 permitido. Cancela y elige de nuevo.",
  "gh.merge.why.changed": "Las condiciones de fusi\xF3n cambiaron despu\xE9s de abrir esto. Cancela y rev\xEDsalas de nuevo.",
  "gh.merge.why.unknown": "La fusi\xF3n se envi\xF3, pero a\xFAn no se conoce el resultado. Se sigue consultando GitHub.",
  "gh.merge.over": "GitHub sigue mostrando este PR abierto, as\xED que, por lo que se puede ver, no se fusion\xF3. Puedes fusionarlo de nuevo.",
  "gh.merge.unapproved": "A\xFAn no hay aprobaci\xF3n de alguien con permiso de escritura",
  "gh.merge.older": "Se a\xF1adieron commits despu\xE9s de la aprobaci\xF3n.",
  "gh.merge.checks": "{n, plural, =0 {Ninguna comprobaci\xF3n superada} one {# comprobaci\xF3n superada} other {# comprobaciones superadas}}",
  "gh.merge.running": "{n} en curso",
  "gh.merge.approvals": "{n, plural, one {# aprobaci\xF3n} other {# aprobaciones}}",
  "gh.merge.noConflicts": "Sin conflictos",
  "gh.merge.optional": "Comprobaciones opcionales fallidas: {names}",
  "gh.merge.pending": "{n, plural, one {Hay # comentario pendiente sin enviar. Fusionar no lo publica.} other {Hay # comentarios pendientes sin enviar. Fusionar no los publica.}}",
  "gh.discard": "Descartar revisi\xF3n pendiente",
  "gh.discardConfirm": "Pulsa otra vez para borrar {n} comentarios pendientes",
  "gh.openTitle": "Abrir un pull request",
  "gh.openDesc": "Pega la URL de un PR, o escribe owner/repo#123, owner/repo 123, o solo 123 para el repo de este espacio de trabajo.",
  "gh.local.open": "Abrir como worktree local",
  "gh.local.remote": "Ver sin checkout",
  "gh.local.noProject": "Ning\xFAn proyecto de Orca tiene {repo} como remoto, as\xED que no se puede abrir como worktree local. Puedes verlo sin checkout.",
  "gh.local.pick": "Varios proyectos de Orca tienen {repo} como remoto. Elige uno.",
  "gh.local.project": "Proyecto",
  "gh.local.existing": "El espacio de trabajo {name} ya est\xE1 en la rama de este PR; se abre all\xED.",
  "gh.local.forkPush": "PR de un fork: los push van a la rama del fork del autor (permite ediciones de mantenedores).",
  "gh.local.forkNoPush": "PR de un fork y el autor no permite ediciones de mantenedores: tus push no llegar\xE1n al PR.",
  "ask.changeTitle": "\xBFAplicar estos cambios al PR?",
  "ask.changeAwaiting": "Esperando tu aprobaci\xF3n",
  "ask.changeNew": "Crear un \xE1rbol de trabajo para {agent}",
  "ask.changePush": "Crear un commit y enviarlo a {branch} en {repo}",
  "ask.changeCommit": "Crear un commit local",
  "ask.changeApprovePush": "Aprobar y enviar",
  "ask.changeApprove": "Aprobar e iniciar los cambios",
  "ask.changeSending": "Enviando la solicitud a {agent}\u2026",
  "ask.changeWorking": "Trabajando en la solicitud",
  "ask.changeCancelled": "Solicitud de cambios cancelada",
  "ask.changeHead": "El PR cambi\xF3. Actualiza la revisi\xF3n y vuelve a preguntar.",
  "ask.changeDone.fetch": "\xDAltimo commit del PR obtenido",
  "ask.changeDone.create": "Espacio de trabajo creado",
  "ask.changeDone.checkout": "Rama del PR activa",
  "ask.changeDone.send": "Solicitud enviada",
  "ask.changeLocalOnly": "No se pudo confirmar el permiso de env\xEDo. Los cambios se quedan en local.",
  "ask.changeExisting": "Una sesi\xF3n nueva de {agent} trabaja en el espacio de trabajo {name}",
  "ask.changeBusy": "{agent} est\xE1 trabajando en este espacio de trabajo. Podr\xE1s aprobar cuando termine.",
  "ask.changeBehind": "El espacio de trabajo {workspace} est\xE1 por detr\xE1s del PR. Ponlo al d\xEDa con el \xFAltimo commit del PR y vuelve a intentarlo.",
  "ask.changeAhead": "El push tambi\xE9n incluye los commits locales de este espacio de trabajo ({n}):",
  "ask.changeDirty": "Este espacio de trabajo tiene cambios sin commit. Se indica al agente que no los incluya.",
  "ask.changeExpired": "Esta propuesta ya no se puede aprobar. Vuelve a preguntar.",
  "ask.changeAgain": "Algo cambi\xF3 antes de la aprobaci\xF3n y no se envi\xF3 nada. Revisa la solicitud de abajo y apru\xE9bala de nuevo.",
  "ask.changeNotSaved": "No se pudo guardar. No se envi\xF3 nada al agente. Vuelve a intentarlo.",
  "gh.local.step.fetch": "Obteniendo el head del PR\u2026",
  "gh.local.step.create": "Creando el espacio de trabajo (se ejecuta el setup)\u2026",
  "gh.local.step.checkout": "Haciendo checkout de la rama del PR\u2026",
  "gh.local.step.open": "Abriendo la revisi\xF3n\u2026",
  "gh.local.done": "Se abri\xF3 la revisi\xF3n en el worktree local.",
  "gh.local.lost": "No se encontr\xF3 el nuevo espacio de trabajo.",
  "gh.local.looking": "Buscando el PR\u2026",
  "gh.openUrlAria": "URL del pull request",
  "gh.opening": "Leyendo el PR desde GitHub\u2026",
  "gh.opened": "Abierto en una pesta\xF1a nueva.",
  "tabs.aria": "Lista",
  "behavior.title": "Cambios de comportamiento",
  "behavior.ask": "Pregunta al agente por este cambio",
  "tabs.findings": "Observaciones {n}",
  "tabs.files": "Archivos {n}",
  "tabs.conversation": "Conversaci\xF3n {n}",
  "order.title": "Orden de revisi\xF3n",
  "order.collapse": "Contraer mapa",
  "order.expand": "Expandir mapa",
  "order.current": "Actual",
  "order.viewed": "Visto",
  "order.more": "{n} m\xE1s",
  "order.startTitle": "Por d\xF3nde empezar",
  "order.intro": "Abre el mapa para ver c\xF3mo se relacionan los archivos.",
  "order.show": "Ver el mapa",
  "order.start": "Empezar por el primer archivo",
  "order.later": "M\xE1s tarde",
  "order.first": "Ver primero",
  "order.types": "Tipos y API",
  "order.typesReason": "Revisa los contratos que definen el cambio.",
  "order.core": "L\xF3gica principal",
  "order.coreReason": "Revisa c\xF3mo cambia el comportamiento.",
  "order.callers": "C\xF3digo que lo usa",
  "order.callersReason": "Revisa d\xF3nde se usa el comportamiento nuevo.",
  "order.tests": "Pruebas",
  "order.testsReason": "Comprueba qu\xE9 casos cubre el cambio.",
  "order.skim": "Revisi\xF3n r\xE1pida",
  "order.skimReason": "Repasa los archivos generados, de bloqueo, los mocks, las stories, las im\xE1genes, los renombrados y los cambios de importaci\xF3n.",
  "files.viewedAria": "Visto en GitHub: {path} ({key.viewed})",
  "files.threads": "{n, plural, one {# hilo abierto} other {# hilos abiertos}}",
  "agent.choose": "Elegir agente y modelo",
  "agent.openChoice": "Abrir {agent}",
  "agent.opening": "Abriendo {agent}\u2026",
  "agent.searchChoice": "Buscar agentes y modelos",
  "agent.modelDefault": "Predeterminado",
  "agent.effort": "Esfuerzo",
  "agent.loadingList": "Cargando agentes\u2026",
  "agent.loadingModels": "Cargando modelos\u2026",
  "agent.modelsMissing": "No se pudieron leer los modelos de este agente.",
  "agent.listMissing": "No se pudo leer la lista de agentes instalados.",
  "agent.choiceNext": "Se aplica al pr\xF3ximo agente nuevo.",
  "agent.toolsSettings": "Activa Verdict para este agente en Ajustes \u2192 Servidores MCP de Orca. De lo contrario, las respuestas quedan en el terminal.",
  "agent.toolsTerminal": "Las respuestas quedan en el terminal.",
  "agent.noChoiceMatches": "No hay agentes ni modelos que coincidan.",
  "agent.choiceUnavailable": "{agent} no se pudo abrir. Elige un agente instalado.{detail}",
  "agent.openFailed": "{agent} no se pudo abrir: {error}",
  "agent.defaultUnknown": "No se pudo leer qu\xE9 agente abre Orca de forma predeterminada ({reason}), as\xED que no se abri\xF3 nada. Int\xE9ntalo de nuevo o elige un agente en el encabezado de la revisi\xF3n o en los ajustes de Verdict.",
  "agent.modelUnavailable": "{agent} no pudo usar {model}. Elige otro modelo.",
  "agent.launchUnconfirmed": "{agent} puede no haberse abierto. Revisa su terminal antes de volver a intentarlo.",
  "agent.open": "Abrir agente",
  "agent.openTitle": "Inicia una sesi\xF3n de agente en {workspace} para esta revisi\xF3n (o enfoca la que ya corre all\xED). Las preguntas ir\xE1n a ella.",
  "agent.chip": "{agent} \xB7 {state}",
  "agent.chipTitle": "La sesi\xF3n de agente de {workspace} que recibe tus preguntas. P\xFAlsalo para ver su terminal.",
  "agent.state.working": "trabajando",
  "agent.state.blocked": "te necesita",
  "agent.state.waiting": "te necesita",
  "agent.state.done": "lista",
  "agent.noWorkspace": "{remote, select, none {Ning\xFAn espacio de trabajo de Orca tiene este PR de {repo}. A\xF1ade uno (o abre su carpeta) para preguntar a un agente sobre este PR.} other {{repo} solo est\xE1 en {remote}, un espacio de trabajo remoto (SSH). Verdict ejecuta agentes y git solo en este equipo: a\xF1ade un espacio de trabajo local de {repo} para preguntar a un agente sobre este PR.}}",
  "agent.blocked": "{agent} necesita tu respuesta",
  "agent.blockedHow": "Espera una respuesta en su terminal. Haz clic en Verdict en la barra de estado para ir all\xED.",
  "agent.blockedAsk": "{agent} espera una respuesta en su terminal, as\xED que no se envi\xF3. Su terminal ya est\xE1 abierta: responde y vuelve a preguntar.",
  "agent.stopped": "{agent} se detuvo sin escribir la revisi\xF3n",
  "agent.exited": "{agent} termin\xF3 sin escribir la revisi\xF3n",
  "agent.timeout": "Ninguna revisi\xF3n de {agent} tras 30 minutos",
  "agent.stoppedHow": "{tail, select, none {Haz clic en Verdict en la barra de estado para abrir su terminal y ver por qu\xE9; luego vuelve a pedirlo.} other {Sus \xFAltimas l\xEDneas: \xAB{tail}\xBB. Haz clic en Verdict en la barra de estado para abrir su terminal; luego vuelve a pedirlo.}}",
  "agent.gaveUp": "{what}. {how}",
  "agent.questionNoSession": "La sesi\xF3n del agente no est\xE1 disponible. Abre o inicia un agente desde el encabezado de la revisi\xF3n y vuelve a preguntar.",
  "agent.notKept": "Verdict no pudo guardar esta pregunta mientras Orca muestra el agente, as\xED que no se envi\xF3. Selecciona menos l\xEDneas o cierra algunas tarjetas de preguntas y vuelve a preguntar.",
  "agent.notShown": "Orca no mostr\xF3 {workspace}, donde est\xE1 el agente, as\xED que la pregunta no se envi\xF3. Vuelve a preguntar.",
  "agent.askUnknown": "Verdict perdi\xF3 el rastro de esta pregunta y puede que el agente ya la tenga. Mira su terminal antes de volver a preguntar.",
  "agent.findingGone": "Este hallazgo ya no est\xE1 en el archivo de revisi\xF3n, as\xED que la pregunta no se envi\xF3. Vuelve a abrir la revisi\xF3n y pregunta otra vez.",
  "statusbar.more": "{text} \xB7 {n} m\xE1s",
  "skills.fail.lastLines": "Sus \xFAltimas l\xEDneas: \xAB{tail}\xBB.",
  "skills.refreshing": "Actualizando\u2026",
  "skills.opensAgent": "Se ejecuta en una nueva sesi\xF3n de agente",
  "skills.typed": "/ tecleada",
  "skills.typedTitle": "Se ejecuta como si escribieras /nombre en la sesi\xF3n (el agente no puede iniciarla)",
  "skills.fail.gone": "Se cerr\xF3 la terminal del agente",
  "skills.fail.notStarted": "El agente no empez\xF3 en un minuto",
  "skills.fail.noDone": "El agente termin\xF3 sin review_skill_done: revisa su terminal (una habilidad puede negarse a ejecutarse, por ejemplo con cambios sin confirmar)",
  "skills.fail.timeout": "Sin resultado en dos horas",
  "skills.fail.lost": "Verdict perdi\xF3 el registro de lo que envi\xF3 en esta ejecuci\xF3n: ejec\xFAtala de nuevo",
  "skills.button": "Habilidades de revisi\xF3n",
  "skills.title": "Ejecuta en esta revisi\xF3n habilidades de revisi\xF3n de la sesi\xF3n del agente",
  "skills.aria": "Habilidades de revisi\xF3n",
  "skills.loading": "Obteniendo la lista\u2026",
  "skills.refresh": "Actualizar",
  "skills.empty": "Esta sesi\xF3n no inform\xF3 habilidades de revisi\xF3n",
  "skills.run": "Ejecutar ({n})",
  "skills.importing": "Importando los hallazgos de {name}",
  "skills.importFailed": "Error de importaci\xF3n: {reason}",
  "skills.waitFocus": "Contin\xFAa cuando abras el espacio de trabajo {workspace}",
  "skills.running": "Las habilidades siguen ejecut\xE1ndose",
  "skills.otherReview": "La pesta\xF1a muestra ahora otra revisi\xF3n u otro archivo, as\xED que no se enviaron las habilidades",
  "skills.mcpHelp": "Si falta {server}, act\xEDvalo para este agente y espacio en los ajustes de servidores MCP de Orca. Abre una terminal nueva aqu\xED, comprueba /mcp en Claude Code y pulsa Actualizar.",
  "skills.noSession": "No hay ninguna sesi\xF3n de agente abierta. Abre el agente primero y enviar\xE1 su lista de habilidades.",
  "skills.sent": "{name} enviado a {agent}",
  "skills.noReviewMd": "A\xFAn no hay REVIEW.md",
  "skills.noReviewMdWhy": "Indica qu\xE9 leer primero y qu\xE9 basta con repasar. Un agente lee el repositorio, sus PR anteriores y tus propias revisiones en un worktree nuevo y escribe un borrador. Usa los tokens de tu agente.",
  "skills.draftReviewMd": "Redactar REVIEW.md",
  "skills.addTitle": "A\xF1adir a REVIEW.md",
  "skills.addWhy": "En un worktree nuevo, un agente lee tus revisiones en GitHub y en Verdict y propone una frase por cada observaci\xF3n que hayas hecho en al menos tres PR, si encuentra alguna. Usa los tokens de tu agente.",
  "skills.addReviewMd": "Sugerir adiciones a partir de mis revisiones",
  "skills.addNone": "El agente se detuvo sin sugerir adiciones",
  "skills.addNoFile": "La rama predeterminada del repositorio no tiene REVIEW.md, as\xED que no se inici\xF3 ning\xFAn agente.",
  "skills.draftAway": "No volver a sugerir un REVIEW.md en este repositorio",
  "skills.draftStarted": "Un agente est\xE1 trabajando en REVIEW.md en el worktree nuevo {workspace}",
  "skills.draftLeft": "{error} El worktree {workspace}, creado para el borrador, sigue ah\xED.",
  "skills.draftStarting": "Puede que el agente a\xFAn se est\xE9 iniciando. Revisa su terminal o int\xE9ntalo de nuevo en un minuto.",
  "skills.draftExists": "La rama predeterminada del repositorio ya tiene un REVIEW.md, as\xED que no se inici\xF3 ning\xFAn agente.",
  "skills.draftNoProject": "Orca no tiene ning\xFAn proyecto local de este repositorio, as\xED que no hay d\xF3nde redactarlo.",
  "skills.draftWriting": "Un agente est\xE1 trabajando en REVIEW.md",
  "skills.draftReady": "La propuesta para REVIEW.md est\xE1 lista",
  "skills.viewDraft": "Ver propuesta",
  "skills.draftStopped": "El agente se detuvo sin escribir REVIEW.md",
  "skills.draftGone": "El borrador ya no est\xE1.",
  "skills.cancel": "Cancelar el resto",
  "skills.chipsAria": "Ejecuciones de habilidades",
  "skills.chipTitle": "{name} \xB7 {status} \xB7 pulsa para ver solo sus hallazgos",
  "skills.status.queued": "En cola",
  "skills.status.running": "En ejecuci\xF3n",
  "skills.status.done": "Hecho",
  "skills.status.none": "Sin hallazgos",
  "skills.status.failed": "Fall\xF3",
  "skills.status.cancelled": "Cancelado",
  "git.noPath": "{path} no est\xE1 en {ref}",
  "git.notFile": "No se puede leer {path} como archivo",
  "agent.ask": "Preguntar",
  "agent.askTitle": "Preguntar a la sesi\xF3n de agente sobre este hilo",
  "agent.askPlaceholder": "Tu pregunta (el hilo y su c\xF3digo van con ella)",
  "agent.askHint": "Va a {agent}; responde en su terminal.",
  "agent.askHintNone": "Inicia un agente en el espacio de trabajo de este PR, o usa el que ya corre all\xED.",
  "agent.send": "Enviar",
  "agent.sentCard": "Enviado a {agent}. Su respuesta llega al hilo de esta observaci\xF3n.",
  "agent.sentTerminal": "Enviado a {agent}. Responde en su terminal: pulsa el bot\xF3n del agente para leerla.",
  "ask.waitingReply": "Esperando una respuesta",
  "ask.waiting": "El agente est\xE1 respondiendo\u2026 ",
  "ask.late": "A\xFAn no lleg\xF3 la respuesta aqu\xED. Si su sesi\xF3n no tiene las herramientas MCP de Verdict, la respuesta est\xE1 en su terminal.",
  "ask.lateRestart": "A\xFAn no lleg\xF3 la respuesta aqu\xED. Puede que esta sesi\xF3n empezara antes de que Verdict tuviera la herramienta que responde aqu\xED (review_reply): entonces la respuesta est\xE1 en su terminal, y una sesi\xF3n reiniciada responde aqu\xED.",
  "ask.aboutThread": "Pregunta sobre este hilo",
  "ask.toSession": "Ver en la sesi\xF3n",
  "ask.more": "Haz otra pregunta (este hilo va con ella)",
  "ask.followUp": "Seguir preguntando",
  "ask.cardAria": "Pregunta sobre las l\xEDneas seleccionadas",
  "agent.explainFinding": "Explica esta observaci\xF3n.",
  "prs.title": "Pull requests",
  "prs.requested": "Revisi\xF3n pedida",
  "prs.requestedHint": "PR que esperan tu revisi\xF3n o la de tu equipo",
  "prs.mine": "M\xEDas",
  "prs.mineHint": "PR que abriste",
  "prs.unapproved": "Sin aprobar",
  "prs.unapprovedHint": "PR de otras personas, ni borradores ni aprobadas",
  "prs.wip": "Ocultar PR en curso",
  "prs.wipHint": "Oculta las PR con etiquetas {labels}",
  "prs.filters": "Filtros",
  "prs.filterOn": "Activado",
  "prs.filterOff": "Desactivado",
  "prs.showAny": "PR que se muestran \xB7 varias se suman",
  "prs.showNone": "PR que se muestran \xB7 ning\xFAn filtro activo: todas las abiertas",
  "prs.narrow": "Acotar",
  "prs.keep": "Poner {name} encima de la lista",
  "prs.unkeep": "Quitar {name} de encima de la lista",
  "prs.edit": "Editar {name}",
  "prs.editing": "Editar \xAB{name}\xBB",
  "prs.name": "Nombre",
  "prs.description": "Descripci\xF3n (se muestra al pasar el cursor)",
  "prs.condition": "Lo que comprueba en realidad",
  "prs.deleteFilter": "Eliminar filtro",
  "prs.deleted": "\xAB{name}\xBB eliminado",
  "prs.noFilters": "No quedan filtros, as\xED que se muestran todas las PR abiertas",
  "prs.condRequested": "Se pidi\xF3 tu revisi\xF3n o la de tu equipo",
  "prs.condNotRequested": "No se pidi\xF3 tu revisi\xF3n ni la de tu equipo",
  "prs.condMine": "La abriste t\xFA",
  "prs.condOthers": "La abri\xF3 otra persona",
  "prs.condDraft": "Es un borrador",
  "prs.condNoDraft": "No es un borrador",
  "prs.condReview": "Su estado de revisi\xF3n es uno de estos: {states}",
  "prs.condNoReview": "Su estado de revisi\xF3n no es ninguno de estos: {states}",
  "prs.condNone": "Sin revisi\xF3n",
  "prs.condLabel": "Tiene alguna de estas etiquetas: {labels}",
  "prs.condNoLabel": "No tiene ninguna de estas etiquetas: {labels}",
  "prs.ask": "Escribe qu\xE9 a\xF1adir, cambiar o quitar",
  "prs.askShort": "\xBFQu\xE9 cambiar?",
  "prs.asking": "Cambiando los filtros\u2026",
  "prs.askUnusable": "No se pudo usar la respuesta del agente, as\xED que no cambi\xF3 nada. Prueba con otras palabras.",
  "prs.askUnknown": "GitHub no conoce esta cuenta, as\xED que no cambi\xF3 nada: {people}",
  "prs.askStale": "Los filtros cambiaron mientras tanto, as\xED que no se hizo nada. Env\xEDalo otra vez.",
  "prs.askNothing": "No hac\xEDa falta cambiar nada: los filtros ya hacen esto.",
  "prs.checkNames": "Revisa c\xF3mo est\xE1 escrito, porque GitHub no avisa si una etiqueta o rama no existe: {names}",
  "prs.added": "\xAB{name}\xBB a\xF1adido, activado y encima de la lista. {description}",
  "prs.addedOnly": "\xAB{name}\xBB a\xF1adido. {description}",
  "prs.renamed": "\xAB{old}\xBB ahora se llama \xAB{name}\xBB",
  "prs.changed": "\xAB{name}\xBB cambiado. {description}",
  "prs.turnedOn": "\xAB{name}\xBB activado",
  "prs.turnedOff": "\xAB{name}\xBB desactivado",
  "prs.nowKept": "\xAB{name}\xBB est\xE1 ahora encima de la lista",
  "prs.nowUnkept": "\xAB{name}\xBB ya no est\xE1 encima de la lista",
  "prs.reordered": "Orden cambiado",
  "prs.left": "PR restantes: {count}",
  "prs.me": "t\xFA",
  "prs.condNot": "No se cumple: {condition}",
  "prs.condAskedOf": "Se pidi\xF3 la revisi\xF3n de alguna de estas personas: {people}",
  "prs.condBy": "La abri\xF3 alguna de estas personas: {people}",
  "prs.condReviewedBy": "La revis\xF3 alguna de estas personas: {people}",
  "prs.condCommenter": "La coment\xF3 alguna de estas personas: {people}",
  "prs.condMentions": "Menciona a alguna de estas personas: {people}",
  "prs.condAssignee": "Est\xE1 asignada a alguna de estas personas: {people}",
  "prs.condPending": "Comprobaciones sin terminar, o ninguna",
  "prs.condTitle": "Su t\xEDtulo tiene alguno de estos textos: {words}",
  "prs.condBase": "Se fusiona en alguna de estas ramas: {branches}",
  "prs.condCommentsMin": "Comentarios, como m\xEDnimo: {count}",
  "prs.condCommentsMax": "Comentarios, como m\xE1ximo: {count}",
  "prs.condOpenedBefore": "Se abri\xF3 hace m\xE1s de {time}",
  "prs.condOpenedWithin": "Se abri\xF3 hace menos de {time}",
  "prs.condUpdatedBefore": "Se actualiz\xF3 por \xFAltima vez hace m\xE1s de {time}",
  "prs.condUpdatedWithin": "Se actualiz\xF3 hace menos de {time}",
  "prs.noneLeft": "Ninguna PR cumple los filtros activos",
  "prs.refresh": "Actualizar",
  "prs.search": "T\xEDtulo, n\xFAmero, autor, proyecto",
  "prs.refreshFailed": "No se pudo actualizar. Se muestra la lista anterior.",
  "prs.loading": "Leyendo pull requests\u2026",
  "prs.open": "Abierta",
  "prs.required": "Revisi\xF3n requerida",
  "prs.approved": "Aprobada",
  "prs.passed": "Verificaciones correctas",
  "prs.running": "Verificaciones en curso",
  "prs.comments": "Comentarios",
  "prs.openedByAt": "abierta {time} por {author}",
  "prs.openedAt": "abierta {time}",
  "prs.openedBy": "abierta por {author}",
  "prs.updatedAt": "actualizada {time}",
  "prs.failed": "Verificaciones fallidas",
  "prs.changes": "Cambios solicitados",
  "prs.commits": "Nuevos commits",
  "prs.draft": "Borrador",
  "prs.opening": "Abriendo\u2026",
  "prs.openFailed": "No se pudo abrir la revisi\xF3n",
  "prs.more": "Cargar m\xE1s",
  "prs.partial": "No se pudieron leer algunos proyectos",
  "prs.noMatch": "No hay pull requests coincidentes",
  "prs.noAll": "No hay pull requests abiertas",
  "prs.hideRepo": "Ocultar {repo} de la barra lateral",
  "prs.show": "Mostrar",
  "prs.showRepo": "Mostrar {repo} en la barra lateral",
  "prs.hiddenRepos": "Repositorios ocultos ({count})",
  "prs.allHidden": "Todos los repositorios est\xE1n ocultos",
  "prs.allHiddenHint": "Muestra uno desde Repositorios ocultos, m\xE1s abajo.",
  "prs.unreadable": "Comprueba el acceso al proyecto y actualiza.",
  "prs.workspace": "No hay espacio de trabajo principal para este proyecto.",
  "prs.account": "Cambi\xF3 la cuenta de GitHub. Actualiza la lista.",
  "prs.previous": "Anterior",
  "prs.next": "Siguiente",
  "prs.truncated": "Orca devolvi\xF3 solo parte de la lista de proyectos.",
  "prs.searchLimit": "Aqu\xED GitHub solo muestra las 1000 pull requests actualizadas m\xE1s recientemente de cada proyecto."
};

// src/i18n/fr.ts
import { REVIEW_EXT as REVIEW_EXT3 } from "../src/build.mjs";
var fr = {
  "toast.accepted": "{n, plural, one {Accept\xE9e} other {# accept\xE9es}} \xB7 {key.undo} pour annuler",
  "toast.dismissed": "{n, plural, one {Rejet\xE9e} other {# rejet\xE9es}} ({reason}) \xB7 {key.undo} pour annuler",
  "toast.pressAgain": "La revue a chang\xE9. Appuyez \xE0 nouveau.",
  "toast.backToFinding": "Retour au constat.{again, select, true { Appuyez \xE0 nouveau.} other {}}",
  "toast.otherReview": "Une autre revue a pris ce fichier. Vos modifications non enregistr\xE9es de la revue pr\xE9c\xE9dente n'ont pas \xE9t\xE9 reprises.",
  "toast.undone": "Annul\xE9",
  "toast.undoStale": "Rien d'annul\xE9 : une nouvelle d\xE9cision ou une r\xE9ponse de l'agent est arriv\xE9e depuis",
  "error.openFile": "Impossible d'ouvrir le fichier : {error}",
  "error.outsideWorkspace": "{path} est hors de l'espace de travail {workspace}",
  "error.openTerminal": "Impossible d'ouvrir le terminal : {error}",
  "error.diff": "Impossible de charger les modifications : {error}",
  "error.diffMoved": "Les remarques de ces fichiers portent sur des lignes que le diff ne montre plus (la branche a boug\xE9) : {files}",
  "error.tooBig": "Avec les lignes o\xF9 se trouvent des remarques, des notes et des champs ouverts, la limite d'un fichier de revue (8 Mio) est d\xE9pass\xE9e. La revue reste telle quelle.",
  "error.linesTooBig": "Un fichier de revue est limit\xE9 \xE0 8 Mio : les lignes de ces fichiers ont \xE9t\xE9 laiss\xE9es de c\xF4t\xE9 : {files}",
  "error.mergeTooBig": "Ce fichier a \xE9t\xE9 modifi\xE9 hors de l'onglet, mais avec la revue de cet onglet il d\xE9passe la limite d'un fichier de revue (8 Mio). L'onglet garde sa revue telle quelle ; l'enregistrer \xE9crase cette modification.",
  "error.host.timeout": "Le worker de Verdict n'a pas r\xE9pondu \xE0 temps. Il peut encore aboutir ; si rien ne change, r\xE9essayez.",
  "error.host.consent": "Verdict est d\xE9sactiv\xE9 ou cette version n'est pas encore approuv\xE9e. Approuvez-la dans R\xE9glages \u2192 Plugins, puis r\xE9essayez.",
  "error.noSource": "La revue n'a ni informations de d\xE9p\xF4t ni contenu de fichiers",
  "error.cantShow": "Impossible d'afficher ce fichier de revue",
  "error.fixInSource": "Corrigez-le dans la vue source et il s'affiche de nouveau aussit\xF4t.",
  "handoff.sending": "Transmission \xE0 l'agent",
  "handoff.path.live": "Transmis \xE0 la session ouverte",
  "handoff.path.resume": "Session pr\xE9c\xE9dente rouverte et transmise",
  "handoff.path.launch": "Nouvel agent d\xE9marr\xE9 et transmis",
  "handoff.queued": "Transmis \xE0 l'agent en cours de travail \xB7 il le lira quand il aura fini sa t\xE2che",
  "handoff.where": "{path} \xB7 terminal {workspace}",
  "handoff.session": "session {id}",
  "handoff.showTerminal": "Afficher le terminal",
  "handoff.noSave": "Transmis \xB7 inutile d'enregistrer",
  "handoff.unrecorded": "Verdict n'a pas pu garder vos d\xE9cisions pour la prochaine revue : les remarques rejet\xE9es ici peuvent donc revenir.",
  "handoff.failed": "{error, select, none {Impossible de transmettre \xE0 l'agent.} other {Impossible de transmettre \xE0 l'agent : {error}.}} Pour le faire vous-m\xEAme, dites \xE0 l'agent de cet espace de travail : \xAB Lis les d\xE9cisions avec review_get_decisions et corrige uniquement les remarques accept\xE9es. \xBB",
  "handoff.retryInWorkspace": "Ouvrez l'espace de travail de la revue, puis appuyez de nouveau.",
  "handoff.notFocused": "L'espace de travail de la revue ({workspace}) n'est pas ouvert : impossible de transmettre \xE0 la session pr\xE9c\xE9dente. Ouvrez l'espace de travail de la revue, puis appuyez de nouveau.",
  "handoff.otherReview": "Le fichier contient maintenant une autre revue : rien n'a \xE9t\xE9 envoy\xE9 ni \xE9crit. Les d\xE9cisions envoy\xE9es concernaient la revue pr\xE9c\xE9dente.",
  "handoff.unreadable": "Le fichier de revue n'a pas pu \xEAtre lu juste avant l'envoi, donc rien n'a \xE9t\xE9 envoy\xE9",
  "handoff.notSubmitted": "Impossible d'\xE9crire les d\xE9cisions dans le fichier de la revue{detail, select, undefined {} other { \u2014 {detail}}}",
  "handoff.notTyped": "Orca n'a pas accept\xE9 le texte dans le terminal de l'agent",
  "handoff.agentBusy": "L'agent qui a \xE9crit la revue attend une r\xE9ponse dans son terminal : rien n'a \xE9t\xE9 transmis",
  "handoff.agentBusyWait": "L'agent qui a \xE9crit la revue attend une r\xE9ponse dans son terminal. Ce sera transmis une fois la r\xE9ponse donn\xE9e",
  "handoff.noFile": `Aucun fichier ${REVIEW_EXT3} avec le titre et les remarques de cette revue dans les espaces de travail ouverts`,
  "handoff.choose": "{n, plural, one {Cette revue se trouve dans # fichier} other {Cette revue se trouve dans # fichiers}}. Choisissez celui que cet onglet a ouvert ; Verdict ne lit et n'\xE9crit que ce fichier",
  "handoff.olderTab": "Cet onglet vient d'une ancienne version de Verdict : sa demande ne se distingue pas d'une nouvelle transmission. Rechargez l'onglet, puis envoyez ou redemandez",
  "sync.changed": "La revue a chang\xE9 sur le disque.",
  "sync.reload": "Recharger depuis le disque",
  "sync.backup": "Le contenu pr\xE9c\xE9dent de l\u2019onglet a \xE9t\xE9 conserv\xE9 dans {path}.",
  "sync.readOnly": "Orca a ouvert cette revue en lecture seule : rien n\u2019a \xE9t\xE9 enregistr\xE9.",
  "handoff.notThisFile": "Le fichier de revue sur le disque n'est pas le texte ouvert dans cet onglet : il a chang\xE9 ou a \xE9t\xE9 d\xE9plac\xE9 ({files}). Enregistrez l'onglet ou attendez un instant, puis r\xE9essayez",
  "handoff.rebind": "Cet onglet a perdu son fichier de revue (Verdict a red\xE9marr\xE9, ou le fichier a \xE9t\xE9 d\xE9plac\xE9 ou supprim\xE9). Il le recherche : r\xE9essayez",
  "handoff.reopen": "Cet onglet ne retrouve plus son fichier de revue tel qu'il l'avait ({files}). Rouvrez le fichier de revue",
  "handoff.duplicate": "Ces d\xE9cisions ont d\xE9j\xE0 \xE9t\xE9 confi\xE9es \xE0 l'agent",
  "handoff.unsure": "Orca a cess\xE9 d'attendre, mais la transmission est peut-\xEAtre encore en cours. V\xE9rifiez avant de renvoyer ; rien n'est envoy\xE9 deux fois.",
  "handoff.check": "V\xE9rifier",
  "handoff.stillGoing": "Les d\xE9cisions sont dans le fichier de revue ; l'agent ne les a pas encore prises. Cela s'affichera ici.",
  "handoff.notLanded": "elle n'a jamais atteint le fichier de revue. Vos d\xE9cisions sont toujours dans l'onglet ; renvoyez-la",
  "handoff.recalled": "L'onglet s'est ferm\xE9 pendant l'envoi. Vos d\xE9cisions sont de retour, non enregistr\xE9es : renvoyez-les.",
  "handoff.nothingLeft": "Toutes les d\xE9cisions de cet envoi ont \xE9t\xE9 annul\xE9es avant que l'agent les re\xE7oive : rien n'a \xE9t\xE9 envoy\xE9.",
  "handoff.notKept": "Impossible de garder une copie de vos d\xE9cisions pour l'envoi : rien n'a \xE9t\xE9 envoy\xE9. Elles sont toujours dans cet onglet, non enregistr\xE9es : enregistrez l'onglet, puis renvoyez-les.",
  "handoff.unsentHint": "Vient d'un envoi qui ne s'est pas termin\xE9. Verdict ne peut pas le remettre dans la revue : copiez ce qu'il vous faut, puis supprimez-le.",
  "handoff.sentChip": "Envoy\xE9 \xB7 {agent} au travail \xB7 {time}",
  "handoff.resend": "{n, plural, one {Renvoyer # modification} other {Renvoyer # modifications}}",
  "handoff.sent": "Envoy\xE9",
  "handoff.again": "{n, plural, one {Redemander # correction} other {Redemander # corrections}}",
  "handoff.working": "{agent} y travaille encore. Redemandez quand il s'arr\xEAte.",
  "worker.noWorkspace": "Espace de travail de la revue introuvable dans Orca",
  "worker.restarted": "Le processus de Verdict a red\xE9marr\xE9 et l\u2019a abandonn\xE9",
  "handoff.restarted": "Le processus de Verdict a red\xE9marr\xE9 pendant la transmission : l'agent l'a peut-\xEAtre d\xE9j\xE0. V\xE9rifiez avant de renvoyer.",
  "handoff.unknown": "Verdict a perdu la trace de la transmission avant de l'enregistrer : l'agent a peut-\xEAtre d\xE9j\xE0 vos d\xE9cisions. Regardez son terminal avant de renvoyer.",
  "cli.notFound": "{agent, select, codex {codex} other {claude}} CLI introuvable ({where})",
  "cli.inCheckout": "{cli} est dans cet espace de travail, il n\u2019est donc pas lanc\xE9 : indiquez un chemin de CLI en dehors",
  "cli.signedOut": "{agent, select, codex {codex} other {claude}} CLI n'est pas connect\xE9",
  "cli.error": "Erreur de {agent, select, codex {codex} other {claude}} CLI : {error}",
  "cli.codexOld": "Expliquer et v\xE9rifier demandent codex {min} ou plus r\xE9cent (trouv\xE9 : {version})",
  "cli.mcpList": "Impossible de lire la liste des serveurs MCP de codex, il n\u2019a donc pas \xE9t\xE9 lanc\xE9 : {error}",
  "cli.mcpChanged": "codex a \xE9t\xE9 arr\xEAt\xE9 : ses serveurs MCP ont chang\xE9 au d\xE9marrage, ou n\u2019ont pas pu \xEAtre relus",
  "cli.tempFile": "Impossible d\u2019\xE9crire dans le dossier temporaire : {error}",
  "cli.failing": "{agent, select, codex {codex} other {claude}} CLI \xE9choue encore : {error}",
  "aria.changes": "Modifications",
  "aria.walk": "Explication pas \xE0 pas",
  "list.expand": "D\xE9plier la liste des remarques",
  "list.collapse": "Replier la liste des remarques",
  "finish": "Terminer la revue",
  "progress.decided": "{decided}/{total} d\xE9cid\xE9es",
  "progress.left": "{label} : {n} restantes",
  "header.status": "\xC9tat : {status}",
  "reviewStatus.submitted": "Soumise",
  "reviewStatus.fixing": "En correction",
  "reviewStatus.done": "Termin\xE9e",
  "view.settings": "Param\xE8tres d'affichage",
  "focus.label": "Vue concentr\xE9e",
  "focus.title": "\xC9claire seulement l\xE0 o\xF9 regarder",
  "focus.on": "Vue concentr\xE9e : Activ\xE9e",
  "focus.off": "Vue concentr\xE9e : D\xE9sactiv\xE9e",
  "forms.label": "Replier les changements de mise en forme",
  "forms.help": "Les lignes o\xF9 seuls les espaces, les sauts de ligne ou les guillemets changent deviennent une seule ligne, qui montre :",
  "forms.off": "Non",
  "forms.lines": "D\xE9compte",
  "forms.code": "Premi\xE8re ligne",
  "forms.row": "{n, plural, one {# ligne} other {# lignes}} avec seulement des changements de mise en forme",
  "forms.checking": "V\xE9rification de {n, plural, one {# ligne modifi\xE9e} other {# lignes modifi\xE9es}} : mise en forme seulement ?",
  "forms.open": "Afficher ces lignes",
  "forms.only": "Seul changement : {what}",
  "forms.many": "{n, plural, one {# ligne} other {# lignes}} \xB7 {why}",
  "forms.counts": "Lignes supprim\xE9es : {del}, lignes ajout\xE9es : {add}",
  "forms.list": "{list}, {next}",
  "forms.tip": "Repli\xE9 car le code fait la m\xEAme chose. Cliquez pour ouvrir.",
  "forms.tipSpaces": "Repli\xE9 car seuls des espaces et des tabulations en d\xE9but ou en fin de ligne ont chang\xE9. Cliquez pour ouvrir.",
  "forms.kind.indent": "indentation",
  "forms.kind.spaces": "espaces",
  "forms.kind.breaks": "sauts de ligne",
  "forms.kind.commas": "virgules",
  "forms.kind.semicolons": "points-virgules",
  "forms.kind.quotes": "guillemets",
  "forms.kind.parens": "parenth\xE8ses",
  "forms.kind.more": "autre mise en forme",
  "forms.file": "Mise en forme uniquement",
  "diff.unified": "Unifi\xE9e",
  "diff.split": "C\xF4te \xE0 c\xF4te",
  "meter.aria": "Progression des d\xE9cisions",
  "narrow.folded": "La fen\xEAtre est \xE9troite : la liste est repli\xE9e \xB7 \u2261 ou {key.list} pour l\u2019ouvrir",
  "narrow.split": "La vue c\xF4te \xE0 c\xF4te demande une fen\xEAtre plus large \xB7 \u2261 ou {key.list} pour replier la liste \xB7 {key.layout} pour la vue unifi\xE9e",
  "diff.loading": "Chargement des modifications\u2026",
  "file.added": "Nouveau fichier",
  "file.untracked": "Nouveau fichier \xB7 non suivi par Git",
  "file.deleted": "Fichier supprim\xE9",
  "file.open": "\u2197 Ouvrir le fichier",
  "file.openAria": "Ouvrir le fichier : {path}",
  "file.differs": "Sur le disque, {path} est une autre version que celle affich\xE9e ici. Appuyez encore pour l\u2019ouvrir quand m\xEAme.",
  "file.missing": "{path} n\u2019est pas sur le disque dans cette copie de travail et ne peut donc pas \xEAtre ouvert.",
  "file.unread": "Appuyez encore pour ouvrir {path} depuis le disque : il n\u2019a pas pu \xEAtre lu ici, les deux versions n\u2019ont donc pas \xE9t\xE9 compar\xE9es.",
  "step.claim": "Affirmation",
  "step.code": "Code",
  "step.path": "Chemin",
  "steps.aria": "\xC9tapes de l'explication",
  "check.failed": "V\xE9rification \xE9chou\xE9e : {reason}",
  "check.missingAt": "{what} ({ref}:{path})",
  "check.noFile": "Fichier introuvable",
  "check.noLines": "Ligne {range} absente (le fichier en compte {n})",
  "check.mismatch": "La ligne {line} diff\xE8re de la citation",
  "check.unconfirmed": "Emplacement non confirm\xE9 apr\xE8s l\u2019actualisation",
  "walk.done": "Vous avez vu l'explication. \xC0 vous de d\xE9cider",
  "walk.where": "\xC9tape {at}/{n} \xB7 {place}",
  "walk.prev": "\u2190 Pr\xE9c\xE9dent",
  "walk.close": "Fermer l'explication",
  "walk.next": "Suivant \u2192",
  "walk.back": "Retour aux modifications",
  "walk.unreadable": "// Impossible de lire {ref}:{path} : {error}",
  "cited.several": "{n} fichiers se terminent par {path}. Affich\xE9 :",
  "cited.partial": "{n, plural, one {# fichier se termine} other {# fichiers se terminent}} par {path}. GitHub n\u2019a envoy\xE9 qu\u2019une partie de sa liste de fichiers, il peut y en avoir d\u2019autres. Affich\xE9 :",
  "cited.none": "Aucun fichier de ce commit ne se termine par {path}",
  "cited.truncated": "GitHub n\u2019a envoy\xE9 qu\u2019une partie de sa liste de fichiers, et aucun d\u2019eux ne se termine par {path}",
  "cited.browse": "Parcourir les fichiers sur GitHub",
  "walk.liveTag": "Explication imm\xE9diate",
  "walk.liveTagTitle": "Cr\xE9\xE9e sur le moment pour votre question. Ce n'est pas une \xE9tape \xE9crite par l'agent.",
  "symbols.definitions": "D\xE9finitions",
  "symbols.searching": "Recherche de la d\xE9finition",
  "symbols.usages": "Utilisations confirm\xE9es",
  "symbols.searchingUsages": "Recherche des utilisations de {name}",
  "symbols.progress": "{done} sur {files, plural, one {# fichier} other {# fichiers}} parcourus",
  "symbols.done": "Recherche termin\xE9e.",
  "symbols.more": "Arr\xEAt \xE0 la limite apr\xE8s {done} sur {files, plural, one {# fichier} other {# fichiers}}. Il peut y en avoir d\u2019autres.",
  "symbols.keepSearching": "Continuer la recherche",
  "symbols.memory": "Arr\xEAt anticip\xE9 : la recherche a utilis\xE9 toute la m\xE9moire autoris\xE9e. Il peut y en avoir d\u2019autres.",
  "symbols.prOnly": "Seuls les fichiers de cette PR ont \xE9t\xE9 parcourus, car son commit n\u2019est pas dans un clone local.",
  "symbols.prLimit": "Le commit de cette PR n\u2019est pas dans un clone local : la recherche n\u2019a lu que 80 fichiers au plus sur GitHub. Il peut y avoir d\u2019autres utilisations.",
  "symbols.unsure": "{n, plural, one {# autre endroit portant ce nom n\u2019a pas pu \xEAtre v\xE9rifi\xE9.} other {# autres endroits portant ce nom n\u2019ont pas pu \xEAtre v\xE9rifi\xE9s.}}",
  "symbols.library": "{name} est d\xE9fini dans {library}, hors de ce d\xE9p\xF4t.",
  "symbols.unknown": "Impossible de d\xE9terminer o\xF9 {name} est d\xE9fini. Son type manque ou n\u2019est pas connu ici.",
  "symbols.noType": "Impossible de d\xE9terminer le type de {name}.",
  "symbols.unknownLimit": "Impossible de d\xE9terminer o\xF9 {name} est d\xE9fini dans la limite de fichiers et de m\xE9moire.",
  "symbols.unknownPr": "Impossible de d\xE9terminer o\xF9 {name} est d\xE9fini : sans le commit de cette PR dans un clone local, une recherche lit au plus 80 fichiers sur GitHub.",
  "symbols.none": "Aucune d\xE9finition trouv\xE9e pour \xAB {name} \xBB",
  "symbols.noUsages": "Aucune utilisation trouv\xE9e pour \xAB {name} \xBB.",
  "symbols.noPreview": "Impossible de lire ce fichier.",
  "symbols.language": "{file} : ce langage n\u2019est pas encore pris en charge. Les d\xE9finitions et utilisations fonctionnent en TypeScript et JavaScript.",
  "symbols.failed": "Recherche impossible : {error}",
  "symbols.stopped": "Recherche arr\xEAt\xE9e.",
  "symbols.back": "Retour",
  "symbols.leave": "Revenir \xE0 la ligne consult\xE9e",
  "symbols.went": "{place} est affich\xE9",
  "symbols.pickName": "Cliquez d\u2019abord sur un nom dans le code, puis appuyez sur F12",
  "history.title": "Historique des lignes",
  "history.count": "{n, plural, one {# commit} other {# commits}}",
  "history.reading": "Lecture de l'historique de ces lignes\u2026",
  "history.new": "{pr, select, yes {Nouvelles ici dans cette pull request} other {Nouvelles ici dans cette modification}} : pas d'historique ant\xE9rieur \xE0 cet endroit.",
  "history.own": "{pr, select, yes {Nouvelles dans cette pull request} other {Nouvelles dans cette modification}}. Voici ses propres commits sur ces lignes.",
  "history.none": "Aucun commit trouv\xE9 pour ces lignes.",
  "history.noClone": "Depuis GitHub : seulement le dernier commit de chaque ligne. L'historique ant\xE9rieur n\xE9cessite un clone local.",
  "history.shallow": "Ce clone est superficiel. L'historique ant\xE9rieur n\xE9cessite un clone complet.",
  "history.cut": "Arr\xEAt\xE9 \xE0 la limite. Il peut y en avoir d'autres.",
  "history.more": "Afficher les commits ant\xE9rieurs",
  "history.failed": "Impossible de lire l'historique : {error}",
  "history.said": "{n, plural, one {# commentaire de revue} other {# commentaires de revue}} sur ces lignes",
  "history.otherComments": "{n, plural, one {# commentaire de revue sur ce fichier ne porte pas \xE0 coup s\xFBr sur ces lignes. Il est} other {# commentaires de revue sur ce fichier ne portent pas \xE0 coup s\xFBr sur ces lignes. Ils sont}} dans la pull request.",
  "history.commentsFailed": "Impossible de lire les commentaires de revue : {error}",
  "history.diffReading": "Lecture du diff\u2026",
  "history.noDiff": "GitHub ne fournit pas de diff de ces lignes pour ce commit.",
  "history.diffFailed": "Impossible de lire le diff : {error}",
  "history.openPr": "Ouvrir #{n} sur GitHub",
  "history.copyHash": "Copier le hash du commit",
  "history.open": "Ouvrir l\u2019historique des lignes",
  "history.note": "Qui a modifi\xE9 la ligne en dernier",
  "history.noteHelp": "\xC0 la fin de la ligne cliqu\xE9e : auteur, anciennet\xE9 et commit.",
  "history.pickLine": "Cliquez d'abord sur une ligne du code, puis appuyez sur {key.lineHistory}",
  "history.file": "Ouvrir le diff du fichier entier",
  "history.older": "Commit pr\xE9c\xE9dent",
  "history.newer": "Commit suivant",
  "history.place": "{at} sur {of}",
  "history.noFile": "Aucun fichier",
  "history.fileReading": "Lecture du fichier\u2026",
  "history.fileFailed": "Impossible de lire le fichier : {error}",
  "history.binary": "Fichier binaire : aucun texte \xE0 comparer.",
  "history.large": "Ce fichier d\xE9passe 1 Mo, il est trop volumineux pour \xEAtre affich\xE9 ici.",
  "history.order": "Commits \xE0 parcourir",
  "history.order.line": "Ont modifi\xE9 la ligne",
  "history.order.file": "Ont modifi\xE9 le fichier",
  "history.still": "La ligne n'a pas chang\xE9 ici.",
  "history.noList": "Impossible d'obtenir les commits de ce fichier. Appuyez sur \xAB {name} \xBB pour r\xE9essayer. ({error})",
  "side.base": "Avant",
  "side.head": "Apr\xE8s",
  "ask.button": "Demander",
  "ask.sayStep": "Posez une question sur cette \xE9tape ou demandez une v\xE9rification",
  "ask.sayFinding": "Posez une question sur cette remarque ou demandez une v\xE9rification",
  "ask.keys": "\u2318\u21B5 envoyer \xB7 \u21B5 nouvelle ligne \xB7 \u21B5 \xE0 vide pour plus de d\xE9tails \xB7 \xC9chap pour annuler",
  "ask.quoted": "Code s\xE9lectionn\xE9",
  "ask.dropQuote": "Retirer la citation",
  "ask.alsoAgent": "Demand\xE9 aussi \xE0 l'agent",
  "ask.checking": "V\xE9rification",
  "choice.why": "Pourquoi c'est un probl\xE8me",
  "choice.path": "Comment \xE7a casse",
  "choice.fix": "Comment corriger",
  "answer.to": "R\xE9ponse : \xAB {q} \xBB",
  "answer.more": "Plus de d\xE9tails",
  "answer.choice": "R\xE9ponse : {choice}",
  "answer.check": "V\xE9rification : \xAB {q} \xBB",
  "answer.step": "\xC9tape {n} \xB7 ",
  "diagram.source": "Afficher la source",
  "diagram.picture": "Afficher le diagramme",
  "diagram.error": "Impossible d\u2019afficher le diagramme",
  "answer.follow": "Suivre le parcours",
  "answer.missing": "La r\xE9ponse a \xE9t\xE9 enregistr\xE9e, mais elle ne peut pas \xEAtre affich\xE9e.",
  "answer.steps": "{n, plural, one {# \xE9tape} other {# \xE9tapes}}",
  "answer.coming": "r\xE9ponse en cours",
  "answer.partial": "R\xE9ponse partielle ({n, plural, one {# \xE9tape} other {# \xE9tapes}}) \xB7 {error}",
  "answer.earlier": "R\xE9ponses pr\xE9c\xE9dentes ({n})",
  "evidence.aria": "\xC9l\xE9ments",
  "evidence.open": "Ouvrir dans le navigateur",
  "verdict.confirmed": "Vrai",
  "verdict.refuted": "Faux",
  "verdict.unknown": "Impossible \xE0 dire",
  "live.failedCheck": "Impossible de v\xE9rifier : {error}. L'agent a aussi la demande.",
  "live.failedExplain": "Impossible d'\xE9crire l'explication : {error}. L'agent a aussi la demande.",
  "live.checkStart": "D\xE9but de la v\xE9rification\u2026",
  "live.explaining": "R\xE9daction de l'explication\u2026",
  "live.timeout": "D\xE9lai d\xE9pass\xE9 ({s} s)",
  "live.unfinished": "La r\xE9ponse n'a pas fini \xE0 temps ({s} s)",
  "live.superseded": "Arr\xEAt\xE9e pour une nouvelle question",
  "live.stopped": "Arr\xEAt\xE9e",
  "live.cancelled": "Annul\xE9e",
  "live.noAnswer": "Aucune r\xE9ponse utilisable",
  "live.noAnswerWhy": "Aucune r\xE9ponse utilisable : {why}",
  "live.noVerdict": "Termin\xE9 sans conclusion",
  "live.notStarted": "Impossible de lancer la v\xE9rification",
  "tool.webFetch": "Ouvrir {url}",
  "tool.webSearch": "Rechercher : {q}",
  "tool.read": "Lire {path}",
  "tool.grep": "Chercher \xAB {p} \xBB",
  "tool.glob": "Chercher les fichiers {p}",
  "tool.bash": "Ex\xE9cuter : {cmd}",
  "status.undecided": "\u25CB Non d\xE9cid\xE9e",
  "status.accepted": "\u2713 Accept\xE9e",
  "status.dismissed": "\u2715 Rejet\xE9e \xB7 {reason}",
  "status.submitted": " \xB7 transmise",
  "status.question": "? En attente de l'agent",
  "status.answered": "\u2022 Nouvelle r\xE9ponse",
  "status.fix": "\u25D0 Commit de correction {hash}",
  "status.fixUncommitted": "\u25D0 Correction (non commit\xE9e)",
  "status.noChange": "\u25D0 Aucun changement n\xE9cessaire",
  "statusbar.open": "Revue \xB7 {progress}",
  "statusbar.openTitle": "{title}. Clic : la prochaine remarque \xE0 d\xE9cider",
  "finish.noReview": "Aucune revue ouverte",
  "finish.openLatest": "Lancez \xAB Verdict: open latest review \xBB.",
  "finish.multipleReviews": "Plusieurs onglets de revue",
  "finish.useTab": "S\xE9lectionnez la revue voulue et utilisez son bouton de fin de revue.",
  "statusbar.none": "Aucune revue \xE0 ouvrir",
  "statusbar.noneHow": "Demandez \xE0 l'agent de cet espace de travail de faire la revue de la branche dans Verdict.",
  "again.offer": "Demander une nouvelle revue",
  "again.offerHow": "Les corrections sont faites : demandez \xE0 la session de l'agent qui a \xE9crit cette revue de relire la branche. La nouvelle manche s'ouvre ici et garde vos d\xE9cisions.",
  "again.busy": "L'agent refait la revue",
  "again.busyHow": "La nouvelle manche s'ouvre ici d\xE8s que l'agent l'a \xE9crite.",
  "again.notDone": "Cette manche a encore des constats \xE0 d\xE9cider ou corriger : terminez-la avant de demander une autre revue.",
  "notify.answered": "{n, plural, one {L'agent a r\xE9pondu} other {L'agent a r\xE9pondu # fois}}",
  "notify.fixed": "{n, plural, one {L'agent a joint un correctif} other {L'agent a joint # correctifs}}",
  "notify.again": "La nouvelle manche de revue de l'agent est pr\xEAte",
  "notify.body": "{review} \xB7 {workspace}",
  "statusbar.noWorkspace": "Choisissez d'abord un espace de travail",
  "statusbar.noWorkspaceHow": "Verdict ouvre les revues de l'espace de travail actif. Choisissez-en un dans la barre lat\xE9rale, puis cliquez \xE0 nouveau.",
  "statusbar.converting": "L'agent transf\xE8re la revue dans Verdict",
  "statusbar.convertingHow": "L'auto-revue {target} a \xE9t\xE9 confi\xE9e \xE0 un agent. La revue s'ouvrira ici d\xE8s qu'elle existera.",
  "statusbar.failed": "Impossible d'ouvrir une revue",
  "statusbar.importFailed": "Impossible d'importer l'auto-revue",
  "statusbar.importFailedHow": "Cliquez \xE0 nouveau pour ouvrir la revue la plus r\xE9cente. {error}",
  "statusbar.remote": "Espace de travail distant : non pris en charge",
  "statusbar.noneFolder": "Ceci est un dossier, pas un worktree git. Une revue \xE9crite ici par un agent s'ouvre quand m\xEAme ; la PR de la branche, les changements depuis la derni\xE8re vue et l'actualisation du diff demandent un espace de travail git.",
  "workspace.remote": "{name} est sur {host}. Verdict lit les fichiers de revue et lance git sur cette machine seulement : il ne peut pas ouvrir les revues d'un espace de travail distant (SSH). Ouvrez-la depuis un worktree local de la m\xEAme branche.",
  "reason.false-positive": "Faux positif",
  "reason.intended": "Voulu",
  "reason.out-of-scope": "Hors p\xE9rim\xE8tre",
  "card.openAria": "Ouvrir la remarque {level} : {title}, {status}",
  "card.resize": "Ajuster la hauteur de la carte de remarque",
  "card.aria": "Remarque {level} : {title}",
  "card.suggestion": "Modification sugg\xE9r\xE9e ({n, plural, one {# ligne} other {# lignes}})",
  "card.less": "Moins",
  "card.more": "Plus",
  "card.fixCommit": "Commit de correction {hash}",
  "card.fixUncommitted": "Modification non commit\xE9e \xB7 sur {base}",
  "card.say": "Acceptez si l'affirmation tient, rejetez sinon. D\xE9cider passe \xE0 la remarque suivante.",
  "card.sayDecided": "Pour changer, choisissez de nouveau ou appuyez sur {key.undo} pour annuler.",
  "card.dismissSay": "{n, plural, one {Choisissez le motif par son num\xE9ro.} other {Choisissez par son num\xE9ro le motif pour ces #.}}",
  "aria.comments": "Commentaires",
  "aria.dismissReason": "Motif du rejet",
  "aria.decision": "D\xE9cision",
  "who.me": "Moi",
  "who.meHanded": "Moi \xB7 transmis",
  "who.agent": "Agent",
  "action.explain": "Pas \xE0 pas",
  "action.accept": "Accepter",
  "action.dismiss": "Rejeter",
  "action.comment": "Commenter",
  "action.cancel": "Annuler",
  "action.retry": "R\xE9essayer",
  "action.close": "Fermer",
  "note.label": "Note",
  "note.export": " \xB7 pour l'export de la PR",
  "comment.placeholder": "Laissez une question ou une note. L'agent r\xE9pond aux questions et utilise les notes pour corriger.",
  "comment.post": "Publier",
  "comment.postTitle": "L'agent la lit. La remarque reste \xE0 votre tour",
  "comment.handOff": "Publier et transmettre",
  "comment.handOffTitle": "La remarque passe au tour de l'agent jusqu'\xE0 sa r\xE9ponse",
  "dismiss.noteAria": "Note pour le motif du rejet (facultatif)",
  "dismiss.notePlaceholder": "Note facultative. Choisissez un motif avec 1/2/3 et elle part avec",
  "keys.finding": "Remarque",
  "keys.file": "Fichier",
  "keys.select": "S\xE9lectionner",
  "keys.expand": "D\xE9plier",
  "keys.explain": "Pas \xE0 pas",
  "keys.comment": "Commenter",
  "keys.undo": "Annuler",
  "key.nextFinding": "Remarque suivante",
  "key.previousFinding": "Remarque pr\xE9c\xE9dente",
  "key.nextFile": "Fichier suivant",
  "key.previousFile": "Fichier pr\xE9c\xE9dent",
  "key.nextNew": "Nouveaut\xE9 suivante",
  "key.layout": "Unifi\xE9e / c\xF4te \xE0 c\xF4te",
  "key.fileLayout": "Unifi\xE9e / c\xF4te \xE0 c\xF4te, ce fichier",
  "key.list": "Replier ou ouvrir la liste",
  "key.openFile": "Ouvrir le fichier",
  "cursorSet.open": "D\xE9tails du curseur\u2026",
  "cursorSet.title": "D\xE9tails du curseur",
  "cursorSet.help": "Choisissez ce que fait le curseur de l\u2019agent.",
  "cursorSet.asked": "Quand vous s\xE9lectionnez du code ou posez une question",
  "cursorSet.first": "De lui-m\xEAme pendant la revue",
  "cursorSet.ai": "Utilise l\u2019IA",
  "cursorSet.often": "Le Guide du curseur, dans les param\xE8tres d\u2019affichage, d\xE9cide de leur fr\xE9quence.",
  "cursorSet.guideOff": "Le Guide du curseur est d\xE9sactiv\xE9 dans les param\xE8tres d\u2019affichage : \xE0 part les r\xE9ponses, rien d\u2019ici n\u2019appara\xEEt. Activez-le pour retrouver vos choix.",
  "cursorSet.notSaved": "Le changement n\u2019a pas pu \xEAtre enregistr\xE9 : l\u2019interrupteur est revenu \xE0 son \xE9tat pr\xE9c\xE9dent. R\xE9essayez.",
  "cursorSet.sample": "Passe les tentatives de 3 \xE0 5",
  "cursorSet.drag": "Expliquer la s\xE9lection",
  "cursorSet.drag.about": "Faites glisser sur du code pour ouvrir une explication \xE0 c\xF4t\xE9. Les boutons de commentaire et de question restent, m\xEAme d\xE9sactiv\xE9.",
  "cursorSet.names": "Utilisations et d\xE9finition d\u2019un nom",
  "cursorSet.names.about": "Double-cliquez sur un nom pour marquer ses utilisations ; si \xAB Expliquer la s\xE9lection \xBB est d\xE9sactiv\xE9, le curseur m\xE8ne aussi \xE0 la d\xE9finition. Cliquez sur une valeur modifi\xE9e pour voir l\u2019avant et l\u2019apr\xE8s.",
  "cursorSet.answers": "Afficher les r\xE9ponses \xE0 leur arriv\xE9e",
  "cursorSet.answers.about": "Attend \xE0 la ligne de votre question et ouvre la r\xE9ponse dans une bulle si sa carte n\u2019est pas \xE0 l\u2019\xE9cran.",
  "cursorSet.evidence": "Montrer les lignes d\u2019une remarque",
  "cursorSet.evidence.about": "Indique o\xF9 se trouvent les lignes d\u2019une remarque hors de l\u2019\xE9cran, puis les surligne \xE0 l\u2019arriv\xE9e.",
  "cursorSet.summary": "R\xE9sum\xE9 du changement en une ligne",
  "cursorSet.summary.about": "Restez un instant sur du code modifi\xE9 pour voir en une ligne ce qui a chang\xE9.",
  "cursorSet.next": "O\xF9 regarder ensuite",
  "cursorSet.next.about": "Indique par o\xF9 commencer, puis o\xF9 aller apr\xE8s une d\xE9cision.",
  "cursorSet.use": "30 derniers jours",
  "cursorSet.use.shown": "Affich\xE9",
  "cursorSet.use.followed": "Suivi",
  "cursorSet.use.closed": "Ferm\xE9",
  "cursorSet.use.passed": "Ignor\xE9",
  "cursorSet.use.took": "Le suivre a pris {seconds} s en moyenne.",
  "cursorSet.use.rest": "On ne sait pas si vous avez suivi le reste ({n}).",
  "cursorSet.use.keep": "Garder un relev\xE9 d\u2019utilisation",
  "cursorSet.use.keep.about": "Ne garde que des nombres et des dur\xE9es, pendant 30 jours, sur cet ordinateur. Ni code, ni noms de fichiers, ni texte. Le d\xE9sactiver efface aussi ce qui a \xE9t\xE9 gard\xE9.",
  "keys.open": "Modifier les raccourcis\u2026",
  "keys.title": "Raccourcis",
  "keys.help": "Choisissez une touche, puis appuyez sur la nouvelle. Le changement est imm\xE9diat.",
  "keys.search": "Rechercher une action ou une touche",
  "keys.noMatch": "Aucun raccourci ne correspond.",
  "keys.move": "Se d\xE9placer",
  "keys.decide": "D\xE9cider",
  "keys.understand": "Comprendre",
  "keys.view": "Affichage",
  "keys.press": "Appuyez sur une touche\u2026",
  "keys.hint": "Appuyez sur la nouvelle touche. \xC9chap annule.",
  "keys.refused": "{why} \xC9chap annule.",
  "keys.change": "Changer la touche de {action}, actuellement {key}",
  "keys.changed": "Modifi\xE9e",
  "keys.reset": "R\xE9tablir la touche de {action}",
  "keys.remove": "Supprimer la touche de {action}",
  "keys.none": "Aucune touche",
  "keys.inUse": "{key} sert \xE0 {other}. Appuyez sur une autre touche.",
  "keys.fixed": "{key} a un r\xF4le fixe dans une revue. Appuyez sur une autre touche.",
  "keys.unusable": "Cette touche n\u2019est pas utilisable. Appuyez sur une lettre, un symbole ou F1\u2013F24.",
  "keys.notSaved": "La touche n\u2019a pas pu \xEAtre enregistr\xE9e. R\xE9essayez.",
  "keys.saved": "{action} : {key}",
  "keys.allReset": "Toutes les touches sont r\xE9tablies.",
  "keys.orcaFirst": "Les touches qu\u2019Orca utilise en premier, comme {key}, ne peuvent pas \xEAtre choisies.",
  "keys.resetAll": "Tout r\xE9tablir",
  "keys.resetConfirm": "Appuyez encore pour r\xE9tablir {n, plural, one {# touche} other {# touches}}",
  "keys.taken": "{action} n\u2019a pas de touche : {key} sert \xE0 {other}.",
  "keys.unread": "{action} : \xAB {text} \xBB, dans les r\xE9glages, n\u2019est pas utilisable.{key, select, none {} other { Pour l\u2019instant, {key} fonctionne.}}",
  "bar.status": "{selected, plural, =0 {} one {# s\xE9lectionn\xE9e \xB7 } other {# s\xE9lectionn\xE9es \xB7 }}D\xE9cid\xE9es {decided} \xB7 {left} restantes",
  "bar.starting": "Pr\xE9paration : {names}",
  "bar.starting.file": "fichier de revue",
  "cost.label": "Co\xFBt est.",
  "cost.estimate": "Estimation au prix catalogue de l'API, tel que claude CLI l'indique. Avec un abonnement, ce n'est pas ce qui vous est factur\xE9.",
  "cost.aria": "D\xE9tail du co\xFBt estim\xE9",
  "cost.head": "Co\xFBt estim\xE9 {usd}",
  "cost.col.model": "Mod\xE8le",
  "cost.col.calls": "Appels",
  "cost.col.tokens": "Jetons",
  "cost.col.cache": "Cache",
  "cost.col.time": "Dur\xE9e",
  "cost.col.cost": "Co\xFBt",
  "cost.warm": "dont {n, plural, one {# pr\xE9chauffage} other {# pr\xE9chauffages}} {usd}",
  "cost.seconds": "{s} s",
  "cost.none": "Aucun appel de mod\xE8le pour l'instant.",
  "cost.where": "{estimate} Le total s'accumule par fichier de revue et reste sur cet appareil.",
  "source.cursor": "Curseur",
  "source.cursor\xB7pr": "Curseur \xB7 PR",
  "source.explain": "Explication",
  "source.investigate": "V\xE9rification",
  "source.skills": "Liste des comp\xE9tences",
  "source.other": "Autre",
  "source.review": "Agent de revue",
  "source.fix": "Agent de correction",
  "summary.handOff": "Transmettre \xE0 l'agent",
  "summary.accepted": "Accept\xE9es",
  "summary.dismissed": "Rejet\xE9es",
  "summary.comments": "Commentaires",
  "summary.undecided": "Non d\xE9cid\xE9es",
  "summary.unseen": "{n, plural, one {# fichier non vu} other {# fichiers non vus}}",
  "summary.suggested": "{n} avec une modification sugg\xE9r\xE9e",
  "summary.undecidedJump": "Aller au premier constat",
  "summary.showFiles": "{n, plural, one {Voir # fichier} other {Voir # fichiers}}",
  "summary.nextUnchecked": "Fichier non vu suivant",
  "panel.widthAria": "Largeur de la liste",
  "panel.widthTitle": "Faites glisser pour redimensionner",
  "panel.seenFiles": "Fichiers vus {seen}/{total}",
  "panel.cleanOpen": "Ouvrir les fichiers sans remarque",
  "panel.count": "\xE0 d\xE9cider \xB7 {agent} en attente de l'agent \xB7 {done} d\xE9cid\xE9es",
  "row.places": "M\xEAme cause, {n} endroits \xB7 {files}",
  "row.verify": "\u25D0 V\xE9rifier la correction",
  "row.answered": "\u2022 Nouvelle r\xE9ponse",
  "row.waiting": "\u22EF En attente de l'agent",
  "sec.done": "{n} faites",
  "sec.allDone": "\u2713 {level} : les {n} d\xE9cid\xE9es",
  "fold.decided": "D\xE9cid\xE9es",
  "fold.drafts": "{n} \xE0 transmettre",
  "fold.clean": "Fichiers sans remarque",
  "clean.unseen": "{n} non vus",
  "clean.allSeen": "Tous vus",
  "clean.seen": "Vu",
  "cursor.tag": "Agent",
  "cursor.basisHead": "Base (cit\xE9e du diff, non g\xE9n\xE9r\xE9e)",
  "cursor.detailKeys": "\xC9chap fermer \xB7 Tab puis Entr\xE9e, ou clic sur la citation = sa ligne",
  "cursor.quieter": "Je me fais discret sur cette PR",
  "cursor.preparing": "Pr\xE9paration",
  "cursor.noCli": "claude CLI n'est pas disponible",
  "cursor.rulesOnly": "Curseur : guide de base seulement",
  "cursor.rulesOnlyTitle": "{reason}. Le curseur ne donne que le guide de base.",
  "cursor.explaining": "R\xE9daction de l'explication\u2026{what, select, none {} other { \xB7 {what}}}{n, plural, =0 {} =1 {} other { (essai #)}}",
  "start.finding": "Commencez par ce constat",
  "cursor.testGap": "{symbol} : aucun changement de test associ\xE9",
  "cursor.testGapReason": "V\xE9rifiez si un changement de test couvre ce code.",
  "start.title": "Par o\xF9 commencer ?",
  "start.keys": "Clic = ouvrir \xB7 {n, plural, =1 {1} other {1\u2013#}} \xB7 \xC9chap : ne plus afficher",
  "selectionMarks.title": "Explications",
  "selectionMarks.label": "Explications : {mode}",
  "selectionMarks.tooltip": "Choisissez comment afficher les explications sur le code s\xE9lectionn\xE9 ({key.marks})",
  "selectionMarks.count": "{n, plural, one {# explication} other {# explications}}",
  "selectionMarks.off": "D\xE9sactiv\xE9es",
  "selectionMarks.dot": "Points",
  "selectionMarks.highlight": "Surlignage",
  "selectionMarks.guide": "Le marquage des explications se change ici aussi ({key.marks}).",
  "selectionMarks.changed": "Code modifi\xE9",
  "help.again": "Revoir le guide",
  "level.label": "Guide du curseur",
  "level.button": "Guide du curseur : {level}",
  "level.title": "Niveau du guide du curseur : {level} ({key.guideLevel})",
  "level.off": "D\xE9sactiv\xE9",
  "level.quiet": "Minimal",
  "level.normal": "Normal",
  "level.active": "D\xE9taill\xE9",
  "level.help.off": "Masque le curseur",
  "level.help.quiet": "Seulement quand les \xE9l\xE9ments sont hors \xE9cran, apr\xE8s une longue pause et \xE0 la fin",
  "level.help.normal": "Aussi \xE0 l'ouverture d'une remarque et apr\xE8s chaque d\xE9cision",
  "level.help.active": "Aussi les bilans de progression et le surlignage des \xE9l\xE9ments",
  "hint.btn.accept": "{key.accept} \xB7 Accepter et passer \xE0 la suivante",
  "hint.btn.dismiss": "{key.dismiss} \xB7 Rejeter (motif 1/2/3)",
  "hint.btn.ask": "{key.comment} \xB7 Commenter (question ou note)",
  "hint.btn.explain": "{key.explain} \xB7 Pas \xE0 pas",
  "hint.btn.more": "{key.ask} \xB7 Demander ou faire v\xE9rifier",
  "hint.bar.send": "\u2318\u21B5 \xB7 Terminer la revue",
  "cue.levelGuide": "Le curseur guide souvent. Trop pr\xE9sent ? Choisissez Minimal ou D\xE9sactiv\xE9 ici, dans Param\xE8tres d'affichage ({key.guideLevel}).",
  "cue.evidence": "lignes concern\xE9es",
  "cue.unsure": "Pas s\xFBr ? Appuyez sur {key.comment} pour commenter et demander",
  "cue.lines": "Les lignes concern\xE9es sont ici. {key.accept} si c\u2019est juste, {key.dismiss} sinon",
  "cue.allDone": "Tout est d\xE9cid\xE9. Appuyez sur \u2318\u21B5 pour terminer la revue",
  "cue.left": "Encore {n}",
  "cue.filesAway": "{arrow} {n, plural, one {# fichier} other {# fichiers}} {edge, select, top {plus haut} other {plus bas}}",
  "cue.linesAway": "{arrow} {n, plural, one {# ligne} other {# lignes}}",
  "cue.jump": "Entr\xE9e pour y aller",
  "cue.retryFixed": "Le nombre de tentatives est fix\xE9 ici",
  "cue.twoLines": "Ces deux lignes sont les \xE9l\xE9ments",
  "cue.askC": "Pas s\xFBr ? Appuyez sur {key.comment} pour demander",
  "cue.uses": "{n, plural, one {# utilisation} other {# utilisations}} dans ce diff",
  "cue.useOne": "Une des {n} utilisations dans ce diff",
  "cue.flagged": "La remarque porte sur ces lignes",
  "color.title": "Couleur du curseur",
  "color.purple": "Violet",
  "color.blue": "Bleu",
  "color.teal": "Sarcelle",
  "color.green": "Vert",
  "color.amber": "Ambre",
  "color.orange": "Orange",
  "color.pink": "Rose",
  "color.accent": "Couleur d'accent du th\xE8me",
  "cue.usesDef": "{n, plural, one {# utilisation} other {# utilisations}} \xB7 vers la d\xE9finition",
  "cue.value": "Avant {was} \u2192 maintenant {now}",
  "cue.keyValue": "{key} : avant {was} \u2192 maintenant {now}",
  "cue.findingHere": "Remarque sur ces lignes : {title}",
  "cue.ref": "Mentionn\xE9 : {place}",
  "select.explanation": "Explication de la s\xE9lection",
  "select.reading": "Lecture\u2026",
  "select.explainAgain": "R\xE9expliquer",
  "select.retry": "R\xE9essayer",
  "select.trace": "Pourquoi ce code est-il ici ?",
  "select.noHistory": "Aucun historique trouv\xE9",
  "select.askAgent": "Demander \xE0 l'agent",
  "select.noAnswer": "Impossible de charger l\u2019explication.",
  "select.partial": "Seule une partie de la s\xE9lection a \xE9t\xE9 lue.",
  "select.accepted": "Accept\xE9",
  "select.dismissed": "Rejet\xE9",
  "select.ask": "Demander sur la s\xE9lection",
  "select.askTitle": "Ouvre Demander avec le texte s\xE9lectionn\xE9 cit\xE9 ({key.ask})",
  "tut.1": "{n, plural, one {# remarque} other {# remarques}} \xE0 d\xE9cider. Je vous les montre dans l\u2019ordre, de la plus importante \xE0 la moins importante {step} \xB7 \xC9chap pour passer",
  "tut.drag": "Faites glisser ainsi sur le code \xE0 comprendre. L'agent l'explique aussit\xF4t {step} \xB7 \xC9chap pour passer",
  "tut.ask": "Envie d'en savoir plus ? Appuyez sur {key.ask} ou sur l'ic\xF4ne point d'interrogation \xE0 c\xF4t\xE9 du code pour poser une question sur ce code {step}",
  "tut.question": "Pourquoi ce code est-il n\xE9cessaire ?",
  "tut.example": "Voici un exemple de question. Envoyez-la : la r\xE9ponse arrive ici. Pour un simple essai, \xC9chap ferme {step}",
  "tut.own": "Envoyez-la : la r\xE9ponse arrive ici {step}",
  "tut.2": "Une remarque est une affirmation sur cette ligne. Lisez le code et d\xE9cidez si elle tient {step}",
  "tut.3": "{key.accept} pour accepter si elle tient, {key.dismiss} pour rejeter sinon. Essayez maintenant {step}",
  "tut.4": "Vous \xEAtes pass\xE9 \xE0 la remarque suivante. Une erreur ? {key.undo} l\u2019annule {step}",
  "tut.comment": "Pas s\xFBr ? {key.comment} ouvre un commentaire. \xAB Publier et transmettre \xBB l'envoie \xE0 l'agent, et la remarque affiche \xAB En attente de l'agent \xBB jusqu'\xE0 sa r\xE9ponse {step}",
  "tut.focus": "Pour \xE9clairer seulement l\xE0 o\xF9 regarder, appuyez sur {key.focusView} ou activez Vue concentr\xE9e ici, dans Param\xE8tres d'affichage. {key.focusView} de nouveau la d\xE9sactive {step}",
  "tut.5": "Quand tout est d\xE9cid\xE9, terminez la revue ici. {key.guide} affiche de nouveau le guide {step}",
  "tut.pr.files": "Les fichiers modifi\xE9s. {key.nextFile}/{key.previousFile} pour passer de l'un \xE0 l'autre ; {key.viewed} ou la case Vu le marque vu sur GitHub {step} \xB7 \xC9chap pour passer",
  "tut.pr.plus": "Survolez un num\xE9ro de ligne pour voir +, ou faites glisser sur plusieurs lignes, pour \xE9crire un commentaire {step}",
  "tut.pr.threads": "Les commentaires, revues et fils de la PR. Appuyez sur l\u2019emplacement d\u2019un fil pour le voir dans le code, puis r\xE9pondez ou r\xE9solvez-le l\xE0 {step}",
  "tut.pr.submit": "Les nouveaux commentaires restent en attente et partent ici en une seule revue : commenter, approuver ou demander des changements {step}",
  "tut.pr.agent": "Ouvrez une session d'agent pour cette PR pour l'interroger ou lui faire corriger {step}",
  "tut.pr.open": "\u2318\u2325G ouvre une autre pull request. {key.guide} affiche de nouveau le guide {step}",
  "fix.fixed": "Nouvelle correction",
  "fix.ok": "Correction valid\xE9e",
  "fix.reopen": "Redemander une correction",
  "fix.okDone": "Correction confirm\xE9e",
  "fix.reopenedDone": "Renvoy\xE9e pour une nouvelle correction",
  "fix.say": "Regardez la correction de l'agent, puis validez-la ou demandez-en une autre.",
  "fix.noChange": "Aucun changement n\xE9cessaire : {reason}",
  "fix.sayNoChange": "L'agent n'a rien chang\xE9 ici. Validez si vous \xEAtes d'accord, ou demandez une correction.",
  "fix.okToast": "Correction valid\xE9e.",
  "fix.reopenToast": "Elle repart \xE0 l'agent \xE0 la prochaine transmission.",
  "delta.since": "Depuis votre dernier passage",
  "delta.fixed": "{n, plural, one {# nouvelle correction} other {# nouvelles corrections}}",
  "delta.answered": "{n, plural, one {# nouvelle r\xE9ponse} other {# nouvelles r\xE9ponses}}",
  "delta.outside": "{n, plural, one {# ligne modifi\xE9e hors des remarques} other {# lignes modifi\xE9es hors des remarques}}",
  "delta.next": "Nouveaut\xE9 suivante ({n})",
  "delta.clear": "Tout marquer comme vu",
  "delta.outsideAt": "Hors des remarques \xB7 {path}:{line} (+{adds} \u2212{dels})",
  "delta.outsideCut": "Hors des remarques \xB7 {path}:{line} \xB7 trop volumineux pour s\u2019afficher ici",
  "checks.pass": "V\xE9rifications r\xE9ussies",
  "checks.skipped": "V\xE9rifications ignor\xE9es",
  "checks.fail": "{n, plural, one {# v\xE9rification en \xE9chec} other {# v\xE9rifications en \xE9chec}}",
  "checks.pending": "V\xE9rifications en cours",
  "checks.aria": "V\xE9rifications du projet",
  "checks.agent": "Lanc\xE9es par l'agent de correction \xB7 {time}",
  "checks.agentEarlier": "Lanc\xE9es par l'agent de correction sur un commit ant\xE9rieur \xB7 {time}",
  "checks.earlier": "V\xE9rifications ant\xE9rieures",
  "checks.github": "GitHub \xB7 PR de {head}",
  "checks.noGh": "Les v\xE9rifications GitHub ne s'affichent pas : gh est introuvable.",
  "checks.st.pass": "r\xE9ussie",
  "checks.st.fail": "en \xE9chec",
  "checks.st.pending": "en cours",
  "checks.st.skipped": "ignor\xE9e",
  "bulk.desc": "Peuvent \xEAtre d\xE9cid\xE9es ensemble",
  "bulk.descInfo": "Pas besoin de corriger",
  "bulk.accept": "Accepter les {n}",
  "bulk.dismiss": "Rejeter les {n}\u2026",
  "section.fix": "\xC0 corriger",
  "section.decide": "D\xE9cision n\xE9cessaire",
  "section.note": "Pour information",
  "section.together": "Seulement possible",
  "section.outside": "Vu hors du changement",
  "outside.desc": "List\xE9es, pas \xE0 d\xE9cider",
  "part.background": "Contexte",
  "part.what": "Ce qui se passe",
  "part.result": "Cons\xE9quence",
  "part.fix": "Pour corriger",
  "part.edit": "Modification exacte \xB7 {place}",
  "basis.rule": "R\xE8gle",
  "basis.requirement": "Exigence",
  "basis.scenario": "Sc\xE9nario",
  "basis.open": "Ouvrir le guide",
  "conf.plausible": "Non v\xE9rifi\xE9e",
  "conf.plausibleTitle": "Le relecteur n'a pas v\xE9rifi\xE9 cette remarque",
  "agreed.badge": "aussi {who}",
  "agreed.title": "Aussi signal\xE9e par {who}",
  "row.revisit": "D\xE9cider \xE0 nouveau",
  "revisit.line": "D\xE9cision pr\xE9c\xE9dente : {decision} \xE0 {commit}. Cet endroit a chang\xE9 depuis.",
  "revisit.similarHead": "D\xE9cision pr\xE9c\xE9dente",
  "revisit.similar": "Vous avez d\xE9j\xE0 tranch\xE9 une remarque semblable ici : \xAB {title} \xBB \u2014 {decision}. C'est peut-\xEAtre un autre probl\xE8me.",
  "revisit.dismissed": "rejet\xE9e ({reason})",
  "revisit.chose": "choix \xAB {choice} \xBB",
  "decide.say": "Choisissez-en une",
  "status.chosen": "\u2713 Choix : {choice}",
  "toast.chosen": "Choix : {choice} \xB7 {key.undo} pour annuler",
  "fix.serves": "Pour : {title}",
  "fix.reason": "Ne sert aucune remarque : {reason}",
  "fix.unexplained": "Non expliqu\xE9e",
  "cue.looseFix": "Ce changement ne sert aucune remarque",
  "head.whatItDoes": "Ce que fait ce changement",
  "head.verdict": "Verdict",
  "head.notChecked": "Non v\xE9rifi\xE9",
  "head.aria": "R\xE9sum\xE9 de la revue",
  "welcome.title": "Que souhaitez-vous examiner en premier ?",
  "welcome.desc": "Ouvrez une PR GitHub ou demandez \xE0 un agent de relire vos modifications.",
  "welcome.github": "Voir une PR GitHub",
  "welcome.ghDesc": "Ouvrez-la directement dans Verdict.",
  "welcome.agent": "Demander une revue \xE0 un agent",
  "welcome.agentDesc": "Relisez les modifications de cette branche et retrouvez le r\xE9sultat ici.",
  "welcome.checking": "V\xE9rification\u2026",
  "welcome.ghReady": "GitHub CLI connect\xE9",
  "welcome.recheck": "V\xE9rifier \xE0 nouveau",
  "welcome.ghAuth": "gh n'est pas connect\xE9 \xE0 GitHub. Lancez gh auth login dans un terminal, puis cliquez sur \xAB {recheck} \xBB.",
  "welcome.ghMissing": "GitHub CLI (gh) n'est pas install\xE9. Installez-le avec brew install gh dans un terminal, lancez gh auth login, puis cliquez sur \xAB {recheck} \xBB.",
  "welcome.prInput": "URL ou num\xE9ro de PR",
  "welcome.open": "Ouvrir",
  "welcome.start": "Lancer la revue avec {agent}",
  "welcome.target": "Branche {branch} \xB7 Fichiers modifi\xE9s {count}",
  "welcome.noGit": "Cet espace de travail se trouve hors d\u2019un d\xE9p\xF4t Git.",
  "welcome.noChanges": "Cette branche ne contient aucune modification \xE0 examiner.",
  "welcome.working": "Revue en cours\u2026",
  "welcome.openReview": "Ouvrir la revue",
  "welcome.keys": "Raccourcis de revue",
  "welcome.reopen": "Pour rouvrir, lancez {command} dans la palette de commandes",
  "welcome.docs": "Lire le guide",
  "gh.err.noGh": "GitHub CLI (gh) n'est pas install\xE9. Installez-le (brew install gh), puis lancez gh auth login.",
  "gh.err.auth": "gh n'est pas connect\xE9 \xE0 GitHub. Lancez gh auth login dans un terminal, puis actualisez.",
  "gh.err.sso": "Le SSO SAML de votre organisation bloque le jeton de gh. Autorisez-le pour l'organisation, puis actualisez : {url}",
  "gh.err.forbidden": "GitHub a refus\xE9 : {detail}",
  "gh.err.notFound": "Introuvable sur GitHub, ou invisible pour le compte gh : {detail}",
  "gh.err.rateLimited": "La limite de requ\xEAtes GitHub est atteinte. R\xE9essayez apr\xE8s {at}.",
  "gh.err.network": "Impossible de joindre GitHub : {detail}",
  "gh.err.invalid": "GitHub a refus\xE9 la requ\xEAte : {detail}",
  "gh.err.graphql": "Erreur GitHub : {detail}",
  "gh.err.stale": "La PR a de nouveaux commits (head {detail}). Actualisez avant d'\xE9crire ; votre texte est conserv\xE9.",
  "gh.err.localAhead": "Le diff de cette revue n'est pas le head de la PR ({detail}). Actualisez pour continuer sur le head de la PR (poussez d'abord vos commits) ; votre texte est conserv\xE9.",
  "gh.err.unknownOutcome": "Pas s\xFBr que ce soit arriv\xE9 sur GitHub ({detail}). Actualisez pour v\xE9rifier avant de renvoyer ; votre texte est conserv\xE9.",
  "gh.err.changed": "Ceci a chang\xE9 sur GitHub depuis son affichage ici, rien n'a donc \xE9t\xE9 envoy\xE9. La derni\xE8re version est affich\xE9e : v\xE9rifiez-la, puis r\xE9essayez. Votre texte est conserv\xE9.",
  "gh.err.busy": "La requ\xEAte pr\xE9c\xE9dente est encore en cours d'envoi.",
  "gh.err.noPr": "Cette branche n'a pas de pull request sur GitHub.",
  "gh.err.whichPr": "Impossible de savoir \xE0 quelle pull request appartient cette branche : {detail}. {gone, select, none {} other {Celle que vous aviez choisie, {gone}, n'est plus celle de cette branche. }}{full, select, none {} other {{full} a trop de pull requests ouvertes depuis des branches de ce nom pour toutes les lire. }}{shown, plural, =0 {} other {Les # premiers choix sont affich\xE9s. }}Choisissez-en une ou ouvrez-la par son URL.",
  "gh.err.account": "gh utilise maintenant le compte {detail}, pas celui qui a lu cette PR : rien n'a \xE9t\xE9 envoy\xE9. Ce que vous avez \xE9crit reste avec l'ancien compte et r\xE9appara\xEEt ici quand gh l'utilise de nouveau.",
  "gh.err.oldDraft": "Votre revue en attente a commenc\xE9 sur un commit plus ancien ({detail}) : ses commentaires sont sur les lignes de ce commit et rien n'a \xE9t\xE9 envoy\xE9. Supprimez-la (Envoyer la revue \u2192 Abandonner) ou envoyez-la sur GitHub, puis r\xE9essayez. Votre texte est conserv\xE9.",
  "gh.err.draftCommit": "GitHub n'indique pas sur quel commit se trouve votre revue en attente : rien n'a \xE9t\xE9 envoy\xE9. Supprimez-la (Envoyer la revue \u2192 Abandonner) ou envoyez-la sur GitHub, puis r\xE9essayez. Votre texte est conserv\xE9.",
  "gh.err.draftLarge": "Votre revue en attente a {detail} commentaires, plus que Verdict ne peut v\xE9rifier en une lecture : rien n'a \xE9t\xE9 envoy\xE9. Envoyez-la ou supprimez-la sur GitHub. Votre texte est conserv\xE9.",
  "gh.err.mergeChanged": "Les conditions de fusion ont chang\xE9 sur GitHub depuis leur affichage ici : rien n'a \xE9t\xE9 fusionn\xE9. Actualisez, v\xE9rifiez-les, puis r\xE9essayez.",
  "gh.err.mergePolicy": "Impossible de lire les r\xE8gles de fusion de {detail} : aucune m\xE9thode n'est propos\xE9e.",
  "gh.err.mergeBypass": "Vous pouvez contourner les r\xE8gles de {detail}, et une fusion depuis ici pourrait en ignorer une sans le dire. Fusionnez sur GitHub.",
  "gh.badUrl": "Ce n'est pas une pull request : utilisez une URL de PR, owner/repo#123, owner/repo 123 ou 123.",
  "gh.noRepo": "gh ne trouve aucun d\xE9p\xF4t GitHub dans cet espace de travail : tapez owner/repo#123.",
  "file.renamedFrom": "depuis {path}",
  "moved.to": "D\xE9plac\xE9 vers {place}",
  "moved.from": "D\xE9plac\xE9 depuis {place}",
  "moved.toFile": "D\xE9plac\xE9 vers un autre fichier",
  "moved.fromFile": "D\xE9plac\xE9 depuis un autre fichier",
  "moved.toHere": "D\xE9plac\xE9 ailleurs dans ce fichier",
  "moved.fromHere": "D\xE9plac\xE9 depuis un autre endroit de ce fichier",
  "moved.changed": "Lignes modifi\xE9es : {changed} sur {n}",
  "moved.same": "Aucune ligne modifi\xE9e",
  "moved.short": "{changed}/{n} modifi\xE9es",
  "moved.seeNew": "Voir le nouvel emplacement",
  "moved.seeOld": "Voir l\u2019ancien emplacement",
  "screens.button": "\xC9crans {n}",
  "screens.title": "Images avant et apr\xE8s des \xE9crans que ce fichier modifie",
  "screens.views": "Mode de comparaison",
  "screens.view.side": "C\xF4te \xE0 c\xF4te",
  "screens.view.swipe": "Balayer",
  "screens.view.changes": "Changements",
  "screens.before": "Avant",
  "screens.after": "Apr\xE8s",
  "screens.added": "Nouvelle image : il n'y a pas d'avant.",
  "screens.deleted": "Image supprim\xE9e : il n'y a pas d'apr\xE8s.",
  "screens.areas": "{n, plural, one {# zone modifi\xE9e} other {# zones modifi\xE9es}}",
  "screens.same": "Aucune diff\xE9rence visible",
  "screens.same.frames": "Premi\xE8re image seule compar\xE9e : identique",
  "screens.same.colours": "Identique, petits \xE9carts de couleur exclus",
  "screens.same.both": "Premi\xE8re image seule compar\xE9e : identique, petits \xE9carts de couleur exclus",
  "screens.uncompared": "Impossible de comparer les images",
  "screens.split": "Ligne entre avant et apr\xE8s",
  "screens.previous": "Image pr\xE9c\xE9dente",
  "screens.next": "Image suivante",
  "screens.reading": "Lecture des images\u2026",
  "screens.failed": "Impossible de lire l'image.",
  "screens.never": "Cette image ne peut pas \xEAtre affich\xE9e ici. Verdict affiche les PNG, JPEG, GIF et WebP jusqu'\xE0 5 Mio et 50 millions de pixels.",
  "make.button": "Cr\xE9er les images avant/apr\xE8s",
  "make.title": "Images avant et apr\xE8s, cr\xE9\xE9es avec le Storybook du projet",
  "make.making": "Cr\xE9ation des images\u2026",
  "make.note": "Cela ex\xE9cute le code de la pull request sur cet ordinateur : ses paquets sont install\xE9s et son Storybook est compil\xE9, avant et apr\xE8s la modification, dans des dossiers temporaires. Cela prend quelques minutes ; vous pouvez continuer la revue.",
  "make.reach.mac": "Un bac \xE0 sable tient le code \xE0 l'\xE9cart de vos autres fichiers, de vos connexions et des autres programmes. Pendant l'installation des paquets, il acc\xE8de \xE0 Internet et \xE0 votre r\xE9seau local, et pourrait envoyer le code source de la pull request et les paquets copi\xE9s de votre checkout. Les scripts d'installation ne sont ex\xE9cut\xE9s que si la compilation \xE9choue sans eux. Un processus peut rester ensuite, dans le bac \xE0 sable et sans r\xE9seau.",
  "make.reach.linux": "Un bac \xE0 sable tient le code \xE0 l'\xE9cart de vos autres fichiers et de vos connexions. Pendant l'installation des paquets, il acc\xE8de \xE0 Internet, \xE0 votre r\xE9seau local et aux serveurs de cet ordinateur, et pourrait envoyer le code source de la pull request et les paquets copi\xE9s de votre checkout. Les scripts d'installation ne sont ex\xE9cut\xE9s que si la compilation \xE9choue sans eux.",
  "make.run": "Ex\xE9cuter et cr\xE9er",
  "make.stop": "Arr\xEAter",
  "make.meanwhile": "Vous pouvez continuer la revue. Cela continue si vous quittez l'onglet.",
  "make.made": "Les images sont pr\xEAtes.",
  "make.none": "Cette ex\xE9cution n'a cr\xE9\xE9 aucune image de ce fichier : Storybook ne contient pas sa story, ou la limite de 60 stories a \xE9t\xE9 atteinte. Cr\xE9ez-les d'ici pour commencer par ce fichier.",
  "make.stopped": "Arr\xEAt\xE9. Rien n'a \xE9t\xE9 conserv\xE9.",
  "make.output": "Sortie des outils du projet",
  "make.unstable": "Instable",
  "make.unstableTitle": "Deux images du m\xEAme commit sont diff\xE9rentes : ce qui diff\xE8re ici ne vient peut-\xEAtre pas de la modification.",
  "make.step.files": "\xC9criture des deux commits dans des dossiers de travail",
  "make.step.install": "Installation des paquets",
  "make.step.scripts": "Ex\xE9cution des scripts d'installation des paquets",
  "make.step.build": "Compilation de Storybook",
  "make.step.pictures": "Prise des images",
  "make.lacks.sandbox": "La cr\xE9ation d'images n\xE9cessite un bac \xE0 sable pour le code de la pull request : macOS, ou Linux avec bubblewrap (bwrap) install\xE9. Rouvrez ensuite la revue.",
  "make.lacks.browser": "La cr\xE9ation d'images n\xE9cessite Chrome, Edge, Brave ou Chromium sur cet ordinateur. Rouvrez ensuite la revue.",
  "make.lacks.node": "La cr\xE9ation d'images n\xE9cessite Node.js sur cet ordinateur. Rouvrez ensuite la revue.",
  "make.failed.busy": "D'autres images sont en cours de cr\xE9ation. R\xE9essayez quand elles seront pr\xEAtes.",
  "make.failed.browser": "Le navigateur s'est ferm\xE9 ou n'a pas r\xE9pondu.",
  "make.failed.node": "Node.js est introuvable sur cet ordinateur.",
  "make.failed.files": "Les deux commits n'ont pas pu \xEAtre \xE9crits dans des dossiers de travail.",
  "make.failed.lock": "Le projet n'a pas de lockfile : ses paquets ne peuvent pas \xEAtre install\xE9s tels qu'il les d\xE9finit.",
  "make.failed.tool": "Bun n'est pas encore pris en charge : Verdict conna\xEEt npm, Yarn et pnpm.",
  "make.failed.corepack": "Ici, Yarn et pnpm ont besoin de Corepack. Installez-le (`npm install -g corepack`) et r\xE9essayez.",
  "make.failed.install": "Les paquets n'ont pas pu \xEAtre install\xE9s. Un registre priv\xE9 ne peut pas \xEAtre utilis\xE9, car le code ne re\xE7oit aucune de vos connexions. Les paquets d'un checkout avec le m\xEAme lockfile sont utilis\xE9s \xE0 la place, s'ils ont \xE9t\xE9 install\xE9s apr\xE8s la derni\xE8re modification de ce lockfile.",
  "make.failed.scripts": "La compilation a \xE9chou\xE9 sans les scripts d'installation des paquets. Ex\xE9cutez-la pour essayer avec eux.",
  "make.failed.build": "Storybook n'a pas pu \xEAtre compil\xE9.",
  "make.failed.refused": "La compilation a tent\xE9 une action que le bac \xE0 sable n'autorise pas, comme le r\xE9seau ou des fichiers hors de son dossier de travail.",
  "make.failed.storybook": "Le projet n'a pas Storybook 7 ou une version plus r\xE9cente.",
  "make.failed.stories": "Storybook a \xE9t\xE9 compil\xE9, mais ne contient aucune de ces stories.",
  "make.failed.time": "L'op\xE9ration a d\xE9pass\xE9 20 minutes et a \xE9t\xE9 arr\xEAt\xE9e.",
  "make.failed.memory": "L'op\xE9ration a utilis\xE9 plus de 4 Go de m\xE9moire et a \xE9t\xE9 arr\xEAt\xE9e.",
  "make.failed.other": "Les images n'ont pas pu \xEAtre cr\xE9\xE9es.",
  "file.note.binary": "Fichier binaire : aucune ligne \xE0 afficher ni \xE0 commenter.",
  "file.note.missing": "Le diff de ce fichier n'est pas ici : GitHub n'a pas envoy\xE9 de patch, ou la PR est trop grosse pour un seul fichier de revue. Ouvrez-le sur GitHub.",
  "file.note.renamed": "Renomm\xE9 sans modification.",
  "file.note.rebuilt": "diff reconstruit",
  "file.note.rebuiltTitle": "GitHub n'a pas envoy\xE9 de patch ; ce diff a \xE9t\xE9 reconstruit \xE0 partir des fichiers base et head. GitHub peut refuser les commentaires hors de son propre diff.",
  "gh.loading": "GitHub : chargement de la PR\u2026",
  "gh.failed": "GitHub : non connect\xE9",
  "gh.cachedReadFailed": "Impossible d\u2019actualiser la pull request. Les informations affich\xE9es peuvent \xEAtre obsol\xE8tes.",
  "gh.readFailed": "Impossible de charger les informations de la pull request.",
  "gh.retry": "R\xE9essayer",
  "gh.refresh": "Actualiser depuis GitHub",
  "gh.changePr": "Changer de PR",
  "gh.changePrTitle": "Choisir une autre pull request \xE0 laquelle appartient cette branche",
  "gh.pickPr": "Choisissez la pull request de cette revue :",
  "gh.onlyPr": "Aucune autre pull request ne correspond \xE0 cette branche.",
  "gh.openInBrowser": "Ouvrir la PR #{n} dans le navigateur",
  "gh.sending": "Envoi \xE0 GitHub\u2026",
  "gh.reconciled": "La connexion a coup\xE9, mais GitHub montre que c'est pass\xE9.",
  "gh.pr.open": "Ouverte",
  "gh.pr.draft": "Brouillon",
  "gh.pr.closed": "Ferm\xE9e",
  "gh.pr.merged": "Fusionn\xE9e",
  "gh.decision.APPROVED": "Approuv\xE9e",
  "gh.decision.CHANGES_REQUESTED": "Modifications demand\xE9es",
  "gh.decision.REVIEW_REQUIRED": "Revue requise",
  "gh.pendingSubmit": "{n} en attente \xB7 Envoyer la revue",
  "gh.capped": "GitHub liste au plus 3 000 fichiers : {shown} affich\xE9s sur {total}. Les autres ne sont pas dans cette revue.",
  "gh.headMoved": "La PR a de nouveaux commits (head {head} ; cette revue montre {mine}), les commentaires de ligne sont donc bloqu\xE9s. Actualisez pour continuer sur le nouveau diff en gardant vos d\xE9cisions et votre texte.",
  "gh.rebuild": "Actualiser",
  "gh.headDiffers": "Le diff de cette revue n'est pas le head de la PR sur GitHub (nouveaux commits sur la PR, branche locale en retard, ou diff \xE9crit par l'agent), les commentaires de ligne sont donc bloqu\xE9s. Actualisez pour continuer sur le head de la PR en gardant vos d\xE9cisions et votre texte.",
  "gh.unpushed": "{n, plural, one {La branche locale a un commit} other {La branche locale a # commits}} que GitHub n'a pas : cette revue montre du code absent de la PR. Poussez, puis actualisez. D'ici l\xE0, les commentaires de ligne sont bloqu\xE9s.",
  "gh.refreshed": "Sur le head de la PR. {n, plural, one {Un fichier a chang\xE9 ; sa marque Vu a \xE9t\xE9 retir\xE9e} other {# fichiers ont chang\xE9 ; leurs marques Vu ont \xE9t\xE9 retir\xE9es}} : {list}",
  "gh.refreshedSame": "Sur le head de la PR. Aucun diff de fichier n'a chang\xE9.",
  "gh.refreshRaced": "Le diff de la revue a encore chang\xE9 pendant l'actualisation (un agent ou un autre onglet l'\xE9crit). Actualisez de nouveau une fois termin\xE9.",
  "gh.diffMoved": "Le diff de la revue a chang\xE9 pendant la v\xE9rification, rien n'a donc \xE9t\xE9 envoy\xE9. Votre texte est conserv\xE9 : v\xE9rifiez o\xF9 il se trouve, puis renvoyez-le.",
  "gh.prLoading": "La pull request de cette revue est encore en cours de chargement, rien n'a donc \xE9t\xE9 envoy\xE9. Votre texte est conserv\xE9 : renvoyez-le une fois charg\xE9e.",
  "gh.linesUnread": "Les lignes de ce fichier ne sont pas encore l\xE0, rien n'a donc \xE9t\xE9 envoy\xE9. Votre texte garde sa place : actualisez, ou copiez-le dans un commentaire de fichier.",
  "gh.refreshedApart": "Certains constats visent des lignes que le nouveau diff ne montre plus : le nouveau head s'est ouvert comme revue \xE0 part ; celle-ci reste telle quelle.",
  "gh.refreshedBig": "Avec les lignes o\xF9 se trouvent des remarques, des notes et des champs ouverts, le nouveau diff d\xE9passe la limite d'un fichier de revue (8 Mio) : il n'a pas \xE9t\xE9 mis en place. Cette revue reste telle quelle.",
  "gh.notReady": "GitHub n'est pas encore charg\xE9.",
  "gh.conversation": "Conversation",
  "gh.noConversation": "Pas encore de commentaire ni de fil",
  "gh.kind.comment": "Commentaire",
  "gh.kind.thread": "Fil",
  "gh.review.APPROVED": "A approuv\xE9",
  "gh.review.CHANGES_REQUESTED": "A demand\xE9 des modifications",
  "gh.review.COMMENTED": "A comment\xE9",
  "gh.review.DISMISSED": "Revue annul\xE9e",
  "gh.replies": "{n, plural, one {# r\xE9ponse} other {# r\xE9ponses}}",
  "gh.hidden": "Commentaire masqu\xE9 sur GitHub ({reason})",
  "gh.toCode": "Voir dans le code",
  "gh.toCodeNow": "\xC9crit sur un code ant\xE9rieur. Va \xE0 la m\xEAme ligne telle qu\u2019elle est maintenant.",
  "gh.toFile": "Ligne incertaine : ouvre seulement le fichier",
  "gh.moreCode": "Voir plus de code",
  "gh.lessCode": "Voir moins de code",
  "gh.codeLines": "{n, plural, one {# ligne de code} other {# lignes de code}}",
  "gh.wide": "Voir en grand",
  "gh.wideHere": "Ouvert \xE0 droite",
  "gh.backToCode": "Retour au code",
  "gh.unread.comments": "Impossible de lire les commentaires g\xE9n\xE9raux.",
  "gh.unread.reviews": "Impossible de lire les r\xE9sum\xE9s des revues.",
  "gh.unread.slow": "GitHub les envoie encore. Le reste est affich\xE9 en attendant ; r\xE9essayez dans un instant.",
  "gh.state.unresolved": "Non r\xE9solus",
  "gh.state.outdated": "Obsol\xE8tes",
  "gh.state.resolved": "R\xE9solus",
  "gh.resolvedReadOnly": "Ouvrez la PR dans un arbre de travail pour r\xE9pondre ou rouvrir ce fil.",
  "gh.apart.unanchored": "Pas de ligne actuelle",
  "gh.apart.headDiffers": "Autre version",
  "gh.apart.noFile": "Fichier hors de cette revue",
  "gh.originalHunk": "Le code sur lequel ce fil a \xE9t\xE9 \xE9crit",
  "gh.threadAria": "Fil GitHub sur {where}, {state}",
  "gh.left": "ancien",
  "gh.ghost": "utilisateur supprim\xE9",
  "gh.authorBadge": "Auteur",
  "gh.pendingBadge": "En attente",
  "gh.edit": "Modifier",
  "gh.delete": "Supprimer",
  "gh.save": "Enregistrer",
  "gh.editPlaceholder": "Modifier le commentaire (Markdown)",
  "gh.expand": "Afficher",
  "gh.fold": "Masquer",
  "gh.resolve": "R\xE9soudre",
  "gh.unresolve": "Rouvrir",
  "gh.reply": "R\xE9pondre",
  "gh.replyNow": "R\xE9pondre (publi\xE9 tout de suite)",
  "gh.replyPending": "R\xE9pondre (ajout\xE9 \xE0 votre revue en attente)",
  "gh.replyKept": "R\xE9ponse : votre texte est conserv\xE9 ici",
  "gh.replyNowHint": "Publi\xE9 tout de suite ; tout le monde sur la PR le voit.",
  "gh.replyPendingHint": "Ajout\xE9 \xE0 votre revue en attente ; les autres le voient \xE0 l'envoi.",
  "gh.replySuggested": "R\xE9ponse sugg\xE9r\xE9e : {text} Dans le champ de r\xE9ponse vide, appuyez sur Tab pour l'utiliser ou sur \xC9chap pour la masquer.",
  "gh.replyUse": "Utiliser la r\xE9ponse sugg\xE9r\xE9e (Tab)",
  "gh.comment": "Commenter",
  "gh.commentTitle": "Commenter les lignes s\xE9lectionn\xE9es (ajout\xE9 \xE0 votre revue en attente)",
  "gh.crossHunk": "Un commentaire ne peut pas couvrir deux hunks",
  "gh.notInDiff": "Cette ligne n'est pas dans le diff de GitHub : ce sera un commentaire de fichier.",
  "gh.newComment": "Nouveau commentaire \xB7 {where}",
  "gh.composeAria": "Nouveau commentaire GitHub sur {where}",
  "gh.composePlaceholder": "\xC9crivez un commentaire (Markdown). Rien n'est publi\xE9 avant l'envoi de la revue.",
  "gh.pendingHint": "Ajout\xE9 \xE0 votre revue en attente : vous seul le voyez avant l'envoi.",
  "gh.commentOnLine": "Commenter la ligne {from}",
  "gh.commentOnLines": "Commenter les lignes {from} \xE0 {to}",
  "gh.askOnLine": "Demander \xE0 propos de la ligne {from}",
  "gh.askOnLines": "Demander \xE0 propos des lignes {from} \xE0 {to}",
  "gh.askPlaceholder": "Posez une question \xE0 l'agent sur ces lignes",
  "gh.askHint": "L'agent r\xE9pond \xE0 propos de ces lignes.",
  "gh.singleHint": "Un commentaire unique est publi\xE9 tout de suite ; Commencer une revue le garde en attente jusqu'\xE0 l'envoi.",
  "gh.addSingle": "Ajouter un commentaire unique",
  "gh.startReview": "Commencer une revue",
  "gh.addReviewComment": "Ajouter un commentaire de revue",
  "gh.fileComment": "fichier",
  "gh.commentFile": "Commenter tout le fichier",
  "gh.askFile": "Demander \xE0 propos de tout le fichier",
  "gh.askOnFile": "Demander \xE0 propos de tout le fichier {path}",
  "gh.askFilePlaceholder": "Posez une question \xE0 l'agent sur ce fichier",
  "gh.askFileHint": "La r\xE9ponse s'affiche ici.",
  "gh.lostText": "Texte non envoy\xE9",
  "gh.lostThread": "Commentaire ou fil supprim\xE9",
  "gh.lostTextHint": "Son emplacement n'est plus dans la pull request. Copiez ce dont vous avez besoin, puis supprimez-le.",
  "storage.full": "Le stockage de Verdict sur cet appareil est plein et toutes ses revues sont en cours d\u2019utilisation. La position de lecture, les fichiers vus et les co\xFBts ne seront pas enregistr\xE9s tant qu\u2019aucune n\u2019est rest\xE9e un jour sans \xEAtre utilis\xE9e.",
  "draft.failed": "Impossible d\u2019enregistrer ce brouillon sur cet appareil. {detail}",
  "draft.tooLong": "Ce brouillon est trop long pour \xEAtre enregistr\xE9. Copiez le texte avant de quitter l\u2019onglet.",
  "box.unknownHint": "R\xE9sultat de l\u2019envoi inconnu. Ce texte reste ici jusqu\u2019\xE0 ce que la question enregistr\xE9e apparaisse.",
  "box.lostHint": "Il n'a plus sa place dans cette revue. Copiez ce dont vous avez besoin, puis supprimez-le.",
  "box.otherHint": "\xC9crit dans une autre revue. Il y retourne quand cette revue est ouverte. Copiez ce dont vous avez besoin, ou supprimez-le.",
  "box.noteHint": "Note de rejet \xE9crite pour d'autres constats que ceux choisis. Elle revient quand vous rejetez exactement ceux-l\xE0.",
  "box.keysHeld": "Le champ o\xF9 vous \xE9criviez n'est plus ici. Appuyez sur \xC9chap ou cliquez pour utiliser les touches.",
  "gh.lostTextDiscard": "Supprimer le texte",
  "gh.away": "{n, plural, one {# brouillon non envoy\xE9} other {# brouillons non envoy\xE9s}}",
  "gh.awayAccount": "compte {account}",
  "gh.copy": "Copier",
  "gh.copied": "Copi\xE9.",
  "gh.viewed": "Vu",
  "gh.viewedTitle": "Marquer comme vu sur GitHub",
  "gh.dismissed": "Modifi\xE9 depuis",
  "gh.dismissedTitle": "Vous l'aviez marqu\xE9 comme vu, puis il a chang\xE9 : regardez \xE0 nouveau.",
  "gh.toPr": "En commentaire de PR",
  "gh.toPrTitle": "Ouvre un commentaire GitHub avec le texte de cette remarque, \xE0 modifier ; il n'entre dans votre revue en attente que si vous l'ajoutez.",
  "gh.suggestion": "Modification sugg\xE9r\xE9e",
  "gh.submitTitle": "Envoyer la revue",
  "gh.submitPending": "{n, plural, one {# commentaire en attente est publi\xE9} other {# commentaires en attente sont publi\xE9s}} avec elle.",
  "gh.submitNoPending": "Aucun commentaire en attente : seul le r\xE9sum\xE9 ci-dessous est publi\xE9.",
  "gh.submitUnsent": "{n, plural, one {# commentaire non envoy\xE9 ne fait} other {# commentaires non envoy\xE9s ne font}} pas partie de cette revue.",
  "gh.submitUnsentShow": "Voir le commentaire",
  "gh.submitPlaceholder": "R\xE9sum\xE9 (facultatif pour Commenter ; Markdown)",
  "gh.event.COMMENT": "Commenter",
  "gh.event.APPROVE": "Approuver",
  "gh.event.REQUEST_CHANGES": "Demander des modifications",
  "gh.eventDesc.COMMENT": "Un avis sans approbation.",
  "gh.eventDesc.APPROVE": "Approuver la fusion de ces modifications.",
  "gh.eventDesc.REQUEST_CHANGES": "Un avis \xE0 traiter avant la fusion.",
  "gh.submit": "Envoyer la revue",
  "gh.merge.MERGE": "Cr\xE9er un commit de fusion",
  "gh.merge.SQUASH": "Squasher et fusionner",
  "gh.merge.REBASE": "Rebaser et fusionner",
  "gh.merge.title.MERGE": "Fusionner #{n} avec un commit de fusion ?",
  "gh.merge.title.SQUASH": "Squasher et fusionner #{n} ?",
  "gh.merge.title.REBASE": "Rebaser et fusionner #{n} ?",
  "gh.merge.choose": "Choisir la m\xE9thode de fusion",
  "gh.merge.queue": "Ajouter \xE0 la file de fusion sur GitHub",
  "gh.merge.queued": "Dans la file de fusion",
  "gh.merge.none": "Les r\xE8gles de cette branche n'autorisent aucune m\xE9thode de fusion.",
  "gh.merge.why.conflicts": "Conflits avec la branche de base",
  "gh.merge.why.changes": "Modifications demand\xE9es",
  "gh.merge.why.approvals": "Approbations manquantes",
  "gh.merge.why.failed": "{n, plural, one {# v\xE9rification obligatoire en \xE9chec} other {# v\xE9rifications obligatoires en \xE9chec}}",
  "gh.merge.why.running": "{n, plural, one {# v\xE9rification obligatoire non termin\xE9e} other {# v\xE9rifications obligatoires non termin\xE9es}}",
  "gh.merge.why.threads": "{n, plural, one {# conversation non r\xE9solue} other {# conversations non r\xE9solues}}",
  "gh.merge.why.behind": "En retard sur la branche de base",
  "gh.merge.why.checking": "V\xE9rification de la possibilit\xE9 de fusionner",
  "gh.merge.why.blocked": "Bloqu\xE9e par une r\xE8gle GitHub",
  "gh.merge.why.moved": "La revue ne porte pas sur le dernier commit de la PR : actualisez",
  "gh.merge.why.method": "Cette m\xE9thode n\u2019est plus autoris\xE9e. Annulez et choisissez \xE0 nouveau.",
  "gh.merge.why.changed": "Les conditions de fusion ont chang\xE9 depuis l\u2019ouverture. Annulez et v\xE9rifiez-les \xE0 nouveau.",
  "gh.merge.why.unknown": "La fusion a \xE9t\xE9 envoy\xE9e, mais son r\xE9sultat n\u2019est pas encore connu. V\xE9rification de GitHub en cours.",
  "gh.merge.over": "GitHub affiche toujours cette PR ouverte : d\u2019apr\xE8s ce qui est visible, elle n\u2019a pas \xE9t\xE9 fusionn\xE9e. Vous pouvez relancer la fusion.",
  "gh.merge.unapproved": "Pas encore d\u2019approbation d\u2019une personne ayant un acc\xE8s en \xE9criture",
  "gh.merge.older": "Des commits ont \xE9t\xE9 ajout\xE9s apr\xE8s l\u2019approbation.",
  "gh.merge.checks": "{n, plural, =0 {Aucune v\xE9rification r\xE9ussie} one {# v\xE9rification r\xE9ussie} other {# v\xE9rifications r\xE9ussies}}",
  "gh.merge.running": "{n} en cours",
  "gh.merge.approvals": "{n, plural, one {# approbation} other {# approbations}}",
  "gh.merge.noConflicts": "Aucun conflit",
  "gh.merge.optional": "V\xE9rifications facultatives en \xE9chec : {names}",
  "gh.merge.pending": "{n, plural, one {# commentaire en attente n'est pas envoy\xE9. La fusion ne le publie pas.} other {# commentaires en attente ne sont pas envoy\xE9s. La fusion ne les publie pas.}}",
  "gh.discard": "Abandonner la revue en attente",
  "gh.discardConfirm": "Appuyez encore pour supprimer {n} commentaires en attente",
  "gh.openTitle": "Ouvrir une pull request",
  "gh.openDesc": "Collez l'URL d'une PR, ou tapez owner/repo#123, owner/repo 123, ou juste 123 pour le d\xE9p\xF4t de cet espace de travail.",
  "gh.local.open": "Ouvrir comme worktree local",
  "gh.local.remote": "Voir sans checkout",
  "gh.local.noProject": "Aucun projet Orca n'a {repo} comme remote : impossible d'ouvrir en worktree local. Vous pouvez la voir sans checkout.",
  "gh.local.pick": "Plusieurs projets Orca ont {repo} comme remote. Choisissez-en un.",
  "gh.local.project": "Projet",
  "gh.local.existing": "L'espace de travail {name} est d\xE9j\xE0 sur la branche de cette PR ; elle s'ouvre l\xE0.",
  "gh.local.forkPush": "PR d'un fork : les push vont sur la branche du fork de l'auteur (il autorise les modifications des mainteneurs).",
  "gh.local.forkNoPush": "PR d'un fork dont l'auteur n'autorise pas les modifications des mainteneurs : vos push n'atteindront pas la PR.",
  "ask.changeTitle": "Appliquer ces changements \xE0 la PR ?",
  "ask.changeAwaiting": "En attente de votre approbation",
  "ask.changeNew": "Cr\xE9er un arbre de travail pour {agent}",
  "ask.changePush": "Cr\xE9er un commit et le pousser sur {branch} dans {repo}",
  "ask.changeCommit": "Cr\xE9er un commit local",
  "ask.changeApprovePush": "Approuver et pousser",
  "ask.changeApprove": "Approuver et lancer les modifications",
  "ask.changeSending": "Envoi de la demande \xE0 {agent}\u2026",
  "ask.changeWorking": "Traitement de la demande en cours",
  "ask.changeCancelled": "Demande de modification annul\xE9e",
  "ask.changeHead": "La PR a chang\xE9. Actualisez la revue et posez \xE0 nouveau la question.",
  "ask.changeDone.fetch": "Dernier commit de la PR r\xE9cup\xE9r\xE9",
  "ask.changeDone.create": "Espace de travail cr\xE9\xE9",
  "ask.changeDone.checkout": "Branche de la PR active",
  "ask.changeDone.send": "Demande envoy\xE9e",
  "ask.changeLocalOnly": "L\u2019autorisation de pousser reste \xE0 confirmer. Les changements restent locaux.",
  "ask.changeExisting": "Une nouvelle session {agent} travaille dans l\u2019espace de travail {name}",
  "ask.changeBusy": "{agent} travaille dans cet espace de travail. Vous pourrez approuver quand il aura termin\xE9.",
  "ask.changeBehind": "L\u2019espace de travail {workspace} est en retard sur la PR. R\xE9cup\xE9rez le dernier commit de la PR, puis r\xE9essayez.",
  "ask.changeAhead": "Le push inclut aussi les commits locaux de cet espace de travail ({n}) :",
  "ask.changeDirty": "Cet espace de travail contient des changements sans commit. L\u2019agent a pour consigne de ne pas les inclure.",
  "ask.changeExpired": "Cette proposition ne peut plus \xEAtre approuv\xE9e. Posez \xE0 nouveau la question.",
  "ask.changeAgain": "Quelque chose a chang\xE9 avant l\u2019approbation, rien n\u2019a \xE9t\xE9 envoy\xE9. V\xE9rifiez la demande ci-dessous et approuvez-la \xE0 nouveau.",
  "ask.changeNotSaved": "Impossible d\u2019enregistrer. Rien n\u2019a \xE9t\xE9 envoy\xE9 \xE0 l\u2019agent. R\xE9essayez.",
  "gh.local.step.fetch": "R\xE9cup\xE9ration du head de la PR\u2026",
  "gh.local.step.create": "Cr\xE9ation de l'espace de travail (le setup s'ex\xE9cute)\u2026",
  "gh.local.step.checkout": "Checkout de la branche de la PR\u2026",
  "gh.local.step.open": "Ouverture de la revue\u2026",
  "gh.local.done": "Revue ouverte dans le worktree local.",
  "gh.local.lost": "Le nouvel espace de travail est introuvable.",
  "gh.local.looking": "Recherche de la PR\u2026",
  "gh.openUrlAria": "URL de la pull request",
  "gh.opening": "Lecture de la PR sur GitHub\u2026",
  "gh.opened": "Ouverte dans un nouvel onglet.",
  "tabs.aria": "Liste",
  "behavior.title": "Comportement modifi\xE9",
  "behavior.ask": "Posez une question \xE0 l'agent sur ce changement",
  "tabs.findings": "Remarques {n}",
  "tabs.files": "Fichiers {n}",
  "tabs.conversation": "Conversation {n}",
  "order.title": "Ordre de revue",
  "order.collapse": "Replier la carte",
  "order.expand": "D\xE9plier la carte",
  "order.current": "En cours",
  "order.viewed": "Vu",
  "order.more": "{n} de plus",
  "order.startTitle": "Par o\xF9 commencer",
  "order.intro": "Ouvrez la carte pour voir les liens entre les fichiers modifi\xE9s.",
  "order.show": "Voir la carte",
  "order.start": "Commencer par le premier fichier",
  "order.later": "Plus tard",
  "order.first": "\xC0 voir en premier",
  "order.types": "Types et API",
  "order.typesReason": "Examinez les contrats qui d\xE9finissent le changement.",
  "order.core": "Logique principale",
  "order.coreReason": "Examinez les changements de comportement.",
  "order.callers": "Code appelant",
  "order.callersReason": "Rep\xE9rez les usages du nouveau comportement.",
  "order.tests": "Tests",
  "order.testsReason": "V\xE9rifiez les cas couverts par le changement.",
  "order.skim": "\xC0 parcourir",
  "order.skimReason": "Parcourez les fichiers g\xE9n\xE9r\xE9s, les verrous, les mocks, les stories, les images, les renommages et les imports modifi\xE9s.",
  "files.viewedAria": "Vu sur GitHub : {path} ({key.viewed})",
  "files.threads": "{n, plural, one {# fil ouvert} other {# fils ouverts}}",
  "agent.choose": "Choisir un agent et un mod\xE8le",
  "agent.openChoice": "Ouvrir {agent}",
  "agent.opening": "Ouverture de {agent}\u2026",
  "agent.searchChoice": "Rechercher des agents et des mod\xE8les",
  "agent.modelDefault": "Par d\xE9faut",
  "agent.effort": "Effort",
  "agent.loadingList": "Chargement des agents\u2026",
  "agent.loadingModels": "Chargement des mod\xE8les\u2026",
  "agent.modelsMissing": "Impossible de lire les mod\xE8les de cet agent.",
  "agent.listMissing": "Impossible de lire la liste des agents install\xE9s.",
  "agent.choiceNext": "Ce choix s\u2019applique au prochain nouvel agent.",
  "agent.toolsSettings": "Activez Verdict pour cet agent dans R\xE9glages \u2192 Serveurs MCP d\u2019Orca. Sinon, les r\xE9ponses restent dans le terminal.",
  "agent.toolsTerminal": "Les r\xE9ponses restent dans le terminal.",
  "agent.noChoiceMatches": "Aucun agent ni mod\xE8le ne correspond.",
  "agent.choiceUnavailable": "{agent} n\u2019a pas pu \xEAtre ouvert. Choisissez un agent install\xE9.{detail}",
  "agent.openFailed": "{agent} n\u2019a pas pu \xEAtre ouvert : {error}",
  "agent.defaultUnknown": "Impossible de lire quel agent Orca ouvre par d\xE9faut ({reason}), rien n\u2019a donc \xE9t\xE9 ouvert. R\xE9essayez, ou choisissez un agent dans l\u2019en-t\xEAte de la revue ou dans les r\xE9glages de Verdict.",
  "agent.modelUnavailable": "{agent} n\u2019a pas pu utiliser {model}. Choisissez un autre mod\xE8le.",
  "agent.launchUnconfirmed": "{agent} n\u2019est peut-\xEAtre pas ouvert. V\xE9rifiez son terminal avant de r\xE9essayer.",
  "agent.open": "Ouvrir l'agent",
  "agent.openTitle": "D\xE9marre une session d'agent dans {workspace} pour cette revue (ou affiche celle qui y tourne). Les questions iront \xE0 elle.",
  "agent.chip": "{agent} \xB7 {state}",
  "agent.chipTitle": "La session d'agent de {workspace} qui re\xE7oit vos questions. Appuyez pour afficher son terminal.",
  "agent.state.working": "au travail",
  "agent.state.blocked": "a besoin de vous",
  "agent.state.waiting": "a besoin de vous",
  "agent.state.done": "pr\xEAte",
  "agent.noWorkspace": "{remote, select, none {Aucun espace de travail Orca ne contient cette PR de {repo}. Ajoutez-en un (ou ouvrez son dossier) pour interroger un agent sur cette PR.} other {{repo} n'est extrait que dans {remote}, un espace de travail distant (SSH). Verdict n'ex\xE9cute les agents et git que sur cette machine : ajoutez un espace de travail local de {repo} pour interroger un agent sur cette PR.}}",
  "agent.blocked": "{agent} attend votre r\xE9ponse",
  "agent.blockedHow": "Il attend une r\xE9ponse dans son terminal. Cliquez sur Verdict dans la barre d'\xE9tat pour y aller.",
  "agent.blockedAsk": "{agent} attend une r\xE9ponse dans son terminal : rien n'a \xE9t\xE9 envoy\xE9. Son terminal est ouvert : r\xE9pondez, puis reposez la question.",
  "agent.stopped": "{agent} s'est arr\xEAt\xE9 sans \xE9crire la revue",
  "agent.exited": "{agent} s'est ferm\xE9 sans \xE9crire la revue",
  "agent.timeout": "Aucune revue de {agent} apr\xE8s 30 minutes",
  "agent.stoppedHow": "{tail, select, none {Cliquez sur Verdict dans la barre d'\xE9tat pour ouvrir son terminal et voir pourquoi, puis relancez la demande.} other {Ses derni\xE8res lignes : \xAB {tail} \xBB. Cliquez sur Verdict dans la barre d'\xE9tat pour ouvrir son terminal, puis relancez la demande.}}",
  "agent.gaveUp": "{what}. {how}",
  "agent.questionNoSession": "La session de l\u2019agent est indisponible. Ouvrez ou d\xE9marrez un agent depuis l\u2019en-t\xEAte de la revue, puis posez de nouveau la question.",
  "agent.notKept": "Verdict n'a pas pu conserver cette question pendant qu'Orca affiche l'agent : elle n'a pas \xE9t\xE9 envoy\xE9e. S\xE9lectionnez moins de lignes ou fermez des cartes de question, puis reposez-la.",
  "agent.notShown": "Orca n'a pas affich\xE9 {workspace}, o\xF9 se trouve l'agent : la question n'a pas \xE9t\xE9 envoy\xE9e. Reposez-la.",
  "agent.askUnknown": "Verdict a perdu la trace de cette question : l'agent l'a peut-\xEAtre d\xE9j\xE0. Regardez son terminal avant de la reposer.",
  "agent.findingGone": "Ce constat n'est plus dans le fichier de revue : la question n'a pas \xE9t\xE9 envoy\xE9e. Rouvrez la revue et reposez-la.",
  "statusbar.more": "{text} \xB7 {n} de plus",
  "skills.fail.lastLines": "Ses derni\xE8res lignes : \xAB {tail} \xBB.",
  "skills.refreshing": "Actualisation\u2026",
  "skills.opensAgent": "S'ex\xE9cute dans une nouvelle session d'agent",
  "skills.typed": "/ tap\xE9e",
  "skills.typedTitle": "S'ex\xE9cute comme si vous tapiez /nom dans la session (l'agent ne peut pas la lancer)",
  "skills.fail.gone": "Le terminal de l'agent a \xE9t\xE9 ferm\xE9",
  "skills.fail.notStarted": "L'agent n'a pas d\xE9marr\xE9 en une minute",
  "skills.fail.noDone": "L'agent a fini sans review_skill_done : v\xE9rifiez son terminal (une comp\xE9tence peut refuser de tourner, par exemple avec des modifications non valid\xE9es)",
  "skills.fail.timeout": "Aucun r\xE9sultat en deux heures",
  "skills.fail.lost": "Verdict a perdu la trace de ce qu\u2019il a envoy\xE9 pour cette ex\xE9cution : relancez-la",
  "skills.button": "Comp\xE9tences de revue",
  "skills.title": "Lancer sur cette revue des comp\xE9tences de revue de la session de l'agent",
  "skills.aria": "Comp\xE9tences de revue",
  "skills.loading": "R\xE9cup\xE9ration de la liste\u2026",
  "skills.refresh": "Actualiser",
  "skills.empty": "Cette session n'a signal\xE9 aucune comp\xE9tence de revue",
  "skills.run": "Lancer ({n})",
  "skills.importing": "Importation des constats de {name}",
  "skills.importFailed": "\xC9chec de l\u2019importation : {reason}",
  "skills.waitFocus": "Reprend quand vous ouvrez l'espace de travail {workspace}",
  "skills.running": "Des comp\xE9tences sont en cours",
  "skills.otherReview": "L'onglet affiche maintenant une autre revue ou un autre fichier : les comp\xE9tences n'ont pas \xE9t\xE9 envoy\xE9es",
  "skills.mcpHelp": "Si {server} est absent, activez-le pour cet agent et cet espace dans les param\xE8tres des serveurs MCP d\u2019Orca. Ouvrez un nouveau terminal ici, v\xE9rifiez /mcp dans Claude Code, puis cliquez sur Actualiser.",
  "skills.noSession": "Aucune session d'agent ouverte. Ouvrez d'abord l'agent : il enverra sa liste de comp\xE9tences.",
  "skills.sent": "{name} envoy\xE9 \xE0 {agent}",
  "skills.noReviewMd": "Pas encore de REVIEW.md",
  "skills.noReviewMdWhy": "Il indique quoi lire d\u2019abord et quoi parcourir. Un agent lit le d\xE9p\xF4t, ses anciennes PR et vos propres revues dans un nouveau worktree et r\xE9dige un brouillon. Cela utilise les tokens de votre agent.",
  "skills.draftReviewMd": "R\xE9diger REVIEW.md",
  "skills.addTitle": "Compl\xE9ter REVIEW.md",
  "skills.addWhy": "Dans un nouveau worktree, un agent lit vos revues sur GitHub et dans Verdict et propose une phrase pour chaque remarque faite dans au moins trois PR, s\u2019il en trouve. Cela utilise les tokens de votre agent.",
  "skills.addReviewMd": "Sugg\xE9rer des ajouts \xE0 partir de mes revues",
  "skills.addNone": "L\u2019agent s\u2019est arr\xEAt\xE9 sans sugg\xE9rer d\u2019ajouts",
  "skills.addNoFile": "La branche par d\xE9faut du d\xE9p\xF4t n\u2019a pas de REVIEW.md, donc aucun agent n\u2019a \xE9t\xE9 d\xE9marr\xE9.",
  "skills.draftAway": "Ne plus sugg\xE9rer de REVIEW.md dans ce d\xE9p\xF4t",
  "skills.draftStarted": "Un agent travaille sur REVIEW.md dans le nouveau worktree {workspace}",
  "skills.draftLeft": "{error} Le worktree {workspace} cr\xE9\xE9 pour le brouillon est toujours l\xE0.",
  "skills.draftStarting": "L\u2019agent est peut-\xEAtre encore en train de d\xE9marrer. V\xE9rifiez son terminal ou r\xE9essayez dans une minute.",
  "skills.draftExists": "La branche par d\xE9faut du d\xE9p\xF4t contient d\xE9j\xE0 un REVIEW.md : aucun agent n\u2019a \xE9t\xE9 lanc\xE9.",
  "skills.draftNoProject": "Orca n\u2019a aucun projet local de ce d\xE9p\xF4t : impossible d\u2019y r\xE9diger un brouillon.",
  "skills.draftWriting": "Un agent travaille sur REVIEW.md",
  "skills.draftReady": "La proposition pour REVIEW.md est pr\xEAte",
  "skills.viewDraft": "Voir la proposition",
  "skills.draftStopped": "L\u2019agent s\u2019est arr\xEAt\xE9 sans \xE9crire REVIEW.md",
  "skills.draftGone": "Le brouillon n\u2019est plus l\xE0.",
  "skills.cancel": "Annuler le reste",
  "skills.chipsAria": "Ex\xE9cutions des comp\xE9tences",
  "skills.chipTitle": "{name} \xB7 {status} \xB7 cliquez pour n'afficher que ses constats",
  "skills.status.queued": "En attente",
  "skills.status.running": "En cours",
  "skills.status.done": "Termin\xE9",
  "skills.status.none": "Aucun constat",
  "skills.status.failed": "\xC9chec",
  "skills.status.cancelled": "Annul\xE9",
  "git.noPath": "{path} n'est pas dans {ref}",
  "git.notFile": "Impossible de lire {path} comme fichier",
  "agent.ask": "Demander",
  "agent.askTitle": "Interroger la session d'agent sur ce fil",
  "agent.askPlaceholder": "Votre question (le fil et son code sont joints)",
  "agent.askHint": "Envoy\xE9 \xE0 {agent} ; il r\xE9pond dans son terminal.",
  "agent.askHintNone": "D\xE9marre un agent dans l'espace de travail de cette PR, ou utilise celui qui y tourne.",
  "agent.send": "Envoyer",
  "agent.sentCard": "Envoy\xE9 \xE0 {agent}. Sa r\xE9ponse arrive dans le fil de cette remarque.",
  "agent.sentTerminal": "Envoy\xE9 \xE0 {agent}. Il r\xE9pond dans son terminal : appuyez sur le bouton de l'agent pour la lire.",
  "ask.waitingReply": "En attente d\u2019une r\xE9ponse",
  "ask.waiting": "L'agent r\xE9pond\u2026 ",
  "ask.late": "Pas encore de r\xE9ponse ici. Si sa session n'a pas les outils MCP de Verdict, la r\xE9ponse est dans son terminal.",
  "ask.lateRestart": "Pas encore de r\xE9ponse ici. Cette session a peut-\xEAtre d\xE9marr\xE9 avant que Verdict ait l'outil qui r\xE9pond ici (review_reply) : la r\xE9ponse est alors dans son terminal, et une session red\xE9marr\xE9e r\xE9pond ici.",
  "ask.aboutThread": "Question sur ce fil",
  "ask.toSession": "Voir dans la session",
  "ask.more": "Poser une autre question (ce fil est joint)",
  "ask.followUp": "Poser une autre question",
  "ask.cardAria": "Question sur les lignes s\xE9lectionn\xE9es",
  "agent.explainFinding": "Explique cette remarque.",
  "prs.title": "Pull requests",
  "prs.requested": "R\xE9vision demand\xE9e",
  "prs.requestedHint": "PR en attente de votre r\xE9vision ou de celle de votre \xE9quipe",
  "prs.mine": "Les miennes",
  "prs.mineHint": "PR que vous avez ouvertes",
  "prs.unapproved": "Pas encore approuv\xE9es",
  "prs.unapprovedHint": "PR d\u2019autres personnes, ni brouillons ni approuv\xE9es",
  "prs.wip": "Masquer PR en cours",
  "prs.wipHint": "Masque les PR aux labels {labels}",
  "prs.filters": "Filtres",
  "prs.filterOn": "Activ\xE9",
  "prs.filterOff": "D\xE9sactiv\xE9",
  "prs.showAny": "PR \xE0 afficher \xB7 plusieurs filtres s\u2019additionnent",
  "prs.showNone": "PR \xE0 afficher \xB7 aucun filtre activ\xE9 : toutes les PR ouvertes",
  "prs.narrow": "Affiner",
  "prs.keep": "Placer {name} au-dessus de la liste",
  "prs.unkeep": "Retirer {name} du dessus de la liste",
  "prs.edit": "Modifier {name}",
  "prs.editing": "Modifier \xAB {name} \xBB",
  "prs.name": "Nom",
  "prs.description": "Description (affich\xE9e au survol)",
  "prs.condition": "Ce qu\u2019il v\xE9rifie vraiment",
  "prs.deleteFilter": "Supprimer le filtre",
  "prs.deleted": "\xAB {name} \xBB supprim\xE9",
  "prs.noFilters": "Il ne reste aucun filtre : toutes les PR ouvertes s\u2019affichent",
  "prs.condRequested": "Votre r\xE9vision ou celle de votre \xE9quipe est demand\xE9e",
  "prs.condNotRequested": "Ni votre r\xE9vision ni celle de votre \xE9quipe n\u2019est demand\xE9e",
  "prs.condMine": "Vous l\u2019avez ouverte",
  "prs.condOthers": "Quelqu\u2019un d\u2019autre l\u2019a ouverte",
  "prs.condDraft": "C\u2019est un brouillon",
  "prs.condNoDraft": "Ce n\u2019est pas un brouillon",
  "prs.condReview": "Son \xE9tat de r\xE9vision est l\u2019un de ceux-ci : {states}",
  "prs.condNoReview": "Son \xE9tat de r\xE9vision n\u2019est aucun de ceux-ci : {states}",
  "prs.condNone": "Aucune r\xE9vision",
  "prs.condLabel": "Elle a au moins un de ces labels : {labels}",
  "prs.condNoLabel": "Elle n\u2019a aucun de ces labels : {labels}",
  "prs.ask": "\xC9crivez ce qu\u2019il faut ajouter, modifier ou supprimer",
  "prs.askShort": "Que changer ?",
  "prs.asking": "Modification des filtres\u2026",
  "prs.askUnusable": "La r\xE9ponse de l\u2019agent est inutilisable, rien n\u2019a donc chang\xE9. Essayez avec d\u2019autres mots.",
  "prs.askUnknown": "GitHub ne conna\xEEt pas ce compte, rien n\u2019a donc chang\xE9 : {people}",
  "prs.askStale": "Les filtres ont chang\xE9 entre-temps, rien n\u2019a donc \xE9t\xE9 fait. Renvoyez la demande.",
  "prs.askNothing": "Rien \xE0 changer : les filtres font d\xE9j\xE0 cela.",
  "prs.checkNames": "V\xE9rifiez l\u2019orthographe, car GitHub ne signale pas un label ou une branche inconnus : {names}",
  "prs.added": "\xAB {name} \xBB ajout\xE9, activ\xE9 et plac\xE9 au-dessus de la liste. {description}",
  "prs.addedOnly": "\xAB {name} \xBB ajout\xE9. {description}",
  "prs.renamed": "\xAB {old} \xBB s\u2019appelle maintenant \xAB {name} \xBB",
  "prs.changed": "\xAB {name} \xBB modifi\xE9. {description}",
  "prs.turnedOn": "\xAB {name} \xBB activ\xE9",
  "prs.turnedOff": "\xAB {name} \xBB d\xE9sactiv\xE9",
  "prs.nowKept": "\xAB {name} \xBB plac\xE9 au-dessus de la liste",
  "prs.nowUnkept": "\xAB {name} \xBB retir\xE9 du dessus de la liste",
  "prs.reordered": "Ordre modifi\xE9",
  "prs.left": "PR restantes : {count}",
  "prs.me": "vous",
  "prs.condNot": "Condition non remplie : {condition}",
  "prs.condAskedOf": "R\xE9vision demand\xE9e \xE0 l\u2019une de ces personnes : {people}",
  "prs.condBy": "Ouverte par l\u2019une de ces personnes : {people}",
  "prs.condReviewedBy": "R\xE9vis\xE9e par l\u2019une de ces personnes : {people}",
  "prs.condCommenter": "Comment\xE9e par l\u2019une de ces personnes : {people}",
  "prs.condMentions": "Mentionne l\u2019une de ces personnes : {people}",
  "prs.condAssignee": "Assign\xE9e \xE0 l\u2019une de ces personnes : {people}",
  "prs.condPending": "V\xE9rifications non termin\xE9es, ou aucune",
  "prs.condTitle": "Son titre contient l\u2019un de ces textes : {words}",
  "prs.condBase": "Fusionne dans l\u2019une de ces branches : {branches}",
  "prs.condCommentsMin": "Nombre minimal de commentaires : {count}",
  "prs.condCommentsMax": "Nombre maximal de commentaires : {count}",
  "prs.condOpenedBefore": "Ouverte il y a plus de {time}",
  "prs.condOpenedWithin": "Ouverte il y a moins de {time}",
  "prs.condUpdatedBefore": "Derni\xE8re mise \xE0 jour il y a plus de {time}",
  "prs.condUpdatedWithin": "Mise \xE0 jour il y a moins de {time}",
  "prs.noneLeft": "Aucune PR ne correspond aux filtres activ\xE9s",
  "prs.refresh": "Actualiser",
  "prs.search": "Titre, num\xE9ro, auteur, projet",
  "prs.refreshFailed": "La mise \xE0 jour a \xE9chou\xE9. La liste pr\xE9c\xE9dente reste affich\xE9e.",
  "prs.loading": "Lecture des pull requests\u2026",
  "prs.open": "Ouverte",
  "prs.required": "Revue requise",
  "prs.approved": "Approuv\xE9e",
  "prs.passed": "V\xE9rifications r\xE9ussies",
  "prs.running": "V\xE9rifications en cours",
  "prs.comments": "Commentaires",
  "prs.openedByAt": "ouverte {time} par {author}",
  "prs.openedAt": "ouverte {time}",
  "prs.openedBy": "ouverte par {author}",
  "prs.updatedAt": "mise \xE0 jour {time}",
  "prs.failed": "V\xE9rifications en \xE9chec",
  "prs.changes": "Modifications demand\xE9es",
  "prs.commits": "Nouveaux commits",
  "prs.draft": "Brouillon",
  "prs.opening": "Ouverture\u2026",
  "prs.openFailed": "Impossible d\u2019ouvrir la r\xE9vision",
  "prs.more": "Charger la suite",
  "prs.partial": "Certains projets n\u2019ont pas pu \xEAtre lus",
  "prs.noMatch": "Aucune pull request correspondante",
  "prs.noAll": "Aucune pull request ouverte",
  "prs.hideRepo": "Masquer {repo} dans la barre lat\xE9rale",
  "prs.show": "Afficher",
  "prs.showRepo": "Afficher {repo} dans la barre lat\xE9rale",
  "prs.hiddenRepos": "D\xE9p\xF4ts masqu\xE9s ({count})",
  "prs.allHidden": "Tous les d\xE9p\xF4ts sont masqu\xE9s",
  "prs.allHiddenHint": "Affichez-en un depuis D\xE9p\xF4ts masqu\xE9s, ci-dessous.",
  "prs.unreadable": "V\xE9rifiez l\u2019acc\xE8s au projet puis actualisez.",
  "prs.workspace": "Aucun espace de travail principal pour ce projet.",
  "prs.account": "Le compte GitHub a chang\xE9. Actualisez la liste.",
  "prs.previous": "Pr\xE9c\xE9dent",
  "prs.next": "Suivant",
  "prs.truncated": "Orca n\u2019a renvoy\xE9 qu\u2019une partie des projets.",
  "prs.searchLimit": "Ici, GitHub ne renvoie que les 1 000 pull requests mises \xE0 jour le plus r\xE9cemment par projet."
};

// src/i18n/ja.ts
import { REVIEW_EXT as REVIEW_EXT4, MCP_NAME as MCP_NAME2 } from "../src/build.mjs";
var ja = {
  "toast.accepted": "{n, plural, =1 {\u627F\u8A8D\u3057\u307E\u3057\u305F} other {#\u4EF6\u627F\u8A8D\u3057\u307E\u3057\u305F}} \xB7 {key.undo} \u3067\u5143\u306B\u623B\u3059",
  "toast.dismissed": "{n, plural, =1 {\u5374\u4E0B\u3057\u307E\u3057\u305F} other {#\u4EF6\u5374\u4E0B\u3057\u307E\u3057\u305F}}\uFF08{reason}\uFF09 \xB7 {key.undo} \u3067\u5143\u306B\u623B\u3059",
  "toast.pressAgain": "\u30EC\u30D3\u30E5\u30FC\u304C\u5909\u308F\u308A\u307E\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "toast.backToFinding": "\u6307\u6458\u306B\u623B\u308A\u307E\u3057\u305F\u3002{again, select, true {\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002} other {}}",
  "toast.otherReview": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306B\u5225\u306E\u30EC\u30D3\u30E5\u30FC\u304C\u5165\u308A\u307E\u3057\u305F\u3002\u524D\u306E\u30EC\u30D3\u30E5\u30FC\u306E\u672A\u4FDD\u5B58\u306E\u5909\u66F4\u306F\u5F15\u304D\u7D99\u3044\u3067\u3044\u307E\u305B\u3093\u3002",
  "toast.undone": "\u5143\u306B\u623B\u3057\u307E\u3057\u305F",
  "toast.undoStale": "\u5143\u306B\u623B\u3057\u307E\u305B\u3093\u3067\u3057\u305F: \u305D\u306E\u5F8C\u306B\u518D\u5224\u65AD\u3055\u308C\u305F\u304B\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u56DE\u7B54\u3057\u307E\u3057\u305F",
  "error.openFile": "\u30D5\u30A1\u30A4\u30EB\u3092\u958B\u3051\u307E\u305B\u3093: {error}",
  "error.outsideWorkspace": "{path} \u306F\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9 {workspace} \u306E\u5916\u306B\u3042\u308A\u307E\u3059",
  "error.openTerminal": "\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u958B\u3051\u307E\u305B\u3093: {error}",
  "error.diff": "\u5909\u66F4\u5185\u5BB9\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "error.diffMoved": "\u3053\u308C\u3089\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u6307\u6458\u306F\u3001\u5DEE\u5206\u306B\u3082\u3046\u8868\u793A\u3055\u308C\u306A\u3044\u884C\u306B\u3042\u308A\u307E\u3059\uFF08\u30D6\u30E9\u30F3\u30C1\u304C\u52D5\u304D\u307E\u3057\u305F\uFF09: {files}",
  "error.tooBig": "\u6307\u6458\u3001\u30E1\u30E2\u3001\u958B\u3044\u3066\u3044\u308B\u5165\u529B\u6B04\u306E\u3042\u308B\u884C\u3092\u542B\u3081\u308B\u3068\u3001\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306E\u4E0A\u9650\uFF088 MiB\uFF09\u3092\u8D85\u3048\u307E\u3059\u3002\u30EC\u30D3\u30E5\u30FC\u306F\u305D\u306E\u307E\u307E\u3067\u3059\u3002",
  "error.linesTooBig": "\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306E\u4E0A\u9650\uFF088 MiB\uFF09\u306E\u305F\u3081\u3001\u3053\u308C\u3089\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u884C\u306F\u542B\u3081\u3066\u3044\u307E\u305B\u3093: {files}",
  "error.mergeTooBig": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306F\u30BF\u30D6\u306E\u5916\u3067\u5909\u66F4\u3055\u308C\u307E\u3057\u305F\u304C\u3001\u3053\u306E\u30BF\u30D6\u306E\u30EC\u30D3\u30E5\u30FC\u3068\u5408\u308F\u305B\u308B\u3068\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306E\u4E0A\u9650\uFF088 MiB\uFF09\u3092\u8D85\u3048\u307E\u3059\u3002\u30BF\u30D6\u306E\u30EC\u30D3\u30E5\u30FC\u306F\u305D\u306E\u307E\u307E\u3067\u3001\u4FDD\u5B58\u3059\u308B\u3068\u305D\u306E\u5909\u66F4\u3092\u4E0A\u66F8\u304D\u3057\u307E\u3059\u3002",
  "error.host.timeout": "Verdict \u306E\u30EF\u30FC\u30AB\u30FC\u304C\u6642\u9593\u5185\u306B\u5FDC\u7B54\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u307E\u3060\u5B8C\u4E86\u3059\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u5909\u5316\u304C\u306A\u3051\u308C\u3070\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "error.host.consent": "Verdict \u304C\u30AA\u30D5\u304B\u3001\u3053\u306E\u30D0\u30FC\u30B8\u30E7\u30F3\u304C\u307E\u3060\u627F\u8A8D\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u8A2D\u5B9A \u2192 \u30D7\u30E9\u30B0\u30A4\u30F3\u3067\u627F\u8A8D\u3057\u3066\u304B\u3089\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "error.noSource": "\u30EC\u30D3\u30E5\u30FC\u306B\u30EA\u30DD\u30B8\u30C8\u30EA\u60C5\u5831\u3082\u30D5\u30A1\u30A4\u30EB\u5185\u5BB9\u3082\u3042\u308A\u307E\u305B\u3093",
  "error.cantShow": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u3092\u8868\u793A\u3067\u304D\u307E\u305B\u3093",
  "error.fixInSource": "\u30BD\u30FC\u30B9\u8868\u793A\u3067\u4FEE\u6B63\u3059\u308B\u3068\u3001\u3059\u3050\u306B\u518D\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "handoff.sending": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u6E21\u3057\u3066\u3044\u307E\u3059",
  "handoff.path.live": "\u958B\u3044\u3066\u3044\u308B\u30BB\u30C3\u30B7\u30E7\u30F3\u306B\u6E21\u3057\u307E\u3057\u305F",
  "handoff.path.resume": "\u4EE5\u524D\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u3092\u518D\u958B\u3057\u3066\u6E21\u3057\u307E\u3057\u305F",
  "handoff.path.launch": "\u65B0\u3057\u3044\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8D77\u52D5\u3057\u3066\u6E21\u3057\u307E\u3057\u305F",
  "handoff.queued": "\u4F5C\u696D\u4E2D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u6E21\u3057\u307E\u3057\u305F \xB7 \u4ECA\u306E\u4F5C\u696D\u304C\u7D42\u308F\u3063\u305F\u3089\u8AAD\u307F\u307E\u3059",
  "handoff.where": "{path} \xB7 {workspace} \u306E\u30BF\u30FC\u30DF\u30CA\u30EB",
  "handoff.session": "\u30BB\u30C3\u30B7\u30E7\u30F3 {id}",
  "handoff.showTerminal": "\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u8868\u793A",
  "handoff.noSave": "\u6E21\u3057\u307E\u3057\u305F \xB7 \u4FDD\u5B58\u306F\u4E0D\u8981\u3067\u3059",
  "handoff.unrecorded": "\u5224\u65AD\u3092\u6B21\u306E\u30EC\u30D3\u30E5\u30FC\u7528\u306B\u8A18\u9332\u3067\u304D\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u3053\u3053\u3067\u5374\u4E0B\u3057\u305F\u6307\u6458\u304C\u6B21\u306E\u30EC\u30D3\u30E5\u30FC\u3067\u307E\u305F\u51FA\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002",
  "handoff.failed": "{error, select, none {\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u6E21\u305B\u307E\u305B\u3093\u3067\u3057\u305F\u3002} other {\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u6E21\u305B\u307E\u305B\u3093\u3067\u3057\u305F: {error}\u3002}}\u81EA\u5206\u3067\u6E21\u3059\u306B\u306F\u3001\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u300Creview_get_decisions \u3067\u5224\u65AD\u3092\u8AAD\u307F\u3001\u627F\u8A8D\u3057\u305F\u6307\u6458\u3060\u3051\u4FEE\u6B63\u3057\u3066\u300D\u3068\u4F1D\u3048\u3066\u304F\u3060\u3055\u3044\u3002",
  "handoff.retryInWorkspace": "\u30EC\u30D3\u30E5\u30FC\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u958B\u3044\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "handoff.notFocused": "\u30EC\u30D3\u30E5\u30FC\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\uFF08{workspace}\uFF09\u304C\u958B\u3044\u3066\u3044\u306A\u3044\u305F\u3081\u3001\u4EE5\u524D\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u306B\u6E21\u305B\u307E\u305B\u3093\u3002\u30EC\u30D3\u30E5\u30FC\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u958B\u3044\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "handoff.otherReview": "\u30D5\u30A1\u30A4\u30EB\u306B\u306F\u73FE\u5728\u3001\u5225\u306E\u30EC\u30D3\u30E5\u30FC\u304C\u5165\u3063\u3066\u3044\u308B\u305F\u3081\u3001\u4F55\u3082\u9001\u4FE1\u3082\u66F8\u304D\u8FBC\u307F\u3082\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u9001\u3063\u305F\u5224\u65AD\u306F\u524D\u306E\u30EC\u30D3\u30E5\u30FC\u306E\u3082\u306E\u3067\u3059\u3002",
  "handoff.unreadable": "\u9001\u308B\u76F4\u524D\u306B\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u3092\u8AAD\u3081\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u4F55\u3082\u9001\u3063\u3066\u3044\u307E\u305B\u3093",
  "handoff.notSubmitted": "\u5224\u65AD\u3092\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306B\u66F8\u304D\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F{detail, select, undefined {} other { \u2014 {detail}}}",
  "handoff.notTyped": "Orca \u304C\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30BF\u30FC\u30DF\u30CA\u30EB\u3078\u306E\u5165\u529B\u3092\u53D7\u3051\u4ED8\u3051\u307E\u305B\u3093\u3067\u3057\u305F",
  "handoff.agentBusy": "\u30EC\u30D3\u30E5\u30FC\u3092\u66F8\u3044\u305F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u30BF\u30FC\u30DF\u30CA\u30EB\u3067\u56DE\u7B54\u3092\u5F85\u3063\u3066\u3044\u308B\u305F\u3081\u3001\u6E21\u305B\u307E\u305B\u3093\u3067\u3057\u305F",
  "handoff.agentBusyWait": "\u30EC\u30D3\u30E5\u30FC\u3092\u66F8\u3044\u305F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u30BF\u30FC\u30DF\u30CA\u30EB\u3067\u56DE\u7B54\u3092\u5F85\u3063\u3066\u3044\u307E\u3059\u3002\u56DE\u7B54\u3057\u305F\u3089\u6E21\u3057\u307E\u3059",
  "handoff.noFile": `\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u3068\u540C\u3058\u30BF\u30A4\u30C8\u30EB\u3068\u6307\u6458\u3092\u6301\u3064 ${REVIEW_EXT4} \u30D5\u30A1\u30A4\u30EB\u304C\u3001\u958B\u3044\u3066\u3044\u308B\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306B\u898B\u3064\u304B\u308A\u307E\u305B\u3093`,
  "handoff.choose": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306F {n} \u500B\u306E\u30D5\u30A1\u30A4\u30EB\u306B\u3042\u308A\u307E\u3059\u3002\u3053\u306E\u30BF\u30D6\u3067\u958B\u3044\u3066\u3044\u308B\u30D5\u30A1\u30A4\u30EB\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002Verdict \u306F\u305D\u306E\u30D5\u30A1\u30A4\u30EB\u3060\u3051\u3092\u8AAD\u307F\u66F8\u304D\u3057\u307E\u3059",
  "handoff.olderTab": "\u3053\u306E\u30BF\u30D6\u306F\u53E4\u3044 Verdict \u306E\u3082\u306E\u3067\u3001\u4F9D\u983C\u3092\u65B0\u3057\u3044\u5F15\u304D\u6E21\u3057\u3068\u533A\u5225\u3067\u304D\u307E\u305B\u3093\u3002\u30BF\u30D6\u3092\u518D\u8AAD\u307F\u8FBC\u307F\u3057\u3066\u304B\u3089\u3001\u9001\u4FE1\u307E\u305F\u306F\u518D\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044",
  "sync.changed": "\u30C7\u30A3\u30B9\u30AF\u4E0A\u306E\u30EC\u30D3\u30E5\u30FC\u304C\u5909\u308F\u308A\u307E\u3057\u305F\u3002",
  "sync.reload": "\u30C7\u30A3\u30B9\u30AF\u304B\u3089\u518D\u8AAD\u307F\u8FBC\u307F",
  "sync.backup": "\u30BF\u30D6\u306E\u4EE5\u524D\u306E\u5185\u5BB9\u3092 {path} \u306B\u4FDD\u5B58\u3057\u307E\u3057\u305F\u3002",
  "sync.readOnly": "Orca \u304C\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u8AAD\u307F\u53D6\u308A\u5C02\u7528\u3067\u958B\u3044\u3066\u3044\u308B\u305F\u3081\u3001\u4FDD\u5B58\u3055\u308C\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "handoff.notThisFile": "\u30C7\u30A3\u30B9\u30AF\u4E0A\u306E\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u304C\u3053\u306E\u30BF\u30D6\u3067\u958B\u3044\u3066\u3044\u308B\u5185\u5BB9\u3068\u4E00\u81F4\u3057\u307E\u305B\u3093\u3002\u5909\u66F4\u307E\u305F\u306F\u79FB\u52D5\u3055\u308C\u3066\u3044\u307E\u3059\uFF08{files}\uFF09\u3002\u30BF\u30D6\u3092\u4FDD\u5B58\u3059\u308B\u304B\u3001\u5C11\u3057\u5F85\u3063\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u8A66\u3057\u3066\u304F\u3060\u3055\u3044",
  "handoff.rebind": "\u3053\u306E\u30BF\u30D6\u306F\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u3092\u898B\u5931\u3044\u307E\u3057\u305F(Verdict \u306E\u518D\u8D77\u52D5\u3001\u307E\u305F\u306F\u30D5\u30A1\u30A4\u30EB\u306E\u79FB\u52D5\u30FB\u524A\u9664)\u3002\u63A2\u3057\u76F4\u3057\u3066\u3044\u308B\u306E\u3067\u3001\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044",
  "handoff.reopen": "\u3053\u306E\u30BF\u30D6\u306F\u958B\u3044\u3066\u3044\u305F\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u3092\u898B\u3064\u3051\u3089\u308C\u306A\u304F\u306A\u308A\u307E\u3057\u305F({files})\u3002\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u3092\u958B\u304D\u76F4\u3057\u3066\u304F\u3060\u3055\u3044",
  "handoff.duplicate": "\u3053\u306E\u5224\u65AD\u306F\u3059\u3067\u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u6E21\u3057\u307E\u3057\u305F",
  "handoff.unsure": "Orca \u306F\u5F85\u3064\u306E\u3092\u3084\u3081\u307E\u3057\u305F\u304C\u3001\u5F15\u304D\u6E21\u3057\u306F\u307E\u3060\u9032\u884C\u4E2D\u304B\u3082\u3057\u308C\u307E\u305B\u3093\u3002\u518D\u9001\u3059\u308B\u524D\u306B\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u4E8C\u91CD\u306B\u306F\u9001\u308A\u307E\u305B\u3093\u3002",
  "handoff.check": "\u78BA\u8A8D",
  "handoff.stillGoing": "\u5224\u65AD\u306F\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306B\u5165\u308A\u307E\u3057\u305F\u304C\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u307E\u3060\u53D7\u3051\u53D6\u3063\u3066\u3044\u307E\u305B\u3093\u3002\u53D7\u3051\u53D6\u308B\u3068\u3053\u3053\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "handoff.notLanded": "\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306B\u5C4A\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u5224\u65AD\u306F\u30BF\u30D6\u306B\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002\u3082\u3046\u4E00\u5EA6\u9001\u3063\u3066\u304F\u3060\u3055\u3044",
  "handoff.recalled": "\u5F15\u304D\u6E21\u3057\u4E2D\u306B\u30BF\u30D6\u304C\u9589\u3058\u307E\u3057\u305F\u3002\u672A\u4FDD\u5B58\u306E\u5224\u65AD\u3092\u623B\u3057\u305F\u306E\u3067\u3001\u3082\u3046\u4E00\u5EA6\u9001\u3063\u3066\u304F\u3060\u3055\u3044\u3002",
  "handoff.nothingLeft": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u53D7\u3051\u53D6\u308B\u524D\u306B\u3001\u3053\u306E\u5F15\u304D\u6E21\u3057\u306E\u5224\u65AD\u304C\u3059\u3079\u3066\u53D6\u308A\u6D88\u3055\u308C\u305F\u305F\u3081\u3001\u4F55\u3082\u9001\u3063\u3066\u3044\u307E\u305B\u3093\u3002",
  "handoff.notKept": "\u5F15\u304D\u6E21\u3057\u7528\u306B\u5224\u65AD\u306E\u63A7\u3048\u3092\u4FDD\u5B58\u3067\u304D\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u9001\u3063\u3066\u3044\u307E\u305B\u3093\u3002\u5224\u65AD\u306F\u672A\u4FDD\u5B58\u306E\u307E\u307E\u3053\u306E\u30BF\u30D6\u306B\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002\u30BF\u30D6\u3092\u4FDD\u5B58\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u9001\u3063\u3066\u304F\u3060\u3055\u3044\u3002",
  "handoff.unsentHint": "\u5B8C\u4E86\u3057\u306A\u304B\u3063\u305F\u5F15\u304D\u6E21\u3057\u306E\u5185\u5BB9\u3067\u3059\u3002\u30EC\u30D3\u30E5\u30FC\u306B\u306F\u623B\u305B\u307E\u305B\u3093\u3002\u5FC5\u8981\u306A\u90E8\u5206\u3092\u30B3\u30D4\u30FC\u3057\u3066\u304B\u3089\u7834\u68C4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "handoff.sentChip": "\u9001\u4FE1\u6E08\u307F \xB7 {agent} \u4F5C\u696D\u4E2D \xB7 {time}",
  "handoff.resend": "\u5909\u66F4 {n} \u4EF6\u3092\u518D\u9001",
  "handoff.sent": "\u9001\u4FE1\u6E08\u307F",
  "handoff.again": "\u4FEE\u6B63 {n} \u4EF6\u3092\u518D\u4F9D\u983C",
  "handoff.working": "{agent} \u304C\u307E\u3060\u4F5C\u696D\u4E2D\u3067\u3059\u3002\u6B62\u307E\u3063\u3066\u304B\u3089\u518D\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "worker.noWorkspace": "\u30EC\u30D3\u30E5\u30FC\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u304C Orca \u306B\u898B\u3064\u304B\u308A\u307E\u305B\u3093",
  "worker.restarted": "Verdict \u306E\u30EF\u30FC\u30AB\u30FC\u304C\u518D\u8D77\u52D5\u3057\u305F\u305F\u3081\u4E2D\u65AD\u3057\u307E\u3057\u305F",
  "handoff.restarted": "\u5F15\u304D\u6E21\u3057\u306E\u9014\u4E2D\u3067 Verdict \u306E\u30EF\u30FC\u30AB\u30FC\u304C\u518D\u8D77\u52D5\u3057\u307E\u3057\u305F\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u3082\u3046\u53D7\u3051\u53D6\u3063\u3066\u3044\u308B\u304B\u3082\u3057\u308C\u307E\u305B\u3093\u3002\u518D\u9001\u3059\u308B\u524D\u306B\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "handoff.unknown": "\u5F15\u304D\u6E21\u3057\u3092\u8A18\u9332\u3059\u308B\u524D\u306B\u3001Verdict \u306F\u305D\u306E\u7D50\u679C\u3092\u78BA\u8A8D\u3067\u304D\u306A\u304F\u306A\u308A\u307E\u3057\u305F\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u3082\u3046\u5224\u65AD\u3092\u53D7\u3051\u53D6\u3063\u3066\u3044\u308B\u304B\u3082\u3057\u308C\u307E\u305B\u3093\u3002\u518D\u9001\u3059\u308B\u524D\u306B\u305D\u306E\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u898B\u3066\u304F\u3060\u3055\u3044\u3002",
  "cli.notFound": "{agent, select, codex {codex} other {claude}} CLI \u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\uFF08{where}\uFF09",
  "cli.inCheckout": "{cli} \u306F\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u4E2D\u306B\u3042\u308B\u305F\u3081\u5B9F\u884C\u3057\u307E\u305B\u3093\u3002\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u5916\u306E CLI \u30D1\u30B9\u3092\u8A2D\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044",
  "cli.signedOut": "{agent, select, codex {codex} other {claude}} CLI \u306B\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u3044\u307E\u305B\u3093",
  "cli.error": "{agent, select, codex {codex} other {claude}} CLI \u306E\u30A8\u30E9\u30FC: {error}",
  "cli.codexOld": "\u8AAC\u660E\u3068\u78BA\u8A8D\u306B\u306F codex {min} \u4EE5\u964D\u304C\u5FC5\u8981\u3067\u3059\uFF08\u73FE\u5728: {version}\uFF09",
  "cli.mcpList": "codex \u306E MCP \u30B5\u30FC\u30D0\u30FC\u4E00\u89A7\u3092\u8AAD\u307F\u53D6\u308C\u306A\u3044\u305F\u3081\u3001codex \u3092\u8D77\u52D5\u3057\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "cli.mcpChanged": "codex \u3092\u505C\u6B62\u3057\u307E\u3057\u305F: \u8D77\u52D5\u4E2D\u306B MCP \u30B5\u30FC\u30D0\u30FC\u304C\u5909\u308F\u3063\u305F\u304B\u3001\u518D\u5EA6\u8AAD\u307F\u53D6\u308C\u307E\u305B\u3093\u3067\u3057\u305F",
  "cli.tempFile": "\u4E00\u6642\u30D5\u30A9\u30EB\u30C0\u30FC\u306B\u66F8\u304D\u8FBC\u3081\u307E\u305B\u3093: {error}",
  "cli.failing": "{agent, select, codex {codex} other {claude}} CLI \u306E\u30A8\u30E9\u30FC\u304C\u7D9A\u3044\u3066\u3044\u307E\u3059: {error}",
  "aria.changes": "\u5909\u66F4\u5185\u5BB9",
  "aria.walk": "\u30B9\u30C6\u30C3\u30D7\u3054\u3068\u306E\u8AAC\u660E",
  "list.expand": "\u6307\u6458\u4E00\u89A7\u3092\u5C55\u958B",
  "list.collapse": "\u6307\u6458\u4E00\u89A7\u3092\u6298\u308A\u305F\u305F\u3080",
  "finish": "\u30EC\u30D3\u30E5\u30FC\u5B8C\u4E86",
  "progress.decided": "\u5224\u65AD {decided}/{total}",
  "progress.left": "{label} \u6B8B\u308A {n}",
  "header.status": "\u72B6\u614B: {status}",
  "reviewStatus.submitted": "\u63D0\u51FA\u6E08\u307F",
  "reviewStatus.fixing": "\u4FEE\u6B63\u4E2D",
  "reviewStatus.done": "\u5B8C\u4E86",
  "view.settings": "\u8868\u793A\u8A2D\u5B9A",
  "focus.label": "\u96C6\u4E2D\u8868\u793A",
  "focus.title": "\u898B\u308B\u3079\u304D\u5834\u6240\u3060\u3051\u3092\u660E\u308B\u304F\u8868\u793A\u3057\u307E\u3059",
  "focus.on": "\u96C6\u4E2D\u8868\u793A: \u30AA\u30F3",
  "focus.off": "\u96C6\u4E2D\u8868\u793A: \u30AA\u30D5",
  "forms.label": "\u66F8\u5F0F\u306E\u5909\u66F4\u3092\u6298\u308A\u305F\u305F\u3080",
  "forms.help": "\u7A7A\u767D\u3001\u6539\u884C\u3001\u5F15\u7528\u7B26\u3060\u3051\u304C\u5909\u308F\u3063\u305F\u884C\u3092 1 \u884C\u306B\u307E\u3068\u3081\u3001\u305D\u306E\u884C\u306B\u6B21\u3092\u8868\u793A\u3057\u307E\u3059",
  "forms.off": "\u30AA\u30D5",
  "forms.lines": "\u884C\u6570",
  "forms.code": "\u30B3\u30FC\u30C9\u306E 1 \u884C\u76EE",
  "forms.row": "\u66F8\u5F0F\u3060\u3051\u304C\u5909\u308F\u3063\u305F {n} \u884C",
  "forms.checking": "\u5909\u66F4\u3055\u308C\u305F {n} \u884C\u304C\u66F8\u5F0F\u3060\u3051\u306E\u5909\u66F4\u304B\u78BA\u8A8D\u4E2D\u2026",
  "forms.open": "\u3053\u306E\u884C\u3092\u8868\u793A",
  "forms.only": "{what}\u306E\u307F\u5909\u66F4",
  "forms.many": "{n} \u884C: {why}",
  "forms.counts": "\u524A\u9664 {del} \u884C\u3001\u8FFD\u52A0 {add} \u884C",
  "forms.list": "{list}\u3001{next}",
  "forms.tip": "\u30B3\u30FC\u30C9\u306E\u52D5\u4F5C\u306F\u540C\u3058\u306A\u306E\u3067\u6298\u308A\u305F\u305F\u307F\u307E\u3057\u305F\u3002\u62BC\u3059\u3068\u958B\u304D\u307E\u3059\u3002",
  "forms.tipSpaces": "\u884C\u982D\u3068\u884C\u672B\u306E\u7A7A\u767D\u3068\u30BF\u30D6\u3060\u3051\u304C\u5909\u308F\u3063\u305F\u306E\u3067\u6298\u308A\u305F\u305F\u307F\u307E\u3057\u305F\u3002\u62BC\u3059\u3068\u958B\u304D\u307E\u3059\u3002",
  "forms.kind.indent": "\u30A4\u30F3\u30C7\u30F3\u30C8",
  "forms.kind.spaces": "\u7A7A\u767D",
  "forms.kind.breaks": "\u6539\u884C",
  "forms.kind.commas": "\u30AB\u30F3\u30DE",
  "forms.kind.semicolons": "\u30BB\u30DF\u30B3\u30ED\u30F3",
  "forms.kind.quotes": "\u5F15\u7528\u7B26",
  "forms.kind.parens": "\u62EC\u5F27",
  "forms.kind.more": "\u305D\u306E\u4ED6\u306E\u66F8\u5F0F",
  "forms.file": "\u66F8\u5F0F\u306E\u5909\u66F4\u306E\u307F",
  "diff.unified": "\u7D71\u5408",
  "diff.split": "\u4E26\u5217",
  "meter.aria": "\u5224\u65AD\u306E\u9032\u307F\u5177\u5408",
  "narrow.folded": "\u30A6\u30A3\u30F3\u30C9\u30A6\u304C\u72ED\u3044\u305F\u3081\u4E00\u89A7\u3092\u6298\u308A\u305F\u305F\u307F\u307E\u3057\u305F \xB7 \u2261 \u304B {key.list} \u3067\u958B\u304F",
  "narrow.split": "\u4E26\u5217\u8868\u793A\u306B\u306F\u30A6\u30A3\u30F3\u30C9\u30A6\u304C\u72ED\u3059\u304E\u307E\u3059 \xB7 \u2261 \u304B {key.list} \u3067\u4E00\u89A7\u3092\u6298\u308A\u305F\u305F\u3080 \xB7 {key.layout} \u3067\u7D71\u5408\u8868\u793A",
  "diff.loading": "\u5909\u66F4\u5185\u5BB9\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "file.added": "\u65B0\u898F\u30D5\u30A1\u30A4\u30EB",
  "file.untracked": "\u65B0\u898F\u30D5\u30A1\u30A4\u30EB \xB7 Git \u672A\u8FFD\u8DE1",
  "file.deleted": "\u524A\u9664\u3055\u308C\u305F\u30D5\u30A1\u30A4\u30EB",
  "file.open": "\u2197 \u30D5\u30A1\u30A4\u30EB\u3092\u958B\u304F",
  "file.openAria": "\u30D5\u30A1\u30A4\u30EB\u3092\u958B\u304F: {path}",
  "file.differs": "\u30C7\u30A3\u30B9\u30AF\u4E0A\u306E {path} \u306F\u3001\u3053\u3053\u306B\u8868\u793A\u3055\u308C\u3066\u3044\u308B\u7248\u3068\u7570\u306A\u308A\u307E\u3059\u3002\u305D\u308C\u3067\u3082\u958B\u304F\u306B\u306F\u3001\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "file.missing": "\u3053\u306E\u4F5C\u696D\u30B3\u30D4\u30FC\u306E\u30C7\u30A3\u30B9\u30AF\u306B {path} \u304C\u306A\u3044\u305F\u3081\u3001\u958B\u3051\u307E\u305B\u3093\u3002",
  "file.unread": "\u3082\u3046\u4E00\u5EA6\u62BC\u3059\u3068\u3001\u30C7\u30A3\u30B9\u30AF\u4E0A\u306E {path} \u3092\u958B\u304D\u307E\u3059\u3002\u3053\u3053\u3067\u306F\u8AAD\u307F\u8FBC\u3081\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u540C\u3058\u7248\u304B\u3069\u3046\u304B\u306F\u6BD4\u8F03\u3057\u3066\u3044\u307E\u305B\u3093\u3002",
  "step.claim": "\u4E3B\u5F35",
  "step.code": "\u30B3\u30FC\u30C9",
  "step.path": "\u7D4C\u8DEF",
  "steps.aria": "\u8AAC\u660E\u306E\u30B9\u30C6\u30C3\u30D7",
  "check.failed": "\u691C\u8A3C\u5931\u6557: {reason}",
  "check.missingAt": "{what}\uFF08{ref}:{path}\uFF09",
  "check.noFile": "\u30D5\u30A1\u30A4\u30EB\u306A\u3057",
  "check.noLines": "{range} \u884C\u76EE\u304C\u3042\u308A\u307E\u305B\u3093\uFF08\u30D5\u30A1\u30A4\u30EB\u306F {n} \u884C\uFF09",
  "check.mismatch": "{line} \u884C\u76EE\u306E\u30B3\u30FC\u30C9\u304C\u5F15\u7528\u3068\u4E00\u81F4\u3057\u307E\u305B\u3093",
  "check.unconfirmed": "\u66F4\u65B0\u5F8C\u306E\u4F4D\u7F6E\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093",
  "walk.done": "\u8AAC\u660E\u3092\u6700\u5F8C\u307E\u3067\u898B\u307E\u3057\u305F\u3002\u5224\u65AD\u3057\u3066\u304F\u3060\u3055\u3044",
  "walk.where": "\u30B9\u30C6\u30C3\u30D7 {at}/{n} \xB7 {place}",
  "walk.prev": "\u2190 \u524D\u3078",
  "walk.close": "\u8AAC\u660E\u3092\u9589\u3058\u308B",
  "walk.next": "\u6B21\u3078 \u2192",
  "walk.back": "\u5909\u66F4\u5185\u5BB9\u3078\u623B\u308B",
  "walk.unreadable": "// {ref}:{path} \u3092\u8AAD\u3081\u307E\u305B\u3093: {error}",
  "cited.several": "{path} \u3067\u7D42\u308F\u308B\u30D5\u30A1\u30A4\u30EB\u304C {n} \u4EF6\u3042\u308A\u307E\u3059\u3002\u8868\u793A\u4E2D:",
  "cited.partial": "{path} \u3067\u7D42\u308F\u308B\u30D5\u30A1\u30A4\u30EB\u304C {n} \u4EF6\u898B\u3064\u304B\u308A\u307E\u3057\u305F\u3002GitHub \u304C\u30D5\u30A1\u30A4\u30EB\u4E00\u89A7\u306E\u4E00\u90E8\u3060\u3051\u3092\u8FD4\u3057\u305F\u305F\u3081\u3001\u307B\u304B\u306B\u3082\u3042\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u8868\u793A\u4E2D:",
  "cited.none": "\u3053\u306E\u30B3\u30DF\u30C3\u30C8\u306B\u306F {path} \u3067\u7D42\u308F\u308B\u30D5\u30A1\u30A4\u30EB\u304C\u3042\u308A\u307E\u305B\u3093",
  "cited.truncated": "GitHub \u304C\u30D5\u30A1\u30A4\u30EB\u4E00\u89A7\u306E\u4E00\u90E8\u3060\u3051\u3092\u8FD4\u3057\u3001\u305D\u306E\u4E2D\u306B {path} \u3067\u7D42\u308F\u308B\u30D5\u30A1\u30A4\u30EB\u306F\u3042\u308A\u307E\u305B\u3093",
  "cited.browse": "GitHub \u3067\u30D5\u30A1\u30A4\u30EB\u3092\u898B\u308B",
  "walk.liveTag": "\u305D\u306E\u5834\u306E\u8AAC\u660E",
  "walk.liveTagTitle": "\u8CEA\u554F\u3092\u53D7\u3051\u3066\u305D\u306E\u5834\u3067\u4F5C\u3063\u305F\u8AAC\u660E\u3067\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u66F8\u3044\u305F\u30B9\u30C6\u30C3\u30D7\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "symbols.definitions": "\u5B9A\u7FA9",
  "symbols.searching": "\u5B9A\u7FA9\u3092\u63A2\u3057\u3066\u3044\u307E\u3059",
  "symbols.usages": "\u78BA\u8A8D\u3067\u304D\u305F\u4F7F\u7528\u7B87\u6240",
  "symbols.searchingUsages": "{name} \u306E\u4F7F\u7528\u7B87\u6240\u3092\u63A2\u3057\u3066\u3044\u307E\u3059",
  "symbols.progress": "{files} \u30D5\u30A1\u30A4\u30EB\u4E2D {done} \u30D5\u30A1\u30A4\u30EB\u3092\u78BA\u8A8D",
  "symbols.done": "\u691C\u7D22\u304C\u7D42\u308F\u308A\u307E\u3057\u305F\u3002",
  "symbols.more": "{files} \u30D5\u30A1\u30A4\u30EB\u4E2D {done} \u30D5\u30A1\u30A4\u30EB\u3092\u78BA\u8A8D\u3057\u3001\u4E0A\u9650\u3067\u6B62\u307E\u308A\u307E\u3057\u305F\u3002\u307B\u304B\u306B\u3082\u3042\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002",
  "symbols.keepSearching": "\u691C\u7D22\u3092\u7D9A\u3051\u308B",
  "symbols.memory": "\u30E1\u30E2\u30EA\u306E\u4E0A\u9650\u306B\u9054\u3057\u305F\u305F\u3081\u9014\u4E2D\u3067\u6B62\u307E\u308A\u307E\u3057\u305F\u3002\u307B\u304B\u306B\u3082\u3042\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002",
  "symbols.prOnly": "\u3053\u306E PR \u306E\u30B3\u30DF\u30C3\u30C8\u304C\u30ED\u30FC\u30AB\u30EB\u306E\u30AF\u30ED\u30FC\u30F3\u306B\u306A\u3044\u305F\u3081\u3001\u3053\u306E PR \u306E\u30D5\u30A1\u30A4\u30EB\u3060\u3051\u3092\u691C\u7D22\u3057\u307E\u3057\u305F\u3002",
  "symbols.prLimit": "\u3053\u306E PR \u306E\u30B3\u30DF\u30C3\u30C8\u304C\u30ED\u30FC\u30AB\u30EB\u306E\u30AF\u30ED\u30FC\u30F3\u306B\u306A\u3044\u305F\u3081\u3001GitHub \u304B\u3089 80 \u30D5\u30A1\u30A4\u30EB\u307E\u3067\u3057\u304B\u8AAD\u3093\u3067\u3044\u307E\u305B\u3093\u3002\u4F7F\u7528\u7B87\u6240\u306F\u307B\u304B\u306B\u3082\u3042\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002",
  "symbols.unsure": "\u540C\u3058\u540D\u524D\u306E {n}\u4EF6\u306F\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "symbols.library": "{name} \u306F\u3053\u306E\u30EA\u30DD\u30B8\u30C8\u30EA\u306E\u5916\u306E {library} \u3067\u5B9A\u7FA9\u3055\u308C\u3066\u3044\u307E\u3059\u3002",
  "symbols.unknown": "{name} \u306E\u5B9A\u7FA9\u3092\u7279\u5B9A\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u578B\u304C\u306A\u3044\u304B\u3001\u3053\u3053\u3067\u306F\u5206\u304B\u308A\u307E\u305B\u3093\u3002",
  "symbols.noType": "{name} \u306E\u578B\u3092\u7279\u5B9A\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "symbols.unknownLimit": "\u30D5\u30A1\u30A4\u30EB\u6570\u3068\u30E1\u30E2\u30EA\u306E\u4E0A\u9650\u5185\u3067 {name} \u306E\u5B9A\u7FA9\u3092\u7279\u5B9A\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "symbols.unknownPr": "{name}\u306E\u5B9A\u7FA9\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3053\u306E PR \u306E\u30B3\u30DF\u30C3\u30C8\u304C\u30ED\u30FC\u30AB\u30EB\u306E\u30AF\u30ED\u30FC\u30F3\u306B\u306A\u3044\u5834\u5408\u30011 \u56DE\u306E\u691C\u7D22\u3067 GitHub \u304B\u3089\u8AAD\u3080\u306E\u306F 80 \u30D5\u30A1\u30A4\u30EB\u307E\u3067\u3067\u3059\u3002",
  "symbols.none": "\u300C{name}\u300D\u306E\u5B9A\u7FA9\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093",
  "symbols.noUsages": "\u300C{name}\u300D\u306E\u4F7F\u7528\u7B87\u6240\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002",
  "symbols.noPreview": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "symbols.language": "{file}: \u3053\u306E\u8A00\u8A9E\u306B\u306F\u307E\u3060\u5BFE\u5FDC\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u5B9A\u7FA9\u3068\u4F7F\u7528\u7B87\u6240\u306F TypeScript \u3068 JavaScript \u3067\u4F7F\u3048\u307E\u3059\u3002",
  "symbols.failed": "\u691C\u7D22\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "symbols.stopped": "\u691C\u7D22\u3092\u6B62\u3081\u307E\u3057\u305F\u3002",
  "symbols.back": "\u623B\u308B",
  "symbols.leave": "\u898B\u3066\u3044\u305F\u884C\u306B\u623B\u308B",
  "symbols.went": "{place} \u306B\u79FB\u52D5\u3057\u307E\u3057\u305F",
  "symbols.pickName": "\u5148\u306B\u30B3\u30FC\u30C9\u306E\u540D\u524D\u3092\u30AF\u30EA\u30C3\u30AF\u3057\u3066\u304B\u3089 F12 \u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044",
  "history.title": "\u884C\u306E\u5C65\u6B74",
  "history.count": "{n} \u4EF6\u306E\u30B3\u30DF\u30C3\u30C8",
  "history.reading": "\u3053\u306E\u884C\u306E\u5C65\u6B74\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "history.new": "{pr, select, yes {\u3053\u306E PR} other {\u3053\u306E\u5909\u66F4}}\u3067\u3053\u306E\u5834\u6240\u306B\u8FFD\u52A0\u3055\u308C\u305F\u884C\u3067\u3059\u3002\u3053\u306E\u5834\u6240\u306E\u4EE5\u524D\u306E\u5C65\u6B74\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "history.own": "{pr, select, yes {\u3053\u306E PR} other {\u3053\u306E\u5909\u66F4}}\u3067\u8FFD\u52A0\u3055\u308C\u305F\u884C\u3067\u3059\u3002\u3053\u306E\u884C\u3092\u5909\u66F4\u3057\u305F\u30B3\u30DF\u30C3\u30C8\u3060\u3051\u3092\u8868\u793A\u3057\u3066\u3044\u307E\u3059\u3002",
  "history.none": "\u3053\u306E\u884C\u3092\u5909\u66F4\u3057\u305F\u30B3\u30DF\u30C3\u30C8\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002",
  "history.noClone": "GitHub \u304B\u3089\u5404\u884C\u306E\u6700\u5F8C\u306E\u30B3\u30DF\u30C3\u30C8\u3060\u3051\u3092\u53D6\u5F97\u3057\u307E\u3057\u305F\u3002\u305D\u308C\u3088\u308A\u53E4\u3044\u5C65\u6B74\u306B\u306F\u30ED\u30FC\u30AB\u30EB\u30AF\u30ED\u30FC\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002",
  "history.shallow": "\u3053\u308C\u306F shallow \u30AF\u30ED\u30FC\u30F3\u3067\u3059\u3002\u305D\u308C\u3088\u308A\u53E4\u3044\u5C65\u6B74\u306B\u306F\u5B8C\u5168\u306A\u30AF\u30ED\u30FC\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002",
  "history.cut": "\u4E0A\u9650\u306B\u9054\u3057\u305F\u305F\u3081\u505C\u6B62\u3057\u307E\u3057\u305F\u3002\u307B\u304B\u306B\u3082\u3042\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002",
  "history.more": "\u4EE5\u524D\u306E\u30B3\u30DF\u30C3\u30C8\u3092\u8868\u793A",
  "history.failed": "\u5C65\u6B74\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "history.said": "\u3053\u306E\u884C\u306E\u30EC\u30D3\u30E5\u30FC\u30B3\u30E1\u30F3\u30C8 {n} \u4EF6",
  "history.otherComments": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u30EC\u30D3\u30E5\u30FC\u30B3\u30E1\u30F3\u30C8 {n} \u4EF6\u306F\u3001\u3053\u306E\u884C\u306E\u3082\u306E\u304B\u78BA\u5B9F\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002PR \u3067\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002",
  "history.commentsFailed": "\u30EC\u30D3\u30E5\u30FC\u30B3\u30E1\u30F3\u30C8\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "history.diffReading": "diff \u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "history.noDiff": "\u3053\u306E\u30B3\u30DF\u30C3\u30C8\u306E\u3053\u306E\u884C\u306E diff \u306F GitHub \u306B\u3042\u308A\u307E\u305B\u3093\u3002",
  "history.diffFailed": "diff \u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "history.openPr": "#{n} \u3092 GitHub \u3067\u958B\u304F",
  "history.copyHash": "\u30B3\u30DF\u30C3\u30C8\u30CF\u30C3\u30B7\u30E5\u3092\u30B3\u30D4\u30FC",
  "history.open": "\u884C\u306E\u5C65\u6B74\u3092\u958B\u304F",
  "history.note": "\u884C\u3092\u6700\u5F8C\u306B\u5909\u66F4\u3057\u305F\u4EBA",
  "history.noteHelp": "\u30AF\u30EA\u30C3\u30AF\u3057\u305F\u884C\u306E\u672B\u5C3E\u306B\u3001\u4F5C\u6210\u8005\u3001\u6642\u671F\u3001\u30B3\u30DF\u30C3\u30C8\u3092\u8868\u793A\u3057\u307E\u3059\u3002",
  "history.pickLine": "\u5148\u306B\u30B3\u30FC\u30C9\u306E\u884C\u3092\u30AF\u30EA\u30C3\u30AF\u3057\u3066\u304B\u3089 {key.lineHistory} \u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044",
  "history.file": "\u30D5\u30A1\u30A4\u30EB\u5168\u4F53\u306E diff \u3092\u958B\u304F",
  "history.older": "\u524D\u306E\u30B3\u30DF\u30C3\u30C8",
  "history.newer": "\u6B21\u306E\u30B3\u30DF\u30C3\u30C8",
  "history.place": "{of} \u4EF6\u4E2D {at} \u4EF6\u76EE",
  "history.noFile": "\u30D5\u30A1\u30A4\u30EB\u306A\u3057",
  "history.fileReading": "\u30D5\u30A1\u30A4\u30EB\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "history.fileFailed": "\u30D5\u30A1\u30A4\u30EB\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "history.binary": "\u30D0\u30A4\u30CA\u30EA\u30D5\u30A1\u30A4\u30EB\u306E\u305F\u3081\u3001\u6BD4\u8F03\u3067\u304D\u308B\u30C6\u30AD\u30B9\u30C8\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "history.large": "1 MB \u3092\u8D85\u3048\u308B\u30D5\u30A1\u30A4\u30EB\u306E\u305F\u3081\u3001\u3053\u3053\u306B\u306F\u8868\u793A\u3067\u304D\u307E\u305B\u3093\u3002",
  "history.order": "\u305F\u3069\u308B\u30B3\u30DF\u30C3\u30C8",
  "history.order.line": "\u3053\u306E\u884C\u3092\u5909\u66F4",
  "history.order.file": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u3092\u5909\u66F4",
  "history.still": "\u3053\u306E\u884C\u306F\u3053\u3053\u3067\u306F\u5909\u308F\u3063\u3066\u3044\u307E\u305B\u3093\u3002",
  "history.noList": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u30B3\u30DF\u30C3\u30C8\u3092\u53D6\u5F97\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u300C{name}\u300D\u3092\u62BC\u3059\u3068\u518D\u8A66\u884C\u3057\u307E\u3059\u3002({error})",
  "side.base": "\u5909\u66F4\u524D",
  "side.head": "\u5909\u66F4\u5F8C",
  "ask.button": "\u8CEA\u554F",
  "ask.sayStep": "\u3053\u306E\u30B9\u30C6\u30C3\u30D7\u306B\u3064\u3044\u3066\u8CEA\u554F\u3059\u308B\u304B\u3001\u78BA\u8A8D\u3092\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044",
  "ask.sayFinding": "\u3053\u306E\u6307\u6458\u306B\u3064\u3044\u3066\u8CEA\u554F\u3059\u308B\u304B\u3001\u78BA\u8A8D\u3092\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044",
  "ask.keys": "\u2318\u21B5 \u9001\u4FE1 \xB7 \u21B5 \u6539\u884C \xB7 \u7A7A\u306E\u307E\u307E \u21B5 \u3067\u8A73\u3057\u304F \xB7 Esc \u3067\u30AD\u30E3\u30F3\u30BB\u30EB",
  "ask.quoted": "\u9078\u629E\u3057\u305F\u30B3\u30FC\u30C9",
  "ask.dropQuote": "\u5F15\u7528\u3092\u5916\u3059",
  "ask.alsoAgent": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u3082\u4F9D\u983C\u3057\u307E\u3057\u305F",
  "ask.checking": "\u78BA\u8A8D\u4E2D",
  "choice.why": "\u306A\u305C\u554F\u984C\u304B",
  "choice.path": "\u554F\u984C\u304C\u8D77\u304D\u308B\u7D4C\u8DEF",
  "choice.fix": "\u76F4\u3057\u65B9",
  "answer.to": "\u56DE\u7B54: \u300C{q}\u300D",
  "answer.more": "\u8A73\u3057\u3044\u8AAC\u660E",
  "answer.choice": "\u56DE\u7B54: {choice}",
  "answer.check": "\u78BA\u8A8D\u7D50\u679C: \u300C{q}\u300D",
  "answer.step": "\u30B9\u30C6\u30C3\u30D7 {n} \xB7 ",
  "diagram.source": "\u30BD\u30FC\u30B9\u3092\u8868\u793A",
  "diagram.picture": "\u56F3\u3092\u8868\u793A",
  "diagram.error": "\u56F3\u3092\u8868\u793A\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
  "answer.follow": "\u624B\u9806\u3092\u305F\u3069\u308B",
  "answer.missing": "\u56DE\u7B54\u306F\u8A18\u9332\u3055\u308C\u307E\u3057\u305F\u304C\u3001\u8868\u793A\u3067\u304D\u307E\u305B\u3093\u3002",
  "answer.steps": "{n} \u30B9\u30C6\u30C3\u30D7",
  "answer.coming": "\u56DE\u7B54\u3092\u751F\u6210\u4E2D",
  "answer.partial": "\u9014\u4E2D\u307E\u3067\u306E\u56DE\u7B54\uFF08{n} \u30B9\u30C6\u30C3\u30D7\uFF09 \xB7 {error}",
  "answer.earlier": "\u4EE5\u524D\u306E\u56DE\u7B54 {n} \u4EF6",
  "evidence.aria": "\u6839\u62E0",
  "evidence.open": "\u30D6\u30E9\u30A6\u30B6\u3067\u958B\u304F",
  "verdict.confirmed": "\u4E8B\u5B9F",
  "verdict.refuted": "\u4E8B\u5B9F\u3067\u306F\u306A\u3044",
  "verdict.unknown": "\u5224\u5B9A\u4E0D\u80FD",
  "live.failedCheck": "\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F: {error}\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u306F\u4F9D\u983C\u3092\u6B8B\u3057\u307E\u3057\u305F\u3002",
  "live.failedExplain": "\u8AAC\u660E\u3092\u4F5C\u308C\u307E\u305B\u3093\u3067\u3057\u305F: {error}\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u306F\u4F9D\u983C\u3092\u6B8B\u3057\u307E\u3057\u305F\u3002",
  "live.checkStart": "\u78BA\u8A8D\u3092\u958B\u59CB\u2026",
  "live.explaining": "\u8AAC\u660E\u3092\u751F\u6210\u4E2D\u2026",
  "live.timeout": "\u5FDC\u7B54\u30BF\u30A4\u30E0\u30A2\u30A6\u30C8\uFF08{s} \u79D2\uFF09",
  "live.unfinished": "\u5FDC\u7B54\u304C\u7D42\u308F\u308A\u307E\u305B\u3093\u3067\u3057\u305F\uFF08\u30BF\u30A4\u30E0\u30A2\u30A6\u30C8\u3001{s} \u79D2\uFF09",
  "live.superseded": "\u65B0\u3057\u3044\u8CEA\u554F\u306E\u305F\u3081\u4E2D\u65AD",
  "live.stopped": "\u4E2D\u65AD",
  "live.cancelled": "\u30AD\u30E3\u30F3\u30BB\u30EB",
  "live.noAnswer": "\u4F7F\u3048\u308B\u56DE\u7B54\u304C\u3042\u308A\u307E\u305B\u3093",
  "live.noAnswerWhy": "\u4F7F\u3048\u308B\u56DE\u7B54\u304C\u3042\u308A\u307E\u305B\u3093: {why}",
  "live.noVerdict": "\u7D50\u8AD6\u306A\u3057\u3067\u7D42\u4E86",
  "live.notStarted": "\u78BA\u8A8D\u3092\u958B\u59CB\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
  "tool.webFetch": "Web \u3092\u958B\u304F {url}",
  "tool.webSearch": "\u691C\u7D22: {q}",
  "tool.read": "\u8AAD\u3080 {path}",
  "tool.grep": "\u63A2\u3059\u300C{p}\u300D",
  "tool.glob": "\u30D5\u30A1\u30A4\u30EB\u3092\u63A2\u3059 {p}",
  "tool.bash": "\u5B9F\u884C: {cmd}",
  "status.undecided": "\u25CB \u5224\u65AD\u524D",
  "status.accepted": "\u2713 \u627F\u8A8D",
  "status.dismissed": "\u2715 \u5374\u4E0B \xB7 {reason}",
  "status.submitted": " \xB7 \u5F15\u304D\u6E21\u3057\u6E08\u307F",
  "status.question": "? \u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u56DE\u7B54\u5F85\u3061",
  "status.answered": "\u2022 \u65B0\u3057\u3044\u56DE\u7B54",
  "status.fix": "\u25D0 \u4FEE\u6B63\u30B3\u30DF\u30C3\u30C8 {hash}",
  "status.fixUncommitted": "\u25D0 \u4FEE\u6B63\uFF08\u30B3\u30DF\u30C3\u30C8\u524D\uFF09",
  "status.noChange": "\u25D0 \u5909\u66F4\u4E0D\u8981",
  "statusbar.open": "\u30EC\u30D3\u30E5\u30FC \xB7 {progress}",
  "statusbar.openTitle": "{title}\u3002\u30AF\u30EA\u30C3\u30AF: \u6B21\u306B\u5224\u65AD\u3059\u308B\u6307\u6458\u3078",
  "finish.noReview": "\u958B\u3044\u3066\u3044\u308B\u30EC\u30D3\u30E5\u30FC\u304C\u3042\u308A\u307E\u305B\u3093",
  "finish.openLatest": "\u300CVerdict: open latest review\u300D\u3092\u5B9F\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "finish.multipleReviews": "\u30EC\u30D3\u30E5\u30FC\u30BF\u30D6\u304C\u8907\u6570\u3042\u308A\u307E\u3059",
  "finish.useTab": "\u5BFE\u8C61\u306E\u30EC\u30D3\u30E5\u30FC\u30BF\u30D6\u3067\u5B8C\u4E86\u30DC\u30BF\u30F3\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "statusbar.none": "\u958B\u3051\u308B\u30EC\u30D3\u30E5\u30FC\u304C\u3042\u308A\u307E\u305B\u3093",
  "statusbar.noneHow": "\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u3001\u30D6\u30E9\u30F3\u30C1\u3092 Verdict \u3067\u30EC\u30D3\u30E5\u30FC\u3059\u308B\u3088\u3046\u983C\u3093\u3067\u304F\u3060\u3055\u3044\u3002",
  "again.offer": "\u3082\u3046\u4E00\u5EA6\u30EC\u30D3\u30E5\u30FC\u3092\u4F9D\u983C",
  "again.offerHow": "\u4FEE\u6B63\u304C\u5165\u308A\u307E\u3057\u305F\u3002\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u66F8\u3044\u305F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u306B\u3001\u30D6\u30E9\u30F3\u30C1\u3092\u3082\u3046\u4E00\u5EA6\u30EC\u30D3\u30E5\u30FC\u3059\u308B\u3088\u3046\u983C\u307F\u307E\u3059\u3002\u65B0\u3057\u3044\u30E9\u30A6\u30F3\u30C9\u306F\u3053\u3053\u3067\u958B\u304D\u3001\u3053\u308C\u307E\u3067\u306E\u5224\u65AD\u3092\u5F15\u304D\u7D99\u304E\u307E\u3059\u3002",
  "again.busy": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u518D\u30EC\u30D3\u30E5\u30FC\u4E2D",
  "again.busyHow": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u65B0\u3057\u3044\u30E9\u30A6\u30F3\u30C9\u3092\u66F8\u3044\u305F\u3089\u3001\u3053\u3053\u3067\u958B\u304D\u307E\u3059\u3002",
  "again.notDone": "\u3053\u306E\u30E9\u30A6\u30F3\u30C9\u306B\u306F\u307E\u3060\u5224\u65AD\u304B\u4FEE\u6B63\u304C\u5FC5\u8981\u306A\u6307\u6458\u304C\u3042\u308A\u307E\u3059\u3002\u7D42\u3048\u3066\u304B\u3089\u6B21\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "notify.answered": "{n, plural, =1 {\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u56DE\u7B54\u3057\u307E\u3057\u305F} other {\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C#\u4EF6\u56DE\u7B54\u3057\u307E\u3057\u305F}}",
  "notify.fixed": "{n, plural, =1 {\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u4FEE\u6B63\u3092\u6DFB\u4ED8\u3057\u307E\u3057\u305F} other {\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u4FEE\u6B63\u3092#\u4EF6\u6DFB\u4ED8\u3057\u307E\u3057\u305F}}",
  "notify.again": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u65B0\u3057\u3044\u30EC\u30D3\u30E5\u30FC\u30E9\u30A6\u30F3\u30C9\u304C\u3067\u304D\u307E\u3057\u305F",
  "notify.body": "{review} \xB7 {workspace}",
  "statusbar.noWorkspace": "\u5148\u306B\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044",
  "statusbar.noWorkspaceHow": "Verdict \u306F\u8868\u793A\u4E2D\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304D\u307E\u3059\u3002\u30B5\u30A4\u30C9\u30D0\u30FC\u3067\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u9078\u3093\u3067\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "statusbar.converting": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u30EC\u30D3\u30E5\u30FC\u3092 Verdict \u306B\u79FB\u3057\u3066\u3044\u307E\u3059",
  "statusbar.convertingHow": "{target} \u306E\u30BB\u30EB\u30D5\u30EC\u30D3\u30E5\u30FC\u3092\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u6E21\u3057\u307E\u3057\u305F\u3002\u30EC\u30D3\u30E5\u30FC\u304C\u3067\u304D\u305F\u3089\u3053\u3053\u3067\u958B\u304D\u307E\u3059\u3002",
  "statusbar.failed": "\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u3051\u307E\u305B\u3093\u3067\u3057\u305F",
  "statusbar.importFailed": "\u30BB\u30EB\u30D5\u30EC\u30D3\u30E5\u30FC\u3092\u53D6\u308A\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
  "statusbar.importFailedHow": "\u3082\u3046\u4E00\u5EA6\u30AF\u30EA\u30C3\u30AF\u3059\u308B\u3068\u3001\u4EE3\u308F\u308A\u306B\u6700\u65B0\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304D\u307E\u3059\u3002{error}",
  "statusbar.remote": "\u30EA\u30E2\u30FC\u30C8\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306F\u672A\u5BFE\u5FDC\u3067\u3059",
  "statusbar.noneFolder": "git \u30EF\u30FC\u30AF\u30C4\u30EA\u30FC\u3067\u306F\u306A\u304F\u30D5\u30A9\u30EB\u30C0\u3067\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3053\u3053\u306B\u66F8\u3044\u305F\u30EC\u30D3\u30E5\u30FC\u306F\u958B\u3051\u307E\u3059\u304C\u3001\u30D6\u30E9\u30F3\u30C1\u306E PR\u30FB\u524D\u56DE\u4EE5\u964D\u306E\u5909\u66F4\u30FB\u5DEE\u5206\u306E\u66F4\u65B0\u306B\u306F git \u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u304C\u5FC5\u8981\u3067\u3059\u3002",
  "workspace.remote": "{name} \u306F {host} \u4E0A\u306B\u3042\u308A\u307E\u3059\u3002Verdict \u306F\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306E\u8AAD\u307F\u8FBC\u307F\u3068 git \u3092\u3053\u306E\u30DE\u30B7\u30F3\u3067\u306E\u307F\u884C\u3046\u305F\u3081\u3001\u30EA\u30E2\u30FC\u30C8 (SSH) \u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u30EC\u30D3\u30E5\u30FC\u306F\u958B\u3051\u307E\u305B\u3093\u3002\u540C\u3058\u30D6\u30E9\u30F3\u30C1\u306E\u30ED\u30FC\u30AB\u30EB\u30EF\u30FC\u30AF\u30C4\u30EA\u30FC\u3067\u958B\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "reason.false-positive": "\u8AA4\u691C\u77E5",
  "reason.intended": "\u610F\u56F3\u3057\u305F\u52D5\u4F5C",
  "reason.out-of-scope": "\u7BC4\u56F2\u5916",
  "card.openAria": "{level} \u306E\u6307\u6458\u3092\u958B\u304F: {title}\u3001{status}",
  "card.resize": "\u6307\u6458\u30AB\u30FC\u30C9\u306E\u9AD8\u3055\u3092\u8ABF\u6574",
  "card.aria": "{level} \u306E\u6307\u6458: {title}",
  "card.suggestion": "\u63D0\u6848\u3055\u308C\u305F\u5909\u66F4\uFF08{n} \u884C\uFF09",
  "card.less": "\u9589\u3058\u308B",
  "card.more": "\u3082\u3063\u3068\u898B\u308B",
  "card.fixCommit": "\u4FEE\u6B63\u30B3\u30DF\u30C3\u30C8 {hash}",
  "card.fixUncommitted": "\u30B3\u30DF\u30C3\u30C8\u524D\u306E\u5909\u66F4 \xB7 {base} \u57FA\u6E96",
  "card.say": "\u4E3B\u5F35\u304C\u6B63\u3057\u3051\u308C\u3070\u627F\u8A8D\u3001\u305D\u3046\u3067\u306A\u3051\u308C\u3070\u5374\u4E0B\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u5224\u65AD\u3059\u308B\u3068\u6B21\u306E\u6307\u6458\u306B\u9032\u307F\u307E\u3059\u3002",
  "card.sayDecided": "\u5224\u65AD\u3092\u5909\u3048\u308B\u306B\u306F\u9078\u3073\u76F4\u3059\u304B\u3001{key.undo} \u3067\u5143\u306B\u623B\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "card.dismissSay": "{n, plural, =1 {\u5374\u4E0B\u306E\u7406\u7531\u3092\u756A\u53F7\u3067\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002} other {#\u4EF6\u3092\u5374\u4E0B\u3059\u308B\u7406\u7531\u3092\u756A\u53F7\u3067\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002}}",
  "aria.comments": "\u30B3\u30E1\u30F3\u30C8",
  "aria.dismissReason": "\u5374\u4E0B\u306E\u7406\u7531",
  "aria.decision": "\u5224\u65AD",
  "who.me": "\u81EA\u5206",
  "who.meHanded": "\u81EA\u5206 \xB7 \u5F15\u304D\u6E21\u3057",
  "who.agent": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
  "action.explain": "\u30B9\u30C6\u30C3\u30D7\u8AAC\u660E",
  "action.accept": "\u627F\u8A8D",
  "action.dismiss": "\u5374\u4E0B",
  "action.comment": "\u30B3\u30E1\u30F3\u30C8",
  "action.cancel": "\u30AD\u30E3\u30F3\u30BB\u30EB",
  "action.retry": "\u518D\u8A66\u884C",
  "action.close": "\u9589\u3058\u308B",
  "note.label": "\u30E1\u30E2",
  "note.export": " \xB7 PR \u30A8\u30AF\u30B9\u30DD\u30FC\u30C8\u5BFE\u8C61",
  "comment.placeholder": "\u8CEA\u554F\u304B\u30E1\u30E2\u3092\u6B8B\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u8CEA\u554F\u306B\u306F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u7B54\u3048\u3001\u30E1\u30E2\u306F\u4FEE\u6B63\u6642\u306B\u53CD\u6620\u3055\u308C\u307E\u3059\u3002",
  "comment.post": "\u6295\u7A3F",
  "comment.postTitle": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u8AAD\u307F\u307E\u3059\u3002\u6307\u6458\u306F\u3042\u306A\u305F\u306E\u756A\u306E\u307E\u307E\u3067\u3059",
  "comment.handOff": "\u6295\u7A3F\u3057\u3066\u5F15\u304D\u6E21\u3057",
  "comment.handOffTitle": "\u6307\u6458\u306F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u756A\u306B\u306A\u308A\u3001\u56DE\u7B54\u3092\u5F85\u3061\u307E\u3059",
  "dismiss.noteAria": "\u5374\u4E0B\u7406\u7531\u3078\u306E\u88DC\u8DB3\uFF08\u4EFB\u610F\uFF09",
  "dismiss.notePlaceholder": "\u88DC\u8DB3\uFF08\u4EFB\u610F\uFF09\u30021/2/3 \u3067\u7406\u7531\u3092\u9078\u3076\u3068\u4E00\u7DD2\u306B\u9001\u3089\u308C\u307E\u3059",
  "keys.finding": "\u6307\u6458",
  "keys.file": "\u30D5\u30A1\u30A4\u30EB",
  "keys.select": "\u9078\u629E",
  "keys.expand": "\u5C55\u958B",
  "keys.explain": "\u30B9\u30C6\u30C3\u30D7\u8AAC\u660E",
  "keys.comment": "\u30B3\u30E1\u30F3\u30C8",
  "keys.undo": "\u5143\u306B\u623B\u3059",
  "key.nextFinding": "\u6B21\u306E\u6307\u6458",
  "key.previousFinding": "\u524D\u306E\u6307\u6458",
  "key.nextFile": "\u6B21\u306E\u30D5\u30A1\u30A4\u30EB",
  "key.previousFile": "\u524D\u306E\u30D5\u30A1\u30A4\u30EB",
  "key.nextNew": "\u6B21\u306E\u65B0\u7740",
  "key.layout": "\u7D71\u5408 / \u4E26\u5217",
  "key.fileLayout": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u3060\u3051\u7D71\u5408 / \u4E26\u5217",
  "key.list": "\u4E00\u89A7\u3092\u6298\u308A\u305F\u305F\u3080 / \u958B\u304F",
  "key.openFile": "\u30D5\u30A1\u30A4\u30EB\u3092\u958B\u304F",
  "cursorSet.open": "\u30AB\u30FC\u30BD\u30EB\u306E\u8A73\u7D30\u8A2D\u5B9A\u2026",
  "cursorSet.title": "\u30AB\u30FC\u30BD\u30EB\u306E\u8A73\u7D30\u8A2D\u5B9A",
  "cursorSet.help": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30AB\u30FC\u30BD\u30EB\u306B\u624B\u4F1D\u3063\u3066\u307B\u3057\u3044\u3053\u3068\u3092\u9078\u3073\u307E\u3059\u3002",
  "cursorSet.asked": "\u30B3\u30FC\u30C9\u3092\u9078\u629E\u3057\u305F\u3068\u304D\u3084\u8CEA\u554F\u3057\u305F\u3068\u304D",
  "cursorSet.first": "\u30EC\u30D3\u30E5\u30FC\u4E2D\u306B\u81EA\u52D5\u3067",
  "cursorSet.ai": "AI\u3092\u4F7F\u7528",
  "cursorSet.often": "\u8868\u793A\u3059\u308B\u983B\u5EA6\u306F\u3001\u8868\u793A\u8A2D\u5B9A\u306E\u30AB\u30FC\u30BD\u30EB\u6848\u5185\u3067\u6C7A\u3081\u307E\u3059\u3002",
  "cursorSet.guideOff": "\u8868\u793A\u8A2D\u5B9A\u3067\u30AB\u30FC\u30BD\u30EB\u6848\u5185\u304C\u30AA\u30D5\u306E\u305F\u3081\u3001\u56DE\u7B54\u306E\u8868\u793A\u4EE5\u5916\u306F\u51FA\u307E\u305B\u3093\u3002\u30AA\u30F3\u306B\u3059\u308B\u3068\u3001\u3053\u3053\u3067\u9078\u3093\u3060\u3068\u304A\u308A\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "cursorSet.notSaved": "\u5909\u66F4\u3092\u4FDD\u5B58\u3067\u304D\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u30B9\u30A4\u30C3\u30C1\u3092\u5143\u306B\u623B\u3057\u307E\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u8A66\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "cursorSet.sample": "\u518D\u8A66\u884C\u30923\u56DE\u304B\u30895\u56DE\u306B\u5897\u3084\u3057\u307E\u3059",
  "cursorSet.drag": "\u30C9\u30E9\u30C3\u30B0\u3067\u8AAC\u660E",
  "cursorSet.drag.about": "\u30B3\u30FC\u30C9\u3092\u30C9\u30E9\u30C3\u30B0\u3059\u308B\u3068\u3001\u6A2A\u306B\u8AAC\u660E\u3092\u8868\u793A\u3057\u307E\u3059\u3002\u30AA\u30D5\u3067\u3082\u30B3\u30E1\u30F3\u30C8\u3068\u8CEA\u554F\u306E\u30DC\u30BF\u30F3\u306F\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "cursorSet.names": "\u540D\u524D\u306E\u4F7F\u7528\u7B87\u6240\u3068\u5B9A\u7FA9",
  "cursorSet.names.about": "\u540D\u524D\u3092\u30C0\u30D6\u30EB\u30AF\u30EA\u30C3\u30AF\u3059\u308B\u3068\u4F7F\u7528\u7B87\u6240\u306B\u8272\u3092\u4ED8\u3051\u3001\u300C\u30C9\u30E9\u30C3\u30B0\u3067\u8AAC\u660E\u300D\u304C\u30AA\u30D5\u306A\u3089\u5B9A\u7FA9\u3078\u3082\u6848\u5185\u3057\u307E\u3059\u3002\u5909\u308F\u3063\u305F\u5024\u3092\u30AF\u30EA\u30C3\u30AF\u3059\u308B\u3068\u3001\u5909\u66F4\u524D\u3068\u5909\u66F4\u5F8C\u3092\u8868\u793A\u3057\u307E\u3059\u3002",
  "cursorSet.answers": "\u56DE\u7B54\u304C\u5C4A\u3044\u305F\u3089\u8868\u793A",
  "cursorSet.answers.about": "\u8CEA\u554F\u3057\u305F\u884C\u3067\u5F85\u3061\u3001\u56DE\u7B54\u306E\u30AB\u30FC\u30C9\u304C\u753B\u9762\u306E\u5916\u306B\u3042\u308B\u3068\u304D\u306F\u5439\u304D\u51FA\u3057\u3067\u958B\u304D\u307E\u3059\u3002",
  "cursorSet.evidence": "\u6307\u6458\u306E\u6839\u62E0\u306E\u884C\u3078\u6848\u5185",
  "cursorSet.evidence.about": "\u6307\u6458\u304C\u6307\u3059\u884C\u304C\u753B\u9762\u306E\u5916\u306B\u3042\u308B\u3068\u65B9\u5411\u3092\u77E5\u3089\u305B\u3001\u7740\u3044\u305F\u3089\u8272\u3092\u4ED8\u3051\u307E\u3059\u3002",
  "cursorSet.summary": "\u5909\u66F4\u306E\u4E00\u884C\u8981\u7D04",
  "cursorSet.summary.about": "\u5909\u66F4\u3055\u308C\u305F\u30B3\u30FC\u30C9\u3092\u3057\u3070\u3089\u304F\u898B\u3066\u3044\u308B\u3068\u3001\u4F55\u304C\u5909\u308F\u3063\u305F\u304B\u3092\u4E00\u884C\u3067\u77E5\u3089\u305B\u307E\u3059\u3002",
  "cursorSet.next": "\u6B21\u306B\u898B\u308B\u5834\u6240\u306E\u6848\u5185",
  "cursorSet.next.about": "\u3069\u3053\u304B\u3089\u898B\u308B\u304B\u3001\u5224\u5B9A\u3057\u305F\u5F8C\u306B\u3069\u3053\u3078\u9032\u3080\u304B\u3092\u77E5\u3089\u305B\u307E\u3059\u3002",
  "cursorSet.use": "\u904E\u53BB30\u65E5",
  "cursorSet.use.shown": "\u8868\u793A",
  "cursorSet.use.followed": "\u5229\u7528",
  "cursorSet.use.closed": "\u9589\u3058\u305F",
  "cursorSet.use.passed": "\u898B\u9001\u308A",
  "cursorSet.use.took": "\u5229\u7528\u307E\u3067\u306E\u6642\u9593\u306F\u5E73\u5747{seconds}\u79D2\u3067\u3057\u305F\u3002",
  "cursorSet.use.rest": "\u6B8B\u308A\u306E{n}\u56DE\u306F\u3001\u5229\u7528\u3057\u305F\u304B\u3069\u3046\u304B\u308F\u304B\u308A\u307E\u305B\u3093\u3002",
  "cursorSet.use.keep": "\u4F7F\u7528\u8A18\u9332\u3092\u6B8B\u3059",
  "cursorSet.use.keep.about": "\u56DE\u6570\u3068\u304B\u304B\u3063\u305F\u6642\u9593\u3060\u3051\u3092\u3001\u3053\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306B30\u65E5\u9593\u6B8B\u3057\u307E\u3059\u3002\u30B3\u30FC\u30C9\u3001\u30D5\u30A1\u30A4\u30EB\u540D\u3001\u6587\u7AE0\u306F\u6B8B\u3057\u307E\u305B\u3093\u3002\u30AA\u30D5\u306B\u3059\u308B\u3068\u3001\u305F\u307E\u3063\u305F\u8A18\u9332\u3082\u524A\u9664\u3057\u307E\u3059\u3002",
  "keys.open": "\u30B7\u30E7\u30FC\u30C8\u30AB\u30C3\u30C8\u3092\u5909\u66F4\u2026",
  "keys.title": "\u30B7\u30E7\u30FC\u30C8\u30AB\u30C3\u30C8",
  "keys.help": "\u30AD\u30FC\u3092\u9078\u3093\u3067\u65B0\u3057\u3044\u30AD\u30FC\u3092\u62BC\u3059\u3068\u3001\u3059\u3050\u306B\u5909\u308F\u308A\u307E\u3059\u3002",
  "keys.search": "\u6A5F\u80FD\u307E\u305F\u306F\u30AD\u30FC\u3092\u691C\u7D22",
  "keys.noMatch": "\u4E00\u81F4\u3059\u308B\u30B7\u30E7\u30FC\u30C8\u30AB\u30C3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "keys.move": "\u79FB\u52D5",
  "keys.decide": "\u5224\u65AD",
  "keys.understand": "\u8AAC\u660E\u3068\u8CEA\u554F",
  "keys.view": "\u8868\u793A",
  "keys.press": "\u30AD\u30FC\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u2026",
  "keys.hint": "\u65B0\u3057\u3044\u30AD\u30FC\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002Esc \u3067\u30AD\u30E3\u30F3\u30BB\u30EB\u3057\u307E\u3059\u3002",
  "keys.refused": "{why}Esc \u3067\u30AD\u30E3\u30F3\u30BB\u30EB\u3057\u307E\u3059\u3002",
  "keys.change": "{action}\u306E\u30AD\u30FC\u3092\u5909\u66F4\u3001\u73FE\u5728\u306F {key}",
  "keys.changed": "\u5909\u66F4\u6E08\u307F",
  "keys.reset": "{action}\u306E\u30AD\u30FC\u3092\u65E2\u5B9A\u306B\u623B\u3059",
  "keys.remove": "{action}\u306E\u30AD\u30FC\u3092\u306A\u304F\u3059",
  "keys.none": "\u30AD\u30FC\u306A\u3057",
  "keys.inUse": "{key} \u306F\u300C{other}\u300D\u304C\u4F7F\u3063\u3066\u3044\u307E\u3059\u3002\u5225\u306E\u30AD\u30FC\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "keys.fixed": "{key} \u306F\u30EC\u30D3\u30E5\u30FC\u3067\u306E\u5F79\u5272\u304C\u6C7A\u307E\u3063\u3066\u3044\u307E\u3059\u3002\u5225\u306E\u30AD\u30FC\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "keys.unusable": "\u3053\u306E\u30AD\u30FC\u306F\u4F7F\u3048\u307E\u305B\u3093\u3002\u6587\u5B57\u3001\u8A18\u53F7\u3001F1\u2013F24 \u306E\u3069\u308C\u304B\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "keys.notSaved": "\u30AD\u30FC\u3092\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u8A66\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "keys.saved": "{action}: {key}",
  "keys.allReset": "\u3059\u3079\u3066\u306E\u30AD\u30FC\u3092\u65E2\u5B9A\u306B\u623B\u3057\u307E\u3057\u305F\u3002",
  "keys.orcaFirst": "{key} \u306A\u3069 Orca \u304C\u5148\u306B\u4F7F\u3046\u30AD\u30FC\u306F\u8A2D\u5B9A\u3067\u304D\u307E\u305B\u3093\u3002",
  "keys.resetAll": "\u3059\u3079\u3066\u65E2\u5B9A\u306B\u623B\u3059",
  "keys.resetConfirm": "{n} \u4EF6\u306E\u30AD\u30FC\u3092\u65E2\u5B9A\u306B\u623B\u3059\u306B\u306F\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044",
  "keys.taken": "{action}: \u30AD\u30FC\u306A\u3057\u3002{key} \u306F\u300C{other}\u300D\u304C\u4F7F\u3063\u3066\u3044\u307E\u3059\u3002",
  "keys.unread": "{action}: \u8A2D\u5B9A\u306E\u300C{text}\u300D\u306F\u4F7F\u3048\u307E\u305B\u3093\u3002{key, select, none {} other {\u4ECA\u306F {key} \u304C\u4F7F\u3048\u307E\u3059\u3002}}",
  "bar.status": "{selected, plural, =0 {} other {#\u4EF6\u9078\u629E \xB7 }}\u5224\u65AD {decided} \xB7 \u6B8B\u308A {left}",
  "bar.starting": "\u6E96\u5099\u4E2D: {names}",
  "bar.starting.file": "\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB",
  "cost.label": "\u63A8\u5B9A\u8CBB\u7528",
  "cost.estimate": "claude CLI \u304C\u5831\u544A\u3057\u305F API \u5B9A\u4FA1\u306B\u3082\u3068\u3065\u304F\u63A8\u5B9A\u3067\u3059\u3002\u30B5\u30D6\u30B9\u30AF\u30EA\u30D7\u30B7\u30E7\u30F3\u3067\u306F\u5B9F\u969B\u306E\u8ACB\u6C42\u984D\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "cost.aria": "\u63A8\u5B9A\u8CBB\u7528\u306E\u5185\u8A33",
  "cost.head": "\u63A8\u5B9A\u8CBB\u7528 {usd}",
  "cost.col.model": "\u30E2\u30C7\u30EB",
  "cost.col.calls": "\u547C\u3073\u51FA\u3057",
  "cost.col.tokens": "\u30C8\u30FC\u30AF\u30F3",
  "cost.col.cache": "\u30AD\u30E3\u30C3\u30B7\u30E5",
  "cost.col.time": "\u6642\u9593",
  "cost.col.cost": "\u8CBB\u7528",
  "cost.warm": "\u6E96\u5099 {n} \u56DE {usd} \u3092\u542B\u3080",
  "cost.seconds": "{s} \u79D2",
  "cost.none": "\u307E\u3060\u30E2\u30C7\u30EB\u306E\u547C\u3073\u51FA\u3057\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "cost.where": "{estimate} \u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u3054\u3068\u306B\u7A4D\u307F\u4E0A\u304C\u308A\u3001\u3053\u306E\u7AEF\u672B\u306B\u3060\u3051\u4FDD\u5B58\u3055\u308C\u307E\u3059\u3002",
  "source.cursor": "\u30AB\u30FC\u30BD\u30EB",
  "source.cursor\xB7pr": "\u30AB\u30FC\u30BD\u30EB \xB7 PR",
  "source.explain": "\u8AAC\u660E",
  "source.investigate": "\u78BA\u8A8D",
  "source.skills": "\u30EC\u30D3\u30E5\u30FC\u30B9\u30AD\u30EB\u4E00\u89A7",
  "source.other": "\u305D\u306E\u4ED6",
  "source.review": "\u30EC\u30D3\u30E5\u30FC\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
  "source.fix": "\u4FEE\u6B63\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
  "summary.handOff": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u5F15\u304D\u6E21\u3059",
  "summary.accepted": "\u627F\u8A8D",
  "summary.dismissed": "\u5374\u4E0B",
  "summary.comments": "\u30B3\u30E1\u30F3\u30C8",
  "summary.undecided": "\u5224\u65AD\u524D",
  "summary.unseen": "\u78BA\u8A8D\u3057\u3066\u3044\u306A\u3044\u30D5\u30A1\u30A4\u30EB {n} \u4EF6",
  "summary.suggested": "\u63D0\u6848\u3055\u308C\u305F\u5909\u66F4\u3064\u304D {n} \u4EF6",
  "summary.undecidedJump": "\u6700\u521D\u306E\u6307\u6458\u3078\u79FB\u52D5",
  "summary.showFiles": "\u30D5\u30A1\u30A4\u30EB {n} \u4EF6\u3092\u8868\u793A",
  "summary.nextUnchecked": "\u6B21\u306E\u672A\u78BA\u8A8D\u30D5\u30A1\u30A4\u30EB",
  "panel.widthAria": "\u4E00\u89A7\u306E\u5E45",
  "panel.widthTitle": "\u30C9\u30E9\u30C3\u30B0\u3057\u3066\u5E45\u3092\u8ABF\u6574",
  "panel.seenFiles": "\u78BA\u8A8D\u3057\u305F\u30D5\u30A1\u30A4\u30EB {seen}/{total}",
  "panel.cleanOpen": "\u6307\u6458\u306E\u306A\u3044\u30D5\u30A1\u30A4\u30EB\u306E\u4E00\u89A7\u3092\u958B\u304F",
  "panel.count": "\u5224\u65AD\u524D \xB7 \u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u56DE\u7B54\u5F85\u3061 {agent} \xB7 \u5224\u65AD\u6E08\u307F {done}",
  "row.places": "\u540C\u3058\u539F\u56E0 {n} \u304B\u6240 \xB7 {files}",
  "row.verify": "\u25D0 \u4FEE\u6B63\u306E\u78BA\u8A8D\u304C\u5FC5\u8981",
  "row.answered": "\u2022 \u65B0\u3057\u3044\u56DE\u7B54",
  "row.waiting": "\u22EF \u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u56DE\u7B54\u5F85\u3061",
  "sec.done": "{n} \u4EF6\u5B8C\u4E86",
  "sec.allDone": "\u2713 {level} {n} \u4EF6\u3059\u3079\u3066\u5224\u65AD\u6E08\u307F",
  "fold.decided": "\u5224\u65AD\u6E08\u307F",
  "fold.drafts": "\u5F15\u304D\u6E21\u3057\u524D {n}",
  "fold.clean": "\u6307\u6458\u306E\u306A\u3044\u30D5\u30A1\u30A4\u30EB",
  "clean.unseen": "\u672A\u78BA\u8A8D {n}",
  "clean.allSeen": "\u3059\u3079\u3066\u78BA\u8A8D\u6E08\u307F",
  "clean.seen": "\u78BA\u8A8D\u6E08\u307F",
  "cursor.tag": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
  "cursor.basisHead": "\u6839\u62E0\uFF08diff \u304B\u3089\u306E\u5F15\u7528\u3001\u751F\u6210\u3067\u306F\u3042\u308A\u307E\u305B\u3093\uFF09",
  "cursor.detailKeys": "Esc \u9589\u3058\u308B \xB7 Tab \u306E\u3042\u3068 Enter\u3001\u307E\u305F\u306F\u5F15\u7528\u3092\u30AF\u30EA\u30C3\u30AF = \u305D\u306E\u884C",
  "cursor.quieter": "\u3053\u306E PR \u3067\u306F\u9759\u304B\u306B\u3057\u307E\u3059\u306D",
  "cursor.preparing": "\u6E96\u5099\u4E2D",
  "cursor.noCli": "claude CLI \u3092\u4F7F\u3048\u307E\u305B\u3093",
  "cursor.rulesOnly": "\u30AB\u30FC\u30BD\u30EB: \u57FA\u672C\u306E\u6848\u5185\u306E\u307F",
  "cursor.rulesOnlyTitle": "{reason}\u3002\u30AB\u30FC\u30BD\u30EB\u306F\u57FA\u672C\u306E\u6848\u5185\u3060\u3051\u3092\u3057\u307E\u3059",
  "cursor.explaining": "\u8AAC\u660E\u3092\u751F\u6210\u4E2D\u2026{what, select, none {} other { \xB7 {what}}}{n, plural, =0 {} =1 {} other {\uFF08{n} \u56DE\u76EE\uFF09}}",
  "start.finding": "\u3053\u306E\u6307\u6458\u304B\u3089\u78BA\u8A8D\u3057\u307E\u305B\u3093\u304B\uFF1F",
  "cursor.testGap": "{symbol}: \u5BFE\u5FDC\u3059\u308B\u30C6\u30B9\u30C8\u306E\u5909\u66F4\u306A\u3057",
  "cursor.testGapReason": "\u3053\u306E\u30B3\u30FC\u30C9\u3092\u5BFE\u8C61\u306B\u3057\u305F\u30C6\u30B9\u30C8\u306E\u5909\u66F4\u304C\u3042\u308B\u304B\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "start.title": "\u3053\u3053\u304B\u3089\u59CB\u3081\u307E\u305B\u3093\u304B\uFF1F",
  "start.keys": "\u30AF\u30EA\u30C3\u30AF = \u79FB\u52D5 \xB7 {n, plural, =1 {1} other {1\u2013#}} \xB7 Esc \u3082\u3046\u8868\u793A\u3057\u306A\u3044",
  "selectionMarks.title": "\u8AAC\u660E\u306E\u8868\u793A",
  "selectionMarks.label": "\u8AAC\u660E\uFF1A{mode}",
  "selectionMarks.tooltip": "\u30C9\u30E9\u30C3\u30B0\u3057\u3066\u8AAC\u660E\u3092\u53D7\u3051\u305F\u30B3\u30FC\u30C9\u306E\u8868\u793A\u65B9\u6CD5\u3092\u5909\u66F4\u3057\u307E\u3059 ({key.marks})",
  "selectionMarks.count": "\u8AAC\u660E {n} \u4EF6",
  "selectionMarks.off": "\u30AA\u30D5",
  "selectionMarks.dot": "\u70B9",
  "selectionMarks.highlight": "\u30CF\u30A4\u30E9\u30A4\u30C8",
  "selectionMarks.guide": "\u8AAC\u660E\u306E\u8868\u793A\u65B9\u6CD5\u3082\u3053\u3053\u3067\u5909\u3048\u3089\u308C\u307E\u3059\uFF08{key.marks}\uFF09\u3002",
  "selectionMarks.changed": "\u30B3\u30FC\u30C9\u5909\u66F4\u6E08\u307F",
  "help.again": "\u4F7F\u3044\u65B9\u3092\u3082\u3046\u4E00\u5EA6\u898B\u308B",
  "level.label": "\u30AB\u30FC\u30BD\u30EB\u6848\u5185",
  "level.button": "\u30AB\u30FC\u30BD\u30EB\u6848\u5185: {level}",
  "level.title": "\u30AB\u30FC\u30BD\u30EB\u6848\u5185\u306E\u30EC\u30D9\u30EB: {level} ({key.guideLevel})",
  "level.off": "\u30AA\u30D5",
  "level.quiet": "\u6700\u5C0F",
  "level.normal": "\u6A19\u6E96",
  "level.active": "\u8A73\u3057\u304F",
  "level.help.off": "\u30AB\u30FC\u30BD\u30EB\u3092\u96A0\u3057\u307E\u3059",
  "level.help.quiet": "\u6839\u62E0\u304C\u753B\u9762\u5916\u306E\u3068\u304D\u3001\u9577\u304F\u6B62\u307E\u3063\u305F\u3068\u304D\u3001\u6700\u5F8C\u3060\u3051",
  "level.help.normal": "\u6307\u6458\u3092\u958B\u3044\u305F\u3068\u304D\u3068\u5224\u65AD\u306E\u5F8C\u306B\u3082",
  "level.help.active": "\u9032\u307F\u5177\u5408\u306E\u307E\u3068\u3081\u3068\u6839\u62E0\u306E\u30CF\u30A4\u30E9\u30A4\u30C8\u307E\u3067",
  "hint.btn.accept": "{key.accept} \xB7 \u627F\u8A8D\u3057\u3066\u6B21\u306E\u6307\u6458\u3078",
  "hint.btn.dismiss": "{key.dismiss} \xB7 \u5374\u4E0B\uFF08\u7406\u7531 1/2/3\uFF09",
  "hint.btn.ask": "{key.comment} \xB7 \u30B3\u30E1\u30F3\u30C8\uFF08\u8CEA\u554F\u304B\u30E1\u30E2\uFF09",
  "hint.btn.explain": "{key.explain} \xB7 \u30B9\u30C6\u30C3\u30D7\u8AAC\u660E",
  "hint.btn.more": "{key.ask} \xB7 \u8CEA\u554F\u3084\u78BA\u8A8D\u306E\u4F9D\u983C",
  "hint.bar.send": "\u2318\u21B5 \xB7 \u30EC\u30D3\u30E5\u30FC\u5B8C\u4E86",
  "cue.levelGuide": "\u30AB\u30FC\u30BD\u30EB\u306E\u6848\u5185\u304C\u591A\u3044\u3068\u304D\u306F\u3001\u3053\u306E\u8868\u793A\u8A2D\u5B9A\u3067\u300C\u6700\u5C0F\u300D\u304B\u300C\u30AA\u30D5\u300D\u306B\u3067\u304D\u307E\u3059\uFF08{key.guideLevel}\uFF09\u3002",
  "cue.evidence": "\u6839\u62E0",
  "cue.unsure": "\u81EA\u4FE1\u304C\u306A\u3051\u308C\u3070 {key.comment} \u3067\u30B3\u30E1\u30F3\u30C8\u3057\u3066\u805E\u3044\u3066\u304F\u3060\u3055\u3044",
  "cue.lines": "\u6839\u62E0\u306E\u884C\u306F\u3053\u3053\u3067\u3059\u3002\u6B63\u3057\u3051\u308C\u3070 {key.accept}\u3001\u9055\u3048\u3070 {key.dismiss}",
  "cue.allDone": "\u3059\u3079\u3066\u5224\u65AD\u3057\u307E\u3057\u305F\u3002\u2318\u21B5 \u3067\u30EC\u30D3\u30E5\u30FC\u3092\u5B8C\u4E86\u3057\u3066\u304F\u3060\u3055\u3044",
  "cue.left": "\u6B8B\u308A {n} \u4EF6\u3067\u3059",
  "cue.filesAway": "{arrow} {n} \u30D5\u30A1\u30A4\u30EB{edge, select, top {\u4E0A} other {\u4E0B}}",
  "cue.linesAway": "{arrow} {n} \u884C",
  "cue.jump": "Enter \u3067\u79FB\u52D5",
  "cue.retryFixed": "\u3053\u3053\u3067\u518D\u8A66\u884C\u306E\u56DE\u6570\u304C\u56FA\u5B9A\u3055\u308C\u307E\u3059",
  "cue.twoLines": "\u3053\u306E 2 \u884C\u304C\u6839\u62E0\u3067\u3059",
  "cue.askC": "\u308F\u304B\u3089\u306A\u3051\u308C\u3070 {key.comment} \u3067\u805E\u3044\u3066\u304F\u3060\u3055\u3044",
  "cue.uses": "\u4F7F\u7528\u7B87\u6240 {n} \u4EF6",
  "cue.useOne": "\u4F7F\u7528\u7B87\u6240 {n} \u4EF6\u306E\u3046\u3061\u306E1\u3064",
  "cue.flagged": "\u3053\u306E\u7BC4\u56F2\u304C\u6307\u6458\u306E\u5BFE\u8C61",
  "color.title": "\u30AB\u30FC\u30BD\u30EB\u306E\u8272",
  "color.purple": "\u7D2B",
  "color.blue": "\u9752",
  "color.teal": "\u30C6\u30A3\u30FC\u30EB",
  "color.green": "\u7DD1",
  "color.amber": "\u7425\u73C0",
  "color.orange": "\u30AA\u30EC\u30F3\u30B8",
  "color.pink": "\u30D4\u30F3\u30AF",
  "color.accent": "\u30C6\u30FC\u30DE\u306E\u30A2\u30AF\u30BB\u30F3\u30C8",
  "cue.usesDef": "\u4F7F\u7528\u7B87\u6240 {n} \u4EF6 \xB7 \u5B9A\u7FA9\u3078",
  "cue.value": "\u5909\u66F4\u524D {was} \u2192 \u5909\u66F4\u5F8C {now}",
  "cue.keyValue": "{key}: \u5909\u66F4\u524D {was} \u2192 \u5909\u66F4\u5F8C {now}",
  "cue.findingHere": "\u3053\u306E\u884C\u306E\u6307\u6458: {title}",
  "cue.ref": "\u8A00\u53CA\u7B87\u6240: {place}",
  "select.explanation": "\u9078\u629E\u7BC4\u56F2\u306E\u8AAC\u660E",
  "select.reading": "\u8AAD\u307F\u53D6\u308A\u4E2D\u2026",
  "select.explainAgain": "\u3082\u3046\u4E00\u5EA6\u8AAC\u660E",
  "select.retry": "\u518D\u8A66\u884C",
  "select.trace": "\u306A\u305C\u3053\u3053\u306B\u3042\u308B\uFF1F",
  "select.noHistory": "\u5C65\u6B74\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3067\u3057\u305F",
  "select.askAgent": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u8CEA\u554F",
  "select.noAnswer": "\u8AAC\u660E\u3092\u53D6\u5F97\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "select.partial": "\u9078\u629E\u7BC4\u56F2\u306E\u4E00\u90E8\u306E\u307F\u3092\u8AAD\u307F\u53D6\u308A\u307E\u3057\u305F\u3002",
  "select.accepted": "\u627F\u8A8D",
  "select.dismissed": "\u5374\u4E0B",
  "select.ask": "\u9078\u629E\u3057\u305F\u30B3\u30FC\u30C9\u3067\u8CEA\u554F",
  "select.askTitle": "\u9078\u629E\u3057\u305F\u30C6\u30AD\u30B9\u30C8\u3092\u5F15\u7528\u3057\u3066\u8CEA\u554F\u3092\u958B\u304D\u307E\u3059 ({key.ask})",
  "tut.1": "\u5224\u65AD\u3059\u308B\u6307\u6458\u306F {n} \u4EF6\u3067\u3059\u3002\u91CD\u8981\u306A\u3082\u306E\u304B\u3089\u9806\u306B\u898B\u305B\u307E\u3059 {step} \xB7 Esc \u3067\u30B9\u30AD\u30C3\u30D7",
  "tut.drag": "\u6C17\u306B\u306A\u308B\u30B3\u30FC\u30C9\u3092\u3053\u306E\u3088\u3046\u306B\u30C9\u30E9\u30C3\u30B0\u3057\u3066\u307F\u3066\u304F\u3060\u3055\u3044\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3059\u3050\u306B\u8AAC\u660E\u3057\u307E\u3059 {step} \xB7 Esc \u3067\u30B9\u30AD\u30C3\u30D7",
  "tut.ask": "\u3082\u3063\u3068\u77E5\u308A\u305F\u3044\u3068\u304D\u306F {key.ask} \u304B\u30B3\u30FC\u30C9\u306E\u6A2A\u306E\u300C?\u300D\u30A2\u30A4\u30B3\u30F3\u3092\u62BC\u3057\u3066\u3001\u3053\u306E\u30B3\u30FC\u30C9\u306B\u3064\u3044\u3066\u8CEA\u554F\u3067\u304D\u307E\u3059 {step}",
  "tut.question": "\u3053\u306E\u30B3\u30FC\u30C9\u306F\u306A\u305C\u5FC5\u8981\u3067\u3059\u304B\uFF1F",
  "tut.example": "\u8CEA\u554F\u306E\u4F8B\u3092\u5165\u308C\u3066\u304A\u304D\u307E\u3057\u305F\u3002\u9001\u308B\u3068\u3053\u3053\u306B\u56DE\u7B54\u304C\u5C4A\u304D\u307E\u3059\u3002\u7DF4\u7FD2\u3060\u3051\u306A\u3089 Esc \u3067\u9589\u3058\u3066\u304F\u3060\u3055\u3044 {step}",
  "tut.own": "\u9001\u308B\u3068\u3053\u3053\u306B\u56DE\u7B54\u304C\u5C4A\u304D\u307E\u3059 {step}",
  "tut.2": "\u6307\u6458\u306F\u3053\u306E\u884C\u306B\u3064\u3044\u3066\u306E\u4E3B\u5F35\u3067\u3059\u3002\u30B3\u30FC\u30C9\u3092\u898B\u3066\u6B63\u3057\u3044\u304B\u5224\u65AD\u3057\u3066\u304F\u3060\u3055\u3044 {step}",
  "tut.3": "\u6B63\u3057\u3051\u308C\u3070 {key.accept} \u3067\u627F\u8A8D\u3001\u9055\u3048\u3070 {key.dismiss} \u3067\u5374\u4E0B\u3002\u3044\u307E\u4E00\u3064\u62BC\u3057\u3066\u307F\u3066\u304F\u3060\u3055\u3044 {step}",
  "tut.4": "\u6B21\u306E\u6307\u6458\u306B\u9032\u307F\u307E\u3057\u305F\u3002\u62BC\u3057\u9593\u9055\u3048\u305F\u3089 {key.undo} \u3067\u5143\u306B\u623B\u305B\u307E\u3059 {step}",
  "tut.comment": "\u81EA\u4FE1\u304C\u306A\u3051\u308C\u3070 {key.comment} \u3067\u30B3\u30E1\u30F3\u30C8\u3092\u3002\u300C\u6295\u7A3F\u3057\u3066\u5F15\u304D\u6E21\u3057\u300D\u3092\u62BC\u3059\u3068\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u7B54\u3048\u308B\u307E\u3067\u6307\u6458\u306B\u300C\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u56DE\u7B54\u5F85\u3061\u300D\u3068\u8868\u793A\u3055\u308C\u307E\u3059 {step}",
  "tut.focus": "\u4ECA\u898B\u308B\u3068\u3053\u308D\u3060\u3051\u3092\u660E\u308B\u304F\u8868\u793A\u3057\u305F\u3044\u3068\u304D\u306F\u3001{key.focusView} \u3092\u62BC\u3059\u304B\u3001\u3053\u306E\u8868\u793A\u8A2D\u5B9A\u3067\u30AA\u30F3\u306B\u3057\u307E\u3059\u3002\u3082\u3046\u4E00\u5EA6 {key.focusView} \u3092\u62BC\u3059\u3068\u30AA\u30D5\u306B\u306A\u308A\u307E\u3059 {step}",
  "tut.5": "\u3059\u3079\u3066\u5224\u65AD\u3057\u305F\u3089\u3001\u3053\u3053\u3067\u30EC\u30D3\u30E5\u30FC\u3092\u5B8C\u4E86\u3057\u307E\u3059\u3002\u4F7F\u3044\u65B9\u306F {key.guide} \u3067\u3082\u3046\u4E00\u5EA6\u898B\u3089\u308C\u307E\u3059 {step}",
  "tut.pr.files": "\u5909\u66F4\u3055\u308C\u305F\u30D5\u30A1\u30A4\u30EB\u3067\u3059\u3002{key.nextFile}/{key.previousFile} \u3067\u79FB\u52D5\u3057\u3001{key.viewed} \u304B\u300C\u78BA\u8A8D\u6E08\u307F\u300D\u3067 GitHub \u306B\u78BA\u8A8D\u6E08\u307F\u3092\u4ED8\u3051\u307E\u3059 {step} \xB7 Esc \u3067\u30B9\u30AD\u30C3\u30D7",
  "tut.pr.plus": "\u884C\u756A\u53F7\u306B\u30AB\u30FC\u30BD\u30EB\u3092\u7F6E\u304F\u3068 + \u304C\u51FA\u307E\u3059\u3002\u62BC\u3059\u304B\u8907\u6570\u884C\u3092\u30C9\u30E9\u30C3\u30B0\u3057\u3066\u30B3\u30E1\u30F3\u30C8\u3057\u307E\u3059 {step}",
  "tut.pr.threads": "PR \u306E\u30B3\u30E1\u30F3\u30C8\u3001\u30EC\u30D3\u30E5\u30FC\u3001\u30B9\u30EC\u30C3\u30C9\u304C\u307E\u3068\u307E\u3063\u3066\u3044\u307E\u3059\u3002\u30B9\u30EC\u30C3\u30C9\u306E\u4F4D\u7F6E\u3092\u62BC\u3059\u3068\u30B3\u30FC\u30C9\u3067\u78BA\u8A8D\u3067\u304D\u3001\u305D\u3053\u3067\u8FD4\u4FE1\u3084\u89E3\u6C7A\u304C\u3067\u304D\u307E\u3059 {step}",
  "tut.pr.submit": "\u65B0\u3057\u3044\u30B3\u30E1\u30F3\u30C8\u306F\u4FDD\u7559\u4E2D\u3068\u3057\u3066\u305F\u307E\u308A\u3001\u3053\u3053\u3067\u4E00\u3064\u306E\u30EC\u30D3\u30E5\u30FC\u3068\u3057\u3066\u63D0\u51FA\u3057\u307E\u3059\u3002\u30B3\u30E1\u30F3\u30C8\u30FB\u627F\u8A8D\u30FB\u5909\u66F4\u4F9D\u983C\u304B\u3089\u9078\u3073\u307E\u3059 {step}",
  "tut.pr.agent": "\u3053\u306E PR \u7528\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30BB\u30C3\u30B7\u30E7\u30F3\u3092\u958B\u304D\u3001\u8CEA\u554F\u3057\u305F\u308A\u76F4\u3055\u305B\u305F\u308A\u3057\u307E\u3059 {step}",
  "tut.pr.open": "\u5225\u306E PR \u306F \u2318\u2325G \u3067\u958B\u304D\u307E\u3059\u3002\u4F7F\u3044\u65B9\u306F {key.guide} \u3067\u3082\u3046\u4E00\u5EA6\u898B\u3089\u308C\u307E\u3059 {step}",
  "fix.fixed": "\u65B0\u3057\u3044\u4FEE\u6B63",
  "fix.ok": "\u4FEE\u6B63\u3092\u78BA\u8A8D",
  "fix.reopen": "\u518D\u4FEE\u6B63\u3092\u4F9D\u983C",
  "fix.okDone": "\u4FEE\u6B63\u78BA\u8A8D\u6E08\u307F",
  "fix.reopenedDone": "\u518D\u4FEE\u6B63\u3092\u4F9D\u983C\u6E08\u307F",
  "fix.say": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u4FEE\u6B63\u3092\u898B\u3066\u3001\u78BA\u8A8D\u3059\u308B\u304B\u518D\u4FEE\u6B63\u3092\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "fix.noChange": "\u5909\u66F4\u306A\u3057: {reason}",
  "fix.sayNoChange": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u4F55\u3082\u5909\u66F4\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u540C\u610F\u3059\u308B\u306A\u3089\u78BA\u8A8D\u3057\u3001\u9055\u3046\u306A\u3089\u4FEE\u6B63\u3092\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "fix.okToast": "\u4FEE\u6B63\u3092\u78BA\u8A8D\u3057\u307E\u3057\u305F\u3002",
  "fix.reopenToast": "\u6B21\u306E\u5F15\u304D\u6E21\u3057\u3067\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u623B\u3057\u307E\u3059\u3002",
  "delta.since": "\u524D\u56DE\u898B\u305F\u5F8C\u306E\u5909\u66F4",
  "delta.fixed": "\u65B0\u3057\u3044\u4FEE\u6B63 {n}",
  "delta.answered": "\u65B0\u3057\u3044\u56DE\u7B54 {n}",
  "delta.outside": "\u6307\u6458\u5916\u306E\u5909\u66F4 {n} \u884C",
  "delta.next": "\u6B21\u306E\u65B0\u7740 ({n})",
  "delta.clear": "\u3059\u3079\u3066\u78BA\u8A8D\u6E08\u307F\u306B\u3059\u308B",
  "delta.outsideAt": "\u6307\u6458\u5916\u306E\u5909\u66F4 \xB7 {path}:{line} (+{adds} \u2212{dels})",
  "delta.outsideCut": "\u6307\u6458\u5916\u306E\u5909\u66F4 \xB7 {path}:{line} \xB7 \u5927\u304D\u3059\u304E\u3066\u3053\u3053\u306B\u306F\u8868\u793A\u3067\u304D\u307E\u305B\u3093",
  "checks.pass": "\u30C1\u30A7\u30C3\u30AF\u6210\u529F",
  "checks.skipped": "\u30C1\u30A7\u30C3\u30AF\u306F\u30B9\u30AD\u30C3\u30D7",
  "checks.fail": "\u30C1\u30A7\u30C3\u30AF {n} \u4EF6\u5931\u6557",
  "checks.pending": "\u30C1\u30A7\u30C3\u30AF\u5B9F\u884C\u4E2D",
  "checks.aria": "\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u306E\u30C1\u30A7\u30C3\u30AF",
  "checks.agent": "\u4FEE\u6B63\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u5B9F\u884C \xB7 {time}",
  "checks.agentEarlier": "\u4FEE\u6B63\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u4EE5\u524D\u306E\u30B3\u30DF\u30C3\u30C8\u3067\u5B9F\u884C \xB7 {time}",
  "checks.earlier": "\u4EE5\u524D\u306E\u30B3\u30DF\u30C3\u30C8\u306E\u30C1\u30A7\u30C3\u30AF",
  "checks.github": "GitHub \xB7 {head} \u306E PR",
  "checks.noGh": "gh \u304C\u898B\u3064\u304B\u3089\u306A\u3044\u305F\u3081 GitHub \u306E\u30C1\u30A7\u30C3\u30AF\u306F\u8868\u793A\u3067\u304D\u307E\u305B\u3093\u3002",
  "checks.st.pass": "\u6210\u529F",
  "checks.st.fail": "\u5931\u6557",
  "checks.st.pending": "\u5B9F\u884C\u4E2D",
  "checks.st.skipped": "\u30B9\u30AD\u30C3\u30D7",
  "bulk.desc": "\u307E\u3068\u3081\u3066\u5224\u65AD\u3057\u3066\u3088\u3044\u6307\u6458",
  "bulk.descInfo": "\u4FEE\u6B63\u3057\u306A\u304F\u3066\u3088\u3044\u6307\u6458",
  "bulk.accept": "{n} \u4EF6\u3059\u3079\u3066\u627F\u8A8D",
  "bulk.dismiss": "{n} \u4EF6\u3059\u3079\u3066\u5374\u4E0B\u2026",
  "section.fix": "\u76F4\u3059\u3079\u304D\u3082\u306E",
  "section.decide": "\u5224\u65AD\u304C\u5FC5\u8981\u306A\u3082\u306E",
  "section.note": "\u53C2\u8003",
  "section.together": "\u53EF\u80FD\u6027\u3060\u3051\u306E\u6307\u6458",
  "section.outside": "\u5909\u66F4\u7BC4\u56F2\u5916\u3067\u898B\u305F\u3082\u306E",
  "outside.desc": "\u5224\u65AD\u306F\u4E0D\u8981\u3067\u3059",
  "part.background": "\u80CC\u666F",
  "part.what": "\u4F55\u304C\u8D77\u304D\u308B\u304B",
  "part.result": "\u7D50\u679C",
  "part.fix": "\u76F4\u3059\u306B\u306F",
  "part.edit": "\u63D0\u6848\u7DE8\u96C6 \xB7 {place}",
  "basis.rule": "\u30EB\u30FC\u30EB",
  "basis.requirement": "\u8981\u4EF6",
  "basis.scenario": "\u30B7\u30CA\u30EA\u30AA",
  "basis.open": "\u30AC\u30A4\u30C9\u3092\u958B\u304F",
  "conf.plausible": "\u672A\u691C\u8A3C",
  "conf.plausibleTitle": "\u30EC\u30D3\u30E5\u30A2\u30FC\u304C\u691C\u8A3C\u3057\u3066\u3044\u306A\u3044\u6307\u6458\u3067\u3059",
  "agreed.badge": "{who}\u3082\u6307\u6458",
  "agreed.title": "{who}\u3082\u6307\u6458\u3057\u307E\u3057\u305F",
  "row.revisit": "\u5224\u65AD\u3057\u76F4\u3059",
  "revisit.line": "\u4EE5\u524D\u306E\u5224\u65AD: {decision}\uFF08{commit}\uFF09\u3002\u305D\u306E\u5F8C\u3053\u306E\u7B87\u6240\u304C\u5909\u308F\u308A\u307E\u3057\u305F\u3002",
  "revisit.similarHead": "\u4EE5\u524D\u306E\u5224\u65AD",
  "revisit.similar": "\u4F3C\u305F\u6307\u6458\u3092\u3053\u3053\u3067\u5224\u65AD\u6E08\u307F\u3067\u3059: \u300C{title}\u300D \u2014 {decision}\u3002\u5225\u306E\u554F\u984C\u304B\u3082\u3057\u308C\u307E\u305B\u3093\u3002",
  "revisit.dismissed": "\u5374\u4E0B\uFF08{reason}\uFF09",
  "revisit.chose": "\u300C{choice}\u300D\u3092\u9078\u629E",
  "decide.say": "\u4E00\u3064\u9078\u3093\u3067\u304F\u3060\u3055\u3044",
  "status.chosen": "\u2713 \u9078\u629E: {choice}",
  "toast.chosen": "\u9078\u629E: {choice} \xB7 {key.undo} \u3067\u5143\u306B\u623B\u3059",
  "fix.serves": "\u2192 {title}",
  "fix.reason": "\u6307\u6458\u3068\u7121\u95A2\u4FC2\u306A\u5909\u66F4: {reason}",
  "fix.unexplained": "\u8AAC\u660E\u306E\u306A\u3044\u5909\u66F4",
  "cue.looseFix": "\u3069\u306E\u6307\u6458\u306B\u3082\u3064\u306A\u304C\u3089\u306A\u3044\u5909\u66F4\u3067\u3059",
  "head.whatItDoes": "\u3053\u306E\u5909\u66F4\u304C\u3059\u308B\u3053\u3068",
  "head.verdict": "\u5224\u5B9A",
  "head.notChecked": "\u78BA\u8A8D\u3067\u304D\u306A\u304B\u3063\u305F\u3053\u3068",
  "head.aria": "\u30EC\u30D3\u30E5\u30FC\u306E\u8981\u7D04",
  "welcome.title": "\u4F55\u304B\u3089\u30EC\u30D3\u30E5\u30FC\u3057\u307E\u3059\u304B\uFF1F",
  "welcome.desc": "GitHub \u306E PR \u3092\u958B\u304F\u304B\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u5909\u66F4\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u4F9D\u983C\u3057\u307E\u3059\u3002",
  "welcome.github": "GitHub PR \u3092\u898B\u308B",
  "welcome.ghDesc": "Verdict \u3067\u3059\u3050\u306B\u958B\u3051\u307E\u3059\u3002",
  "welcome.agent": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u30EC\u30D3\u30E5\u30FC\u3092\u4F9D\u983C",
  "welcome.agentDesc": "\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u306E\u5909\u66F4\u3092\u30EC\u30D3\u30E5\u30FC\u3057\u3001\u7D50\u679C\u3092\u3053\u3053\u3067\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002",
  "welcome.checking": "\u78BA\u8A8D\u4E2D\u2026",
  "welcome.ghReady": "GitHub CLI \u306B\u30ED\u30B0\u30A4\u30F3\u6E08\u307F",
  "welcome.recheck": "\u518D\u78BA\u8A8D",
  "welcome.ghAuth": "gh \u304C GitHub \u306B\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u30BF\u30FC\u30DF\u30CA\u30EB\u3067 gh auth login \u3092\u5B9F\u884C\u3057\u3066\u304B\u3089\u300C{recheck}\u300D\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "welcome.ghMissing": "GitHub CLI (gh) \u304C\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u30BF\u30FC\u30DF\u30CA\u30EB\u3067 brew install gh \u3092\u5B9F\u884C\u3057\u3066\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3057\u3001gh auth login \u3092\u5B9F\u884C\u3057\u3066\u304B\u3089\u300C{recheck}\u300D\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "welcome.prInput": "PR \u306E URL \u307E\u305F\u306F\u756A\u53F7",
  "welcome.open": "\u958B\u304F",
  "welcome.start": "{agent} \u3067\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u59CB",
  "welcome.target": "\u30D6\u30E9\u30F3\u30C1 {branch} \xB7 \u5909\u66F4\u30D5\u30A1\u30A4\u30EB {count} \u4EF6",
  "welcome.noGit": "\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306F Git \u30EA\u30DD\u30B8\u30C8\u30EA\u306E\u5916\u306B\u3042\u308A\u307E\u3059\u3002",
  "welcome.noChanges": "\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u306B\u306F\u30EC\u30D3\u30E5\u30FC\u3059\u308B\u5909\u66F4\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "welcome.working": "\u30EC\u30D3\u30E5\u30FC\u4E2D\u2026",
  "welcome.openReview": "\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304F",
  "welcome.keys": "\u30EC\u30D3\u30E5\u30FC\u306E\u30B7\u30E7\u30FC\u30C8\u30AB\u30C3\u30C8",
  "welcome.reopen": "\u518D\u8868\u793A\u3059\u308B\u306B\u306F\u30B3\u30DE\u30F3\u30C9\u30D1\u30EC\u30C3\u30C8\u3067 {command} \u3092\u5B9F\u884C",
  "welcome.docs": "\u8A73\u3057\u3044\u4F7F\u3044\u65B9",
  "gh.err.noGh": "GitHub CLI (gh) \u304C\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB (brew install gh) \u3057\u3066\u304B\u3089 gh auth login \u3092\u5B9F\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.err.auth": "gh \u304C GitHub \u306B\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u30BF\u30FC\u30DF\u30CA\u30EB\u3067 gh auth login \u3092\u5B9F\u884C\u3057\u3066\u304B\u3089\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.err.sso": "\u7D44\u7E54\u306E SAML SSO \u304C gh \u306E\u30C8\u30FC\u30AF\u30F3\u3092\u30D6\u30ED\u30C3\u30AF\u3057\u3066\u3044\u307E\u3059\u3002\u7D44\u7E54\u306B\u5BFE\u3057\u3066\u627F\u8A8D\u3057\u3066\u304B\u3089\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044: {url}",
  "gh.err.forbidden": "GitHub \u304C\u62D2\u5426\u3057\u307E\u3057\u305F: {detail}",
  "gh.err.notFound": "GitHub \u306B\u898B\u3064\u304B\u3089\u306A\u3044\u304B\u3001gh \u306E\u30A2\u30AB\u30A6\u30F3\u30C8\u304B\u3089\u898B\u3048\u307E\u305B\u3093: {detail}",
  "gh.err.rateLimited": "GitHub \u306E\u30EC\u30FC\u30C8\u5236\u9650\u306B\u9054\u3057\u307E\u3057\u305F\u3002{at} \u4EE5\u964D\u306B\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.err.network": "GitHub \u306B\u63A5\u7D9A\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F: {detail}",
  "gh.err.invalid": "GitHub \u304C\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u62D2\u5426\u3057\u307E\u3057\u305F: {detail}",
  "gh.err.graphql": "GitHub \u30A8\u30E9\u30FC: {detail}",
  "gh.err.stale": "PR \u306B\u65B0\u3057\u3044\u30B3\u30DF\u30C3\u30C8\u304C\u3042\u308A\u307E\u3059 (head {detail})\u3002\u66F8\u304D\u8FBC\u3080\u524D\u306B\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u5165\u529B\u3057\u305F\u6587\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "gh.err.localAhead": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306E diff \u306F PR \u306E head \u3068\u9055\u3044\u307E\u3059 ({detail})\u3002\u66F4\u65B0\u3059\u308B\u3068 PR \u306E head \u3067\u7D9A\u3051\u3089\u308C\u307E\u3059 (\u81EA\u5206\u306E\u30B3\u30DF\u30C3\u30C8\u304C\u3042\u308C\u3070\u5148\u306B\u30D7\u30C3\u30B7\u30E5)\u3002\u5165\u529B\u3057\u305F\u6587\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "gh.err.unknownOutcome": "GitHub \u306B\u5C4A\u3044\u305F\u304B\u4E0D\u660E\u3067\u3059 ({detail})\u3002\u518D\u9001\u3059\u308B\u524D\u306B\u66F4\u65B0\u3057\u3066\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u5165\u529B\u3057\u305F\u6587\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "gh.err.changed": "\u3053\u3053\u306B\u8868\u793A\u3055\u308C\u305F\u5F8C\u306B GitHub \u5074\u3067\u5909\u66F4\u3055\u308C\u305F\u305F\u3081\u3001\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u6700\u65B0\u306E\u72B6\u614B\u3092\u8868\u793A\u3057\u3066\u3044\u307E\u3059\u3002\u78BA\u8A8D\u3057\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002\u5165\u529B\u3057\u305F\u6587\u7AE0\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "gh.err.busy": "\u524D\u306E\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u307E\u3060\u9001\u4FE1\u4E2D\u3067\u3059\u3002",
  "gh.err.noPr": "\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u306B\u306F GitHub \u306E PR \u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "gh.err.whichPr": "\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u304C\u3069\u306E PR \u306E\u3082\u306E\u304B\u5224\u65AD\u3067\u304D\u307E\u305B\u3093: {detail}\u3002{gone, select, none {} other {\u9078\u3093\u3067\u3044\u305F {gone} \u306F\u3001\u3082\u3046\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u306E PR \u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002}}{full, select, none {} other {{full} \u306B\u306F\u3053\u306E\u540D\u524D\u306E\u30D6\u30E9\u30F3\u30C1\u304B\u3089\u306E\u30AA\u30FC\u30D7\u30F3\u306A PR \u304C\u591A\u3059\u304E\u3066\u3001\u3059\u3079\u3066\u306F\u8AAD\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002}}{shown, plural, =0 {} other {\u6700\u521D\u306E # \u4EF6\u3092\u8868\u793A\u3057\u3066\u3044\u307E\u3059\u3002}}1 \u3064\u9078\u3076\u304B\u3001URL \u3067\u958B\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.err.account": "gh \u306F\u3053\u306E PR \u3092\u8AAD\u3093\u3060\u30A2\u30AB\u30A6\u30F3\u30C8\u3067\u306F\u306A\u304F {detail} \u3092\u4F7F\u3063\u3066\u3044\u308B\u305F\u3081\u3001\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u66F8\u3044\u305F\u30C6\u30AD\u30B9\u30C8\u306F\u4EE5\u524D\u306E\u30A2\u30AB\u30A6\u30F3\u30C8\u306E\u3082\u306E\u3068\u3057\u3066\u6B8B\u308A\u3001gh \u304C\u305D\u306E\u30A2\u30AB\u30A6\u30F3\u30C8\u306B\u623B\u308B\u3068\u3053\u3053\u306B\u518D\u3073\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "gh.err.oldDraft": "\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306F\u53E4\u3044\u30B3\u30DF\u30C3\u30C8({detail})\u3067\u59CB\u307E\u3063\u3066\u304A\u308A\u3001\u305D\u306E\u30B3\u30E1\u30F3\u30C8\u306F\u305D\u306E\u30B3\u30DF\u30C3\u30C8\u306E\u884C\u306B\u4ED8\u3044\u3066\u3044\u308B\u305F\u3081\u3001\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30EC\u30D3\u30E5\u30FC\u3092\u9001\u4FE1 \u2192 \u7834\u68C4\u3067\u524A\u9664\u3059\u308B\u304B GitHub \u3067\u9001\u4FE1\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u8A66\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u66F8\u3044\u305F\u30C6\u30AD\u30B9\u30C8\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "gh.err.draftCommit": "\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u304C\u3069\u306E\u30B3\u30DF\u30C3\u30C8\u306E\u3082\u306E\u304B GitHub \u304C\u793A\u3055\u306A\u3044\u305F\u3081\u3001\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30EC\u30D3\u30E5\u30FC\u3092\u9001\u4FE1 \u2192 \u7834\u68C4\u3067\u524A\u9664\u3059\u308B\u304B GitHub \u3067\u9001\u4FE1\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u8A66\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u66F8\u3044\u305F\u30C6\u30AD\u30B9\u30C8\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "gh.err.draftLarge": "\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306E\u30B3\u30E1\u30F3\u30C8\u304C {detail} \u4EF6\u3042\u308A\u3001Verdict \u304C\u4E00\u5EA6\u306B\u78BA\u8A8D\u3067\u304D\u308B\u6570\u3092\u8D85\u3048\u308B\u305F\u3081\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002GitHub \u3067\u9001\u4FE1\u307E\u305F\u306F\u7834\u68C4\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u66F8\u3044\u305F\u30C6\u30AD\u30B9\u30C8\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "gh.err.mergeChanged": "\u8868\u793A\u3057\u305F\u5F8C\u306B GitHub \u3067\u30DE\u30FC\u30B8\u6761\u4EF6\u304C\u5909\u308F\u3063\u305F\u305F\u3081\u3001\u30DE\u30FC\u30B8\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u66F4\u65B0\u3057\u3066\u78BA\u8A8D\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "gh.err.mergePolicy": "{detail} \u306E\u30DE\u30FC\u30B8\u30EB\u30FC\u30EB\u3092\u8AAD\u307F\u53D6\u308C\u306A\u3044\u305F\u3081\u3001\u30DE\u30FC\u30B8\u65B9\u6CD5\u3092\u8868\u793A\u3057\u307E\u305B\u3093\u3002",
  "gh.err.mergeBypass": "\u3053\u306E\u30A2\u30AB\u30A6\u30F3\u30C8\u306F{detail}\u306E\u30EB\u30FC\u30EB\u3092\u30D0\u30A4\u30D1\u30B9\u3067\u304D\u308B\u305F\u3081\u3001\u3053\u3053\u304B\u3089\u30DE\u30FC\u30B8\u3059\u308B\u3068\u901A\u77E5\u306A\u3057\u306B\u30EB\u30FC\u30EB\u3092\u98DB\u3070\u3059\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002GitHub\u3067\u30DE\u30FC\u30B8\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.badUrl": "\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002PR \u306E URL\u3001owner/repo#123\u3001owner/repo 123\u3001\u307E\u305F\u306F 123 \u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.noRepo": "\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3067 gh \u304C GitHub \u30EA\u30DD\u30B8\u30C8\u30EA\u3092\u898B\u3064\u3051\u3089\u308C\u307E\u305B\u3093\u3002owner/repo#123 \u3068\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "file.renamedFrom": "{path} \u304B\u3089\u79FB\u52D5",
  "moved.to": "\u79FB\u52D5\u5148: {place}",
  "moved.from": "\u79FB\u52D5\u5143: {place}",
  "moved.toFile": "\u5225\u306E\u30D5\u30A1\u30A4\u30EB\u3078\u79FB\u52D5",
  "moved.fromFile": "\u5225\u306E\u30D5\u30A1\u30A4\u30EB\u304B\u3089\u79FB\u52D5",
  "moved.toHere": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u5225\u306E\u5834\u6240\u3078\u79FB\u52D5",
  "moved.fromHere": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u5225\u306E\u5834\u6240\u304B\u3089\u79FB\u52D5",
  "moved.changed": "{n} \u884C\u4E2D {changed} \u884C\u306E\u307F\u5909\u66F4",
  "moved.same": "\u5909\u66F4\u884C\u306A\u3057",
  "moved.short": "{changed}/{n} \u884C\u5909\u66F4",
  "moved.seeNew": "\u79FB\u52D5\u5148\u3092\u8868\u793A",
  "moved.seeOld": "\u79FB\u52D5\u5143\u3092\u8868\u793A",
  "screens.button": "\u753B\u9762 {n}",
  "screens.title": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u304C\u5909\u3048\u308B\u753B\u9762\u306E\u524D\u5F8C\u306E\u753B\u50CF",
  "screens.views": "\u6BD4\u8F03\u65B9\u6CD5",
  "screens.view.side": "\u4E26\u3079\u3066\u8868\u793A",
  "screens.view.swipe": "\u30B9\u30EF\u30A4\u30D7",
  "screens.view.changes": "\u5909\u66F4\u7B87\u6240",
  "screens.before": "\u5909\u66F4\u524D",
  "screens.after": "\u5909\u66F4\u5F8C",
  "screens.added": "\u65B0\u3057\u3044\u753B\u50CF\u306E\u305F\u3081\u3001\u5909\u66F4\u524D\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "screens.deleted": "\u524A\u9664\u3055\u308C\u305F\u753B\u50CF\u306E\u305F\u3081\u3001\u5909\u66F4\u5F8C\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "screens.areas": "\u5909\u66F4\u7B87\u6240 {n}",
  "screens.same": "\u898B\u305F\u76EE\u306E\u9055\u3044\u306F\u3042\u308A\u307E\u305B\u3093",
  "screens.same.frames": "\u6700\u521D\u306E\u30D5\u30EC\u30FC\u30E0\u306E\u307F\u6BD4\u8F03\uFF1A\u540C\u3058",
  "screens.same.colours": "\u308F\u305A\u304B\u306A\u8272\u306E\u9055\u3044\u3092\u9664\u304D\u540C\u3058",
  "screens.same.both": "\u6700\u521D\u306E\u30D5\u30EC\u30FC\u30E0\u306E\u307F\u6BD4\u8F03\uFF1A\u308F\u305A\u304B\u306A\u8272\u306E\u9055\u3044\u3092\u9664\u304D\u540C\u3058",
  "screens.uncompared": "\u753B\u50CF\u3092\u6BD4\u8F03\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
  "screens.split": "\u5909\u66F4\u524D\u3068\u5909\u66F4\u5F8C\u306E\u5883\u754C",
  "screens.previous": "\u524D\u306E\u753B\u50CF",
  "screens.next": "\u6B21\u306E\u753B\u50CF",
  "screens.reading": "\u753B\u50CF\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "screens.failed": "\u753B\u50CF\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "screens.never": "\u3053\u306E\u753B\u50CF\u306F\u3053\u3053\u306B\u8868\u793A\u3067\u304D\u307E\u305B\u3093\u30025 MiB\u30015,000 \u4E07\u30D4\u30AF\u30BB\u30EB\u307E\u3067\u306E PNG\u3001JPEG\u3001GIF\u3001WebP \u3092\u8868\u793A\u3057\u307E\u3059\u3002",
  "make.button": "\u5909\u66F4\u524D\u5F8C\u306E\u753B\u50CF\u3092\u4F5C\u6210",
  "make.title": "\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u306E Storybook \u3067\u4F5C\u308B\u5909\u66F4\u524D\u5F8C\u306E\u753B\u50CF",
  "make.making": "\u753B\u50CF\u3092\u4F5C\u6210\u4E2D\u2026",
  "make.note": "\u3053\u306E PR \u306E\u30B3\u30FC\u30C9\u3092\u3053\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u3067\u5B9F\u884C\u3057\u307E\u3059\u3002\u4E00\u6642\u30D5\u30A9\u30EB\u30C0\u30FC\u3067\u3001\u5909\u66F4\u524D\u3068\u5909\u66F4\u5F8C\u306E\u30D1\u30C3\u30B1\u30FC\u30B8\u3092\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3057\u3001Storybook \u3092\u30D3\u30EB\u30C9\u3057\u307E\u3059\u3002\u6570\u5206\u304B\u304B\u308A\u307E\u3059\u304C\u3001\u30EC\u30D3\u30E5\u30FC\u306F\u7D9A\u3051\u3089\u308C\u307E\u3059\u3002",
  "make.reach.mac": "\u30B5\u30F3\u30C9\u30DC\u30C3\u30AF\u30B9\u306B\u3088\u308A\u3001\u30B3\u30FC\u30C9\u306F\u307B\u304B\u306E\u30D5\u30A1\u30A4\u30EB\u3001\u30B5\u30A4\u30F3\u30A4\u30F3\u60C5\u5831\u3001\u307B\u304B\u306E\u30D7\u30ED\u30B0\u30E9\u30E0\u306B\u89E6\u308C\u3089\u308C\u307E\u305B\u3093\u3002\u30D1\u30C3\u30B1\u30FC\u30B8\u306E\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u4E2D\u306F\u30A4\u30F3\u30BF\u30FC\u30CD\u30C3\u30C8\u3068\u30ED\u30FC\u30AB\u30EB\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\u306B\u5C4A\u304D\u3001PR \u306E\u30BD\u30FC\u30B9\u30B3\u30FC\u30C9\u3084\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u304B\u3089\u30B3\u30D4\u30FC\u3057\u305F\u30D1\u30C3\u30B1\u30FC\u30B8\u3092\u5916\u90E8\u306B\u9001\u308B\u3053\u3068\u3082\u3067\u304D\u307E\u3059\u3002\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u30B9\u30AF\u30EA\u30D7\u30C8\u306F\u3001\u305D\u308C\u306A\u3057\u3067\u30D3\u30EB\u30C9\u304C\u5931\u6557\u3057\u305F\u5834\u5408\u3060\u3051\u5B9F\u884C\u3057\u307E\u3059\u3002\u7D42\u4E86\u5F8C\u3082\u30D7\u30ED\u30BB\u30B9\u304C\u30B5\u30F3\u30C9\u30DC\u30C3\u30AF\u30B9\u5185\u306B\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\u306A\u3057\u3067\u6B8B\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002",
  "make.reach.linux": "\u30B5\u30F3\u30C9\u30DC\u30C3\u30AF\u30B9\u306B\u3088\u308A\u3001\u30B3\u30FC\u30C9\u306F\u307B\u304B\u306E\u30D5\u30A1\u30A4\u30EB\u3068\u30B5\u30A4\u30F3\u30A4\u30F3\u60C5\u5831\u306B\u89E6\u308C\u3089\u308C\u307E\u305B\u3093\u3002\u30D1\u30C3\u30B1\u30FC\u30B8\u306E\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u4E2D\u306F\u30A4\u30F3\u30BF\u30FC\u30CD\u30C3\u30C8\u3001\u30ED\u30FC\u30AB\u30EB\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\u3001\u3053\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30B5\u30FC\u30D0\u30FC\u306B\u5C4A\u304D\u3001PR \u306E\u30BD\u30FC\u30B9\u30B3\u30FC\u30C9\u3084\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u304B\u3089\u30B3\u30D4\u30FC\u3057\u305F\u30D1\u30C3\u30B1\u30FC\u30B8\u3092\u5916\u90E8\u306B\u9001\u308B\u3053\u3068\u3082\u3067\u304D\u307E\u3059\u3002\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u30B9\u30AF\u30EA\u30D7\u30C8\u306F\u3001\u305D\u308C\u306A\u3057\u3067\u30D3\u30EB\u30C9\u304C\u5931\u6557\u3057\u305F\u5834\u5408\u3060\u3051\u5B9F\u884C\u3057\u307E\u3059\u3002",
  "make.run": "\u5B9F\u884C\u3057\u3066\u4F5C\u6210",
  "make.stop": "\u505C\u6B62",
  "make.meanwhile": "\u30EC\u30D3\u30E5\u30FC\u3092\u7D9A\u3051\u3089\u308C\u307E\u3059\u3002\u30BF\u30D6\u3092\u96E2\u308C\u3066\u3082\u7D9A\u884C\u3057\u307E\u3059\u3002",
  "make.made": "\u753B\u50CF\u304C\u3067\u304D\u307E\u3057\u305F\u3002",
  "make.none": "\u4ECA\u56DE\u306E\u5B9F\u884C\u3067\u306F\u3001\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u753B\u50CF\u306F\u4F5C\u6210\u3055\u308C\u307E\u305B\u3093\u3067\u3057\u305F\u3002Storybook \u306B\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u30B9\u30C8\u30FC\u30EA\u30FC\u304C\u306A\u3044\u304B\u30011 \u56DE\u306E\u4E0A\u9650\u306E 60 \u30B9\u30C8\u30FC\u30EA\u30FC\u306B\u9054\u3057\u307E\u3057\u305F\u3002\u3053\u3053\u304B\u3089\u4F5C\u6210\u3059\u308B\u3068\u3001\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u304B\u3089\u59CB\u3081\u307E\u3059\u3002",
  "make.stopped": "\u505C\u6B62\u3057\u307E\u3057\u305F\u3002\u4F55\u3082\u6B8B\u3057\u3066\u3044\u307E\u305B\u3093\u3002",
  "make.output": "\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u306E\u30C4\u30FC\u30EB\u306E\u51FA\u529B",
  "make.unstable": "\u4E0D\u5B89\u5B9A",
  "make.unstableTitle": "\u540C\u3058\u30B3\u30DF\u30C3\u30C8\u3092 2 \u56DE\u64AE\u3063\u305F\u753B\u50CF\u304C\u7570\u306A\u308B\u305F\u3081\u3001\u3053\u3053\u3067\u306E\u9055\u3044\u306F\u3053\u306E\u5909\u66F4\u306B\u3088\u308B\u3082\u306E\u3067\u306F\u306A\u3044\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002",
  "make.step.files": "\u4E21\u65B9\u306E\u30B3\u30DF\u30C3\u30C8\u3092\u4F5C\u696D\u30D5\u30A9\u30EB\u30C0\u30FC\u306B\u66F8\u304D\u8FBC\u307F\u4E2D",
  "make.step.install": "\u30D1\u30C3\u30B1\u30FC\u30B8\u3092\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u4E2D",
  "make.step.scripts": "\u30D1\u30C3\u30B1\u30FC\u30B8\u306E\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u30B9\u30AF\u30EA\u30D7\u30C8\u3092\u5B9F\u884C\u4E2D",
  "make.step.build": "Storybook \u3092\u30D3\u30EB\u30C9\u4E2D",
  "make.step.pictures": "\u753B\u50CF\u3092\u64AE\u5F71\u4E2D",
  "make.lacks.sandbox": "\u753B\u50CF\u306E\u4F5C\u6210\u306B\u306F PR \u306E\u30B3\u30FC\u30C9\u3092\u9694\u96E2\u3059\u308B\u30B5\u30F3\u30C9\u30DC\u30C3\u30AF\u30B9\u304C\u5FC5\u8981\u3067\u3059: macOS\u3001\u307E\u305F\u306F bubblewrap (bwrap) \u3092\u5165\u308C\u305F Linux\u3002\u7528\u610F\u3057\u3066\u304B\u3089\u3001\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304D\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "make.lacks.browser": "\u753B\u50CF\u306E\u4F5C\u6210\u306B\u306F\u3001\u3053\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306B Chrome\u3001Edge\u3001Brave\u3001Chromium \u306E\u3044\u305A\u308C\u304B\u304C\u5FC5\u8981\u3067\u3059\u3002\u7528\u610F\u3057\u3066\u304B\u3089\u3001\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304D\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "make.lacks.node": "\u753B\u50CF\u306E\u4F5C\u6210\u306B\u306F\u3001\u3053\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306B Node.js \u304C\u5FC5\u8981\u3067\u3059\u3002\u7528\u610F\u3057\u3066\u304B\u3089\u3001\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304D\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "make.failed.busy": "\u307B\u304B\u306E\u753B\u50CF\u3092\u4F5C\u6210\u4E2D\u3067\u3059\u3002\u7D42\u308F\u3063\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "make.failed.browser": "\u30D6\u30E9\u30A6\u30B6\u30FC\u304C\u7D42\u4E86\u3057\u305F\u304B\u3001\u5FDC\u7B54\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "make.failed.node": "\u3053\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306B Node.js \u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002",
  "make.failed.files": "2 \u3064\u306E\u30B3\u30DF\u30C3\u30C8\u3092\u4F5C\u696D\u30D5\u30A9\u30EB\u30C0\u30FC\u306B\u66F8\u304D\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "make.failed.lock": "\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u306B lockfile \u304C\u306A\u3044\u305F\u3081\u3001\u6307\u5B9A\u3069\u304A\u308A\u306E\u30D1\u30C3\u30B1\u30FC\u30B8\u3092\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3067\u304D\u307E\u305B\u3093\u3002",
  "make.failed.tool": "Bun \u306B\u306F\u307E\u3060\u5BFE\u5FDC\u3057\u3066\u3044\u307E\u305B\u3093\u3002npm\u3001Yarn\u3001pnpm \u306B\u5BFE\u5FDC\u3057\u3066\u3044\u307E\u3059\u3002",
  "make.failed.corepack": "\u3053\u3053\u3067 Yarn \u3068 pnpm \u3092\u4F7F\u3046\u306B\u306F Corepack \u304C\u5FC5\u8981\u3067\u3059\u3002\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3057\u3066 (`npm install -g corepack`)\u3001\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "make.failed.install": "\u30D1\u30C3\u30B1\u30FC\u30B8\u3092\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30B3\u30FC\u30C9\u306B\u30B5\u30A4\u30F3\u30A4\u30F3\u60C5\u5831\u3092\u6E21\u3055\u306A\u3044\u305F\u3081\u3001\u975E\u516C\u958B\u30EC\u30B8\u30B9\u30C8\u30EA\u306F\u4F7F\u3048\u307E\u305B\u3093\u3002\u540C\u3058 lockfile \u306E\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u306B\u3001\u305D\u306E lockfile \u306E\u6700\u5F8C\u306E\u5909\u66F4\u3088\u308A\u5F8C\u306B\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3057\u305F\u30D1\u30C3\u30B1\u30FC\u30B8\u304C\u3042\u308C\u3070\u3001\u305D\u308C\u3092\u4F7F\u3044\u307E\u3059\u3002",
  "make.failed.scripts": "\u30D1\u30C3\u30B1\u30FC\u30B8\u306E\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u30B9\u30AF\u30EA\u30D7\u30C8\u306A\u3057\u3067\u306F\u30D3\u30EB\u30C9\u304C\u5931\u6557\u3057\u307E\u3057\u305F\u3002\u5B9F\u884C\u3059\u308B\u3068\u30B9\u30AF\u30EA\u30D7\u30C8\u3082\u4F7F\u3063\u3066\u8A66\u3057\u307E\u3059\u3002",
  "make.failed.build": "Storybook \u3092\u30D3\u30EB\u30C9\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "make.failed.refused": "\u30D3\u30EB\u30C9\u304C\u3001\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\u3084\u4F5C\u696D\u30D5\u30A9\u30EB\u30C0\u30FC\u5916\u306E\u30D5\u30A1\u30A4\u30EB\u306A\u3069\u3001\u30B5\u30F3\u30C9\u30DC\u30C3\u30AF\u30B9\u3067\u8A31\u53EF\u3055\u308C\u3066\u3044\u306A\u3044\u3053\u3068\u3092\u3057\u3088\u3046\u3068\u3057\u307E\u3057\u305F\u3002",
  "make.failed.storybook": "\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u306B Storybook 7 \u4EE5\u964D\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "make.failed.stories": "Storybook \u306F\u30D3\u30EB\u30C9\u3067\u304D\u307E\u3057\u305F\u304C\u3001\u3053\u308C\u3089\u306E\u30B9\u30C8\u30FC\u30EA\u30FC\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "make.failed.time": "20 \u5206\u3092\u8D85\u3048\u305F\u305F\u3081\u7D42\u4E86\u3057\u307E\u3057\u305F\u3002",
  "make.failed.memory": "\u30E1\u30E2\u30EA\u3092 4 GB \u4EE5\u4E0A\u4F7F\u3063\u305F\u305F\u3081\u7D42\u4E86\u3057\u307E\u3057\u305F\u3002",
  "make.failed.other": "\u753B\u50CF\u3092\u4F5C\u6210\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "file.note.binary": "\u30D0\u30A4\u30CA\u30EA\u30D5\u30A1\u30A4\u30EB: \u8868\u793A\u3084\u30B3\u30E1\u30F3\u30C8\u3067\u304D\u308B\u884C\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "file.note.missing": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E diff \u306F\u3053\u3053\u306B\u3042\u308A\u307E\u305B\u3093\u3002GitHub \u304C\u30D1\u30C3\u30C1\u3092\u8FD4\u3055\u306A\u304B\u3063\u305F\u304B\u3001PR \u304C 1 \u3064\u306E\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306B\u53CE\u307E\u3089\u306A\u3044\u5927\u304D\u3055\u3067\u3059\u3002GitHub \u3067\u958B\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "file.note.renamed": "\u5909\u66F4\u306A\u3057\u306E\u540D\u524D\u5909\u66F4\u3067\u3059\u3002",
  "file.note.rebuilt": "\u518D\u69CB\u6210\u3057\u305F diff",
  "file.note.rebuiltTitle": "GitHub \u304C\u30D1\u30C3\u30C1\u3092\u8FD4\u3055\u306A\u304B\u3063\u305F\u305F\u3081\u3001base \u3068 head \u306E\u30D5\u30A1\u30A4\u30EB\u304B\u3089 diff \u3092\u518D\u69CB\u6210\u3057\u307E\u3057\u305F\u3002GitHub \u306E diff \u5916\u306E\u884C\u3078\u306E\u30B3\u30E1\u30F3\u30C8\u306F\u62D2\u5426\u3055\u308C\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002",
  "gh.loading": "GitHub: PR \u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "gh.failed": "GitHub: \u672A\u63A5\u7D9A",
  "gh.cachedReadFailed": "PR \u3092\u66F4\u65B0\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u8868\u793A\u4E2D\u306E\u60C5\u5831\u306F\u53E4\u3044\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002",
  "gh.readFailed": "PR \u306E\u60C5\u5831\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "gh.retry": "\u518D\u8A66\u884C",
  "gh.refresh": "GitHub \u304B\u3089\u66F4\u65B0",
  "gh.changePr": "PR \u3092\u5909\u66F4",
  "gh.changePrTitle": "\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u304C\u5C5E\u3059\u308B\u5225\u306E PR \u3092\u9078\u3073\u307E\u3059",
  "gh.pickPr": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u5BFE\u5FDC\u3059\u308B PR \u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044:",
  "gh.onlyPr": "\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u306B\u5408\u3046 PR \u306F\u307B\u304B\u306B\u3042\u308A\u307E\u305B\u3093\u3002",
  "gh.openInBrowser": "\u30D6\u30E9\u30A6\u30B6\u3067 PR #{n} \u3092\u958B\u304F",
  "gh.sending": "GitHub \u306B\u9001\u4FE1\u4E2D\u2026",
  "gh.reconciled": "\u63A5\u7D9A\u304C\u5207\u308C\u307E\u3057\u305F\u304C\u3001GitHub \u306B\u306F\u53CD\u6620\u3055\u308C\u3066\u3044\u307E\u3057\u305F\u3002",
  "gh.pr.open": "\u30AA\u30FC\u30D7\u30F3",
  "gh.pr.draft": "\u30C9\u30E9\u30D5\u30C8",
  "gh.pr.closed": "\u30AF\u30ED\u30FC\u30BA",
  "gh.pr.merged": "\u30DE\u30FC\u30B8\u6E08\u307F",
  "gh.decision.APPROVED": "\u627F\u8A8D\u6E08\u307F",
  "gh.decision.CHANGES_REQUESTED": "\u5909\u66F4\u4F9D\u983C\u3042\u308A",
  "gh.decision.REVIEW_REQUIRED": "\u30EC\u30D3\u30E5\u30FC\u5FC5\u8981",
  "gh.pendingSubmit": "\u4FDD\u7559\u4E2D {n} \u4EF6 \xB7 \u30EC\u30D3\u30E5\u30FC\u3092\u9001\u4FE1",
  "gh.capped": "GitHub \u306F\u30D5\u30A1\u30A4\u30EB\u3092\u6700\u5927 3,000 \u4EF6\u3057\u304B\u8FD4\u3057\u307E\u305B\u3093: {total} \u4EF6\u4E2D {shown} \u4EF6\u3092\u8868\u793A\u3002\u6B8B\u308A\u306F\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u3042\u308A\u307E\u305B\u3093\u3002",
  "gh.headMoved": "PR \u306B\u65B0\u3057\u3044\u30B3\u30DF\u30C3\u30C8\u304C\u3042\u308B\u305F\u3081 (head {head}\u3001\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306F {mine})\u3001\u884C\u30B3\u30E1\u30F3\u30C8\u306F\u6B62\u3081\u3066\u3044\u307E\u3059\u3002\u66F4\u65B0\u3059\u308B\u3068\u3001\u6C7A\u5B9A\u3068\u66F8\u3044\u305F\u6587\u3092\u6B8B\u3057\u305F\u307E\u307E\u65B0\u3057\u3044 diff \u3067\u7D9A\u3051\u307E\u3059\u3002",
  "gh.rebuild": "\u66F4\u65B0",
  "gh.headDiffers": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306E diff \u306F GitHub \u306E PR head \u3068\u7570\u306A\u308A\u307E\u3059 (PR \u306B\u65B0\u3057\u3044\u30B3\u30DF\u30C3\u30C8\u304C\u3042\u308B\u304B\u3001\u30ED\u30FC\u30AB\u30EB\u30D6\u30E9\u30F3\u30C1\u304C\u9045\u308C\u3066\u3044\u308B\u304B\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3053\u306E diff \u3092\u81EA\u5206\u3067\u66F8\u3044\u3066\u3044\u307E\u3059)\u3002\u884C\u30B3\u30E1\u30F3\u30C8\u306F\u6B62\u3081\u3066\u3044\u307E\u3059\u3002\u66F4\u65B0\u3059\u308B\u3068\u3001\u6C7A\u5B9A\u3068\u66F8\u3044\u305F\u6587\u3092\u6B8B\u3057\u305F\u307E\u307E PR head \u3067\u7D9A\u3051\u307E\u3059\u3002",
  "gh.unpushed": "\u30ED\u30FC\u30AB\u30EB\u30D6\u30E9\u30F3\u30C1\u306B GitHub \u306B\u306A\u3044\u30B3\u30DF\u30C3\u30C8\u304C {n} \u4EF6\u3042\u308A\u3001\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306F PR \u306B\u306A\u3044\u30B3\u30FC\u30C9\u3092\u898B\u3066\u3044\u307E\u3059\u3002\u30D7\u30C3\u30B7\u30E5\u3057\u3066\u304B\u3089\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u305D\u308C\u307E\u3067\u884C\u30B3\u30E1\u30F3\u30C8\u306F\u6B62\u3081\u3066\u3044\u307E\u3059\u3002",
  "gh.refreshed": "PR head \u3067\u7D9A\u3051\u307E\u3059\u3002{n} \u4EF6\u306E\u30D5\u30A1\u30A4\u30EB\u304C\u5909\u308F\u3063\u305F\u305F\u3081\u3001\u78BA\u8A8D\u6E08\u307F\u306E\u5370\u3092\u5916\u3057\u307E\u3057\u305F: {list}",
  "gh.refreshedSame": "PR head \u3067\u7D9A\u3051\u307E\u3059\u3002diff \u304C\u5909\u308F\u3063\u305F\u30D5\u30A1\u30A4\u30EB\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "gh.refreshRaced": "\u66F4\u65B0\u4E2D\u306B\u30EC\u30D3\u30E5\u30FC\u306E diff \u304C\u5909\u308F\u308A\u7D9A\u3051\u307E\u3057\u305F(\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304B\u5225\u306E\u30BF\u30D6\u304C\u66F8\u304D\u8FBC\u307F\u4E2D\u3067\u3059)\u3002\u7D42\u308F\u3063\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.diffMoved": "\u78BA\u8A8D\u3057\u3066\u3044\u308B\u9593\u306B\u30EC\u30D3\u30E5\u30FC\u306E diff \u304C\u5909\u308F\u3063\u305F\u305F\u3081\u3001\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u5165\u529B\u3057\u305F\u6587\u7AE0\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002\u4ECA\u306E\u4F4D\u7F6E\u3092\u78BA\u8A8D\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u9001\u4FE1\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.prLoading": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306E\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u307E\u3060\u8AAD\u307F\u8FBC\u307F\u4E2D\u306E\u305F\u3081\u3001\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u5165\u529B\u3057\u305F\u6587\u7AE0\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002\u8AAD\u307F\u8FBC\u307F\u304C\u7D42\u308F\u3063\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u9001\u4FE1\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.linesUnread": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306E\u884C\u304C\u307E\u3060\u8AAD\u307F\u8FBC\u307E\u308C\u3066\u3044\u306A\u3044\u305F\u3081\u3001\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u5165\u529B\u3057\u305F\u6587\u7AE0\u306E\u4F4D\u7F6E\u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002\u66F4\u65B0\u3059\u308B\u304B\u3001\u30D5\u30A1\u30A4\u30EB\u30B3\u30E1\u30F3\u30C8\u306B\u30B3\u30D4\u30FC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.refreshedApart": "\u65B0\u3057\u3044 diff \u306B\u306A\u3044\u884C\u3092\u6307\u3059\u6307\u6458\u304C\u3042\u308B\u305F\u3081\u3001\u65B0\u3057\u3044 head \u306F\u5225\u306E\u30EC\u30D3\u30E5\u30FC\u3068\u3057\u3066\u958B\u304D\u307E\u3057\u305F\u3002\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306F\u305D\u306E\u307E\u307E\u3067\u3059\u3002",
  "gh.refreshedBig": "\u6307\u6458\u3001\u30E1\u30E2\u3001\u958B\u3044\u3066\u3044\u308B\u5165\u529B\u6B04\u306E\u3042\u308B\u884C\u3092\u542B\u3081\u308B\u3068\u3001\u65B0\u3057\u3044 diff \u304C\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306E\u4E0A\u9650\uFF088 MiB\uFF09\u3092\u8D85\u3048\u308B\u305F\u3081\u3001\u5207\u308A\u66FF\u3048\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306F\u305D\u306E\u307E\u307E\u3067\u3059\u3002",
  "gh.notReady": "GitHub \u3092\u307E\u3060\u8AAD\u307F\u8FBC\u3093\u3067\u3044\u307E\u305B\u3093\u3002",
  "gh.conversation": "\u4F1A\u8A71",
  "gh.noConversation": "\u30B3\u30E1\u30F3\u30C8\u3082\u30B9\u30EC\u30C3\u30C9\u3082\u307E\u3060\u3042\u308A\u307E\u305B\u3093",
  "gh.kind.comment": "\u30B3\u30E1\u30F3\u30C8",
  "gh.kind.thread": "\u30B9\u30EC\u30C3\u30C9",
  "gh.review.APPROVED": "\u627F\u8A8D\u3057\u307E\u3057\u305F",
  "gh.review.CHANGES_REQUESTED": "\u5909\u66F4\u3092\u4F9D\u983C\u3057\u307E\u3057\u305F",
  "gh.review.COMMENTED": "\u30B3\u30E1\u30F3\u30C8\u3057\u307E\u3057\u305F",
  "gh.review.DISMISSED": "\u5374\u4E0B\u3055\u308C\u305F\u30EC\u30D3\u30E5\u30FC",
  "gh.replies": "\u8FD4\u4FE1 {n} \u4EF6",
  "gh.hidden": "GitHub \u3067\u975E\u8868\u793A\u306E\u30B3\u30E1\u30F3\u30C8 ({reason})",
  "gh.toCode": "\u30B3\u30FC\u30C9\u3067\u898B\u308B",
  "gh.toCodeNow": "\u53E4\u3044\u30B3\u30FC\u30C9\u306B\u4ED8\u3044\u305F\u30B9\u30EC\u30C3\u30C9\u3067\u3059\u3002\u73FE\u5728\u306E\u30B3\u30FC\u30C9\u306E\u540C\u3058\u884C\u3078\u79FB\u52D5\u3057\u307E\u3059\u3002",
  "gh.toFile": "\u540C\u3058\u884C\u304B\u78BA\u5B9F\u3067\u306A\u3044\u305F\u3081\u3001\u30D5\u30A1\u30A4\u30EB\u3060\u3051\u3092\u958B\u304D\u307E\u3059",
  "gh.moreCode": "\u30B3\u30FC\u30C9\u3092\u3082\u3063\u3068\u898B\u308B",
  "gh.lessCode": "\u30B3\u30FC\u30C9\u3092\u96A0\u3059",
  "gh.codeLines": "\u30B3\u30FC\u30C9 {n} \u884C",
  "gh.wide": "\u5E83\u304F\u8868\u793A",
  "gh.wideHere": "\u53F3\u5074\u306B\u8868\u793A\u4E2D",
  "gh.backToCode": "\u30B3\u30FC\u30C9\u306B\u623B\u308B",
  "gh.unread.comments": "\u5168\u4F53\u3078\u306E\u30B3\u30E1\u30F3\u30C8\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "gh.unread.reviews": "\u30EC\u30D3\u30E5\u30FC\u306E\u7DCF\u8A55\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "gh.unread.slow": "GitHub \u304B\u3089\u307E\u3060\u53D7\u4FE1\u4E2D\u3067\u3059\u3002\u6B8B\u308A\u3092\u5148\u306B\u8868\u793A\u3057\u3066\u3044\u307E\u3059\u3002\u5C11\u3057\u5F85\u3063\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "gh.state.unresolved": "\u672A\u89E3\u6C7A",
  "gh.state.outdated": "\u53E4\u3044\u30B3\u30FC\u30C9",
  "gh.state.resolved": "\u89E3\u6C7A\u6E08\u307F",
  "gh.resolvedReadOnly": "\u8FD4\u4FE1\u307E\u305F\u306F\u30B9\u30EC\u30C3\u30C9\u306E\u518D\u958B\u306B\u306F\u3001PR \u3092\u30EF\u30FC\u30AF\u30C4\u30EA\u30FC\u3067\u958B\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.apart.unanchored": "\u73FE\u5728\u306E\u884C\u306A\u3057",
  "gh.apart.headDiffers": "\u5225\u30D0\u30FC\u30B8\u30E7\u30F3",
  "gh.apart.noFile": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u306A\u3044\u30D5\u30A1\u30A4\u30EB",
  "gh.originalHunk": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u304C\u66F8\u304B\u308C\u305F\u30B3\u30FC\u30C9",
  "gh.threadAria": "{where} \u306E GitHub \u30B9\u30EC\u30C3\u30C9\u3001{state}",
  "gh.left": "\u65E7",
  "gh.ghost": "\u524A\u9664\u3055\u308C\u305F\u30E6\u30FC\u30B6\u30FC",
  "gh.authorBadge": "\u4F5C\u6210\u8005",
  "gh.pendingBadge": "\u4FDD\u7559\u4E2D",
  "gh.edit": "\u7DE8\u96C6",
  "gh.delete": "\u524A\u9664",
  "gh.save": "\u4FDD\u5B58",
  "gh.editPlaceholder": "\u30B3\u30E1\u30F3\u30C8\u3092\u7DE8\u96C6 (Markdown)",
  "gh.expand": "\u8868\u793A",
  "gh.fold": "\u96A0\u3059",
  "gh.resolve": "\u89E3\u6C7A",
  "gh.unresolve": "\u89E3\u6C7A\u3092\u53D6\u308A\u6D88\u3059",
  "gh.reply": "\u8FD4\u4FE1",
  "gh.replyNow": "\u8FD4\u4FE1 (\u3059\u3050\u6295\u7A3F)",
  "gh.replyPending": "\u8FD4\u4FE1 (\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u8FFD\u52A0)",
  "gh.replyKept": "\u8FD4\u4FE1: \u66F8\u304D\u304B\u3051\u306E\u6587\u7AE0\u304C\u3042\u308A\u307E\u3059",
  "gh.replyNowHint": "\u3059\u3050\u306B\u6295\u7A3F\u3055\u308C\u3001PR \u306E\u5168\u54E1\u304C\u898B\u3089\u308C\u307E\u3059\u3002",
  "gh.replyPendingHint": "\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u5165\u308A\u307E\u3059\u3002\u9001\u4FE1\u3059\u308B\u3068\u4ED6\u306E\u4EBA\u306B\u898B\u3048\u307E\u3059\u3002",
  "gh.replySuggested": "\u8FD4\u4FE1\u306E\u63D0\u6848: {text} \u7A7A\u306E\u8FD4\u4FE1\u6B04\u3067 Tab \u3092\u62BC\u3059\u3068\u5165\u529B\u3055\u308C\u3001Esc \u3092\u62BC\u3059\u3068\u6D88\u3048\u307E\u3059\u3002",
  "gh.replyUse": "\u63D0\u6848\u3055\u308C\u305F\u8FD4\u4FE1\u3092\u4F7F\u3046 (Tab)",
  "gh.comment": "\u30B3\u30E1\u30F3\u30C8",
  "gh.commentTitle": "\u9078\u629E\u3057\u305F\u884C\u306B\u30B3\u30E1\u30F3\u30C8 (\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u8FFD\u52A0)",
  "gh.crossHunk": "\u30B3\u30E1\u30F3\u30C8\u306F 2 \u3064\u306E hunk \u306B\u307E\u305F\u304C\u308C\u307E\u305B\u3093",
  "gh.notInDiff": "\u305D\u306E\u884C\u306F GitHub \u306E diff \u306B\u306A\u3044\u305F\u3081\u3001\u30D5\u30A1\u30A4\u30EB\u3078\u306E\u30B3\u30E1\u30F3\u30C8\u306B\u3057\u307E\u3059\u3002",
  "gh.newComment": "\u65B0\u3057\u3044\u30B3\u30E1\u30F3\u30C8 \xB7 {where}",
  "gh.composeAria": "{where} \u3078\u306E\u65B0\u3057\u3044 GitHub \u30B3\u30E1\u30F3\u30C8",
  "gh.composePlaceholder": "\u30B3\u30E1\u30F3\u30C8\u3092\u66F8\u3044\u3066\u304F\u3060\u3055\u3044 (Markdown)\u3002\u30EC\u30D3\u30E5\u30FC\u3092\u9001\u4FE1\u3059\u308B\u307E\u3067\u6295\u7A3F\u3055\u308C\u307E\u305B\u3093\u3002",
  "gh.pendingHint": "\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u8FFD\u52A0\u3055\u308C\u307E\u3059\u3002\u9001\u4FE1\u3059\u308B\u307E\u3067\u81EA\u5206\u306B\u3060\u3051\u898B\u3048\u307E\u3059\u3002",
  "gh.commentOnLine": "{from} \u884C\u306B\u30B3\u30E1\u30F3\u30C8",
  "gh.commentOnLines": "{from}\u301C{to} \u884C\u306B\u30B3\u30E1\u30F3\u30C8",
  "gh.askOnLine": "{from} \u884C\u306B\u3064\u3044\u3066\u8CEA\u554F",
  "gh.askOnLines": "{from}\u301C{to} \u884C\u306B\u3064\u3044\u3066\u8CEA\u554F",
  "gh.askPlaceholder": "\u3053\u306E\u884C\u306B\u3064\u3044\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u8CEA\u554F",
  "gh.askHint": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3053\u306E\u884C\u306B\u3064\u3044\u3066\u7B54\u3048\u307E\u3059\u3002",
  "gh.singleHint": "\u5358\u4E00\u30B3\u30E1\u30F3\u30C8\u306F\u3059\u3050\u306B\u6295\u7A3F\u3055\u308C\u3001\u30EC\u30D3\u30E5\u30FC\u958B\u59CB\u306F\u9001\u4FE1\u307E\u3067\u4FDD\u7559\u3055\u308C\u307E\u3059\u3002",
  "gh.addSingle": "\u5358\u4E00\u30B3\u30E1\u30F3\u30C8\u3092\u8FFD\u52A0",
  "gh.startReview": "\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u59CB",
  "gh.addReviewComment": "\u30EC\u30D3\u30E5\u30FC\u30B3\u30E1\u30F3\u30C8\u3092\u8FFD\u52A0",
  "gh.fileComment": "\u30D5\u30A1\u30A4\u30EB",
  "gh.commentFile": "\u30D5\u30A1\u30A4\u30EB\u5168\u4F53\u306B\u30B3\u30E1\u30F3\u30C8",
  "gh.askFile": "\u30D5\u30A1\u30A4\u30EB\u5168\u4F53\u306B\u3064\u3044\u3066\u8CEA\u554F",
  "gh.askOnFile": "{path} \u306E\u30D5\u30A1\u30A4\u30EB\u5168\u4F53\u306B\u3064\u3044\u3066\u8CEA\u554F",
  "gh.askFilePlaceholder": "\u3053\u306E\u30D5\u30A1\u30A4\u30EB\u306B\u3064\u3044\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u8CEA\u554F",
  "gh.askFileHint": "\u56DE\u7B54\u306F\u3053\u3053\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "gh.lostText": "\u672A\u9001\u4FE1\u306E\u6587\u7AE0",
  "gh.lostThread": "\u524A\u9664\u3055\u308C\u305F\u30B3\u30E1\u30F3\u30C8\u307E\u305F\u306F\u30B9\u30EC\u30C3\u30C9",
  "gh.lostTextHint": "\u3053\u306E\u6587\u7AE0\u306E\u5834\u6240\u306F\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8\u304B\u3089\u306A\u304F\u306A\u308A\u307E\u3057\u305F\u3002\u5FC5\u8981\u306A\u5185\u5BB9\u3092\u30B3\u30D4\u30FC\u3057\u3066\u304B\u3089\u7834\u68C4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "storage.full": "\u3053\u306E\u7AEF\u672B\u306E Verdict \u306E\u4FDD\u5B58\u9818\u57DF\u304C\u3044\u3063\u3071\u3044\u3067\u3001\u4FDD\u5B58\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306F\u3059\u3079\u3066\u4F7F\u7528\u4E2D\u3067\u3059\u30021 \u65E5\u4F7F\u308F\u308C\u3066\u3044\u306A\u3044\u30EC\u30D3\u30E5\u30FC\u304C\u3067\u304D\u308B\u307E\u3067\u3001\u8AAD\u3093\u3067\u3044\u305F\u4F4D\u7F6E\u3001\u898B\u305F\u30D5\u30A1\u30A4\u30EB\u3001\u8CBB\u7528\u306F\u4FDD\u5B58\u3055\u308C\u307E\u305B\u3093\u3002",
  "draft.failed": "\u3053\u306E\u7AEF\u672B\u306B\u4E0B\u66F8\u304D\u3092\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002{detail}",
  "draft.tooLong": "\u4E0B\u66F8\u304D\u304C\u9577\u3059\u304E\u3066\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3002\u30BF\u30D6\u3092\u96E2\u308C\u308B\u524D\u306B\u30C6\u30AD\u30B9\u30C8\u3092\u30B3\u30D4\u30FC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "box.unknownHint": "\u9001\u4FE1\u7D50\u679C\u306F\u4E0D\u660E\u3067\u3059\u3002\u4FDD\u5B58\u3055\u308C\u305F\u8CEA\u554F\u304C\u8868\u793A\u3055\u308C\u308B\u307E\u3067\u3001\u3053\u306E\u6587\u7AE0\u306F\u3053\u3053\u306B\u6B8B\u308A\u307E\u3059\u3002",
  "box.lostHint": "\u3053\u306E\u6587\u7AE0\u306E\u5834\u6240\u306F\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u304B\u3089\u306A\u304F\u306A\u308A\u307E\u3057\u305F\u3002\u5FC5\u8981\u306A\u5185\u5BB9\u3092\u30B3\u30D4\u30FC\u3057\u3066\u304B\u3089\u7834\u68C4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "box.otherHint": "\u5225\u306E\u30EC\u30D3\u30E5\u30FC\u3067\u66F8\u3044\u305F\u6587\u7AE0\u3067\u3059\u3002\u305D\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304F\u3068\u5143\u306E\u5834\u6240\u306B\u623B\u308A\u307E\u3059\u3002\u5FC5\u8981\u306A\u3089\u30B3\u30D4\u30FC\u3057\u3001\u4E0D\u8981\u306A\u3089\u7834\u68C4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "box.noteHint": "\u3044\u307E\u9078\u3093\u3067\u3044\u308B\u3082\u306E\u3068\u306F\u5225\u306E\u6307\u6458\u306B\u66F8\u3044\u305F\u5374\u4E0B\u30E1\u30E2\u3067\u3059\u3002\u305D\u306E\u6307\u6458\u3060\u3051\u3092\u5374\u4E0B\u3059\u308B\u3068\u304D\u306B\u623B\u308A\u307E\u3059\u3002",
  "box.keysHeld": "\u5165\u529B\u3057\u3066\u3044\u305F\u6B04\u306F\u3053\u3053\u306B\u306F\u3042\u308A\u307E\u305B\u3093\u3002Esc \u3092\u62BC\u3059\u304B\u30AF\u30EA\u30C3\u30AF\u3059\u308B\u3068\u3001\u30AD\u30FC\u3092\u4F7F\u3048\u307E\u3059\u3002",
  "gh.lostTextDiscard": "\u6587\u7AE0\u3092\u7834\u68C4",
  "gh.away": "\u672A\u9001\u4FE1\u306E\u4E0B\u66F8\u304D {n} \u4EF6",
  "gh.awayAccount": "\u30A2\u30AB\u30A6\u30F3\u30C8 {account}",
  "gh.copy": "\u30B3\u30D4\u30FC",
  "gh.copied": "\u30B3\u30D4\u30FC\u3057\u307E\u3057\u305F\u3002",
  "gh.viewed": "\u78BA\u8A8D\u6E08\u307F",
  "gh.viewedTitle": "GitHub \u3067\u78BA\u8A8D\u6E08\u307F (Viewed) \u306B\u3059\u308B",
  "gh.dismissed": "\u78BA\u8A8D\u5F8C\u306B\u5909\u66F4\u3042\u308A",
  "gh.dismissedTitle": "\u78BA\u8A8D\u6E08\u307F\u306B\u3057\u305F\u5F8C\u3067\u5909\u66F4\u3055\u308C\u307E\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u898B\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.toPr": "PR \u30B3\u30E1\u30F3\u30C8\u306B\u3059\u308B",
  "gh.toPrTitle": "\u3053\u306E\u6307\u6458\u306E\u6587\u3067 GitHub \u30B3\u30E1\u30F3\u30C8\u3092\u958B\u304D\u307E\u3059\u3002\u7DE8\u96C6\u3057\u3066\u8FFD\u52A0\u3057\u305F\u3068\u304D\u3060\u3051\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u5165\u308A\u307E\u3059\u3002",
  "gh.suggestion": "\u63D0\u6848\u3055\u308C\u305F\u5909\u66F4",
  "gh.submitTitle": "\u30EC\u30D3\u30E5\u30FC\u3092\u9001\u4FE1",
  "gh.submitPending": "\u4FDD\u7559\u4E2D\u306E\u30B3\u30E1\u30F3\u30C8 {n} \u4EF6\u3082\u4E00\u7DD2\u306B\u6295\u7A3F\u3055\u308C\u307E\u3059\u3002",
  "gh.submitNoPending": "\u4FDD\u7559\u4E2D\u306E\u30B3\u30E1\u30F3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093\u3002\u4E0B\u306E\u8981\u7D04\u3060\u3051\u304C\u6295\u7A3F\u3055\u308C\u307E\u3059\u3002",
  "gh.submitUnsent": "\u672A\u9001\u4FE1\u306E\u30B3\u30E1\u30F3\u30C8 {n} \u4EF6\u306F\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u542B\u307E\u308C\u307E\u305B\u3093\u3002",
  "gh.submitUnsentShow": "\u30B3\u30E1\u30F3\u30C8\u3092\u898B\u308B",
  "gh.submitPlaceholder": "\u8981\u7D04 (\u30B3\u30E1\u30F3\u30C8\u306A\u3089\u4EFB\u610F; Markdown)",
  "gh.event.COMMENT": "\u30B3\u30E1\u30F3\u30C8",
  "gh.event.APPROVE": "\u627F\u8A8D",
  "gh.event.REQUEST_CHANGES": "\u5909\u66F4\u3092\u4F9D\u983C",
  "gh.eventDesc.COMMENT": "\u627F\u8A8D\u305B\u305A\u306B\u30D5\u30A3\u30FC\u30C9\u30D0\u30C3\u30AF\u3060\u3051\u6B8B\u3057\u307E\u3059\u3002",
  "gh.eventDesc.APPROVE": "\u3053\u306E\u5909\u66F4\u306E\u30DE\u30FC\u30B8\u3092\u627F\u8A8D\u3057\u307E\u3059\u3002",
  "gh.eventDesc.REQUEST_CHANGES": "\u30DE\u30FC\u30B8\u524D\u306B\u5BFE\u5FDC\u304C\u5FC5\u8981\u306A\u30D5\u30A3\u30FC\u30C9\u30D0\u30C3\u30AF\u3067\u3059\u3002",
  "gh.submit": "\u30EC\u30D3\u30E5\u30FC\u3092\u9001\u4FE1",
  "gh.merge.MERGE": "\u30DE\u30FC\u30B8\u30B3\u30DF\u30C3\u30C8\u3092\u4F5C\u6210",
  "gh.merge.SQUASH": "\u30B9\u30AB\u30C3\u30B7\u30E5\u3057\u3066\u30DE\u30FC\u30B8",
  "gh.merge.REBASE": "\u30EA\u30D9\u30FC\u30B9\u3057\u3066\u30DE\u30FC\u30B8",
  "gh.merge.title.MERGE": "\u30DE\u30FC\u30B8\u30B3\u30DF\u30C3\u30C8\u3092\u4F5C\u6210\u3057\u3066 #{n} \u3092\u30DE\u30FC\u30B8\u3057\u307E\u3059\u304B\uFF1F",
  "gh.merge.title.SQUASH": "#{n} \u3092\u30B9\u30AB\u30C3\u30B7\u30E5\u3057\u3066\u30DE\u30FC\u30B8\u3057\u307E\u3059\u304B\uFF1F",
  "gh.merge.title.REBASE": "#{n} \u3092\u30EA\u30D9\u30FC\u30B9\u3057\u3066\u30DE\u30FC\u30B8\u3057\u307E\u3059\u304B\uFF1F",
  "gh.merge.choose": "\u30DE\u30FC\u30B8\u65B9\u6CD5\u3092\u9078\u629E",
  "gh.merge.queue": "GitHub \u3067\u30DE\u30FC\u30B8\u30AD\u30E5\u30FC\u306B\u8FFD\u52A0",
  "gh.merge.queued": "\u30DE\u30FC\u30B8\u30AD\u30E5\u30FC\u306B\u5165\u3063\u3066\u3044\u307E\u3059",
  "gh.merge.none": "\u3053\u306E\u30D6\u30E9\u30F3\u30C1\u306E\u30EB\u30FC\u30EB\u3067\u8A31\u53EF\u3055\u308C\u3066\u3044\u308B\u30DE\u30FC\u30B8\u65B9\u6CD5\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "gh.merge.why.conflicts": "\u30D9\u30FC\u30B9\u30D6\u30E9\u30F3\u30C1\u3068\u7AF6\u5408",
  "gh.merge.why.changes": "\u5909\u66F4\u4F9D\u983C\u3042\u308A",
  "gh.merge.why.approvals": "\u627F\u8A8D\u304C\u4E0D\u8DB3",
  "gh.merge.why.failed": "\u5FC5\u9808\u30C1\u30A7\u30C3\u30AF {n} \u4EF6\u304C\u5931\u6557",
  "gh.merge.why.running": "\u5FC5\u9808\u30C1\u30A7\u30C3\u30AF {n} \u4EF6\u304C\u672A\u5B8C\u4E86",
  "gh.merge.why.threads": "\u672A\u89E3\u6C7A\u306E\u4F1A\u8A71 {n} \u4EF6",
  "gh.merge.why.behind": "\u30D9\u30FC\u30B9\u30D6\u30E9\u30F3\u30C1\u3088\u308A\u9045\u308C\u3066\u3044\u307E\u3059",
  "gh.merge.why.checking": "\u30DE\u30FC\u30B8\u3067\u304D\u308B\u304B\u78BA\u8A8D\u4E2D",
  "gh.merge.why.blocked": "GitHub \u306E\u30EB\u30FC\u30EB\u306B\u3088\u308A\u30D6\u30ED\u30C3\u30AF",
  "gh.merge.why.moved": "PR \u306E\u6700\u65B0\u30B3\u30DF\u30C3\u30C8\u306E\u30EC\u30D3\u30E5\u30FC\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044",
  "gh.merge.why.method": "\u3053\u306E\u65B9\u6CD5\u3067\u306F\u3082\u3046\u30DE\u30FC\u30B8\u3067\u304D\u307E\u305B\u3093\u3002\u30AD\u30E3\u30F3\u30BB\u30EB\u3057\u3066\u9078\u3073\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.merge.why.changed": "\u3053\u306E\u753B\u9762\u3092\u958B\u3044\u305F\u5F8C\u306B\u30DE\u30FC\u30B8\u6761\u4EF6\u304C\u5909\u308F\u308A\u307E\u3057\u305F\u3002\u30AD\u30E3\u30F3\u30BB\u30EB\u3057\u3066\u78BA\u8A8D\u3057\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.merge.why.unknown": "\u30DE\u30FC\u30B8\u3092\u9001\u4FE1\u3057\u307E\u3057\u305F\u304C\u3001\u7D50\u679C\u306F\u307E\u3060\u5206\u304B\u308A\u307E\u305B\u3093\u3002GitHub\u3092\u78BA\u8A8D\u3057\u7D9A\u3051\u3066\u3044\u307E\u3059\u3002",
  "gh.merge.over": "GitHub\u3067\u306FPR\u304C\u307E\u3060\u958B\u3044\u3066\u3044\u308B\u305F\u3081\u3001\u78BA\u8A8D\u3067\u304D\u308B\u7BC4\u56F2\u3067\u306F\u30DE\u30FC\u30B8\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u30DE\u30FC\u30B8\u3067\u304D\u307E\u3059\u3002",
  "gh.merge.unapproved": "\u66F8\u304D\u8FBC\u307F\u6A29\u9650\u306E\u3042\u308B\u4EBA\u306E\u627F\u8A8D\u304C\u307E\u3060\u3042\u308A\u307E\u305B\u3093",
  "gh.merge.older": "\u627F\u8A8D\u306E\u5F8C\u306B\u30B3\u30DF\u30C3\u30C8\u304C\u8FFD\u52A0\u3055\u308C\u307E\u3057\u305F\u3002",
  "gh.merge.checks": "{n, plural, =0 {\u6210\u529F\u3057\u305F\u30C1\u30A7\u30C3\u30AF\u306A\u3057} other {\u30C1\u30A7\u30C3\u30AF # \u4EF6\u6210\u529F}}",
  "gh.merge.running": "{n} \u4EF6\u5B9F\u884C\u4E2D",
  "gh.merge.approvals": "\u627F\u8A8D {n} \u4EF6",
  "gh.merge.noConflicts": "\u7AF6\u5408\u306A\u3057",
  "gh.merge.optional": "\u5FC5\u9808\u3067\u306F\u306A\u3044\u30C1\u30A7\u30C3\u30AF\u304C\u5931\u6557: {names}",
  "gh.merge.pending": "\u672A\u9001\u4FE1\u306E\u4FDD\u7559\u4E2D\u30B3\u30E1\u30F3\u30C8\u304C {n} \u4EF6\u3042\u308A\u307E\u3059\u3002\u30DE\u30FC\u30B8\u3057\u3066\u3082\u6295\u7A3F\u3055\u308C\u307E\u305B\u3093\u3002",
  "gh.discard": "\u4FDD\u7559\u4E2D\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u7834\u68C4",
  "gh.discardConfirm": "\u4FDD\u7559\u4E2D\u306E\u30B3\u30E1\u30F3\u30C8 {n} \u4EF6\u3092\u524A\u9664\u3059\u308B\u306B\u306F\u3082\u3046\u4E00\u5EA6\u62BC\u3057\u3066\u304F\u3060\u3055\u3044",
  "gh.openTitle": "\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u958B\u304F",
  "gh.openDesc": "PR \u306E URL \u3092\u8CBC\u308A\u4ED8\u3051\u308B\u304B\u3001owner/repo#123\u3001owner/repo 123\u3001\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u30EA\u30DD\u30B8\u30C8\u30EA\u306A\u3089 123 \u3060\u3051\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "gh.local.open": "\u30ED\u30FC\u30AB\u30EB worktree \u3067\u958B\u304F",
  "gh.local.remote": "\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u305B\u305A\u306B\u898B\u308B",
  "gh.local.noProject": "{repo} \u3092\u30EA\u30E2\u30FC\u30C8\u306B\u6301\u3064 Orca \u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u304C\u306A\u3044\u305F\u3081\u3001\u30ED\u30FC\u30AB\u30EB worktree \u3067\u306F\u958B\u3051\u307E\u305B\u3093\u3002\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u305B\u305A\u306B\u898B\u308B\u3053\u3068\u306F\u3067\u304D\u307E\u3059\u3002",
  "gh.local.pick": "{repo} \u3092\u30EA\u30E2\u30FC\u30C8\u306B\u6301\u3064 Orca \u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u304C\u8907\u6570\u3042\u308A\u307E\u3059\u30021 \u3064\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002",
  "gh.local.project": "\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8",
  "gh.local.existing": "\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9 {name} \u304C\u3059\u3067\u306B\u3053\u306E PR \u306E\u30D6\u30E9\u30F3\u30C1\u306B\u3042\u308A\u307E\u3059\u3002\u305D\u3053\u3067\u958B\u304D\u307E\u3059\u3002",
  "gh.local.forkPush": "fork \u306E PR \u3067\u3059\u3002push \u306F\u4F5C\u6210\u8005\u306E fork \u30D6\u30E9\u30F3\u30C1\u306B\u5C4A\u304D\u307E\u3059\uFF08\u30E1\u30F3\u30C6\u30CA\u30FC\u306E\u7DE8\u96C6\u304C\u8A31\u53EF\u3055\u308C\u3066\u3044\u307E\u3059\uFF09\u3002",
  "gh.local.forkNoPush": "fork \u306E PR \u3067\u3001\u4F5C\u6210\u8005\u304C\u30E1\u30F3\u30C6\u30CA\u30FC\u306E\u7DE8\u96C6\u3092\u8A31\u53EF\u3057\u3066\u3044\u307E\u305B\u3093\u3002push \u3057\u3066\u3082 PR \u306B\u306F\u53CD\u6620\u3055\u308C\u307E\u305B\u3093\u3002",
  "ask.changeTitle": "\u3053\u306E PR \u306B\u5909\u66F4\u3092\u9069\u7528\u3057\u307E\u3059\u304B\uFF1F",
  "ask.changeAwaiting": "\u627F\u8A8D\u3092\u5F85\u3063\u3066\u3044\u307E\u3059",
  "ask.changeNew": "\u65B0\u3057\u3044\u30EF\u30FC\u30AF\u30C4\u30EA\u30FC\u3092\u4F5C\u6210\u3057\u3066 {agent} \u304C\u4F5C\u696D",
  "ask.changePush": "\u30B3\u30DF\u30C3\u30C8\u3057\u3066 {repo} \u306E {branch} \u306B\u30D7\u30C3\u30B7\u30E5",
  "ask.changeCommit": "\u30ED\u30FC\u30AB\u30EB\u306B\u30B3\u30DF\u30C3\u30C8",
  "ask.changeApprovePush": "\u627F\u8A8D\u3057\u3066\u30D7\u30C3\u30B7\u30E5\u307E\u3067\u9032\u3081\u308B",
  "ask.changeApprove": "\u627F\u8A8D\u3057\u3066\u4FEE\u6B63\u3092\u958B\u59CB",
  "ask.changeSending": "{agent} \u306B\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u9001\u4FE1\u4E2D\u2026",
  "ask.changeWorking": "\u4F5C\u696D\u4E2D",
  "ask.changeCancelled": "\u5909\u66F4\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u30AD\u30E3\u30F3\u30BB\u30EB\u3057\u307E\u3057\u305F",
  "ask.changeHead": "PR \u304C\u66F4\u65B0\u3055\u308C\u307E\u3057\u305F\u3002\u30EC\u30D3\u30E5\u30FC\u3092\u66F4\u65B0\u3057\u3066\u3001\u3082\u3046\u4E00\u5EA6\u8CEA\u554F\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "ask.changeDone.fetch": "PR \u306E\u6700\u65B0\u30B3\u30DF\u30C3\u30C8\u3092\u53D6\u5F97\u6E08\u307F",
  "ask.changeDone.create": "\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u4F5C\u6210\u6E08\u307F",
  "ask.changeDone.checkout": "PR \u30D6\u30E9\u30F3\u30C1\u3092\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u6E08\u307F",
  "ask.changeDone.send": "\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u9001\u4FE1\u6E08\u307F",
  "ask.changeLocalOnly": "\u30D7\u30C3\u30B7\u30E5\u6A29\u9650\u3092\u78BA\u8A8D\u3067\u304D\u306A\u3044\u305F\u3081\u3001\u5909\u66F4\u306F\u30ED\u30FC\u30AB\u30EB\u306B\u7559\u307E\u308A\u307E\u3059\u3002",
  "ask.changeExisting": "\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9 {name} \u3067\u65B0\u3057\u3044 {agent} \u30BB\u30C3\u30B7\u30E7\u30F3\u304C\u4F5C\u696D",
  "ask.changeBusy": "{agent} \u304C\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3067\u4F5C\u696D\u4E2D\u3067\u3059\u3002\u7D42\u308F\u308B\u3068\u627F\u8A8D\u3067\u304D\u307E\u3059\u3002",
  "ask.changeBehind": "\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9 {workspace} \u304C PR \u3088\u308A\u9045\u308C\u3066\u3044\u307E\u3059\u3002PR \u306E\u6700\u65B0\u30B3\u30DF\u30C3\u30C8\u3092\u53D6\u308A\u8FBC\u3093\u3067\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "ask.changeAhead": "\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306E\u30ED\u30FC\u30AB\u30EB\u30B3\u30DF\u30C3\u30C8 {n} \u4EF6\u3082\u4E00\u7DD2\u306B\u30D7\u30C3\u30B7\u30E5\u3055\u308C\u307E\u3059\u3002",
  "ask.changeDirty": "\u3053\u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306B\u306F\u672A\u30B3\u30DF\u30C3\u30C8\u306E\u5909\u66F4\u304C\u3042\u308A\u307E\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u306F\u30B3\u30DF\u30C3\u30C8\u3057\u306A\u3044\u3088\u3046\u4F1D\u3048\u307E\u3059\u3002",
  "ask.changeExpired": "\u3053\u306E\u63D0\u6848\u306F\u3082\u3046\u627F\u8A8D\u3067\u304D\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u8CEA\u554F\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "ask.changeAgain": "\u627F\u8A8D\u3059\u308B\u307E\u3067\u306B\u5185\u5BB9\u304C\u5909\u308F\u3063\u305F\u305F\u3081\u3001\u9001\u4FE1\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u4E0B\u306E\u5185\u5BB9\u3092\u78BA\u8A8D\u3057\u3066\u3001\u3082\u3046\u4E00\u5EA6\u627F\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "ask.changeNotSaved": "\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u306F\u4F55\u3082\u9001\u4FE1\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "gh.local.step.fetch": "PR \u306E head \u3092\u53D6\u5F97\u4E2D\u2026",
  "gh.local.step.create": "\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u4F5C\u6210\u4E2D\uFF08setup \u5B9F\u884C\u4E2D\uFF09\u2026",
  "gh.local.step.checkout": "PR \u306E\u30D6\u30E9\u30F3\u30C1\u3092\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u4E2D\u2026",
  "gh.local.step.open": "\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u3044\u3066\u3044\u307E\u3059\u2026",
  "gh.local.done": "\u30ED\u30FC\u30AB\u30EB worktree \u3067\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304D\u307E\u3057\u305F\u3002",
  "gh.local.lost": "\u4F5C\u6210\u3057\u305F\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002",
  "gh.local.looking": "PR \u3092\u8ABF\u3079\u3066\u3044\u307E\u3059\u2026",
  "gh.openUrlAria": "\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8 URL",
  "gh.opening": "GitHub \u304B\u3089 PR \u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "gh.opened": "\u65B0\u3057\u3044\u30BF\u30D6\u3067\u958B\u304D\u307E\u3057\u305F\u3002",
  "tabs.aria": "\u30EA\u30B9\u30C8",
  "behavior.title": "\u5909\u308F\u3063\u305F\u52D5\u4F5C",
  "behavior.ask": "\u3053\u306E\u5909\u5316\u306B\u3064\u3044\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u8CEA\u554F",
  "tabs.findings": "\u6307\u6458 {n}",
  "tabs.files": "\u30D5\u30A1\u30A4\u30EB {n}",
  "tabs.conversation": "\u4F1A\u8A71 {n}",
  "order.title": "\u30EC\u30D3\u30E5\u30FC\u9806",
  "order.collapse": "\u30DE\u30C3\u30D7\u3092\u9589\u3058\u308B",
  "order.expand": "\u30DE\u30C3\u30D7\u3092\u958B\u304F",
  "order.current": "\u8868\u793A\u4E2D",
  "order.viewed": "\u78BA\u8A8D\u6E08\u307F",
  "order.more": "\u307B\u304B{n}\u4EF6",
  "order.startTitle": "\u78BA\u8A8D\u3059\u308B\u9806\u756A",
  "order.intro": "\u30DE\u30C3\u30D7\u3067\u5909\u66F4\u30D5\u30A1\u30A4\u30EB\u306E\u3064\u306A\u304C\u308A\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002",
  "order.show": "\u30DE\u30C3\u30D7\u3092\u898B\u308B",
  "order.start": "\u6700\u521D\u306E\u30D5\u30A1\u30A4\u30EB\u3092\u898B\u308B",
  "order.later": "\u5F8C\u3067",
  "order.first": "\u6700\u521D\u306B\u898B\u308B\u3082\u306E",
  "order.types": "\u578B\u3068API",
  "order.typesReason": "\u5909\u66F4\u306E\u57FA\u6E96\u3068\u306A\u308B\u5951\u7D04\u3092\u78BA\u8A8D\u3057\u307E\u3059\u3002",
  "order.core": "\u4E3B\u8981\u306A\u30ED\u30B8\u30C3\u30AF",
  "order.coreReason": "\u52D5\u4F5C\u306E\u5909\u66F4\u3092\u78BA\u8A8D\u3057\u307E\u3059\u3002",
  "order.callers": "\u547C\u3073\u51FA\u3057\u5143",
  "order.callersReason": "\u5909\u66F4\u5F8C\u306E\u52D5\u4F5C\u3092\u4F7F\u3046\u7B87\u6240\u3092\u78BA\u8A8D\u3057\u307E\u3059\u3002",
  "order.tests": "\u30C6\u30B9\u30C8",
  "order.testsReason": "\u691C\u8A3C\u3059\u308B\u30B1\u30FC\u30B9\u3092\u78BA\u8A8D\u3057\u307E\u3059\u3002",
  "order.skim": "\u6D41\u3057\u8AAD\u307F\u3067\u304D\u308B\u30D5\u30A1\u30A4\u30EB",
  "order.skimReason": "\u751F\u6210\u30D5\u30A1\u30A4\u30EB\u3001\u30ED\u30C3\u30AF\u30D5\u30A1\u30A4\u30EB\u3001\u30E2\u30C3\u30AF\u3001\u30B9\u30C8\u30FC\u30EA\u30FC\u3001\u753B\u50CF\u3001\u30EA\u30CD\u30FC\u30E0\u3001\u30A4\u30F3\u30DD\u30FC\u30C8\u5909\u66F4\u3092\u78BA\u8A8D\u3057\u307E\u3059\u3002",
  "files.viewedAria": "GitHub \u3067\u78BA\u8A8D\u6E08\u307F: {path} ({key.viewed})",
  "files.threads": "\u672A\u89E3\u6C7A\u30B9\u30EC\u30C3\u30C9 {n} \u4EF6",
  "agent.choose": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30E2\u30C7\u30EB\u3092\u9078\u629E",
  "agent.openChoice": "{agent} \u3092\u958B\u304F",
  "agent.opening": "{agent} \u3092\u958B\u3044\u3066\u3044\u307E\u3059\u2026",
  "agent.searchChoice": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30E2\u30C7\u30EB\u3092\u691C\u7D22",
  "agent.modelDefault": "\u65E2\u5B9A",
  "agent.effort": "\u63A8\u8AD6\u306E\u5F37\u5EA6",
  "agent.loadingList": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "agent.loadingModels": "\u30E2\u30C7\u30EB\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "agent.modelsMissing": "\u30E2\u30C7\u30EB\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "agent.listMissing": "\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u6E08\u307F\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u53D6\u5F97\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "agent.choiceNext": "\u6B21\u306B\u958B\u304F\u65B0\u3057\u3044\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u9069\u7528\u3057\u307E\u3059\u3002",
  "agent.toolsSettings": "Orca \u306E\u8A2D\u5B9A \u2192 MCP \u30B5\u30FC\u30D0\u30FC\u3067 Verdict \u3092\u6709\u52B9\u306B\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u7121\u52B9\u306E\u5834\u5408\u3001\u56DE\u7B54\u306F\u30BF\u30FC\u30DF\u30CA\u30EB\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "agent.toolsTerminal": "\u56DE\u7B54\u306F\u30BF\u30FC\u30DF\u30CA\u30EB\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002",
  "agent.noChoiceMatches": "\u4E00\u81F4\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3084\u30E2\u30C7\u30EB\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
  "agent.choiceUnavailable": "{agent} \u3092\u958B\u3051\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u6E08\u307F\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044\u3002{detail}",
  "agent.openFailed": "{agent} \u3092\u958B\u3051\u307E\u305B\u3093\u3067\u3057\u305F: {error}",
  "agent.defaultUnknown": "Orca \u306E\u65E2\u5B9A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u78BA\u8A8D\u3067\u304D\u306A\u304B\u3063\u305F\u305F\u3081 ({reason})\u3001\u4F55\u3082\u958B\u3044\u3066\u3044\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u8A66\u3059\u304B\u3001\u30EC\u30D3\u30E5\u30FC\u306E\u30D8\u30C3\u30C0\u30FC\u307E\u305F\u306F Verdict \u306E\u8A2D\u5B9A\u3067\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.modelUnavailable": "{agent} \u3067 {model} \u3092\u4F7F\u3048\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u5225\u306E\u30E2\u30C7\u30EB\u3092\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.launchUnconfirmed": "{agent} \u304C\u8D77\u52D5\u3057\u305F\u304B\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u518D\u8A66\u884C\u306E\u524D\u306B\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.open": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u958B\u304F",
  "agent.openTitle": "\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306E\u305F\u3081\u306B {workspace} \u3067\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30BB\u30C3\u30B7\u30E7\u30F3\u3092\u958B\u59CB\u3057\u307E\u3059 (\u5B9F\u884C\u4E2D\u306A\u3089\u305D\u3053\u3078\u79FB\u52D5)\u3002\u4EE5\u5F8C\u306E\u8CEA\u554F\u306F\u305D\u3053\u3078\u9001\u3089\u308C\u307E\u3059\u3002",
  "agent.chip": "{agent} \xB7 {state}",
  "agent.chipTitle": "\u8CEA\u554F\u3092\u53D7\u3051\u308B {workspace} \u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30BB\u30C3\u30B7\u30E7\u30F3\u3067\u3059\u3002\u62BC\u3059\u3068\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u8868\u793A\u3057\u307E\u3059\u3002",
  "agent.state.working": "\u4F5C\u696D\u4E2D",
  "agent.state.blocked": "\u8981\u5BFE\u5FDC",
  "agent.state.waiting": "\u8981\u5BFE\u5FDC",
  "agent.state.done": "\u5F85\u6A5F\u4E2D",
  "agent.noWorkspace": "{remote, select, none {{repo} \u306E\u3053\u306E PR \u3092\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u3057\u305F Orca \u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u304C\u3042\u308A\u307E\u305B\u3093\u3002\u8FFD\u52A0\u3059\u308B\u304B\u30D5\u30A9\u30EB\u30C0\u30FC\u3092\u958B\u304F\u3068\u3001\u3053\u306E PR \u306B\u3064\u3044\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u8CEA\u554F\u3067\u304D\u307E\u3059\u3002} other {{repo} \u306F\u30EA\u30E2\u30FC\u30C8\uFF08SSH\uFF09\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9 {remote} \u306B\u3057\u304B\u30C1\u30A7\u30C3\u30AF\u30A2\u30A6\u30C8\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002Verdict \u306F\u3053\u306E\u30DE\u30B7\u30F3\u3067\u306E\u307F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068 git \u3092\u5B9F\u884C\u3057\u307E\u3059\u3002\u3053\u306E PR \u306B\u3064\u3044\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u8CEA\u554F\u3059\u308B\u306B\u306F\u3001{repo} \u306E\u30ED\u30FC\u30AB\u30EB\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u8FFD\u52A0\u3057\u3066\u304F\u3060\u3055\u3044\u3002}}",
  "agent.blocked": "{agent} \u304C\u5165\u529B\u3092\u5F85\u3063\u3066\u3044\u307E\u3059",
  "agent.blockedHow": "\u30BF\u30FC\u30DF\u30CA\u30EB\u3067\u56DE\u7B54\u3092\u5F85\u3063\u3066\u3044\u307E\u3059\u3002\u30B9\u30C6\u30FC\u30BF\u30B9\u30D0\u30FC\u306E Verdict \u3092\u30AF\u30EA\u30C3\u30AF\u3059\u308B\u3068\u305D\u306E\u30BF\u30FC\u30DF\u30CA\u30EB\u306B\u79FB\u52D5\u3057\u307E\u3059\u3002",
  "agent.blockedAsk": "{agent} \u304C\u30BF\u30FC\u30DF\u30CA\u30EB\u3067\u56DE\u7B54\u3092\u5F85\u3063\u3066\u3044\u308B\u305F\u3081\u9001\u4FE1\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u305D\u306E\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u958B\u304D\u307E\u3057\u305F\u3002\u56DE\u7B54\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u8CEA\u554F\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.stopped": "{agent} \u306F\u30EC\u30D3\u30E5\u30FC\u3092\u66F8\u304B\u305A\u306B\u505C\u6B62\u3057\u307E\u3057\u305F",
  "agent.exited": "{agent} \u306F\u30EC\u30D3\u30E5\u30FC\u3092\u66F8\u304B\u305A\u306B\u7D42\u4E86\u3057\u307E\u3057\u305F",
  "agent.timeout": "30 \u5206\u7D4C\u3063\u3066\u3082 {agent} \u306E\u30EC\u30D3\u30E5\u30FC\u304C\u3042\u308A\u307E\u305B\u3093",
  "agent.stoppedHow": "{tail, select, none {\u30B9\u30C6\u30FC\u30BF\u30B9\u30D0\u30FC\u306E Verdict \u3092\u30AF\u30EA\u30C3\u30AF\u3057\u3066\u30BF\u30FC\u30DF\u30CA\u30EB\u3067\u7406\u7531\u3092\u78BA\u8A8D\u3057\u3001\u3082\u3046\u4E00\u5EA6\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002} other {\u6700\u5F8C\u306E\u51FA\u529B:\u300C{tail}\u300D\u3002\u30B9\u30C6\u30FC\u30BF\u30B9\u30D0\u30FC\u306E Verdict \u3092\u30AF\u30EA\u30C3\u30AF\u3057\u3066\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u958B\u304D\u3001\u3082\u3046\u4E00\u5EA6\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002}}",
  "agent.gaveUp": "{what}\u3002{how}",
  "agent.questionNoSession": "\u56DE\u7B54\u3067\u304D\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3044\u307E\u305B\u3093\u3002\u30EC\u30D3\u30E5\u30FC\u4E0A\u90E8\u3067\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u958B\u304F\u304B\u8D77\u52D5\u3057\u3066\u3001\u3082\u3046\u4E00\u5EA6\u805E\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.notKept": "Orca \u304C\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8868\u793A\u3059\u308B\u9593\u3001\u3053\u306E\u8CEA\u554F\u3092\u4FDD\u5B58\u3057\u3066\u304A\u3051\u306A\u3044\u305F\u3081\u3001\u9001\u3063\u3066\u3044\u307E\u305B\u3093\u3002\u9078\u629E\u3059\u308B\u884C\u3092\u6E1B\u3089\u3059\u304B\u3001\u8CEA\u554F\u30AB\u30FC\u30C9\u3092\u3044\u304F\u3064\u304B\u9589\u3058\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u805E\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.notShown": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3044\u308B {workspace} \u3092 Orca \u304C\u8868\u793A\u3067\u304D\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u8CEA\u554F\u306F\u9001\u3089\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u805E\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.askUnknown": "\u3053\u306E\u8CEA\u554F\u304C\u5C4A\u3044\u305F\u304B\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3059\u3067\u306B\u53D7\u3051\u53D6\u3063\u3066\u3044\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u78BA\u8A8D\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u805E\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "agent.findingGone": "\u3053\u306E\u6307\u6458\u306F\u30EC\u30D3\u30E5\u30FC\u30D5\u30A1\u30A4\u30EB\u306B\u3082\u3046\u306A\u3044\u305F\u3081\u3001\u8CEA\u554F\u306F\u9001\u3089\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u304D\u76F4\u3057\u3066\u3082\u3046\u4E00\u5EA6\u805E\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
  "statusbar.more": "{text} \xB7 \u307B\u304B {n} \u4EF6",
  "skills.fail.lastLines": "\u6700\u5F8C\u306E\u51FA\u529B:\u300C{tail}\u300D\u3002",
  "skills.refreshing": "\u66F4\u65B0\u4E2D\u2026",
  "skills.opensAgent": "\u5B9F\u884C\u3059\u308B\u3068\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u5148\u306B\u958B\u304D\u307E\u3059",
  "skills.typed": "/ \u5165\u529B\u3067\u5B9F\u884C",
  "skills.typedTitle": "\u30BB\u30C3\u30B7\u30E7\u30F3\u306B /\u540D\u524D \u3092\u5165\u529B\u3057\u305F\u3088\u3046\u306B\u5B9F\u884C\u3057\u307E\u3059\uFF08\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u81EA\u5206\u3067\u547C\u3079\u307E\u305B\u3093\uFF09",
  "skills.fail.gone": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30BF\u30FC\u30DF\u30CA\u30EB\u304C\u9589\u3058\u3089\u308C\u307E\u3057\u305F",
  "skills.fail.notStarted": "1\u5206\u4EE5\u5185\u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u958B\u59CB\u3057\u307E\u305B\u3093\u3067\u3057\u305F",
  "skills.fail.noDone": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C review_skill_done \u306A\u3057\u3067\u7D42\u4E86\u3057\u307E\u3057\u305F\u3002\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\uFF08\u672A\u30B3\u30DF\u30C3\u30C8\u306E\u5909\u66F4\u304C\u3042\u308B\u3068\u5B9F\u884C\u3092\u62D2\u3080\u30B9\u30AD\u30EB\u3082\u3042\u308A\u307E\u3059\uFF09",
  "skills.fail.timeout": "2\u6642\u9593\u4EE5\u5185\u306B\u7D50\u679C\u304C\u5C4A\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
  "skills.fail.lost": "Verdict \u306F\u3053\u306E\u5B9F\u884C\u3067\u4F55\u3092\u9001\u3063\u305F\u304B\u5206\u304B\u3089\u306A\u304F\u306A\u308A\u307E\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u5B9F\u884C\u3057\u3066\u304F\u3060\u3055\u3044",
  "skills.button": "\u30EC\u30D3\u30E5\u30FC\u30B9\u30AD\u30EB",
  "skills.title": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30BB\u30C3\u30B7\u30E7\u30F3\u306E\u30EC\u30D3\u30E5\u30FC\u30B9\u30AD\u30EB\u3092\u9078\u3093\u3067\u3053\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u5B9F\u884C\u3057\u307E\u3059",
  "skills.aria": "\u30EC\u30D3\u30E5\u30FC\u30B9\u30AD\u30EB",
  "skills.loading": "\u4E00\u89A7\u3092\u53D6\u5F97\u4E2D\u2026",
  "skills.refresh": "\u66F4\u65B0",
  "skills.empty": "\u3053\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u304C\u5831\u544A\u3057\u305F\u30EC\u30D3\u30E5\u30FC\u30B9\u30AD\u30EB\u306F\u3042\u308A\u307E\u305B\u3093",
  "skills.run": "\u5B9F\u884C ({n}\u4EF6)",
  "skills.importing": "{name} \u306E\u7D50\u679C\u3092\u53D6\u308A\u8FBC\u307F\u4E2D",
  "skills.importFailed": "\u53D6\u308A\u8FBC\u307F\u306B\u5931\u6557\u3057\u307E\u3057\u305F: {reason}",
  "skills.waitFocus": "{workspace} \u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3092\u958B\u304F\u3068\u7D9A\u3051\u307E\u3059",
  "skills.running": "\u30B9\u30AD\u30EB\u3092\u5B9F\u884C\u4E2D\u3067\u3059",
  "skills.otherReview": "\u30BF\u30D6\u306B\u306F\u73FE\u5728\u3001\u5225\u306E\u30EC\u30D3\u30E5\u30FC\u307E\u305F\u306F\u5225\u306E\u30D5\u30A1\u30A4\u30EB\u304C\u8868\u793A\u3055\u308C\u3066\u3044\u308B\u305F\u3081\u3001\u30B9\u30AD\u30EB\u3092\u9001\u4FE1\u3057\u3066\u3044\u307E\u305B\u3093",
  "skills.mcpHelp": "{server} \u304C\u306A\u3051\u308C\u3070\u3001Orca \u306E MCP \u30B5\u30FC\u30D0\u30FC\u8A2D\u5B9A\u3067\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u306B\u5BFE\u3057\u3066\u6709\u52B9\u306B\u3057\u307E\u3059\u3002\u3053\u3053\u3067\u65B0\u3057\u3044\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u958B\u304D\u3001Claude Code \u306E /mcp \u3067\u63A5\u7D9A\u3092\u78BA\u8A8D\u3057\u3066\u304B\u3089\u66F4\u65B0\u3057\u307E\u3059\u3002",
  "skills.noSession": "\u958B\u3044\u3066\u3044\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30BB\u30C3\u30B7\u30E7\u30F3\u304C\u3042\u308A\u307E\u305B\u3093\u3002\u5148\u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u958B\u304F\u3068\u30B9\u30AD\u30EB\u4E00\u89A7\u304C\u5C4A\u304D\u307E\u3059\u3002",
  "skills.sent": "{agent} \u306B {name} \u3092\u9001\u308A\u307E\u3057\u305F",
  "skills.noReviewMd": "REVIEW.md \u304C\u3042\u308A\u307E\u305B\u3093",
  "skills.noReviewMdWhy": "\u5148\u306B\u8AAD\u3080\u30B3\u30FC\u30C9\u3068\u6D41\u3057\u8AAD\u307F\u3067\u3088\u3044\u30B3\u30FC\u30C9\u3092\u6C7A\u3081\u3066\u304A\u3051\u307E\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u65B0\u3057\u3044\u30EF\u30FC\u30AF\u30C4\u30EA\u30FC\u3067\u30EA\u30DD\u30B8\u30C8\u30EA\u3001\u904E\u53BB\u306E PR\u3001\u81EA\u5206\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u8AAD\u307F\u3001\u4E0B\u66F8\u304D\u3092\u4F5C\u6210\u3057\u307E\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30C8\u30FC\u30AF\u30F3\u3092\u4F7F\u3044\u307E\u3059\u3002",
  "skills.draftReviewMd": "REVIEW.md \u306E\u4E0B\u66F8\u304D\u3092\u4F5C\u6210",
  "skills.addTitle": "REVIEW.md \u306B\u8FFD\u52A0",
  "skills.addWhy": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u65B0\u3057\u3044\u30EF\u30FC\u30AF\u30C4\u30EA\u30FC\u3067 GitHub \u3068 Verdict \u306E\u81EA\u5206\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u8AAD\u307F\u30013 \u4EF6\u4EE5\u4E0A\u306E PR \u3067\u7E70\u308A\u8FD4\u3057\u305F\u6307\u6458\u304C\u3042\u308C\u3070\u6587\u3068\u3057\u3066\u63D0\u6848\u3057\u307E\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30C8\u30FC\u30AF\u30F3\u3092\u4F7F\u3044\u307E\u3059\u3002",
  "skills.addReviewMd": "\u81EA\u5206\u306E\u30EC\u30D3\u30E5\u30FC\u304B\u3089\u8FFD\u52A0\u5185\u5BB9\u3092\u63D0\u6848",
  "skills.addNone": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u8FFD\u52A0\u5185\u5BB9\u3092\u63D0\u6848\u305B\u305A\u306B\u505C\u6B62\u3057\u307E\u3057\u305F",
  "skills.addNoFile": "\u30EA\u30DD\u30B8\u30C8\u30EA\u306E\u65E2\u5B9A\u30D6\u30E9\u30F3\u30C1\u306B REVIEW.md \u304C\u306A\u3044\u305F\u3081\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u958B\u59CB\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "skills.draftAway": "\u3053\u306E\u30EA\u30DD\u30B8\u30C8\u30EA\u3067\u306F REVIEW.md \u306E\u6848\u5185\u3092\u4ECA\u5F8C\u8868\u793A\u3057\u306A\u3044",
  "skills.draftStarted": "\u65B0\u3057\u3044\u30EF\u30FC\u30AF\u30C4\u30EA\u30FC {workspace} \u3067\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C REVIEW.md \u306E\u4F5C\u696D\u3092\u3057\u3066\u3044\u307E\u3059",
  "skills.draftLeft": "{error} \u4E0B\u66F8\u304D\u7528\u306B\u4F5C\u6210\u3057\u305F\u30EF\u30FC\u30AF\u30C4\u30EA\u30FC {workspace} \u306F\u6B8B\u3063\u3066\u3044\u307E\u3059\u3002",
  "skills.draftStarting": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u307E\u3060\u8D77\u52D5\u4E2D\u306E\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u78BA\u8A8D\u3059\u308B\u304B\u30011 \u5206\u5F8C\u306B\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "skills.draftExists": "\u30EA\u30DD\u30B8\u30C8\u30EA\u306E\u30C7\u30D5\u30A9\u30EB\u30C8\u30D6\u30E9\u30F3\u30C1\u306B\u306F\u3059\u3067\u306B REVIEW.md \u304C\u3042\u308B\u305F\u3081\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u8D77\u52D5\u3057\u3066\u3044\u307E\u305B\u3093\u3002",
  "skills.draftNoProject": "\u3053\u306E\u30EA\u30DD\u30B8\u30C8\u30EA\u306E\u30ED\u30FC\u30AB\u30EB Orca \u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u304C\u306A\u3044\u305F\u3081\u3001\u4E0B\u66F8\u304D\u3092\u4F5C\u6210\u3067\u304D\u307E\u305B\u3093\u3002",
  "skills.draftWriting": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C REVIEW.md \u306E\u4F5C\u696D\u3092\u3057\u3066\u3044\u307E\u3059",
  "skills.draftReady": "REVIEW.md \u306E\u63D0\u6848\u304C\u3067\u304D\u307E\u3057\u305F",
  "skills.viewDraft": "\u63D0\u6848\u3092\u898B\u308B",
  "skills.draftStopped": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F REVIEW.md \u3092\u66F8\u304B\u305A\u306B\u6B62\u307E\u308A\u307E\u3057\u305F",
  "skills.draftGone": "\u4E0B\u66F8\u304D\u306F\u3082\u3046\u3042\u308A\u307E\u305B\u3093\u3002",
  "skills.cancel": "\u6B8B\u308A\u3092\u53D6\u308A\u6D88\u3059",
  "skills.chipsAria": "\u30EC\u30D3\u30E5\u30FC\u30B9\u30AD\u30EB\u306E\u5B9F\u884C",
  "skills.chipTitle": "{name} \xB7 {status} \xB7 \u62BC\u3059\u3068\u3053\u306E\u30B9\u30AD\u30EB\u306E\u6307\u6458\u3060\u3051\u3092\u8868\u793A",
  "skills.status.queued": "\u5F85\u6A5F\u4E2D",
  "skills.status.running": "\u5B9F\u884C\u4E2D",
  "skills.status.done": "\u5B8C\u4E86",
  "skills.status.none": "\u6307\u6458\u306A\u3057",
  "skills.status.failed": "\u5931\u6557",
  "skills.status.cancelled": "\u53D6\u308A\u6D88\u3057\u6E08\u307F",
  "git.noPath": "{path} \u306F {ref} \u306B\u3042\u308A\u307E\u305B\u3093",
  "git.notFile": "{path} \u3092\u30D5\u30A1\u30A4\u30EB\u3068\u3057\u3066\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093",
  "agent.ask": "\u8CEA\u554F",
  "agent.askTitle": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306B\u3064\u3044\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30BB\u30C3\u30B7\u30E7\u30F3\u306B\u8CEA\u554F",
  "agent.askPlaceholder": "\u8CEA\u554F (\u30B9\u30EC\u30C3\u30C9\u3068\u30B3\u30FC\u30C9\u3082\u4E00\u7DD2\u306B\u9001\u3089\u308C\u307E\u3059)",
  "agent.askHint": "{agent} \u306B\u9001\u3089\u308C\u3001\u305D\u306E\u30BF\u30FC\u30DF\u30CA\u30EB\u3067\u56DE\u7B54\u3055\u308C\u307E\u3059\u3002",
  "agent.askHintNone": "\u3053\u306E PR \u306E\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u3067\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8D77\u52D5\u3059\u308B\u304B\u3001\u5B9F\u884C\u4E2D\u306E\u3082\u306E\u3092\u4F7F\u3044\u307E\u3059\u3002",
  "agent.send": "\u9001\u4FE1",
  "agent.sentCard": "{agent} \u306B\u9001\u308A\u307E\u3057\u305F\u3002\u56DE\u7B54\u306F\u3053\u306E\u6307\u6458\u306E\u30B9\u30EC\u30C3\u30C9\u306B\u5C4A\u304D\u307E\u3059\u3002",
  "agent.sentTerminal": "{agent} \u306B\u9001\u308A\u307E\u3057\u305F\u3002\u56DE\u7B54\u306F\u30BF\u30FC\u30DF\u30CA\u30EB\u306B\u5C4A\u304D\u307E\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30DC\u30BF\u30F3\u3092\u62BC\u3057\u3066\u8AAD\u3093\u3067\u304F\u3060\u3055\u3044\u3002",
  "ask.waitingReply": "\u56DE\u7B54\u3092\u5F85\u3063\u3066\u3044\u307E\u3059",
  "ask.waiting": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u56DE\u7B54\u4E2D\u2026 ",
  "ask.late": `\u307E\u3060\u3053\u3053\u306B\u56DE\u7B54\u304C\u5C4A\u3044\u3066\u3044\u307E\u305B\u3093\u3002\u30BB\u30C3\u30B7\u30E7\u30F3\u306B ${MCP_NAME2} MCP \u30C4\u30FC\u30EB\u304C\u306A\u3044\u5834\u5408\u3001\u56DE\u7B54\u306F\u30BF\u30FC\u30DF\u30CA\u30EB\u306B\u3042\u308A\u307E\u3059\u3002`,
  "ask.lateRestart": "\u307E\u3060\u3053\u3053\u306B\u56DE\u7B54\u304C\u5C4A\u3044\u3066\u3044\u307E\u305B\u3093\u3002\u3053\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u306F\u3053\u3053\u306B\u56DE\u7B54\u3059\u308B Verdict \u30C4\u30FC\u30EB (review_reply) \u304C\u3067\u304D\u308B\u524D\u306B\u59CB\u307E\u3063\u305F\u306E\u304B\u3082\u3057\u308C\u307E\u305B\u3093\u3002\u305D\u306E\u5834\u5408\u3001\u56DE\u7B54\u306F\u30BF\u30FC\u30DF\u30CA\u30EB\u306B\u3042\u308A\u3001\u30BB\u30C3\u30B7\u30E7\u30F3\u3092\u518D\u8D77\u52D5\u3059\u308B\u3068\u6B21\u304B\u3089\u3053\u3053\u306B\u5C4A\u304D\u307E\u3059\u3002",
  "ask.aboutThread": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306B\u3064\u3044\u3066\u306E\u8CEA\u554F",
  "ask.toSession": "\u30BB\u30C3\u30B7\u30E7\u30F3\u3067\u898B\u308B",
  "ask.more": "\u7D9A\u3051\u3066\u8CEA\u554F (\u3053\u306E\u3084\u308A\u53D6\u308A\u3082\u4E00\u7DD2\u306B\u9001\u3089\u308C\u307E\u3059)",
  "ask.followUp": "\u7D9A\u3051\u3066\u8CEA\u554F",
  "ask.cardAria": "\u9078\u629E\u3057\u305F\u884C\u306B\u3064\u3044\u3066\u306E\u8CEA\u554F",
  "agent.explainFinding": "\u3053\u306E\u6307\u6458\u3092\u8AAC\u660E\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "prs.title": "\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8",
  "prs.requested": "\u30EC\u30D3\u30E5\u30FC\u4F9D\u983C",
  "prs.requestedHint": "\u3042\u306A\u305F\u304B\u30C1\u30FC\u30E0\u306E\u30EC\u30D3\u30E5\u30FC\u3092\u5F85\u3064 PR",
  "prs.mine": "\u81EA\u5206\u306E PR",
  "prs.mineHint": "\u81EA\u5206\u304C\u958B\u3044\u305F PR",
  "prs.unapproved": "\u672A\u627F\u8A8D",
  "prs.unapprovedHint": "\u4ED6\u306E\u4EBA\u306E PR \u306E\u3046\u3061\u3001\u4E0B\u66F8\u304D\u3067\u3082\u627F\u8A8D\u6E08\u307F\u3067\u3082\u306A\u3044\u3082\u306E",
  "prs.wip": "\u4F5C\u696D\u4E2D\u3092\u9664\u5916",
  "prs.wipHint": "{labels} \u30E9\u30D9\u30EB\u306E PR \u3092\u96A0\u3057\u307E\u3059",
  "prs.filters": "\u30D5\u30A3\u30EB\u30BF\u30FC",
  "prs.filterOn": "\u30AA\u30F3",
  "prs.filterOff": "\u30AA\u30D5",
  "prs.showAny": "\u8868\u793A\u3059\u308B PR \xB7 \u8907\u6570\u30AA\u30F3\u306A\u3089\u5408\u308F\u305B\u3066",
  "prs.showNone": "\u8868\u793A\u3059\u308B PR \xB7 \u3059\u3079\u3066\u30AA\u30D5\u306E\u305F\u3081\u958B\u3044\u3066\u3044\u308B PR \u5168\u90E8",
  "prs.narrow": "\u7D5E\u308A\u8FBC\u307F",
  "prs.keep": "{name} \u3092\u4E00\u89A7\u306E\u4E0A\u306B\u51FA\u3059",
  "prs.unkeep": "{name} \u3092\u4E00\u89A7\u306E\u4E0A\u304B\u3089\u5916\u3059",
  "prs.edit": "{name} \u3092\u7DE8\u96C6",
  "prs.editing": "\u300C{name}\u300D\u3092\u7DE8\u96C6",
  "prs.name": "\u540D\u524D",
  "prs.description": "\u8AAC\u660E\uFF08\u30DE\u30A6\u30B9\u3092\u91CD\u306D\u308B\u3068\u8868\u793A\uFF09",
  "prs.condition": "\u5B9F\u969B\u306E\u6761\u4EF6",
  "prs.deleteFilter": "\u30D5\u30A3\u30EB\u30BF\u30FC\u3092\u524A\u9664",
  "prs.deleted": "\u300C{name}\u300D\u3092\u524A\u9664\u3057\u307E\u3057\u305F",
  "prs.noFilters": "\u30D5\u30A3\u30EB\u30BF\u30FC\u304C\u306A\u3044\u305F\u3081\u3001\u30AA\u30FC\u30D7\u30F3\u306A PR \u3092\u3059\u3079\u3066\u8868\u793A\u3057\u307E\u3059",
  "prs.condRequested": "\u3042\u306A\u305F\u304B\u30C1\u30FC\u30E0\u306B\u30EC\u30D3\u30E5\u30FC\u3092\u4F9D\u983C\u3057\u3066\u3044\u308B",
  "prs.condNotRequested": "\u3042\u306A\u305F\u306B\u3082\u30C1\u30FC\u30E0\u306B\u3082\u30EC\u30D3\u30E5\u30FC\u3092\u4F9D\u983C\u3057\u3066\u3044\u306A\u3044",
  "prs.condMine": "\u3042\u306A\u305F\u304C\u4F5C\u6210\u3057\u305F",
  "prs.condOthers": "\u4ED6\u306E\u4EBA\u304C\u4F5C\u6210\u3057\u305F",
  "prs.condDraft": "\u4E0B\u66F8\u304D\u3067\u3042\u308B",
  "prs.condNoDraft": "\u4E0B\u66F8\u304D\u3067\u306F\u306A\u3044",
  "prs.condReview": "\u30EC\u30D3\u30E5\u30FC\u306E\u72B6\u614B\u304C\u6B21\u306E\u3044\u305A\u308C\u304B\uFF1A{states}",
  "prs.condNoReview": "\u30EC\u30D3\u30E5\u30FC\u306E\u72B6\u614B\u304C\u6B21\u306E\u3069\u308C\u3067\u3082\u306A\u3044\uFF1A{states}",
  "prs.condNone": "\u30EC\u30D3\u30E5\u30FC\u306A\u3057",
  "prs.condLabel": "\u6B21\u306E\u30E9\u30D9\u30EB\u306E\u3044\u305A\u308C\u304B\u304C\u3042\u308B\uFF1A{labels}",
  "prs.condNoLabel": "\u6B21\u306E\u30E9\u30D9\u30EB\u304C\u3069\u308C\u3082\u306A\u3044\uFF1A{labels}",
  "prs.ask": "\u8FFD\u52A0\u3001\u5909\u66F4\u3001\u524A\u9664\u3057\u305F\u3044\u5185\u5BB9\u3092\u66F8\u3044\u3066\u304F\u3060\u3055\u3044",
  "prs.askShort": "\u4F55\u3092\u5909\u3048\u307E\u3059\u304B\uFF1F",
  "prs.asking": "\u30D5\u30A3\u30EB\u30BF\u30FC\u3092\u5909\u66F4\u4E2D\u2026",
  "prs.askUnusable": "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u56DE\u7B54\u3092\u4F7F\u3048\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u4F55\u3082\u5909\u66F4\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u5225\u306E\u8A00\u3044\u65B9\u3067\u8A66\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "prs.askUnknown": "GitHub \u306B\u306A\u3044\u30A2\u30AB\u30A6\u30F3\u30C8\u306E\u305F\u3081\u3001\u4F55\u3082\u5909\u66F4\u3057\u3066\u3044\u307E\u305B\u3093\uFF1A{people}",
  "prs.askStale": "\u305D\u306E\u9593\u306B\u30D5\u30A3\u30EB\u30BF\u30FC\u304C\u5909\u308F\u3063\u305F\u305F\u3081\u3001\u4F55\u3082\u5909\u66F4\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u9001\u4FE1\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "prs.askNothing": "\u5909\u66F4\u3059\u308B\u5FC5\u8981\u306F\u3042\u308A\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30D5\u30A3\u30EB\u30BF\u30FC\u306F\u3059\u3067\u306B\u305D\u3046\u306A\u3063\u3066\u3044\u307E\u3059\u3002",
  "prs.checkNames": "GitHub \u306F\u5B58\u5728\u3057\u306A\u3044\u30E9\u30D9\u30EB\u3084\u30D6\u30E9\u30F3\u30C1\u3092\u77E5\u3089\u305B\u306A\u3044\u305F\u3081\u3001\u3064\u3065\u308A\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\uFF1A{names}",
  "prs.added": "\u300C{name}\u300D\u3092\u4F5C\u6210\u3057\u3066\u30AA\u30F3\u306B\u3057\u3001\u4E00\u89A7\u306E\u4E0A\u306B\u51FA\u3057\u307E\u3057\u305F\u3002{description}",
  "prs.addedOnly": "\u300C{name}\u300D\u3092\u4F5C\u6210\u3057\u307E\u3057\u305F\u3002{description}",
  "prs.renamed": "\u300C{old}\u300D\u306E\u540D\u524D\u3092\u300C{name}\u300D\u306B\u5909\u66F4\u3057\u307E\u3057\u305F",
  "prs.changed": "\u300C{name}\u300D\u3092\u5909\u66F4\u3057\u307E\u3057\u305F\u3002{description}",
  "prs.turnedOn": "\u300C{name}\u300D\u3092\u30AA\u30F3\u306B\u3057\u307E\u3057\u305F",
  "prs.turnedOff": "\u300C{name}\u300D\u3092\u30AA\u30D5\u306B\u3057\u307E\u3057\u305F",
  "prs.nowKept": "\u300C{name}\u300D\u3092\u4E00\u89A7\u306E\u4E0A\u306B\u51FA\u3057\u307E\u3057\u305F",
  "prs.nowUnkept": "\u300C{name}\u300D\u3092\u4E00\u89A7\u306E\u4E0A\u304B\u3089\u5916\u3057\u307E\u3057\u305F",
  "prs.reordered": "\u9806\u5E8F\u3092\u5909\u66F4\u3057\u307E\u3057\u305F",
  "prs.left": "\u6B8B\u308A\u306E PR\uFF1A{count} \u4EF6",
  "prs.me": "\u3042\u306A\u305F",
  "prs.condNot": "\u6B21\u306B\u5F53\u3066\u306F\u307E\u3089\u306A\u3044\uFF1A{condition}",
  "prs.condAskedOf": "\u6B21\u306E\u3044\u305A\u308C\u304B\u306B\u30EC\u30D3\u30E5\u30FC\u3092\u4F9D\u983C\u3057\u3066\u3044\u308B\uFF1A{people}",
  "prs.condBy": "\u6B21\u306E\u3044\u305A\u308C\u304B\u304C\u4F5C\u6210\u3057\u305F\uFF1A{people}",
  "prs.condReviewedBy": "\u6B21\u306E\u3044\u305A\u308C\u304B\u304C\u30EC\u30D3\u30E5\u30FC\u3057\u305F\uFF1A{people}",
  "prs.condCommenter": "\u6B21\u306E\u3044\u305A\u308C\u304B\u304C\u30B3\u30E1\u30F3\u30C8\u3057\u305F\uFF1A{people}",
  "prs.condMentions": "\u6B21\u306E\u3044\u305A\u308C\u304B\u3092\u30E1\u30F3\u30B7\u30E7\u30F3\u3057\u3066\u3044\u308B\uFF1A{people}",
  "prs.condAssignee": "\u6B21\u306E\u3044\u305A\u308C\u304B\u304C\u62C5\u5F53\u3057\u3066\u3044\u308B\uFF1A{people}",
  "prs.condPending": "\u30C1\u30A7\u30C3\u30AF\u304C\u7D42\u308F\u3063\u3066\u3044\u306A\u3044\u3001\u307E\u305F\u306F\u306A\u3044",
  "prs.condTitle": "\u30BF\u30A4\u30C8\u30EB\u306B\u6B21\u306E\u3044\u305A\u308C\u304B\u304C\u3042\u308B\uFF1A{words}",
  "prs.condBase": "\u6B21\u306E\u3044\u305A\u308C\u304B\u306E\u30D6\u30E9\u30F3\u30C1\u306B\u30DE\u30FC\u30B8\u3059\u308B\uFF1A{branches}",
  "prs.condCommentsMin": "\u30B3\u30E1\u30F3\u30C8\u304C {count} \u4EF6\u4EE5\u4E0A",
  "prs.condCommentsMax": "\u30B3\u30E1\u30F3\u30C8\u304C {count} \u4EF6\u4EE5\u4E0B",
  "prs.condOpenedBefore": "\u4F5C\u6210\u304B\u3089{time}\u3092\u904E\u304E\u305F",
  "prs.condOpenedWithin": "\u4F5C\u6210\u304C\u76F4\u8FD1{time}\u4EE5\u5185",
  "prs.condUpdatedBefore": "\u6700\u5F8C\u306E\u66F4\u65B0\u304B\u3089{time}\u3092\u904E\u304E\u305F",
  "prs.condUpdatedWithin": "\u66F4\u65B0\u304C\u76F4\u8FD1{time}\u4EE5\u5185",
  "prs.noneLeft": "\u30AA\u30F3\u306E\u30D5\u30A3\u30EB\u30BF\u30FC\u306B\u5408\u3046 PR \u306F\u3042\u308A\u307E\u305B\u3093",
  "prs.refresh": "\u66F4\u65B0",
  "prs.search": "\u30BF\u30A4\u30C8\u30EB\u3001\u756A\u53F7\u3001\u4F5C\u6210\u8005\u3001\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8",
  "prs.refreshFailed": "\u66F4\u65B0\u3067\u304D\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u524D\u56DE\u306E\u4E00\u89A7\u3092\u8868\u793A\u3057\u3066\u3044\u307E\u3059\u3002",
  "prs.loading": "\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "prs.open": "\u30AA\u30FC\u30D7\u30F3",
  "prs.required": "\u30EC\u30D3\u30E5\u30FC\u304C\u5FC5\u8981",
  "prs.approved": "\u627F\u8A8D\u6E08\u307F",
  "prs.passed": "\u30C1\u30A7\u30C3\u30AF\u6210\u529F",
  "prs.running": "\u30C1\u30A7\u30C3\u30AF\u5B9F\u884C\u4E2D",
  "prs.comments": "\u30B3\u30E1\u30F3\u30C8",
  "prs.openedByAt": "{author} \u304C{time}\u306B\u4F5C\u6210",
  "prs.openedAt": "{time}\u306B\u4F5C\u6210",
  "prs.openedBy": "{author} \u304C\u4F5C\u6210",
  "prs.updatedAt": "{time}\u306B\u66F4\u65B0",
  "prs.failed": "\u30C1\u30A7\u30C3\u30AF\u5931\u6557",
  "prs.changes": "\u5909\u66F4\u4F9D\u983C",
  "prs.commits": "\u65B0\u3057\u3044\u30B3\u30DF\u30C3\u30C8",
  "prs.draft": "\u4E0B\u66F8\u304D",
  "prs.opening": "\u958B\u3044\u3066\u3044\u307E\u3059\u2026",
  "prs.openFailed": "\u30EC\u30D3\u30E5\u30FC\u3092\u958B\u3051\u307E\u305B\u3093\u3067\u3057\u305F",
  "prs.more": "\u3082\u3063\u3068\u8AAD\u307F\u8FBC\u3080",
  "prs.partial": "\u4E00\u90E8\u306E\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
  "prs.noMatch": "\u4E00\u81F4\u3059\u308B\u30D7\u30EB\u30EA\u30AF\u30A8\u30B9\u30C8\u304C\u3042\u308A\u307E\u305B\u3093",
  "prs.noAll": "\u958B\u3044\u3066\u3044\u308B PR \u306F\u3042\u308A\u307E\u305B\u3093",
  "prs.hideRepo": "{repo} \u3092\u30B5\u30A4\u30C9\u30D0\u30FC\u304B\u3089\u975E\u8868\u793A",
  "prs.show": "\u8868\u793A",
  "prs.showRepo": "{repo} \u3092\u30B5\u30A4\u30C9\u30D0\u30FC\u306B\u8868\u793A",
  "prs.hiddenRepos": "\u975E\u8868\u793A\u306E\u30EA\u30DD\u30B8\u30C8\u30EA ({count})",
  "prs.allHidden": "\u3059\u3079\u3066\u306E\u30EA\u30DD\u30B8\u30C8\u30EA\u304C\u975E\u8868\u793A\u306B\u306A\u3063\u3066\u3044\u307E\u3059",
  "prs.allHiddenHint": "\u4E0B\u306E\u300C\u975E\u8868\u793A\u306E\u30EA\u30DD\u30B8\u30C8\u30EA\u300D\u304B\u3089\u8868\u793A\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "prs.unreadable": "\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u3078\u306E\u30A2\u30AF\u30BB\u30B9\u6A29\u3092\u78BA\u8A8D\u3057\u3066\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "prs.workspace": "\u3053\u306E\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u306E\u30E1\u30A4\u30F3\u30EF\u30FC\u30AF\u30B9\u30DA\u30FC\u30B9\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002",
  "prs.account": "GitHub \u30A2\u30AB\u30A6\u30F3\u30C8\u304C\u5909\u308F\u308A\u307E\u3057\u305F\u3002\u4E00\u89A7\u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "prs.previous": "\u524D\u3078",
  "prs.next": "\u6B21\u3078",
  "prs.truncated": "Orca \u304C\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u4E00\u89A7\u306E\u4E00\u90E8\u3060\u3051\u3092\u8FD4\u3057\u307E\u3057\u305F\u3002",
  "prs.searchLimit": "\u3053\u3053\u3067\u306F\u3001GitHub \u306F\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u3054\u3068\u306B\u6700\u8FD1\u66F4\u65B0\u3055\u308C\u305F PR \u3092 1,000 \u4EF6\u307E\u3067\u3057\u304B\u8FD4\u3057\u307E\u305B\u3093\u3002"
};

// src/i18n/ko.ts
import { REVIEW_EXT as REVIEW_EXT5, MCP_NAME as MCP_NAME3 } from "../src/build.mjs";
var ko = {
  "toast.accepted": "{n, plural, =1 {\uC218\uB77D\uD588\uC5B4\uC694} other {#\uAC1C \uC218\uB77D\uD588\uC5B4\uC694}} \xB7 {key.undo} \uB418\uB3CC\uB9AC\uAE30",
  "toast.dismissed": "{n, plural, =1 {\uAE30\uAC01\uD588\uC5B4\uC694} other {#\uAC1C \uAE30\uAC01\uD588\uC5B4\uC694}} ({reason}) \xB7 {key.undo} \uB418\uB3CC\uB9AC\uAE30",
  "toast.pressAgain": "\uB9AC\uBDF0\uAC00 \uBC14\uB00C\uC5C8\uC5B4\uC694. \uB2E4\uC2DC \uB20C\uB7EC \uC8FC\uC138\uC694.",
  "toast.backToFinding": "\uC9C0\uC801\uC73C\uB85C \uB3CC\uC544\uC654\uC5B4\uC694.{again, select, true { \uD55C \uBC88 \uB354 \uB204\uB974\uC138\uC694.} other {}}",
  "toast.otherReview": "\uC774 \uD30C\uC77C\uC5D0 \uB2E4\uB978 \uB9AC\uBDF0\uAC00 \uB4E4\uC5B4\uC654\uC5B4\uC694. \uC774\uC804 \uB9AC\uBDF0\uC5D0\uC11C \uC800\uC7A5\uD558\uC9C0 \uC54A\uC740 \uBCC0\uACBD\uC740 \uC62E\uAE30\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "toast.undone": "\uB418\uB3CC\uB838\uC5B4\uC694",
  "toast.undoStale": "\uADF8\uC0AC\uC774 \uD310\uC815\uC774 \uBC14\uB00C\uC5C8\uAC70\uB098 \uC5D0\uC774\uC804\uD2B8\uAC00 \uB2F5\uBCC0\uD574\uC11C \uB418\uB3CC\uB9B4 \uC218 \uC5C6\uC5B4\uC694.",
  "error.openFile": "\uD30C\uC77C\uC744 \uC5F4 \uC218 \uC5C6\uC5B4\uC694: {error}",
  "error.outsideWorkspace": "{path} \uD30C\uC77C\uC740 {workspace} \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4 \uBC16\uC5D0 \uC788\uC5B4\uC694",
  "error.openTerminal": "\uD130\uBBF8\uB110\uC744 \uC5F4 \uC218 \uC5C6\uC5B4\uC694: {error}",
  "error.diff": "\uBCC0\uACBD \uB0B4\uC6A9\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "error.diffMoved": "\uBE0C\uB79C\uCE58\uAC00 \uBC14\uB00C\uC5B4 \uC9C0\uC801\uC774 \uAC00\uB9AC\uD0A4\uB294 \uC904\uC774 \uBCC0\uACBD \uB0B4\uC6A9\uC5D0 \uC5C6\uC5B4\uC694. \uD574\uB2F9 \uD30C\uC77C: {files}",
  "error.tooBig": "\uC9C0\uC801, \uBA54\uBAA8, \uC5F4\uB9B0 \uC785\uB825\uB780\uC758 \uC904\uC744 \uBAA8\uB450 \uB2F4\uC73C\uBA74 \uB9AC\uBDF0 \uD30C\uC77C \uD55C\uB3C4(8 MiB)\uB97C \uB118\uC5B4 \uBCC0\uACBD\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "error.linesTooBig": "\uB9AC\uBDF0 \uD30C\uC77C \uD55C\uB3C4(8 MiB) \uB54C\uBB38\uC5D0 \uB2E4\uC74C \uD30C\uC77C\uC758 \uC904\uC744 \uB2F4\uC9C0 \uBABB\uD588\uC5B4\uC694. {files}",
  "error.mergeTooBig": "\uD0ED\uC758 \uB9AC\uBDF0\uC640 \uB514\uC2A4\uD06C\uC5D0\uC11C \uBCC0\uACBD\uB41C \uD30C\uC77C\uC744 \uD569\uCE58\uBA74 \uB9AC\uBDF0 \uD30C\uC77C \uD55C\uB3C4(8 MiB)\uB97C \uB118\uC5B4\uC694. \uD0ED\uC758 \uB9AC\uBDF0\uB97C \uC720\uC9C0\uD588\uC5B4\uC694. \uD0ED\uC744 \uC800\uC7A5\uD558\uBA74 \uB514\uC2A4\uD06C\uC758 \uBCC0\uACBD \uB0B4\uC6A9\uC744 \uB36E\uC5B4\uC368\uC694.",
  "error.host.timeout": "Verdict \uC6CC\uCEE4\uC758 \uC751\uB2F5\uC774 \uB2A6\uC5B4\uC9C0\uACE0 \uC788\uC5B4\uC694. \uC7A0\uC2DC \uAE30\uB2E4\uB9B0 \uB4A4 \uACC4\uC18D \uC751\uB2F5\uC774 \uC5C6\uC73C\uBA74 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "error.host.consent": "Verdict\uAC00 \uAEBC\uC838 \uC788\uAC70\uB098 \uC774 \uBC84\uC804\uC774 \uC544\uC9C1 \uC2B9\uC778\uB418\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC124\uC815 \u2192 \uD50C\uB7EC\uADF8\uC778\uC5D0\uC11C \uC2B9\uC778\uD55C \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "error.noSource": "\uB9AC\uBDF0\uC5D0 \uC800\uC7A5\uC18C \uC815\uBCF4\uC640 \uD30C\uC77C \uB0B4\uC6A9\uC774 \uBAA8\uB450 \uC5C6\uC5B4\uC694",
  "error.cantShow": "\uC774 \uB9AC\uBDF0 \uD30C\uC77C\uC744 \uD45C\uC2DC\uD560 \uC218 \uC5C6\uC5B4\uC694",
  "error.fixInSource": "\uC18C\uC2A4 \uBCF4\uAE30\uC5D0\uC11C \uACE0\uCE58\uBA74 \uBC14\uB85C \uB2E4\uC2DC \uD45C\uC2DC\uB3FC\uC694.",
  "handoff.sending": "\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC804\uB2EC\uD558\uB294 \uC911",
  "handoff.path.live": "\uC5F4\uB824 \uC788\uB294 \uC138\uC158\uC5D0 \uC804\uB2EC\uD588\uC5B4\uC694",
  "handoff.path.resume": "\uC774\uC804 \uC138\uC158\uC744 \uB2E4\uC2DC \uC5F4\uC5B4 \uC804\uB2EC\uD588\uC5B4\uC694",
  "handoff.path.launch": "\uC0C8 \uC5D0\uC774\uC804\uD2B8\uB97C \uC2DC\uC791\uD574 \uC804\uB2EC\uD588\uC5B4\uC694",
  "handoff.queued": "\uC791\uC5C5 \uC911\uC778 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC804\uB2EC\uD588\uC5B4\uC694. \uC9C4\uD589 \uC911\uC778 \uC791\uC5C5\uC744 \uB9C8\uCE58\uBA74 \uC77D\uC5B4\uC694.",
  "handoff.where": "{path} \xB7 {workspace} \uD130\uBBF8\uB110",
  "handoff.session": "\uC138\uC158 {id}",
  "handoff.showTerminal": "\uD130\uBBF8\uB110 \uBCF4\uAE30",
  "handoff.noSave": "\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC804\uB2EC\uD588\uC5B4\uC694. \uB530\uB85C \uC800\uC7A5\uD560 \uD544\uC694 \uC5C6\uC5B4\uC694.",
  "handoff.unrecorded": "\uB2E4\uC74C \uB9AC\uBDF0\uB97C \uC704\uD574 \uD310\uC815\uC744 \uAE30\uB85D\uD558\uC9C0 \uBABB\uD574, \uC5EC\uAE30\uC11C \uAE30\uAC01\uD55C \uC9C0\uC801\uC774 \uB2E4\uC2DC \uB098\uC62C \uC218 \uC788\uC5B4\uC694.",
  "handoff.failed": '{error, select, none {\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC804\uB2EC\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.} other {\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC804\uB2EC\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}.}} \uC9C1\uC811 \uC804\uB2EC\uD558\uB824\uBA74 \uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC758 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C "review_get_decisions\uB85C \uD310\uC815\uC744 \uC77D\uACE0 \uC218\uB77D\uD55C \uC9C0\uC801\uB9CC \uACE0\uCCD0 \uC918"\uB77C\uACE0 \uB9D0\uD558\uC138\uC694.',
  "handoff.retryInWorkspace": "\uB9AC\uBDF0 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uC5F0 \uB4A4 \uB2E4\uC2DC \uB20C\uB7EC \uC8FC\uC138\uC694.",
  "handoff.notFocused": "\uB9AC\uBDF0 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4({workspace})\uAC00 \uC5F4\uB824 \uC788\uC9C0 \uC54A\uC544 \uC774\uC804 \uC138\uC158\uC5D0 \uC804\uB2EC\uD560 \uC218 \uC5C6\uC5B4\uC694. \uB9AC\uBDF0 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uC5F0 \uB4A4 \uB2E4\uC2DC \uB20C\uB7EC \uC8FC\uC138\uC694.",
  "handoff.otherReview": "\uD30C\uC77C\uC5D0 \uC774\uC81C \uB2E4\uB978 \uB9AC\uBDF0\uAC00 \uB4E4\uC5B4 \uC788\uC5B4\uC11C \uC544\uBB34\uAC83\uB3C4 \uC804\uB2EC\uD558\uAC70\uB098 \uC4F0\uC9C0 \uC54A\uC558\uC5B4\uC694. \uBCF4\uB0B8 \uD310\uC815\uC740 \uC774\uC804 \uB9AC\uBDF0\uC758 \uAC83\uC774\uC5D0\uC694.",
  "handoff.notSubmitted": "\uD310\uC815\uC744 \uB9AC\uBDF0 \uD30C\uC77C\uC5D0 \uAE30\uB85D\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694{detail, select, undefined {} other { \u2014 {detail}}}",
  "handoff.notTyped": "Orca\uAC00 \uC5D0\uC774\uC804\uD2B8 \uD130\uBBF8\uB110\uC5D0 \uC785\uB825\uC744 \uBCF4\uB0B4\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "handoff.unreadable": "\uBCF4\uB0B4\uAE30 \uC9C1\uC804\uC5D0 \uB9AC\uBDF0 \uD30C\uC77C\uC744 \uC77D\uC9C0 \uBABB\uD574\uC11C \uC544\uBB34\uAC83\uB3C4 \uC804\uB2EC\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694",
  "handoff.agentBusy": "\uB9AC\uBDF0\uB97C \uC4F4 \uC5D0\uC774\uC804\uD2B8\uAC00 \uD130\uBBF8\uB110\uC5D0\uC11C \uB2F5\uC744 \uAE30\uB2E4\uB9AC\uACE0 \uC788\uC5B4 \uC804\uB2EC\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "handoff.agentBusyWait": "\uB9AC\uBDF0\uB97C \uC4F4 \uC5D0\uC774\uC804\uD2B8\uAC00 \uD130\uBBF8\uB110\uC5D0\uC11C \uB2F5\uC744 \uAE30\uB2E4\uB9AC\uACE0 \uC788\uC5B4\uC694. \uB2F5\uD558\uBA74 \uC804\uB2EC\uD560\uAC8C\uC694",
  "handoff.noFile": `\uC5F4\uB9B0 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC5D0\uC11C \uC774 \uB9AC\uBDF0\uC640 \uC81C\uBAA9\xB7\uC9C0\uC801\uC774 \uAC19\uC740 ${REVIEW_EXT5} \uD30C\uC77C\uC744 \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694`,
  "handoff.choose": "\uC774 \uB9AC\uBDF0\uAC00 \uD30C\uC77C {n}\uAC1C\uC5D0 \uC788\uC5B4\uC694. \uC774 \uD0ED\uC774 \uC5F0 \uD30C\uC77C\uC744 \uACE0\uB974\uC138\uC694. Verdict\uB294 \uACE0\uB978 \uD30C\uC77C\uB9CC \uC77D\uACE0 \uC368\uC694",
  "handoff.olderTab": "\uC774 \uD0ED\uC740 \uC774\uC804 \uBC84\uC804\uC758 Verdict\uC5D0\uC11C \uC5F4\uB824 \uC0C8 \uC804\uB2EC \uC694\uCCAD\uACFC \uAD6C\uBD84\uD560 \uC218 \uC5C6\uC5B4\uC694. \uD0ED\uC744 \uB2E4\uC2DC \uBD88\uB7EC\uC628 \uB4A4 \uB2E4\uC2DC \uBCF4\uB0B4\uAC70\uB098 \uC694\uCCAD\uD558\uC138\uC694.",
  "sync.changed": "\uB514\uC2A4\uD06C\uC5D0\uC11C \uB9AC\uBDF0 \uD30C\uC77C\uC774 \uBC14\uB00C\uC5C8\uC5B4\uC694.",
  "sync.reload": "\uB514\uC2A4\uD06C\uC5D0\uC11C \uB2E4\uC2DC \uBD88\uB7EC\uC624\uAE30",
  "sync.backup": "\uD0ED\uC5D0 \uC788\uB358 \uB0B4\uC6A9\uC740 {path}\uC5D0 \uBCF4\uAD00\uD588\uC5B4\uC694.",
  "sync.readOnly": "Orca\uAC00 \uC774 \uB9AC\uBDF0\uB97C \uC77D\uAE30 \uC804\uC6A9\uC73C\uB85C \uC5F4\uC5B4\uC11C \uC800\uC7A5\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "handoff.notThisFile": "\uB9AC\uBDF0 \uD30C\uC77C\uC774 \uBC14\uB00C\uC5C8\uAC70\uB098 \uC62E\uACA8\uC838 \uD0ED\uC758 \uB0B4\uC6A9\uACFC \uB2EC\uB77C\uC694({files}). \uD0ED\uC744 \uC800\uC7A5\uD558\uAC70\uB098 \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "handoff.rebind": "\uC774 \uD0ED\uC758 \uB9AC\uBDF0 \uD30C\uC77C \uC5F0\uACB0\uC774 \uB04A\uACBC\uC5B4\uC694. Verdict\uAC00 \uB2E4\uC2DC \uC2DC\uC791\uB410\uAC70\uB098 \uD30C\uC77C\uC774 \uC62E\uACA8\uC9C0\uAC70\uB098 \uC0AD\uC81C\uB410\uC744 \uC218 \uC788\uC5B4\uC694. \uD30C\uC77C\uC744 \uB2E4\uC2DC \uCC3E\uACE0 \uC788\uC73C\uB2C8 \uD55C \uBC88 \uB354 \uC2DC\uB3C4\uD558\uC138\uC694.",
  "handoff.reopen": "\uC774 \uD0ED\uC774 \uC5F4\uC5C8\uB358 \uB9AC\uBDF0 \uD30C\uC77C\uC744 \uB354 \uC774\uC0C1 \uCC3E\uC744 \uC218 \uC5C6\uC5B4\uC694({files}). \uB9AC\uBDF0 \uD30C\uC77C\uC744 \uB2E4\uC2DC \uC5EC\uC138\uC694",
  "handoff.duplicate": "\uC774 \uD310\uC815\uC740 \uC774\uBBF8 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC804\uB2EC\uD588\uC5B4\uC694",
  "handoff.unsure": "\uC751\uB2F5 \uB300\uAE30 \uC2DC\uAC04\uC774 \uC9C0\uB0AC\uC9C0\uB9CC \uC804\uB2EC\uC740 \uC9C4\uD589 \uC911\uC77C \uC218 \uC788\uC5B4\uC694. \uB2E4\uC2DC \uBCF4\uB0B4\uAE30 \uC804\uC5D0 \uC804\uB2EC \uC5EC\uBD80\uB97C \uD655\uC778\uD558\uC138\uC694. \uAC19\uC740 \uC694\uCCAD\uC740 \uC911\uBCF5 \uC804\uB2EC\uD558\uC9C0 \uC54A\uC544\uC694.",
  "handoff.check": "\uD655\uC778",
  "handoff.stillGoing": "\uD310\uC815\uC740 \uB9AC\uBDF0 \uD30C\uC77C\uC5D0 \uC800\uC7A5\uD588\uC5B4\uC694. \uC5D0\uC774\uC804\uD2B8\uAC00 \uBC1B\uC73C\uBA74 \uC5EC\uAE30\uC5D0 \uD45C\uC2DC\uB3FC\uC694.",
  "handoff.notLanded": "\uD310\uC815\uC744 \uB9AC\uBDF0 \uD30C\uC77C\uC5D0 \uAE30\uB85D\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uD0ED\uC5D0 \uB0A8\uC544 \uC788\uC73C\uB2C8 \uB2E4\uC2DC \uBCF4\uB0B4\uC138\uC694.",
  "handoff.sentChip": "\uC804\uB2EC \uC644\uB8CC \xB7 {agent} \uC791\uC5C5 \uC911 \xB7 {time}",
  "handoff.recalled": "\uC804\uB2EC \uC911\uC5D0 \uD0ED\uC774 \uB2EB\uD614\uC5B4\uC694. \uD30C\uC77C\uC5D0 \uC5C6\uB358 \uD310\uB2E8\uC744 \uB418\uC0B4\uB838\uC73C\uB2C8 \uB2E4\uC2DC \uBCF4\uB0B4\uC138\uC694.",
  "handoff.nothingLeft": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uBC1B\uAE30 \uC804\uC5D0 \uC774\uBC88 \uD310\uB2E8\uC774 \uBAA8\uB450 \uCDE8\uC18C\uB3FC\uC11C \uC544\uBB34\uAC83\uB3C4 \uC804\uB2EC\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "handoff.notKept": "\uC804\uB2EC \uC911\uC5D0 \uC4F8 \uD310\uB2E8\uC758 \uC0AC\uBCF8\uC744 \uBCF4\uAD00\uD558\uC9C0 \uBABB\uD574\uC11C \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uD310\uB2E8\uC740 \uC800\uC7A5\uB418\uC9C0 \uC54A\uC740 \uCC44\uB85C \uD0ED\uC5D0 \uB0A8\uC544 \uC788\uC73C\uB2C8, \uD0ED\uC744 \uC800\uC7A5\uD55C \uB4A4 \uB2E4\uC2DC \uBCF4\uB0B4\uC138\uC694.",
  "handoff.unsentHint": "\uB05D\uB098\uC9C0 \uC54A\uC740 \uC804\uB2EC\uC5D0 \uC788\uB358 \uB0B4\uC6A9\uC774\uC5D0\uC694. \uB9AC\uBDF0\uC5D0 \uB418\uB3CC\uB824 \uB123\uC744 \uC218 \uC5C6\uC73C\uB2C8, \uD544\uC694\uD55C \uB0B4\uC6A9\uC744 \uBCF5\uC0AC\uD55C \uB4A4 \uBC84\uB9AC\uC138\uC694.",
  "handoff.resend": "\uBCC0\uACBD {n}\uAC1C \uB2E4\uC2DC \uBCF4\uB0B4\uAE30",
  "handoff.sent": "\uC804\uB2EC \uC644\uB8CC",
  "handoff.again": "\uC218\uC815 {n}\uAC74 \uB2E4\uC2DC \uC694\uCCAD",
  "handoff.working": "{agent} \uC5D0\uC774\uC804\uD2B8\uAC00 \uC544\uC9C1 \uC791\uC5C5 \uC911\uC774\uC5D0\uC694. \uBA48\uCD94\uBA74 \uB2E4\uC2DC \uC694\uCCAD\uD558\uC138\uC694.",
  "worker.noWorkspace": "\uB9AC\uBDF0\uC758 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C Orca\uC5D0\uC11C \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "worker.restarted": "Verdict \uC6CC\uCEE4\uAC00 \uB2E4\uC2DC \uC2DC\uC791\uB3FC\uC11C \uC911\uB2E8\uB410\uC5B4\uC694",
  "handoff.restarted": "\uC804\uB2EC\uD558\uB294 \uC911\uC5D0 Verdict \uC6CC\uCEE4\uAC00 \uB2E4\uC2DC \uC2DC\uC791\uB410\uC5B4\uC694. \uC5D0\uC774\uC804\uD2B8\uAC00 \uC774\uBBF8 \uBC1B\uC558\uC744 \uC218 \uC788\uC5B4\uC694. \uB2E4\uC2DC \uBCF4\uB0B4\uAE30 \uC804\uC5D0 \uD655\uC778\uD558\uC138\uC694.",
  "handoff.unknown": "\uC804\uB2EC\uB410\uB294\uC9C0 Verdict\uAC00 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC5D0\uC774\uC804\uD2B8\uAC00 \uC774\uBBF8 \uD310\uC815\uC744 \uBC1B\uC558\uC744 \uC218 \uC788\uC5B4\uC694. \uB2E4\uC2DC \uBCF4\uB0B4\uAE30 \uC804\uC5D0 \uC5D0\uC774\uC804\uD2B8 \uD130\uBBF8\uB110\uC744 \uBCF4\uC138\uC694.",
  "cli.notFound": "{agent, select, codex {codex} other {claude}} CLI\uB97C \uCC3E\uC744 \uC218 \uC5C6\uC5B4\uC694. \uAC80\uC0C9 \uC704\uCE58: {where}",
  "cli.inCheckout": "\uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4 \uC548\uC5D0 \uC788\uB294 {cli} CLI\uB294 \uC2E4\uD589\uD560 \uC218 \uC5C6\uC5B4\uC694. \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4 \uBC16\uC758 CLI \uACBD\uB85C\uB97C \uC124\uC815\uD558\uC138\uC694.",
  "cli.signedOut": "{agent, select, codex {codex} other {claude}} CLI\uC5D0 \uB85C\uADF8\uC778\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "cli.error": "{agent, select, codex {codex} other {claude}} CLI \uC624\uB958: {error}",
  "cli.codexOld": "\uC124\uBA85\uACFC \uD655\uC778\uC5D0\uB294 codex {min} \uC774\uC0C1\uC774 \uD544\uC694\uD574\uC694 (\uD604\uC7AC: {version})",
  "cli.mcpList": "codex\uC758 MCP \uC11C\uBC84 \uBAA9\uB85D\uC744 \uC77D\uC9C0 \uBABB\uD574 \uC2E4\uD589\uC744 \uC911\uB2E8\uD588\uC5B4\uC694. \uC624\uB958: {error}",
  "cli.mcpChanged": "codex \uC2DC\uC791 \uC911 MCP \uC11C\uBC84 \uBAA9\uB85D\uC774 \uBC14\uB00C\uC5C8\uAC70\uB098 \uBAA9\uB85D\uC744 \uB2E4\uC2DC \uC77D\uC9C0 \uBABB\uD574 \uC2E4\uD589\uC744 \uC911\uB2E8\uD588\uC5B4\uC694.",
  "cli.tempFile": "\uC784\uC2DC \uD3F4\uB354\uC5D0 \uC4F0\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "cli.failing": "{agent, select, codex {codex} other {claude}} CLI\uC5D0\uC11C \uC624\uB958\uAC00 \uACC4\uC18D \uBC1C\uC0DD\uD574\uC694. \uC624\uB958: {error}",
  "aria.changes": "\uBCC0\uACBD \uB0B4\uC6A9",
  "aria.walk": "\uB2E8\uACC4\uBCC4 \uC124\uBA85",
  "list.expand": "\uC9C0\uC801 \uBAA9\uB85D \uD3BC\uCE58\uAE30",
  "list.collapse": "\uC9C0\uC801 \uBAA9\uB85D \uC811\uAE30",
  "finish": "\uB9AC\uBDF0 \uC644\uB8CC",
  "progress.decided": "\uD310\uC815 {decided}/{total}",
  "progress.left": "{label} {n}\uAC1C \uB0A8\uC74C",
  "header.status": "\uC0C1\uD0DC {status}",
  "reviewStatus.submitted": "\uC81C\uCD9C \uC644\uB8CC",
  "reviewStatus.fixing": "\uC218\uC815 \uC911",
  "reviewStatus.done": "\uC644\uB8CC",
  "view.settings": "\uBCF4\uAE30 \uC124\uC815",
  "focus.label": "\uC9D1\uC911 \uBCF4\uAE30",
  "focus.title": "\uC9C0\uAE08 \uBCFC \uACF3\uB9CC \uBC1D\uAC8C \uBCF4\uC5EC \uC918\uC694",
  "focus.on": "\uC9D1\uC911 \uBCF4\uAE30: \uCF2C",
  "focus.off": "\uC9D1\uC911 \uBCF4\uAE30: \uB054",
  "forms.label": "\uC11C\uC2DD \uBCC0\uACBD \uC811\uAE30",
  "forms.help": "\uACF5\uBC31, \uC904\uBC14\uAFC8, \uB530\uC634\uD45C\uB9CC \uBC14\uB010 \uC904\uC744 \uC811\uACE0 \uC774\uAC83\uB9CC \uBCF4\uC5EC \uC918\uC694",
  "forms.off": "\uB054",
  "forms.lines": "\uC904 \uC218",
  "forms.code": "\uCF54\uB4DC \uCCAB \uC904",
  "forms.row": "\uC11C\uC2DD\uB9CC \uBC14\uB010 {n}\uC904",
  "forms.checking": "\uBC14\uB010 {n}\uC904\uC774 \uC11C\uC2DD\uB9CC \uBC14\uB00C\uC5C8\uB294\uC9C0 \uD655\uC778 \uC911\u2026",
  "forms.open": "\uC774 \uC904 \uD3BC\uCE58\uAE30",
  "forms.only": "{what}\uB9CC \uBC14\uB01C",
  "forms.many": "{n}\uC904: {why}",
  "forms.counts": "\uC9C0\uC6B4 \uC904 {del}\uAC1C, \uB354\uD55C \uC904 {add}\uAC1C",
  "forms.list": "{list}, {next}",
  "forms.tip": "\uCF54\uB4DC\uAC00 \uD558\uB294 \uC77C\uC740 \uAC19\uC544\uC11C \uC811\uC5C8\uC5B4\uC694. \uB204\uB974\uBA74 \uD3BC\uCCD0\uC838\uC694.",
  "forms.tipSpaces": "\uC904 \uC55E\uB4A4\uC758 \uACF5\uBC31\uACFC \uD0ED\uB9CC \uBC14\uB00C\uC5B4\uC11C \uC811\uC5C8\uC5B4\uC694. \uB204\uB974\uBA74 \uD3BC\uCCD0\uC838\uC694.",
  "forms.kind.indent": "\uB4E4\uC5EC\uC4F0\uAE30",
  "forms.kind.spaces": "\uACF5\uBC31",
  "forms.kind.breaks": "\uC904\uBC14\uAFC8",
  "forms.kind.commas": "\uC27C\uD45C",
  "forms.kind.semicolons": "\uC138\uBBF8\uCF5C\uB860",
  "forms.kind.quotes": "\uB530\uC634\uD45C",
  "forms.kind.parens": "\uAD04\uD638",
  "forms.kind.more": "\uADF8 \uBC16\uC758 \uC11C\uC2DD",
  "forms.file": "\uC11C\uC2DD\uB9CC \uBC14\uB01C",
  "diff.unified": "\uD1B5\uD569",
  "diff.split": "\uBD84\uD560",
  "meter.aria": "\uD310\uC815 \uC9C4\uD589",
  "narrow.folded": "\uCC3D\uC774 \uC881\uC544 \uBAA9\uB85D\uC744 \uC811\uC5C8\uC5B4\uC694. \u2261\uB098 {key.list}\uB97C \uB20C\uB7EC \uB2E4\uC2DC \uC5EC\uC138\uC694.",
  "narrow.split": "\uCC3D\uC774 \uC881\uC544\uC694. \u2261\uB098 {key.list}\uB85C \uBAA9\uB85D\uC744 \uC811\uAC70\uB098 {key.layout}\uB85C \uD1B5\uD569 \uBCF4\uAE30\uB85C \uBC14\uAFB8\uC138\uC694.",
  "diff.loading": "\uBCC0\uACBD \uB0B4\uC6A9\uC744 \uBD88\uB7EC\uC624\uB294 \uC911\u2026",
  "file.added": "\uC0C8 \uD30C\uC77C",
  "file.untracked": "\uC0C8 \uD30C\uC77C \xB7 Git \uCD94\uC801 \uC804",
  "file.deleted": "\uC0AD\uC81C\uB41C \uD30C\uC77C",
  "file.open": "\u2197 \uD30C\uC77C \uC5F4\uAE30",
  "file.openAria": "\uD30C\uC77C \uC5F4\uAE30: {path}",
  "file.differs": "\uB514\uC2A4\uD06C\uC5D0 \uC788\uB294 {path} \uD30C\uC77C\uC740 \uC5EC\uAE30 \uBCF4\uC774\uB294 \uBC84\uC804\uACFC \uB2EC\uB77C\uC694. \uADF8\uB798\uB3C4 \uC5F4\uB824\uBA74 \uD55C \uBC88 \uB354 \uB204\uB974\uC138\uC694.",
  "file.missing": "\uC774 \uCCB4\uD06C\uC544\uC6C3\uC758 \uB514\uC2A4\uD06C\uC5D0 {path} \uD30C\uC77C\uC774 \uC5C6\uC5B4\uC11C \uC5F4 \uC218 \uC5C6\uC5B4\uC694.",
  "file.unread": "\uD55C \uBC88 \uB354 \uB204\uB974\uBA74 \uB514\uC2A4\uD06C\uC758 {path} \uD30C\uC77C\uC744 \uC5F4\uC5B4\uC694. \uC5EC\uAE30\uC11C \uC77D\uC9C0 \uBABB\uD574 \uAC19\uC740 \uBC84\uC804\uC778\uC9C0 \uBE44\uAD50\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "step.claim": "\uC8FC\uC7A5",
  "step.code": "\uCF54\uB4DC",
  "step.path": "\uACBD\uB85C",
  "steps.aria": "\uC124\uBA85 \uB2E8\uACC4",
  "check.failed": "\uAC80\uC99D \uC2E4\uD328: {reason}",
  "check.noFile": "\uD30C\uC77C \uC5C6\uC74C",
  "check.missingAt": "{what} ({ref}:{path})",
  "check.noLines": "{range}\uD589\uC774 \uC5C6\uC5B4\uC694. \uD30C\uC77C\uC740 {n}\uD589\uC774\uC5D0\uC694.",
  "check.mismatch": "{line}\uD589\uC758 \uCF54\uB4DC\uAC00 \uC778\uC6A9\uD55C \uB0B4\uC6A9\uACFC \uB2EC\uB77C\uC694.",
  "check.unconfirmed": "\uC0C8\uB85C\uACE0\uCE68 \uD6C4\uC5D0\uB3C4 \uC9C0\uC801 \uC704\uCE58\uB97C \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "walk.done": "\uC124\uBA85\uC744 \uB2E4 \uBD24\uC5B4\uC694. \uC774\uC81C \uD310\uC815\uD574 \uC8FC\uC138\uC694",
  "walk.where": "\uB2E8\uACC4 {at}/{n} \xB7 {place}",
  "walk.prev": "\u2190 \uC774\uC804",
  "walk.close": "\uC124\uBA85 \uB2EB\uAE30",
  "walk.next": "\uB2E4\uC74C \u2192",
  "walk.back": "\uBCC0\uACBD \uB0B4\uC6A9\uC73C\uB85C \uC774\uB3D9",
  "walk.unreadable": "// {ref}:{path}\uB97C \uC77D\uC744 \uC218 \uC5C6\uC5B4\uC694: {error}",
  "cited.several": "{path}\uB85C \uB05D\uB098\uB294 \uD30C\uC77C\uC774 {n}\uAC1C \uC788\uC5B4\uC694. \uC9C0\uAE08 \uBCF4\uB294 \uD30C\uC77C:",
  "cited.partial": "{path}\uB85C \uB05D\uB098\uB294 \uD30C\uC77C\uC744 {n}\uAC1C \uCC3E\uC558\uC5B4\uC694. GitHub\uAC00 \uD30C\uC77C \uBAA9\uB85D\uC744 \uC77C\uBD80\uB9CC \uBCF4\uB0B4\uC11C \uB354 \uC788\uC744 \uC218 \uC788\uC5B4\uC694. \uC9C0\uAE08 \uBCF4\uB294 \uD30C\uC77C:",
  "cited.none": "\uC774 \uCEE4\uBC0B\uC5D0\uB294 {path}\uB85C \uB05D\uB098\uB294 \uD30C\uC77C\uC774 \uC5C6\uC5B4\uC694",
  "cited.truncated": "GitHub\uAC00 \uD30C\uC77C \uBAA9\uB85D\uC744 \uC77C\uBD80\uB9CC \uBCF4\uB0C8\uACE0, \uADF8 \uC548\uC5D0\uB294 {path}\uB85C \uB05D\uB098\uB294 \uD30C\uC77C\uC774 \uC5C6\uC5B4\uC694",
  "cited.browse": "GitHub\uC5D0\uC11C \uD30C\uC77C \uCC3E\uC544\uBCF4\uAE30",
  "walk.liveTag": "\uC989\uC11D \uC124\uBA85",
  "walk.liveTagTitle": "\uC9C8\uBB38\uC5D0 \uB9DE\uCDB0 \uBC14\uB85C \uB9CC\uB4E0 \uC124\uBA85\uC774\uC5D0\uC694. \uC5D0\uC774\uC804\uD2B8\uAC00 \uC791\uC131\uD55C \uC124\uBA85 \uB2E8\uACC4\uC640\uB294 \uBCC4\uAC1C\uC608\uC694.",
  "symbols.definitions": "\uC815\uC758",
  "symbols.searching": "\uC815\uC758\uB97C \uCC3E\uB294 \uC911",
  "symbols.usages": "\uD655\uC778\uB41C \uC0AC\uC6A9\uCC98",
  "symbols.searchingUsages": "{name}\uC758 \uC0AC\uC6A9\uCC98\uB97C \uCC3E\uB294 \uC911",
  "symbols.progress": "\uD30C\uC77C {files}\uAC1C \uC911 {done}\uAC1C \uD655\uC778",
  "symbols.done": "\uAC80\uC0C9\uC744 \uB9C8\uCCE4\uC5B4\uC694.",
  "symbols.more": "\uD30C\uC77C {files}\uAC1C \uC911 {done}\uAC1C\uAE4C\uC9C0 \uD655\uC778\uD558\uACE0 \uD55C\uB3C4\uC5D0\uC11C \uBA48\uCDC4\uC5B4\uC694. \uC0AC\uC6A9\uCC98\uAC00 \uB354 \uC788\uC744 \uC218 \uC788\uC5B4\uC694.",
  "symbols.keepSearching": "\uACC4\uC18D \uCC3E\uAE30",
  "symbols.memory": "\uBA54\uBAA8\uB9AC \uD55C\uB3C4\uC5D0 \uB3C4\uB2EC\uD574 \uC77C\uCC0D \uBA48\uCDC4\uC5B4\uC694. \uC0AC\uC6A9\uCC98\uAC00 \uB354 \uC788\uC744 \uC218 \uC788\uC5B4\uC694.",
  "symbols.prOnly": "\uC774 PR\uC758 \uCEE4\uBC0B\uC774 \uB85C\uCEEC \uD074\uB860\uC5D0 \uC5C6\uC5B4\uC11C \uC774 PR\uC758 \uD30C\uC77C\uB9CC \uD655\uC778\uD588\uC5B4\uC694.",
  "symbols.prLimit": "\uC774 PR\uC758 \uCEE4\uBC0B\uC774 \uB85C\uCEEC \uD074\uB860\uC5D0 \uC5C6\uC5B4\uC11C GitHub\uC5D0\uC11C \uD30C\uC77C\uC744 80\uAC1C\uAE4C\uC9C0\uB9CC \uC77D\uC5C8\uC5B4\uC694. \uC0AC\uC6A9\uCC98\uAC00 \uB354 \uC788\uC744 \uC218 \uC788\uC5B4\uC694.",
  "symbols.unsure": "\uC774\uB984\uC774 \uAC19\uC740 {n}\uACF3\uC740 \uAC19\uC740 \uB300\uC0C1\uC778\uC9C0 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "symbols.library": "{name}\uC740(\uB294) \uC774 \uC800\uC7A5\uC18C \uBC16\uC758 {library}\uC5D0 \uC815\uC758\uB418\uC5B4 \uC788\uC5B4\uC694.",
  "symbols.unknown": "{name}\uC758 \uC815\uC758\uB97C \uD655\uC778\uD560 \uC218 \uC5C6\uC5B4\uC694. \uD0C0\uC785\uC774 \uC5C6\uAC70\uB098 \uC5EC\uAE30\uC11C \uC54C \uC218 \uC5C6\uC5B4\uC694.",
  "symbols.noType": "{name}\uC758 \uD0C0\uC785\uC744 \uD655\uC778\uD560 \uC218 \uC5C6\uC5B4\uC694.",
  "symbols.unknownLimit": "\uD30C\uC77C\uACFC \uBA54\uBAA8\uB9AC \uD55C\uB3C4 \uC548\uC5D0\uC11C {name}\uC758 \uC815\uC758\uB97C \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "symbols.unknownPr": "{name}\uC758 \uC815\uC758\uB97C \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC774 PR\uC758 \uCEE4\uBC0B\uC774 \uB85C\uCEEC \uD074\uB860\uC5D0 \uC5C6\uC73C\uBA74 \uAC80\uC0C9 \uD55C \uBC88\uC5D0 GitHub\uC5D0\uC11C \uD30C\uC77C\uC744 80\uAC1C\uAE4C\uC9C0\uB9CC \uC77D\uC5B4\uC694.",
  "symbols.none": "'{name}'\uC758 \uC815\uC758\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "symbols.noUsages": "'{name}'\uC758 \uC0AC\uC6A9\uCC98\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "symbols.noPreview": "\uD30C\uC77C\uC744 \uC77D\uC744 \uC218 \uC5C6\uC5B4\uC694.",
  "symbols.language": "{file}: \uC544\uC9C1 \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uC5B8\uC5B4\uC608\uC694. \uC815\uC758\uC640 \uC0AC\uC6A9\uCC98\uB294 TypeScript\uC640 JavaScript\uC5D0\uC11C \uCC3E\uC744 \uC218 \uC788\uC5B4\uC694.",
  "symbols.failed": "\uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "symbols.stopped": "\uAC80\uC0C9\uC744 \uBA48\uCDC4\uC5B4\uC694.",
  "symbols.back": "\uB4A4\uB85C",
  "symbols.leave": "\uBCF4\uB358 \uC904\uB85C \uB3CC\uC544\uAC00\uAE30",
  "symbols.went": "{place}(\uC73C)\uB85C \uC774\uB3D9\uD588\uC5B4\uC694",
  "symbols.pickName": "\uCF54\uB4DC\uC5D0\uC11C \uC774\uB984\uC744 \uBA3C\uC800 \uD074\uB9AD\uD55C \uB4A4 F12\uB97C \uB204\uB974\uC138\uC694",
  "history.title": "\uC904 \uD788\uC2A4\uD1A0\uB9AC",
  "history.count": "\uCEE4\uBC0B {n}\uAC1C",
  "history.reading": "\uC774 \uC904\uC758 \uD788\uC2A4\uD1A0\uB9AC\uB97C \uC77D\uB294 \uC911\u2026",
  "history.new": "{pr, select, yes {\uC774 PR} other {\uC774 \uBCC0\uACBD}}\uC5D0\uC11C \uC774 \uC790\uB9AC\uC5D0 \uC0C8\uB85C \uB4E4\uC5B4\uC628 \uC904\uC774\uB77C \uC774 \uC790\uB9AC\uC758 \uC774\uC804 \uD788\uC2A4\uD1A0\uB9AC\uB294 \uC5C6\uC5B4\uC694.",
  "history.own": "{pr, select, yes {\uC774 PR} other {\uC774 \uBCC0\uACBD}}\uC5D0\uC11C \uC0C8\uB85C \uCD94\uAC00\uB41C \uC904\uC774\uC5D0\uC694. \uC774 \uC904\uC744 \uBC14\uAFBC \uCEE4\uBC0B\uB9CC \uBCF4\uC5EC\uC694.",
  "history.none": "\uC774 \uC904\uC744 \uBC14\uAFBC \uCEE4\uBC0B\uC744 \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "history.noClone": "GitHub\uC5D0\uC11C \uAC01 \uC904\uC758 \uB9C8\uC9C0\uB9C9 \uCEE4\uBC0B\uB9CC \uAC00\uC838\uC654\uC5B4\uC694. \uB354 \uC624\uB798\uB41C \uD788\uC2A4\uD1A0\uB9AC\uB97C \uBCF4\uB824\uBA74 \uB85C\uCEEC \uD074\uB860\uC774 \uD544\uC694\uD574\uC694.",
  "history.shallow": "\uC595\uC740 \uD074\uB860\uC774\uC5D0\uC694. \uB354 \uC624\uB798\uB41C \uD788\uC2A4\uD1A0\uB9AC\uB97C \uBCF4\uB824\uBA74 \uC804\uCCB4 \uD074\uB860\uC774 \uD544\uC694\uD574\uC694.",
  "history.cut": "\uD55C\uB3C4\uC5D0 \uB3C4\uB2EC\uD574 \uBA48\uCDC4\uC5B4\uC694. \uCEE4\uBC0B\uC774 \uB354 \uC788\uC744 \uC218 \uC788\uC5B4\uC694.",
  "history.more": "\uC774\uC804 \uCEE4\uBC0B \uB354 \uBCF4\uAE30",
  "history.failed": "\uD788\uC2A4\uD1A0\uB9AC\uB97C \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "history.said": "\uC774 \uC904\uC5D0 \uB2EC\uB9B0 \uB9AC\uBDF0 \uB313\uAE00 {n}\uAC1C",
  "history.otherComments": "\uC774 \uD30C\uC77C\uC758 \uB9AC\uBDF0 \uB313\uAE00 {n}\uAC1C\uB294 \uC774 \uC904\uC5D0 \uB2EC\uB9B0 \uAC83\uC778\uC9C0 \uD655\uC2E4\uD558\uC9C0 \uC54A\uC544\uC694. PR\uC5D0\uC11C \uBCFC \uC218 \uC788\uC5B4\uC694.",
  "history.commentsFailed": "\uB9AC\uBDF0 \uB313\uAE00\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "history.diffReading": "diff\uB97C \uC77D\uB294 \uC911\u2026",
  "history.noDiff": "GitHub\uC5D0 \uC774 \uCEE4\uBC0B\uC758 \uD574\uB2F9 \uC904 diff\uAC00 \uC5C6\uC5B4\uC694.",
  "history.diffFailed": "diff\uB97C \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "history.openPr": "GitHub\uC5D0\uC11C #{n} \uC5F4\uAE30",
  "history.copyHash": "\uCEE4\uBC0B \uD574\uC2DC \uBCF5\uC0AC",
  "history.open": "\uC904 \uD788\uC2A4\uD1A0\uB9AC \uC5F4\uAE30",
  "history.note": "\uC904\uC744 \uB9C8\uC9C0\uB9C9\uC73C\uB85C \uBC14\uAFBC \uC0AC\uB78C",
  "history.noteHelp": "\uD074\uB9AD\uD55C \uC904 \uB05D\uC5D0 \uC791\uC131\uC790, \uC2DC\uAC04, \uCEE4\uBC0B\uC744 \uBCF4\uC5EC\uC918\uC694.",
  "history.pickLine": "\uCF54\uB4DC\uC5D0\uC11C \uC904\uC744 \uBA3C\uC800 \uD074\uB9AD\uD55C \uB4A4 {key.lineHistory} \uD0A4\uB97C \uB204\uB974\uC138\uC694",
  "history.file": "\uC804\uCCB4 \uD30C\uC77C diff \uC5F4\uAE30",
  "history.older": "\uC774\uC804 \uCEE4\uBC0B",
  "history.newer": "\uB2E4\uC74C \uCEE4\uBC0B",
  "history.place": "{of}\uAC1C \uC911 {at}\uBC88\uC9F8",
  "history.noFile": "\uD30C\uC77C \uC5C6\uC74C",
  "history.fileReading": "\uD30C\uC77C\uC744 \uC77D\uB294 \uC911\u2026",
  "history.fileFailed": "\uD30C\uC77C\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "history.binary": "\uBC14\uC774\uB108\uB9AC \uD30C\uC77C\uC774\uB77C \uBE44\uAD50\uD560 \uD14D\uC2A4\uD2B8\uAC00 \uC5C6\uC5B4\uC694.",
  "history.large": "\uD30C\uC77C\uC774 1MB\uB97C \uB118\uC5B4 \uC5EC\uAE30\uC5D0 \uBCF4\uC5EC\uC904 \uC218 \uC5C6\uC5B4\uC694.",
  "history.order": "\uB118\uACA8 \uBCFC \uCEE4\uBC0B",
  "history.order.line": "\uC774 \uC904\uC744 \uBC14\uAFBC \uCEE4\uBC0B",
  "history.order.file": "\uC774 \uD30C\uC77C\uC744 \uBC14\uAFBC \uCEE4\uBC0B",
  "history.still": "\uC774 \uC904\uC740 \uC5EC\uAE30\uC11C \uBC14\uB00C\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "history.noList": "\uC774 \uD30C\uC77C\uC758 \uCEE4\uBC0B\uC744 \uAC00\uC838\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694. \u201C{name}\u201D\uC744 \uB204\uB974\uBA74 \uB2E4\uC2DC \uC2DC\uB3C4\uD574\uC694. ({error})",
  "side.base": "\uBCC0\uACBD \uC804",
  "side.head": "\uBCC0\uACBD \uD6C4",
  "ask.button": "\uC9C8\uBB38",
  "ask.sayStep": "\uC774 \uB2E8\uACC4\uC5D0 \uB300\uD574 \uC9C8\uBB38\uD558\uAC70\uB098 \uD655\uC778\uC744 \uC694\uCCAD\uD558\uC138\uC694",
  "ask.sayFinding": "\uC774 \uC9C0\uC801\uC5D0 \uB300\uD574 \uC9C8\uBB38\uD558\uAC70\uB098 \uD655\uC778\uC744 \uC694\uCCAD\uD558\uC138\uC694",
  "ask.keys": "\u2318\u21B5 \uC694\uCCAD \xB7 \u21B5 \uC904\uBC14\uAFC8 \xB7 \uBE48 \uC785\uB825\uCE78\uC5D0\uC11C \u21B5 \uCD94\uAC00 \uC124\uBA85 \xB7 Esc \uCDE8\uC18C",
  "ask.quoted": "\uC120\uD0DD\uD55C \uCF54\uB4DC",
  "ask.dropQuote": "\uC778\uC6A9 \uC81C\uAC70",
  "ask.alsoAgent": "\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C\uB3C4 \uC694\uCCAD\uD588\uC5B4\uC694",
  "ask.checking": "\uD655\uC778 \uC911",
  "choice.why": "\uBB38\uC81C\uC778 \uC774\uC720",
  "choice.path": "\uBB38\uC81C\uAC00 \uC0DD\uAE30\uB294 \uACBD\uB85C",
  "choice.fix": "\uACE0\uCE58\uB294 \uBC29\uBC95",
  "answer.to": "\uB2F5\uBCC0: \u201C{q}\u201D",
  "answer.more": "\uCD94\uAC00 \uC124\uBA85",
  "answer.choice": "\uB2F5\uBCC0: {choice}",
  "answer.check": "\uD655\uC778 \uACB0\uACFC: \u201C{q}\u201D",
  "answer.step": "{n}\uB2E8\uACC4 \xB7 ",
  "diagram.source": "\uC18C\uC2A4 \uBCF4\uAE30",
  "diagram.picture": "\uB2E4\uC774\uC5B4\uADF8\uB7A8 \uBCF4\uAE30",
  "diagram.error": "\uB2E4\uC774\uC5B4\uADF8\uB7A8\uC744 \uD45C\uC2DC\uD560 \uC218 \uC5C6\uC5B4\uC694",
  "answer.follow": "\uB530\uB77C\uAC00\uAE30",
  "answer.missing": "\uB2F5\uBCC0\uC744 \uAE30\uB85D\uD588\uC9C0\uB9CC \uD45C\uC2DC\uD560 \uC218 \uC5C6\uC5B4\uC694.",
  "answer.steps": "{n}\uB2E8\uACC4",
  "answer.coming": "\uB2F5\uBCC0 \uC791\uC131 \uC911",
  "answer.partial": "\uC77C\uBD80 \uB2F5\uBCC0 ({n}\uB2E8\uACC4) \xB7 {error}",
  "answer.earlier": "\uC774\uC804 \uB2F5\uBCC0 {n}\uAC1C",
  "evidence.aria": "\uADFC\uAC70",
  "evidence.open": "\uBE0C\uB77C\uC6B0\uC800\uC5D0\uC11C \uC5F4\uAE30",
  "verdict.confirmed": "\uC0AC\uC2E4",
  "verdict.refuted": "\uC0AC\uC2E4 \uC544\uB2D8",
  "verdict.unknown": "\uD655\uC778 \uBD88\uAC00",
  "live.failedCheck": "\uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}. \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C\uB294 \uC694\uCCAD\uC744 \uB0A8\uACBC\uC5B4\uC694.",
  "live.failedExplain": "\uC124\uBA85\uC744 \uB9CC\uB4E4\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}. \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C\uB294 \uC694\uCCAD\uC744 \uB0A8\uACBC\uC5B4\uC694.",
  "live.checkStart": "\uD655\uC778 \uC2DC\uC791\u2026",
  "live.explaining": "\uC124\uBA85 \uC0DD\uC131 \uC911\u2026",
  "live.timeout": "\uC751\uB2F5 \uC2DC\uAC04 \uCD08\uACFC ({s}\uCD08)",
  "live.unfinished": "{s}\uCD08 \uC548\uC5D0 \uB2F5\uBCC0\uC744 \uB05D\uB0B4\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "live.superseded": "\uC0C8 \uC9C8\uBB38\uC73C\uB85C \uC911\uB2E8",
  "live.stopped": "\uC911\uB2E8",
  "live.cancelled": "\uCDE8\uC18C",
  "live.noAnswer": "\uD45C\uC2DC\uD560 \uB2F5\uBCC0\uC774 \uC5C6\uC5B4\uC694.",
  "live.noAnswerWhy": "\uD45C\uC2DC\uD560 \uB2F5\uBCC0\uC774 \uC5C6\uC5B4\uC694. \uC774\uC720: {why}",
  "live.noVerdict": "\uD310\uC815\uC774 \uB098\uC624\uAE30 \uC804\uC5D0 \uC751\uB2F5\uC774 \uB05D\uB0AC\uC5B4\uC694.",
  "live.notStarted": "\uD655\uC778\uC744 \uC2DC\uC791\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "tool.webFetch": "\uC6F9 \uC5F4\uAE30 {url}",
  "tool.webSearch": "\uAC80\uC0C9: {q}",
  "tool.read": "\uC77D\uAE30 {path}",
  "tool.grep": '\uCC3E\uAE30 "{p}"',
  "tool.glob": "\uD30C\uC77C \uCC3E\uAE30 {p}",
  "tool.bash": "\uC2E4\uD589: {cmd}",
  "status.undecided": "\u25CB \uD310\uC815 \uC804",
  "status.accepted": "\u2713 \uC218\uB77D",
  "status.dismissed": "\u2715 \uAE30\uAC01 \xB7 {reason}",
  "status.submitted": " \xB7 \uC804\uB2EC \uC644\uB8CC",
  "status.question": "? \uC5D0\uC774\uC804\uD2B8 \uB2F5\uBCC0 \uB300\uAE30",
  "status.answered": "\u2022 \uC0C8 \uB2F5\uBCC0",
  "status.fix": "\u25D0 \uC218\uC815 \uCEE4\uBC0B {hash}",
  "status.fixUncommitted": "\u25D0 \uC218\uC815 (\uCEE4\uBC0B \uC804)",
  "status.noChange": "\u25D0 \uBCC0\uACBD \uBD88\uD544\uC694",
  "statusbar.open": "\uB9AC\uBDF0 \xB7 {progress}",
  "statusbar.openTitle": "{title}. \uB204\uB974\uBA74 \uD310\uC815\uD560 \uB2E4\uC74C \uC9C0\uC801\uC73C\uB85C \uC774\uB3D9\uD574\uC694.",
  "finish.noReview": "\uC5F4\uB9B0 \uB9AC\uBDF0\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4",
  "finish.openLatest": "\u201CVerdict: open latest review\u201D \uBA85\uB839\uC744 \uC2E4\uD589\uD558\uC138\uC694.",
  "finish.multipleReviews": "\uB9AC\uBDF0 \uD0ED\uC774 \uC5EC\uB7EC \uAC1C\uC785\uB2C8\uB2E4",
  "finish.useTab": "\uC6D0\uD558\uB294 \uB9AC\uBDF0 \uD0ED\uC5D0\uC11C \uB9AC\uBDF0 \uC644\uB8CC \uBC84\uD2BC\uC744 \uB204\uB974\uC138\uC694.",
  "statusbar.none": "\uC5F4 \uC218 \uC788\uB294 \uB9AC\uBDF0\uAC00 \uC5C6\uC5B4\uC694",
  "statusbar.noneHow": "\uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC758 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uBE0C\uB79C\uCE58\uB97C Verdict\uB85C \uB9AC\uBDF0\uD574 \uB2EC\uB77C\uACE0 \uD558\uC138\uC694.",
  "again.offer": "\uB9AC\uBDF0 \uB2E4\uC2DC \uC694\uCCAD",
  "again.offerHow": "\uC218\uC815\uC774 \uB05D\uB0AC\uC5B4\uC694. \uC774 \uB9AC\uBDF0\uB97C \uC791\uC131\uD55C \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uBE0C\uB79C\uCE58\uB97C \uB2E4\uC2DC \uB9AC\uBDF0\uD574 \uB2EC\uB77C\uACE0 \uC694\uCCAD\uD574\uC694. \uC0C8 \uB9AC\uBDF0\uB294 \uC5EC\uAE30\uC5D0\uC11C \uC5F4\uB9AC\uACE0 \uAE30\uC874 \uD310\uC815\uC744 \uC774\uC5B4\uBC1B\uC544\uC694.",
  "again.busy": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uB2E4\uC2DC \uB9AC\uBDF0\uD558\uB294 \uC911",
  "again.busyHow": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uC0C8 \uB9AC\uBDF0\uB97C \uC791\uC131\uD558\uBA74 \uC5EC\uAE30\uC5D0\uC11C \uC5F4\uB824\uC694.",
  "again.notDone": "\uC544\uC9C1 \uD310\uC815\uD558\uAC70\uB098 \uC218\uC815\uD560 \uC9C0\uC801\uC774 \uB0A8\uC544 \uC788\uC5B4\uC694. \uBAA8\uB450 \uCC98\uB9AC\uD55C \uB4A4 \uB9AC\uBDF0\uB97C \uB2E4\uC2DC \uC694\uCCAD\uD558\uC138\uC694.",
  "notify.answered": "{n, plural, =1 {\uC5D0\uC774\uC804\uD2B8\uAC00 \uB2F5\uD588\uC5B4\uC694} other {\uC5D0\uC774\uC804\uD2B8\uAC00 \uB2F5\uBCC0 #\uAC1C\uB97C \uB0A8\uACBC\uC5B4\uC694}}",
  "notify.fixed": "{n, plural, =1 {\uC5D0\uC774\uC804\uD2B8\uAC00 \uC218\uC815 \uB0B4\uC5ED\uC744 \uCCA8\uBD80\uD588\uC5B4\uC694} other {\uC5D0\uC774\uC804\uD2B8\uAC00 \uC218\uC815 \uB0B4\uC5ED #\uAC1C\uB97C \uCCA8\uBD80\uD588\uC5B4\uC694}}",
  "notify.again": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uC0C8 \uB9AC\uBDF0\uB97C \uC791\uC131\uD588\uC5B4\uC694.",
  "notify.body": "{review} \xB7 {workspace}",
  "statusbar.noWorkspace": "\uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uBA3C\uC800 \uC120\uD0DD\uD558\uC138\uC694",
  "statusbar.noWorkspaceHow": "Verdict\uB294 \uC9C0\uAE08 \uBCF4\uACE0 \uC788\uB294 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC758 \uB9AC\uBDF0\uB97C \uC5F4\uC5B4\uC694. \uC0AC\uC774\uB4DC\uBC14\uC5D0\uC11C \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uACE0\uB978 \uB4A4 \uB2E4\uC2DC \uB204\uB974\uC138\uC694.",
  "statusbar.converting": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uB9AC\uBDF0\uB97C Verdict\uB85C \uC62E\uAE30\uB294 \uC911",
  "statusbar.convertingHow": "{target} \uC140\uD504 \uB9AC\uBDF0\uB97C \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uB118\uACBC\uC5B4\uC694. \uB9AC\uBDF0\uAC00 \uB9CC\uB4E4\uC5B4\uC9C0\uBA74 \uBC14\uB85C \uC5F4\uB824\uC694.",
  "statusbar.failed": "\uB9AC\uBDF0\uB97C \uC5F4\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "statusbar.importFailed": "\uC140\uD504 \uB9AC\uBDF0\uB97C \uAC00\uC838\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "statusbar.importFailedHow": "\uB2E4\uC2DC \uB204\uB974\uBA74 \uB300\uC2E0 \uAC00\uC7A5 \uCD5C\uADFC \uB9AC\uBDF0\uB97C \uC5F4\uC5B4\uC694. {error}",
  "statusbar.remote": "\uC6D0\uACA9 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB294 \uC544\uC9C1 \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uC544\uC694",
  "statusbar.noneFolder": "\uC774 \uD3F4\uB354\uB294 Git \uC6CC\uD06C\uD2B8\uB9AC\uAC00 \uC544\uB2C8\uC5D0\uC694. \uC5EC\uAE30\uC5D0 \uC800\uC7A5\uD55C \uB9AC\uBDF0\uB294 \uC5F4 \uC218 \uC788\uC5B4\uC694. \uBE0C\uB79C\uCE58\uC758 PR, \uB9C8\uC9C0\uB9C9 \uD655\uC778 \uC774\uD6C4 \uBCC0\uACBD \uC0AC\uD56D, \uBCC0\uACBD \uB0B4\uC6A9 \uC0C8\uB85C\uACE0\uCE68\uC744 \uBCF4\uB824\uBA74 Git \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uC5EC\uC138\uC694.",
  "workspace.remote": "{name}\uC740(\uB294) {host}\uC5D0 \uC788\uC5B4\uC694. Verdict\uB294 \uB9AC\uBDF0 \uD30C\uC77C\uC744 \uC77D\uACE0 git\uC744 \uC774 \uCEF4\uD4E8\uD130\uC5D0\uC11C\uB9CC \uC2E4\uD589\uD574\uC11C, \uC6D0\uACA9(SSH) \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC758 \uB9AC\uBDF0\uB294 \uC5F4\uAC70\uB098 \uD655\uC778\uD560 \uC218 \uC5C6\uC5B4\uC694. \uAC19\uC740 \uBE0C\uB79C\uCE58\uC758 \uB85C\uCEEC \uC6CC\uD06C\uD2B8\uB9AC\uC5D0\uC11C \uC5F4\uC5B4 \uC8FC\uC138\uC694.",
  "reason.false-positive": "\uC624\uD0D0",
  "reason.intended": "\uC758\uB3C4\uB41C \uB3D9\uC791",
  "reason.out-of-scope": "\uBC94\uC704 \uBC16",
  "card.openAria": "{level} \uC9C0\uC801 \uC5F4\uAE30: {title}, {status}",
  "card.resize": "\uC9C0\uC801 \uBC15\uC2A4 \uB192\uC774 \uC870\uC808",
  "card.aria": "{level} \uC9C0\uC801: {title}",
  "card.suggestion": "\uC81C\uC548\uB41C \uBCC0\uACBD ({n}\uC904)",
  "card.less": "\uC811\uAE30",
  "card.more": "\uB354 \uBCF4\uAE30",
  "card.fixCommit": "\uC218\uC815 \uCEE4\uBC0B {hash}",
  "card.fixUncommitted": "\uCEE4\uBC0B \uC804 \uBCC0\uACBD \xB7 {base} \uAE30\uC900",
  "card.say": "\uC9C0\uC801\uC774 \uD0C0\uB2F9\uD558\uBA74 \uC218\uB77D\uD558\uACE0, \uD0C0\uB2F9\uD558\uC9C0 \uC54A\uC73C\uBA74 \uAE30\uAC01\uD558\uC138\uC694. \uD310\uC815\uD558\uBA74 \uB2E4\uC74C \uC9C0\uC801\uC73C\uB85C \uC774\uB3D9\uD574\uC694.",
  "card.sayDecided": "\uD310\uC815\uC744 \uBC14\uAFB8\uB824\uBA74 \uB2E4\uC2DC \uACE0\uB974\uAC70\uB098 {key.undo}\uB85C \uB418\uB3CC\uB9AC\uC138\uC694.",
  "card.dismissSay": "{n, plural, =1 {\uAE30\uAC01 \uC774\uC720\uB97C \uC22B\uC790\uB85C \uACE0\uB974\uC138\uC694.} other {#\uAC1C\uB97C \uAE30\uAC01\uD558\uB294 \uC774\uC720\uB97C \uC22B\uC790\uB85C \uACE0\uB974\uC138\uC694.}}",
  "aria.comments": "\uB313\uAE00",
  "aria.dismissReason": "\uAE30\uAC01 \uC774\uC720",
  "aria.decision": "\uD310\uC815",
  "who.me": "\uB098",
  "who.meHanded": "\uB098 \xB7 \uC804\uB2EC",
  "who.agent": "\uC5D0\uC774\uC804\uD2B8",
  "action.explain": "\uB2E8\uACC4\uBCC4 \uC124\uBA85",
  "action.accept": "\uC218\uB77D",
  "action.dismiss": "\uAE30\uAC01",
  "action.comment": "\uB313\uAE00",
  "action.cancel": "\uCDE8\uC18C",
  "action.retry": "\uB2E4\uC2DC \uC2DC\uB3C4",
  "action.close": "\uB2EB\uAE30",
  "note.label": "\uBA54\uBAA8",
  "note.export": " \xB7 PR \uB0B4\uBCF4\uB0B4\uAE30 \uB300\uC0C1",
  "comment.placeholder": "\uC9C8\uBB38\uC774\uB098 \uBA54\uBAA8\uB97C \uB0A8\uAE30\uC138\uC694. \uC9C8\uBB38\uC5D0\uB294 \uC5D0\uC774\uC804\uD2B8\uAC00 \uB2F5\uD558\uACE0, \uBA54\uBAA8\uB294 \uC218\uC815\uD560 \uB54C \uBC18\uC601\uD574\uC694.",
  "comment.post": "\uB4F1\uB85D",
  "comment.postTitle": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uB313\uAE00\uC744 \uC77D\uC5B4\uC694. \uC9C0\uC801\uC758 \uD310\uC815\uC740 \uB0B4 \uCC28\uB840\uB85C \uB0A8\uC544\uC694.",
  "comment.handOff": "\uB4F1\uB85D \uD6C4 \uC804\uB2EC",
  "comment.handOffTitle": "\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC9C0\uC801\uC744 \uC804\uB2EC\uD558\uACE0 \uB2F5\uBCC0\uC744 \uAE30\uB2E4\uB824\uC694.",
  "dismiss.noteAria": "\uAE30\uAC01 \uC774\uC720\uC5D0 \uB367\uBD99\uC77C \uB9D0 (\uC120\uD0DD)",
  "dismiss.notePlaceholder": "\uB367\uBD99\uC77C \uB9D0 (\uC120\uD0DD). 1/2/3\uC73C\uB85C \uAE30\uAC01 \uC774\uC720\uB97C \uACE0\uB974\uBA74 \uD568\uAED8 \uC804\uB2EC\uD574\uC694.",
  "keys.finding": "\uC9C0\uC801",
  "keys.file": "\uD30C\uC77C",
  "keys.select": "\uC120\uD0DD",
  "keys.expand": "\uD3BC\uCE58\uAE30",
  "keys.explain": "\uB2E8\uACC4\uBCC4 \uC124\uBA85",
  "keys.comment": "\uB313\uAE00",
  "keys.undo": "\uB418\uB3CC\uB9AC\uAE30",
  "key.nextFinding": "\uB2E4\uC74C \uC9C0\uC801",
  "key.previousFinding": "\uC774\uC804 \uC9C0\uC801",
  "key.nextFile": "\uB2E4\uC74C \uD30C\uC77C",
  "key.previousFile": "\uC774\uC804 \uD30C\uC77C",
  "key.nextNew": "\uB2E4\uC74C \uC0C8 \uD56D\uBAA9",
  "key.layout": "\uD1B5\uD569 / \uBD84\uD560",
  "key.fileLayout": "\uC774 \uD30C\uC77C\uB9CC \uD1B5\uD569 / \uBD84\uD560",
  "key.list": "\uBAA9\uB85D \uC811\uAE30 / \uD3BC\uCE58\uAE30",
  "key.openFile": "\uD30C\uC77C \uC5F4\uAE30",
  "cursorSet.open": "\uCEE4\uC11C \uC0C1\uC138 \uC124\uC815\u2026",
  "cursorSet.title": "\uCEE4\uC11C \uC0C1\uC138 \uC124\uC815",
  "cursorSet.help": "\uC5D0\uC774\uC804\uD2B8 \uCEE4\uC11C\uAC00 \uB3C4\uC640\uC904 \uC77C\uC744 \uACE8\uB77C\uC694.",
  "cursorSet.asked": "\uCF54\uB4DC\uB97C \uACE0\uB974\uAC70\uB098 \uC9C8\uBB38\uD588\uC744 \uB54C",
  "cursorSet.first": "\uB9AC\uBDF0\uD558\uB294 \uB3D9\uC548 \uBA3C\uC800",
  "cursorSet.ai": "AI \uC0AC\uC6A9",
  "cursorSet.often": "\uC5BC\uB9C8\uB098 \uC790\uC8FC \uB098\uC62C\uC9C0\uB294 \uBCF4\uAE30 \uC124\uC815\uC758 \uCEE4\uC11C \uC548\uB0B4\uC5D0\uC11C \uC815\uD574\uC694.",
  "cursorSet.guideOff": "\uBCF4\uAE30 \uC124\uC815\uC5D0\uC11C \uCEE4\uC11C \uC548\uB0B4\uAC00 \uAEBC\uC838 \uC788\uC5B4, \uB2F5\uBCC0\uC744 \uBCF4\uC5EC \uC8FC\uB294 \uAC83 \uB9D0\uACE0\uB294 \uB098\uC624\uC9C0 \uC54A\uC544\uC694. \uCEE4\uC11C \uC548\uB0B4\uB97C \uCF1C\uBA74 \uC5EC\uAE30\uC11C \uACE0\uB978 \uB300\uB85C \uB098\uC640\uC694.",
  "cursorSet.notSaved": "\uC800\uC7A5\uD558\uC9C0 \uBABB\uD574\uC11C \uC2A4\uC704\uCE58\uB97C \uB418\uB3CC\uB838\uC5B4\uC694. \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.",
  "cursorSet.sample": "\uC7AC\uC2DC\uB3C4\uB97C 3\uBC88\uC5D0\uC11C 5\uBC88\uC73C\uB85C \uB298\uB824\uC694",
  "cursorSet.drag": "\uB4DC\uB798\uADF8\uD558\uBA74 \uC124\uBA85",
  "cursorSet.drag.about": "\uCF54\uB4DC\uB97C \uB4DC\uB798\uADF8\uD558\uBA74 \uADF8 \uC606\uC5D0 \uC124\uBA85\uC744 \uB744\uC6CC\uC694. \uAEBC\uB3C4 \uB313\uAE00\xB7\uC9C8\uBB38 \uBC84\uD2BC\uC740 \uADF8\uB300\uB85C \uB098\uC640\uC694.",
  "cursorSet.names": "\uC774\uB984\uC744 \uACE0\uB974\uBA74 \uC0AC\uC6A9\uCC98\uC640 \uC815\uC758",
  "cursorSet.names.about": "\uC774\uB984\uC744 \uB450 \uBC88 \uB204\uB974\uBA74 \uC4F0\uC778 \uACF3\uC744 \uCE60\uD558\uACE0, \u2018\uB4DC\uB798\uADF8\uD558\uBA74 \uC124\uBA85\u2019\uC774 \uAEBC\uC838 \uC788\uC73C\uBA74 \uC815\uC758\uB85C\uB3C4 \uC548\uB0B4\uD574\uC694. \uBC14\uB010 \uAC12\uC744 \uB204\uB974\uBA74 \uBCC0\uACBD \uC804\uD6C4\uB97C \uBCF4\uC5EC \uC918\uC694.",
  "cursorSet.answers": "\uB2F5\uBCC0\uC774 \uC624\uBA74 \uBCF4\uC5EC \uC8FC\uAE30",
  "cursorSet.answers.about": "\uC9C8\uBB38\uD55C \uC904\uC5D0\uC11C \uAE30\uB2E4\uB9AC\uB2E4\uAC00, \uB2F5\uC774 \uD654\uBA74 \uBC16\uC5D0 \uC624\uBA74 \uB9D0\uD48D\uC120\uC73C\uB85C \uC5F4\uC5B4\uC694.",
  "cursorSet.evidence": "\uC9C0\uC801\uC758 \uADFC\uAC70 \uC904 \uC548\uB0B4",
  "cursorSet.evidence.about": "\uC9C0\uC801\uC774 \uAC00\uB9AC\uD0A4\uB294 \uC904\uC774 \uD654\uBA74 \uBC16\uC5D0 \uC788\uC73C\uBA74 \uADF8\uCABD\uC744 \uC54C\uB824 \uC8FC\uACE0, \uB3C4\uCC29\uD558\uBA74 \uCE60\uD574\uC694.",
  "cursorSet.summary": "\uBCC0\uACBD \uB0B4\uC6A9 \uD55C \uC904 \uC694\uC57D",
  "cursorSet.summary.about": "\uBC14\uB010 \uCF54\uB4DC\uB97C \uC7A0\uC2DC \uBCF4\uACE0 \uC788\uC73C\uBA74 \uBB34\uC5C7\uC774 \uBC14\uB00C\uC5C8\uB294\uC9C0 \uD55C \uC904\uB85C \uC54C\uB824 \uC918\uC694.",
  "cursorSet.next": "\uB2E4\uC74C\uC5D0 \uBCFC \uACF3 \uC548\uB0B4",
  "cursorSet.next.about": "\uC5B4\uB514\uBD80\uD130 \uBCFC\uC9C0, \uD310\uC815\uD55C \uB4A4 \uC5B4\uB514\uB85C \uAC08\uC9C0 \uC54C\uB824 \uC918\uC694.",
  "cursorSet.use": "\uC9C0\uB09C 30\uC77C",
  "cursorSet.use.shown": "\uB098\uC634",
  "cursorSet.use.followed": "\uB530\uB77C\uAC10",
  "cursorSet.use.closed": "\uB2EB\uC74C",
  "cursorSet.use.passed": "\uC9C0\uB098\uCE68",
  "cursorSet.use.took": "\uB530\uB77C\uAC08 \uB54C\uB294 \uD3C9\uADE0 {seconds}\uCD08 \uAC78\uB838\uC5B4\uC694.",
  "cursorSet.use.rest": "\uB098\uBA38\uC9C0 {n}\uBC88\uC740 \uB530\uB790\uB294\uC9C0 \uC54C \uC218 \uC5C6\uC5B4\uC694.",
  "cursorSet.use.keep": "\uC0AC\uC6A9 \uAE30\uB85D \uB0A8\uAE30\uAE30",
  "cursorSet.use.keep.about": "\uC774 \uCEF4\uD4E8\uD130\uC5D0 \uD69F\uC218\uC640 \uAC78\uB9B0 \uC2DC\uAC04\uB9CC 30\uC77C \uB0A8\uACA8\uC694. \uCF54\uB4DC\xB7\uD30C\uC77C \uC774\uB984\xB7\uAE00\uC740 \uB0A8\uAE30\uC9C0 \uC54A\uC544\uC694. \uB044\uBA74 \uBAA8\uC778 \uAE30\uB85D\uB3C4 \uC9C0\uC6CC\uC694.",
  "keys.open": "\uB2E8\uCD95\uD0A4 \uBC14\uAFB8\uAE30\u2026",
  "keys.title": "\uB2E8\uCD95\uD0A4",
  "keys.help": "\uD0A4\uB97C \uD074\uB9AD\uD558\uACE0 \uC0C8 \uD0A4\uB97C \uB204\uB974\uBA74 \uBC14\uB85C \uBC14\uB00C\uC5B4\uC694.",
  "keys.search": "\uAE30\uB2A5 \uB610\uB294 \uD0A4 \uAC80\uC0C9",
  "keys.noMatch": "\uB9DE\uB294 \uB2E8\uCD95\uD0A4\uAC00 \uC5C6\uC5B4\uC694.",
  "keys.move": "\uC774\uB3D9",
  "keys.decide": "\uD310\uC815",
  "keys.understand": "\uC124\uBA85\uACFC \uC9C8\uBB38",
  "keys.view": "\uD654\uBA74",
  "keys.press": "\uD0A4\uB97C \uB204\uB974\uC138\uC694\u2026",
  "keys.hint": "\uBC14\uAFC0 \uD0A4\uB97C \uB204\uB974\uC138\uC694. Esc\uB97C \uB204\uB974\uBA74 \uCDE8\uC18C\uD574\uC694.",
  "keys.refused": "{why} Esc\uB97C \uB204\uB974\uBA74 \uCDE8\uC18C\uD574\uC694.",
  "keys.change": "{action} \uD0A4 \uBC14\uAFB8\uAE30, \uC9C0\uAE08\uC740 {key}",
  "keys.changed": "\uBCC0\uACBD\uB428",
  "keys.reset": "{action} \uD0A4\uB97C \uAE30\uBCF8\uAC12\uC73C\uB85C",
  "keys.remove": "{action} \uD0A4 \uC5C6\uC560\uAE30",
  "keys.none": "\uD0A4 \uC5C6\uC74C",
  "keys.inUse": "{key} \uD0A4\uB294 \u201C{other}\u201D\uC5D0\uC11C \uC4F0\uACE0 \uC788\uC5B4\uC694. \uB2E4\uB978 \uD0A4\uB97C \uB20C\uB7EC \uC8FC\uC138\uC694.",
  "keys.fixed": "{key} \uD0A4\uB294 \uB9AC\uBDF0\uC5D0\uC11C \uD558\uB294 \uC77C\uC774 \uC815\uD574\uC838 \uC788\uC5B4\uC694. \uB2E4\uB978 \uD0A4\uB97C \uB20C\uB7EC \uC8FC\uC138\uC694.",
  "keys.unusable": "\uC774 \uD0A4\uB294 \uC4F8 \uC218 \uC5C6\uC5B4\uC694. \uAE00\uC790, \uAE30\uD638, F1\u2013F24 \uC911\uC5D0\uC11C \uB20C\uB7EC \uC8FC\uC138\uC694.",
  "keys.notSaved": "\uD0A4\uB97C \uC800\uC7A5\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.",
  "keys.saved": "{action}: {key}",
  "keys.allReset": "\uBAA8\uB4E0 \uD0A4\uB97C \uAE30\uBCF8\uAC12\uC73C\uB85C \uB418\uB3CC\uB838\uC5B4\uC694.",
  "keys.orcaFirst": "{key}\uCC98\uB7FC Orca\uAC00 \uBA3C\uC800 \uC4F0\uB294 \uD0A4\uB294 \uC9C0\uC815\uD560 \uC218 \uC5C6\uC5B4\uC694.",
  "keys.resetAll": "\uBAA8\uB450 \uAE30\uBCF8\uAC12\uC73C\uB85C",
  "keys.resetConfirm": "\uD0A4 {n}\uAC1C\uB97C \uAE30\uBCF8\uAC12\uC73C\uB85C \uB418\uB3CC\uB9AC\uB824\uBA74 \uD55C \uBC88 \uB354 \uB204\uB974\uC138\uC694",
  "keys.taken": "{action}: \uD0A4 \uC5C6\uC74C. {key} \uD0A4\uB97C {other}\uC5D0\uC11C \uC368\uC694.",
  "keys.unread": "{action}: \uC124\uC815\uC5D0 \uC801\uC740 \u201C{text}\u201D \uD0A4\uB294 \uC4F8 \uC218 \uC5C6\uC5B4\uC694.{key, select, none {} other { \uC9C0\uAE08\uC740 {key} \uD0A4\uAC00 \uB3D9\uC791\uD574\uC694.}}",
  "bar.status": "{selected, plural, =0 {} other {#\uAC1C \uC120\uD0DD \xB7 }}\uD310\uC815 {decided} \xB7 \uB0A8\uC740 \uC9C0\uC801 {left}",
  "bar.starting": "\uC900\uBE44 \uC911: {names}",
  "bar.starting.file": "\uB9AC\uBDF0 \uD30C\uC77C",
  "cost.label": "\uC608\uC0C1 \uBE44\uC6A9",
  "cost.estimate": "claude CLI\uAC00 \uC54C\uB824 \uC900 API \uC815\uAC00 \uAE30\uC900 \uCD94\uC815\uCE58\uC608\uC694. \uAD6C\uB3C5 \uC694\uAE08\uC81C\uC5D0\uC11C\uB294 \uC2E4\uC81C \uCCAD\uAD6C\uC561\uC774 \uC544\uB2C8\uC5D0\uC694.",
  "cost.aria": "\uC608\uC0C1 \uBE44\uC6A9 \uB0B4\uC5ED",
  "cost.head": "\uC608\uC0C1 \uBE44\uC6A9 {usd}",
  "cost.col.model": "\uBAA8\uB378",
  "cost.col.calls": "\uD638\uCD9C",
  "cost.col.tokens": "\uD1A0\uD070",
  "cost.col.cache": "\uCE90\uC2DC",
  "cost.col.time": "\uC2DC\uAC04",
  "cost.col.cost": "\uBE44\uC6A9",
  "cost.warm": "\uC900\uBE44 {n}\uD68C {usd} \uD3EC\uD568",
  "cost.seconds": "{s}\uCD08",
  "cost.none": "\uC544\uC9C1 \uBAA8\uB378 \uD638\uCD9C\uC774 \uC5C6\uC5B4\uC694.",
  "cost.where": "{estimate} \uBE44\uC6A9 \uB0B4\uC5ED\uC740 \uC774 \uB9AC\uBDF0 \uD30C\uC77C\uC5D0 \uAE30\uB85D\uB418\uBA70 \uB0B4 \uAE30\uAE30\uC5D0\uB9CC \uC800\uC7A5\uB3FC\uC694.",
  "source.cursor": "\uCEE4\uC11C \uC548\uB0B4",
  "source.cursor\xB7pr": "\uCEE4\uC11C \uC548\uB0B4 \xB7 PR",
  "source.explain": "\uC124\uBA85",
  "source.investigate": "\uD655\uC778",
  "source.skills": "\uB9AC\uBDF0 \uC2A4\uD0AC \uBAA9\uB85D",
  "source.other": "\uAE30\uD0C0",
  "source.review": "\uB9AC\uBDF0 \uC5D0\uC774\uC804\uD2B8",
  "source.fix": "\uC218\uC815 \uC5D0\uC774\uC804\uD2B8",
  "summary.handOff": "\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC804\uB2EC",
  "summary.accepted": "\uC218\uB77D",
  "summary.dismissed": "\uAE30\uAC01",
  "summary.comments": "\uB313\uAE00",
  "summary.undecided": "\uD310\uC815 \uC804",
  "summary.unseen": "\uD655\uC778\uD558\uC9C0 \uC54A\uC740 \uD30C\uC77C {n}\uAC1C",
  "summary.suggested": "\uC81C\uC548\uB41C \uBCC0\uACBD \uD3EC\uD568 {n}\uAC1C",
  "summary.undecidedJump": "\uCCAB \uC9C0\uC801\uC73C\uB85C \uC774\uB3D9",
  "summary.showFiles": "\uD30C\uC77C {n}\uAC1C \uBCF4\uAE30",
  "summary.nextUnchecked": "\uB2E4\uC74C \uBBF8\uD655\uC778 \uD30C\uC77C",
  "panel.widthAria": "\uBAA9\uB85D \uB108\uBE44",
  "panel.widthTitle": "\uB04C\uC5B4\uC11C \uB108\uBE44 \uC870\uC808",
  "panel.seenFiles": "\uD655\uC778\uD55C \uD30C\uC77C {seen}/{total}",
  "panel.cleanOpen": "\uC9C0\uC801 \uC5C6\uB294 \uD30C\uC77C \uBAA9\uB85D \uC5F4\uAE30",
  "panel.count": "\uD310\uC815 \uC804 \xB7 \uC5D0\uC774\uC804\uD2B8 \uB2F5\uBCC0 \uB300\uAE30 {agent} \xB7 \uD310\uC815 \uC644\uB8CC {done}",
  "row.places": "\uAC19\uC740 \uC6D0\uC778 {n}\uACF3 \xB7 {files}",
  "row.verify": "\u25D0 \uC218\uC815 \uD655\uC778 \uD544\uC694",
  "row.answered": "\u2022 \uC0C8 \uB2F5\uBCC0",
  "row.waiting": "\u22EF \uC5D0\uC774\uC804\uD2B8 \uB2F5\uBCC0 \uB300\uAE30",
  "sec.done": "{n}\uAC1C \uC644\uB8CC",
  "sec.allDone": "\u2713 {level} {n}\uAC1C \uD310\uC815 \uC644\uB8CC",
  "fold.decided": "\uD310\uC815 \uC644\uB8CC",
  "fold.drafts": "\uC804\uB2EC \uC804 {n}",
  "fold.clean": "\uC9C0\uC801 \uC5C6\uB294 \uD30C\uC77C",
  "clean.unseen": "\uBBF8\uD655\uC778 {n}",
  "clean.allSeen": "\uBAA8\uB450 \uD655\uC778",
  "clean.seen": "\uD655\uC778",
  "cursor.tag": "\uC5D0\uC774\uC804\uD2B8",
  "cursor.basisHead": "\uADFC\uAC70 (\uBCC0\uACBD \uB0B4\uC6A9 \uC778\uC6A9)",
  "cursor.detailKeys": "Esc \uB2EB\uAE30 \xB7 Tab \uB4A4 Enter\uB97C \uB204\uB974\uAC70\uB098 \uC778\uC6A9\uC744 \uB204\uB974\uBA74 \uD574\uB2F9 \uC904\uB85C \uC774\uB3D9",
  "cursor.quieter": "\uC774 PR\uC5D0\uC11C\uB294 \uCEE4\uC11C \uC548\uB0B4\uB97C \uC904\uC77C\uAC8C\uC694",
  "cursor.preparing": "\uC900\uBE44 \uC911",
  "cursor.noCli": "claude CLI\uB97C \uC0AC\uC6A9\uD560 \uC218 \uC5C6\uC5B4\uC694.",
  "cursor.rulesOnly": "\uCEE4\uC11C \uAE30\uBCF8 \uC548\uB0B4",
  "cursor.rulesOnlyTitle": "{reason}. \uAE30\uBCF8 \uCEE4\uC11C \uC548\uB0B4\uB9CC \uD45C\uC2DC\uD574\uC694.",
  "cursor.explaining": "\uC124\uBA85 \uC0DD\uC131 \uC911\u2026{what, select, none {} other { \xB7 {what}}}{n, plural, =0 {} =1 {} other { ({n}\uBC88\uC9F8)}}",
  "start.finding": "\uC774 \uC9C0\uC801\uBD80\uD130 \uC0B4\uD3B4\uBCF4\uC138\uC694.",
  "cursor.testGap": "{symbol}: \uAD00\uB828 \uD14C\uC2A4\uD2B8 \uBCC0\uACBD \uC5C6\uC74C",
  "cursor.testGapReason": "\uC774 \uCF54\uB4DC\uB97C \uB2E4\uB8E8\uB294 \uD14C\uC2A4\uD2B8 \uBCC0\uACBD\uC774 \uC788\uB294\uC9C0 \uD655\uC778\uD574 \uBCF4\uC138\uC694.",
  "start.title": "\uC5EC\uAE30\uC11C \uC2DC\uC791\uD574 \uBCF4\uC138\uC694.",
  "start.keys": "\uD074\uB9AD \uB610\uB294 {n, plural, =1 {1} other {1\u2013#}}\uB85C \uC774\uB3D9 \xB7 Esc \uB2E4\uC2DC \uC548 \uBCF4\uAE30",
  "selectionMarks.title": "\uC124\uBA85 \uD45C\uC2DC",
  "selectionMarks.label": "\uC124\uBA85: {mode}",
  "selectionMarks.tooltip": "\uB4DC\uB798\uADF8\uD574\uC11C \uBC1B\uC740 \uC124\uBA85\uC744 \uCF54\uB4DC\uC5D0 \uC5B4\uB5BB\uAC8C \uD45C\uC2DC\uD560\uC9C0 ({key.marks})",
  "selectionMarks.count": "\uC124\uBA85 {n}\uAC1C",
  "selectionMarks.off": "\uB054",
  "selectionMarks.dot": "\uC810",
  "selectionMarks.highlight": "\uD615\uAD11\uD39C",
  "selectionMarks.guide": "\uB4DC\uB798\uADF8\uD574\uC11C \uBC1B\uC740 \uC124\uBA85\uC758 \uD45C\uC2DC \uBC29\uBC95\uB3C4 \uC5EC\uAE30\uC11C \uBC14\uAFD4\uC694 ({key.marks}).",
  "selectionMarks.changed": "\uCF54\uB4DC \uBCC0\uACBD",
  "help.again": "\uC0AC\uC6A9\uBC95 \uB2E4\uC2DC \uBCF4\uAE30",
  "level.label": "\uCEE4\uC11C \uC548\uB0B4",
  "level.button": "\uCEE4\uC11C \uC548\uB0B4: {level}",
  "level.title": "\uCEE4\uC11C \uC548\uB0B4 \uC218\uC900: {level} ({key.guideLevel})",
  "level.off": "\uB054",
  "level.quiet": "\uCD5C\uC18C",
  "level.normal": "\uBCF4\uD1B5",
  "level.active": "\uC790\uC138\uD788",
  "level.help.off": "\uCEE4\uC11C\uB97C \uC228\uACA8\uC694.",
  "level.help.quiet": "\uADFC\uAC70\uAC00 \uD654\uBA74 \uBC16\uC5D0 \uC788\uC744 \uB54C, \uC624\uB798 \uBA48\uCDB0 \uC788\uC744 \uB54C, \uB9AC\uBDF0\uAC00 \uB05D\uB0A0 \uB54C\uB9CC \uC548\uB0B4\uD574\uC694.",
  "level.help.normal": "\uC9C0\uC801\uC744 \uC5F4 \uB54C\uC640 \uD310\uC815\uD55C \uB4A4\uC5D0\uB3C4 \uC548\uB0B4\uD574\uC694.",
  "level.help.active": "\uC9C4\uD589 \uC0C1\uD669\uC744 \uC694\uC57D\uD558\uACE0 \uADFC\uAC70\uB97C \uAC15\uC870\uD574\uC694.",
  "hint.btn.accept": "{key.accept} \xB7 \uC218\uB77D\uD558\uACE0 \uB2E4\uC74C \uC9C0\uC801\uC73C\uB85C",
  "hint.btn.dismiss": "{key.dismiss} \xB7 \uAE30\uAC01 (\uC774\uC720 1/2/3)",
  "hint.btn.ask": "{key.comment} \xB7 \uB313\uAE00 (\uC9C8\uBB38\uC774\uB098 \uBA54\uBAA8)",
  "hint.btn.explain": "{key.explain} \xB7 \uB2E8\uACC4\uBCC4 \uC124\uBA85",
  "hint.btn.more": "{key.ask} \xB7 \uC9C8\uBB38\uC774\uB098 \uD655\uC778 \uC694\uCCAD",
  "hint.bar.send": "\u2318\u21B5 \xB7 \uB9AC\uBDF0 \uC644\uB8CC",
  "cue.levelGuide": "\uCEE4\uC11C \uC548\uB0B4\uAC00 \uC7A6\uB2E4\uBA74 \uC774 \uD1B1\uB2C8\uBC14\uD034(\uBCF4\uAE30 \uC124\uC815)\uC5D0\uC11C \uCD5C\uC18C\uB098 \uB054\uC744 \uACE0\uB974\uC138\uC694 ({key.guideLevel}).",
  "cue.evidence": "\uADFC\uAC70",
  "cue.unsure": "\uD655\uC2E4\uD558\uC9C0 \uC54A\uC73C\uBA74 {key.comment}\uB85C \uB313\uAE00\uC744 \uB0A8\uACA8 \uBB3C\uC5B4\uBCF4\uC138\uC694",
  "cue.lines": "\uC774 \uC904\uC774 \uADFC\uAC70\uC608\uC694. \uC218\uB77D\uC740 {key.accept}, \uAE30\uAC01\uC740 {key.dismiss}\uB97C \uB204\uB974\uC138\uC694.",
  "cue.allDone": "\uBAA8\uB450 \uD310\uC815\uD588\uC5B4\uC694. \u2318\u21B5\uB85C \uB9AC\uBDF0\uB97C \uC644\uB8CC\uD558\uC138\uC694",
  "cue.left": "{n}\uAC1C \uB0A8\uC558\uC5B4\uC694",
  "cue.filesAway": "{arrow} \uD30C\uC77C {n}\uAC1C {edge, select, top {\uC704} other {\uC544\uB798}}",
  "cue.linesAway": "{arrow} {n}\uC904",
  "cue.jump": "Enter\uB85C \uC774\uB3D9",
  "cue.retryFixed": "\uC5EC\uAE30\uC11C \uC7AC\uC2DC\uB3C4 \uD69F\uC218\uAC00 \uACE0\uC815\uB3FC\uC694",
  "cue.twoLines": "\uC774 \uB450 \uC904\uC774 \uADFC\uAC70\uC608\uC694",
  "cue.askC": "{key.comment}\uB97C \uB20C\uB7EC \uC9C8\uBB38\uD574 \uBCF4\uC138\uC694.",
  "cue.uses": "\uC0AC\uC6A9\uCC98 {n}\uACF3",
  "cue.useOne": "\uC0AC\uC6A9\uCC98 {n}\uACF3 \uC911 \uD558\uB098",
  "cue.flagged": "\uC774 \uBC94\uC704\uAC00 \uC9C0\uC801\uC758 \uB300\uC0C1\uC774\uC5D0\uC694.",
  "color.title": "\uCEE4\uC11C \uC0C9",
  "color.purple": "\uBCF4\uB77C",
  "color.blue": "\uD30C\uB791",
  "color.teal": "\uCCAD\uB85D",
  "color.green": "\uCD08\uB85D",
  "color.amber": "\uD638\uBC15\uC0C9",
  "color.orange": "\uC8FC\uD669",
  "color.pink": "\uBD84\uD64D",
  "color.accent": "\uD14C\uB9C8 \uAC15\uC870\uC0C9",
  "cue.usesDef": "\uC0AC\uC6A9\uCC98 {n}\uACF3 \xB7 \uC815\uC758\uB85C \uC774\uB3D9",
  "cue.value": "\uBCC0\uACBD \uC804 {was} \u2192 \uBCC0\uACBD \uD6C4 {now}",
  "cue.keyValue": "{key}: \uBCC0\uACBD \uC804 {was} \u2192 \uBCC0\uACBD \uD6C4 {now}",
  "cue.findingHere": "\uC774 \uC904\uC744 \uC9DA\uC740 \uC9C0\uC801: {title}",
  "cue.ref": "\uC5B8\uAE09\uD55C \uACF3: {place}",
  "select.explanation": "\uC124\uBA85",
  "select.reading": "\uC77D\uB294 \uC911\u2026",
  "select.explainAgain": "\uB2E4\uC2DC \uC124\uBA85\uBC1B\uAE30",
  "select.retry": "\uB2E4\uC2DC \uC2DC\uB3C4",
  "select.trace": "\uC774 \uCF54\uB4DC\uC758 \uC774\uB825",
  "select.noHistory": "\uBCC0\uACBD \uC774\uB825\uC744 \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "select.askAgent": "\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC9C8\uBB38",
  "select.noAnswer": "\uC124\uBA85\uC744 \uAC00\uC838\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "select.partial": "\uC120\uD0DD\uD55C \uCF54\uB4DC\uC758 \uC77C\uBD80\uB9CC \uC77D\uC5C8\uC5B4\uC694.",
  "select.accepted": "\uC218\uB77D",
  "select.dismissed": "\uAE30\uAC01",
  "select.ask": "\uC120\uD0DD\uD55C \uCF54\uB4DC\uB85C \uC9C8\uBB38\uD558\uAE30",
  "select.askTitle": "\uC120\uD0DD\uD55C \uCF54\uB4DC\uB97C \uC778\uC6A9\uD574 \uC9C8\uBB38\uC744 \uC791\uC131\uD574\uC694 ({key.ask})",
  "tut.1": "\uD310\uC815\uD560 \uC9C0\uC801\uC774 {n}\uAC1C\uC608\uC694. \uC911\uC694\uD55C \uAC83\uBD80\uD130 \uCC28\uB840\uB85C \uBCF4\uC5EC \uB4DC\uB9B4\uAC8C\uC694 {step} \xB7 Esc \uAC74\uB108\uB6F0\uAE30",
  "tut.drag": "\uAD81\uAE08\uD55C \uCF54\uB4DC\uB97C \uC774\uB807\uAC8C \uB4DC\uB798\uADF8\uD574 \uBCF4\uC138\uC694. \uC5D0\uC774\uC804\uD2B8\uAC00 \uBC14\uB85C \uC124\uBA85\uD574 \uC918\uC694 {step} \xB7 Esc \uAC74\uB108\uB6F0\uAE30",
  "tut.ask": "\uB354 \uAD81\uAE08\uD558\uBA74 \uCF54\uB4DC \uC606 \uBB3C\uC74C\uD45C \uC544\uC774\uCF58\uC774\uB098 {key.ask}\uB97C \uB20C\uB7EC \uC774 \uCF54\uB4DC\uC5D0 \uB300\uD574 \uBB3C\uC5B4\uBCF4\uC138\uC694 {step}",
  "tut.question": "\uC774 \uCF54\uB4DC\uB294 \uC65C \uD544\uC694\uD55C\uAC00\uC694?",
  "tut.example": "\uC608\uC2DC \uC9C8\uBB38\uC744 \uB123\uC5B4 \uB480\uC5B4\uC694. \uBCF4\uB0B4\uBA74 \uB2F5\uC774 \uC5EC\uAE30\uB85C \uC640\uC694. \uC5F0\uC2B5\uB9CC \uD558\uB824\uBA74 Esc\uB85C \uB2EB\uC73C\uC138\uC694 {step}",
  "tut.own": "\uBCF4\uB0B4\uBA74 \uB2F5\uC774 \uC5EC\uAE30\uB85C \uC640\uC694 {step}",
  "tut.2": "\uC774 \uC9C0\uC801\uC740 \uC774 \uC904\uC5D0 \uAD00\uD55C \uB0B4\uC6A9\uC774\uC5D0\uC694. \uCF54\uB4DC\uB97C \uBCF4\uACE0 \uD310\uC815\uD558\uC138\uC694 {step}",
  "tut.3": "{key.accept}\uB294 \uC218\uB77D, {key.dismiss}\uB294 \uAE30\uAC01\uC774\uC5D0\uC694. \uD558\uB098\uB97C \uB20C\uB7EC \uBCF4\uC138\uC694 {step}",
  "tut.4": "\uB2E4\uC74C \uC9C0\uC801\uC73C\uB85C \uB118\uC5B4\uAC14\uC5B4\uC694. \uC798\uBABB \uB20C\uB800\uC73C\uBA74 {key.undo}\uB85C \uB418\uB3CC\uB9AC\uC138\uC694 {step}",
  "tut.comment": "\uD655\uC2E4\uD558\uC9C0 \uC54A\uC73C\uBA74 {key.comment}\uB85C \uB313\uAE00\uC744 \uB0A8\uAE30\uC138\uC694. '\uB4F1\uB85D \uD6C4 \uC804\uB2EC'\uC744 \uB204\uB974\uBA74 \uC5D0\uC774\uC804\uD2B8\uAC00 \uB2F5\uD560 \uB54C\uAE4C\uC9C0 \uC9C0\uC801\uC5D0 '\uC5D0\uC774\uC804\uD2B8 \uB2F5\uBCC0 \uB300\uAE30'\uAC00 \uBD99\uC5B4\uC694 {step}",
  "tut.focus": "\uC9C0\uAE08 \uBCFC \uACF3\uB9CC \uBC1D\uAC8C \uBCF4\uACE0 \uC2F6\uC73C\uBA74 {key.focusView}\uB97C \uB204\uB974\uAC70\uB098 \uC774 \uD1B1\uB2C8\uBC14\uD034(\uBCF4\uAE30 \uC124\uC815)\uC5D0\uC11C \uCF1C\uC138\uC694. {key.focusView}\uB97C \uB2E4\uC2DC \uB204\uB974\uBA74 \uAEBC\uC838\uC694 {step}",
  "tut.5": "\uB2E4 \uD310\uC815\uD558\uBA74 \uC5EC\uAE30\uC11C \uB9AC\uBDF0\uB97C \uC644\uB8CC\uD574\uC694. \uC0AC\uC6A9\uBC95\uC740 {key.guide}\uB85C \uB2E4\uC2DC \uBCFC \uC218 \uC788\uC5B4\uC694 {step}",
  "tut.pr.files": "\uBCC0\uACBD\uB41C \uD30C\uC77C\uC774\uC5D0\uC694. {key.nextFile}/{key.previousFile}\uB85C \uC774\uB3D9\uD558\uACE0, {key.viewed}\uB97C \uB204\uB974\uAC70\uB098 \uD655\uC778\uB780\uC744 \uC120\uD0DD\uD574 GitHub\uC5D0 \uD655\uC778 \uD45C\uC2DC\uB97C \uB0A8\uACA8\uC694 {step} \xB7 Esc \uAC74\uB108\uB6F0\uAE30",
  "tut.pr.plus": "\uC904 \uBC88\uD638\uC5D0 \uB9C8\uC6B0\uC2A4\uB97C \uC62C\uB9AC\uBA74 +\uAC00 \uB098\uD0C0\uB098\uC694. +\uB97C \uB204\uB974\uAC70\uB098 \uC5EC\uB7EC \uC904\uC744 \uB4DC\uB798\uADF8\uD574\uC11C \uB313\uAE00\uC744 \uB2EC\uC544\uC694 {step}",
  "tut.pr.threads": "PR\uC758 \uB313\uAE00\uACFC \uB9AC\uBDF0, \uC2A4\uB808\uB4DC\uAC00 \uBAA8\uC5EC \uC788\uC5B4\uC694. \uC2A4\uB808\uB4DC\uC758 \uC704\uCE58\uB97C \uB204\uB974\uBA74 \uCF54\uB4DC\uC5D0\uC11C \uBCFC \uC218 \uC788\uACE0, \uAC70\uAE30\uC11C \uB2F5\uAE00\uC744 \uB2EC\uAC70\uB098 \uD574\uACB0\uD560 \uC218 \uC788\uC5B4\uC694 {step}",
  "tut.pr.submit": "\uC0C8 \uB313\uAE00\uC740 \uBCF4\uB958 \uC911\uC73C\uB85C \uBAA8\uC5EC \uB9AC\uBDF0 \uD558\uB098\uB85C \uC81C\uCD9C\uB3FC\uC694. \uC758\uACAC \uB0A8\uAE30\uAE30, \uC2B9\uC778, \uBCC0\uACBD \uC694\uCCAD \uC911 \uD558\uB098\uB97C \uACE0\uB974\uC138\uC694 {step}",
  "tut.pr.agent": "\uC774 PR\uC758 \uC5D0\uC774\uC804\uD2B8 \uC138\uC158\uC744 \uC5F4\uC5B4 \uC9C8\uBB38\uD558\uAC70\uB098 \uC218\uC815\uC744 \uC694\uCCAD\uD558\uC138\uC694 {step}",
  "tut.pr.open": "\uB2E4\uB978 PR\uC740 \u2318\u2325G\uB85C \uC5F4\uC5B4\uC694. \uC0AC\uC6A9\uBC95\uC740 {key.guide}\uB85C \uB2E4\uC2DC \uBCFC \uC218 \uC788\uC5B4\uC694 {step}",
  "fix.fixed": "\uC0C8 \uC218\uC815",
  "fix.ok": "\uC218\uC815 \uD655\uC778",
  "fix.reopen": "\uB2E4\uC2DC \uC218\uC815 \uC694\uCCAD",
  "fix.okDone": "\uC218\uC815 \uD655\uC778 \uC644\uB8CC",
  "fix.reopenedDone": "\uB2E4\uC2DC \uC218\uC815 \uD544\uC694",
  "fix.say": "\uC5D0\uC774\uC804\uD2B8\uC758 \uC218\uC815 \uB0B4\uC6A9\uC744 \uC0B4\uD3B4\uBCF8 \uB4A4 \uD655\uC778\uD558\uAC70\uB098 \uB2E4\uC2DC \uC218\uC815\uC744 \uC694\uCCAD\uD558\uC138\uC694.",
  "fix.noChange": "\uBCC0\uACBD\uD558\uC9C0 \uC54A\uC74C: {reason}",
  "fix.sayNoChange": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uC544\uBB34\uAC83\uB3C4 \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB3D9\uC758\uD558\uBA74 \uD655\uC778\uD558\uACE0, \uC544\uB2C8\uBA74 \uC218\uC815\uC744 \uC694\uCCAD\uD558\uC138\uC694.",
  "fix.okToast": "\uC218\uC815\uC744 \uD655\uC778\uD588\uC5B4\uC694.",
  "fix.reopenToast": "\uB2E4\uC74C \uC804\uB2EC \uB54C \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uB2E4\uC2DC \uBCF4\uB0B4\uC694.",
  "delta.since": "\uB9C8\uC9C0\uB9C9\uC73C\uB85C \uBCF8 \uC774\uD6C4",
  "delta.fixed": "\uC0C8 \uC218\uC815 {n}",
  "delta.answered": "\uC0C8 \uB2F5\uBCC0 {n}",
  "delta.outside": "\uC9C0\uC801 \uBC94\uC704 \uBC16 \uBCC0\uACBD {n}\uC904",
  "delta.next": "\uB2E4\uC74C \uC0C8 \uD56D\uBAA9 ({n})",
  "delta.clear": "\uBAA8\uB450 \uD655\uC778 \uC644\uB8CC",
  "delta.outsideAt": "\uC9C0\uC801 \uBC94\uC704 \uBC16 \uBCC0\uACBD \xB7 {path}:{line} (+{adds} \u2212{dels})",
  "delta.outsideCut": "\uC9C0\uC801 \uBC94\uC704 \uBC16 \uBCC0\uACBD \xB7 {path}:{line} \xB7 \uBCC0\uACBD \uBC94\uC704\uAC00 \uCEE4\uC11C \uD45C\uC2DC\uD560 \uC218 \uC5C6\uC5B4\uC694.",
  "checks.pass": "\uAC80\uC0AC \uD1B5\uACFC",
  "checks.skipped": "\uAC80\uC0AC \uC0DD\uB7B5",
  "checks.fail": "\uAC80\uC0AC {n}\uAC1C \uC2E4\uD328",
  "checks.pending": "\uAC80\uC0AC \uC911",
  "checks.aria": "\uD504\uB85C\uC81D\uD2B8 \uAC80\uC0AC",
  "checks.agent": "\uC218\uC815 \uC5D0\uC774\uC804\uD2B8\uAC00 \uC2E4\uD589 \xB7 {time}",
  "checks.agentEarlier": "\uC218\uC815 \uC5D0\uC774\uC804\uD2B8\uAC00 \uC774\uC804 \uCEE4\uBC0B\uC5D0\uC11C \uC2E4\uD589 \xB7 {time}",
  "checks.earlier": "\uC774\uC804 \uCEE4\uBC0B\uC758 \uAC80\uC0AC",
  "checks.github": "GitHub \xB7 {head}\uC758 PR",
  "checks.noGh": "gh\uB97C \uCC3E\uC9C0 \uBABB\uD574 GitHub \uAC80\uC0AC\uB294 \uBCF4\uC774\uC9C0 \uC54A\uC544\uC694.",
  "checks.st.pass": "\uD1B5\uACFC",
  "checks.st.fail": "\uC2E4\uD328",
  "checks.st.pending": "\uC9C4\uD589 \uC911",
  "checks.st.skipped": "\uC0DD\uB7B5",
  "bulk.desc": "\uD55C\uAEBC\uBC88\uC5D0 \uD310\uC815\uD574\uB3C4 \uB418\uB294 \uC9C0\uC801",
  "bulk.descInfo": "\uACE0\uCE58\uC9C0 \uC54A\uC544\uB3C4 \uB418\uB294 \uC9C0\uC801",
  "bulk.accept": "{n}\uAC1C \uBAA8\uB450 \uC218\uB77D",
  "bulk.dismiss": "{n}\uAC1C \uBAA8\uB450 \uAE30\uAC01\u2026",
  "section.fix": "\uC218\uC815\uD560 \uC9C0\uC801",
  "section.decide": "\uD310\uC815\uD560 \uC9C0\uC801",
  "section.note": "\uCC38\uACE0",
  "section.together": "\uBC1C\uC0DD \uAC00\uB2A5\uC131\uC774 \uC788\uB294 \uC9C0\uC801",
  "section.outside": "\uBCC0\uACBD \uBC94\uC704 \uBC16 \uC9C0\uC801",
  "outside.desc": "\uD310\uC815\uD558\uC9C0 \uC54A\uC544\uB3C4 \uB3FC\uC694",
  "part.background": "\uBC30\uACBD",
  "part.what": "\uBC1C\uC0DD \uC0C1\uD669",
  "part.result": "\uACB0\uACFC",
  "part.fix": "\uC218\uC815 \uBC29\uBC95",
  "part.edit": "\uC81C\uC548 \uD3B8\uC9D1 \xB7 {place}",
  "basis.rule": "\uADDC\uCE59",
  "basis.requirement": "\uC694\uAD6C\uC0AC\uD56D",
  "basis.scenario": "\uC2DC\uB098\uB9AC\uC624",
  "basis.open": "\uAC00\uC774\uB4DC \uC5F4\uAE30",
  "conf.plausible": "\uBBF8\uAC80\uC99D",
  "conf.plausibleTitle": "\uB9AC\uBDF0\uC5B4\uAC00 \uAC80\uC99D\uD558\uC9C0 \uC54A\uC740 \uC9C0\uC801\uC774\uC5D0\uC694",
  "agreed.badge": "{who}\uB3C4 \uC9C0\uC801",
  "agreed.title": "{who}\uB3C4 \uC9C0\uC801\uD588\uC5B4\uC694",
  "row.revisit": "\uB2E4\uC2DC \uD310\uC815",
  "revisit.line": "\uC774\uC804 \uD310\uC815: {decision} ({commit}). \uD310\uC815\uD55C \uB4A4 \uC774 \uC704\uCE58\uC758 \uCF54\uB4DC\uAC00 \uBC14\uB00C\uC5C8\uC5B4\uC694.",
  "revisit.similarHead": "\uC774\uC804 \uD310\uC815",
  "revisit.similar": "\uC774 \uC704\uCE58\uC758 \uBE44\uC2B7\uD55C \uC9C0\uC801 \u201C{title}\u201D\uC5D0 {decision} \uD310\uC815\uC744 \uB0B4\uB838\uC5B4\uC694. \uAC19\uC740 \uBB38\uC81C\uC778\uC9C0 \uD655\uC778\uD574 \uBCF4\uC138\uC694.",
  "revisit.dismissed": "\uAE30\uAC01 ({reason})",
  "revisit.chose": "\u201C{choice}\u201D \uC120\uD0DD",
  "decide.say": "\uD558\uB098\uB97C \uACE0\uB974\uC138\uC694",
  "status.chosen": "\u2713 \uC120\uD0DD: {choice}",
  "toast.chosen": "\uC120\uD0DD: {choice} \xB7 {key.undo} \uB418\uB3CC\uB9AC\uAE30",
  "fix.serves": "\u2192 {title}",
  "fix.reason": "\uC9C0\uC801\uACFC \uBB34\uAD00\uD55C \uBCC0\uACBD: {reason}",
  "fix.unexplained": "\uC124\uBA85 \uC5C6\uB294 \uBCC0\uACBD",
  "cue.looseFix": "\uC774 \uBCC0\uACBD\uC5D0 \uC5F0\uACB0\uB41C \uC9C0\uC801\uC774 \uC5C6\uC5B4\uC694.",
  "head.whatItDoes": "\uBCC0\uACBD \uB0B4\uC6A9 \uC694\uC57D",
  "head.verdict": "\uD310\uC815",
  "head.notChecked": "\uD655\uC778\uD558\uC9C0 \uBABB\uD55C \uD56D\uBAA9",
  "head.aria": "\uB9AC\uBDF0 \uC694\uC57D",
  "welcome.title": "\uBB34\uC5C7\uBD80\uD130 \uB9AC\uBDF0\uD560\uAE4C\uC694?",
  "welcome.desc": "GitHub PR\uC744 \uC5F4\uAC70\uB098 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uBCC0\uACBD \uC0AC\uD56D\uC758 \uB9AC\uBDF0\uB97C \uB9E1\uAE30\uC138\uC694.",
  "welcome.github": "GitHub PR \uBCF4\uAE30",
  "welcome.ghDesc": "\uC5D0\uC774\uC804\uD2B8 \uC5C6\uC774 \uBC14\uB85C \uBCFC \uC218 \uC788\uC5B4\uC694.",
  "welcome.agent": "\uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uB9AC\uBDF0 \uB9E1\uAE30\uAE30",
  "welcome.agentDesc": "\uC774 \uBE0C\uB79C\uCE58\uC758 \uBCC0\uACBD\uC744 \uB9AC\uBDF0\uD558\uACE0, \uB05D\uB098\uBA74 \uC5EC\uAE30\uC11C \uBCFC \uC218 \uC788\uC5B4\uC694.",
  "welcome.checking": "\uD655\uC778 \uC911\u2026",
  "welcome.ghReady": "GitHub CLI \uB85C\uADF8\uC778\uB428",
  "welcome.recheck": "\uB2E4\uC2DC \uD655\uC778",
  "welcome.ghAuth": "gh\uAC00 GitHub\uC5D0 \uB85C\uADF8\uC778\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC544\uC694. \uD130\uBBF8\uB110\uC5D0\uC11C gh auth login\uC744 \uC2E4\uD589\uD55C \uB4A4 \u2018{recheck}\u2019\uC744 \uB204\uB974\uC138\uC694.",
  "welcome.ghMissing": "GitHub CLI(gh)\uAC00 \uC124\uCE58\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC544\uC694. \uD130\uBBF8\uB110\uC5D0\uC11C brew install gh\uB85C \uC124\uCE58\uD558\uACE0 gh auth login\uC744 \uC2E4\uD589\uD55C \uB4A4 \u2018{recheck}\u2019\uC744 \uB204\uB974\uC138\uC694.",
  "welcome.prInput": "PR \uC8FC\uC18C \uB610\uB294 \uBC88\uD638",
  "welcome.open": "\uC5F4\uAE30",
  "welcome.start": "\uB9AC\uBDF0 \uC2DC\uC791 \xB7 {agent}",
  "welcome.target": "\uB300\uC0C1 {branch} \xB7 \uBCC0\uACBD\uB41C \uD30C\uC77C {count}\uAC1C",
  "welcome.noGit": "\uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB294 Git \uC800\uC7A5\uC18C\uC5D0 \uC18D\uD574 \uC788\uC9C0 \uC54A\uC544\uC694.",
  "welcome.noChanges": "\uC774 \uBE0C\uB79C\uCE58\uC5D0\uB294 \uC544\uC9C1 \uB9AC\uBDF0\uD560 \uBCC0\uACBD\uC774 \uC5C6\uC5B4\uC694.",
  "welcome.working": "\uB9AC\uBDF0 \uC9C4\uD589 \uC911\u2026",
  "welcome.openReview": "\uB9AC\uBDF0 \uC5F4\uAE30",
  "welcome.keys": "\uB9AC\uBDF0\uD560 \uB54C \uC4F0\uB294 \uD0A4",
  "welcome.reopen": "\uB2E4\uC2DC \uC5F4\uB824\uBA74 \uBA85\uB839 \uD314\uB808\uD2B8\uC5D0\uC11C {command} \uC2E4\uD589",
  "welcome.docs": "\uC790\uC138\uD55C \uC0AC\uC6A9\uBC95",
  "gh.err.noGh": "GitHub CLI(gh)\uAC00 \uC124\uCE58\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC544\uC694. \uC124\uCE58(brew install gh)\uD55C \uB4A4 gh auth login\uC744 \uC2E4\uD589\uD558\uC138\uC694.",
  "gh.err.auth": "gh\uAC00 GitHub\uC5D0 \uB85C\uADF8\uC778\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC544\uC694. \uD130\uBBF8\uB110\uC5D0\uC11C gh auth login\uC744 \uC2E4\uD589\uD55C \uB4A4 \uC0C8\uB85C\uACE0\uCE68\uD558\uC138\uC694.",
  "gh.err.sso": "\uC870\uC9C1\uC758 SAML SSO\uAC00 gh \uD1A0\uD070\uC744 \uCC28\uB2E8\uD588\uC5B4\uC694. GitHub\uC5D0\uC11C \uC870\uC9C1\uC5D0 \uB300\uD574 gh \uD1A0\uD070\uC744 \uC2B9\uC778\uD55C \uB4A4 \uC0C8\uB85C\uACE0\uCE68\uD558\uC138\uC694. {url}",
  "gh.err.forbidden": "GitHub\uAC00 \uAC70\uBD80\uD588\uC5B4\uC694: {detail}",
  "gh.err.notFound": "GitHub\uC5D0 \uC5C6\uAC70\uB098 gh \uACC4\uC815\uC774 \uBCFC \uC218 \uC5C6\uC5B4\uC694: {detail}",
  "gh.err.rateLimited": "GitHub \uC694\uCCAD \uD55C\uB3C4\uB97C \uB2E4 \uC37C\uC5B4\uC694. {at} \uC774\uD6C4\uC5D0 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "gh.err.network": "GitHub\uC5D0 \uC5F0\uACB0\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694: {detail}",
  "gh.err.invalid": "GitHub\uAC00 \uC694\uCCAD\uC744 \uAC70\uBD80\uD588\uC5B4\uC694: {detail}",
  "gh.err.graphql": "GitHub \uC624\uB958: {detail}",
  "gh.err.stale": "PR\uC5D0 \uC0C8 \uCEE4\uBC0B({detail})\uC774 \uC788\uC5B4\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC73C\uB2C8 \uC0C8\uB85C\uACE0\uCE68\uD55C \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "gh.err.localAhead": "\uC774 \uB9AC\uBDF0\uC758 \uBCC0\uACBD \uB0B4\uC6A9\uC774 PR \uCD5C\uC2E0 \uCEE4\uBC0B\uACFC \uB2EC\uB77C\uC694({detail}). \uB85C\uCEEC \uCEE4\uBC0B\uC774 \uC788\uC73C\uBA74 \uBA3C\uC800 \uD478\uC2DC\uD55C \uB4A4 \uC0C8\uB85C\uACE0\uCE68\uD558\uC138\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC5B4\uC694.",
  "gh.err.unknownOutcome": "GitHub\uC5D0 \uBC18\uC601\uB410\uB294\uC9C0 \uD655\uC2E4\uD558\uC9C0 \uC54A\uC544\uC694({detail}). \uB2E4\uC2DC \uBCF4\uB0B4\uAE30 \uC804\uC5D0 \uC0C8\uB85C\uACE0\uCE68\uD574\uC11C \uD655\uC778\uD558\uC138\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC5B4\uC694.",
  "gh.err.changed": "\uD654\uBA74\uC5D0 \uBCF4\uC778 \uB4A4 GitHub\uC5D0\uC11C \uBC14\uB00C\uC5B4 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC9C0\uAE08 \uCD5C\uC2E0 \uC0C1\uD0DC\uB97C \uBCF4\uC5EC \uB4DC\uB9AC\uB2C8 \uD655\uC778\uD55C \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC5B4\uC694.",
  "gh.err.busy": "\uC774\uC804 \uC694\uCCAD\uC744 \uC544\uC9C1 \uBCF4\uB0B4\uB294 \uC911\uC774\uC5D0\uC694.",
  "gh.err.noPr": "\uC774 \uBE0C\uB79C\uCE58\uC5D0\uB294 GitHub PR\uC774 \uC5C6\uC5B4\uC694.",
  "gh.err.whichPr": "\uC774 \uBE0C\uB79C\uCE58\uC758 PR\uC744 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. {detail}. {gone, select, none {} other {\uC120\uD0DD\uD588\uB358 {gone} PR\uC740 \uC774 \uBE0C\uB79C\uCE58\uC5D0 \uC18D\uD558\uC9C0 \uC54A\uC544\uC694. }}{full, select, none {} other {{full}\uC5D0\uC11C \uC774 \uC774\uB984\uC758 \uBE0C\uB79C\uCE58\uB85C \uB9CC\uB4E0 PR\uC774 \uB108\uBB34 \uB9CE\uC544 \uBAA8\uB450 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694. }}{shown, plural, =0 {} other {\uD6C4\uBCF4 \uC911 \uCC98\uC74C #\uAC1C\uB97C \uD45C\uC2DC\uD574\uC694. }}\uBAA9\uB85D\uC5D0\uC11C PR\uC744 \uACE0\uB974\uAC70\uB098 URL\uB85C \uC5EC\uC138\uC694.",
  "gh.err.account": "\uD604\uC7AC gh \uACC4\uC815({detail})\uC774 \uC774 PR\uC744 \uC77D\uC740 \uACC4\uC815\uACFC \uB2EC\uB77C \uC694\uCCAD\uC744 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uC774\uC804 \uACC4\uC815\uC5D0 \uBCF4\uAD00\uD588\uC5B4\uC694. gh\uC5D0\uC11C \uADF8 \uACC4\uC815\uC73C\uB85C \uB2E4\uC2DC \uC804\uD658\uD558\uBA74 \uAE00\uC774 \uD45C\uC2DC\uB3FC\uC694.",
  "gh.err.oldDraft": "\uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC758 \uB313\uAE00\uC774 \uC774\uC804 \uCEE4\uBC0B({detail})\uC5D0 \uB2EC\uB824 \uC788\uC5B4 \uC694\uCCAD\uC744 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB9AC\uBDF0 \uC81C\uCD9C \uBA54\uB274\uC5D0\uC11C \uC0AD\uC81C\uD558\uAC70\uB098 GitHub\uC5D0\uC11C \uC81C\uCD9C\uD55C \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC5B4\uC694.",
  "gh.err.draftCommit": "GitHub\uAC00 \uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC758 \uCEE4\uBC0B\uC744 \uC54C\uB824 \uC8FC\uC9C0 \uC54A\uC544 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB9AC\uBDF0 \uC81C\uCD9C \u2192 \uC0AD\uC81C\uB85C \uC9C0\uC6B0\uAC70\uB098 GitHub\uC5D0\uC11C \uC81C\uCD9C\uD55C \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC5B4\uC694.",
  "gh.err.draftLarge": "\uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC758 \uB313\uAE00\uC774 {detail}\uAC1C\uB85C Verdict\uAC00 \uD55C \uBC88\uC5D0 \uD655\uC778\uD560 \uC218 \uC788\uB294 \uC218\uBCF4\uB2E4 \uB9CE\uC544 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. GitHub\uC5D0\uC11C \uC81C\uCD9C\uD558\uAC70\uB098 \uC0AD\uC81C\uD558\uC138\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC5B4\uC694.",
  "gh.err.mergeChanged": "\uD654\uBA74\uC5D0 \uBCF4\uC778 \uB4A4 GitHub\uC5D0\uC11C \uBCD1\uD569 \uC870\uAC74\uC774 \uBC14\uB00C\uC5B4 \uBCD1\uD569\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC0C8\uB85C\uACE0\uCE68\uD574\uC11C \uD655\uC778\uD55C \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "gh.err.mergePolicy": "{detail} \uBE0C\uB79C\uCE58\uC758 \uBCD1\uD569 \uADDC\uCE59\uC744 \uC77D\uC9C0 \uBABB\uD574 \uBCD1\uD569 \uBC29\uC2DD\uC744 \uD45C\uC2DC\uD558\uC9C0 \uC54A\uC544\uC694.",
  "gh.err.mergeBypass": "{detail} \uBE0C\uB79C\uCE58\uC758 \uADDC\uCE59\uC744 \uC6B0\uD68C\uD560 \uC218 \uC788\uB294 \uACC4\uC815\uC774\uB77C, \uC5EC\uAE30\uC11C \uBCD1\uD569\uD558\uBA74 \uADDC\uCE59\uC744 \uC54C\uB9BC \uC5C6\uC774 \uAC74\uB108\uB6F8 \uC218 \uC788\uC5B4\uC694. GitHub\uC5D0\uC11C \uBCD1\uD569\uD558\uC138\uC694.",
  "gh.badUrl": "\uC62C\uBC14\uB978 PR \uC8FC\uC18C\uB098 \uBC88\uD638\uB97C \uC785\uB825\uD558\uC138\uC694. PR URL, owner/repo#123, owner/repo 123 \uB610\uB294 123\uC744 \uC0AC\uC6A9\uD560 \uC218 \uC788\uC5B4\uC694.",
  "gh.noRepo": "\uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC5D0\uC11C gh\uAC00 GitHub \uC800\uC7A5\uC18C\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694. owner/repo#123\uC73C\uB85C \uC785\uB825\uD558\uC138\uC694.",
  "file.renamedFrom": "{path}\uC5D0\uC11C \uC774\uB3D9",
  "moved.to": "\uC774\uB3D9\uD55C \uC704\uCE58: {place}",
  "moved.from": "\uC6D0\uB798 \uC704\uCE58: {place}",
  "moved.toFile": "\uB2E4\uB978 \uD30C\uC77C\uB85C \uC62E\uAE40",
  "moved.fromFile": "\uB2E4\uB978 \uD30C\uC77C\uC5D0\uC11C \uC62E\uACA8 \uC634",
  "moved.toHere": "\uC774 \uD30C\uC77C\uC758 \uB2E4\uB978 \uACF3\uC73C\uB85C \uC62E\uAE40",
  "moved.fromHere": "\uC774 \uD30C\uC77C\uC758 \uB2E4\uB978 \uACF3\uC5D0\uC11C \uC62E\uACA8 \uC634",
  "moved.changed": "{n}\uC904 \uC911 {changed}\uC904\uB9CC \uBC14\uB01C",
  "moved.same": "\uBC14\uB010 \uC904 \uC5C6\uC74C",
  "moved.short": "{changed}/{n}\uC904 \uBC14\uB01C",
  "moved.seeNew": "\uC62E\uAE34 \uC790\uB9AC \uBCF4\uAE30",
  "moved.seeOld": "\uC6D0\uB798 \uC790\uB9AC \uBCF4\uAE30",
  "screens.button": "\uD654\uBA74 {n}",
  "screens.title": "\uC774 \uD30C\uC77C\uC774 \uBC14\uAFB8\uB294 \uD654\uBA74\uC758 \uC804\uD6C4 \uADF8\uB9BC",
  "screens.views": "\uBE44\uAD50 \uBC29\uBC95",
  "screens.view.side": "\uB098\uB780\uD788",
  "screens.view.swipe": "\uBC00\uC5B4 \uBCF4\uAE30",
  "screens.view.changes": "\uBC14\uB010 \uACF3",
  "screens.before": "\uC774\uC804",
  "screens.after": "\uC774\uD6C4",
  "screens.added": "\uC0C8 \uADF8\uB9BC\uC774\uB77C \uC774\uC804 \uADF8\uB9BC\uC774 \uC5C6\uC5B4\uC694.",
  "screens.deleted": "\uC0AD\uC81C\uB41C \uADF8\uB9BC\uC774\uB77C \uC774\uD6C4 \uADF8\uB9BC\uC774 \uC5C6\uC5B4\uC694.",
  "screens.areas": "\uBC14\uB010 \uACF3 {n}",
  "screens.same": "\uB208\uC5D0 \uBCF4\uC774\uB294 \uCC28\uC774\uAC00 \uC5C6\uC5B4\uC694",
  "screens.same.frames": "\uCCAB \uC7A5\uBA74\uB9CC \uBE44\uAD50\uD588\uACE0 \uAC19\uC544\uC694",
  "screens.same.colours": "\uC791\uC740 \uC0C9 \uCC28\uC774\uB97C \uBE7C\uBA74 \uAC19\uC544\uC694",
  "screens.same.both": "\uCCAB \uC7A5\uBA74\uB9CC \uBE44\uAD50\uD588\uACE0 \uC791\uC740 \uC0C9 \uCC28\uC774\uB97C \uBE7C\uBA74 \uAC19\uC544\uC694",
  "screens.uncompared": "\uADF8\uB9BC\uC744 \uBE44\uAD50\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "screens.split": "\uC774\uC804\uACFC \uC774\uD6C4\uC758 \uACBD\uACC4",
  "screens.previous": "\uC774\uC804 \uADF8\uB9BC",
  "screens.next": "\uB2E4\uC74C \uADF8\uB9BC",
  "screens.reading": "\uADF8\uB9BC\uC744 \uC77D\uB294 \uC911\u2026",
  "screens.failed": "\uADF8\uB9BC\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "screens.never": "\uC5EC\uAE30\uC5D0 \uD45C\uC2DC\uD560 \uC218 \uC5C6\uB294 \uADF8\uB9BC\uC774\uC5D0\uC694. PNG, JPEG, GIF, WebP\uB97C 5 MiB, 5\uCC9C\uB9CC \uD53D\uC140\uAE4C\uC9C0 \uD45C\uC2DC\uD574\uC694.",
  "make.button": "\uC804\uD6C4 \uD654\uBA74 \uB9CC\uB4E4\uAE30",
  "make.title": "\uD504\uB85C\uC81D\uD2B8\uC758 Storybook\uC73C\uB85C \uB9CC\uB4DC\uB294 \uBCC0\uACBD \uC804\uD6C4 \uADF8\uB9BC",
  "make.making": "\uD654\uBA74 \uB9CC\uB4DC\uB294 \uC911\u2026",
  "make.note": "\uC774 PR\uC758 \uCF54\uB4DC\uB97C \uC774 \uCEF4\uD4E8\uD130\uC5D0\uC11C \uC2E4\uD589\uD574\uC694. \uC784\uC2DC \uD3F4\uB354\uC5D0\uC11C \uBCC0\uACBD \uC804\uACFC \uD6C4\uC758 \uD328\uD0A4\uC9C0\uB97C \uC124\uCE58\uD558\uACE0 Storybook\uC744 \uBE4C\uB4DC\uD574\uC694. \uBA87 \uBD84 \uAC78\uB9AC\uACE0, \uADF8\uB3D9\uC548 \uB9AC\uBDF0\uB97C \uACC4\uC18D\uD560 \uC218 \uC788\uC5B4\uC694.",
  "make.reach.mac": "\uC0CC\uB4DC\uBC15\uC2A4\uAC00 \uB2E4\uB978 \uD30C\uC77C, \uB85C\uADF8\uC778 \uC815\uBCF4, \uB2E4\uB978 \uD504\uB85C\uADF8\uB7A8\uC5D0 \uB2FF\uC9C0 \uBABB\uD558\uAC8C \uB9C9\uC544\uC694. \uD328\uD0A4\uC9C0\uB97C \uC124\uCE58\uD558\uB294 \uB3D9\uC548\uC5D0\uB294 \uC778\uD130\uB137\uACFC \uB85C\uCEEC \uB124\uD2B8\uC6CC\uD06C\uC5D0 \uB2FF\uACE0, \uC774 PR\uC758 \uC18C\uC2A4 \uCF54\uB4DC\uC640 \uCCB4\uD06C\uC544\uC6C3\uC5D0\uC11C \uBCF5\uC0AC\uD55C \uD328\uD0A4\uC9C0\uB97C \uBC16\uC73C\uB85C \uBCF4\uB0BC \uC218\uB3C4 \uC788\uC5B4\uC694. \uC124\uCE58 \uC2A4\uD06C\uB9BD\uD2B8\uB294 \uADF8\uAC83 \uC5C6\uC774 \uBE4C\uB4DC\uAC00 \uC2E4\uD328\uD560 \uB54C\uB9CC \uC2E4\uD589\uD574\uC694. \uB05D\uB09C \uB4A4\uC5D0\uB3C4 \uD504\uB85C\uC138\uC2A4\uAC00 \uC0CC\uB4DC\uBC15\uC2A4 \uC548\uC5D0 \uB124\uD2B8\uC6CC\uD06C \uC5C6\uC774 \uB0A8\uC744 \uC218 \uC788\uC5B4\uC694.",
  "make.reach.linux": "\uC0CC\uB4DC\uBC15\uC2A4\uAC00 \uB2E4\uB978 \uD30C\uC77C\uACFC \uB85C\uADF8\uC778 \uC815\uBCF4\uC5D0 \uB2FF\uC9C0 \uBABB\uD558\uAC8C \uB9C9\uC544\uC694. \uD328\uD0A4\uC9C0\uB97C \uC124\uCE58\uD558\uB294 \uB3D9\uC548\uC5D0\uB294 \uC778\uD130\uB137, \uB85C\uCEEC \uB124\uD2B8\uC6CC\uD06C, \uC774 \uCEF4\uD4E8\uD130\uC758 \uC11C\uBC84\uC5D0 \uB2FF\uACE0, \uC774 PR\uC758 \uC18C\uC2A4 \uCF54\uB4DC\uC640 \uCCB4\uD06C\uC544\uC6C3\uC5D0\uC11C \uBCF5\uC0AC\uD55C \uD328\uD0A4\uC9C0\uB97C \uBC16\uC73C\uB85C \uBCF4\uB0BC \uC218\uB3C4 \uC788\uC5B4\uC694. \uC124\uCE58 \uC2A4\uD06C\uB9BD\uD2B8\uB294 \uADF8\uAC83 \uC5C6\uC774 \uBE4C\uB4DC\uAC00 \uC2E4\uD328\uD560 \uB54C\uB9CC \uC2E4\uD589\uD574\uC694.",
  "make.run": "\uC2E4\uD589\uD558\uACE0 \uB9CC\uB4E4\uAE30",
  "make.stop": "\uC911\uC9C0",
  "make.meanwhile": "\uB9AC\uBDF0\uB97C \uACC4\uC18D\uD558\uC138\uC694. \uD0ED\uC744 \uB5A0\uB098\uB3C4 \uACC4\uC18D \uC9C4\uD589\uB3FC\uC694.",
  "make.made": "\uADF8\uB9BC\uC774 \uC900\uBE44\uB410\uC5B4\uC694.",
  "make.none": "\uC774\uBC88 \uC2E4\uD589\uC5D0\uC11C\uB294 \uC774 \uD30C\uC77C\uC758 \uADF8\uB9BC\uC744 \uB9CC\uB4E4\uC9C0 \uBABB\uD588\uC5B4\uC694. Storybook\uC5D0 \uC774 \uD30C\uC77C\uC758 \uC2A4\uD1A0\uB9AC\uAC00 \uC5C6\uAC70\uB098, \uD55C \uBC88\uC5D0 \uB9CC\uB4DC\uB294 \uC2A4\uD1A0\uB9AC 60\uAC1C\uB97C \uB118\uC5C8\uC5B4\uC694. \uC5EC\uAE30\uC11C \uB9CC\uB4E4\uBA74 \uC774 \uD30C\uC77C\uBD80\uD130 \uB9CC\uB4E4\uC5B4\uC694.",
  "make.stopped": "\uC911\uC9C0\uD588\uC5B4\uC694. \uB0A8\uAE34 \uAC83\uC740 \uC5C6\uC5B4\uC694.",
  "make.output": "\uD504\uB85C\uC81D\uD2B8 \uB3C4\uAD6C\uC758 \uCD9C\uB825",
  "make.unstable": "\uBD88\uC548\uC815",
  "make.unstableTitle": "\uAC19\uC740 \uCEE4\uBC0B\uC744 \uB450 \uBC88 \uCC0D\uC740 \uADF8\uB9BC\uC774 \uC11C\uB85C \uB2EC\uB77C\uC11C, \uC5EC\uAE30 \uBCF4\uC774\uB294 \uCC28\uC774\uB294 \uC774 \uBCC0\uACBD \uB54C\uBB38\uC774 \uC544\uB2D0 \uC218 \uC788\uC5B4\uC694.",
  "make.step.files": "\uB450 \uCEE4\uBC0B\uC744 \uC791\uC5C5 \uD3F4\uB354\uC5D0 \uC4F0\uB294 \uC911",
  "make.step.install": "\uD328\uD0A4\uC9C0 \uC124\uCE58 \uC911",
  "make.step.scripts": "\uD328\uD0A4\uC9C0\uC758 \uC124\uCE58 \uC2A4\uD06C\uB9BD\uD2B8 \uC2E4\uD589 \uC911",
  "make.step.build": "Storybook \uBE4C\uB4DC \uC911",
  "make.step.pictures": "\uADF8\uB9BC \uCC0D\uB294 \uC911",
  "make.lacks.sandbox": "\uADF8\uB9BC\uC744 \uB9CC\uB4E4\uB824\uBA74 PR \uCF54\uB4DC\uB97C \uAC00\uB458 \uC0CC\uB4DC\uBC15\uC2A4\uAC00 \uD544\uC694\uD574\uC694: macOS, \uB610\uB294 bubblewrap(bwrap)\uC744 \uC124\uCE58\uD55C Linux. \uC900\uBE44\uD55C \uB4A4 \uB9AC\uBDF0\uB97C \uB2E4\uC2DC \uC5EC\uC138\uC694.",
  "make.lacks.browser": "\uADF8\uB9BC\uC744 \uB9CC\uB4E4\uB824\uBA74 \uC774 \uCEF4\uD4E8\uD130\uC5D0 Chrome, Edge, Brave, Chromium \uC911 \uD558\uB098\uAC00 \uD544\uC694\uD574\uC694. \uC900\uBE44\uD55C \uB4A4 \uB9AC\uBDF0\uB97C \uB2E4\uC2DC \uC5EC\uC138\uC694.",
  "make.lacks.node": "\uADF8\uB9BC\uC744 \uB9CC\uB4E4\uB824\uBA74 \uC774 \uCEF4\uD4E8\uD130\uC5D0 Node.js\uAC00 \uD544\uC694\uD574\uC694. \uC900\uBE44\uD55C \uB4A4 \uB9AC\uBDF0\uB97C \uB2E4\uC2DC \uC5EC\uC138\uC694.",
  "make.failed.busy": "\uB2E4\uB978 \uADF8\uB9BC\uC744 \uB9CC\uB4E4\uACE0 \uC788\uC5B4\uC694. \uB05D\uB098\uBA74 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "make.failed.browser": "\uBE0C\uB77C\uC6B0\uC800\uAC00 \uC885\uB8CC\uB410\uAC70\uB098 \uC751\uB2F5\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "make.failed.node": "\uC774 \uCEF4\uD4E8\uD130\uC5D0\uC11C Node.js\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "make.failed.files": "\uB450 \uCEE4\uBC0B\uC744 \uC791\uC5C5 \uD3F4\uB354\uC5D0 \uC4F0\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "make.failed.lock": "\uD504\uB85C\uC81D\uD2B8\uC5D0 lockfile\uC774 \uC5C6\uC5B4\uC11C \uC815\uD574\uC9C4 \uD328\uD0A4\uC9C0\uB97C \uC124\uCE58\uD560 \uC218 \uC5C6\uC5B4\uC694.",
  "make.failed.tool": "Bun\uC740 \uC544\uC9C1 \uC4F8 \uC218 \uC5C6\uC5B4\uC694. npm, Yarn, pnpm\uC744 \uC9C0\uC6D0\uD574\uC694.",
  "make.failed.corepack": "\uC5EC\uAE30\uC11C Yarn\uACFC pnpm\uC744 \uC4F0\uB824\uBA74 Corepack\uC774 \uD544\uC694\uD574\uC694. \uC124\uCE58\uD55C \uB4A4(`npm install -g corepack`) \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "make.failed.install": "\uD328\uD0A4\uC9C0\uB97C \uC124\uCE58\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uCF54\uB4DC\uC5D0 \uB85C\uADF8\uC778 \uC815\uBCF4\uB97C \uC8FC\uC9C0 \uC54A\uC73C\uBBC0\uB85C \uBE44\uACF5\uAC1C \uB808\uC9C0\uC2A4\uD2B8\uB9AC\uB294 \uC4F8 \uC218 \uC5C6\uC5B4\uC694. lockfile\uC774 \uAC19\uC740 \uCCB4\uD06C\uC544\uC6C3\uC5D0 \uADF8 lockfile\uC774 \uB9C8\uC9C0\uB9C9\uC73C\uB85C \uBC14\uB010 \uB4A4 \uC124\uCE58\uD55C \uD328\uD0A4\uC9C0\uAC00 \uC788\uC73C\uBA74 \uADF8\uAC83\uC744 \uC368\uC694.",
  "make.failed.scripts": "\uD328\uD0A4\uC9C0\uC758 \uC124\uCE58 \uC2A4\uD06C\uB9BD\uD2B8 \uC5C6\uC774\uB294 \uBE4C\uB4DC\uAC00 \uC2E4\uD328\uD588\uC5B4\uC694. \uC2E4\uD589\uD558\uBA74 \uC2A4\uD06C\uB9BD\uD2B8\uAE4C\uC9C0 \uC368\uC11C \uC2DC\uB3C4\uD574\uC694.",
  "make.failed.build": "Storybook\uC744 \uBE4C\uB4DC\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "make.failed.refused": "\uBE4C\uB4DC\uAC00 \uC0CC\uB4DC\uBC15\uC2A4\uC5D0\uC11C \uD5C8\uC6A9\uD558\uC9C0 \uC54A\uB294 \uC77C\uC744 \uD558\uB824\uACE0 \uD588\uC5B4\uC694. \uB124\uD2B8\uC6CC\uD06C\uB098 \uC791\uC5C5 \uD3F4\uB354 \uBC16\uC758 \uD30C\uC77C \uB4F1\uC774\uC5D0\uC694.",
  "make.failed.storybook": "\uD504\uB85C\uC81D\uD2B8\uC5D0 Storybook 7 \uC774\uC0C1\uC774 \uC5C6\uC5B4\uC694.",
  "make.failed.stories": "Storybook\uC744 \uBE4C\uB4DC\uD588\uC9C0\uB9CC \uC774 \uC2A4\uD1A0\uB9AC\uAC00 \uC5C6\uC5B4\uC694.",
  "make.failed.time": "20\uBD84\uC774 \uB118\uC5B4 \uC885\uB8CC\uD588\uC5B4\uC694.",
  "make.failed.memory": "\uBA54\uBAA8\uB9AC\uB97C 4 GB \uB118\uAC8C \uC368\uC11C \uC885\uB8CC\uD588\uC5B4\uC694.",
  "make.failed.other": "\uADF8\uB9BC\uC744 \uB9CC\uB4E4\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "file.note.binary": "\uBC14\uC774\uB108\uB9AC \uD30C\uC77C\uC774\uB77C \uD45C\uC2DC\uD558\uAC70\uB098 \uB313\uAE00\uC744 \uB2EC \uC218 \uC788\uB294 \uC904\uC774 \uC5C6\uC5B4\uC694.",
  "file.note.missing": "\uC774 \uD30C\uC77C\uC758 \uBCC0\uACBD \uB0B4\uC6A9\uC774 \uC5C6\uC5B4\uC694. GitHub\uAC00 \uD328\uCE58\uB97C \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uAC70\uB098 PR\uC774 \uB108\uBB34 \uCEE4\uC11C \uB9AC\uBDF0\uC5D0 \uBAA8\uB450 \uB2F4\uC9C0 \uBABB\uD588\uC5B4\uC694. GitHub\uC5D0\uC11C \uD655\uC778\uD558\uC138\uC694.",
  "file.note.renamed": "\uB0B4\uC6A9 \uBCC0\uACBD \uC5C6\uC774 \uC774\uB984\uB9CC \uBC14\uB00C\uC5C8\uC5B4\uC694.",
  "file.note.rebuilt": "\uB2E4\uC2DC \uB9CC\uB4E0 \uBCC0\uACBD \uB0B4\uC6A9",
  "file.note.rebuiltTitle": "GitHub\uAC00 \uD328\uCE58\uB97C \uBCF4\uB0B4\uC9C0 \uC54A\uC544 \uBCC0\uACBD \uC804\uD6C4 \uD30C\uC77C\uB85C \uBCC0\uACBD \uB0B4\uC6A9\uC744 \uB2E4\uC2DC \uB9CC\uB4E4\uC5C8\uC5B4\uC694. GitHub\uC758 \uBCC0\uACBD \uB0B4\uC6A9\uC5D0 \uC5C6\uB294 \uC904\uC5D0\uB294 \uB313\uAE00\uC744 \uB2EC\uC9C0 \uBABB\uD560 \uC218 \uC788\uC5B4\uC694.",
  "gh.loading": "GitHub PR \uBD88\uB7EC\uC624\uB294 \uC911\u2026",
  "gh.failed": "GitHub \uC5F0\uACB0 \uC2E4\uD328",
  "gh.cachedReadFailed": "PR\uC744 \uC0C8\uB85C \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694. \uD654\uBA74\uC758 \uC815\uBCF4\uAC00 \uCD5C\uC2E0\uC774 \uC544\uB2D0 \uC218 \uC788\uC5B4\uC694.",
  "gh.readFailed": "PR \uC815\uBCF4\uB97C \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "gh.retry": "\uB2E4\uC2DC \uC2DC\uB3C4",
  "gh.refresh": "GitHub\uC5D0\uC11C \uC0C8\uB85C\uACE0\uCE68",
  "gh.changePr": "PR \uBCC0\uACBD",
  "gh.changePrTitle": "\uC774 \uBE0C\uB79C\uCE58\uC758 \uB2E4\uB978 PR \uC120\uD0DD",
  "gh.pickPr": "\uC774 \uB9AC\uBDF0\uC5D0 \uC5F0\uACB0\uD560 PR\uC744 \uACE0\uB974\uC138\uC694.",
  "gh.onlyPr": "\uC774 \uBE0C\uB79C\uCE58\uC5D0 \uC5F0\uACB0\uD560 \uB2E4\uB978 PR\uC774 \uC5C6\uC5B4\uC694.",
  "gh.openInBrowser": "\uBE0C\uB77C\uC6B0\uC800\uC5D0\uC11C PR #{n} \uC5F4\uAE30",
  "gh.sending": "GitHub\uC5D0 \uBCF4\uB0B4\uB294 \uC911\u2026",
  "gh.reconciled": "\uC5F0\uACB0\uC774 \uB04A\uACBC\uC9C0\uB9CC GitHub\uC5D0\uB294 \uBC18\uC601\uB410\uC5B4\uC694.",
  "gh.pr.open": "\uC5F4\uB9B0 PR",
  "gh.pr.draft": "\uCD08\uC548",
  "gh.pr.closed": "\uB2EB\uD78C PR",
  "gh.pr.merged": "\uBCD1\uD569\uB428",
  "gh.decision.APPROVED": "\uC2B9\uC778",
  "gh.decision.CHANGES_REQUESTED": "\uBCC0\uACBD \uC694\uCCAD",
  "gh.decision.REVIEW_REQUIRED": "\uB9AC\uBDF0 \uD544\uC694",
  "gh.pendingSubmit": "\uBCF4\uB958 \uC911 {n}\uAC1C \xB7 \uB9AC\uBDF0 \uC81C\uCD9C",
  "gh.capped": "GitHub\uB294 \uD30C\uC77C\uC744 \uCD5C\uB300 3,000\uAC1C\uAE4C\uC9C0\uB9CC \uC81C\uACF5\uD574\uC694: {total}\uAC1C \uC911 {shown}\uAC1C \uD45C\uC2DC. \uB098\uBA38\uC9C0\uB294 \uC774 \uB9AC\uBDF0\uC5D0 \uC5C6\uC5B4\uC694.",
  "gh.headMoved": "PR\uC5D0 \uC0C8 \uCEE4\uBC0B({head})\uC774 \uC788\uC5B4 \uC774\uC804 \uCEE4\uBC0B({mine})\uC758 \uC904\uC5D0 \uB313\uAE00\uC744 \uB2EC \uC218 \uC5C6\uC5B4\uC694. \uC0C8\uB85C\uACE0\uCE68\uD558\uBA74 \uD310\uC815\uACFC \uC791\uC131\uD55C \uAE00\uC744 \uC720\uC9C0\uD55C \uCC44 \uC0C8 \uBCC0\uACBD \uB0B4\uC6A9\uC744 \uBCFC \uC218 \uC788\uC5B4\uC694.",
  "gh.rebuild": "\uC0C8\uB85C\uACE0\uCE68",
  "gh.headDiffers": "\uC774 \uB9AC\uBDF0\uC758 \uBCC0\uACBD \uB0B4\uC6A9\uC774 PR \uCD5C\uC2E0 \uCEE4\uBC0B\uACFC \uB2EC\uB77C \uC904\uC5D0 \uB313\uAE00\uC744 \uB2EC \uC218 \uC5C6\uC5B4\uC694. PR\uC5D0 \uC0C8 \uCEE4\uBC0B\uC774 \uC788\uAC70\uB098, \uB85C\uCEEC \uBE0C\uB79C\uCE58\uAC00 \uB4A4\uCC98\uC84C\uAC70\uB098, \uC5D0\uC774\uC804\uD2B8\uAC00 \uBCC0\uACBD \uB0B4\uC6A9\uC744 \uC9C1\uC811 \uC791\uC131\uD588\uC744 \uC218 \uC788\uC5B4\uC694. \uC0C8\uB85C\uACE0\uCE68\uD558\uBA74 \uD310\uC815\uACFC \uC791\uC131\uD55C \uAE00\uC744 \uC720\uC9C0\uD574\uC694.",
  "gh.unpushed": "\uD478\uC2DC\uD558\uC9C0 \uC54A\uC740 \uCEE4\uBC0B {n}\uAC1C\uAC00 \uC788\uC5B4 \uC774 \uB9AC\uBDF0\uC5D0\uB294 PR\uC5D0 \uC5C6\uB294 \uCF54\uB4DC\uAC00 \uD3EC\uD568\uB3FC\uC694. \uC904\uC5D0 \uB313\uAE00\uC744 \uB2EC\uB824\uBA74 \uCEE4\uBC0B\uC744 \uD478\uC2DC\uD55C \uB4A4 \uC0C8\uB85C\uACE0\uCE68\uD558\uC138\uC694.",
  "gh.refreshed": "PR \uCD5C\uC2E0 \uCEE4\uBC0B\uC73C\uB85C \uC0C8\uB85C\uACE0\uCE68\uD588\uC5B4\uC694. \uBCC0\uACBD \uB0B4\uC6A9\uC774 \uB2EC\uB77C\uC9C4 \uD30C\uC77C {n}\uAC1C\uC758 \uD655\uC778 \uD45C\uC2DC\uB97C \uC9C0\uC6E0\uC5B4\uC694. {list}",
  "gh.refreshedSame": "PR \uCD5C\uC2E0 \uCEE4\uBC0B\uC73C\uB85C \uC0C8\uB85C\uACE0\uCE68\uD588\uC5B4\uC694. \uBCC0\uACBD \uB0B4\uC6A9\uC774 \uB2EC\uB77C\uC9C4 \uD30C\uC77C\uC740 \uC5C6\uC5B4\uC694.",
  "gh.refreshRaced": "\uB2E4\uB978 \uD0ED\uC774\uB098 \uC5D0\uC774\uC804\uD2B8\uAC00 \uB9AC\uBDF0\uC758 \uBCC0\uACBD \uB0B4\uC6A9\uC744 \uBC14\uAFB8\uACE0 \uC788\uC5B4\uC694. \uC791\uC5C5\uC774 \uB05D\uB09C \uB4A4 \uB2E4\uC2DC \uC0C8\uB85C\uACE0\uCE68\uD558\uC138\uC694.",
  "gh.diffMoved": "\uD655\uC778\uD558\uB294 \uB3D9\uC548 \uB9AC\uBDF0\uC758 \uBCC0\uACBD \uB0B4\uC6A9\uC774 \uBC14\uB00C\uC5B4 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC73C\uB2C8 \uC9C0\uAE08 \uC704\uCE58\uB97C \uD655\uC778\uD55C \uB4A4 \uB2E4\uC2DC \uBCF4\uB0B4\uC138\uC694.",
  "gh.prLoading": "\uC774 \uB9AC\uBDF0\uC758 PR\uC744 \uC544\uC9C1 \uBD88\uB7EC\uC624\uB294 \uC911\uC774\uB77C \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC791\uC131\uD55C \uAE00\uC740 \uB0A8\uC544 \uC788\uC73C\uB2C8 \uB2E4 \uBD88\uB7EC\uC628 \uB4A4 \uB2E4\uC2DC \uBCF4\uB0B4\uC138\uC694.",
  "gh.linesUnread": "\uC774 \uD30C\uC77C\uC758 \uC904\uC744 \uC544\uC9C1 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD574 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC791\uC131\uD55C \uAE00\uACFC \uC704\uCE58\uB294 \uB0A8\uC544 \uC788\uC73C\uB2C8 \uC0C8\uB85C\uACE0\uCE68\uD558\uAC70\uB098 \uD30C\uC77C \uB313\uAE00\uB85C \uC62E\uACA8 \uC801\uC73C\uC138\uC694.",
  "gh.refreshedApart": "\uC77C\uBD80 \uC9C0\uC801\uC774 \uBCC0\uACBD \uB0B4\uC6A9\uC5D0 \uC5C6\uB294 \uC904\uC744 \uAC00\uB9AC\uCF1C PR \uCD5C\uC2E0 \uCEE4\uBC0B\uC744 \uBCC4\uB3C4 \uB9AC\uBDF0\uC5D0\uC11C \uC5F4\uC5C8\uC5B4\uC694. \uC774 \uB9AC\uBDF0\uB294 \uADF8\uB300\uB85C \uC720\uC9C0\uB3FC\uC694.",
  "gh.refreshedBig": "\uC9C0\uC801, \uBA54\uBAA8, \uC5F4\uB9B0 \uC785\uB825\uB780\uC758 \uC904\uC744 \uBAA8\uB450 \uB2F4\uC73C\uBA74 \uB9AC\uBDF0 \uD30C\uC77C \uD55C\uB3C4(8 MiB)\uB97C \uB118\uC5B4 \uD604\uC7AC \uBCC0\uACBD \uB0B4\uC6A9\uC744 \uC720\uC9C0\uD588\uC5B4\uC694.",
  "gh.notReady": "GitHub\uB97C \uC544\uC9C1 \uBD88\uB7EC\uC624\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "gh.conversation": "\uB300\uD654",
  "gh.noConversation": "\uC544\uC9C1 \uB313\uAE00\uC774\uB098 \uC2A4\uB808\uB4DC\uAC00 \uC5C6\uC5B4\uC694",
  "gh.kind.comment": "\uB313\uAE00",
  "gh.kind.thread": "\uC2A4\uB808\uB4DC",
  "gh.review.APPROVED": "\uC2B9\uC778\uD568",
  "gh.review.CHANGES_REQUESTED": "\uBCC0\uACBD \uC694\uCCAD\uD568",
  "gh.review.COMMENTED": "\uB313\uAE00 \uB0A8\uAE40",
  "gh.review.DISMISSED": "\uBB34\uD6A8\uD654\uB41C \uB9AC\uBDF0",
  "gh.replies": "\uB2F5\uAE00 {n}\uAC1C",
  "gh.hidden": "GitHub\uC5D0\uC11C \uC228\uAE34 \uB313\uAE00 ({reason})",
  "gh.toCode": "\uCF54\uB4DC\uC5D0\uC11C \uBCF4\uAE30",
  "gh.toCodeNow": "\uC774\uC804 \uCF54\uB4DC\uC5D0 \uB2EC\uB9B0 \uC2A4\uB808\uB4DC\uC608\uC694. \uC9C0\uAE08 \uCF54\uB4DC\uC758 \uAC19\uC740 \uC904\uB85C \uC774\uB3D9\uD574\uC694.",
  "gh.toFile": "\uAC19\uC740 \uC904\uC778\uC9C0 \uD655\uC2E4\uD558\uC9C0 \uC54A\uC544 \uD30C\uC77C\uB9CC \uC5F4\uC5B4\uC694",
  "gh.moreCode": "\uCF54\uB4DC \uB354 \uBCF4\uAE30",
  "gh.lessCode": "\uCF54\uB4DC \uC811\uAE30",
  "gh.codeLines": "\uCF54\uB4DC {n}\uC904",
  "gh.wide": "\uB113\uAC8C \uBCF4\uAE30",
  "gh.wideHere": "\uC624\uB978\uCABD\uC5D0\uC11C \uBCF4\uB294 \uC911",
  "gh.backToCode": "\uCF54\uB4DC\uB85C \uB3CC\uC544\uAC00\uAE30",
  "gh.unread.comments": "\uC77C\uBC18 \uB313\uAE00\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "gh.unread.reviews": "\uB9AC\uBDF0 \uCD1D\uD3C9\uC744 \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "gh.unread.slow": "GitHub\uC5D0\uC11C \uC544\uC9C1 \uBC1B\uACE0 \uC788\uC5B4\uC694. \uB098\uBA38\uC9C0\uB97C \uBA3C\uC800 \uBCF4\uC5EC \uB4DC\uB824\uC694. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.",
  "gh.state.unresolved": "\uBBF8\uD574\uACB0",
  "gh.state.outdated": "\uC774\uC804 \uCF54\uB4DC",
  "gh.state.resolved": "\uD574\uACB0",
  "gh.resolvedReadOnly": "\uB2F5\uAE00\uC744 \uB2EC\uAC70\uB098 \uC2A4\uB808\uB4DC\uB97C \uB2E4\uC2DC \uC5F4\uB824\uBA74 PR\uC744 \uC6CC\uD06C\uD2B8\uB9AC\uC5D0\uC11C \uC5EC\uC138\uC694.",
  "gh.apart.unanchored": "\uC5F0\uACB0\uB41C \uC904 \uC5C6\uC74C",
  "gh.apart.headDiffers": "\uB2E4\uB978 \uBC84\uC804",
  "gh.apart.noFile": "\uC774 \uB9AC\uBDF0\uC5D0 \uC5C6\uB294 \uD30C\uC77C",
  "gh.originalHunk": "\uC774 \uC2A4\uB808\uB4DC\uAC00 \uC791\uC131\uB41C \uCF54\uB4DC",
  "gh.threadAria": "{where}\uC758 GitHub \uC2A4\uB808\uB4DC, {state}",
  "gh.left": "\uC774\uC804",
  "gh.ghost": "\uC0AD\uC81C\uB41C \uC0AC\uC6A9\uC790",
  "gh.authorBadge": "\uC791\uC131\uC790",
  "gh.pendingBadge": "\uBCF4\uB958 \uC911",
  "gh.edit": "\uC218\uC815",
  "gh.delete": "\uC0AD\uC81C",
  "gh.save": "\uC800\uC7A5",
  "gh.editPlaceholder": "\uB313\uAE00 \uC218\uC815 (Markdown)",
  "gh.expand": "\uD3BC\uCE58\uAE30",
  "gh.fold": "\uC811\uAE30",
  "gh.resolve": "\uD574\uACB0",
  "gh.unresolve": "\uD574\uACB0 \uCDE8\uC18C",
  "gh.reply": "\uB2F5\uAE00",
  "gh.replyNow": "\uB2F5\uAE00 (\uBC14\uB85C \uAC8C\uC2DC)",
  "gh.replyPending": "\uB2F5\uAE00 (\uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC5D0 \uCD94\uAC00)",
  "gh.replyKept": "\uB2F5\uAE00: \uC4F0\uB358 \uAE00\uC774 \uC788\uC5B4\uC694",
  "gh.replyNowHint": "\uBC14\uB85C \uAC8C\uC2DC\uB418\uC5B4 PR\uC758 \uBAA8\uB4E0 \uC0AC\uB78C\uC774 \uBD10\uC694.",
  "gh.replyPendingHint": "\uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC5D0 \uB4E4\uC5B4\uAC00\uC694. \uC81C\uCD9C\uD558\uBA74 \uB2E4\uB978 \uC0AC\uB78C\uC5D0\uAC8C \uBCF4\uC5EC\uC694.",
  "gh.replySuggested": "\uB2F5\uAE00 \uC81C\uC548: {text} \uBE48 \uB2F5\uAE00 \uCE78\uC5D0\uC11C Tab\uC744 \uB204\uB974\uBA74 \uB4E4\uC5B4\uAC00\uACE0 Esc\uB97C \uB204\uB974\uBA74 \uC0AC\uB77C\uC838\uC694.",
  "gh.replyUse": "\uB2F5\uAE00 \uC81C\uC548 \uB123\uAE30 (Tab)",
  "gh.comment": "\uB313\uAE00",
  "gh.commentTitle": "\uC120\uD0DD\uD55C \uC904\uC5D0 \uB313\uAE00 (\uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC5D0 \uCD94\uAC00)",
  "gh.crossHunk": "\uB313\uAE00\uC758 \uC904 \uBC94\uC704\uB294 \uD55C \uBCC0\uACBD \uAD6C\uAC04 \uC548\uC5D0\uC11C \uC120\uD0DD\uD558\uC138\uC694.",
  "gh.notInDiff": "\uADF8 \uC904\uC740 GitHub \uBCC0\uACBD \uB0B4\uC6A9\uC5D0 \uC5C6\uC5B4 \uD30C\uC77C \uB313\uAE00\uB85C \uC5F4\uC5B4\uC694.",
  "gh.newComment": "\uC0C8 \uB313\uAE00 \xB7 {where}",
  "gh.composeAria": "{where}\uC5D0 \uC0C8 GitHub \uB313\uAE00",
  "gh.composePlaceholder": "\uB313\uAE00\uC744 \uC4F0\uC138\uC694 (Markdown). \uB9AC\uBDF0\uB97C \uC81C\uCD9C\uD558\uAE30 \uC804\uC5D0\uB294 \uAC8C\uC2DC\uB418\uC9C0 \uC54A\uC544\uC694.",
  "gh.pendingHint": "\uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC5D0 \uCD94\uAC00\uB3FC\uC694. \uC81C\uCD9C \uC804\uAE4C\uC9C0\uB294 \uB098\uB9CC \uBD10\uC694.",
  "gh.commentOnLine": "{from} \uC904\uC5D0 \uB313\uAE00",
  "gh.commentOnLines": "{from}~{to} \uC904\uC5D0 \uB313\uAE00",
  "gh.askOnLine": "{from} \uC904\uC5D0 \uB300\uD574 \uC9C8\uBB38",
  "gh.askOnLines": "{from}~{to} \uC904\uC5D0 \uB300\uD574 \uC9C8\uBB38",
  "gh.askPlaceholder": "\uC774 \uC904\uB4E4\uC5D0 \uB300\uD574 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC9C8\uBB38\uD558\uC138\uC694",
  "gh.askHint": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uC774 \uC904\uB4E4\uC5D0 \uB300\uD574 \uB2F5\uD574\uC694.",
  "gh.singleHint": "\uB313\uAE00\uB9CC \uCD94\uAC00\uD558\uBA74 \uBC14\uB85C \uAC8C\uC2DC\uB3FC\uC694. \uB9AC\uBDF0\uB97C \uC2DC\uC791\uD558\uBA74 \uC81C\uCD9C\uD560 \uB54C\uAE4C\uC9C0 \uBCF4\uB958\uB3FC\uC694.",
  "gh.addSingle": "\uB313\uAE00\uB9CC \uCD94\uAC00",
  "gh.startReview": "\uB9AC\uBDF0 \uC2DC\uC791",
  "gh.addReviewComment": "\uB9AC\uBDF0 \uB313\uAE00 \uCD94\uAC00",
  "gh.fileComment": "\uD30C\uC77C",
  "gh.commentFile": "\uD30C\uC77C \uC804\uCCB4\uC5D0 \uB313\uAE00",
  "gh.askFile": "\uD30C\uC77C \uC804\uCCB4\uC5D0 \uB300\uD574 \uC9C8\uBB38",
  "gh.askOnFile": "{path} \uD30C\uC77C \uC804\uCCB4\uC5D0 \uB300\uD574 \uC9C8\uBB38",
  "gh.askFilePlaceholder": "\uC774 \uD30C\uC77C\uC5D0 \uB300\uD574 \uBB3C\uC5B4\uBCF4\uC138\uC694",
  "gh.askFileHint": "\uB2F5\uBCC0\uC740 \uC5EC\uAE30\uC5D0 \uD45C\uC2DC\uB3FC\uC694.",
  "gh.lostText": "\uBCF4\uB0B4\uC9C0 \uC54A\uC740 \uAE00",
  "gh.lostThread": "\uC0AD\uC81C\uB41C \uB313\uAE00 \uB610\uB294 \uC2A4\uB808\uB4DC",
  "gh.lostTextHint": "\uC774 \uAE00\uC774 \uC788\uB358 \uC790\uB9AC\uAC00 PR\uC5D0\uC11C \uC0AC\uB77C\uC84C\uC5B4\uC694. \uD544\uC694\uD55C \uB0B4\uC6A9\uC744 \uBCF5\uC0AC\uD55C \uB4A4 \uBC84\uB9AC\uC138\uC694.",
  "storage.full": "\uC774 \uAE30\uAE30\uC758 Verdict \uC800\uC7A5 \uACF5\uAC04\uC774 \uAC00\uB4DD \uCC3C\uACE0, \uC800\uC7A5\uB41C \uB9AC\uBDF0\uAC00 \uBAA8\uB450 \uC0AC\uC6A9 \uC911\uC774\uC5D0\uC694. \uD558\uB8E8\uAC00 \uC9C0\uB09C \uB9AC\uBDF0\uAC00 \uC0DD\uAE38 \uB54C\uAE4C\uC9C0 \uC77D\uB358 \uC704\uCE58, \uBCF8 \uD30C\uC77C, \uBE44\uC6A9\uC774 \uC800\uC7A5\uB418\uC9C0 \uC54A\uC544\uC694.",
  "draft.failed": "\uC774 \uAE30\uAE30\uC5D0 \uCD08\uC548\uC744 \uC800\uC7A5\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. {detail}",
  "draft.tooLong": "\uCD08\uC548\uC774 \uB108\uBB34 \uAE38\uC5B4 \uC800\uC7A5\uD560 \uC218 \uC5C6\uC5B4\uC694. \uD0ED\uC744 \uB5A0\uB098\uAE30 \uC804\uC5D0 \uAE00\uC744 \uBCF5\uC0AC\uD558\uC138\uC694.",
  "box.unknownHint": "\uC9C8\uBB38\uC774 \uC804\uB2EC\uB410\uB294\uC9C0 \uC544\uC9C1 \uD655\uC778\uD560 \uC218 \uC5C6\uC5B4\uC694. \uC800\uC7A5\uB41C \uC9C8\uBB38\uC774 \uD45C\uC2DC\uB420 \uB54C\uAE4C\uC9C0 \uC774 \uAE00\uC744 \uC5EC\uAE30\uC5D0 \uBCF4\uAD00\uD574\uC694.",
  "box.lostHint": "\uC774 \uAE00\uC744 \uBCF4\uB0BC \uC790\uB9AC\uAC00 \uC774 \uB9AC\uBDF0\uC5D0 \uB354\uB294 \uC5C6\uC5B4\uC694. \uD544\uC694\uD55C \uB0B4\uC6A9\uC744 \uBCF5\uC0AC\uD55C \uB4A4 \uBC84\uB9AC\uC138\uC694.",
  "box.otherHint": "\uB2E4\uB978 \uB9AC\uBDF0\uC5D0\uC11C \uC4F4 \uAE00\uC774\uC5D0\uC694. \uADF8 \uB9AC\uBDF0\uB97C \uB2E4\uC2DC \uC5F4\uBA74 \uC6D0\uB798 \uC790\uB9AC\uB85C \uB3CC\uC544\uAC00\uC694. \uD544\uC694\uD558\uBA74 \uBCF5\uC0AC\uD558\uACE0, \uC544\uB2C8\uBA74 \uBC84\uB9AC\uC138\uC694.",
  "box.noteHint": "\uB2E4\uB978 \uC9C0\uC801\uC5D0 \uC791\uC131\uD55C \uAE30\uAC01 \uBA54\uBAA8\uC608\uC694. \uD574\uB2F9 \uC9C0\uC801\uB9CC \uAE30\uAC01\uD560 \uB54C \uB2E4\uC2DC \uD45C\uC2DC\uB3FC\uC694.",
  "box.keysHeld": "\uAE00\uC744 \uC4F0\uB358 \uCE78\uC774 \uC5EC\uAE30\uC5D0 \uC5C6\uC5B4\uC694. Esc\uB97C \uB204\uB974\uAC70\uB098 \uD074\uB9AD\uD558\uBA74 \uB2E8\uCD95\uD0A4\uB97C \uC4F8 \uC218 \uC788\uC5B4\uC694.",
  "gh.lostTextDiscard": "\uAE00 \uBC84\uB9AC\uAE30",
  "gh.away": "\uBCF4\uB0B4\uC9C0 \uC54A\uC740 \uAE00 {n}\uAC1C",
  "gh.awayAccount": "{account} \uACC4\uC815",
  "gh.copy": "\uBCF5\uC0AC",
  "gh.copied": "\uBCF5\uC0AC\uD588\uC5B4\uC694.",
  "gh.viewed": "\uD655\uC778",
  "gh.viewedTitle": "GitHub\uC5D0\uC11C \uD655\uC778 \uD45C\uC2DC",
  "gh.dismissed": "\uD655\uC778 \uD6C4 \uBCC0\uACBD\uB428",
  "gh.dismissedTitle": "\uD655\uC778\uD55C \uB4A4 \uBC14\uB00C\uC5C8\uC5B4\uC694. \uB2E4\uC2DC \uBCF4\uC138\uC694.",
  "gh.toPr": "PR \uB313\uAE00 \uC791\uC131",
  "gh.toPrTitle": "\uC9C0\uC801\uC744 \uBC14\uD0D5\uC73C\uB85C GitHub \uB313\uAE00 \uCD08\uC548\uC744 \uC5F4\uC5B4\uC694. \u2018\uB9AC\uBDF0 \uC2DC\uC791\u2019\uC774\uB098 \u2018\uB9AC\uBDF0 \uB313\uAE00 \uCD94\uAC00\u2019\uB97C \uB204\uB974\uBA74 \uBCF4\uB958 \uC911 \uB9AC\uBDF0\uC5D0 \uB4E4\uC5B4\uAC00\uC694.",
  "gh.suggestion": "\uC81C\uC548\uB41C \uBCC0\uACBD",
  "gh.submitTitle": "\uB9AC\uBDF0 \uC81C\uCD9C",
  "gh.submitPending": "\uBCF4\uB958 \uC911 \uB313\uAE00 {n}\uAC1C\uAC00 \uD568\uAED8 \uAC8C\uC2DC\uB3FC\uC694.",
  "gh.submitNoPending": "\uBCF4\uB958 \uC911 \uB313\uAE00\uC774 \uC5C6\uC5B4\uC694. \uC544\uB798 \uC694\uC57D\uB9CC \uAC8C\uC2DC\uB3FC\uC694.",
  "gh.submitUnsent": "\uBCF4\uB0B4\uC9C0 \uC54A\uC740 \uB313\uAE00 {n}\uAC1C\uB294 \uC774 \uB9AC\uBDF0\uC5D0 \uB4E4\uC5B4\uAC00\uC9C0 \uC54A\uC544\uC694.",
  "gh.submitUnsentShow": "\uB313\uAE00 \uBCF4\uAE30",
  "gh.submitPlaceholder": "\uC694\uC57D (\uC120\uD0DD, Markdown)",
  "gh.event.COMMENT": "\uC758\uACAC \uB0A8\uAE30\uAE30",
  "gh.event.APPROVE": "\uC2B9\uC778",
  "gh.event.REQUEST_CHANGES": "\uBCC0\uACBD \uC694\uCCAD",
  "gh.eventDesc.COMMENT": "\uC2B9\uC778 \uC5C6\uC774 \uC758\uACAC\uB9CC \uB0A8\uACA8\uC694.",
  "gh.eventDesc.APPROVE": "\uC774 \uBCC0\uACBD\uC758 \uBCD1\uD569\uC744 \uC2B9\uC778\uD574\uC694.",
  "gh.eventDesc.REQUEST_CHANGES": "\uBCD1\uD569 \uC804\uC5D0 \uBC18\uB4DC\uC2DC \uBC18\uC601\uD574\uC57C \uD560 \uC758\uACAC\uC774\uC5D0\uC694.",
  "gh.submit": "\uB9AC\uBDF0 \uC81C\uCD9C",
  "gh.merge.MERGE": "\uBCD1\uD569 \uCEE4\uBC0B \uB9CC\uB4E4\uAE30",
  "gh.merge.SQUASH": "\uC2A4\uCFFC\uC2DC \uD6C4 \uBCD1\uD569",
  "gh.merge.REBASE": "\uB9AC\uBCA0\uC774\uC2A4 \uD6C4 \uBCD1\uD569",
  "gh.merge.title.MERGE": "#{n} PR\uC744 \uBCD1\uD569 \uCEE4\uBC0B\uC73C\uB85C \uBCD1\uD569\uD560\uAE4C\uC694?",
  "gh.merge.title.SQUASH": "#{n} PR\uC744 \uC2A4\uCFFC\uC2DC \uD6C4 \uBCD1\uD569\uD560\uAE4C\uC694?",
  "gh.merge.title.REBASE": "#{n} PR\uC744 \uB9AC\uBCA0\uC774\uC2A4 \uD6C4 \uBCD1\uD569\uD560\uAE4C\uC694?",
  "gh.merge.choose": "\uBCD1\uD569 \uBC29\uC2DD \uC120\uD0DD",
  "gh.merge.queue": "GitHub\uC5D0\uC11C \uBCD1\uD569 \uB300\uAE30\uC5F4\uC5D0 \uB123\uAE30",
  "gh.merge.queued": "\uBCD1\uD569 \uB300\uAE30\uC5F4\uC5D0 \uC788\uC5B4\uC694",
  "gh.merge.none": "\uC774 \uBE0C\uB79C\uCE58\uC758 \uADDC\uCE59\uC774 \uD5C8\uC6A9\uD558\uB294 \uBCD1\uD569 \uBC29\uC2DD\uC774 \uC5C6\uC5B4\uC694.",
  "gh.merge.why.conflicts": "\uB300\uC0C1 \uBE0C\uB79C\uCE58\uC640 \uCDA9\uB3CC",
  "gh.merge.why.changes": "\uBCC0\uACBD \uC694\uCCAD \uC788\uC74C",
  "gh.merge.why.approvals": "\uC2B9\uC778 \uBD80\uC871",
  "gh.merge.why.failed": "\uD544\uC218 \uAC80\uC0AC {n}\uAC1C \uC2E4\uD328",
  "gh.merge.why.running": "\uD544\uC218 \uAC80\uC0AC {n}\uAC1C \uC9C4\uD589 \uC911",
  "gh.merge.why.threads": "\uD574\uACB0\uB418\uC9C0 \uC54A\uC740 \uB300\uD654 {n}\uAC1C",
  "gh.merge.why.behind": "\uB300\uC0C1 \uBE0C\uB79C\uCE58\uBCF4\uB2E4 \uB4A4\uCC98\uC9D0",
  "gh.merge.why.checking": "\uBCD1\uD569 \uAC00\uB2A5 \uC5EC\uBD80 \uD655\uC778 \uC911",
  "gh.merge.why.blocked": "GitHub \uADDC\uCE59\uC73C\uB85C \uCC28\uB2E8\uB428",
  "gh.merge.why.moved": "PR \uCD5C\uC2E0 \uCEE4\uBC0B\uC758 \uB9AC\uBDF0\uAC00 \uC544\uB2D8 \xB7 \uC0C8\uB85C\uACE0\uCE68 \uD544\uC694",
  "gh.merge.why.method": "\uC774 \uBC29\uC2DD\uC73C\uB85C\uB294 \uC774\uC81C \uBCD1\uD569\uD560 \uC218 \uC5C6\uC5B4\uC694. \uCDE8\uC18C\uD558\uACE0 \uB2E4\uC2DC \uACE0\uB974\uC138\uC694.",
  "gh.merge.why.changed": "\uC774 \uCC3D\uC744 \uC5F0 \uB4A4 \uBCD1\uD569 \uC870\uAC74\uC774 \uBC14\uB00C\uC5C8\uC5B4\uC694. \uCDE8\uC18C\uD558\uACE0 \uB2E4\uC2DC \uD655\uC778\uD558\uC138\uC694.",
  "gh.merge.why.unknown": "\uBCD1\uD569 \uC694\uCCAD\uC744 \uBCF4\uB0C8\uC9C0\uB9CC \uACB0\uACFC\uB97C \uC544\uC9C1 \uBAB0\uB77C\uC694. GitHub\uB97C \uACC4\uC18D \uD655\uC778\uD558\uACE0 \uC788\uC5B4\uC694.",
  "gh.merge.over": "GitHub\uC5D0 PR\uC774 \uC544\uC9C1 \uC5F4\uB824 \uC788\uC5B4\uC694. \uD655\uC778\uD55C \uBC14\uB85C\uB294 \uBCD1\uD569\uB418\uC9C0 \uC54A\uC558\uACE0, \uB2E4\uC2DC \uBCD1\uD569\uD560 \uC218 \uC788\uC5B4\uC694.",
  "gh.merge.unapproved": "\uC4F0\uAE30 \uAD8C\uD55C\uC774 \uC788\uB294 \uC0AC\uB78C\uC758 \uC2B9\uC778\uC774 \uC544\uC9C1 \uC5C6\uC5B4\uC694",
  "gh.merge.older": "\uC2B9\uC778 \uB4A4\uC5D0 \uCEE4\uBC0B\uC774 \uCD94\uAC00\uB410\uC5B4\uC694.",
  "gh.merge.checks": "{n, plural, =0 {\uD1B5\uACFC\uD55C \uAC80\uC0AC \uC5C6\uC74C} other {\uAC80\uC0AC #\uAC1C \uD1B5\uACFC}}",
  "gh.merge.running": "{n}\uAC1C \uC9C4\uD589 \uC911",
  "gh.merge.approvals": "\uC2B9\uC778 {n}\uAC1C",
  "gh.merge.noConflicts": "\uCDA9\uB3CC \uC5C6\uC74C",
  "gh.merge.optional": "\uD544\uC218\uAC00 \uC544\uB2CC \uAC80\uC0AC \uC2E4\uD328: {names}",
  "gh.merge.pending": "\uC81C\uCD9C\uD558\uC9C0 \uC54A\uC740 \uBCF4\uB958 \uC911 \uB313\uAE00\uC774 {n}\uAC1C \uC788\uC5B4\uC694. \uBCD1\uD569\uD574\uB3C4 \uAC8C\uC2DC\uB418\uC9C0 \uC54A\uC544\uC694.",
  "gh.discard": "\uBCF4\uB958 \uC911 \uB9AC\uBDF0 \uC0AD\uC81C",
  "gh.discardConfirm": "\uBCF4\uB958 \uC911 \uB313\uAE00 {n}\uAC1C\uB97C \uC9C0\uC6B0\uB824\uBA74 \uD55C \uBC88 \uB354 \uB204\uB974\uC138\uC694",
  "gh.openTitle": "PR \uC5F4\uAE30",
  "gh.openDesc": "PR URL\uC744 \uBD99\uC5EC\uB123\uAC70\uB098 owner/repo#123, owner/repo 123, \uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4 \uC800\uC7A5\uC18C\uB77C\uBA74 123\uB9CC \uC785\uB825\uD558\uC138\uC694.",
  "gh.local.open": "\uB85C\uCEEC \uC6CC\uD06C\uD2B8\uB9AC\uB85C \uC5F4\uAE30",
  "gh.local.remote": "\uCCB4\uD06C\uC544\uC6C3 \uC5C6\uC774 \uBCF4\uAE30",
  "gh.local.noProject": "{repo}\uB97C \uC6D0\uACA9\uC73C\uB85C \uAC00\uC9C4 Orca \uD504\uB85C\uC81D\uD2B8\uAC00 \uC5C6\uC5B4 \uB85C\uCEEC \uC6CC\uD06C\uD2B8\uB9AC\uB85C \uC5F4 \uC218 \uC5C6\uC5B4\uC694. \uCCB4\uD06C\uC544\uC6C3 \uC5C6\uC774 \uBCFC \uC218\uB294 \uC788\uC5B4\uC694.",
  "gh.local.pick": "{repo}\uB97C \uC6D0\uACA9\uC73C\uB85C \uAC00\uC9C4 Orca \uD504\uB85C\uC81D\uD2B8\uAC00 \uC5EC\uB7EC \uAC1C\uC785\uB2C8\uB2E4. \uD558\uB098\uB97C \uACE0\uB974\uC138\uC694.",
  "gh.local.project": "\uD504\uB85C\uC81D\uD2B8",
  "gh.local.existing": "{name} \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uAC00 \uC774\uBBF8 \uC774 PR \uBE0C\uB79C\uCE58\uC5D0 \uC788\uC5B4 \uADF8\uACF3\uC5D0\uC11C \uC5F4\uC5B4\uC694.",
  "gh.local.forkPush": "\uD3EC\uD06C\uC5D0\uC11C \uB9CC\uB4E0 PR\uC774\uC5D0\uC694. \uAD00\uB9AC\uC790\uAC00 \uC218\uC815\uD560 \uC218 \uC788\uC5B4 \uD478\uC2DC\uD558\uBA74 \uC791\uC131\uC790\uC758 \uD3EC\uD06C \uBE0C\uB79C\uCE58\uC5D0 \uBC18\uC601\uB3FC\uC694.",
  "gh.local.forkNoPush": "\uD3EC\uD06C\uC5D0\uC11C \uB9CC\uB4E0 PR\uC774\uC5D0\uC694. \uC791\uC131\uC790\uAC00 \uAD00\uB9AC\uC790 \uC218\uC815\uC744 \uD5C8\uC6A9\uD558\uC9C0 \uC54A\uC544 \uD478\uC2DC\uD574\uB3C4 PR\uC5D0 \uBC18\uC601\uB418\uC9C0 \uC54A\uC544\uC694.",
  "ask.changeTitle": "\uC774 PR\uC5D0 \uBC14\uB85C \uC801\uC6A9\uD560\uAE4C\uC694?",
  "ask.changeAwaiting": "\uC2B9\uC778\uC744 \uAE30\uB2E4\uB9AC\uACE0 \uC788\uC5B4\uC694",
  "ask.changeNew": "\uC0C8 \uC6CC\uD06C\uD2B8\uB9AC\uB97C \uB9CC\uB4E4\uC5B4 {agent}\uAC00 \uC791\uC5C5",
  "ask.changePush": "\uCEE4\uBC0B\uD558\uACE0 {repo}\uC758 {branch}\uC5D0 \uD478\uC2DC",
  "ask.changeCommit": "\uB85C\uCEEC\uC5D0 \uCEE4\uBC0B",
  "ask.changeApprovePush": "\uC2B9\uC778\uD558\uACE0 \uD478\uC2DC\uAE4C\uC9C0 \uC9C4\uD589",
  "ask.changeApprove": "\uC2B9\uC778\uD558\uACE0 \uC218\uC815 \uC2DC\uC791",
  "ask.changeSending": "{agent}\uC5D0\uAC8C \uC694\uCCAD \uBCF4\uB0B4\uB294 \uC911\u2026",
  "ask.changeWorking": "\uC791\uC5C5 \uC911",
  "ask.changeCancelled": "\uC218\uC815 \uC694\uCCAD\uC744 \uCDE8\uC18C\uD588\uC5B4\uC694",
  "ask.changeHead": "PR\uC774 \uBC14\uB00C\uC5C8\uC5B4\uC694. \uB9AC\uBDF0\uB97C \uC0C8\uB85C\uACE0\uCE68\uD558\uACE0 \uB2E4\uC2DC \uC9C8\uBB38\uD574 \uC8FC\uC138\uC694.",
  "ask.changeDone.fetch": "PR \uCD5C\uC2E0 \uCEE4\uBC0B \uAC00\uC838\uC634",
  "ask.changeDone.create": "\uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4 \uC900\uBE44 \uC644\uB8CC",
  "ask.changeDone.checkout": "PR \uBE0C\uB79C\uCE58 \uCCB4\uD06C\uC544\uC6C3 \uC644\uB8CC",
  "ask.changeDone.send": "\uC694\uCCAD \uBCF4\uB0C4",
  "ask.changeLocalOnly": "\uD478\uC2DC \uAD8C\uD55C\uC744 \uD655\uC778\uD560 \uC218 \uC5C6\uC5B4 \uB85C\uCEEC\uC5D0\uC11C\uB9CC \uC218\uC815\uD574\uC694.",
  "ask.changeExisting": "{name} \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC5D0\uC11C \uC0C8 {agent} \uC138\uC158\uC774 \uC791\uC5C5",
  "ask.changeBusy": "{agent} \uC5D0\uC774\uC804\uD2B8\uAC00 \uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC5D0\uC11C \uC791\uC5C5 \uC911\uC774\uC5D0\uC694. \uB05D\uB098\uBA74 \uC2B9\uC778\uD560 \uC218 \uC788\uC5B4\uC694.",
  "ask.changeBehind": "{workspace} \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uAC00 PR\uBCF4\uB2E4 \uB4A4\uCC98\uC838 \uC788\uC5B4\uC694. PR\uC758 \uCD5C\uC2E0 \uCEE4\uBC0B\uC744 \uBC1B\uC740 \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.",
  "ask.changeAhead": "\uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC758 \uB85C\uCEEC \uCEE4\uBC0B {n}\uAC1C\uB3C4 \uD568\uAED8 \uD478\uC2DC\uB3FC\uC694.",
  "ask.changeDirty": "\uC774 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC5D0 \uCEE4\uBC0B\uD558\uC9C0 \uC54A\uC740 \uBCC0\uACBD\uC774 \uC788\uC5B4\uC694. \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uCEE4\uBC0B\uD558\uC9C0 \uB9D0\uB77C\uACE0 \uC804\uD574\uC694.",
  "ask.changeExpired": "\uC774 \uC81C\uC548\uC740 \uB354 \uC774\uC0C1 \uC2B9\uC778\uD560 \uC218 \uC5C6\uC5B4\uC694. \uB2E4\uC2DC \uC9C8\uBB38\uD574 \uC8FC\uC138\uC694.",
  "ask.changeAgain": "\uC2B9\uC778\uD558\uB294 \uC0AC\uC774 \uB0B4\uC6A9\uC774 \uBC14\uB00C\uC5B4 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC544\uB798 \uB0B4\uC6A9\uC744 \uD655\uC778\uD558\uACE0 \uB2E4\uC2DC \uC2B9\uC778\uD574 \uC8FC\uC138\uC694.",
  "ask.changeNotSaved": "\uC800\uC7A5\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uBCF4\uB0B8 \uAC83\uC740 \uC5C6\uC5B4\uC694. \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.",
  "gh.local.step.fetch": "PR \uCD5C\uC2E0 \uCEE4\uBC0B\uC744 \uAC00\uC838\uC624\uB294 \uC911\u2026",
  "gh.local.step.create": "\uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4 \uC0DD\uC131 \uBC0F \uC124\uC815 \uC911\u2026",
  "gh.local.step.checkout": "PR \uBE0C\uB79C\uCE58\uB85C \uCCB4\uD06C\uC544\uC6C3\uD558\uB294 \uC911\u2026",
  "gh.local.step.open": "\uB9AC\uBDF0\uB97C \uC5EC\uB294 \uC911\u2026",
  "gh.local.done": "\uB85C\uCEEC \uC6CC\uD06C\uD2B8\uB9AC\uC5D0\uC11C \uB9AC\uBDF0\uB97C \uC5F4\uC5C8\uC5B4\uC694.",
  "gh.local.lost": "\uB9CC\uB4E0 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "gh.local.looking": "PR\uC744 \uCC3E\uB294 \uC911\u2026",
  "gh.openUrlAria": "PR URL",
  "gh.opening": "GitHub\uC5D0\uC11C PR\uC744 \uC77D\uB294 \uC911\u2026",
  "gh.opened": "\uC0C8 \uD0ED\uC5D0\uC11C \uC5F4\uC5C8\uC5B4\uC694.",
  "tabs.aria": "\uBAA9\uB85D",
  "behavior.title": "\uB2EC\uB77C\uC9C4 \uB3D9\uC791",
  "behavior.ask": "\uC774 \uBCC0\uD654\uC5D0 \uB300\uD574 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC9C8\uBB38\uD558\uC138\uC694",
  "tabs.findings": "\uC9C0\uC801 {n}",
  "tabs.files": "\uD30C\uC77C {n}",
  "tabs.conversation": "\uB300\uD654 {n}",
  "order.title": "\uB9AC\uBDF0 \uC21C\uC11C",
  "order.collapse": "\uC9C0\uB3C4 \uC811\uAE30",
  "order.expand": "\uC9C0\uB3C4 \uD3BC\uCE58\uAE30",
  "order.current": "\uBCF4\uB294 \uC911",
  "order.viewed": "\uD655\uC778\uD568",
  "order.more": "\uC678 {n}\uAC1C",
  "order.startTitle": "\uC5B4\uB514\uBD80\uD130 \uBCFC\uAE4C\uC694?",
  "order.intro": "\uC9C0\uB3C4\uB97C \uD3BC\uCE58\uBA74 \uBCC0\uACBD \uD30C\uC77C\uC774 \uC5B4\uB5BB\uAC8C \uC774\uC5B4\uC9C0\uB294\uC9C0 \uBCFC \uC218 \uC788\uC5B4\uC694.",
  "order.show": "\uC9C0\uB3C4 \uD3BC\uCCD0 \uBCF4\uAE30",
  "order.start": "1\uBC88\uBD80\uD130 \uBCF4\uAE30",
  "order.later": "\uB098\uC911\uC5D0",
  "order.first": "\uBA3C\uC800 \uBCFC \uAC83",
  "order.types": "\uD0C0\uC785\xB7API",
  "order.typesReason": "\uBCC0\uACBD\uC758 \uAE30\uC900\uC774 \uB418\uB294 \uACC4\uC57D\uBD80\uD130 \uD655\uC778\uD558\uC138\uC694.",
  "order.core": "\uD575\uC2EC \uB85C\uC9C1",
  "order.coreReason": "\uB3D9\uC791\uC774 \uC5B4\uB5BB\uAC8C \uBC14\uB00C\uB294\uC9C0 \uD655\uC778\uD558\uC138\uC694.",
  "order.callers": "\uC0AC\uC6A9\uD558\uB294 \uCF54\uB4DC",
  "order.callersReason": "\uBC14\uB010 \uB3D9\uC791\uC744 \uC5B4\uB514\uC5D0\uC11C \uC4F0\uB294\uC9C0 \uD655\uC778\uD558\uC138\uC694.",
  "order.tests": "\uD14C\uC2A4\uD2B8",
  "order.testsReason": "\uC5B4\uB5A4 \uACBD\uC6B0\uB97C \uAC80\uC99D\uD558\uB294\uC9C0 \uD655\uC778\uD558\uC138\uC694.",
  "order.skim": "\uD6D1\uC5B4\uBD10\uB3C4 \uB418\uB294 \uAC83",
  "order.skimReason": "\uC0DD\uC131 \uD30C\uC77C, \uC7A0\uAE08 \uD30C\uC77C, mock, \uC2A4\uD1A0\uB9AC, \uC774\uBBF8\uC9C0, \uC774\uB984 \uBCC0\uACBD\uACFC import \uBCC0\uACBD\uC744 \uD6D1\uC5B4\uBCF4\uC138\uC694.",
  "files.viewedAria": "GitHub \uD655\uC778 \uD45C\uC2DC: {path} ({key.viewed})",
  "files.threads": "\uC5F4\uB9B0 \uC2A4\uB808\uB4DC {n}\uAC1C",
  "agent.choose": "\uC5D0\uC774\uC804\uD2B8 \uBC0F \uBAA8\uB378 \uC120\uD0DD",
  "agent.openChoice": "{agent} \uC5F4\uAE30",
  "agent.opening": "{agent} \uC5EC\uB294 \uC911\u2026",
  "agent.searchChoice": "\uC5D0\uC774\uC804\uD2B8 \uBC0F \uBAA8\uB378 \uAC80\uC0C9",
  "agent.modelDefault": "\uAE30\uBCF8\uAC12",
  "agent.effort": "\uCD94\uB860 \uAC15\uB3C4",
  "agent.loadingList": "\uC5D0\uC774\uC804\uD2B8\uB97C \uBD88\uB7EC\uC624\uB294 \uC911\u2026",
  "agent.loadingModels": "\uBAA8\uB378\uC744 \uBD88\uB7EC\uC624\uB294 \uC911\u2026",
  "agent.modelsMissing": "\uC774 \uC5D0\uC774\uC804\uD2B8\uC758 \uBAA8\uB378\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "agent.listMissing": "\uC124\uCE58\uB41C \uC5D0\uC774\uC804\uD2B8 \uBAA9\uB85D\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  "agent.choiceNext": "\uB2E4\uC74C \uC0C8 \uC5D0\uC774\uC804\uD2B8\uC5D0 \uC801\uC6A9\uB3FC\uC694.",
  "agent.toolsSettings": "Orca \uC124\uC815 \u2192 MCP \uC11C\uBC84\uC5D0\uC11C \uC774 \uC5D0\uC774\uC804\uD2B8\uC5D0 Verdict\uB97C \uCF1C\uC138\uC694. \uAEBC\uC838 \uC788\uC73C\uBA74 \uD130\uBBF8\uB110\uC5D0\uB9CC \uB2F5\uBCC0\uC774 \uD45C\uC2DC\uB3FC\uC694.",
  "agent.toolsTerminal": "\uD130\uBBF8\uB110\uC5D0\uB9CC \uB2F5\uBCC0\uC774 \uD45C\uC2DC\uB3FC\uC694.",
  "agent.noChoiceMatches": "\uC77C\uCE58\uD558\uB294 \uC5D0\uC774\uC804\uD2B8\uB098 \uBAA8\uB378\uC774 \uC5C6\uC5B4\uC694.",
  "agent.choiceUnavailable": "{agent}\uC744(\uB97C) \uC5F4\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC124\uCE58\uB41C \uC5D0\uC774\uC804\uD2B8\uB97C \uC120\uD0DD\uD558\uC138\uC694.{detail}",
  "agent.openFailed": "{agent}\uC744(\uB97C) \uC5F4\uC9C0 \uBABB\uD588\uC5B4\uC694: {error}",
  "agent.defaultUnknown": "Orca\uC758 \uAE30\uBCF8 \uC5D0\uC774\uC804\uD2B8\uB97C \uD655\uC778\uD558\uC9C0 \uBABB\uD574({reason}) \uC544\uBB34\uAC83\uB3C4 \uC5F4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uAC70\uB098 \uB9AC\uBDF0 \uD5E4\uB354 \uB610\uB294 Verdict \uC124\uC815\uC5D0\uC11C \uC5D0\uC774\uC804\uD2B8\uB97C \uC120\uD0DD\uD558\uC138\uC694.",
  "agent.modelUnavailable": "{agent}\uC5D0\uC11C {model}\uC744(\uB97C) \uC0AC\uC6A9\uD560 \uC218 \uC5C6\uC5B4\uC694. \uB2E4\uB978 \uBAA8\uB378\uC744 \uC120\uD0DD\uD558\uC138\uC694.",
  "agent.launchUnconfirmed": "{agent}\uC774(\uAC00) \uC5F4\uB838\uB294\uC9C0 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uAE30 \uC804\uC5D0 \uD130\uBBF8\uB110\uC744 \uD655\uC778\uD558\uC138\uC694.",
  "agent.open": "\uC5D0\uC774\uC804\uD2B8 \uC5F4\uAE30",
  "agent.openTitle": "{workspace}\uC5D0\uC11C \uC774 \uB9AC\uBDF0\uC758 \uC5D0\uC774\uC804\uD2B8 \uC138\uC158\uC744 \uC5F4\uC5B4\uC694. \uC774\uBBF8 \uC5F4\uB824 \uC788\uC73C\uBA74 \uADF8 \uC138\uC158\uC73C\uB85C \uC774\uB3D9\uD574\uC694. \uC774\uD6C4 \uC9C8\uBB38\uC740 \uD574\uB2F9 \uC138\uC158\uC73C\uB85C \uBCF4\uB0B4\uC694.",
  "agent.chip": "{agent} \xB7 {state}",
  "agent.chipTitle": "{workspace}\uC5D0\uC11C \uC9C8\uBB38\uC744 \uBC1B\uB294 \uC5D0\uC774\uC804\uD2B8\uC608\uC694. \uB204\uB974\uBA74 \uC138\uC158 \uD130\uBBF8\uB110\uC774 \uC5F4\uB824\uC694.",
  "agent.state.working": "\uC791\uC5C5 \uC911",
  "agent.state.blocked": "\uD655\uC778 \uD544\uC694",
  "agent.state.waiting": "\uD655\uC778 \uD544\uC694",
  "agent.state.done": "\uB300\uAE30",
  "agent.noWorkspace": "{remote, select, none {{repo}\uC758 \uC774 PR\uC744 \uCCB4\uD06C\uC544\uC6C3\uD55C Orca \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uAC00 \uC5C6\uC5B4\uC694. \uD558\uB098\uB97C \uCD94\uAC00\uD558\uAC70\uB098 \uD3F4\uB354\uB97C \uC5F4\uBA74 \uC774 PR\uC5D0 \uB300\uD574 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uBB3C\uC744 \uC218 \uC788\uC5B4\uC694.} other {{repo}\uB294 \uC6D0\uACA9(SSH) \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4 {remote}\uC5D0\uB9CC \uCCB4\uD06C\uC544\uC6C3\uB418\uC5B4 \uC788\uC5B4\uC694. Verdict\uB294 \uC774 \uCEF4\uD4E8\uD130\uC5D0\uC11C\uB9CC \uC5D0\uC774\uC804\uD2B8\uC640 git\uC744 \uC2E4\uD589\uD574\uC694. \uC774 PR\uC5D0 \uB300\uD574 \uC5D0\uC774\uC804\uD2B8\uC5D0\uAC8C \uC9C8\uBB38\uD558\uB824\uBA74 {repo}\uC758 \uB85C\uCEEC \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uCD94\uAC00\uD558\uC138\uC694.}}",
  "agent.blocked": "{agent}\uAC00 \uC785\uB825\uC744 \uAE30\uB2E4\uB824\uC694",
  "agent.blockedHow": "\uD130\uBBF8\uB110\uC5D0\uC11C \uB2F5\uC744 \uAE30\uB2E4\uB9AC\uACE0 \uC788\uC5B4\uC694. \uC0C1\uD0DC \uD45C\uC2DC\uC904\uC758 Verdict\uB97C \uB20C\uB7EC \uADF8 \uD130\uBBF8\uB110\uB85C \uAC00\uC138\uC694.",
  "agent.blockedAsk": "{agent}\uAC00 \uD130\uBBF8\uB110\uC5D0\uC11C \uB2F5\uC744 \uAE30\uB2E4\uB9AC\uACE0 \uC788\uC5B4 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uADF8 \uD130\uBBF8\uB110\uC744 \uC5F4\uC5C8\uC5B4\uC694. \uB2F5\uD55C \uB4A4 \uB2E4\uC2DC \uBB3C\uC5B4\uBCF4\uC138\uC694.",
  "agent.stopped": "{agent}\uAC00 \uB9AC\uBDF0\uB97C \uC4F0\uC9C0 \uC54A\uACE0 \uBA48\uCDC4\uC5B4\uC694",
  "agent.exited": "{agent}\uAC00 \uB9AC\uBDF0\uB97C \uC4F0\uC9C0 \uC54A\uACE0 \uC885\uB8CC\uD588\uC5B4\uC694",
  "agent.timeout": "30\uBD84\uC774 \uC9C0\uB098\uB3C4 {agent}\uC758 \uB9AC\uBDF0\uB97C \uBC1B\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "agent.stoppedHow": "{tail, select, none {\uC0C1\uD0DC \uD45C\uC2DC\uC904\uC758 Verdict\uB97C \uB20C\uB7EC \uD130\uBBF8\uB110\uC5D0\uC11C \uC774\uC720\uB97C \uD655\uC778\uD55C \uB4A4 \uB2E4\uC2DC \uC694\uCCAD\uD558\uC138\uC694.} other {\uB9C8\uC9C0\uB9C9 \uCD9C\uB825: \u201C{tail}\u201D. \uC0C1\uD0DC \uD45C\uC2DC\uC904\uC758 Verdict\uB97C \uB20C\uB7EC \uD130\uBBF8\uB110\uC744 \uC5F0 \uB4A4 \uB2E4\uC2DC \uC694\uCCAD\uD558\uC138\uC694.}}",
  "agent.gaveUp": "{what}. {how}",
  "agent.questionNoSession": "\uB2F5\uBCC0\uD560 \uC5D0\uC774\uC804\uD2B8 \uC138\uC158\uC774 \uC5C6\uC5B4\uC694. \uB9AC\uBDF0 \uC0C1\uB2E8\uC5D0\uC11C \uC5D0\uC774\uC804\uD2B8\uB97C \uC5F4\uAC70\uB098 \uC2DC\uC791\uD55C \uB4A4 \uB2E4\uC2DC \uBB3C\uC5B4\uBCF4\uC138\uC694.",
  "agent.notKept": "Orca\uAC00 \uC5D0\uC774\uC804\uD2B8\uB97C \uC5EC\uB294 \uB3D9\uC548 \uC774 \uC9C8\uBB38\uC744 \uBCF4\uAD00\uD560 \uC218 \uC5C6\uC5B4 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC120\uD0DD\uD55C \uC904\uC744 \uC904\uC774\uAC70\uB098 \uC9C8\uBB38 \uCE74\uB4DC\uB97C \uBA87 \uAC1C \uB2EB\uC740 \uB4A4 \uB2E4\uC2DC \uBB3C\uC5B4\uBCF4\uC138\uC694.",
  "agent.notShown": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uC788\uB294 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4({workspace})\uB97C Orca\uAC00 \uC5F4\uC9C0 \uBABB\uD574 \uC9C8\uBB38\uC744 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB2E4\uC2DC \uBB3C\uC5B4\uBCF4\uC138\uC694.",
  "agent.askUnknown": "\uC774 \uC9C8\uBB38\uC774 \uC804\uB2EC\uB410\uB294\uC9C0 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC5D0\uC774\uC804\uD2B8\uAC00 \uC774\uBBF8 \uBC1B\uC558\uC744 \uC218 \uC788\uC73C\uB2C8 \uD130\uBBF8\uB110\uC744 \uD655\uC778\uD55C \uB4A4 \uB2E4\uC2DC \uBB3C\uC5B4\uBCF4\uC138\uC694.",
  "agent.findingGone": "\uC774 \uC9C0\uC801\uC774 \uB9AC\uBDF0 \uD30C\uC77C\uC5D0 \uB354\uB294 \uC5C6\uC5B4\uC11C \uC9C8\uBB38\uC744 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB9AC\uBDF0\uB97C \uB2E4\uC2DC \uC5F4\uACE0 \uB2E4\uC2DC \uBB3C\uC5B4\uBCF4\uC138\uC694.",
  "statusbar.more": "{text} \xB7 \uC678 {n}\uAC1C",
  "skills.fail.lastLines": "\uB9C8\uC9C0\uB9C9 \uCD9C\uB825: \u201C{tail}\u201D.",
  "skills.refreshing": "\uBAA9\uB85D \uC0C8\uB85C\uACE0\uCE68 \uC911\u2026",
  "skills.opensAgent": "\uC2E4\uD589\uD558\uBA74 \uC5D0\uC774\uC804\uD2B8\uB97C \uBA3C\uC800 \uC5F4\uC5B4\uC694",
  "skills.typed": "\uC2AC\uB798\uC2DC \uBA85\uB839\uC73C\uB85C \uC2E4\uD589",
  "skills.typedTitle": "\uC138\uC158\uC5D0 /\uC774\uB984\uC744 \uC9C1\uC811 \uC785\uB825\uD55C \uAC83\uCC98\uB7FC \uC2E4\uD589\uD574\uC694 (\uC5D0\uC774\uC804\uD2B8\uAC00 \uC2A4\uC2A4\uB85C \uBD80\uB97C \uC218 \uC5C6\uB294 \uC2A4\uD0AC)",
  "skills.fail.gone": "\uC5D0\uC774\uC804\uD2B8 \uD130\uBBF8\uB110\uC774 \uB2EB\uD614\uC5B4\uC694",
  "skills.fail.notStarted": "1\uBD84 \uC548\uC5D0 \uC5D0\uC774\uC804\uD2B8\uAC00 \uC2DC\uC791\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694",
  "skills.fail.noDone": "\uC5D0\uC774\uC804\uD2B8\uAC00 review_skill_done \uC5C6\uC774 \uB05D\uB0AC\uC5B4\uC694. \uD130\uBBF8\uB110\uC744 \uD655\uC778\uD558\uC138\uC694 (\uCEE4\uBC0B\uD558\uC9C0 \uC54A\uC740 \uBCC0\uACBD\uC774 \uC788\uC73C\uBA74 \uC2E4\uD589\uC744 \uAC70\uBD80\uD558\uB294 \uC2A4\uD0AC\uB3C4 \uC788\uC5B4\uC694)",
  "skills.fail.timeout": "2\uC2DC\uAC04 \uC548\uC5D0 \uACB0\uACFC\uAC00 \uC624\uC9C0 \uC54A\uC558\uC5B4\uC694",
  "skills.fail.lost": "Verdict\uAC00 \uC2E4\uD589 \uC694\uCCAD \uAE30\uB85D\uC744 \uCC3E\uC744 \uC218 \uC5C6\uC5B4\uC694. \uB2E4\uC2DC \uC2E4\uD589\uD558\uC138\uC694.",
  "skills.button": "\uB9AC\uBDF0 \uC2A4\uD0AC",
  "skills.title": "\uC5D0\uC774\uC804\uD2B8 \uC138\uC158\uC758 \uB9AC\uBDF0 \uC2A4\uD0AC\uC744 \uACE8\uB77C \uC774 \uB9AC\uBDF0\uC5D0 \uC2E4\uD589\uD574\uC694",
  "skills.aria": "\uB9AC\uBDF0 \uC2A4\uD0AC",
  "skills.loading": "\uBAA9\uB85D\uC744 \uBC1B\uB294 \uC911\u2026",
  "skills.refresh": "\uC0C8\uB85C\uACE0\uCE68",
  "skills.empty": "\uC774 \uC138\uC158\uC5D0\uC11C \uBCF4\uACE0\uD55C \uB9AC\uBDF0 \uC2A4\uD0AC\uC774 \uC5C6\uC5B4\uC694.",
  "skills.run": "\uC2E4\uD589 ({n}\uAC1C)",
  "skills.importing": "{name} \uACB0\uACFC \uAC00\uC838\uC624\uB294 \uC911",
  "skills.importFailed": "\uAC00\uC838\uC624\uAE30 \uC2E4\uD328: {reason}",
  "skills.waitFocus": "{workspace} \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uC5F4\uBA74 \uC774\uC5B4\uC11C \uD574\uC694",
  "skills.running": "\uC2A4\uD0AC\uC744 \uC2E4\uD589\uD558\uB294 \uC911\uC774\uC5D0\uC694",
  "skills.otherReview": "\uD0ED\uC5D0\uC11C \uB2E4\uB978 \uB9AC\uBDF0\uB098 \uD30C\uC77C\uC774 \uC5F4\uB824 \uC2A4\uD0AC\uC744 \uBCF4\uB0B4\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "skills.mcpHelp": "{server}\uAC00 \uC5C6\uB2E4\uBA74 Orca\uC758 MCP \uC11C\uBC84 \uC124\uC815\uC5D0\uC11C \uC774 \uC5D0\uC774\uC804\uD2B8\uC640 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC5D0 \uCF1C\uC138\uC694. \uC5EC\uAE30\uC11C \uC0C8 \uD130\uBBF8\uB110\uC744 \uC5F4\uACE0 Claude Code\uC758 /mcp\uC5D0\uC11C \uC5F0\uACB0\uC744 \uD655\uC778\uD55C \uB4A4 \uC0C8\uB85C\uACE0\uCE68\uD558\uC138\uC694.",
  "skills.noSession": "\uC5F4\uB9B0 \uC5D0\uC774\uC804\uD2B8 \uC138\uC158\uC774 \uC5C6\uC5B4\uC694. \uC138\uC158\uC744 \uC5F4\uBA74 \uC2A4\uD0AC \uBAA9\uB85D\uC744 \uC694\uCCAD\uD574\uC694.",
  "skills.sent": "{agent}\uC5D0\uAC8C {name}\uC744(\uB97C) \uBCF4\uB0C8\uC5B4\uC694",
  "skills.noReviewMd": "REVIEW.md\uAC00 \uC5C6\uC5B4\uC694",
  "skills.noReviewMdWhy": "\uBA3C\uC800 \uBCFC \uCF54\uB4DC\uC640 \uD6D1\uC5B4\uBD10\uB3C4 \uB418\uB294 \uCF54\uB4DC\uB97C \uC815\uD574 \uB458 \uC218 \uC788\uC5B4\uC694. \uC5D0\uC774\uC804\uD2B8\uAC00 \uC0C8 \uC6CC\uD06C\uD2B8\uB9AC\uC5D0\uC11C \uC800\uC7A5\uC18C\uC640 \uC9C0\uB09C PR, \uB0B4\uAC00 \uB0A8\uAE34 \uB9AC\uBDF0\uB97C \uC77D\uACE0 \uCD08\uC548\uC744 \uC368\uC694. \uC5D0\uC774\uC804\uD2B8\uC758 \uD1A0\uD070\uC744 \uC0AC\uC6A9\uD574\uC694.",
  "skills.draftReviewMd": "REVIEW.md \uCD08\uC548 \uB9CC\uB4E4\uAE30",
  "skills.addTitle": "REVIEW.md\uC5D0 \uCD94\uAC00\uD558\uAE30",
  "skills.addWhy": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uC0C8 \uC6CC\uD06C\uD2B8\uB9AC\uC5D0\uC11C GitHub\uC640 Verdict\uC758 \uB0B4 \uB9AC\uBDF0\uB97C \uC77D\uACE0, PR 3\uAC1C \uC774\uC0C1\uC5D0\uC11C \uB418\uD480\uC774\uD55C \uC9C0\uC801\uC774 \uC788\uC73C\uBA74 \uBB38\uC7A5\uC73C\uB85C \uC81C\uC548\uD574\uC694. \uC5D0\uC774\uC804\uD2B8\uC758 \uD1A0\uD070\uC744 \uC0AC\uC6A9\uD574\uC694.",
  "skills.addReviewMd": "\uB0B4 \uB9AC\uBDF0\uC5D0\uC11C \uCD94\uAC00\uD560 \uB0B4\uC6A9 \uC81C\uC548\uBC1B\uAE30",
  "skills.addNone": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uCD94\uAC00\uD560 \uB0B4\uC6A9\uC744 \uC81C\uC548\uD558\uC9C0 \uC54A\uACE0 \uBA48\uCDC4\uC5B4\uC694",
  "skills.addNoFile": "\uC800\uC7A5\uC18C\uC758 \uAE30\uBCF8 \uBE0C\uB79C\uCE58\uC5D0 REVIEW.md\uAC00 \uC5C6\uC5B4\uC11C \uC5D0\uC774\uC804\uD2B8\uB97C \uC2DC\uC791\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "skills.draftAway": "\uC774 \uC800\uC7A5\uC18C\uC5D0\uC11C\uB294 REVIEW.md \uC548\uB0B4\uB97C \uB2E4\uC2DC \uBCF4\uC9C0 \uC54A\uAE30",
  "skills.draftStarted": "\uC0C8 \uC6CC\uD06C\uD2B8\uB9AC {workspace}\uC5D0\uC11C \uC5D0\uC774\uC804\uD2B8\uAC00 REVIEW.md \uC791\uC5C5\uC744 \uD558\uACE0 \uC788\uC5B4\uC694",
  "skills.draftLeft": "{error} \uCD08\uC548\uC6A9\uC73C\uB85C \uB9CC\uB4E0 \uC6CC\uD06C\uD2B8\uB9AC {workspace}\uB294 \uB0A8\uC544 \uC788\uC5B4\uC694.",
  "skills.draftStarting": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uC544\uC9C1 \uC2DC\uC791\uD558\uB294 \uC911\uC77C \uC218 \uC788\uC5B4\uC694. \uD130\uBBF8\uB110\uC744 \uD655\uC778\uD558\uAC70\uB098 1\uBD84 \uB4A4\uC5D0 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.",
  "skills.draftExists": "\uC800\uC7A5\uC18C\uC758 \uAE30\uBCF8 \uBE0C\uB79C\uCE58\uC5D0 \uC774\uBBF8 REVIEW.md\uAC00 \uC788\uC5B4\uC11C \uC5D0\uC774\uC804\uD2B8\uB97C \uC2DC\uC791\uD558\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  "skills.draftNoProject": "\uC774 \uC800\uC7A5\uC18C\uC758 \uB85C\uCEEC Orca \uD504\uB85C\uC81D\uD2B8\uAC00 \uC5C6\uC5B4 \uCD08\uC548\uC744 \uB9CC\uB4E4 \uC218 \uC5C6\uC5B4\uC694.",
  "skills.draftWriting": "\uC5D0\uC774\uC804\uD2B8\uAC00 REVIEW.md \uC791\uC5C5\uC744 \uD558\uACE0 \uC788\uC5B4\uC694",
  "skills.draftReady": "REVIEW.md \uC81C\uC548\uC774 \uC900\uBE44\uB410\uC5B4\uC694",
  "skills.viewDraft": "\uC81C\uC548 \uBCF4\uAE30",
  "skills.draftStopped": "\uC5D0\uC774\uC804\uD2B8\uAC00 REVIEW.md\uB97C \uC4F0\uC9C0 \uC54A\uACE0 \uBA48\uCDC4\uC5B4\uC694",
  "skills.draftGone": "\uCD08\uC548\uC774 \uB354 \uC774\uC0C1 \uC5C6\uC5B4\uC694.",
  "skills.cancel": "\uB0A8\uC740 \uC2A4\uD0AC \uCDE8\uC18C",
  "skills.chipsAria": "\uB9AC\uBDF0 \uC2A4\uD0AC \uC2E4\uD589",
  "skills.chipTitle": "{name} \xB7 {status} \xB7 \uB20C\uB7EC\uC11C \uC774 \uC2A4\uD0AC\uC758 \uC9C0\uC801\uB9CC \uBCF4\uAE30",
  "skills.status.queued": "\uB300\uAE30",
  "skills.status.running": "\uC2E4\uD589 \uC911",
  "skills.status.done": "\uC644\uB8CC",
  "skills.status.none": "\uC9C0\uC801 \uC5C6\uC74C",
  "skills.status.failed": "\uC2E4\uD328",
  "skills.status.cancelled": "\uCDE8\uC18C",
  "git.noPath": "{path}\uC774(\uAC00) {ref}\uC5D0 \uC5C6\uC5B4\uC694",
  "git.notFile": "{path}\uC744(\uB97C) \uD30C\uC77C\uB85C \uC77D\uC744 \uC218 \uC5C6\uC5B4\uC694",
  "agent.ask": "\uC9C8\uBB38",
  "agent.askTitle": "\uC774 \uC2A4\uB808\uB4DC\uC5D0 \uB300\uD574 \uC5D0\uC774\uC804\uD2B8 \uC138\uC158\uC5D0 \uC9C8\uBB38",
  "agent.askPlaceholder": "\uC9C8\uBB38 (\uC2A4\uB808\uB4DC\uC640 \uCF54\uB4DC\uB3C4 \uD568\uAED8 \uBCF4\uB0B4\uC694)",
  "agent.askHint": "\uC9C8\uBB38\uC744 {agent}\uC5D0\uAC8C \uBCF4\uB0B4\uC694. \uB2F5\uBCC0\uC740 \uD574\uB2F9 \uD130\uBBF8\uB110\uC5D0 \uD45C\uC2DC\uB3FC\uC694.",
  "agent.askHintNone": "\uC774 PR\uC758 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uC5D0\uC11C \uC5D0\uC774\uC804\uD2B8\uB97C \uC2DC\uC791\uD574\uC694. \uC774\uBBF8 \uC2E4\uD589 \uC911\uC774\uBA74 \uD574\uB2F9 \uC138\uC158\uC744 \uC0AC\uC6A9\uD574\uC694.",
  "agent.send": "\uBCF4\uB0B4\uAE30",
  "agent.sentCard": "{agent}\uC5D0\uAC8C \uBCF4\uB0C8\uC5B4\uC694. \uB2F5\uC740 \uC774 \uC9C0\uC801\uC758 \uC2A4\uB808\uB4DC\uB85C \uC640\uC694.",
  "agent.sentTerminal": "{agent}\uC5D0\uAC8C \uBCF4\uB0C8\uC5B4\uC694. \uB2F5\uC740 \uD130\uBBF8\uB110\uC5D0 \uC640\uC694. \uC5D0\uC774\uC804\uD2B8 \uBC84\uD2BC\uC744 \uB20C\uB7EC \uBCF4\uC138\uC694.",
  "ask.waitingReply": "\uB2F5\uBCC0 \uB300\uAE30 \uC911",
  "ask.waiting": "\uC5D0\uC774\uC804\uD2B8\uAC00 \uB2F5\uD558\uB294 \uC911\u2026 ",
  "ask.late": `\uC544\uC9C1 \uC5EC\uAE30\uB85C \uB2F5\uC774 \uC624\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC138\uC158\uC5D0 ${MCP_NAME3} MCP \uB3C4\uAD6C\uAC00 \uC5C6\uC73C\uBA74 \uB2F5\uC740 \uD130\uBBF8\uB110\uC5D0 \uC788\uC5B4\uC694.`,
  "ask.lateRestart": "\uC544\uC9C1 \uC5EC\uAE30\uB85C \uB2F5\uC774 \uC624\uC9C0 \uC54A\uC558\uC5B4\uC694. \uC774 \uC138\uC158\uC740 \uC5EC\uAE30\uB85C \uB2F5\uD558\uB294 Verdict \uB3C4\uAD6C(review_reply)\uAC00 \uC0DD\uAE30\uAE30 \uC804\uC5D0 \uC2DC\uC791\uB410\uC744 \uC218 \uC788\uC5B4\uC694. \uADF8\uB807\uB2E4\uBA74 \uB2F5\uC740 \uD130\uBBF8\uB110\uC5D0 \uC788\uACE0, \uC138\uC158\uC744 \uB2E4\uC2DC \uC2DC\uC791\uD558\uBA74 \uB2E4\uC74C\uBD80\uD130 \uC5EC\uAE30\uB85C \uC640\uC694.",
  "ask.aboutThread": "\uC774 \uC2A4\uB808\uB4DC\uC5D0 \uB300\uD55C \uC9C8\uBB38",
  "ask.toSession": "\uC138\uC158\uC5D0\uC11C \uBCF4\uAE30",
  "ask.more": "\uC774\uC5B4\uC11C \uC9C8\uBB38\uD558\uAE30 (\uB300\uD654\uB3C4 \uD568\uAED8 \uBCF4\uB0B4\uC694)",
  "ask.followUp": "\uC774\uC5B4\uC11C \uC9C8\uBB38",
  "ask.cardAria": "\uC120\uD0DD\uD55C \uC904\uC5D0 \uB300\uD55C \uC9C8\uBB38",
  "agent.explainFinding": "\uC774 \uC9C0\uC801\uC744 \uC124\uBA85\uD574 \uC8FC\uC138\uC694.",
  "prs.title": "Pull requests",
  "prs.requested": "\uB9AC\uBDF0 \uC694\uCCAD",
  "prs.requestedHint": "\uB098\uB098 \uC6B0\uB9AC \uD300\uC758 \uB9AC\uBDF0\uB97C \uAE30\uB2E4\uB9AC\uB294 PR\uC774\uC5D0\uC694",
  "prs.mine": "\uB0B4 PR",
  "prs.mineHint": "\uB0B4\uAC00 \uC5F0 PR\uC774\uC5D0\uC694",
  "prs.unapproved": "\uC2B9\uC778 \uC548 \uB41C PR",
  "prs.unapprovedHint": "\uB2E4\uB978 \uC0AC\uB78C\uC774 \uC5F0 PR \uC911 \uCD08\uC548\uB3C4 \uC2B9\uC778\uB41C \uAC83\uB3C4 \uC544\uB2CC PR\uC774\uC5D0\uC694",
  "prs.wip": "\uC791\uC5C5 \uC911 \uC81C\uC678",
  "prs.wipHint": "{labels} \uB77C\uBCA8\uC774 \uBD99\uC740 PR\uC744 \uC228\uACA8\uC694",
  "prs.filters": "\uD544\uD130",
  "prs.filterOn": "\uCF1C\uC9D0",
  "prs.filterOff": "\uAEBC\uC9D0",
  "prs.showAny": "\uBCF4\uC5EC\uC904 PR \xB7 \uC5EC\uB7EC \uAC1C \uCF1C\uBA74 \uD569\uCCD0\uC11C",
  "prs.showNone": "\uBCF4\uC5EC\uC904 PR \xB7 \uCF20 \uAC83\uC774 \uC5C6\uC5B4 \uC5F4\uB9B0 PR \uBAA8\uB450",
  "prs.narrow": "\uADF8\uC911\uC5D0\uC11C \uAC70\uB974\uAE30",
  "prs.keep": "{name} \uD544\uD130\uB97C \uBAA9\uB85D \uC704\uC5D0 \uAEBC\uB0B4 \uB450\uAE30",
  "prs.unkeep": "{name} \uD544\uD130\uB97C \uBAA9\uB85D \uC704\uC5D0\uC11C \uCE58\uC6B0\uAE30",
  "prs.edit": "{name} \uD544\uD130 \uACE0\uCE58\uAE30",
  "prs.editing": "\u201C{name}\u201D \uACE0\uCE58\uAE30",
  "prs.name": "\uC774\uB984",
  "prs.description": "\uC124\uBA85 (\uB9C8\uC6B0\uC2A4\uB97C \uC62C\uB9AC\uBA74 \uB098\uC640\uC694)",
  "prs.condition": "\uC2E4\uC81C \uC870\uAC74",
  "prs.deleteFilter": "\uD544\uD130 \uC0AD\uC81C",
  "prs.deleted": "\u201C{name}\u201D \uD544\uD130\uB97C \uC0AD\uC81C\uD588\uC5B4\uC694",
  "prs.noFilters": "\uD544\uD130\uAC00 \uC5C6\uC5B4\uC11C \uC5F4\uB9B0 PR\uC744 \uBAA8\uB450 \uBCF4\uC5EC\uC918\uC694",
  "prs.condRequested": "\uB098\uB098 \uC6B0\uB9AC \uD300\uC5D0\uAC8C \uB9AC\uBDF0\uB97C \uC694\uCCAD\uD568",
  "prs.condNotRequested": "\uB098\uB098 \uC6B0\uB9AC \uD300\uC5D0\uAC8C \uB9AC\uBDF0\uB97C \uC694\uCCAD\uD558\uC9C0 \uC54A\uC74C",
  "prs.condMine": "\uB0B4\uAC00 \uC5F6",
  "prs.condOthers": "\uB2E4\uB978 \uC0AC\uB78C\uC774 \uC5F6",
  "prs.condDraft": "\uCD08\uC548\uC784",
  "prs.condNoDraft": "\uCD08\uC548\uC774 \uC544\uB2D8",
  "prs.condReview": "\uB9AC\uBDF0 \uC0C1\uD0DC\uAC00 \uB2E4\uC74C \uC911 \uD558\uB098\uC784: {states}",
  "prs.condNoReview": "\uB9AC\uBDF0 \uC0C1\uD0DC\uAC00 \uB2E4\uC74C\uC774 \uC544\uB2D8: {states}",
  "prs.condNone": "\uB9AC\uBDF0 \uC5C6\uC74C",
  "prs.condLabel": "\uB2E4\uC74C \uB77C\uBCA8 \uC911 \uD558\uB098\uB77C\uB3C4 \uC788\uC74C: {labels}",
  "prs.condNoLabel": "\uB2E4\uC74C \uB77C\uBCA8\uC774 \uD558\uB098\uB3C4 \uC5C6\uC74C: {labels}",
  "prs.ask": "\uCD94\uAC00, \uC218\uC815, \uC0AD\uC81C\uD560 \uB0B4\uC6A9\uC744 \uC801\uC5B4 \uC8FC\uC138\uC694",
  "prs.askShort": "\uBB34\uC5C7\uC744 \uBC14\uAFC0\uAE4C\uC694?",
  "prs.asking": "\uD544\uD130\uB97C \uBC14\uAFB8\uB294 \uC911\u2026",
  "prs.askUnusable": "\uC5D0\uC774\uC804\uD2B8\uC758 \uB2F5\uC744 \uC4F8 \uC218 \uC5C6\uC5B4\uC11C \uC544\uBB34\uAC83\uB3C4 \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB2E4\uB978 \uB9D0\uB85C \uC801\uC5B4 \uBCF4\uC138\uC694.",
  "prs.askUnknown": "GitHub\uC5D0 \uC5C6\uB294 \uACC4\uC815\uC774\uB77C \uC544\uBB34\uAC83\uB3C4 \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC5B4\uC694: {people}",
  "prs.askStale": "\uADF8\uC0AC\uC774 \uD544\uD130\uAC00 \uBC14\uB00C\uC5B4\uC11C \uC544\uBB34\uAC83\uB3C4 \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC5B4\uC694. \uB2E4\uC2DC \uBCF4\uB0B4 \uC8FC\uC138\uC694.",
  "prs.askNothing": "\uBC14\uAFC0 \uAC83\uC774 \uC5C6\uC5B4\uC694. \uD544\uD130\uAC00 \uC774\uBBF8 \uADF8\uB807\uAC8C \uB418\uC5B4 \uC788\uC5B4\uC694.",
  "prs.checkNames": "GitHub\uB294 \uC5C6\uB294 \uB77C\uBCA8\uC774\uB098 \uBE0C\uB79C\uCE58\uB97C \uC54C\uB824\uC8FC\uC9C0 \uC54A\uC73C\uB2C8 \uCCA0\uC790\uB97C \uD655\uC778\uD574 \uC8FC\uC138\uC694: {names}",
  "prs.added": "\u201C{name}\u201D \uD544\uD130\uB97C \uB9CC\uB4E4\uC5B4 \uCF1C\uACE0 \uBAA9\uB85D \uC704\uC5D0 \uAEBC\uB0B4 \uB480\uC5B4\uC694. {description}",
  "prs.addedOnly": "\u201C{name}\u201D \uD544\uD130\uB97C \uB9CC\uB4E4\uC5C8\uC5B4\uC694. {description}",
  "prs.renamed": "\u201C{old}\u201D \uD544\uD130\uC758 \uC774\uB984\uC744 \u201C{name}\u201D(\uC73C)\uB85C \uBC14\uAFE8\uC5B4\uC694",
  "prs.changed": "\u201C{name}\u201D \uD544\uD130\uB97C \uACE0\uCCE4\uC5B4\uC694. {description}",
  "prs.turnedOn": "\u201C{name}\u201D \uD544\uD130\uB97C \uCF30\uC5B4\uC694",
  "prs.turnedOff": "\u201C{name}\u201D \uD544\uD130\uB97C \uAED0\uC5B4\uC694",
  "prs.nowKept": "\u201C{name}\u201D \uD544\uD130\uB97C \uBAA9\uB85D \uC704\uC5D0 \uAEBC\uB0B4 \uB480\uC5B4\uC694",
  "prs.nowUnkept": "\u201C{name}\u201D \uD544\uD130\uB97C \uBAA9\uB85D \uC704\uC5D0\uC11C \uCE58\uC6E0\uC5B4\uC694",
  "prs.reordered": "\uC21C\uC11C\uB97C \uBC14\uAFE8\uC5B4\uC694",
  "prs.left": "\uB0A8\uC740 PR {count}\uAC1C",
  "prs.me": "\uB098",
  "prs.condNot": "\uB2E4\uC74C\uC774 \uC544\uB2D8: {condition}",
  "prs.condAskedOf": "\uB2E4\uC74C \uC911 \uB204\uAD70\uAC00\uC5D0\uAC8C \uB9AC\uBDF0\uB97C \uC694\uCCAD\uD568: {people}",
  "prs.condBy": "\uB2E4\uC74C \uC911 \uB204\uAD70\uAC00\uAC00 \uC5F6: {people}",
  "prs.condReviewedBy": "\uB2E4\uC74C \uC911 \uB204\uAD70\uAC00\uAC00 \uB9AC\uBDF0\uD568: {people}",
  "prs.condCommenter": "\uB2E4\uC74C \uC911 \uB204\uAD70\uAC00\uAC00 \uB313\uAE00\uC744 \uB2EE: {people}",
  "prs.condMentions": "\uB2E4\uC74C \uC911 \uB204\uAD70\uAC00\uB97C \uBA58\uC158\uD568: {people}",
  "prs.condAssignee": "\uB2E4\uC74C \uC911 \uB204\uAD70\uAC00\uAC00 \uB2F4\uB2F9\uD568: {people}",
  "prs.condPending": "\uAC80\uC0AC\uAC00 \uB05D\uB098\uC9C0 \uC54A\uC558\uAC70\uB098 \uC5C6\uC74C",
  "prs.condTitle": "\uC81C\uBAA9\uC5D0 \uB2E4\uC74C \uC911 \uD558\uB098\uB77C\uB3C4 \uC788\uC74C: {words}",
  "prs.condBase": "\uB2E4\uC74C \uC911 \uD55C \uBE0C\uB79C\uCE58\uB85C \uBCD1\uD569\uD568: {branches}",
  "prs.condCommentsMin": "\uB313\uAE00\uC774 {count}\uAC1C \uC774\uC0C1",
  "prs.condCommentsMax": "\uB313\uAE00\uC774 {count}\uAC1C \uC774\uD558",
  "prs.condOpenedBefore": "\uC5F0 \uC9C0 {time}\uC774 \uC9C0\uB0A8",
  "prs.condOpenedWithin": "\uCD5C\uADFC {time} \uC548\uC5D0 \uC5F6",
  "prs.condUpdatedBefore": "\uB9C8\uC9C0\uB9C9 \uC5C5\uB370\uC774\uD2B8 \uD6C4 {time}\uC774 \uC9C0\uB0A8",
  "prs.condUpdatedWithin": "\uCD5C\uADFC {time} \uC548\uC5D0 \uC5C5\uB370\uC774\uD2B8\uB428",
  "prs.noneLeft": "\uCF1C \uB454 \uD544\uD130\uC5D0 \uB9DE\uB294 PR\uC774 \uC5C6\uC5B4\uC694",
  "prs.refresh": "\uC0C8\uB85C\uACE0\uCE68",
  "prs.search": "\uC81C\uBAA9, \uBC88\uD638, \uC791\uC131\uC790, \uD504\uB85C\uC81D\uD2B8",
  "prs.refreshFailed": "\uC0C8\uB85C\uACE0\uCE68\uC5D0 \uC2E4\uD328\uD588\uC5B4\uC694. \uC774\uC804 \uBAA9\uB85D\uC744 \uD45C\uC2DC\uD569\uB2C8\uB2E4.",
  "prs.loading": "PR\uC744 \uC77D\uB294 \uC911\u2026",
  "prs.open": "\uC5F4\uB9BC",
  "prs.required": "\uB9AC\uBDF0 \uD544\uC694",
  "prs.approved": "\uC2B9\uC778\uB428",
  "prs.passed": "\uAC80\uC0AC \uD1B5\uACFC",
  "prs.running": "\uAC80\uC0AC \uC9C4\uD589 \uC911",
  "prs.comments": "\uB313\uAE00",
  "prs.openedByAt": "{author} \uB2D8\uC774 {time}\uC5D0 \uC5F6",
  "prs.openedAt": "{time}\uC5D0 \uC5F4\uB9BC",
  "prs.openedBy": "{author} \uB2D8\uC774 \uC5F6",
  "prs.updatedAt": "{time} \uC5C5\uB370\uC774\uD2B8",
  "prs.failed": "\uAC80\uC0AC \uC2E4\uD328",
  "prs.changes": "\uBCC0\uACBD \uC694\uCCAD",
  "prs.commits": "\uC0C8 \uCEE4\uBC0B",
  "prs.draft": "\uCD08\uC548",
  "prs.opening": "\uC5EC\uB294 \uC911\u2026",
  "prs.openFailed": "\uB9AC\uBDF0\uB97C \uC5F4\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "prs.more": "\uB354 \uBCF4\uAE30",
  "prs.partial": "\uC77C\uBD80 \uD504\uB85C\uC81D\uD2B8\uB97C \uC77D\uC9C0 \uBABB\uD588\uC5B4\uC694",
  "prs.noMatch": "\uAC80\uC0C9\uC5D0 \uB9DE\uB294 PR\uC774 \uC5C6\uC5B4\uC694",
  "prs.noAll": "\uC5F4\uB9B0 PR\uC774 \uC5C6\uC5B4\uC694",
  "prs.hideRepo": "\uC0AC\uC774\uB4DC\uBC14\uC5D0\uC11C {repo} \uC228\uAE30\uAE30",
  "prs.show": "\uD45C\uC2DC",
  "prs.showRepo": "\uC0AC\uC774\uB4DC\uBC14\uC5D0 {repo} \uD45C\uC2DC",
  "prs.hiddenRepos": "\uC228\uAE34 \uB808\uD3EC ({count}\uAC1C)",
  "prs.allHidden": "\uBAA8\uB4E0 \uB808\uD3EC\uAC00 \uC228\uACA8\uC838 \uC788\uC5B4\uC694",
  "prs.allHiddenHint": "\uC544\uB798\uC758 \uC228\uAE34 \uB808\uD3EC\uC5D0\uC11C \uB2E4\uC2DC \uD45C\uC2DC\uD560 \uC218 \uC788\uC5B4\uC694.",
  "prs.unreadable": "\uD504\uB85C\uC81D\uD2B8 \uC811\uADFC \uAD8C\uD55C\uC744 \uD655\uC778\uD558\uACE0 \uC0C8\uB85C\uACE0\uCE68\uD574 \uC8FC\uC138\uC694.",
  "prs.workspace": "\uC774 \uD504\uB85C\uC81D\uD2B8\uC758 \uAE30\uBCF8 \uC6CC\uD06C\uC2A4\uD398\uC774\uC2A4\uB97C \uCC3E\uC744 \uC218 \uC5C6\uC5B4\uC694.",
  "prs.account": "GitHub \uACC4\uC815\uC774 \uBC14\uB00C\uC5C8\uC5B4\uC694. \uBAA9\uB85D\uC744 \uC0C8\uB85C\uACE0\uCE68\uD574 \uC8FC\uC138\uC694.",
  "prs.previous": "\uC774\uC804",
  "prs.next": "\uB2E4\uC74C",
  "prs.truncated": "Orca\uAC00 \uD504\uB85C\uC81D\uD2B8 \uBAA9\uB85D\uC758 \uC77C\uBD80\uB9CC \uBC18\uD658\uD588\uC5B4\uC694.",
  "prs.searchLimit": "GitHub\uAC00 \uD504\uB85C\uC81D\uD2B8\uB9C8\uB2E4 \uCD5C\uADFC\uC5D0 \uC5C5\uB370\uC774\uD2B8\uB41C PR 1,000\uAC1C\uAE4C\uC9C0\uB9CC \uBCF4\uC5EC\uC918\uC694."
};

// src/i18n/pt.ts
import { REVIEW_EXT as REVIEW_EXT6 } from "../src/build.mjs";
var pt = {
  "toast.accepted": "{n, plural, one {Aceito} other {# aceitos}} \xB7 {key.undo} para desfazer",
  "toast.dismissed": "{n, plural, one {Descartado} other {# descartados}} ({reason}) \xB7 {key.undo} para desfazer",
  "toast.pressAgain": "A revis\xE3o mudou. Pressione novamente.",
  "toast.backToFinding": "De volta ao apontamento.{again, select, true { Pressione novamente.} other {}}",
  "toast.otherReview": "Outra revis\xE3o ocupou este arquivo. As altera\xE7\xF5es n\xE3o salvas da revis\xE3o anterior n\xE3o foram levadas.",
  "toast.undone": "Desfeito",
  "toast.undoStale": "Nada desfeito: foi decidido de novo ou o agente respondeu depois",
  "error.openFile": "N\xE3o foi poss\xEDvel abrir o arquivo: {error}",
  "error.outsideWorkspace": "{path} est\xE1 fora do espa\xE7o de trabalho {workspace}",
  "error.openTerminal": "N\xE3o foi poss\xEDvel abrir o terminal: {error}",
  "error.diff": "N\xE3o foi poss\xEDvel carregar as altera\xE7\xF5es: {error}",
  "error.diffMoved": "Os apontamentos destes arquivos est\xE3o em linhas que o diff n\xE3o mostra mais (o branch mudou): {files}",
  "error.tooBig": "Com as linhas que t\xEAm achados, notas e caixas abertas, isto passa do limite de um arquivo de revis\xE3o (8 MiB). A revis\xE3o fica como estava.",
  "error.linesTooBig": "Um arquivo de revis\xE3o aceita 8 MiB, ent\xE3o as linhas destes arquivos ficaram de fora: {files}",
  "error.mergeTooBig": "Este arquivo mudou fora da aba, mas junto com a revis\xE3o desta aba passa do limite de um arquivo de revis\xE3o (8 MiB). A aba mant\xE9m a revis\xE3o como estava; salvar sobrescreve essa mudan\xE7a.",
  "error.host.timeout": "O worker do Verdict n\xE3o respondeu a tempo. Ele ainda pode terminar; se nada mudar, tente de novo.",
  "error.host.consent": "O Verdict est\xE1 desativado ou esta vers\xE3o ainda n\xE3o foi aprovada. Aprove em Configura\xE7\xF5es \u2192 Plugins e tente de novo.",
  "error.noSource": "A revis\xE3o n\xE3o tem dados do reposit\xF3rio nem conte\xFAdo de arquivos",
  "error.cantShow": "N\xE3o foi poss\xEDvel mostrar este arquivo de revis\xE3o",
  "error.fixInSource": "Corrija na visualiza\xE7\xE3o do c\xF3digo-fonte e ele aparece de novo na hora.",
  "handoff.sending": "Entregando ao agente",
  "handoff.path.live": "Entregue \xE0 sess\xE3o aberta",
  "handoff.path.resume": "A sess\xE3o anterior foi reaberta e recebeu a entrega",
  "handoff.path.launch": "Um novo agente foi iniciado e recebeu a entrega",
  "handoff.queued": "Entregue ao agente que est\xE1 trabalhando \xB7 ele l\xEA quando terminar o que est\xE1 fazendo",
  "handoff.where": "{path} \xB7 terminal de {workspace}",
  "handoff.session": "sess\xE3o {id}",
  "handoff.showTerminal": "Mostrar terminal",
  "handoff.noSave": "Entregue \xB7 n\xE3o precisa salvar",
  "handoff.unrecorded": "O Verdict n\xE3o conseguiu guardar suas decis\xF5es para a pr\xF3xima revis\xE3o, ent\xE3o os achados que voc\xEA descartou aqui podem voltar.",
  "handoff.failed": '{error, select, none {N\xE3o foi poss\xEDvel entregar ao agente.} other {N\xE3o foi poss\xEDvel entregar ao agente: {error}.}} Para fazer isso voc\xEA mesmo, diga ao agente deste espa\xE7o de trabalho: "Leia as decis\xF5es com review_get_decisions e corrija s\xF3 os apontamentos aceitos."',
  "handoff.retryInWorkspace": "Abra o espa\xE7o de trabalho da revis\xE3o e pressione de novo.",
  "handoff.notFocused": "O espa\xE7o de trabalho da revis\xE3o ({workspace}) n\xE3o est\xE1 aberto, ent\xE3o n\xE3o d\xE1 para entregar \xE0 sess\xE3o anterior. Abra o espa\xE7o de trabalho da revis\xE3o e pressione de novo.",
  "handoff.otherReview": "O arquivo agora cont\xE9m outra revis\xE3o, ent\xE3o nada foi enviado nem gravado. As decis\xF5es enviadas eram da revis\xE3o anterior.",
  "handoff.unreadable": "N\xE3o foi poss\xEDvel ler o arquivo de revis\xE3o logo antes do envio, ent\xE3o nada foi enviado",
  "handoff.notSubmitted": "N\xE3o foi poss\xEDvel gravar as decis\xF5es no arquivo da revis\xE3o{detail, select, undefined {} other { \u2014 {detail}}}",
  "handoff.notTyped": "O Orca n\xE3o aceitou o texto no terminal do agente",
  "handoff.agentBusy": "O agente que escreveu a revis\xE3o est\xE1 esperando uma resposta no terminal, ent\xE3o nada foi entregue",
  "handoff.agentBusyWait": "O agente que escreveu a revis\xE3o est\xE1 esperando uma resposta no terminal. A entrega acontece depois da resposta",
  "handoff.noFile": `Nenhum arquivo ${REVIEW_EXT6} com o t\xEDtulo e os apontamentos desta revis\xE3o foi encontrado nos espa\xE7os de trabalho abertos`,
  "handoff.choose": "{n, plural, one {Esta revis\xE3o est\xE1 em # arquivo} other {Esta revis\xE3o est\xE1 em # arquivos}}. Escolha o que esta aba tem aberto; o Verdict l\xEA e grava s\xF3 esse arquivo",
  "handoff.olderTab": "Esta aba \xE9 de uma vers\xE3o anterior do Verdict, ent\xE3o o pedido n\xE3o se distingue de uma nova entrega. Recarregue a aba e envie ou pe\xE7a de novo",
  "sync.changed": "A revis\xE3o mudou no disco.",
  "sync.reload": "Recarregar do disco",
  "sync.backup": "O conte\xFAdo anterior da aba foi guardado em {path}.",
  "sync.readOnly": "O Orca abriu esta revis\xE3o como somente leitura, ent\xE3o isto n\xE3o foi salvo.",
  "handoff.notThisFile": "O arquivo de revis\xE3o no disco n\xE3o \xE9 o texto aberto nesta aba: ele mudou ou foi movido ({files}). Salve a aba ou aguarde um momento e tente de novo",
  "handoff.rebind": "Esta aba perdeu o arquivo da revis\xE3o (o Verdict reiniciou, ou o arquivo foi movido ou apagado). Ela est\xE1 procurando de novo: tente mais uma vez",
  "handoff.reopen": "Esta aba n\xE3o encontra mais o arquivo da revis\xE3o como o tinha ({files}). Abra o arquivo da revis\xE3o de novo",
  "handoff.duplicate": "Essas decis\xF5es j\xE1 foram entregues ao agente",
  "handoff.unsure": "O Orca parou de esperar, mas a entrega ainda pode estar em andamento. Verifique antes de enviar de novo; nada \xE9 enviado duas vezes.",
  "handoff.check": "Verificar",
  "handoff.stillGoing": "As decis\xF5es est\xE3o no arquivo de revis\xE3o; o agente ainda n\xE3o as pegou. Aparece aqui quando pegar.",
  "handoff.notLanded": "n\xE3o chegou ao arquivo de revis\xE3o. Suas decis\xF5es continuam na aba; envie de novo",
  "handoff.recalled": "A aba fechou durante a entrega. Suas decis\xF5es voltaram, sem salvar: envie de novo.",
  "handoff.nothingLeft": "Todas as decis\xF5es desta entrega foram desfeitas antes de o agente receb\xEA-las, ent\xE3o nada foi enviado.",
  "handoff.notKept": "N\xE3o foi poss\xEDvel guardar uma c\xF3pia das suas decis\xF5es para a entrega, ent\xE3o nada foi enviado. Elas continuam nesta aba, sem salvar: salve a aba e envie de novo.",
  "handoff.unsentHint": "De uma entrega que n\xE3o terminou. O Verdict n\xE3o consegue devolver isto \xE0 revis\xE3o: copie o que precisar e descarte.",
  "handoff.sentChip": "Enviado \xB7 {agent} trabalhando \xB7 {time}",
  "handoff.resend": "{n, plural, one {Reenviar # altera\xE7\xE3o} other {Reenviar # altera\xE7\xF5es}}",
  "handoff.sent": "Enviado",
  "handoff.again": "{n, plural, one {Pedir # corre\xE7\xE3o de novo} other {Pedir # corre\xE7\xF5es de novo}}",
  "handoff.working": "{agent} ainda est\xE1 trabalhando nisso. Pe\xE7a de novo quando parar.",
  "worker.noWorkspace": "O espa\xE7o de trabalho da revis\xE3o n\xE3o foi encontrado no Orca",
  "worker.restarted": "O processo do Verdict reiniciou e interrompeu isto",
  "handoff.restarted": "O processo do Verdict reiniciou durante a entrega, ent\xE3o o agente talvez j\xE1 a tenha. Verifique antes de enviar de novo.",
  "handoff.unknown": "O Verdict perdeu o rastro da entrega antes de registr\xE1-la, ent\xE3o o agente talvez j\xE1 tenha suas decis\xF5es. Veja o terminal dele antes de enviar de novo.",
  "cli.notFound": "{agent, select, codex {codex} other {claude}} CLI n\xE3o encontrado ({where})",
  "cli.inCheckout": "{cli} est\xE1 dentro deste espa\xE7o de trabalho e n\xE3o \xE9 executado: defina um caminho de CLI fora dele",
  "cli.signedOut": "{agent, select, codex {codex} other {claude}} CLI n\xE3o est\xE1 conectado",
  "cli.error": "Erro do {agent, select, codex {codex} other {claude}} CLI: {error}",
  "cli.codexOld": "Para explicar e verificar \xE9 preciso codex {min} ou mais recente (encontrado: {version})",
  "cli.mcpList": "N\xE3o foi poss\xEDvel ler a lista de servidores MCP do codex, por isso ele n\xE3o foi iniciado: {error}",
  "cli.mcpChanged": "O codex foi parado: os servidores MCP mudaram ao iniciar, ou n\xE3o puderam ser lidos de novo",
  "cli.tempFile": "N\xE3o foi poss\xEDvel gravar na pasta tempor\xE1ria: {error}",
  "cli.failing": "{agent, select, codex {codex} other {claude}} CLI continua falhando: {error}",
  "aria.changes": "Altera\xE7\xF5es",
  "aria.walk": "Explica\xE7\xE3o passo a passo",
  "list.expand": "Expandir a lista de apontamentos",
  "list.collapse": "Recolher a lista de apontamentos",
  "finish": "Concluir revis\xE3o",
  "progress.decided": "{decided}/{total} decididos",
  "progress.left": "{label}: faltam {n}",
  "header.status": "Status: {status}",
  "reviewStatus.submitted": "Enviada",
  "reviewStatus.fixing": "Em corre\xE7\xE3o",
  "reviewStatus.done": "Conclu\xEDda",
  "view.settings": "Configura\xE7\xF5es de visualiza\xE7\xE3o",
  "focus.label": "Vis\xE3o em foco",
  "focus.title": "Destaca s\xF3 onde olhar",
  "focus.on": "Vis\xE3o em foco: Ativada",
  "focus.off": "Vis\xE3o em foco: Desativada",
  "forms.label": "Recolher mudan\xE7as de formata\xE7\xE3o",
  "forms.help": "Linhas em que s\xF3 mudam espa\xE7os, quebras de linha ou aspas viram uma \xFAnica linha, que mostra:",
  "forms.off": "N\xE3o",
  "forms.lines": "Contagem",
  "forms.code": "Primeira linha",
  "forms.row": "{n, plural, one {# linha} other {# linhas}} s\xF3 com mudan\xE7as de formata\xE7\xE3o",
  "forms.checking": "Verificando se {n, plural, one {# linha alterada muda} other {# linhas alteradas mudam}} s\xF3 na formata\xE7\xE3o\u2026",
  "forms.open": "Mostrar estas linhas",
  "forms.only": "S\xF3 muda: {what}",
  "forms.many": "{n, plural, one {# linha} other {# linhas}} \xB7 {why}",
  "forms.counts": "Linhas removidas: {del}, linhas adicionadas: {add}",
  "forms.list": "{list}, {next}",
  "forms.tip": "Recolhido porque o c\xF3digo faz o mesmo. Pressione para abrir.",
  "forms.tipSpaces": "Recolhido porque s\xF3 mudam espa\xE7os e tabula\xE7\xF5es no in\xEDcio ou no fim das linhas. Pressione para abrir.",
  "forms.kind.indent": "recuo",
  "forms.kind.spaces": "espa\xE7os",
  "forms.kind.breaks": "quebras de linha",
  "forms.kind.commas": "v\xEDrgulas",
  "forms.kind.semicolons": "ponto e v\xEDrgula",
  "forms.kind.quotes": "aspas",
  "forms.kind.parens": "par\xEAnteses",
  "forms.kind.more": "outra formata\xE7\xE3o",
  "forms.file": "S\xF3 mudan\xE7as de formata\xE7\xE3o",
  "diff.unified": "Unificada",
  "diff.split": "Lado a lado",
  "meter.aria": "Progresso das decis\xF5es",
  "narrow.folded": "A janela est\xE1 estreita, ent\xE3o a lista foi recolhida \xB7 \u2261 ou {key.list} para abrir",
  "narrow.split": "A vis\xE3o lado a lado precisa de uma janela mais larga \xB7 \u2261 ou {key.list} para recolher a lista \xB7 {key.layout} para a vis\xE3o unificada",
  "diff.loading": "Carregando as altera\xE7\xF5es\u2026",
  "file.added": "Arquivo novo",
  "file.untracked": "Arquivo novo \xB7 n\xE3o rastreado pelo Git",
  "file.deleted": "Arquivo exclu\xEDdo",
  "file.open": "\u2197 Abrir arquivo",
  "file.openAria": "Abrir arquivo: {path}",
  "file.differs": "No disco, {path} \xE9 outra vers\xE3o, diferente da mostrada aqui. Pressione de novo para abrir mesmo assim.",
  "file.missing": "{path} n\xE3o est\xE1 no disco nesta c\xF3pia de trabalho, ent\xE3o n\xE3o pode ser aberto.",
  "file.unread": "Pressione de novo para abrir {path} do disco: n\xE3o foi poss\xEDvel l\xEA-lo aqui, ent\xE3o as duas vers\xF5es n\xE3o foram comparadas.",
  "step.claim": "Afirma\xE7\xE3o",
  "step.code": "C\xF3digo",
  "step.path": "Caminho",
  "steps.aria": "Etapas da explica\xE7\xE3o",
  "check.failed": "Falha na verifica\xE7\xE3o: {reason}",
  "check.missingAt": "{what} ({ref}:{path})",
  "check.noFile": "Arquivo n\xE3o encontrado",
  "check.noLines": "Linha {range} ausente (o arquivo tem {n})",
  "check.mismatch": "A linha {line} difere da cita\xE7\xE3o",
  "check.unconfirmed": "Local n\xE3o confirmado ap\xF3s atualizar",
  "walk.done": "Voc\xEA viu a explica\xE7\xE3o. Agora decida",
  "walk.where": "Etapa {at}/{n} \xB7 {place}",
  "walk.prev": "\u2190 Anterior",
  "walk.close": "Fechar explica\xE7\xE3o",
  "walk.next": "Pr\xF3xima \u2192",
  "walk.back": "Voltar \xE0s altera\xE7\xF5es",
  "walk.unreadable": "// N\xE3o foi poss\xEDvel ler {ref}:{path}: {error}",
  "cited.several": "{n} arquivos terminam em {path}. Mostrando:",
  "cited.partial": "{n, plural, one {# arquivo termina} other {# arquivos terminam}} em {path}. O GitHub enviou s\xF3 parte da lista de arquivos, ent\xE3o pode haver mais. Mostrando:",
  "cited.none": "Nenhum arquivo deste commit termina em {path}",
  "cited.truncated": "O GitHub enviou s\xF3 parte da lista de arquivos, e nenhum deles termina em {path}",
  "cited.browse": "Ver os arquivos no GitHub",
  "walk.liveTag": "Explica\xE7\xE3o na hora",
  "walk.liveTagTitle": "Feita na hora para a sua pergunta. N\xE3o \xE9 uma etapa escrita pelo agente.",
  "symbols.definitions": "Defini\xE7\xF5es",
  "symbols.searching": "Procurando a defini\xE7\xE3o",
  "symbols.usages": "Usos confirmados",
  "symbols.searchingUsages": "Procurando usos de {name}",
  "symbols.progress": "{done} de {files, plural, one {# arquivo} other {# arquivos}} verificados",
  "symbols.done": "Busca conclu\xEDda.",
  "symbols.more": "Parou no limite ap\xF3s {done} de {files, plural, one {# arquivo} other {# arquivos}}. Pode haver mais.",
  "symbols.keepSearching": "Continuar buscando",
  "symbols.memory": "Parou antes do fim: a busca usou toda a mem\xF3ria permitida. Pode haver mais.",
  "symbols.prOnly": "S\xF3 os arquivos deste PR foram pesquisados, porque o commit dele n\xE3o est\xE1 em um clone local.",
  "symbols.prLimit": "O commit deste PR n\xE3o est\xE1 em um clone local, ent\xE3o a busca leu no m\xE1ximo 80 arquivos do GitHub. Pode haver mais usos.",
  "symbols.unsure": "{n, plural, one {N\xE3o foi poss\xEDvel verificar mais # lugar com este nome.} other {N\xE3o foi poss\xEDvel verificar mais # lugares com este nome.}}",
  "symbols.library": "{name} \xE9 definido em {library}, fora deste reposit\xF3rio.",
  "symbols.unknown": "N\xE3o foi poss\xEDvel determinar onde {name} \xE9 definido. O tipo est\xE1 ausente ou n\xE3o \xE9 conhecido aqui.",
  "symbols.noType": "N\xE3o foi poss\xEDvel determinar o tipo de {name}.",
  "symbols.unknownLimit": "N\xE3o foi poss\xEDvel determinar onde {name} \xE9 definido dentro do limite de arquivos e mem\xF3ria.",
  "symbols.unknownPr": "N\xE3o foi poss\xEDvel determinar onde {name} \xE9 definido: sem o commit deste PR em um clone local, uma busca l\xEA no m\xE1ximo 80 arquivos do GitHub.",
  "symbols.none": "Nenhuma defini\xE7\xE3o encontrada para \u201C{name}\u201D",
  "symbols.noUsages": "Nenhum uso encontrado para \u201C{name}\u201D.",
  "symbols.noPreview": "N\xE3o foi poss\xEDvel ler este arquivo.",
  "symbols.language": "{file}: esta linguagem ainda n\xE3o \xE9 compat\xEDvel. Defini\xE7\xF5es e usos funcionam em TypeScript e JavaScript.",
  "symbols.failed": "N\xE3o foi poss\xEDvel buscar: {error}",
  "symbols.stopped": "Busca interrompida.",
  "symbols.back": "Voltar",
  "symbols.leave": "Voltar \xE0 linha em que voc\xEA estava",
  "symbols.went": "Foi para {place}",
  "symbols.pickName": "Clique primeiro em um nome no c\xF3digo e depois pressione F12",
  "history.title": "Hist\xF3rico das linhas",
  "history.count": "{n, plural, one {# commit} other {# commits}}",
  "history.reading": "Lendo o hist\xF3rico destas linhas\u2026",
  "history.new": "{pr, select, yes {Novas aqui neste pull request} other {Novas aqui nesta altera\xE7\xE3o}}: n\xE3o h\xE1 hist\xF3rico anterior neste lugar.",
  "history.own": "{pr, select, yes {Novas neste pull request} other {Novas nesta altera\xE7\xE3o}}. Estes s\xE3o os commits dele nestas linhas.",
  "history.none": "Nenhum commit encontrado para estas linhas.",
  "history.noClone": "Do GitHub: apenas o \xFAltimo commit de cada linha. O hist\xF3rico anterior requer um clone local.",
  "history.shallow": "Este clone \xE9 superficial. O hist\xF3rico anterior requer um clone completo.",
  "history.cut": "Parou no limite. Pode haver mais.",
  "history.more": "Mostrar commits anteriores",
  "history.failed": "N\xE3o foi poss\xEDvel ler o hist\xF3rico: {error}",
  "history.said": "{n, plural, one {# coment\xE1rio de revis\xE3o} other {# coment\xE1rios de revis\xE3o}} nestas linhas",
  "history.otherComments": "{n, plural, one {# coment\xE1rio de revis\xE3o deste arquivo n\xE3o \xE9 com certeza sobre estas linhas. Est\xE1} other {# coment\xE1rios de revis\xE3o deste arquivo n\xE3o s\xE3o com certeza sobre estas linhas. Est\xE3o}} no pull request.",
  "history.commentsFailed": "N\xE3o foi poss\xEDvel ler os coment\xE1rios de revis\xE3o: {error}",
  "history.diffReading": "Lendo o diff\u2026",
  "history.noDiff": "O GitHub n\xE3o fornece um diff destas linhas para este commit.",
  "history.diffFailed": "N\xE3o foi poss\xEDvel ler o diff: {error}",
  "history.openPr": "Abrir #{n} no GitHub",
  "history.copyHash": "Copiar o hash do commit",
  "history.open": "Abrir o hist\xF3rico de linhas",
  "history.note": "Quem alterou a linha por \xFAltimo",
  "history.noteHelp": "No fim da linha em que voc\xEA clica: autor, idade e commit.",
  "history.pickLine": "Clique primeiro em uma linha do c\xF3digo e depois pressione {key.lineHistory}",
  "history.file": "Abrir o diff do arquivo inteiro",
  "history.older": "Commit anterior",
  "history.newer": "Pr\xF3ximo commit",
  "history.place": "{at} de {of}",
  "history.noFile": "Sem arquivo",
  "history.fileReading": "Lendo o arquivo\u2026",
  "history.fileFailed": "N\xE3o foi poss\xEDvel ler o arquivo: {error}",
  "history.binary": "Arquivo bin\xE1rio: n\xE3o h\xE1 texto para comparar.",
  "history.large": "O arquivo passa de 1 MB e \xE9 grande demais para mostrar aqui.",
  "history.order": "Commits a percorrer",
  "history.order.line": "Alteram a linha",
  "history.order.file": "Alteram o arquivo",
  "history.still": "A linha n\xE3o mudou aqui.",
  "history.noList": "N\xE3o foi poss\xEDvel obter os commits deste arquivo. Pressione \u201C{name}\u201D para tentar de novo. ({error})",
  "side.base": "Antes",
  "side.head": "Depois",
  "ask.button": "Perguntar",
  "ask.sayStep": "Pergunte sobre esta etapa ou pe\xE7a uma verifica\xE7\xE3o",
  "ask.sayFinding": "Pergunte sobre este apontamento ou pe\xE7a uma verifica\xE7\xE3o",
  "ask.keys": "\u2318\u21B5 enviar \xB7 \u21B5 nova linha \xB7 \u21B5 vazio para mais detalhes \xB7 Esc para cancelar",
  "ask.quoted": "C\xF3digo selecionado",
  "ask.dropQuote": "Remover a cita\xE7\xE3o",
  "ask.alsoAgent": "Pedido tamb\xE9m ao agente",
  "ask.checking": "Verificando",
  "choice.why": "Por que \xE9 um problema",
  "choice.path": "Como quebra",
  "choice.fix": "Como corrigir",
  "answer.to": 'Resposta: "{q}"',
  "answer.more": "Mais detalhes",
  "answer.choice": "Resposta: {choice}",
  "answer.check": 'Verifica\xE7\xE3o: "{q}"',
  "answer.step": "Etapa {n} \xB7 ",
  "diagram.source": "Mostrar c\xF3digo-fonte",
  "diagram.picture": "Mostrar diagrama",
  "diagram.error": "N\xE3o foi poss\xEDvel mostrar o diagrama",
  "answer.follow": "Seguir percurso",
  "answer.missing": "A resposta foi registrada, mas n\xE3o p\xF4de ser exibida.",
  "answer.steps": "{n, plural, one {# etapa} other {# etapas}}",
  "answer.coming": "resposta a caminho",
  "answer.partial": "Resposta parcial ({n, plural, one {# etapa} other {# etapas}}) \xB7 {error}",
  "answer.earlier": "Respostas anteriores ({n})",
  "evidence.aria": "Evid\xEAncias",
  "evidence.open": "Abrir no navegador",
  "verdict.confirmed": "Verdadeiro",
  "verdict.refuted": "Falso",
  "verdict.unknown": "N\xE3o deu para saber",
  "live.failedCheck": "N\xE3o foi poss\xEDvel verificar: {error}. O agente tamb\xE9m recebeu o pedido.",
  "live.failedExplain": "N\xE3o foi poss\xEDvel escrever a explica\xE7\xE3o: {error}. O agente tamb\xE9m recebeu o pedido.",
  "live.checkStart": "Iniciando a verifica\xE7\xE3o\u2026",
  "live.explaining": "Escrevendo a explica\xE7\xE3o\u2026",
  "live.timeout": "Tempo esgotado ({s} s)",
  "live.unfinished": "A resposta n\xE3o terminou a tempo ({s} s)",
  "live.superseded": "Interrompida por uma nova pergunta",
  "live.stopped": "Interrompida",
  "live.cancelled": "Cancelada",
  "live.noAnswer": "Nenhuma resposta utiliz\xE1vel",
  "live.noAnswerWhy": "Nenhuma resposta utiliz\xE1vel: {why}",
  "live.noVerdict": "Terminou sem conclus\xE3o",
  "live.notStarted": "N\xE3o foi poss\xEDvel iniciar a verifica\xE7\xE3o",
  "tool.webFetch": "Abrir {url}",
  "tool.webSearch": "Pesquisar: {q}",
  "tool.read": "Ler {path}",
  "tool.grep": 'Procurar "{p}"',
  "tool.glob": "Procurar arquivos {p}",
  "tool.bash": "Executar: {cmd}",
  "status.undecided": "\u25CB N\xE3o decidido",
  "status.accepted": "\u2713 Aceito",
  "status.dismissed": "\u2715 Descartado \xB7 {reason}",
  "status.submitted": " \xB7 entregue",
  "status.question": "? Aguardando o agente",
  "status.answered": "\u2022 Nova resposta",
  "status.fix": "\u25D0 Commit de corre\xE7\xE3o {hash}",
  "status.fixUncommitted": "\u25D0 Corre\xE7\xE3o (sem commit)",
  "status.noChange": "\u25D0 Nenhuma mudan\xE7a necess\xE1ria",
  "statusbar.open": "Revis\xE3o \xB7 {progress}",
  "statusbar.openTitle": "{title}. Clique: o pr\xF3ximo apontamento a decidir",
  "finish.noReview": "Nenhuma revis\xE3o aberta",
  "finish.openLatest": "Execute \u201CVerdict: open latest review\u201D.",
  "finish.multipleReviews": "H\xE1 v\xE1rias abas de revis\xE3o",
  "finish.useTab": "Selecione a revis\xE3o desejada e use o bot\xE3o de finalizar.",
  "statusbar.none": "Nenhuma revis\xE3o para abrir",
  "statusbar.noneHow": "Pe\xE7a ao agente deste espa\xE7o de trabalho para revisar a branch no Verdict.",
  "again.offer": "Pedir outra revis\xE3o",
  "again.offerHow": "As corre\xE7\xF5es chegaram: pe\xE7a \xE0 sess\xE3o do agente que escreveu esta revis\xE3o para revisar a branch de novo. A nova rodada abre aqui e mant\xE9m suas decis\xF5es.",
  "again.busy": "O agente est\xE1 revisando de novo",
  "again.busyHow": "A nova rodada abre aqui assim que o agente a escrever.",
  "again.notDone": "Esta rodada ainda tem apontamentos para decidir ou corrigir: termine-a antes de pedir outra revis\xE3o.",
  "notify.answered": "{n, plural, one {O agente respondeu} other {O agente respondeu # vezes}}",
  "notify.fixed": "{n, plural, one {O agente anexou uma corre\xE7\xE3o} other {O agente anexou # corre\xE7\xF5es}}",
  "notify.again": "A nova rodada de revis\xE3o do agente est\xE1 pronta",
  "notify.body": "{review} \xB7 {workspace}",
  "statusbar.noWorkspace": "Escolha primeiro um espa\xE7o de trabalho",
  "statusbar.noWorkspaceHow": "O Verdict abre as revis\xF5es do espa\xE7o de trabalho em foco. Escolha um na barra lateral e clique de novo.",
  "statusbar.converting": "O agente est\xE1 levando a revis\xE3o para o Verdict",
  "statusbar.convertingHow": "A autorrevis\xE3o de {target} foi para um agente. A revis\xE3o abre aqui assim que existir.",
  "statusbar.failed": "N\xE3o foi poss\xEDvel abrir uma revis\xE3o",
  "statusbar.importFailed": "N\xE3o foi poss\xEDvel importar a autorrevis\xE3o",
  "statusbar.importFailedHow": "Clique de novo para abrir a revis\xE3o mais recente. {error}",
  "statusbar.remote": "Espa\xE7o de trabalho remoto: sem suporte",
  "statusbar.noneFolder": "Isto \xE9 uma pasta, n\xE3o um worktree git. Uma revis\xE3o que um agente escrever aqui ainda abre; o PR do branch, mudan\xE7as desde a \xFAltima vista e atualizar o diff precisam de um espa\xE7o de trabalho git.",
  "workspace.remote": "{name} est\xE1 em {host}. O Verdict l\xEA os arquivos de revis\xE3o e executa o git s\xF3 nesta m\xE1quina, ent\xE3o n\xE3o abre revis\xF5es de um espa\xE7o de trabalho remoto (SSH). Abra-a num worktree local do mesmo branch.",
  "reason.false-positive": "Falso positivo",
  "reason.intended": "Intencional",
  "reason.out-of-scope": "Fora do escopo",
  "card.openAria": "Abrir apontamento {level}: {title}, {status}",
  "card.resize": "Ajustar a altura do cart\xE3o de apontamento",
  "card.aria": "Apontamento {level}: {title}",
  "card.suggestion": "Altera\xE7\xE3o sugerida ({n, plural, one {# linha} other {# linhas}})",
  "card.less": "Menos",
  "card.more": "Mais",
  "card.fixCommit": "Commit de corre\xE7\xE3o {hash}",
  "card.fixUncommitted": "Altera\xE7\xE3o sem commit \xB7 sobre {base}",
  "card.say": "Aceite se a afirma\xE7\xE3o se sustenta, descarte se n\xE3o. Ao decidir, voc\xEA vai para o pr\xF3ximo apontamento.",
  "card.sayDecided": "Para mudar, escolha de novo ou pressione {key.undo} para desfazer.",
  "card.dismissSay": "{n, plural, one {Escolha o motivo pelo n\xFAmero.} other {Escolha pelo n\xFAmero o motivo para estes #.}}",
  "aria.comments": "Coment\xE1rios",
  "aria.dismissReason": "Motivo do descarte",
  "aria.decision": "Decis\xE3o",
  "who.me": "Eu",
  "who.meHanded": "Eu \xB7 entregue",
  "who.agent": "Agente",
  "action.explain": "Passo a passo",
  "action.accept": "Aceitar",
  "action.dismiss": "Descartar",
  "action.comment": "Comentar",
  "action.cancel": "Cancelar",
  "action.retry": "Tentar de novo",
  "action.close": "Fechar",
  "note.label": "Nota",
  "note.export": " \xB7 para exportar ao PR",
  "comment.placeholder": "Deixe uma pergunta ou uma nota. O agente responde \xE0s perguntas e usa as notas ao corrigir.",
  "comment.post": "Publicar",
  "comment.postTitle": "O agente l\xEA. O apontamento continua na sua vez",
  "comment.handOff": "Publicar e entregar",
  "comment.handOffTitle": "O apontamento passa para a vez do agente at\xE9 ele responder",
  "dismiss.noteAria": "Nota para o motivo do descarte (opcional)",
  "dismiss.notePlaceholder": "Nota opcional. Escolha um motivo com 1/2/3 e ela vai junto",
  "keys.finding": "Apontamento",
  "keys.file": "Arquivo",
  "keys.select": "Selecionar",
  "keys.expand": "Expandir",
  "keys.explain": "Passo a passo",
  "keys.comment": "Comentar",
  "keys.undo": "Desfazer",
  "key.nextFinding": "Pr\xF3ximo apontamento",
  "key.previousFinding": "Apontamento anterior",
  "key.nextFile": "Pr\xF3ximo arquivo",
  "key.previousFile": "Arquivo anterior",
  "key.nextNew": "Pr\xF3xima novidade",
  "key.layout": "Unificada / lado a lado",
  "key.fileLayout": "Unificada / lado a lado, este arquivo",
  "key.list": "Recolher ou abrir a lista",
  "key.openFile": "Abrir arquivo",
  "cursorSet.open": "Detalhes do cursor\u2026",
  "cursorSet.title": "Detalhes do cursor",
  "cursorSet.help": "Escolha em que o cursor do agente ajuda.",
  "cursorSet.asked": "Ao selecionar c\xF3digo ou perguntar",
  "cursorSet.first": "Por conta pr\xF3pria durante a revis\xE3o",
  "cursorSet.ai": "Usa IA",
  "cursorSet.often": "O Guia do cursor, nas configura\xE7\xF5es de visualiza\xE7\xE3o, decide com que frequ\xEAncia aparecem.",
  "cursorSet.guideOff": "O Guia do cursor est\xE1 desligado nas configura\xE7\xF5es de visualiza\xE7\xE3o: fora as respostas, nada daqui aparece. Ligue-o para ver o que voc\xEA escolheu.",
  "cursorSet.notSaved": "N\xE3o foi poss\xEDvel salvar a mudan\xE7a, e o bot\xE3o voltou a como estava. Tente de novo.",
  "cursorSet.sample": "Aumenta as tentativas de 3 para 5",
  "cursorSet.drag": "Explicar o que voc\xEA seleciona",
  "cursorSet.drag.about": "Arraste sobre o c\xF3digo para abrir uma explica\xE7\xE3o ao lado. Os bot\xF5es de comentar e perguntar continuam mesmo com isto desligado.",
  "cursorSet.names": "Usos e defini\xE7\xE3o de um nome",
  "cursorSet.names.about": "Clique duas vezes em um nome para marcar onde ele \xE9 usado; com \u201CExplicar o que voc\xEA seleciona\u201D desligado, tamb\xE9m aponta a defini\xE7\xE3o. Clique em um valor alterado para ver o antes e o depois.",
  "cursorSet.answers": "Mostrar respostas ao chegar",
  "cursorSet.answers.about": "Espera na linha da sua pergunta e abre a resposta em um bal\xE3o se o cart\xE3o dela n\xE3o estiver na tela.",
  "cursorSet.evidence": "Apontar a evid\xEAncia de um apontamento",
  "cursorSet.evidence.about": "Indica para que lado est\xE3o as linhas de um apontamento fora da tela e as destaca quando voc\xEA chega.",
  "cursorSet.summary": "Resumo da mudan\xE7a em uma linha",
  "cursorSet.summary.about": "Fique um momento no c\xF3digo alterado para ver em uma linha o que mudou.",
  "cursorSet.next": "Onde olhar depois",
  "cursorSet.next.about": "Indica por onde come\xE7ar e para onde ir depois de uma decis\xE3o.",
  "cursorSet.use": "\xDAltimos 30 dias",
  "cursorSet.use.shown": "Exibido",
  "cursorSet.use.followed": "Seguido",
  "cursorSet.use.closed": "Fechado",
  "cursorSet.use.passed": "Ignorado",
  "cursorSet.use.took": "Seguir levou {seconds} s em m\xE9dia.",
  "cursorSet.use.rest": "N\xE3o se sabe se voc\xEA seguiu o restante ({n}).",
  "cursorSet.use.keep": "Manter um registro de uso",
  "cursorSet.use.keep.about": "Guarda apenas contagens e tempos, por 30 dias, neste computador. Sem c\xF3digo, nomes de arquivos ou texto. Ao desligar, o que foi guardado tamb\xE9m \xE9 apagado.",
  "keys.open": "Mudar atalhos\u2026",
  "keys.title": "Atalhos",
  "keys.help": "Escolha uma tecla e pressione a nova. Ela muda na hora.",
  "keys.search": "Buscar a\xE7\xF5es ou teclas",
  "keys.noMatch": "Nenhum atalho corresponde.",
  "keys.move": "Mover",
  "keys.decide": "Decidir",
  "keys.understand": "Entender",
  "keys.view": "Visualiza\xE7\xE3o",
  "keys.press": "Pressione uma tecla\u2026",
  "keys.hint": "Pressione a nova tecla. Esc cancela.",
  "keys.refused": "{why} Esc cancela.",
  "keys.change": "Mudar a tecla de {action}, agora {key}",
  "keys.changed": "Alterada",
  "keys.reset": "Restaurar a tecla de {action}",
  "keys.remove": "Remover a tecla de {action}",
  "keys.none": "Sem tecla",
  "keys.inUse": "{key} \xE9 usada para {other}. Pressione outra tecla.",
  "keys.fixed": "{key} sempre faz a mesma coisa em uma revis\xE3o. Pressione outra tecla.",
  "keys.unusable": "Esta tecla n\xE3o pode ser usada. Pressione uma letra, um s\xEDmbolo ou F1\u2013F24.",
  "keys.notSaved": "N\xE3o foi poss\xEDvel salvar a tecla. Tente de novo.",
  "keys.saved": "{action}: {key}",
  "keys.allReset": "Todas as teclas voltaram ao padr\xE3o.",
  "keys.orcaFirst": "Teclas que o Orca usa primeiro, como {key}, n\xE3o podem ser definidas.",
  "keys.resetAll": "Restaurar tudo",
  "keys.resetConfirm": "Pressione de novo para restaurar {n, plural, one {# tecla} other {# teclas}}",
  "keys.taken": "{action} est\xE1 sem tecla: {key} \xE9 usada para {other}.",
  "keys.unread": "{action}: \u201C{text}\u201D, nas configura\xE7\xF5es, n\xE3o pode ser usada.{key, select, none {} other { Por enquanto, {key} funciona.}}",
  "bar.status": "{selected, plural, =0 {} one {# selecionado \xB7 } other {# selecionados \xB7 }}Decididos {decided} \xB7 faltam {left}",
  "bar.starting": "Preparando: {names}",
  "bar.starting.file": "arquivo de revis\xE3o",
  "cost.label": "Custo est.",
  "cost.estimate": "Estimativa pelo pre\xE7o de tabela da API, como o claude CLI informa. Numa assinatura, n\xE3o \xE9 o valor cobrado.",
  "cost.aria": "Detalhamento do custo estimado",
  "cost.head": "Custo estimado {usd}",
  "cost.col.model": "Modelo",
  "cost.col.calls": "Chamadas",
  "cost.col.tokens": "Tokens",
  "cost.col.cache": "Cache",
  "cost.col.time": "Tempo",
  "cost.col.cost": "Custo",
  "cost.warm": "inclui {n, plural, one {# aquecimento} other {# aquecimentos}} {usd}",
  "cost.seconds": "{s} s",
  "cost.none": "Nenhuma chamada de modelo ainda.",
  "cost.where": "{estimate} Soma por arquivo de revis\xE3o e fica s\xF3 neste dispositivo.",
  "source.cursor": "Cursor",
  "source.cursor\xB7pr": "Cursor \xB7 PR",
  "source.explain": "Explica\xE7\xE3o",
  "source.investigate": "Verifica\xE7\xE3o",
  "source.skills": "Lista de habilidades",
  "source.other": "Outros",
  "source.review": "Agente revisor",
  "source.fix": "Agente de corre\xE7\xE3o",
  "summary.handOff": "Entregar ao agente",
  "summary.accepted": "Aceitos",
  "summary.dismissed": "Descartados",
  "summary.comments": "Coment\xE1rios",
  "summary.undecided": "N\xE3o decididos",
  "summary.unseen": "{n, plural, one {# arquivo n\xE3o visto} other {# arquivos n\xE3o vistos}}",
  "summary.suggested": "{n} com altera\xE7\xE3o sugerida",
  "summary.undecidedJump": "Ir ao primeiro achado",
  "summary.showFiles": "{n, plural, one {Ver # arquivo} other {Ver # arquivos}}",
  "summary.nextUnchecked": "Pr\xF3ximo arquivo n\xE3o visto",
  "panel.widthAria": "Largura da lista",
  "panel.widthTitle": "Arraste para ajustar a largura",
  "panel.seenFiles": "Arquivos vistos {seen}/{total}",
  "panel.cleanOpen": "Abrir os arquivos sem apontamentos",
  "panel.count": "a decidir \xB7 {agent} aguardando o agente \xB7 {done} decididos",
  "row.places": "Mesma causa, {n} lugares \xB7 {files}",
  "row.verify": "\u25D0 Confira a corre\xE7\xE3o",
  "row.answered": "\u2022 Nova resposta",
  "row.waiting": "\u22EF Aguardando o agente",
  "sec.done": "{n} feitos",
  "sec.allDone": "\u2713 {level}: os {n} decididos",
  "fold.decided": "Decididos",
  "fold.drafts": "{n} para entregar",
  "fold.clean": "Arquivos sem apontamentos",
  "clean.unseen": "{n} n\xE3o vistos",
  "clean.allSeen": "Todos vistos",
  "clean.seen": "Visto",
  "cursor.tag": "Agente",
  "cursor.basisHead": "Base (citada do diff, n\xE3o gerada)",
  "cursor.detailKeys": "Esc fechar \xB7 Tab e depois Enter, ou clique na cita\xE7\xE3o = a linha",
  "cursor.quieter": "Vou ficar quieto neste PR",
  "cursor.preparing": "Preparando",
  "cursor.noCli": "claude CLI n\xE3o est\xE1 dispon\xEDvel",
  "cursor.rulesOnly": "Cursor: s\xF3 o guia b\xE1sico",
  "cursor.rulesOnlyTitle": "{reason}. O cursor d\xE1 s\xF3 o guia b\xE1sico.",
  "cursor.explaining": "Escrevendo a explica\xE7\xE3o\u2026{what, select, none {} other { \xB7 {what}}}{n, plural, =0 {} =1 {} other { (tentativa #)}}",
  "start.finding": "Comece por este achado",
  "cursor.testGap": "{symbol}: sem altera\xE7\xE3o de teste correspondente",
  "cursor.testGapReason": "Veja se h\xE1 uma altera\xE7\xE3o de teste que cubra este c\xF3digo.",
  "start.title": "Por onde come\xE7ar?",
  "start.keys": "Clique = abrir \xB7 {n, plural, =1 {1} other {1\u2013#}} \xB7 Esc: n\xE3o mostrar de novo",
  "selectionMarks.title": "Explica\xE7\xF5es",
  "selectionMarks.label": "Explica\xE7\xF5es: {mode}",
  "selectionMarks.tooltip": "Escolha como mostrar explica\xE7\xF5es no c\xF3digo selecionado ({key.marks})",
  "selectionMarks.count": "{n, plural, one {# explica\xE7\xE3o} other {# explica\xE7\xF5es}}",
  "selectionMarks.off": "Desativadas",
  "selectionMarks.dot": "Pontos",
  "selectionMarks.highlight": "Realce",
  "selectionMarks.guide": "A marca\xE7\xE3o das explica\xE7\xF5es tamb\xE9m muda aqui ({key.marks}).",
  "selectionMarks.changed": "O c\xF3digo mudou",
  "help.again": "Ver o guia de novo",
  "level.label": "Guia do cursor",
  "level.button": "Guia do cursor: {level}",
  "level.title": "N\xEDvel do guia do cursor: {level} ({key.guideLevel})",
  "level.off": "Desligado",
  "level.quiet": "M\xEDnimo",
  "level.normal": "Normal",
  "level.active": "Detalhado",
  "level.help.off": "Esconde o cursor",
  "level.help.quiet": "S\xF3 quando a evid\xEAncia est\xE1 fora da tela, depois de uma pausa longa e no fim",
  "level.help.normal": "Tamb\xE9m ao abrir um apontamento e depois de cada decis\xE3o",
  "level.help.active": "Tamb\xE9m resumos do progresso e destaque das evid\xEAncias",
  "hint.btn.accept": "{key.accept} \xB7 Aceitar e ir para o pr\xF3ximo",
  "hint.btn.dismiss": "{key.dismiss} \xB7 Descartar (motivo 1/2/3)",
  "hint.btn.ask": "{key.comment} \xB7 Comentar (pergunta ou nota)",
  "hint.btn.explain": "{key.explain} \xB7 Passo a passo",
  "hint.btn.more": "{key.ask} \xB7 Perguntar ou pedir verifica\xE7\xE3o",
  "hint.bar.send": "\u2318\u21B5 \xB7 Concluir revis\xE3o",
  "cue.levelGuide": "Guia demais? Escolha M\xEDnimo ou Desligado aqui, em Configura\xE7\xF5es de visualiza\xE7\xE3o ({key.guideLevel}).",
  "cue.evidence": "evid\xEAncia",
  "cue.unsure": "Na d\xFAvida? Pressione {key.comment} para comentar e perguntar",
  "cue.lines": "As linhas de evid\xEAncia est\xE3o aqui. {key.accept} se estiver certo, {key.dismiss} se n\xE3o",
  "cue.allDone": "Tudo decidido. Pressione \u2318\u21B5 para concluir a revis\xE3o",
  "cue.left": "Faltam {n}",
  "cue.filesAway": "{arrow} {n, plural, one {# arquivo} other {# arquivos}} {edge, select, top {acima} other {abaixo}}",
  "cue.linesAway": "{arrow} {n, plural, one {# linha} other {# linhas}}",
  "cue.jump": "Enter para ir at\xE9 l\xE1",
  "cue.retryFixed": "O n\xFAmero de tentativas \xE9 fixado aqui",
  "cue.twoLines": "Estas duas linhas s\xE3o a evid\xEAncia",
  "cue.askC": "Na d\xFAvida? Pressione {key.comment} para perguntar",
  "cue.uses": "{n, plural, one {# uso} other {# usos}} neste diff",
  "cue.useOne": "Um de {n} usos neste diff",
  "cue.flagged": "O apontamento \xE9 sobre este trecho",
  "color.title": "Cor do cursor",
  "color.purple": "Roxo",
  "color.blue": "Azul",
  "color.teal": "Verde-azulado",
  "color.green": "Verde",
  "color.amber": "\xC2mbar",
  "color.orange": "Laranja",
  "color.pink": "Rosa",
  "color.accent": "Destaque do tema",
  "cue.usesDef": "{n, plural, one {# uso} other {# usos}} \xB7 para a defini\xE7\xE3o",
  "cue.value": "Antes {was} \u2192 agora {now}",
  "cue.keyValue": "{key}: antes {was} \u2192 agora {now}",
  "cue.findingHere": "Apontamento nestas linhas: {title}",
  "cue.ref": "Mencionado: {place}",
  "select.explanation": "Explica\xE7\xE3o da sele\xE7\xE3o",
  "select.reading": "Lendo\u2026",
  "select.explainAgain": "Explicar de novo",
  "select.retry": "Tentar novamente",
  "select.trace": "Por que est\xE1 aqui?",
  "select.noHistory": "Nenhum hist\xF3rico encontrado",
  "select.askAgent": "Perguntar ao agente",
  "select.noAnswer": "A explica\xE7\xE3o n\xE3o est\xE1 dispon\xEDvel.",
  "select.partial": "Apenas parte da sele\xE7\xE3o foi lida.",
  "select.accepted": "Aceito",
  "select.dismissed": "Descartado",
  "select.ask": "Perguntar sobre a sele\xE7\xE3o",
  "select.askTitle": "Abre Perguntar com o texto selecionado citado ({key.ask})",
  "tut.1": "{n, plural, one {# apontamento} other {# apontamentos}} para decidir. Vou mostrar em ordem, do mais importante para o menos {step} \xB7 Esc para pular",
  "tut.drag": "Arraste assim sobre o c\xF3digo que quer entender. O agente explica na hora {step} \xB7 Esc para pular",
  "tut.ask": "Quer saber mais? Pressione {key.ask} ou o \xEDcone de interroga\xE7\xE3o ao lado do c\xF3digo para perguntar sobre este c\xF3digo {step}",
  "tut.question": "Por que este c\xF3digo \xE9 necess\xE1rio?",
  "tut.example": "H\xE1 uma pergunta de exemplo. Envie e a resposta chega aqui. S\xF3 praticando? Esc fecha {step}",
  "tut.own": "Envie e a resposta chega aqui {step}",
  "tut.2": "Um apontamento \xE9 uma afirma\xE7\xE3o sobre esta linha. Leia o c\xF3digo e decida se ela se sustenta {step}",
  "tut.3": "{key.accept} para aceitar se se sustenta, {key.dismiss} para descartar se n\xE3o. Experimente agora {step}",
  "tut.4": "Voc\xEA foi para o pr\xF3ximo apontamento. Errou? {key.undo} desfaz {step}",
  "tut.comment": "Na d\xFAvida? {key.comment} abre um coment\xE1rio. 'Publicar e entregar' envia ao agente, e o apontamento mostra 'Aguardando o agente' at\xE9 ele responder {step}",
  "tut.focus": "Para destacar s\xF3 onde olhar agora, pressione {key.focusView} ou ative aqui, em Configura\xE7\xF5es de visualiza\xE7\xE3o. {key.focusView} de novo desativa {step}",
  "tut.5": "Quando tudo estiver decidido, conclua a revis\xE3o aqui. {key.guide} mostra o guia de novo {step}",
  "tut.pr.files": "Arquivos alterados. {key.nextFile}/{key.previousFile} para navegar; {key.viewed} ou a caixa Visto marca como visto no GitHub {step} \xB7 Esc para pular",
  "tut.pr.plus": "Passe sobre um n\xFAmero de linha para ver +, ou arraste por v\xE1rias linhas, para escrever um coment\xE1rio {step}",
  "tut.pr.threads": "Os coment\xE1rios, revis\xF5es e threads do PR. Pressione o local de uma thread para v\xEA-la no c\xF3digo, e responda ou resolva ali {step}",
  "tut.pr.submit": "Coment\xE1rios novos ficam pendentes e s\xE3o enviados aqui como uma revis\xE3o: comentar, aprovar ou pedir mudan\xE7as {step}",
  "tut.pr.agent": "Abra uma sess\xE3o do agente para este PR para perguntar ou pedir a corre\xE7\xE3o {step}",
  "tut.pr.open": "\u2318\u2325G abre outro pull request. {key.guide} mostra o guia de novo {step}",
  "fix.fixed": "Corre\xE7\xE3o nova",
  "fix.ok": "Corre\xE7\xE3o ok",
  "fix.reopen": "Pedir nova corre\xE7\xE3o",
  "fix.okDone": "Corre\xE7\xE3o confirmada",
  "fix.reopenedDone": "Devolvida para nova corre\xE7\xE3o",
  "fix.say": "Veja a corre\xE7\xE3o do agente e confirme ou pe\xE7a outra.",
  "fix.noChange": "Nenhuma mudan\xE7a necess\xE1ria: {reason}",
  "fix.sayNoChange": "O agente n\xE3o mudou nada aqui. Confirme se concorda ou pe\xE7a uma corre\xE7\xE3o.",
  "fix.okToast": "Corre\xE7\xE3o confirmada.",
  "fix.reopenToast": "Volta ao agente na pr\xF3xima entrega.",
  "delta.since": "Desde a \xFAltima vez",
  "delta.fixed": "{n, plural, one {# corre\xE7\xE3o nova} other {# corre\xE7\xF5es novas}}",
  "delta.answered": "{n, plural, one {# resposta nova} other {# respostas novas}}",
  "delta.outside": "{n, plural, one {# linha alterada fora dos apontamentos} other {# linhas alteradas fora dos apontamentos}}",
  "delta.next": "Pr\xF3xima novidade ({n})",
  "delta.clear": "Marcar tudo como visto",
  "delta.outsideAt": "Fora dos apontamentos \xB7 {path}:{line} (+{adds} \u2212{dels})",
  "delta.outsideCut": "Fora dos apontamentos \xB7 {path}:{line} \xB7 grande demais para mostrar aqui",
  "checks.pass": "Verifica\xE7\xF5es aprovadas",
  "checks.skipped": "Verifica\xE7\xF5es ignoradas",
  "checks.fail": "{n, plural, one {# verifica\xE7\xE3o falhou} other {# verifica\xE7\xF5es falharam}}",
  "checks.pending": "Verifica\xE7\xF5es em andamento",
  "checks.aria": "Verifica\xE7\xF5es do projeto",
  "checks.agent": "Executadas pelo agente de corre\xE7\xE3o \xB7 {time}",
  "checks.agentEarlier": "Executadas pelo agente de corre\xE7\xE3o em um commit anterior \xB7 {time}",
  "checks.earlier": "Verifica\xE7\xF5es anteriores",
  "checks.github": "GitHub \xB7 PR de {head}",
  "checks.noGh": "As verifica\xE7\xF5es do GitHub n\xE3o aparecem: o gh n\xE3o foi encontrado.",
  "checks.st.pass": "aprovada",
  "checks.st.fail": "falhou",
  "checks.st.pending": "em andamento",
  "checks.st.skipped": "ignorada",
  "bulk.desc": "Podem ser decididos juntos",
  "bulk.descInfo": "N\xE3o precisam de corre\xE7\xE3o",
  "bulk.accept": "Aceitar os {n}",
  "bulk.dismiss": "Descartar os {n}\u2026",
  "section.fix": "A corrigir",
  "section.decide": "Precisa de decis\xE3o",
  "section.note": "Para refer\xEAncia",
  "section.together": "Apenas poss\xEDvel",
  "section.outside": "Visto fora da mudan\xE7a",
  "outside.desc": "Listados, sem decis\xE3o",
  "part.background": "Contexto",
  "part.what": "O que acontece",
  "part.result": "Resultado",
  "part.fix": "Para corrigir",
  "part.edit": "Edi\xE7\xE3o exata \xB7 {place}",
  "basis.rule": "Regra",
  "basis.requirement": "Requisito",
  "basis.scenario": "Cen\xE1rio",
  "basis.open": "Abrir o guia",
  "conf.plausible": "N\xE3o verificado",
  "conf.plausibleTitle": "O revisor n\xE3o verificou este apontamento",
  "agreed.badge": "tamb\xE9m {who}",
  "agreed.title": "Tamb\xE9m apontado por {who}",
  "row.revisit": "Decidir de novo",
  "revisit.line": "Decis\xE3o anterior: {decision} em {commit}. Este trecho mudou desde ent\xE3o.",
  "revisit.similarHead": "Decis\xE3o anterior",
  "revisit.similar": "Voc\xEA j\xE1 decidiu um apontamento parecido aqui: \u201C{title}\u201D \u2014 {decision}. Pode ser outro problema.",
  "revisit.dismissed": "descartado ({reason})",
  "revisit.chose": "escolheu \u201C{choice}\u201D",
  "decide.say": "Escolha uma",
  "status.chosen": "\u2713 Escolhido: {choice}",
  "toast.chosen": "Escolhido: {choice} \xB7 {key.undo} para desfazer",
  "fix.serves": "Para: {title}",
  "fix.reason": "N\xE3o atende a nenhum apontamento: {reason}",
  "fix.unexplained": "Sem explica\xE7\xE3o",
  "cue.looseFix": "Esta mudan\xE7a n\xE3o atende a nenhum apontamento",
  "head.whatItDoes": "O que esta mudan\xE7a faz",
  "head.verdict": "Veredito",
  "head.notChecked": "N\xE3o verificado",
  "head.aria": "Resumo da revis\xE3o",
  "welcome.title": "O que voc\xEA quer revisar primeiro?",
  "welcome.desc": "Abra um PR do GitHub ou pe\xE7a a um agente para revisar suas altera\xE7\xF5es.",
  "welcome.github": "Ver um PR do GitHub",
  "welcome.ghDesc": "Abra-o diretamente no Verdict.",
  "welcome.agent": "Pedir uma revis\xE3o a um agente",
  "welcome.agentDesc": "Revise as altera\xE7\xF5es desta branch e veja o resultado aqui.",
  "welcome.checking": "Verificando\u2026",
  "welcome.ghReady": "GitHub CLI autenticado",
  "welcome.recheck": "Verificar novamente",
  "welcome.ghAuth": "O gh n\xE3o est\xE1 conectado ao GitHub. Execute gh auth login em um terminal e clique em \u201C{recheck}\u201D.",
  "welcome.ghMissing": "O GitHub CLI (gh) n\xE3o est\xE1 instalado. Instale-o com brew install gh em um terminal, execute gh auth login e clique em \u201C{recheck}\u201D.",
  "welcome.prInput": "URL ou n\xFAmero do PR",
  "welcome.open": "Abrir",
  "welcome.start": "Iniciar revis\xE3o com {agent}",
  "welcome.target": "Branch {branch} \xB7 Arquivos alterados {count}",
  "welcome.noGit": "Este espa\xE7o de trabalho est\xE1 fora de um reposit\xF3rio Git.",
  "welcome.noChanges": "Esta branch n\xE3o tem altera\xE7\xF5es para revisar.",
  "welcome.working": "Revis\xE3o em andamento\u2026",
  "welcome.openReview": "Abrir revis\xE3o",
  "welcome.keys": "Atalhos de revis\xE3o",
  "welcome.reopen": "Para reabrir, execute {command} na paleta de comandos",
  "welcome.docs": "Ler o guia",
  "gh.err.noGh": "O GitHub CLI (gh) n\xE3o est\xE1 instalado. Instale-o (brew install gh) e depois execute gh auth login.",
  "gh.err.auth": "O gh n\xE3o est\xE1 conectado ao GitHub. Execute gh auth login num terminal e atualize.",
  "gh.err.sso": "O SSO SAML da sua organiza\xE7\xE3o bloqueia o token do gh. Autorize-o para a organiza\xE7\xE3o e atualize: {url}",
  "gh.err.forbidden": "O GitHub recusou: {detail}",
  "gh.err.notFound": "N\xE3o est\xE1 no GitHub, ou a conta do gh n\xE3o consegue v\xEA-lo: {detail}",
  "gh.err.rateLimited": "O limite de requisi\xE7\xF5es do GitHub acabou. Tente de novo depois das {at}.",
  "gh.err.network": "N\xE3o foi poss\xEDvel acessar o GitHub: {detail}",
  "gh.err.invalid": "O GitHub recusou a requisi\xE7\xE3o: {detail}",
  "gh.err.graphql": "Erro do GitHub: {detail}",
  "gh.err.stale": "O PR tem commits novos (head {detail}). Atualize antes de escrever; seu texto foi mantido.",
  "gh.err.localAhead": "O diff desta revis\xE3o n\xE3o \xE9 o head do PR ({detail}). Atualize para continuar no head do PR (fa\xE7a push dos seus commits antes); seu texto foi mantido.",
  "gh.err.unknownOutcome": "N\xE3o \xE9 certo que chegou ao GitHub ({detail}). Atualize para conferir antes de reenviar; seu texto foi mantido.",
  "gh.err.changed": "Isto mudou no GitHub desde que foi exibido aqui, ent\xE3o nada foi enviado. A vers\xE3o mais recente est\xE1 na tela: confira e tente de novo. Seu texto foi mantido.",
  "gh.err.busy": "A requisi\xE7\xE3o anterior ainda est\xE1 sendo enviada.",
  "gh.err.noPr": "Este branch n\xE3o tem pull request no GitHub.",
  "gh.err.whichPr": "N\xE3o d\xE1 para saber a qual pull request este branch pertence: {detail}. {gone, select, none {} other {A que voc\xEA escolheu, {gone}, n\xE3o \xE9 mais deste branch. }}{full, select, none {} other {{full} tem pull requests abertas demais de branches com este nome para ler todas. }}{shown, plural, =0 {} other {Mostrando as primeiras # op\xE7\xF5es. }}Escolha uma ou abra pela URL.",
  "gh.err.account": "O gh agora usa a conta {detail}, n\xE3o a que leu esta PR, ent\xE3o nada foi enviado. O que voc\xEA escreveu fica com a conta anterior e volta a aparecer aqui quando o gh usar essa conta.",
  "gh.err.oldDraft": "Sua revis\xE3o pendente come\xE7ou em um commit anterior ({detail}): os coment\xE1rios dela est\xE3o nas linhas desse commit e nada foi enviado. Descarte-a (Enviar revis\xE3o \u2192 Descartar) ou envie-a no GitHub e tente de novo. Seu texto foi mantido.",
  "gh.err.draftCommit": "O GitHub n\xE3o diz em qual commit est\xE1 sua revis\xE3o pendente, ent\xE3o nada foi enviado. Descarte-a (Enviar revis\xE3o \u2192 Descartar) ou envie-a no GitHub e tente de novo. Seu texto foi mantido.",
  "gh.err.draftLarge": "Sua revis\xE3o pendente tem {detail} coment\xE1rios, mais do que o Verdict consegue verificar numa leitura, ent\xE3o nada foi enviado. Envie-a ou descarte-a no GitHub. Seu texto foi mantido.",
  "gh.err.mergeChanged": "As condi\xE7\xF5es de mesclagem mudaram no GitHub desde que foram mostradas aqui, ent\xE3o nada foi mesclado. Atualize, confira e tente de novo.",
  "gh.err.mergePolicy": "N\xE3o foi poss\xEDvel ler as regras de mesclagem de {detail}, ent\xE3o nenhum m\xE9todo \xE9 oferecido.",
  "gh.err.mergeBypass": "Voc\xEA pode ignorar as regras de {detail}, e uma mesclagem feita aqui poderia pular uma sem avisar. Mescle no GitHub.",
  "gh.badUrl": "Isso n\xE3o \xE9 um pull request: use uma URL de PR, owner/repo#123, owner/repo 123 ou 123.",
  "gh.noRepo": "O gh n\xE3o encontra um reposit\xF3rio do GitHub neste workspace: digite owner/repo#123.",
  "file.renamedFrom": "de {path}",
  "moved.to": "Movido para {place}",
  "moved.from": "Movido de {place}",
  "moved.toFile": "Movido para outro arquivo",
  "moved.fromFile": "Movido de outro arquivo",
  "moved.toHere": "Movido para outro lugar deste arquivo",
  "moved.fromHere": "Movido de outro lugar deste arquivo",
  "moved.changed": "{changed} de {n} linhas alteradas",
  "moved.same": "Nenhuma linha alterada",
  "moved.short": "{changed}/{n} alteradas",
  "moved.seeNew": "Ver novo local",
  "moved.seeOld": "Ver local original",
  "screens.button": "Telas {n}",
  "screens.title": "Imagens de antes e depois das telas que este arquivo altera",
  "screens.views": "Como comparar",
  "screens.view.side": "Lado a lado",
  "screens.view.swipe": "Deslizar",
  "screens.view.changes": "Altera\xE7\xF5es",
  "screens.before": "Antes",
  "screens.after": "Depois",
  "screens.added": "Imagem nova: n\xE3o h\xE1 um antes.",
  "screens.deleted": "Imagem exclu\xEDda: n\xE3o h\xE1 um depois.",
  "screens.areas": "{n, plural, one {# \xE1rea alterada} other {# \xE1reas alteradas}}",
  "screens.same": "Nenhuma diferen\xE7a vis\xEDvel",
  "screens.same.frames": "S\xF3 o primeiro quadro foi comparado: igual",
  "screens.same.colours": "Igual, sem contar pequenas mudan\xE7as de cor",
  "screens.same.both": "S\xF3 o primeiro quadro foi comparado: igual, sem contar pequenas mudan\xE7as de cor",
  "screens.uncompared": "N\xE3o foi poss\xEDvel comparar as imagens",
  "screens.split": "Linha entre antes e depois",
  "screens.previous": "Imagem anterior",
  "screens.next": "Pr\xF3xima imagem",
  "screens.reading": "Lendo as imagens\u2026",
  "screens.failed": "N\xE3o foi poss\xEDvel ler a imagem.",
  "screens.never": "Esta imagem n\xE3o pode ser exibida aqui. O Verdict exibe PNG, JPEG, GIF e WebP de at\xE9 5 MiB e 50 milh\xF5es de pixels.",
  "make.button": "Criar imagens de antes e depois",
  "make.title": "Imagens de antes e depois, criadas com o Storybook do projeto",
  "make.making": "Criando imagens\u2026",
  "make.note": "Isto executa o c\xF3digo do pull request neste computador: os pacotes s\xE3o instalados e o Storybook \xE9 compilado, antes e depois da mudan\xE7a, em pastas tempor\xE1rias. Leva alguns minutos; voc\xEA pode continuar revisando.",
  "make.reach.mac": "Um sandbox mant\xE9m o c\xF3digo longe dos seus outros arquivos, dos seus logins e de outros programas. Enquanto instala pacotes, ele acessa a internet e sua rede local, e poderia enviar para fora o c\xF3digo-fonte do pull request e os pacotes copiados do seu checkout. Os scripts de instala\xE7\xE3o s\xF3 s\xE3o executados se a compila\xE7\xE3o falhar sem eles. Um processo pode permanecer depois, no sandbox e sem rede.",
  "make.reach.linux": "Um sandbox mant\xE9m o c\xF3digo longe dos seus outros arquivos e dos seus logins. Enquanto instala pacotes, ele acessa a internet, sua rede local e os servidores deste computador, e poderia enviar para fora o c\xF3digo-fonte do pull request e os pacotes copiados do seu checkout. Os scripts de instala\xE7\xE3o s\xF3 s\xE3o executados se a compila\xE7\xE3o falhar sem eles.",
  "make.run": "Executar e criar",
  "make.stop": "Parar",
  "make.meanwhile": "Voc\xEA pode continuar revisando. Isto continua se voc\xEA sair da aba.",
  "make.made": "As imagens est\xE3o prontas.",
  "make.none": "Esta execu\xE7\xE3o n\xE3o criou nenhuma imagem deste arquivo: o Storybook n\xE3o inclui a story dele, ou o limite de 60 stories foi atingido. Crie a partir daqui para come\xE7ar por este arquivo.",
  "make.stopped": "Parado. Nada foi mantido.",
  "make.output": "Sa\xEDda das ferramentas do projeto",
  "make.unstable": "Inst\xE1vel",
  "make.unstableTitle": "Duas imagens do mesmo commit sa\xEDram diferentes, ent\xE3o o que difere aqui pode n\xE3o vir da mudan\xE7a.",
  "make.step.files": "Gravando os dois commits em pastas de trabalho",
  "make.step.install": "Instalando pacotes",
  "make.step.scripts": "Executando os scripts de instala\xE7\xE3o dos pacotes",
  "make.step.build": "Compilando o Storybook",
  "make.step.pictures": "Tirando as imagens",
  "make.lacks.sandbox": "Criar imagens precisa de um sandbox para o c\xF3digo do pull request: macOS, ou Linux com o bubblewrap (bwrap) instalado. Depois, abra a revis\xE3o de novo.",
  "make.lacks.browser": "Criar imagens precisa do Chrome, Edge, Brave ou Chromium neste computador. Depois, abra a revis\xE3o de novo.",
  "make.lacks.node": "Criar imagens precisa do Node.js neste computador. Depois, abra a revis\xE3o de novo.",
  "make.failed.busy": "Outras imagens est\xE3o sendo criadas. Tente de novo quando terminarem.",
  "make.failed.browser": "O navegador foi encerrado ou n\xE3o respondeu.",
  "make.failed.node": "O Node.js n\xE3o foi encontrado neste computador.",
  "make.failed.files": "N\xE3o foi poss\xEDvel gravar os dois commits em pastas de trabalho.",
  "make.failed.lock": "O projeto n\xE3o tem lockfile, ent\xE3o os pacotes n\xE3o podem ser instalados como ele os define.",
  "make.failed.tool": "O Bun ainda n\xE3o pode ser usado: o Verdict aceita npm, Yarn e pnpm.",
  "make.failed.corepack": "Aqui, Yarn e pnpm precisam do Corepack. Instale-o (`npm install -g corepack`) e tente de novo.",
  "make.failed.install": "N\xE3o foi poss\xEDvel instalar os pacotes. Um registro privado n\xE3o pode ser usado, pois o c\xF3digo n\xE3o recebe seus logins. No lugar, s\xE3o usados os pacotes de um checkout com o mesmo lockfile, se foram instalados depois da \xFAltima mudan\xE7a desse lockfile.",
  "make.failed.scripts": "A compila\xE7\xE3o falhou sem os scripts de instala\xE7\xE3o dos pacotes. Execute para tentar com eles.",
  "make.failed.build": "N\xE3o foi poss\xEDvel compilar o Storybook.",
  "make.failed.refused": "A compila\xE7\xE3o tentou algo que o sandbox n\xE3o permite, como a rede ou arquivos fora da pasta de trabalho.",
  "make.failed.storybook": "O projeto n\xE3o tem o Storybook 7 ou mais recente.",
  "make.failed.stories": "O Storybook foi compilado, mas n\xE3o tem nenhuma dessas stories.",
  "make.failed.time": "Passou de 20 minutos e foi encerrado.",
  "make.failed.memory": "Usou mais de 4 GB de mem\xF3ria e foi encerrado.",
  "make.failed.other": "N\xE3o foi poss\xEDvel criar as imagens.",
  "file.note.binary": "Arquivo bin\xE1rio: n\xE3o h\xE1 linhas para mostrar nem comentar.",
  "file.note.missing": "O diff deste arquivo n\xE3o est\xE1 aqui: o GitHub n\xE3o enviou o patch, ou o PR \xE9 grande demais para um \xFAnico arquivo de revis\xE3o. Abra-o no GitHub.",
  "file.note.renamed": "Renomeado sem altera\xE7\xF5es.",
  "file.note.rebuilt": "diff reconstru\xEDdo",
  "file.note.rebuiltTitle": "O GitHub n\xE3o enviou patch; este diff foi reconstru\xEDdo a partir dos arquivos base e head. O GitHub pode recusar coment\xE1rios em linhas fora do pr\xF3prio diff.",
  "gh.loading": "GitHub: carregando o PR\u2026",
  "gh.failed": "GitHub: n\xE3o conectado",
  "gh.cachedReadFailed": "N\xE3o foi poss\xEDvel atualizar a solicita\xE7\xE3o de pull. As informa\xE7\xF5es exibidas podem estar desatualizadas.",
  "gh.readFailed": "N\xE3o foi poss\xEDvel carregar os dados do pull request.",
  "gh.retry": "Tentar de novo",
  "gh.refresh": "Atualizar do GitHub",
  "gh.changePr": "Trocar PR",
  "gh.changePrTitle": "Escolher outra pull request \xE0 qual este branch pertence",
  "gh.pickPr": "Escolha a pull request desta revis\xE3o:",
  "gh.onlyPr": "Nenhuma outra pull request corresponde a este branch.",
  "gh.openInBrowser": "Abrir o PR #{n} no navegador",
  "gh.sending": "Enviando ao GitHub\u2026",
  "gh.reconciled": "A conex\xE3o caiu, mas o GitHub mostra que foi aplicado.",
  "gh.pr.open": "Aberto",
  "gh.pr.draft": "Rascunho",
  "gh.pr.closed": "Fechado",
  "gh.pr.merged": "Mesclado",
  "gh.decision.APPROVED": "Aprovado",
  "gh.decision.CHANGES_REQUESTED": "Altera\xE7\xF5es solicitadas",
  "gh.decision.REVIEW_REQUIRED": "Revis\xE3o necess\xE1ria",
  "gh.pendingSubmit": "{n} pendentes \xB7 Enviar revis\xE3o",
  "gh.capped": "O GitHub lista no m\xE1ximo 3.000 arquivos: {shown} de {total} exibidos. O restante n\xE3o est\xE1 nesta revis\xE3o.",
  "gh.headMoved": "O PR tem commits novos (head {head}; esta revis\xE3o mostra {mine}), ent\xE3o os coment\xE1rios de linha est\xE3o bloqueados. Atualize para continuar no diff novo mantendo suas decis\xF5es e seu texto.",
  "gh.rebuild": "Atualizar",
  "gh.headDiffers": "O diff desta revis\xE3o n\xE3o \xE9 o head do PR no GitHub (commits novos no PR, o branch local est\xE1 atr\xE1s, ou o agente escreveu este diff), ent\xE3o os coment\xE1rios de linha est\xE3o bloqueados. Atualize para continuar no head do PR mantendo suas decis\xF5es e seu texto.",
  "gh.unpushed": "{n, plural, one {O branch local tem um commit} other {O branch local tem # commits}} que o GitHub n\xE3o tem, ent\xE3o esta revis\xE3o mostra c\xF3digo que o PR n\xE3o tem. Fa\xE7a push e atualize. At\xE9 l\xE1 os coment\xE1rios de linha est\xE3o bloqueados.",
  "gh.refreshed": "Agora no head do PR. {n, plural, one {Um arquivo mudou; sua marca de visto foi removida} other {# arquivos mudaram; suas marcas de visto foram removidas}}: {list}",
  "gh.refreshedSame": "Agora no head do PR. O diff de nenhum arquivo mudou.",
  "gh.refreshRaced": "O diff da revis\xE3o continuou mudando durante a atualiza\xE7\xE3o (um agente ou outra aba est\xE1 escrevendo). Atualize de novo quando terminar.",
  "gh.diffMoved": "O diff da revis\xE3o mudou durante a verifica\xE7\xE3o, ent\xE3o nada foi enviado. Seu texto foi mantido: confira onde ele est\xE1 agora e envie de novo.",
  "gh.prLoading": "O pull request desta revis\xE3o ainda est\xE1 carregando, ent\xE3o nada foi enviado. Seu texto foi mantido: envie de novo quando terminar.",
  "gh.linesUnread": "As linhas deste arquivo ainda n\xE3o est\xE3o aqui, ent\xE3o nada foi enviado. Seu texto mant\xE9m o lugar: atualize ou copie-o para um coment\xE1rio de arquivo.",
  "gh.refreshedApart": "Alguns achados apontam para linhas que o diff novo n\xE3o mostra mais, ent\xE3o o head novo abriu como revis\xE3o \xE0 parte; esta fica como estava.",
  "gh.refreshedBig": "Com as linhas que t\xEAm achados, notas e caixas abertas, o diff novo passa do limite de um arquivo de revis\xE3o (8 MiB), ent\xE3o n\xE3o foi trocado. Esta revis\xE3o fica como estava.",
  "gh.notReady": "O GitHub ainda n\xE3o carregou.",
  "gh.conversation": "Conversa",
  "gh.noConversation": "Ainda n\xE3o h\xE1 coment\xE1rios nem threads",
  "gh.kind.comment": "Coment\xE1rio",
  "gh.kind.thread": "Thread",
  "gh.review.APPROVED": "Aprovou",
  "gh.review.CHANGES_REQUESTED": "Solicitou altera\xE7\xF5es",
  "gh.review.COMMENTED": "Comentou",
  "gh.review.DISMISSED": "Revis\xE3o descartada",
  "gh.replies": "{n, plural, one {# resposta} other {# respostas}}",
  "gh.hidden": "Coment\xE1rio oculto no GitHub ({reason})",
  "gh.toCode": "Ver no c\xF3digo",
  "gh.toCodeNow": "Escrita sobre c\xF3digo anterior. Vai para a mesma linha como est\xE1 agora.",
  "gh.toFile": "Linha incerta: abre s\xF3 o arquivo",
  "gh.moreCode": "Ver mais c\xF3digo",
  "gh.lessCode": "Ver menos c\xF3digo",
  "gh.codeLines": "{n, plural, one {# linha de c\xF3digo} other {# linhas de c\xF3digo}}",
  "gh.wide": "Ver ampliado",
  "gh.wideHere": "Aberto \xE0 direita",
  "gh.backToCode": "Voltar ao c\xF3digo",
  "gh.unread.comments": "N\xE3o foi poss\xEDvel ler os coment\xE1rios gerais.",
  "gh.unread.reviews": "N\xE3o foi poss\xEDvel ler os resumos das revis\xF5es.",
  "gh.unread.slow": "O GitHub ainda est\xE1 enviando. O restante aparece enquanto isso; tente de novo em instantes.",
  "gh.state.unresolved": "N\xE3o resolvidas",
  "gh.state.outdated": "Desatualizadas",
  "gh.state.resolved": "Resolvidas",
  "gh.resolvedReadOnly": "Abra a PR em uma \xE1rvore de trabalho para responder ou reabrir esta conversa.",
  "gh.apart.unanchored": "Sem linha atual",
  "gh.apart.headDiffers": "Outra vers\xE3o",
  "gh.apart.noFile": "Arquivo fora desta revis\xE3o",
  "gh.originalHunk": "O c\xF3digo sobre o qual esta thread foi escrita",
  "gh.threadAria": "Thread do GitHub em {where}, {state}",
  "gh.left": "antigo",
  "gh.ghost": "usu\xE1rio exclu\xEDdo",
  "gh.authorBadge": "Autor",
  "gh.pendingBadge": "Pendente",
  "gh.edit": "Editar",
  "gh.delete": "Excluir",
  "gh.save": "Salvar",
  "gh.editPlaceholder": "Edite o coment\xE1rio (Markdown)",
  "gh.expand": "Mostrar",
  "gh.fold": "Ocultar",
  "gh.resolve": "Resolver",
  "gh.unresolve": "Reabrir",
  "gh.reply": "Responder",
  "gh.replyNow": "Responder (publica agora)",
  "gh.replyPending": "Responder (entra na sua revis\xE3o pendente)",
  "gh.replyKept": "Resposta: seu texto continua aqui",
  "gh.replyNowHint": "Publica na hora; todos no PR veem.",
  "gh.replyPendingHint": "Entra na sua revis\xE3o pendente; os outros veem quando voc\xEA enviar.",
  "gh.replySuggested": "Resposta sugerida: {text} Na caixa de resposta vazia, pressione Tab para us\xE1-la ou Esc para ocult\xE1-la.",
  "gh.replyUse": "Usar a resposta sugerida (Tab)",
  "gh.comment": "Comentar",
  "gh.commentTitle": "Comentar as linhas selecionadas (entra na sua revis\xE3o pendente)",
  "gh.crossHunk": "Um coment\xE1rio n\xE3o pode abranger dois hunks",
  "gh.notInDiff": "Essa linha n\xE3o est\xE1 no diff do GitHub: vira um coment\xE1rio de arquivo.",
  "gh.newComment": "Novo coment\xE1rio \xB7 {where}",
  "gh.composeAria": "Novo coment\xE1rio do GitHub em {where}",
  "gh.composePlaceholder": "Escreva um coment\xE1rio (Markdown). Nada \xE9 publicado at\xE9 voc\xEA enviar a revis\xE3o.",
  "gh.pendingHint": "Entra na sua revis\xE3o pendente: s\xF3 voc\xEA v\xEA at\xE9 enviar.",
  "gh.commentOnLine": "Comentar a linha {from}",
  "gh.commentOnLines": "Comentar as linhas {from} a {to}",
  "gh.askOnLine": "Perguntar sobre a linha {from}",
  "gh.askOnLines": "Perguntar sobre as linhas {from} a {to}",
  "gh.askPlaceholder": "Pergunte ao agente sobre estas linhas",
  "gh.askHint": "O agente responde sobre estas linhas.",
  "gh.singleHint": "Um coment\xE1rio \xFAnico \xE9 publicado j\xE1; Iniciar revis\xE3o o deixa pendente at\xE9 voc\xEA enviar.",
  "gh.addSingle": "Adicionar coment\xE1rio \xFAnico",
  "gh.startReview": "Iniciar revis\xE3o",
  "gh.addReviewComment": "Adicionar coment\xE1rio de revis\xE3o",
  "gh.fileComment": "arquivo",
  "gh.commentFile": "Comentar o arquivo inteiro",
  "gh.askFile": "Perguntar sobre o arquivo inteiro",
  "gh.askOnFile": "Perguntar sobre o arquivo inteiro {path}",
  "gh.askFilePlaceholder": "Pergunte ao agente sobre este arquivo",
  "gh.askFileHint": "A resposta aparece aqui.",
  "gh.lostText": "Texto n\xE3o enviado",
  "gh.lostThread": "Coment\xE1rio ou thread exclu\xEDdo",
  "gh.lostTextHint": "O lugar dele n\xE3o est\xE1 mais no pull request. Copie o que precisar e descarte-o.",
  "storage.full": "O armazenamento do Verdict neste dispositivo est\xE1 cheio e todas as revis\xF5es nele est\xE3o em uso. A posi\xE7\xE3o de leitura, os arquivos vistos e os custos n\xE3o ser\xE3o salvos at\xE9 que alguma fique um dia sem uso.",
  "draft.failed": "N\xE3o foi poss\xEDvel salvar este rascunho neste dispositivo. {detail}",
  "draft.tooLong": "Este rascunho \xE9 longo demais para ser salvo. Copie o texto antes de sair da aba.",
  "box.unknownHint": "Resultado do envio desconhecido. O texto fica aqui at\xE9 a pergunta salva aparecer.",
  "box.lostHint": "Ele n\xE3o tem mais lugar nesta revis\xE3o. Copie o que precisar e descarte-o.",
  "box.otherHint": "Escrito em outra revis\xE3o. Ele volta para l\xE1 quando essa revis\xE3o estiver aberta. Copie o que precisar ou descarte-o.",
  "box.noteHint": "Nota de descarte para outros apontamentos, n\xE3o os escolhidos agora. Ela volta quando voc\xEA descartar exatamente aqueles.",
  "box.keysHeld": "A caixa em que voc\xEA escrevia n\xE3o est\xE1 mais aqui. Pressione Esc ou clique para usar as teclas.",
  "gh.lostTextDiscard": "Descartar texto",
  "gh.away": "{n, plural, one {# rascunho n\xE3o enviado} other {# rascunhos n\xE3o enviados}}",
  "gh.awayAccount": "conta {account}",
  "gh.copy": "Copiar",
  "gh.copied": "Copiado.",
  "gh.viewed": "Visto",
  "gh.viewedTitle": "Marcar como visto no GitHub",
  "gh.dismissed": "Mudou desde ent\xE3o",
  "gh.dismissedTitle": "Voc\xEA marcou como visto e depois ele mudou: olhe de novo.",
  "gh.toPr": "Como coment\xE1rio do PR",
  "gh.toPrTitle": "Abre um coment\xE1rio do GitHub com o texto deste apontamento para voc\xEA editar; s\xF3 entra na revis\xE3o pendente quando voc\xEA o adiciona.",
  "gh.suggestion": "Altera\xE7\xE3o sugerida",
  "gh.submitTitle": "Enviar revis\xE3o",
  "gh.submitPending": "{n, plural, one {# coment\xE1rio pendente \xE9 publicado} other {# coment\xE1rios pendentes s\xE3o publicados}} junto.",
  "gh.submitNoPending": "N\xE3o h\xE1 coment\xE1rios pendentes: s\xF3 o resumo abaixo \xE9 publicado.",
  "gh.submitUnsent": "{n, plural, one {# coment\xE1rio n\xE3o enviado n\xE3o faz} other {# coment\xE1rios n\xE3o enviados n\xE3o fazem}} parte desta revis\xE3o.",
  "gh.submitUnsentShow": "Ver coment\xE1rio",
  "gh.submitPlaceholder": "Resumo (opcional para Comentar; Markdown)",
  "gh.event.COMMENT": "Comentar",
  "gh.event.APPROVE": "Aprovar",
  "gh.event.REQUEST_CHANGES": "Solicitar altera\xE7\xF5es",
  "gh.eventDesc.COMMENT": "Opini\xE3o sem aprovar.",
  "gh.eventDesc.APPROVE": "Aprova mesclar estas altera\xE7\xF5es.",
  "gh.eventDesc.REQUEST_CHANGES": "Opini\xE3o que precisa ser tratada antes de mesclar.",
  "gh.submit": "Enviar revis\xE3o",
  "gh.merge.MERGE": "Criar commit de mesclagem",
  "gh.merge.SQUASH": "Squash e mesclar",
  "gh.merge.REBASE": "Rebase e mesclar",
  "gh.merge.title.MERGE": "Mesclar #{n} com um commit de mesclagem?",
  "gh.merge.title.SQUASH": "Fazer squash e mesclar #{n}?",
  "gh.merge.title.REBASE": "Fazer rebase e mesclar #{n}?",
  "gh.merge.choose": "Escolher como mesclar",
  "gh.merge.queue": "Adicionar \xE0 fila de mesclagem no GitHub",
  "gh.merge.queued": "Na fila de mesclagem",
  "gh.merge.none": "As regras desta branch n\xE3o permitem nenhum m\xE9todo de mesclagem.",
  "gh.merge.why.conflicts": "Conflitos com a branch base",
  "gh.merge.why.changes": "Mudan\xE7as solicitadas",
  "gh.merge.why.approvals": "Faltam aprova\xE7\xF5es",
  "gh.merge.why.failed": "{n, plural, one {# verifica\xE7\xE3o obrigat\xF3ria falhou} other {# verifica\xE7\xF5es obrigat\xF3rias falharam}}",
  "gh.merge.why.running": "{n, plural, one {# verifica\xE7\xE3o obrigat\xF3ria n\xE3o conclu\xEDda} other {# verifica\xE7\xF5es obrigat\xF3rias n\xE3o conclu\xEDdas}}",
  "gh.merge.why.threads": "{n, plural, one {# conversa n\xE3o resolvida} other {# conversas n\xE3o resolvidas}}",
  "gh.merge.why.behind": "Atr\xE1s da branch base",
  "gh.merge.why.checking": "Verificando se pode ser mesclado",
  "gh.merge.why.blocked": "Bloqueado por uma regra do GitHub",
  "gh.merge.why.moved": "A revis\xE3o n\xE3o est\xE1 no \xFAltimo commit do PR: atualize",
  "gh.merge.why.method": "Este m\xE9todo n\xE3o \xE9 mais permitido. Cancele e escolha de novo.",
  "gh.merge.why.changed": "As condi\xE7\xF5es de mesclagem mudaram depois que isto foi aberto. Cancele e verifique de novo.",
  "gh.merge.why.unknown": "A mesclagem foi enviada, mas o resultado ainda n\xE3o \xE9 conhecido. O GitHub continua sendo verificado.",
  "gh.merge.over": "O GitHub ainda mostra este PR aberto; pelo que se pode ver, ele n\xE3o foi mesclado. Voc\xEA pode mesclar de novo.",
  "gh.merge.unapproved": "Ainda n\xE3o h\xE1 aprova\xE7\xE3o de algu\xE9m com acesso de escrita",
  "gh.merge.older": "Commits foram adicionados depois da aprova\xE7\xE3o.",
  "gh.merge.checks": "{n, plural, =0 {Nenhuma verifica\xE7\xE3o aprovada} one {# verifica\xE7\xE3o aprovada} other {# verifica\xE7\xF5es aprovadas}}",
  "gh.merge.running": "{n} em andamento",
  "gh.merge.approvals": "{n, plural, one {# aprova\xE7\xE3o} other {# aprova\xE7\xF5es}}",
  "gh.merge.noConflicts": "Sem conflitos",
  "gh.merge.optional": "Verifica\xE7\xF5es opcionais falharam: {names}",
  "gh.merge.pending": "{n, plural, one {H\xE1 # coment\xE1rio pendente n\xE3o enviado. Mesclar n\xE3o o publica.} other {H\xE1 # coment\xE1rios pendentes n\xE3o enviados. Mesclar n\xE3o os publica.}}",
  "gh.discard": "Descartar revis\xE3o pendente",
  "gh.discardConfirm": "Pressione de novo para excluir {n} coment\xE1rios pendentes",
  "gh.openTitle": "Abrir um pull request",
  "gh.openDesc": "Cole a URL de um PR, ou digite owner/repo#123, owner/repo 123, ou s\xF3 123 para o reposit\xF3rio deste workspace.",
  "gh.local.open": "Abrir como worktree local",
  "gh.local.remote": "Ver sem checkout",
  "gh.local.noProject": "Nenhum projeto do Orca tem {repo} como remoto, ent\xE3o n\xE3o d\xE1 para abrir como worktree local. Voc\xEA pode ver sem checkout.",
  "gh.local.pick": "V\xE1rios projetos do Orca t\xEAm {repo} como remoto. Escolha um.",
  "gh.local.project": "Projeto",
  "gh.local.existing": "O workspace {name} j\xE1 est\xE1 na branch deste PR; ele abre l\xE1.",
  "gh.local.forkPush": "PR de um fork: os pushes v\xE3o para a branch do fork do autor (ele permite edi\xE7\xF5es de mantenedores).",
  "gh.local.forkNoPush": "PR de um fork e o autor n\xE3o permite edi\xE7\xF5es de mantenedores: seus pushes n\xE3o chegar\xE3o ao PR.",
  "ask.changeTitle": "Aplicar estas altera\xE7\xF5es ao PR?",
  "ask.changeAwaiting": "Aguardando sua aprova\xE7\xE3o",
  "ask.changeNew": "Criar uma \xE1rvore de trabalho para {agent}",
  "ask.changePush": "Criar um commit e envi\xE1-lo para {branch} em {repo}",
  "ask.changeCommit": "Criar um commit local",
  "ask.changeApprovePush": "Aprovar e enviar",
  "ask.changeApprove": "Aprovar e iniciar as altera\xE7\xF5es",
  "ask.changeSending": "Enviando a solicita\xE7\xE3o para {agent}\u2026",
  "ask.changeWorking": "Trabalhando na solicita\xE7\xE3o",
  "ask.changeCancelled": "Solicita\xE7\xE3o de altera\xE7\xE3o cancelada",
  "ask.changeHead": "O PR mudou. Atualize a revis\xE3o e pergunte novamente.",
  "ask.changeDone.fetch": "Commit mais recente do PR obtido",
  "ask.changeDone.create": "Espa\xE7o de trabalho criado",
  "ask.changeDone.checkout": "Branch do PR ativa",
  "ask.changeDone.send": "Solicita\xE7\xE3o enviada",
  "ask.changeLocalOnly": "A permiss\xE3o de envio est\xE1 pendente. As altera\xE7\xF5es ficam no ambiente local.",
  "ask.changeExisting": "Uma nova sess\xE3o do {agent} trabalha no espa\xE7o de trabalho {name}",
  "ask.changeBusy": "{agent} est\xE1 trabalhando neste espa\xE7o de trabalho. Voc\xEA poder\xE1 aprovar quando terminar.",
  "ask.changeBehind": "O espa\xE7o de trabalho {workspace} est\xE1 atr\xE1s do PR. Atualize-o com o commit mais recente do PR e tente novamente.",
  "ask.changeAhead": "O push tamb\xE9m inclui os commits locais deste espa\xE7o de trabalho ({n}):",
  "ask.changeDirty": "Este espa\xE7o de trabalho tem altera\xE7\xF5es sem commit. O agente \xE9 instru\xEDdo a n\xE3o inclu\xED-las.",
  "ask.changeExpired": "Esta proposta n\xE3o pode mais ser aprovada. Pergunte novamente.",
  "ask.changeAgain": "Algo mudou antes da aprova\xE7\xE3o e nada foi enviado. Confira a solicita\xE7\xE3o abaixo e aprove novamente.",
  "ask.changeNotSaved": "N\xE3o foi poss\xEDvel salvar. Nada foi enviado ao agente. Tente novamente.",
  "gh.local.step.fetch": "Buscando o head do PR\u2026",
  "gh.local.step.create": "Criando o workspace (o setup roda)\u2026",
  "gh.local.step.checkout": "Fazendo checkout da branch do PR\u2026",
  "gh.local.step.open": "Abrindo a revis\xE3o\u2026",
  "gh.local.done": "Revis\xE3o aberta no worktree local.",
  "gh.local.lost": "O novo workspace n\xE3o foi encontrado.",
  "gh.local.looking": "Procurando o PR\u2026",
  "gh.openUrlAria": "URL do pull request",
  "gh.opening": "Lendo o PR do GitHub\u2026",
  "gh.opened": "Aberto numa nova aba.",
  "tabs.aria": "Lista",
  "behavior.title": "Comportamento alterado",
  "behavior.ask": "Pergunte ao agente sobre esta mudan\xE7a",
  "tabs.findings": "Apontamentos {n}",
  "tabs.files": "Arquivos {n}",
  "tabs.conversation": "Conversa {n}",
  "order.title": "Ordem de revis\xE3o",
  "order.collapse": "Recolher mapa",
  "order.expand": "Expandir mapa",
  "order.current": "Atual",
  "order.viewed": "Visto",
  "order.more": "Mais {n}",
  "order.startTitle": "Por onde come\xE7ar",
  "order.intro": "Abra o mapa para ver as rela\xE7\xF5es entre os arquivos alterados.",
  "order.show": "Ver o mapa",
  "order.start": "Come\xE7ar pelo primeiro arquivo",
  "order.later": "Mais tarde",
  "order.first": "Ver primeiro",
  "order.types": "Tipos e API",
  "order.typesReason": "Revise os contratos que definem a mudan\xE7a.",
  "order.core": "L\xF3gica principal",
  "order.coreReason": "Veja como o comportamento muda.",
  "order.callers": "C\xF3digo que usa a mudan\xE7a",
  "order.callersReason": "Veja onde o novo comportamento \xE9 usado.",
  "order.tests": "Testes",
  "order.testsReason": "Confira quais casos a mudan\xE7a cobre.",
  "order.skim": "Revis\xE3o r\xE1pida",
  "order.skimReason": "Passe pelos arquivos gerados, arquivos de bloqueio, mocks, stories, imagens, renomea\xE7\xF5es e mudan\xE7as de importa\xE7\xE3o.",
  "files.viewedAria": "Visto no GitHub: {path} ({key.viewed})",
  "files.threads": "{n, plural, one {# thread aberta} other {# threads abertas}}",
  "agent.choose": "Escolher agente e modelo",
  "agent.openChoice": "Abrir {agent}",
  "agent.opening": "Abrindo {agent}\u2026",
  "agent.searchChoice": "Buscar agentes e modelos",
  "agent.modelDefault": "Padr\xE3o",
  "agent.effort": "Esfor\xE7o",
  "agent.loadingList": "Carregando agentes\u2026",
  "agent.loadingModels": "Carregando modelos\u2026",
  "agent.modelsMissing": "N\xE3o foi poss\xEDvel ler os modelos deste agente.",
  "agent.listMissing": "N\xE3o foi poss\xEDvel ler a lista de agentes instalados.",
  "agent.choiceNext": "Vale para o pr\xF3ximo agente novo.",
  "agent.toolsSettings": "Ative o Verdict para este agente em Configura\xE7\xF5es \u2192 Servidores MCP do Orca. Caso contr\xE1rio, as respostas ficam no terminal.",
  "agent.toolsTerminal": "As respostas ficam no terminal.",
  "agent.noChoiceMatches": "Nenhum agente ou modelo encontrado.",
  "agent.choiceUnavailable": "{agent} n\xE3o p\xF4de ser aberto. Escolha um agente instalado.{detail}",
  "agent.openFailed": "{agent} n\xE3o p\xF4de ser aberto: {error}",
  "agent.defaultUnknown": "N\xE3o foi poss\xEDvel ler qual agente o Orca abre por padr\xE3o ({reason}), ent\xE3o nada foi aberto. Tente de novo ou escolha um agente no cabe\xE7alho da revis\xE3o ou nas configura\xE7\xF5es do Verdict.",
  "agent.modelUnavailable": "{agent} n\xE3o conseguiu usar {model}. Escolha outro modelo.",
  "agent.launchUnconfirmed": "{agent} pode n\xE3o ter sido aberto. Verifique o terminal antes de tentar novamente.",
  "agent.open": "Abrir agente",
  "agent.openTitle": "Inicia uma sess\xE3o de agente em {workspace} para esta revis\xE3o (ou foca a que j\xE1 roda l\xE1). As perguntas v\xE3o para ela.",
  "agent.chip": "{agent} \xB7 {state}",
  "agent.chipTitle": "A sess\xE3o de agente de {workspace} que recebe suas perguntas. Pressione para ver o terminal dela.",
  "agent.state.working": "trabalhando",
  "agent.state.blocked": "precisa de voc\xEA",
  "agent.state.waiting": "precisa de voc\xEA",
  "agent.state.done": "pronta",
  "agent.noWorkspace": "{remote, select, none {Nenhum espa\xE7o de trabalho do Orca tem este PR de {repo}. Adicione um (ou abra a pasta dele) para perguntar a um agente sobre este PR.} other {{repo} s\xF3 est\xE1 em {remote}, um espa\xE7o de trabalho remoto (SSH). O Verdict executa agentes e git s\xF3 nesta m\xE1quina: adicione um espa\xE7o de trabalho local de {repo} para perguntar a um agente sobre este PR.}}",
  "agent.blocked": "{agent} precisa da sua resposta",
  "agent.blockedHow": "Ele est\xE1 esperando uma resposta no terminal. Clique em Verdict na barra de status para ir at\xE9 l\xE1.",
  "agent.blockedAsk": "{agent} est\xE1 esperando uma resposta no terminal, ent\xE3o nada foi enviado. O terminal dele j\xE1 est\xE1 aberto: responda e pergunte de novo.",
  "agent.stopped": "{agent} parou sem escrever a revis\xE3o",
  "agent.exited": "{agent} saiu sem escrever a revis\xE3o",
  "agent.timeout": "Nenhuma revis\xE3o de {agent} ap\xF3s 30 minutos",
  "agent.stoppedHow": "{tail, select, none {Clique em Verdict na barra de status para abrir o terminal dele e ver o motivo; depois pe\xE7a de novo.} other {\xDAltimas linhas: \u201C{tail}\u201D. Clique em Verdict na barra de status para abrir o terminal dele; depois pe\xE7a de novo.}}",
  "agent.gaveUp": "{what}. {how}",
  "agent.questionNoSession": "A sess\xE3o do agente est\xE1 indispon\xEDvel. Abra ou inicie um agente no cabe\xE7alho da revis\xE3o e pergunte novamente.",
  "agent.notKept": "O Verdict n\xE3o conseguiu guardar esta pergunta enquanto o Orca mostra o agente, ent\xE3o ela n\xE3o foi enviada. Selecione menos linhas ou feche alguns cart\xF5es de pergunta e pergunte de novo.",
  "agent.notShown": "O Orca n\xE3o mostrou {workspace}, onde o agente est\xE1, ent\xE3o a pergunta n\xE3o foi enviada. Pergunte de novo.",
  "agent.askUnknown": "O Verdict perdeu o rastro desta pergunta, e o agente talvez j\xE1 a tenha. Veja o terminal dele antes de perguntar de novo.",
  "agent.findingGone": "Este apontamento n\xE3o est\xE1 mais no arquivo de revis\xE3o, ent\xE3o a pergunta n\xE3o foi enviada. Reabra a revis\xE3o e pergunte de novo.",
  "statusbar.more": "{text} \xB7 mais {n}",
  "skills.fail.lastLines": "\xDAltimas linhas: \u201C{tail}\u201D.",
  "skills.refreshing": "Atualizando\u2026",
  "skills.opensAgent": "Executa em uma nova sess\xE3o de agente",
  "skills.typed": "/ digitada",
  "skills.typedTitle": "Executa como se voc\xEA digitasse /nome na sess\xE3o (o agente n\xE3o pode inici\xE1-la)",
  "skills.fail.gone": "O terminal do agente foi fechado",
  "skills.fail.notStarted": "O agente n\xE3o come\xE7ou em um minuto",
  "skills.fail.noDone": "O agente terminou sem review_skill_done: confira o terminal (uma habilidade pode se recusar a rodar, por exemplo com altera\xE7\xF5es n\xE3o confirmadas)",
  "skills.fail.timeout": "Sem resultado em duas horas",
  "skills.fail.lost": "O Verdict perdeu o registro do que enviou nesta execu\xE7\xE3o: execute de novo",
  "skills.button": "Habilidades de revis\xE3o",
  "skills.title": "Executar nesta revis\xE3o habilidades de revis\xE3o da sess\xE3o do agente",
  "skills.aria": "Habilidades de revis\xE3o",
  "skills.loading": "Obtendo a lista\u2026",
  "skills.refresh": "Atualizar",
  "skills.empty": "Esta sess\xE3o n\xE3o informou habilidades de revis\xE3o",
  "skills.run": "Executar ({n})",
  "skills.importing": "Importando os resultados de {name}",
  "skills.importFailed": "Falha na importa\xE7\xE3o: {reason}",
  "skills.waitFocus": "Continua quando voc\xEA abrir o espa\xE7o de trabalho {workspace}",
  "skills.running": "As habilidades ainda est\xE3o em execu\xE7\xE3o",
  "skills.otherReview": "A aba mostra agora outra revis\xE3o ou outro arquivo, ent\xE3o as habilidades n\xE3o foram enviadas",
  "skills.mcpHelp": "Se {server} estiver ausente, ative-o para este agente e espa\xE7o nos ajustes de servidores MCP do Orca. Abra um novo terminal aqui, confira /mcp no Claude Code e clique em Atualizar.",
  "skills.noSession": "Nenhuma sess\xE3o de agente aberta. Abra o agente primeiro e ele enviar\xE1 a lista de habilidades.",
  "skills.sent": "{name} enviado para {agent}",
  "skills.noReviewMd": "Ainda n\xE3o h\xE1 REVIEW.md",
  "skills.noReviewMdWhy": "Ele diz o que ler primeiro e o que basta passar os olhos. Um agente l\xEA o reposit\xF3rio, os PRs anteriores e as suas pr\xF3prias revis\xF5es em um novo worktree e escreve um rascunho. Isso usa os tokens do seu agente.",
  "skills.draftReviewMd": "Rascunhar REVIEW.md",
  "skills.addTitle": "Adicionar ao REVIEW.md",
  "skills.addWhy": "Em um novo worktree, um agente l\xEA as suas revis\xF5es no GitHub e no Verdict e sugere uma frase para cada apontamento que voc\xEA fez em pelo menos tr\xEAs PRs, se encontrar algum. Isso usa os tokens do seu agente.",
  "skills.addReviewMd": "Sugerir adi\xE7\xF5es a partir das minhas revis\xF5es",
  "skills.addNone": "O agente parou sem sugerir adi\xE7\xF5es",
  "skills.addNoFile": "O branch padr\xE3o do reposit\xF3rio n\xE3o tem REVIEW.md, ent\xE3o nenhum agente foi iniciado.",
  "skills.draftAway": "N\xE3o sugerir mais um REVIEW.md neste reposit\xF3rio",
  "skills.draftStarted": "Um agente est\xE1 trabalhando no REVIEW.md no novo worktree {workspace}",
  "skills.draftLeft": "{error} O worktree {workspace} criado para o rascunho continua l\xE1.",
  "skills.draftStarting": "O agente ainda pode estar iniciando. Verifique o terminal dele ou tente de novo em um minuto.",
  "skills.draftExists": "O branch padr\xE3o do reposit\xF3rio j\xE1 tem um REVIEW.md, ent\xE3o nenhum agente foi iniciado.",
  "skills.draftNoProject": "O Orca n\xE3o tem um projeto local deste reposit\xF3rio, ent\xE3o n\xE3o h\xE1 onde rascunhar.",
  "skills.draftWriting": "Um agente est\xE1 trabalhando no REVIEW.md",
  "skills.draftReady": "A proposta para o REVIEW.md est\xE1 pronta",
  "skills.viewDraft": "Ver proposta",
  "skills.draftStopped": "O agente parou sem escrever o REVIEW.md",
  "skills.draftGone": "O rascunho n\xE3o est\xE1 mais l\xE1.",
  "skills.cancel": "Cancelar o restante",
  "skills.chipsAria": "Execu\xE7\xF5es de habilidades",
  "skills.chipTitle": "{name} \xB7 {status} \xB7 clique para ver s\xF3 seus achados",
  "skills.status.queued": "Na fila",
  "skills.status.running": "Em execu\xE7\xE3o",
  "skills.status.done": "Conclu\xEDdo",
  "skills.status.none": "Sem achados",
  "skills.status.failed": "Falhou",
  "skills.status.cancelled": "Cancelado",
  "git.noPath": "{path} n\xE3o est\xE1 em {ref}",
  "git.notFile": "N\xE3o foi poss\xEDvel ler {path} como arquivo",
  "agent.ask": "Perguntar",
  "agent.askTitle": "Perguntar \xE0 sess\xE3o de agente sobre esta thread",
  "agent.askPlaceholder": "Sua pergunta (a thread e o c\xF3digo v\xE3o junto)",
  "agent.askHint": "Vai para {agent}; a resposta sai no terminal dele.",
  "agent.askHintNone": "Inicia um agente no espa\xE7o de trabalho deste PR, ou usa o que j\xE1 roda l\xE1.",
  "agent.send": "Enviar",
  "agent.sentCard": "Enviado para {agent}. A resposta chega na thread deste apontamento.",
  "agent.sentTerminal": "Enviado para {agent}. A resposta sai no terminal dele: pressione o bot\xE3o do agente para ler.",
  "ask.waitingReply": "Aguardando resposta",
  "ask.waiting": "O agente est\xE1 respondendo\u2026 ",
  "ask.late": "Ainda n\xE3o chegou resposta aqui. Se a sess\xE3o n\xE3o tiver as ferramentas MCP do Verdict, a resposta est\xE1 no terminal dela.",
  "ask.lateRestart": "Ainda n\xE3o chegou resposta aqui. Esta sess\xE3o pode ter come\xE7ado antes de o Verdict ter a ferramenta que responde aqui (review_reply): ent\xE3o a resposta est\xE1 no terminal, e uma sess\xE3o reiniciada responde aqui.",
  "ask.aboutThread": "Pergunta sobre esta thread",
  "ask.toSession": "Ver na sess\xE3o",
  "ask.more": "Fa\xE7a outra pergunta (esta conversa vai junto)",
  "ask.followUp": "Continuar perguntando",
  "ask.cardAria": "Pergunta sobre as linhas selecionadas",
  "agent.explainFinding": "Explique este apontamento.",
  "prs.title": "Pull requests",
  "prs.requested": "Revis\xE3o pedida",
  "prs.requestedHint": "PRs que aguardam a sua revis\xE3o ou a da sua equipe",
  "prs.mine": "Meus PRs",
  "prs.mineHint": "PRs que voc\xEA abriu",
  "prs.unapproved": "Ainda n\xE3o aprovados",
  "prs.unapprovedHint": "PRs de outras pessoas, nem rascunhos nem aprovados",
  "prs.wip": "Ocultar PRs em curso",
  "prs.wipHint": "Oculta PRs com etiquetas {labels}",
  "prs.filters": "Filtros",
  "prs.filterOn": "Ativado",
  "prs.filterOff": "Desativado",
  "prs.showAny": "PRs a mostrar \xB7 v\xE1rios filtros se somam",
  "prs.showNone": "PRs a mostrar \xB7 nenhum filtro ativo: todos os abertos",
  "prs.narrow": "Refinar",
  "prs.keep": "Colocar {name} acima da lista",
  "prs.unkeep": "Tirar {name} de cima da lista",
  "prs.edit": "Editar {name}",
  "prs.editing": "Editar \u201C{name}\u201D",
  "prs.name": "Nome",
  "prs.description": "Descri\xE7\xE3o (aparece ao passar o mouse)",
  "prs.condition": "O que ele verifica de fato",
  "prs.deleteFilter": "Excluir filtro",
  "prs.deleted": "\u201C{name}\u201D exclu\xEDdo",
  "prs.noFilters": "N\xE3o h\xE1 mais filtros, ent\xE3o todos os PRs abertos aparecem",
  "prs.condRequested": "Sua revis\xE3o ou a da sua equipe foi solicitada",
  "prs.condNotRequested": "Nem a sua revis\xE3o nem a da sua equipe foi solicitada",
  "prs.condMine": "Voc\xEA abriu",
  "prs.condOthers": "Outra pessoa abriu",
  "prs.condDraft": "\xC9 um rascunho",
  "prs.condNoDraft": "N\xE3o \xE9 um rascunho",
  "prs.condReview": "O estado da revis\xE3o \xE9 um destes: {states}",
  "prs.condNoReview": "O estado da revis\xE3o n\xE3o \xE9 nenhum destes: {states}",
  "prs.condNone": "Sem revis\xE3o",
  "prs.condLabel": "Tem alguma destas etiquetas: {labels}",
  "prs.condNoLabel": "N\xE3o tem nenhuma destas etiquetas: {labels}",
  "prs.ask": "Escreva o que adicionar, mudar ou remover",
  "prs.askShort": "O que mudar?",
  "prs.asking": "Mudando os filtros\u2026",
  "prs.askUnusable": "N\xE3o foi poss\xEDvel usar a resposta do agente, ent\xE3o nada mudou. Tente com outras palavras.",
  "prs.askUnknown": "O GitHub n\xE3o conhece esta conta, ent\xE3o nada mudou: {people}",
  "prs.askStale": "Os filtros mudaram nesse meio-tempo, ent\xE3o nada foi feito. Envie de novo.",
  "prs.askNothing": "N\xE3o era preciso mudar nada: os filtros j\xE1 fazem isso.",
  "prs.checkNames": "Confira a grafia, pois o GitHub n\xE3o avisa se uma etiqueta ou branch n\xE3o existe: {names}",
  "prs.added": "\u201C{name}\u201D adicionado, ativado e acima da lista. {description}",
  "prs.addedOnly": "\u201C{name}\u201D adicionado. {description}",
  "prs.renamed": "\u201C{old}\u201D agora se chama \u201C{name}\u201D",
  "prs.changed": "\u201C{name}\u201D alterado. {description}",
  "prs.turnedOn": "\u201C{name}\u201D ativado",
  "prs.turnedOff": "\u201C{name}\u201D desativado",
  "prs.nowKept": "\u201C{name}\u201D agora est\xE1 acima da lista",
  "prs.nowUnkept": "\u201C{name}\u201D n\xE3o est\xE1 mais acima da lista",
  "prs.reordered": "Ordem alterada",
  "prs.left": "PRs restantes: {count}",
  "prs.me": "voc\xEA",
  "prs.condNot": "N\xE3o se aplica: {condition}",
  "prs.condAskedOf": "A revis\xE3o de uma destas pessoas foi solicitada: {people}",
  "prs.condBy": "Aberto por uma destas pessoas: {people}",
  "prs.condReviewedBy": "Revisado por uma destas pessoas: {people}",
  "prs.condCommenter": "Comentado por uma destas pessoas: {people}",
  "prs.condMentions": "Menciona uma destas pessoas: {people}",
  "prs.condAssignee": "Atribu\xEDdo a uma destas pessoas: {people}",
  "prs.condPending": "Verifica\xE7\xF5es n\xE3o conclu\xEDdas, ou nenhuma",
  "prs.condTitle": "O t\xEDtulo tem um destes textos: {words}",
  "prs.condBase": "Faz merge em uma destas branches: {branches}",
  "prs.condCommentsMin": "M\xEDnimo de coment\xE1rios: {count}",
  "prs.condCommentsMax": "M\xE1ximo de coment\xE1rios: {count}",
  "prs.condOpenedBefore": "Aberto h\xE1 mais de {time}",
  "prs.condOpenedWithin": "Aberto h\xE1 menos de {time}",
  "prs.condUpdatedBefore": "\xDAltima atualiza\xE7\xE3o h\xE1 mais de {time}",
  "prs.condUpdatedWithin": "Atualizado h\xE1 menos de {time}",
  "prs.noneLeft": "Nenhum PR corresponde aos filtros ativados",
  "prs.refresh": "Atualizar",
  "prs.search": "T\xEDtulo, n\xFAmero, autor, projeto",
  "prs.refreshFailed": "A atualiza\xE7\xE3o falhou. A lista anterior continua vis\xEDvel.",
  "prs.loading": "Lendo pull requests\u2026",
  "prs.open": "Aberta",
  "prs.required": "Revis\xE3o necess\xE1ria",
  "prs.approved": "Aprovada",
  "prs.passed": "Verifica\xE7\xF5es aprovadas",
  "prs.running": "Verifica\xE7\xF5es em andamento",
  "prs.comments": "Coment\xE1rios",
  "prs.openedByAt": "aberta {time} por {author}",
  "prs.openedAt": "aberta {time}",
  "prs.openedBy": "aberta por {author}",
  "prs.updatedAt": "atualizada {time}",
  "prs.failed": "Verifica\xE7\xF5es falharam",
  "prs.changes": "Altera\xE7\xF5es solicitadas",
  "prs.commits": "Novos commits",
  "prs.draft": "Rascunho",
  "prs.opening": "Abrindo\u2026",
  "prs.openFailed": "N\xE3o foi poss\xEDvel abrir a revis\xE3o",
  "prs.more": "Carregar mais",
  "prs.partial": "N\xE3o foi poss\xEDvel ler alguns projetos",
  "prs.noMatch": "Nenhum pull request correspondente",
  "prs.noAll": "Nenhum pull request aberto",
  "prs.hideRepo": "Ocultar {repo} da barra lateral",
  "prs.show": "Mostrar",
  "prs.showRepo": "Mostrar {repo} na barra lateral",
  "prs.hiddenRepos": "Reposit\xF3rios ocultos ({count})",
  "prs.allHidden": "Todos os reposit\xF3rios est\xE3o ocultos",
  "prs.allHiddenHint": "Mostre um em Reposit\xF3rios ocultos abaixo.",
  "prs.unreadable": "Verifique o acesso ao projeto e atualize.",
  "prs.workspace": "Nenhum workspace principal dispon\xEDvel para este projeto.",
  "prs.account": "A conta do GitHub mudou. Atualize a lista.",
  "prs.previous": "Anterior",
  "prs.next": "Pr\xF3ximo",
  "prs.truncated": "O Orca retornou apenas parte da lista de projetos.",
  "prs.searchLimit": "Aqui, o GitHub retorna apenas os 1.000 pull requests atualizados mais recentemente de cada projeto."
};

// src/i18n/zh.ts
import { REVIEW_EXT as REVIEW_EXT7, MCP_NAME as MCP_NAME4 } from "../src/build.mjs";
var zh = {
  "toast.accepted": "{n, plural, =1 {\u5DF2\u63A5\u53D7} other {\u5DF2\u63A5\u53D7 # \u6761}} \xB7 \u6309 {key.undo} \u64A4\u9500",
  "toast.dismissed": "{n, plural, =1 {\u5DF2\u9A73\u56DE} other {\u5DF2\u9A73\u56DE # \u6761}}\uFF08{reason}\uFF09 \xB7 \u6309 {key.undo} \u64A4\u9500",
  "toast.pressAgain": "\u5BA1\u67E5\u5DF2\u66F4\u6539\u3002\u8BF7\u518D\u6309\u4E00\u6B21\u3002",
  "toast.backToFinding": "\u5DF2\u56DE\u5230\u8BE5\u95EE\u9898\u3002{again, select, true {\u8BF7\u518D\u6309\u4E00\u6B21\u3002} other {}}",
  "toast.otherReview": "\u6B64\u6587\u4EF6\u5DF2\u6362\u6210\u53E6\u4E00\u4EFD\u8BC4\u5BA1\u3002\u4E4B\u524D\u90A3\u4EFD\u8BC4\u5BA1\u4E2D\u672A\u4FDD\u5B58\u7684\u66F4\u6539\u6CA1\u6709\u5E26\u8FC7\u6765\u3002",
  "toast.undone": "\u5DF2\u64A4\u9500",
  "toast.undoStale": "\u672A\u64A4\u9500\uFF1A\u6B64\u540E\u5DF2\u91CD\u65B0\u51B3\u5B9A\uFF0C\u6216\u667A\u80FD\u4F53\u5DF2\u7B54\u590D",
  "error.openFile": "\u65E0\u6CD5\u6253\u5F00\u6587\u4EF6\uFF1A{error}",
  "error.outsideWorkspace": "{path} \u5728\u5DE5\u4F5C\u533A {workspace} \u4E4B\u5916",
  "error.openTerminal": "\u65E0\u6CD5\u6253\u5F00\u7EC8\u7AEF\uFF1A{error}",
  "error.diff": "\u65E0\u6CD5\u52A0\u8F7D\u53D8\u66F4\uFF1A{error}",
  "error.diffMoved": "\u8FD9\u4E9B\u6587\u4EF6\u7684\u95EE\u9898\u6240\u5728\u7684\u884C\u5DF2\u4E0D\u5728\u5DEE\u5F02\u4E2D\uFF08\u5206\u652F\u5DF2\u53D8\u52A8\uFF09\uFF1A{files}",
  "error.tooBig": "\u52A0\u4E0A\u95EE\u9898\u3001\u5907\u6CE8\u548C\u6253\u5F00\u7684\u8F93\u5165\u6846\u6240\u5728\u7684\u884C\uFF0C\u8D85\u8FC7\u4E00\u4E2A\u8BC4\u5BA1\u6587\u4EF6\u7684\u4E0A\u9650\uFF088 MiB\uFF09\u3002\u8BC4\u5BA1\u4FDD\u6301\u4E0D\u53D8\u3002",
  "error.linesTooBig": "\u8BC4\u5BA1\u6587\u4EF6\u4E0A\u9650\u4E3A 8 MiB\uFF0C\u56E0\u6B64\u672A\u5305\u542B\u8FD9\u4E9B\u6587\u4EF6\u7684\u884C\uFF1A{files}",
  "error.mergeTooBig": "\u6B64\u6587\u4EF6\u5728\u6807\u7B7E\u9875\u4E4B\u5916\u88AB\u4FEE\u6539\uFF0C\u4F46\u4E0E\u672C\u6807\u7B7E\u9875\u7684\u8BC4\u5BA1\u5408\u5E76\u540E\u8D85\u8FC7\u4E00\u4E2A\u8BC4\u5BA1\u6587\u4EF6\u7684\u4E0A\u9650\uFF088 MiB\uFF09\u3002\u6807\u7B7E\u9875\u4FDD\u7559\u539F\u6765\u7684\u8BC4\u5BA1\uFF1B\u4FDD\u5B58\u4F1A\u8986\u76D6\u90A3\u6B21\u4FEE\u6539\u3002",
  "error.host.timeout": "Verdict \u7684 worker \u6CA1\u6709\u53CA\u65F6\u54CD\u5E94\u3002\u5B83\u53EF\u80FD\u4ECD\u4F1A\u5B8C\u6210\uFF1B\u5982\u679C\u6CA1\u6709\u53D8\u5316\uFF0C\u8BF7\u91CD\u8BD5\u3002",
  "error.host.consent": "Verdict \u5DF2\u5173\u95ED\uFF0C\u6216\u6B64\u7248\u672C\u5C1A\u672A\u6279\u51C6\u3002\u8BF7\u5728 \u8BBE\u7F6E \u2192 \u63D2\u4EF6 \u4E2D\u6279\u51C6\u540E\u91CD\u8BD5\u3002",
  "error.noSource": "\u8BC4\u5BA1\u4E2D\u65E2\u6CA1\u6709\u4ED3\u5E93\u4FE1\u606F\uFF0C\u4E5F\u6CA1\u6709\u6587\u4EF6\u5185\u5BB9",
  "error.cantShow": "\u65E0\u6CD5\u663E\u793A\u6B64\u8BC4\u5BA1\u6587\u4EF6",
  "error.fixInSource": "\u5728\u6E90\u7801\u89C6\u56FE\u4E2D\u4FEE\u6B63\u540E\u4F1A\u7ACB\u5373\u91CD\u65B0\u663E\u793A\u3002",
  "handoff.sending": "\u6B63\u5728\u4EA4\u7ED9\u667A\u80FD\u4F53",
  "handoff.path.live": "\u5DF2\u4EA4\u7ED9\u6253\u5F00\u7684\u4F1A\u8BDD",
  "handoff.path.resume": "\u5DF2\u91CD\u65B0\u6253\u5F00\u4E4B\u524D\u7684\u4F1A\u8BDD\u5E76\u4EA4\u4ED8",
  "handoff.path.launch": "\u5DF2\u542F\u52A8\u65B0\u7684\u667A\u80FD\u4F53\u5E76\u4EA4\u4ED8",
  "handoff.queued": "\u5DF2\u4EA4\u7ED9\u6B63\u5728\u5DE5\u4F5C\u7684\u667A\u80FD\u4F53 \xB7 \u5B83\u5B8C\u6210\u5F53\u524D\u5DE5\u4F5C\u540E\u4F1A\u8BFB\u53D6",
  "handoff.where": "{path} \xB7 {workspace} \u7EC8\u7AEF",
  "handoff.session": "\u4F1A\u8BDD {id}",
  "handoff.showTerminal": "\u663E\u793A\u7EC8\u7AEF",
  "handoff.noSave": "\u5DF2\u4EA4\u4ED8 \xB7 \u65E0\u9700\u4FDD\u5B58",
  "handoff.unrecorded": "\u672A\u80FD\u4E3A\u4E0B\u6B21\u5BA1\u67E5\u8BB0\u5F55\u4F60\u7684\u51B3\u5B9A\uFF0C\u56E0\u6B64\u5728\u8FD9\u91CC\u9A73\u56DE\u7684\u610F\u89C1\u53EF\u80FD\u4F1A\u5728\u4E0B\u6B21\u5BA1\u67E5\u4E2D\u518D\u6B21\u51FA\u73B0\u3002",
  "handoff.failed": "{error, select, none {\u65E0\u6CD5\u4EA4\u7ED9\u667A\u80FD\u4F53\u3002} other {\u65E0\u6CD5\u4EA4\u7ED9\u667A\u80FD\u4F53\uFF1A{error}\u3002}}\u5982\u9700\u624B\u52A8\u4EA4\u4ED8\uFF0C\u8BF7\u544A\u8BC9\u6B64\u5DE5\u4F5C\u533A\u7684\u667A\u80FD\u4F53\uFF1A\u201C\u7528 review_get_decisions \u8BFB\u53D6\u5224\u65AD\uFF0C\u53EA\u4FEE\u590D\u5DF2\u63A5\u53D7\u7684\u610F\u89C1\u3002\u201D",
  "handoff.retryInWorkspace": "\u8BF7\u6253\u5F00\u8BC4\u5BA1\u5DE5\u4F5C\u533A\u540E\u518D\u6309\u4E00\u6B21\u3002",
  "handoff.notFocused": "\u8BC4\u5BA1\u5DE5\u4F5C\u533A\uFF08{workspace}\uFF09\u672A\u6253\u5F00\uFF0C\u65E0\u6CD5\u4EA4\u7ED9\u4E4B\u524D\u7684\u4F1A\u8BDD\u3002\u8BF7\u6253\u5F00\u8BC4\u5BA1\u5DE5\u4F5C\u533A\u540E\u518D\u6309\u4E00\u6B21\u3002",
  "handoff.otherReview": "\u6587\u4EF6\u4E2D\u73B0\u5728\u662F\u53E6\u4E00\u4EFD\u8BC4\u5BA1\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u6216\u5199\u5165\u4EFB\u4F55\u5185\u5BB9\u3002\u60A8\u53D1\u9001\u7684\u5224\u65AD\u5C5E\u4E8E\u4E4B\u524D\u7684\u8BC4\u5BA1\u3002",
  "handoff.unreadable": "\u53D1\u9001\u524D\u672A\u80FD\u8BFB\u53D6\u5BA1\u67E5\u6587\u4EF6\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u4EFB\u4F55\u5185\u5BB9",
  "handoff.notSubmitted": "\u65E0\u6CD5\u628A\u5224\u65AD\u5199\u5165\u8BC4\u5BA1\u6587\u4EF6{detail, select, undefined {} other { \u2014 {detail}}}",
  "handoff.notTyped": "Orca \u6CA1\u6709\u63A5\u53D7\u53D1\u5F80\u4EE3\u7406\u7EC8\u7AEF\u7684\u8F93\u5165",
  "handoff.agentBusy": "\u64B0\u5199\u8BC4\u5BA1\u7684\u667A\u80FD\u4F53\u6B63\u5728\u7EC8\u7AEF\u4E2D\u7B49\u5F85\u56DE\u7B54\uFF0C\u672A\u80FD\u4EA4\u4ED8",
  "handoff.agentBusyWait": "\u64B0\u5199\u8BC4\u5BA1\u7684\u667A\u80FD\u4F53\u6B63\u5728\u7EC8\u7AEF\u4E2D\u7B49\u5F85\u56DE\u7B54\u3002\u56DE\u7B54\u540E\u4F1A\u4EA4\u4ED8",
  "handoff.noFile": `\u5728\u6253\u5F00\u7684\u5DE5\u4F5C\u533A\u4E2D\u627E\u4E0D\u5230\u6807\u9898\u548C\u610F\u89C1\u4E0E\u6B64\u8BC4\u5BA1\u76F8\u540C\u7684 ${REVIEW_EXT7} \u6587\u4EF6`,
  "handoff.choose": "\u6B64\u8BC4\u5BA1\u5728 {n} \u4E2A\u6587\u4EF6\u4E2D\u3002\u8BF7\u9009\u62E9\u6B64\u6807\u7B7E\u9875\u6253\u5F00\u7684\u90A3\u4E2A\uFF1BVerdict \u53EA\u8BFB\u5199\u8BE5\u6587\u4EF6",
  "handoff.olderTab": "\u6B64\u6807\u7B7E\u9875\u6765\u81EA\u65E7\u7248 Verdict\uFF0C\u65E0\u6CD5\u533A\u5206\u5176\u8BF7\u6C42\u4E0E\u65B0\u7684\u79FB\u4EA4\u3002\u8BF7\u91CD\u65B0\u52A0\u8F7D\u6807\u7B7E\u9875\uFF0C\u7136\u540E\u518D\u53D1\u9001\u6216\u91CD\u65B0\u8BF7\u6C42",
  "sync.changed": "\u78C1\u76D8\u4E0A\u7684\u8BC4\u5BA1\u5DF2\u66F4\u6539\u3002",
  "sync.reload": "\u4ECE\u78C1\u76D8\u91CD\u65B0\u52A0\u8F7D",
  "sync.backup": "\u6807\u7B7E\u9875\u5148\u524D\u7684\u5185\u5BB9\u5DF2\u4FDD\u5B58\u5728 {path}\u3002",
  "sync.readOnly": "Orca \u4EE5\u53EA\u8BFB\u65B9\u5F0F\u6253\u5F00\u4E86\u6B64\u8BC4\u5BA1\uFF0C\u56E0\u6B64\u672A\u4FDD\u5B58\u3002",
  "handoff.notThisFile": "\u78C1\u76D8\u4E0A\u7684\u8BC4\u5BA1\u6587\u4EF6\u4E0E\u6B64\u6807\u7B7E\u9875\u6253\u5F00\u7684\u5185\u5BB9\u4E0D\u4E00\u81F4\uFF1A\u5B83\u5DF2\u66F4\u6539\u6216\u79FB\u52A8\uFF08{files}\uFF09\u3002\u8BF7\u4FDD\u5B58\u6807\u7B7E\u9875\u6216\u7A0D\u5019\uFF0C\u7136\u540E\u91CD\u8BD5",
  "handoff.rebind": "\u6B64\u6807\u7B7E\u9875\u627E\u4E0D\u5230\u5B83\u7684\u8BC4\u5BA1\u6587\u4EF6\u4E86(Verdict \u5DF2\u91CD\u542F,\u6216\u6587\u4EF6\u88AB\u79FB\u52A8\u6216\u5220\u9664)\u3002\u6B63\u5728\u91CD\u65B0\u67E5\u627E,\u8BF7\u518D\u8BD5\u4E00\u6B21",
  "handoff.reopen": "\u6B64\u6807\u7B7E\u9875\u518D\u4E5F\u627E\u4E0D\u5230\u5B83\u6253\u5F00\u7684\u8BC4\u5BA1\u6587\u4EF6\u4E86({files})\u3002\u8BF7\u91CD\u65B0\u6253\u5F00\u8BC4\u5BA1\u6587\u4EF6",
  "handoff.duplicate": "\u8FD9\u4E9B\u5224\u65AD\u5DF2\u7ECF\u4EA4\u7ED9\u667A\u80FD\u4F53\u4E86",
  "handoff.unsure": "Orca \u5DF2\u505C\u6B62\u7B49\u5F85\uFF0C\u4F46\u4EA4\u63A5\u53EF\u80FD\u4ECD\u5728\u8FDB\u884C\u3002\u518D\u6B21\u53D1\u9001\u524D\u8BF7\u5148\u68C0\u67E5\uFF1B\u4E0D\u4F1A\u91CD\u590D\u53D1\u9001\u3002",
  "handoff.check": "\u68C0\u67E5",
  "handoff.stillGoing": "\u5224\u65AD\u5DF2\u5199\u5165\u5BA1\u67E5\u6587\u4EF6\uFF0C\u4EE3\u7406\u5C1A\u672A\u63A5\u6536\u3002\u63A5\u6536\u540E\u4F1A\u5728\u8FD9\u91CC\u663E\u793A\u3002",
  "handoff.notLanded": "\u6CA1\u6709\u5199\u5165\u5BA1\u67E5\u6587\u4EF6\u3002\u5224\u65AD\u4ECD\u5728\u6807\u7B7E\u9875\u4E2D\uFF1B\u8BF7\u91CD\u65B0\u53D1\u9001",
  "handoff.recalled": "\u4EA4\u4ED8\u65F6\u6807\u7B7E\u9875\u88AB\u5173\u95ED\u3002\u672A\u4FDD\u5B58\u7684\u5224\u65AD\u5DF2\u6062\u590D\uFF0C\u8BF7\u91CD\u65B0\u53D1\u9001\u3002",
  "handoff.nothingLeft": "\u4EE3\u7406\u6536\u5230\u4E4B\u524D\uFF0C\u8FD9\u6B21\u4EA4\u4ED8\u7684\u5224\u65AD\u5DF2\u5168\u90E8\u64A4\u9500\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u4EFB\u4F55\u5185\u5BB9\u3002",
  "handoff.notKept": "\u65E0\u6CD5\u4E3A\u8FD9\u6B21\u4EA4\u4ED8\u4FDD\u7559\u5224\u65AD\u7684\u526F\u672C\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u3002\u5224\u65AD\u4ECD\u5728\u6B64\u6807\u7B7E\u9875\u4E2D\uFF0C\u5C1A\u672A\u4FDD\u5B58\uFF1A\u8BF7\u5148\u4FDD\u5B58\u6807\u7B7E\u9875\uFF0C\u518D\u91CD\u65B0\u53D1\u9001\u3002",
  "handoff.unsentHint": "\u6765\u81EA\u4E00\u6B21\u672A\u5B8C\u6210\u7684\u4EA4\u4ED8\uFF0C\u65E0\u6CD5\u653E\u56DE\u8BC4\u5BA1\u4E2D\u3002\u8BF7\u590D\u5236\u9700\u8981\u7684\u5185\u5BB9\uFF0C\u7136\u540E\u4E22\u5F03\u3002",
  "handoff.sentChip": "\u5DF2\u53D1\u9001 \xB7 {agent} \u5904\u7406\u4E2D \xB7 {time}",
  "handoff.resend": "\u91CD\u65B0\u53D1\u9001 {n} \u5904\u66F4\u6539",
  "handoff.sent": "\u5DF2\u53D1\u9001",
  "handoff.again": "\u518D\u6B21\u8BF7\u6C42 {n} \u5904\u4FEE\u590D",
  "handoff.working": "{agent} \u4ECD\u5728\u5904\u7406\u3002\u7B49\u5B83\u505C\u4E0B\u540E\u518D\u8BF7\u6C42\u3002",
  "worker.noWorkspace": "\u5728 Orca \u4E2D\u627E\u4E0D\u5230\u8BC4\u5BA1\u7684\u5DE5\u4F5C\u533A",
  "worker.restarted": "Verdict \u7684\u540E\u53F0\u8FDB\u7A0B\u5DF2\u91CD\u542F\uFF0C\u6B64\u64CD\u4F5C\u5DF2\u4E2D\u65AD",
  "handoff.restarted": "\u4EA4\u63A5\u65F6 Verdict \u7684\u540E\u53F0\u8FDB\u7A0B\u91CD\u542F\u4E86\uFF0C\u4EE3\u7406\u53EF\u80FD\u5DF2\u7ECF\u6536\u5230\u3002\u518D\u6B21\u53D1\u9001\u524D\u8BF7\u5148\u68C0\u67E5\u3002",
  "handoff.unknown": "Verdict \u672A\u80FD\u786E\u8BA4\u4EA4\u63A5\u662F\u5426\u5B8C\u6210\uFF0C\u4EE3\u7406\u53EF\u80FD\u5DF2\u7ECF\u6536\u5230\u4F60\u7684\u51B3\u5B9A\u3002\u518D\u6B21\u53D1\u9001\u524D\u8BF7\u5148\u67E5\u770B\u5B83\u7684\u7EC8\u7AEF\u3002",
  "cli.notFound": "\u627E\u4E0D\u5230 {agent, select, codex {codex} other {claude}} CLI\uFF08{where}\uFF09",
  "cli.inCheckout": "{cli} \u4F4D\u4E8E\u6B64\u5DE5\u4F5C\u533A\u5185\uFF0C\u56E0\u6B64\u4E0D\u4F1A\u8FD0\u884C\uFF1A\u8BF7\u8BBE\u7F6E\u5DE5\u4F5C\u533A\u5916\u7684 CLI \u8DEF\u5F84",
  "cli.signedOut": "{agent, select, codex {codex} other {claude}} CLI \u672A\u767B\u5F55",
  "cli.error": "{agent, select, codex {codex} other {claude}} CLI \u9519\u8BEF\uFF1A{error}",
  "cli.codexOld": "\u89E3\u91CA\u548C\u68C0\u67E5\u9700\u8981 codex {min} \u6216\u66F4\u9AD8\u7248\u672C\uFF08\u5F53\u524D\uFF1A{version}\uFF09",
  "cli.mcpList": "\u65E0\u6CD5\u8BFB\u53D6 codex \u7684 MCP \u670D\u52A1\u5668\u5217\u8868\uFF0C\u56E0\u6B64\u672A\u542F\u52A8 codex\uFF1A{error}",
  "cli.mcpChanged": "\u5DF2\u505C\u6B62 codex\uFF1A\u542F\u52A8\u65F6\u5176 MCP \u670D\u52A1\u5668\u53D1\u751F\u53D8\u5316\uFF0C\u6216\u65E0\u6CD5\u518D\u6B21\u8BFB\u53D6",
  "cli.tempFile": "\u65E0\u6CD5\u5199\u5165\u4E34\u65F6\u6587\u4EF6\u5939\uFF1A{error}",
  "cli.failing": "{agent, select, codex {codex} other {claude}} CLI \u6301\u7EED\u51FA\u9519\uFF1A{error}",
  "aria.changes": "\u53D8\u66F4",
  "aria.walk": "\u5206\u6B65\u8BB2\u89E3",
  "list.expand": "\u5C55\u5F00\u610F\u89C1\u5217\u8868",
  "list.collapse": "\u6536\u8D77\u610F\u89C1\u5217\u8868",
  "finish": "\u5B8C\u6210\u8BC4\u5BA1",
  "progress.decided": "\u5DF2\u5224\u65AD {decided}/{total}",
  "progress.left": "{label} \u5269\u4F59 {n}",
  "header.status": "\u72B6\u6001\uFF1A{status}",
  "reviewStatus.submitted": "\u5DF2\u63D0\u4EA4",
  "reviewStatus.fixing": "\u4FEE\u590D\u4E2D",
  "reviewStatus.done": "\u5DF2\u5B8C\u6210",
  "view.settings": "\u89C6\u56FE\u8BBE\u7F6E",
  "focus.label": "\u4E13\u6CE8\u89C6\u56FE",
  "focus.title": "\u53EA\u9AD8\u4EAE\u9700\u8981\u770B\u7684\u5730\u65B9",
  "focus.on": "\u4E13\u6CE8\u89C6\u56FE\uFF1A\u5F00\u542F",
  "focus.off": "\u4E13\u6CE8\u89C6\u56FE\uFF1A\u5173\u95ED",
  "forms.label": "\u6298\u53E0\u683C\u5F0F\u66F4\u6539",
  "forms.help": "\u4EC5\u7A7A\u767D\u3001\u6362\u884C\u6216\u5F15\u53F7\u6709\u53D8\u5316\u7684\u884C\u4F1A\u5408\u5E76\u4E3A\u4E00\u884C\uFF0C\u5E76\u5728\u8BE5\u884C\u663E\u793A\uFF1A",
  "forms.off": "\u5173\u95ED",
  "forms.lines": "\u884C\u6570",
  "forms.code": "\u4EE3\u7801\u9996\u884C",
  "forms.row": "{n} \u884C\u4EC5\u6709\u683C\u5F0F\u66F4\u6539",
  "forms.checking": "\u6B63\u5728\u68C0\u67E5 {n} \u884C\u66F4\u6539\u662F\u5426\u4EC5\u4E3A\u683C\u5F0F\u66F4\u6539\u2026",
  "forms.open": "\u663E\u793A\u8FD9\u4E9B\u884C",
  "forms.only": "\u4EC5\u66F4\u6539\u4E86{what}",
  "forms.many": "{n} \u884C\uFF1A{why}",
  "forms.counts": "\u5220\u9664 {del} \u884C\uFF0C\u65B0\u589E {add} \u884C",
  "forms.list": "{list}\u3001{next}",
  "forms.tip": "\u4EE3\u7801\u7684\u4F5C\u7528\u4E0D\u53D8\uFF0C\u56E0\u6B64\u5DF2\u6298\u53E0\u3002\u70B9\u6309\u5373\u53EF\u5C55\u5F00\u3002",
  "forms.tipSpaces": "\u4EC5\u884C\u9996\u6216\u884C\u5C3E\u7684\u7A7A\u683C\u548C\u5236\u8868\u7B26\u6709\u53D8\u5316\uFF0C\u56E0\u6B64\u5DF2\u6298\u53E0\u3002\u70B9\u6309\u5373\u53EF\u5C55\u5F00\u3002",
  "forms.kind.indent": "\u7F29\u8FDB",
  "forms.kind.spaces": "\u7A7A\u683C",
  "forms.kind.breaks": "\u6362\u884C",
  "forms.kind.commas": "\u9017\u53F7",
  "forms.kind.semicolons": "\u5206\u53F7",
  "forms.kind.quotes": "\u5F15\u53F7",
  "forms.kind.parens": "\u62EC\u53F7",
  "forms.kind.more": "\u5176\u4ED6\u683C\u5F0F",
  "forms.file": "\u4EC5\u683C\u5F0F\u66F4\u6539",
  "diff.unified": "\u5408\u5E76",
  "diff.split": "\u5E76\u6392",
  "meter.aria": "\u5224\u65AD\u8FDB\u5EA6",
  "narrow.folded": "\u7A97\u53E3\u8F83\u7A84\uFF0C\u5DF2\u6536\u8D77\u5217\u8868 \xB7 \u6309 \u2261 \u6216 {key.list} \u6253\u5F00",
  "narrow.split": "\u5E76\u6392\u89C6\u56FE\u9700\u8981\u66F4\u5BBD\u7684\u7A97\u53E3 \xB7 \u6309 \u2261 \u6216 {key.list} \u6536\u8D77\u5217\u8868 \xB7 \u6309 {key.layout} \u5207\u6362\u4E3A\u5408\u5E76\u89C6\u56FE",
  "diff.loading": "\u6B63\u5728\u52A0\u8F7D\u53D8\u66F4\u2026",
  "file.added": "\u65B0\u6587\u4EF6",
  "file.untracked": "\u65B0\u6587\u4EF6 \xB7 \u672A\u88AB Git \u8DDF\u8E2A",
  "file.deleted": "\u5DF2\u5220\u9664\u7684\u6587\u4EF6",
  "file.open": "\u2197 \u6253\u5F00\u6587\u4EF6",
  "file.openAria": "\u6253\u5F00\u6587\u4EF6\uFF1A{path}",
  "file.differs": "\u78C1\u76D8\u4E0A\u7684 {path} \u4E0E\u6B64\u5904\u663E\u793A\u7684\u7248\u672C\u4E0D\u540C\u3002\u518D\u6309\u4E00\u6B21\u4ECD\u53EF\u6253\u5F00\u3002",
  "file.missing": "\u6B64\u68C0\u51FA\u7684\u78C1\u76D8\u4E0A\u6CA1\u6709 {path}\uFF0C\u65E0\u6CD5\u6253\u5F00\u3002",
  "file.unread": "\u518D\u6309\u4E00\u6B21\u5C06\u6253\u5F00\u78C1\u76D8\u4E0A\u7684 {path}\u3002\u6B64\u5904\u672A\u80FD\u8BFB\u53D6\u8BE5\u6587\u4EF6\uFF0C\u56E0\u6B64\u6CA1\u6709\u6BD4\u8F83\u4E24\u4E2A\u7248\u672C\u3002",
  "step.claim": "\u8BBA\u70B9",
  "step.code": "\u4EE3\u7801",
  "step.path": "\u8DEF\u5F84",
  "steps.aria": "\u8BB2\u89E3\u6B65\u9AA4",
  "check.failed": "\u6821\u9A8C\u5931\u8D25\uFF1A{reason}",
  "check.missingAt": "{what}\uFF08{ref}:{path}\uFF09",
  "check.noFile": "\u6587\u4EF6\u4E0D\u5B58\u5728",
  "check.noLines": "\u7B2C {range} \u884C\u4E0D\u5B58\u5728\uFF08\u6587\u4EF6\u5171 {n} \u884C\uFF09",
  "check.mismatch": "\u7B2C {line} \u884C\u4EE3\u7801\u4E0E\u5F15\u7528\u4E0D\u4E00\u81F4",
  "check.unconfirmed": "\u5237\u65B0\u540E\u672A\u80FD\u786E\u8BA4\u4F4D\u7F6E",
  "walk.done": "\u8BB2\u89E3\u5DF2\u770B\u5B8C\u3002\u73B0\u5728\u8BF7\u5224\u65AD",
  "walk.where": "\u6B65\u9AA4 {at}/{n} \xB7 {place}",
  "walk.prev": "\u2190 \u4E0A\u4E00\u6B65",
  "walk.close": "\u5173\u95ED\u8BB2\u89E3",
  "walk.next": "\u4E0B\u4E00\u6B65 \u2192",
  "walk.back": "\u8FD4\u56DE\u53D8\u66F4",
  "walk.unreadable": "// \u65E0\u6CD5\u8BFB\u53D6 {ref}:{path}\uFF1A{error}",
  "cited.several": "\u6709 {n} \u4E2A\u6587\u4EF6\u7684\u8DEF\u5F84\u4EE5 {path} \u7ED3\u5C3E\u3002\u5F53\u524D\u663E\u793A\uFF1A",
  "cited.partial": "\u627E\u5230 {n} \u4E2A\u8DEF\u5F84\u4EE5 {path} \u7ED3\u5C3E\u7684\u6587\u4EF6\u3002GitHub \u53EA\u8FD4\u56DE\u4E86\u90E8\u5206\u6587\u4EF6\u5217\u8868\uFF0C\u53EF\u80FD\u8FD8\u6709\u5176\u4ED6\u6587\u4EF6\u3002\u5F53\u524D\u663E\u793A\uFF1A",
  "cited.none": "\u6B64\u63D0\u4EA4\u4E2D\u6CA1\u6709\u8DEF\u5F84\u4EE5 {path} \u7ED3\u5C3E\u7684\u6587\u4EF6",
  "cited.truncated": "GitHub \u53EA\u8FD4\u56DE\u4E86\u90E8\u5206\u6587\u4EF6\u5217\u8868\uFF0C\u5176\u4E2D\u6CA1\u6709\u8DEF\u5F84\u4EE5 {path} \u7ED3\u5C3E\u7684\u6587\u4EF6",
  "cited.browse": "\u5728 GitHub \u4E0A\u6D4F\u89C8\u6587\u4EF6",
  "walk.liveTag": "\u5373\u65F6\u8BB2\u89E3",
  "walk.liveTagTitle": "\u9488\u5BF9\u4F60\u7684\u63D0\u95EE\u5373\u65F6\u751F\u6210\u7684\u8BB2\u89E3\uFF0C\u4E0D\u662F\u667A\u80FD\u4F53\u5199\u7684\u6B65\u9AA4\u3002",
  "symbols.definitions": "\u5B9A\u4E49",
  "symbols.searching": "\u6B63\u5728\u67E5\u627E\u5B9A\u4E49",
  "symbols.usages": "\u5DF2\u786E\u8BA4\u7684\u4F7F\u7528",
  "symbols.searchingUsages": "\u6B63\u5728\u67E5\u627E {name} \u7684\u4F7F\u7528\u4F4D\u7F6E",
  "symbols.progress": "\u5DF2\u641C\u7D22 {done}/{files} \u4E2A\u6587\u4EF6",
  "symbols.done": "\u641C\u7D22\u5DF2\u5B8C\u6210\u3002",
  "symbols.more": "\u641C\u7D22\u4E86 {done}/{files} \u4E2A\u6587\u4EF6\u540E\u8FBE\u5230\u4E0A\u9650\u5E76\u505C\u6B62\u3002\u53EF\u80FD\u8FD8\u6709\u66F4\u591A\u3002",
  "symbols.keepSearching": "\u7EE7\u7EED\u641C\u7D22",
  "symbols.memory": "\u5DF2\u8FBE\u5230\u5185\u5B58\u4E0A\u9650\uFF0C\u63D0\u524D\u505C\u6B62\u3002\u53EF\u80FD\u8FD8\u6709\u66F4\u591A\u3002",
  "symbols.prOnly": "\u6B64 PR \u7684\u63D0\u4EA4\u4E0D\u5728\u672C\u5730\u514B\u9686\u4E2D\uFF0C\u56E0\u6B64\u53EA\u641C\u7D22\u4E86\u6B64 PR \u7684\u6587\u4EF6\u3002",
  "symbols.prLimit": "\u672C\u5730\u514B\u9686\u4E2D\u6CA1\u6709\u6B64 PR \u7684\u63D0\u4EA4\uFF0C\u56E0\u6B64\u53EA\u4ECE GitHub \u8BFB\u53D6\u4E86\u6700\u591A 80 \u4E2A\u6587\u4EF6\u3002\u53EF\u80FD\u8FD8\u6709\u66F4\u591A\u4F7F\u7528\u3002",
  "symbols.unsure": "\u53E6\u6709 {n} \u5904\u540C\u540D\u4F4D\u7F6E\u65E0\u6CD5\u786E\u8BA4\u3002",
  "symbols.library": "{name} \u5B9A\u4E49\u5728\u6B64\u4ED3\u5E93\u4E4B\u5916\u7684 {library} \u4E2D\u3002",
  "symbols.unknown": "\u65E0\u6CD5\u786E\u5B9A {name} \u7684\u5B9A\u4E49\u4F4D\u7F6E\u3002\u7F3A\u5C11\u7C7B\u578B\uFF0C\u6216\u5728\u6B64\u5904\u65E0\u6CD5\u5F97\u77E5\u3002",
  "symbols.noType": "\u65E0\u6CD5\u786E\u5B9A {name} \u7684\u7C7B\u578B\u3002",
  "symbols.unknownLimit": "\u5728\u6587\u4EF6\u548C\u5185\u5B58\u4E0A\u9650\u5185\u65E0\u6CD5\u786E\u5B9A {name} \u7684\u5B9A\u4E49\u4F4D\u7F6E\u3002",
  "symbols.unknownPr": "\u65E0\u6CD5\u786E\u5B9A {name} \u7684\u5B9A\u4E49\u4F4D\u7F6E\uFF1A\u672C\u5730\u514B\u9686\u4E2D\u6CA1\u6709\u6B64 PR \u7684\u63D0\u4EA4\u65F6\uFF0C\u4E00\u6B21\u641C\u7D22\u6700\u591A\u4ECE GitHub \u8BFB\u53D6 80 \u4E2A\u6587\u4EF6\u3002",
  "symbols.none": "\u672A\u627E\u5230\u201C{name}\u201D\u7684\u5B9A\u4E49",
  "symbols.noUsages": "\u672A\u627E\u5230\u201C{name}\u201D\u7684\u4F7F\u7528\u3002",
  "symbols.noPreview": "\u65E0\u6CD5\u8BFB\u53D6\u6B64\u6587\u4EF6\u3002",
  "symbols.language": "{file}\uFF1A\u5C1A\u4E0D\u652F\u6301\u6B64\u8BED\u8A00\u3002\u5B9A\u4E49\u548C\u4F7F\u7528\u4F4D\u7F6E\u9002\u7528\u4E8E TypeScript \u548C JavaScript\u3002",
  "symbols.failed": "\u65E0\u6CD5\u641C\u7D22\uFF1A{error}",
  "symbols.stopped": "\u641C\u7D22\u5DF2\u505C\u6B62\u3002",
  "symbols.back": "\u8FD4\u56DE",
  "symbols.leave": "\u56DE\u5230\u4E4B\u524D\u67E5\u770B\u7684\u884C",
  "symbols.went": "\u5DF2\u8F6C\u5230 {place}",
  "symbols.pickName": "\u8BF7\u5148\u70B9\u51FB\u4EE3\u7801\u4E2D\u7684\u540D\u79F0\uFF0C\u518D\u6309 F12",
  "history.title": "\u884C\u5386\u53F2",
  "history.count": "{n} \u4E2A\u63D0\u4EA4",
  "history.reading": "\u6B63\u5728\u8BFB\u53D6\u8FD9\u4E9B\u884C\u7684\u5386\u53F2\u2026",
  "history.new": "\u8FD9\u4E9B\u884C\u662F{pr, select, yes {\u6B64 PR} other {\u6B64\u6B21\u66F4\u6539}}\u5728\u6B64\u5904\u65B0\u589E\u7684\uFF0C\u6B64\u5904\u4E4B\u524D\u6CA1\u6709\u5386\u53F2\u3002",
  "history.own": "\u8FD9\u4E9B\u884C\u662F{pr, select, yes {\u6B64 PR} other {\u6B64\u6B21\u66F4\u6539}}\u65B0\u589E\u7684\u3002\u6B64\u5904\u4EC5\u663E\u793A\u5176\u4E2D\u4FEE\u6539\u8FD9\u4E9B\u884C\u7684\u63D0\u4EA4\u3002",
  "history.none": "\u672A\u627E\u5230\u4FEE\u6539\u8FD9\u4E9B\u884C\u7684\u63D0\u4EA4\u3002",
  "history.noClone": "\u6765\u81EA GitHub\uFF1A\u4EC5\u5305\u542B\u6BCF\u884C\u7684\u6700\u540E\u4E00\u6B21\u63D0\u4EA4\u3002\u66F4\u65E9\u7684\u5386\u53F2\u9700\u8981\u672C\u5730\u514B\u9686\u3002",
  "history.shallow": "\u8FD9\u662F\u6D45\u514B\u9686\u3002\u66F4\u65E9\u7684\u5386\u53F2\u9700\u8981\u5B8C\u6574\u514B\u9686\u3002",
  "history.cut": "\u5DF2\u8FBE\u5230\u4E0A\u9650\u5E76\u505C\u6B62\uFF0C\u53EF\u80FD\u8FD8\u6709\u66F4\u591A\u3002",
  "history.more": "\u663E\u793A\u66F4\u65E9\u7684\u63D0\u4EA4",
  "history.failed": "\u65E0\u6CD5\u8BFB\u53D6\u5386\u53F2\uFF1A{error}",
  "history.said": "\u8FD9\u4E9B\u884C\u7684 {n} \u6761\u8BC4\u5BA1\u8BC4\u8BBA",
  "history.otherComments": "\u6B64\u6587\u4EF6\u7684 {n} \u6761\u8BC4\u5BA1\u8BC4\u8BBA\u4E0D\u80FD\u786E\u5B9A\u662F\u9488\u5BF9\u8FD9\u4E9B\u884C\u7684\uFF0C\u53EF\u5728 PR \u4E2D\u67E5\u770B\u3002",
  "history.commentsFailed": "\u65E0\u6CD5\u8BFB\u53D6\u8BC4\u5BA1\u8BC4\u8BBA\uFF1A{error}",
  "history.diffReading": "\u6B63\u5728\u8BFB\u53D6 diff\u2026",
  "history.noDiff": "GitHub \u6CA1\u6709\u63D0\u4F9B\u6B64\u63D0\u4EA4\u4E2D\u8FD9\u4E9B\u884C\u7684 diff\u3002",
  "history.diffFailed": "\u65E0\u6CD5\u8BFB\u53D6 diff\uFF1A{error}",
  "history.openPr": "\u5728 GitHub \u4E0A\u6253\u5F00 #{n}",
  "history.copyHash": "\u590D\u5236\u63D0\u4EA4\u54C8\u5E0C",
  "history.open": "\u6253\u5F00\u884C\u5386\u53F2",
  "history.note": "\u6700\u540E\u4FEE\u6539\u8BE5\u884C\u7684\u4EBA",
  "history.noteHelp": "\u5728\u6240\u70B9\u51FB\u884C\u7684\u672B\u5C3E\u663E\u793A\u4F5C\u8005\u3001\u65F6\u95F4\u548C\u63D0\u4EA4\u3002",
  "history.pickLine": "\u8BF7\u5148\u70B9\u51FB\u4EE3\u7801\u4E2D\u7684\u4E00\u884C\uFF0C\u518D\u6309 {key.lineHistory}",
  "history.file": "\u6253\u5F00\u6574\u4E2A\u6587\u4EF6\u7684 diff",
  "history.older": "\u4E0A\u4E00\u4E2A\u63D0\u4EA4",
  "history.newer": "\u4E0B\u4E00\u4E2A\u63D0\u4EA4",
  "history.place": "\u7B2C {at} \u4E2A\uFF0C\u5171 {of} \u4E2A",
  "history.noFile": "\u65E0\u6B64\u6587\u4EF6",
  "history.fileReading": "\u6B63\u5728\u8BFB\u53D6\u6587\u4EF6\u2026",
  "history.fileFailed": "\u65E0\u6CD5\u8BFB\u53D6\u6587\u4EF6\uFF1A{error}",
  "history.binary": "\u8FD9\u662F\u4E8C\u8FDB\u5236\u6587\u4EF6\uFF0C\u6CA1\u6709\u53EF\u6BD4\u8F83\u7684\u6587\u672C\u3002",
  "history.large": "\u6587\u4EF6\u8D85\u8FC7 1 MB\uFF0C\u65E0\u6CD5\u5728\u6B64\u663E\u793A\u3002",
  "history.order": "\u8981\u6D4F\u89C8\u7684\u63D0\u4EA4",
  "history.order.line": "\u4FEE\u6539\u6B64\u884C\u7684\u63D0\u4EA4",
  "history.order.file": "\u4FEE\u6539\u6B64\u6587\u4EF6\u7684\u63D0\u4EA4",
  "history.still": "\u6B64\u884C\u5728\u8FD9\u91CC\u6CA1\u6709\u53D8\u5316\u3002",
  "history.noList": "\u65E0\u6CD5\u83B7\u53D6\u6B64\u6587\u4EF6\u7684\u63D0\u4EA4\u3002\u6309\u201C{name}\u201D\u53EF\u91CD\u8BD5\u3002\uFF08{error}\uFF09",
  "side.base": "\u53D8\u66F4\u524D",
  "side.head": "\u53D8\u66F4\u540E",
  "ask.button": "\u63D0\u95EE",
  "ask.sayStep": "\u5C31\u6B64\u6B65\u9AA4\u63D0\u95EE\uFF0C\u6216\u8BF7\u6C42\u6838\u5B9E",
  "ask.sayFinding": "\u5C31\u6B64\u610F\u89C1\u63D0\u95EE\uFF0C\u6216\u8BF7\u6C42\u6838\u5B9E",
  "ask.keys": "\u2318\u21B5 \u53D1\u9001 \xB7 \u21B5 \u6362\u884C \xB7 \u7559\u7A7A\u6309 \u21B5 \u83B7\u53D6\u66F4\u591A\u7EC6\u8282 \xB7 Esc \u53D6\u6D88",
  "ask.quoted": "\u9009\u4E2D\u7684\u4EE3\u7801",
  "ask.dropQuote": "\u79FB\u9664\u5F15\u7528",
  "ask.alsoAgent": "\u4E5F\u5DF2\u8BF7\u6C42\u667A\u80FD\u4F53",
  "ask.checking": "\u6838\u5B9E\u4E2D",
  "choice.why": "\u4E3A\u4EC0\u4E48\u662F\u95EE\u9898",
  "choice.path": "\u95EE\u9898\u5982\u4F55\u53D1\u751F",
  "choice.fix": "\u5982\u4F55\u4FEE\u590D",
  "answer.to": "\u56DE\u7B54\uFF1A\u201C{q}\u201D",
  "answer.more": "\u66F4\u591A\u7EC6\u8282",
  "answer.choice": "\u56DE\u7B54\uFF1A{choice}",
  "answer.check": "\u6838\u5B9E\u7ED3\u679C\uFF1A\u201C{q}\u201D",
  "answer.step": "\u6B65\u9AA4 {n} \xB7 ",
  "diagram.source": "\u67E5\u770B\u6E90\u7801",
  "diagram.picture": "\u67E5\u770B\u56FE\u8868",
  "diagram.error": "\u65E0\u6CD5\u663E\u793A\u56FE\u8868",
  "answer.follow": "\u8DDF\u968F\u8BB2\u89E3",
  "answer.missing": "\u56DE\u7B54\u5DF2\u8BB0\u5F55\uFF0C\u4F46\u65E0\u6CD5\u663E\u793A\u3002",
  "answer.steps": "{n} \u6B65",
  "answer.coming": "\u6B63\u5728\u751F\u6210\u56DE\u7B54",
  "answer.partial": "\u90E8\u5206\u56DE\u7B54\uFF08{n} \u6B65\uFF09 \xB7 {error}",
  "answer.earlier": "\u4E4B\u524D\u7684\u56DE\u7B54 {n} \u6761",
  "evidence.aria": "\u4F9D\u636E",
  "evidence.open": "\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00",
  "verdict.confirmed": "\u5C5E\u5B9E",
  "verdict.refuted": "\u4E0D\u5C5E\u5B9E",
  "verdict.unknown": "\u65E0\u6CD5\u5224\u65AD",
  "live.failedCheck": "\u65E0\u6CD5\u6838\u5B9E\uFF1A{error}\u3002\u5DF2\u7ED9\u667A\u80FD\u4F53\u7559\u4E0B\u8BF7\u6C42\u3002",
  "live.failedExplain": "\u65E0\u6CD5\u751F\u6210\u8BB2\u89E3\uFF1A{error}\u3002\u5DF2\u7ED9\u667A\u80FD\u4F53\u7559\u4E0B\u8BF7\u6C42\u3002",
  "live.checkStart": "\u5F00\u59CB\u6838\u5B9E\u2026",
  "live.explaining": "\u6B63\u5728\u751F\u6210\u8BB2\u89E3\u2026",
  "live.timeout": "\u54CD\u5E94\u8D85\u65F6\uFF08{s} \u79D2\uFF09",
  "live.unfinished": "\u56DE\u7B54\u672A\u80FD\u6309\u65F6\u5B8C\u6210\uFF08\u8D85\u65F6\uFF0C{s} \u79D2\uFF09",
  "live.superseded": "\u56E0\u65B0\u95EE\u9898\u800C\u4E2D\u6B62",
  "live.stopped": "\u5DF2\u4E2D\u6B62",
  "live.cancelled": "\u5DF2\u53D6\u6D88",
  "live.noAnswer": "\u6CA1\u6709\u53EF\u7528\u7684\u56DE\u7B54",
  "live.noAnswerWhy": "\u6CA1\u6709\u53EF\u7528\u7684\u56DE\u7B54\uFF1A{why}",
  "live.noVerdict": "\u672A\u5F97\u51FA\u7ED3\u8BBA",
  "live.notStarted": "\u65E0\u6CD5\u5F00\u59CB\u6838\u5B9E",
  "tool.webFetch": "\u6253\u5F00\u7F51\u9875 {url}",
  "tool.webSearch": "\u641C\u7D22\uFF1A{q}",
  "tool.read": "\u8BFB\u53D6 {path}",
  "tool.grep": "\u67E5\u627E\u201C{p}\u201D",
  "tool.glob": "\u67E5\u627E\u6587\u4EF6 {p}",
  "tool.bash": "\u8FD0\u884C\uFF1A{cmd}",
  "status.undecided": "\u25CB \u5F85\u5224\u65AD",
  "status.accepted": "\u2713 \u5DF2\u63A5\u53D7",
  "status.dismissed": "\u2715 \u5DF2\u9A73\u56DE \xB7 {reason}",
  "status.submitted": " \xB7 \u5DF2\u4EA4\u4ED8",
  "status.question": "? \u7B49\u5F85\u667A\u80FD\u4F53\u56DE\u7B54",
  "status.answered": "\u2022 \u65B0\u56DE\u7B54",
  "status.fix": "\u25D0 \u4FEE\u590D\u63D0\u4EA4 {hash}",
  "status.fixUncommitted": "\u25D0 \u4FEE\u590D\uFF08\u672A\u63D0\u4EA4\uFF09",
  "status.noChange": "\u25D0 \u65E0\u9700\u66F4\u6539",
  "statusbar.open": "\u8BC4\u5BA1 \xB7 {progress}",
  "statusbar.openTitle": "{title}\u3002\u70B9\u51FB\uFF1A\u8F6C\u5230\u4E0B\u4E00\u6761\u5F85\u5224\u65AD\u7684\u610F\u89C1",
  "finish.noReview": "\u6CA1\u6709\u6253\u5F00\u7684\u8BC4\u5BA1",
  "finish.openLatest": "\u8BF7\u8FD0\u884C\u201CVerdict: open latest review\u201D\u3002",
  "finish.multipleReviews": "\u6709\u591A\u4E2A\u8BC4\u5BA1\u6807\u7B7E\u9875",
  "finish.useTab": "\u8BF7\u9009\u62E9\u6240\u9700\u7684\u8BC4\u5BA1\uFF0C\u7136\u540E\u70B9\u51FB\u5B8C\u6210\u6309\u94AE\u3002",
  "statusbar.none": "\u6CA1\u6709\u53EF\u6253\u5F00\u7684\u8BC4\u5BA1",
  "statusbar.noneHow": "\u8BF7\u8BA9\u6B64\u5DE5\u4F5C\u533A\u7684\u667A\u80FD\u4F53\u628A\u8BE5\u5206\u652F\u8BC4\u5BA1\u5230 Verdict\u3002",
  "again.offer": "\u518D\u6B21\u8BF7\u6C42\u8BC4\u5BA1",
  "again.offerHow": "\u4FEE\u590D\u5DF2\u5B8C\u6210\uFF1A\u8BF7\u7F16\u5199\u6B64\u8BC4\u5BA1\u7684\u667A\u80FD\u4F53\u4F1A\u8BDD\u518D\u8BC4\u5BA1\u4E00\u6B21\u8BE5\u5206\u652F\u3002\u65B0\u4E00\u8F6E\u4F1A\u5728\u8FD9\u91CC\u6253\u5F00\uFF0C\u5E76\u6CBF\u7528\u4F60\u4E4B\u524D\u7684\u5224\u65AD\u3002",
  "again.busy": "\u667A\u80FD\u4F53\u6B63\u5728\u91CD\u65B0\u8BC4\u5BA1",
  "again.busyHow": "\u667A\u80FD\u4F53\u5199\u597D\u65B0\u4E00\u8F6E\u540E\u4F1A\u5728\u8FD9\u91CC\u6253\u5F00\u3002",
  "again.notDone": "\u8FD9\u4E00\u8F6E\u8FD8\u6709\u5F85\u51B3\u5B9A\u6216\u4FEE\u590D\u7684\u95EE\u9898\uFF1A\u5B8C\u6210\u540E\u518D\u8BF7\u6C42\u65B0\u7684\u5BA1\u67E5\u3002",
  "notify.answered": "{n, plural, =1 {\u667A\u80FD\u4F53\u5DF2\u56DE\u7B54} other {\u667A\u80FD\u4F53\u56DE\u7B54\u4E86 # \u6B21}}",
  "notify.fixed": "{n, plural, =1 {\u667A\u80FD\u4F53\u9644\u4E0A\u4E86\u4FEE\u590D} other {\u667A\u80FD\u4F53\u9644\u4E0A\u4E86 # \u4E2A\u4FEE\u590D}}",
  "notify.again": "\u667A\u80FD\u4F53\u7684\u65B0\u4E00\u8F6E\u8BC4\u5BA1\u5DF2\u5C31\u7EEA",
  "notify.body": "{review} \xB7 {workspace}",
  "statusbar.noWorkspace": "\u8BF7\u5148\u9009\u62E9\u5DE5\u4F5C\u533A",
  "statusbar.noWorkspaceHow": "Verdict \u4F1A\u6253\u5F00\u5F53\u524D\u5DE5\u4F5C\u533A\u7684\u8BC4\u5BA1\u3002\u8BF7\u5728\u4FA7\u8FB9\u680F\u9009\u62E9\u5DE5\u4F5C\u533A\u540E\u518D\u70B9\u4E00\u6B21\u3002",
  "statusbar.converting": "\u667A\u80FD\u4F53\u6B63\u5728\u628A\u8BC4\u5BA1\u79FB\u5230 Verdict",
  "statusbar.convertingHow": "\u5DF2\u628A {target} \u7684\u81EA\u6211\u8BC4\u5BA1\u4EA4\u7ED9\u667A\u80FD\u4F53\u3002\u8BC4\u5BA1\u751F\u6210\u540E\u4F1A\u5728\u8FD9\u91CC\u6253\u5F00\u3002",
  "statusbar.failed": "\u65E0\u6CD5\u6253\u5F00\u8BC4\u5BA1",
  "statusbar.importFailed": "\u65E0\u6CD5\u5BFC\u5165\u81EA\u6211\u8BC4\u5BA1",
  "statusbar.importFailedHow": "\u518D\u6B21\u70B9\u51FB\u5C06\u6539\u4E3A\u6253\u5F00\u6700\u65B0\u7684\u8BC4\u5BA1\u3002{error}",
  "statusbar.remote": "\u6682\u4E0D\u652F\u6301\u8FDC\u7A0B\u5DE5\u4F5C\u533A",
  "statusbar.noneFolder": "\u8FD9\u662F\u6587\u4EF6\u5939\uFF0C\u4E0D\u662F git \u5DE5\u4F5C\u6811\u3002\u667A\u80FD\u4F53\u5199\u5728\u8FD9\u91CC\u7684\u8BC4\u5BA1\u4ECD\u53EF\u6253\u5F00\uFF1B\u5206\u652F\u7684 PR\u3001\u4E0A\u6B21\u67E5\u770B\u540E\u7684\u53D8\u66F4\u548C\u5237\u65B0\u5DEE\u5F02\u9700\u8981 git \u5DE5\u4F5C\u533A\u3002",
  "workspace.remote": "{name} \u4F4D\u4E8E {host}\u3002Verdict \u53EA\u5728\u672C\u673A\u8BFB\u53D6\u8BC4\u5BA1\u6587\u4EF6\u548C\u8FD0\u884C git\uFF0C\u56E0\u6B64\u65E0\u6CD5\u6253\u5F00\u8FDC\u7A0B (SSH) \u5DE5\u4F5C\u533A\u4E2D\u7684\u8BC4\u5BA1\u3002\u8BF7\u5728\u540C\u4E00\u5206\u652F\u7684\u672C\u5730\u5DE5\u4F5C\u6811\u4E2D\u6253\u5F00\u3002",
  "reason.false-positive": "\u8BEF\u62A5",
  "reason.intended": "\u9884\u671F\u884C\u4E3A",
  "reason.out-of-scope": "\u8D85\u51FA\u8303\u56F4",
  "card.openAria": "\u6253\u5F00 {level} \u610F\u89C1\uFF1A{title}\uFF0C{status}",
  "card.resize": "\u8C03\u6574\u610F\u89C1\u5361\u7247\u9AD8\u5EA6",
  "card.aria": "{level} \u610F\u89C1\uFF1A{title}",
  "card.suggestion": "\u5EFA\u8BAE\u7684\u53D8\u66F4\uFF08{n} \u884C\uFF09",
  "card.less": "\u6536\u8D77",
  "card.more": "\u5C55\u5F00",
  "card.fixCommit": "\u4FEE\u590D\u63D0\u4EA4 {hash}",
  "card.fixUncommitted": "\u672A\u63D0\u4EA4\u7684\u53D8\u66F4 \xB7 \u57FA\u4E8E {base}",
  "card.say": "\u8BBA\u70B9\u6210\u7ACB\u5C31\u63A5\u53D7\uFF0C\u5426\u5219\u9A73\u56DE\u3002\u5224\u65AD\u540E\u4F1A\u8FDB\u5165\u4E0B\u4E00\u6761\u610F\u89C1\u3002",
  "card.sayDecided": "\u8981\u66F4\u6539\u5224\u65AD\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u6216\u6309 {key.undo} \u64A4\u9500\u3002",
  "card.dismissSay": "{n, plural, =1 {\u8BF7\u7528\u6570\u5B57\u9009\u62E9\u9A73\u56DE\u7406\u7531\u3002} other {\u8BF7\u7528\u6570\u5B57\u9009\u62E9\u9A73\u56DE\u8FD9 # \u6761\u7684\u7406\u7531\u3002}}",
  "aria.comments": "\u8BC4\u8BBA",
  "aria.dismissReason": "\u9A73\u56DE\u7406\u7531",
  "aria.decision": "\u5224\u65AD",
  "who.me": "\u6211",
  "who.meHanded": "\u6211 \xB7 \u5DF2\u4EA4\u4ED8",
  "who.agent": "\u667A\u80FD\u4F53",
  "action.explain": "\u5206\u6B65\u8BB2\u89E3",
  "action.accept": "\u63A5\u53D7",
  "action.dismiss": "\u9A73\u56DE",
  "action.comment": "\u8BC4\u8BBA",
  "action.cancel": "\u53D6\u6D88",
  "action.retry": "\u91CD\u8BD5",
  "action.close": "\u5173\u95ED",
  "note.label": "\u5907\u6CE8",
  "note.export": " \xB7 \u5BFC\u51FA\u5230 PR",
  "comment.placeholder": "\u7559\u4E0B\u95EE\u9898\u6216\u5907\u6CE8\u3002\u667A\u80FD\u4F53\u4F1A\u56DE\u7B54\u95EE\u9898\uFF0C\u5E76\u5728\u4FEE\u590D\u65F6\u53C2\u8003\u5907\u6CE8\u3002",
  "comment.post": "\u53D1\u5E03",
  "comment.postTitle": "\u667A\u80FD\u4F53\u4F1A\u9605\u8BFB\u3002\u610F\u89C1\u4ECD\u7531\u4F60\u5224\u65AD",
  "comment.handOff": "\u53D1\u5E03\u5E76\u4EA4\u4ED8",
  "comment.handOffTitle": "\u610F\u89C1\u8F6C\u4E3A\u667A\u80FD\u4F53\u5904\u7406\uFF0C\u7B49\u5F85\u5176\u56DE\u7B54",
  "dismiss.noteAria": "\u9A73\u56DE\u7406\u7531\u8865\u5145\uFF08\u53EF\u9009\uFF09",
  "dismiss.notePlaceholder": "\u8865\u5145\uFF08\u53EF\u9009\uFF09\u3002\u7528 1/2/3 \u9009\u62E9\u7406\u7531\u540E\u4E00\u5E76\u53D1\u9001",
  "keys.finding": "\u610F\u89C1",
  "keys.file": "\u6587\u4EF6",
  "keys.select": "\u9009\u62E9",
  "keys.expand": "\u5C55\u5F00",
  "keys.explain": "\u5206\u6B65\u8BB2\u89E3",
  "keys.comment": "\u8BC4\u8BBA",
  "keys.undo": "\u64A4\u9500",
  "key.nextFinding": "\u4E0B\u4E00\u6761\u610F\u89C1",
  "key.previousFinding": "\u4E0A\u4E00\u6761\u610F\u89C1",
  "key.nextFile": "\u4E0B\u4E00\u4E2A\u6587\u4EF6",
  "key.previousFile": "\u4E0A\u4E00\u4E2A\u6587\u4EF6",
  "key.nextNew": "\u4E0B\u4E00\u4E2A\u65B0\u5185\u5BB9",
  "key.layout": "\u5408\u5E76 / \u5E76\u6392",
  "key.fileLayout": "\u4EC5\u6B64\u6587\u4EF6\u5408\u5E76 / \u5E76\u6392",
  "key.list": "\u6536\u8D77 / \u5C55\u5F00\u5217\u8868",
  "key.openFile": "\u6253\u5F00\u6587\u4EF6",
  "cursorSet.open": "\u5149\u6807\u8BE6\u7EC6\u8BBE\u7F6E\u2026",
  "cursorSet.title": "\u5149\u6807\u8BE6\u7EC6\u8BBE\u7F6E",
  "cursorSet.help": "\u9009\u62E9\u667A\u80FD\u4F53\u5149\u6807\u8981\u5E2E\u5FD9\u505A\u7684\u4E8B\u3002",
  "cursorSet.asked": "\u9009\u62E9\u4EE3\u7801\u6216\u63D0\u95EE\u65F6",
  "cursorSet.first": "\u8BC4\u5BA1\u8FC7\u7A0B\u4E2D\u4E3B\u52A8\u63D0\u793A",
  "cursorSet.ai": "\u4F7F\u7528 AI",
  "cursorSet.often": "\u51FA\u73B0\u7684\u9891\u7387\u7531\u89C6\u56FE\u8BBE\u7F6E\u4E2D\u7684\u5149\u6807\u5F15\u5BFC\u51B3\u5B9A\u3002",
  "cursorSet.guideOff": "\u89C6\u56FE\u8BBE\u7F6E\u4E2D\u7684\u5149\u6807\u5F15\u5BFC\u5DF2\u5173\u95ED\uFF0C\u9664\u4E86\u663E\u793A\u56DE\u7B54\uFF0C\u5176\u4ED6\u90FD\u4E0D\u4F1A\u51FA\u73B0\u3002\u5F00\u542F\u540E\u4F1A\u6309\u8FD9\u91CC\u7684\u9009\u62E9\u663E\u793A\u3002",
  "cursorSet.notSaved": "\u672A\u80FD\u4FDD\u5B58\u66F4\u6539\uFF0C\u5F00\u5173\u5DF2\u6062\u590D\u539F\u72B6\u3002\u8BF7\u91CD\u8BD5\u3002",
  "cursorSet.sample": "\u91CD\u8BD5\u6B21\u6570\u4ECE 3 \u6B21\u589E\u52A0\u5230 5 \u6B21",
  "cursorSet.drag": "\u62D6\u9009\u540E\u89E3\u91CA",
  "cursorSet.drag.about": "\u62D6\u9009\u4EE3\u7801\u540E\uFF0C\u5728\u65C1\u8FB9\u663E\u793A\u89E3\u91CA\u3002\u5173\u95ED\u540E\uFF0C\u8BC4\u8BBA\u548C\u63D0\u95EE\u6309\u94AE\u4ECD\u4F1A\u663E\u793A\u3002",
  "cursorSet.names": "\u540D\u79F0\u7684\u4F7F\u7528\u5904\u548C\u5B9A\u4E49",
  "cursorSet.names.about": "\u53CC\u51FB\u540D\u79F0\u4F1A\u6807\u51FA\u4F7F\u7528\u5B83\u7684\u5730\u65B9\uFF1B\u5173\u95ED\u201C\u62D6\u9009\u540E\u89E3\u91CA\u201D\u65F6\uFF0C\u8FD8\u4F1A\u5F15\u5BFC\u5230\u5B9A\u4E49\u3002\u70B9\u51FB\u6539\u52A8\u8FC7\u7684\u503C\u4F1A\u663E\u793A\u6539\u52A8\u524D\u540E\u3002",
  "cursorSet.answers": "\u6536\u5230\u56DE\u7B54\u65F6\u663E\u793A",
  "cursorSet.answers.about": "\u5728\u4F60\u63D0\u95EE\u7684\u90A3\u4E00\u884C\u7B49\u5F85\uFF0C\u5982\u679C\u56DE\u7B54\u6240\u5728\u7684\u5361\u7247\u4E0D\u5728\u5C4F\u5E55\u4E0A\uFF0C\u5C31\u7528\u6C14\u6CE1\u6253\u5F00\u3002",
  "cursorSet.evidence": "\u6307\u5411\u610F\u89C1\u7684\u4F9D\u636E\u884C",
  "cursorSet.evidence.about": "\u610F\u89C1\u6240\u6307\u7684\u884C\u4E0D\u5728\u5C4F\u5E55\u4E0A\u65F6\u63D0\u793A\u65B9\u5411\uFF0C\u5230\u8FBE\u540E\u5C06\u5176\u6807\u51FA\u3002",
  "cursorSet.summary": "\u4E00\u884C\u6539\u52A8\u6458\u8981",
  "cursorSet.summary.about": "\u5728\u6539\u52A8\u7684\u4EE3\u7801\u4E0A\u505C\u7559\u7247\u523B\uFF0C\u5C31\u4F1A\u7528\u4E00\u884C\u544A\u8BC9\u4F60\u6539\u4E86\u4EC0\u4E48\u3002",
  "cursorSet.next": "\u63A5\u4E0B\u6765\u770B\u54EA\u91CC",
  "cursorSet.next.about": "\u544A\u8BC9\u4F60\u4ECE\u54EA\u91CC\u5F00\u59CB\u770B\uFF0C\u4EE5\u53CA\u5224\u5B9A\u4E4B\u540E\u53BB\u54EA\u91CC\u3002",
  "cursorSet.use": "\u6700\u8FD1 30 \u5929",
  "cursorSet.use.shown": "\u51FA\u73B0",
  "cursorSet.use.followed": "\u8DDF\u968F",
  "cursorSet.use.closed": "\u5173\u95ED",
  "cursorSet.use.passed": "\u7565\u8FC7",
  "cursorSet.use.took": "\u8DDF\u968F\u5E73\u5747\u7528\u65F6 {seconds} \u79D2\u3002",
  "cursorSet.use.rest": "\u5176\u4F59 {n} \u6B21\u65E0\u6CD5\u5F97\u77E5\u662F\u5426\u8DDF\u968F\u3002",
  "cursorSet.use.keep": "\u4FDD\u7559\u4F7F\u7528\u8BB0\u5F55",
  "cursorSet.use.keep.about": "\u4EC5\u5728\u8FD9\u53F0\u7535\u8111\u4E0A\u4FDD\u7559\u6B21\u6570\u548C\u7528\u65F6\uFF0C\u4FDD\u7559 30 \u5929\u3002\u4E0D\u4FDD\u7559\u4EE3\u7801\u3001\u6587\u4EF6\u540D\u6216\u6587\u5B57\u3002\u5173\u95ED\u540E\uFF0C\u5DF2\u6709\u7684\u8BB0\u5F55\u4E5F\u4F1A\u5220\u9664\u3002",
  "keys.open": "\u66F4\u6539\u5FEB\u6377\u952E\u2026",
  "keys.title": "\u5FEB\u6377\u952E",
  "keys.help": "\u9009\u62E9\u4E00\u4E2A\u6309\u952E\uFF0C\u518D\u6309\u4E0B\u65B0\u6309\u952E\uFF0C\u4F1A\u7ACB\u5373\u66F4\u6539\u3002",
  "keys.search": "\u641C\u7D22\u529F\u80FD\u6216\u6309\u952E",
  "keys.noMatch": "\u6CA1\u6709\u5339\u914D\u7684\u5FEB\u6377\u952E\u3002",
  "keys.move": "\u79FB\u52A8",
  "keys.decide": "\u5224\u65AD",
  "keys.understand": "\u8BB2\u89E3\u4E0E\u63D0\u95EE",
  "keys.view": "\u89C6\u56FE",
  "keys.press": "\u8BF7\u6309\u952E\u2026",
  "keys.hint": "\u8BF7\u6309\u4E0B\u65B0\u6309\u952E\u3002\u6309 Esc \u53D6\u6D88\u3002",
  "keys.refused": "{why}\u6309 Esc \u53D6\u6D88\u3002",
  "keys.change": "\u66F4\u6539\u201C{action}\u201D\u7684\u6309\u952E\uFF0C\u76EE\u524D\u4E3A {key}",
  "keys.changed": "\u5DF2\u66F4\u6539",
  "keys.reset": "\u5C06\u201C{action}\u201D\u6062\u590D\u4E3A\u9ED8\u8BA4\u6309\u952E",
  "keys.remove": "\u79FB\u9664\u201C{action}\u201D\u7684\u6309\u952E",
  "keys.none": "\u6CA1\u6709\u6309\u952E",
  "keys.inUse": "{key} \u5DF2\u7528\u4E8E\u201C{other}\u201D\u3002\u8BF7\u6309\u5176\u4ED6\u6309\u952E\u3002",
  "keys.fixed": "{key} \u5728\u8BC4\u5BA1\u4E2D\u6709\u56FA\u5B9A\u7528\u9014\u3002\u8BF7\u6309\u5176\u4ED6\u6309\u952E\u3002",
  "keys.unusable": "\u65E0\u6CD5\u4F7F\u7528\u6B64\u6309\u952E\u3002\u8BF7\u6309\u5B57\u6BCD\u3001\u7B26\u53F7\u6216 F1\u2013F24\u3002",
  "keys.notSaved": "\u672A\u80FD\u4FDD\u5B58\u6309\u952E\u3002\u8BF7\u91CD\u8BD5\u3002",
  "keys.saved": "{action}\uFF1A{key}",
  "keys.allReset": "\u6240\u6709\u6309\u952E\u5DF2\u6062\u590D\u4E3A\u9ED8\u8BA4\u3002",
  "keys.orcaFirst": "{key} \u7B49\u7531 Orca \u4F18\u5148\u4F7F\u7528\u7684\u6309\u952E\u65E0\u6CD5\u8BBE\u7F6E\u3002",
  "keys.resetAll": "\u5168\u90E8\u6062\u590D\u9ED8\u8BA4",
  "keys.resetConfirm": "\u518D\u6309\u4E00\u6B21\u4EE5\u6062\u590D {n} \u4E2A\u6309\u952E",
  "keys.taken": "{action}\uFF1A\u6CA1\u6709\u6309\u952E\u3002{key} \u5DF2\u7528\u4E8E\u201C{other}\u201D\u3002",
  "keys.unread": "{action}\uFF1A\u8BBE\u7F6E\u4E2D\u7684\u201C{text}\u201D\u65E0\u6CD5\u4F7F\u7528\u3002{key, select, none {} other {\u76EE\u524D {key} \u53EF\u7528\u3002}}",
  "bar.status": "{selected, plural, =0 {} other {\u5DF2\u9009 # \u6761 \xB7 }}\u5DF2\u5224\u65AD {decided} \xB7 \u5269\u4F59 {left}",
  "bar.starting": "\u51C6\u5907\u4E2D\uFF1A{names}",
  "bar.starting.file": "\u8BC4\u5BA1\u6587\u4EF6",
  "cost.label": "\u9884\u4F30\u8D39\u7528",
  "cost.estimate": "\u57FA\u4E8E claude CLI \u62A5\u544A\u7684 API \u6807\u4EF7\u4F30\u7B97\u3002\u8BA2\u9605\u5957\u9910\u4E0B\u5E76\u975E\u5B9E\u9645\u8D26\u5355\u3002",
  "cost.aria": "\u9884\u4F30\u8D39\u7528\u660E\u7EC6",
  "cost.head": "\u9884\u4F30\u8D39\u7528 {usd}",
  "cost.col.model": "\u6A21\u578B",
  "cost.col.calls": "\u8C03\u7528",
  "cost.col.tokens": "\u4EE4\u724C",
  "cost.col.cache": "\u7F13\u5B58",
  "cost.col.time": "\u65F6\u95F4",
  "cost.col.cost": "\u8D39\u7528",
  "cost.warm": "\u542B\u9884\u70ED {n} \u6B21 {usd}",
  "cost.seconds": "{s} \u79D2",
  "cost.none": "\u8FD8\u6CA1\u6709\u6A21\u578B\u8C03\u7528\u3002",
  "cost.where": "{estimate} \u6309\u8BC4\u5BA1\u6587\u4EF6\u7D2F\u8BA1\uFF0C\u4EC5\u4FDD\u5B58\u5728\u672C\u8BBE\u5907\u4E0A\u3002",
  "source.cursor": "\u5149\u6807",
  "source.cursor\xB7pr": "\u5149\u6807 \xB7 PR",
  "source.explain": "\u8BB2\u89E3",
  "source.investigate": "\u6838\u5B9E",
  "source.skills": "\u5BA1\u67E5\u6280\u80FD\u5217\u8868",
  "source.other": "\u5176\u4ED6",
  "source.review": "\u8BC4\u5BA1\u667A\u80FD\u4F53",
  "source.fix": "\u4FEE\u590D\u667A\u80FD\u4F53",
  "summary.handOff": "\u4EA4\u7ED9\u667A\u80FD\u4F53",
  "summary.accepted": "\u5DF2\u63A5\u53D7",
  "summary.dismissed": "\u5DF2\u9A73\u56DE",
  "summary.comments": "\u8BC4\u8BBA",
  "summary.undecided": "\u5F85\u5224\u65AD",
  "summary.unseen": "\u672A\u67E5\u770B\u7684\u6587\u4EF6 {n} \u4E2A",
  "summary.suggested": "\u542B\u5EFA\u8BAE\u53D8\u66F4 {n} \u6761",
  "summary.undecidedJump": "\u8DF3\u8F6C\u5230\u7B2C\u4E00\u6761\u53D1\u73B0",
  "summary.showFiles": "\u67E5\u770B {n} \u4E2A\u6587\u4EF6",
  "summary.nextUnchecked": "\u4E0B\u4E00\u4E2A\u672A\u67E5\u770B\u7684\u6587\u4EF6",
  "panel.widthAria": "\u5217\u8868\u5BBD\u5EA6",
  "panel.widthTitle": "\u62D6\u52A8\u8C03\u6574\u5BBD\u5EA6",
  "panel.seenFiles": "\u5DF2\u67E5\u770B\u6587\u4EF6 {seen}/{total}",
  "panel.cleanOpen": "\u6253\u5F00\u65E0\u610F\u89C1\u6587\u4EF6\u5217\u8868",
  "panel.count": "\u5F85\u5224\u65AD \xB7 \u7B49\u5F85\u667A\u80FD\u4F53 {agent} \xB7 \u5DF2\u5224\u65AD {done}",
  "row.places": "\u540C\u4E00\u539F\u56E0 {n} \u5904 \xB7 {files}",
  "row.verify": "\u25D0 \u9700\u8981\u786E\u8BA4\u4FEE\u590D",
  "row.answered": "\u2022 \u65B0\u56DE\u7B54",
  "row.waiting": "\u22EF \u7B49\u5F85\u667A\u80FD\u4F53\u56DE\u7B54",
  "sec.done": "\u5DF2\u5B8C\u6210 {n}",
  "sec.allDone": "\u2713 {level} {n} \u6761\u5DF2\u5168\u90E8\u5224\u65AD",
  "fold.decided": "\u5DF2\u5224\u65AD",
  "fold.drafts": "\u5F85\u4EA4\u4ED8 {n}",
  "fold.clean": "\u65E0\u610F\u89C1\u7684\u6587\u4EF6",
  "clean.unseen": "\u672A\u67E5\u770B {n}",
  "clean.allSeen": "\u5168\u90E8\u5DF2\u67E5\u770B",
  "clean.seen": "\u5DF2\u67E5\u770B",
  "cursor.tag": "\u667A\u80FD\u4F53",
  "cursor.basisHead": "\u4F9D\u636E\uFF08\u5F15\u81EA diff\uFF0C\u975E\u751F\u6210\uFF09",
  "cursor.detailKeys": "Esc \u5173\u95ED \xB7 \u6309 Tab \u518D\u6309 Enter\uFF0C\u6216\u70B9\u51FB\u5F15\u6587 = \u8DF3\u5230\u8BE5\u884C",
  "cursor.quieter": "\u8FD9\u4E2A PR \u6211\u4F1A\u5B89\u9759\u4E00\u4E9B",
  "cursor.preparing": "\u51C6\u5907\u4E2D",
  "cursor.noCli": "\u65E0\u6CD5\u4F7F\u7528 claude CLI",
  "cursor.rulesOnly": "\u5149\u6807\uFF1A\u4EC5\u57FA\u672C\u5F15\u5BFC",
  "cursor.rulesOnlyTitle": "{reason}\u3002\u5149\u6807\u53EA\u63D0\u4F9B\u57FA\u672C\u5F15\u5BFC",
  "cursor.explaining": "\u6B63\u5728\u751F\u6210\u8BB2\u89E3\u2026{what, select, none {} other { \xB7 {what}}}{n, plural, =0 {} =1 {} other {\uFF08\u7B2C {n} \u6B21\uFF09}}",
  "start.finding": "\u5148\u770B\u8FD9\u6761\u53D1\u73B0\uFF1F",
  "cursor.testGap": "{symbol}\uFF1A\u6CA1\u6709\u5BF9\u5E94\u7684\u6D4B\u8BD5\u53D8\u66F4",
  "cursor.testGapReason": "\u67E5\u770B\u662F\u5426\u6709\u8986\u76D6\u8FD9\u6BB5\u4EE3\u7801\u7684\u6D4B\u8BD5\u53D8\u66F4\u3002",
  "start.title": "\u4ECE\u8FD9\u91CC\u5F00\u59CB\u770B\uFF1F",
  "start.keys": "\u70B9\u51FB = \u8DF3\u8F6C \xB7 {n, plural, =1 {1} other {1\u2013#}} \xB7 Esc \u4E0D\u518D\u663E\u793A",
  "selectionMarks.title": "\u89E3\u91CA\u663E\u793A",
  "selectionMarks.label": "\u89E3\u91CA\uFF1A{mode}",
  "selectionMarks.tooltip": "\u9009\u62E9\u5982\u4F55\u5728\u62D6\u9009\u7684\u4EE3\u7801\u4E0A\u663E\u793A\u89E3\u91CA ({key.marks})",
  "selectionMarks.count": "{n} \u6761\u89E3\u91CA",
  "selectionMarks.off": "\u5173\u95ED",
  "selectionMarks.dot": "\u5706\u70B9",
  "selectionMarks.highlight": "\u9AD8\u4EAE",
  "selectionMarks.guide": "\u89E3\u91CA\u7684\u663E\u793A\u65B9\u5F0F\u4E5F\u5728\u8FD9\u91CC\u66F4\u6539\uFF08{key.marks}\uFF09\u3002",
  "selectionMarks.changed": "\u4EE3\u7801\u5DF2\u66F4\u6539",
  "help.again": "\u518D\u770B\u4E00\u904D\u4F7F\u7528\u8BF4\u660E",
  "level.label": "\u5149\u6807\u5F15\u5BFC",
  "level.button": "\u5149\u6807\u5F15\u5BFC\uFF1A{level}",
  "level.title": "\u5149\u6807\u5F15\u5BFC\u7A0B\u5EA6\uFF1A{level} ({key.guideLevel})",
  "level.off": "\u5173\u95ED",
  "level.quiet": "\u6700\u5C11",
  "level.normal": "\u6807\u51C6",
  "level.active": "\u8BE6\u7EC6",
  "level.help.off": "\u9690\u85CF\u5149\u6807",
  "level.help.quiet": "\u4EC5\u5728\u4F9D\u636E\u4E0D\u5728\u5C4F\u5E55\u5185\u3001\u957F\u65F6\u95F4\u505C\u987F\u548C\u7ED3\u675F\u65F6",
  "level.help.normal": "\u6253\u5F00\u610F\u89C1\u65F6\u548C\u6BCF\u6B21\u5224\u65AD\u540E\u4E5F\u4F1A\u63D0\u793A",
  "level.help.active": "\u8FD8\u5305\u62EC\u8FDB\u5EA6\u5C0F\u7ED3\u548C\u4F9D\u636E\u9AD8\u4EAE",
  "hint.btn.accept": "{key.accept} \xB7 \u63A5\u53D7\u5E76\u8FDB\u5165\u4E0B\u4E00\u6761",
  "hint.btn.dismiss": "{key.dismiss} \xB7 \u9A73\u56DE\uFF08\u7406\u7531 1/2/3\uFF09",
  "hint.btn.ask": "{key.comment} \xB7 \u8BC4\u8BBA\uFF08\u95EE\u9898\u6216\u5907\u6CE8\uFF09",
  "hint.btn.explain": "{key.explain} \xB7 \u5206\u6B65\u8BB2\u89E3",
  "hint.btn.more": "{key.ask} \xB7 \u63D0\u95EE\u6216\u8BF7\u6C42\u6838\u5B9E",
  "hint.bar.send": "\u2318\u21B5 \xB7 \u5B8C\u6210\u8BC4\u5BA1",
  "cue.levelGuide": "\u5149\u6807\u63D0\u793A\u592A\u591A\u65F6\uFF0C\u53EF\u4EE5\u5728\u8FD9\u91CC\u7684\u89C6\u56FE\u8BBE\u7F6E\u4E2D\u9009\u300C\u6700\u5C11\u300D\u6216\u300C\u5173\u95ED\u300D\uFF08{key.guideLevel}\uFF09\u3002",
  "cue.evidence": "\u4F9D\u636E",
  "cue.unsure": "\u4E0D\u786E\u5B9A\u7684\u8BDD\uFF0C\u6309 {key.comment} \u7559\u8A00\u63D0\u95EE",
  "cue.lines": "\u4F9D\u636E\u884C\u5728\u8FD9\u91CC\u3002\u5BF9\u5C31\u6309 {key.accept}\uFF0C\u4E0D\u5BF9\u5C31\u6309 {key.dismiss}",
  "cue.allDone": "\u5DF2\u5168\u90E8\u5224\u65AD\u3002\u6309 \u2318\u21B5 \u5B8C\u6210\u8BC4\u5BA1",
  "cue.left": "\u8FD8\u5269 {n} \u6761",
  "cue.filesAway": "{arrow} {edge, select, top {\u4E0A\u65B9} other {\u4E0B\u65B9}} {n} \u4E2A\u6587\u4EF6",
  "cue.linesAway": "{arrow} {n} \u884C",
  "cue.jump": "\u6309 Enter \u8DF3\u8F6C",
  "cue.retryFixed": "\u91CD\u8BD5\u6B21\u6570\u5728\u8FD9\u91CC\u88AB\u56FA\u5B9A",
  "cue.twoLines": "\u8FD9\u4E24\u884C\u5C31\u662F\u4F9D\u636E",
  "cue.askC": "\u4E0D\u660E\u767D\u7684\u8BDD\uFF0C\u6309 {key.comment} \u63D0\u95EE",
  "cue.uses": "{n} \u5904\u4F7F\u7528",
  "cue.useOne": "{n} \u5904\u4F7F\u7528\u4E4B\u4E00",
  "cue.flagged": "\u8FD9\u6BB5\u662F\u6307\u51FA\u95EE\u9898\u7684\u8303\u56F4",
  "color.title": "\u5149\u6807\u989C\u8272",
  "color.purple": "\u7D2B\u8272",
  "color.blue": "\u84DD\u8272",
  "color.teal": "\u9752\u8272",
  "color.green": "\u7EFF\u8272",
  "color.amber": "\u7425\u73C0\u8272",
  "color.orange": "\u6A59\u8272",
  "color.pink": "\u7C89\u8272",
  "color.accent": "\u4E3B\u9898\u5F3A\u8C03\u8272",
  "cue.usesDef": "{n} \u5904\u4F7F\u7528 \xB7 \u8F6C\u5230\u5B9A\u4E49",
  "cue.value": "\u4E4B\u524D {was} \u2192 \u73B0\u5728 {now}",
  "cue.keyValue": "{key}\uFF1A\u4E4B\u524D {was} \u2192 \u73B0\u5728 {now}",
  "cue.findingHere": "\u8FD9\u4E9B\u884C\u7684\u610F\u89C1\uFF1A{title}",
  "cue.ref": "\u63D0\u5230\u7684\u4F4D\u7F6E\uFF1A{place}",
  "select.explanation": "\u9009\u533A\u8BF4\u660E",
  "select.reading": "\u8BFB\u53D6\u4E2D\u2026",
  "select.explainAgain": "\u91CD\u65B0\u89E3\u91CA",
  "select.retry": "\u91CD\u8BD5",
  "select.trace": "\u4E3A\u4EC0\u4E48\u5728\u8FD9\u91CC\uFF1F",
  "select.noHistory": "\u672A\u627E\u5230\u5386\u53F2\u8BB0\u5F55",
  "select.askAgent": "\u5411\u667A\u80FD\u4F53\u63D0\u95EE",
  "select.noAnswer": "\u65E0\u6CD5\u83B7\u53D6\u8BF4\u660E\u3002",
  "select.partial": "\u53EA\u8BFB\u53D6\u4E86\u9009\u4E2D\u5185\u5BB9\u7684\u4E00\u90E8\u5206\u3002",
  "select.accepted": "\u5DF2\u63A5\u53D7",
  "select.dismissed": "\u5DF2\u9A73\u56DE",
  "select.ask": "\u5C31\u6240\u9009\u4EE3\u7801\u63D0\u95EE",
  "select.askTitle": "\u5F15\u7528\u6240\u9009\u6587\u672C\u6253\u5F00\u63D0\u95EE ({key.ask})",
  "tut.1": "\u6709 {n} \u6761\u610F\u89C1\u9700\u8981\u5224\u65AD\u3002\u6211\u4F1A\u4ECE\u6700\u91CD\u8981\u7684\u5F00\u59CB\u4F9D\u6B21\u5C55\u793A {step} \xB7 Esc \u8DF3\u8FC7",
  "tut.drag": "\u50CF\u8FD9\u6837\u62D6\u9009\u60F3\u4E86\u89E3\u7684\u4EE3\u7801\uFF0C\u667A\u80FD\u4F53\u4F1A\u9A6C\u4E0A\u89E3\u91CA {step} \xB7 Esc \u8DF3\u8FC7",
  "tut.ask": "\u60F3\u8FDB\u4E00\u6B65\u4E86\u89E3\uFF1F\u6309 {key.ask} \u6216\u4EE3\u7801\u65C1\u7684\u95EE\u53F7\u56FE\u6807\uFF0C\u5C31\u8FD9\u6BB5\u4EE3\u7801\u63D0\u95EE {step}",
  "tut.question": "\u4E3A\u4EC0\u4E48\u9700\u8981\u8FD9\u6BB5\u4EE3\u7801\uFF1F",
  "tut.example": "\u5DF2\u586B\u5165\u4E00\u4E2A\u793A\u4F8B\u95EE\u9898\u3002\u53D1\u9001\u540E\uFF0C\u56DE\u7B54\u4F1A\u663E\u793A\u5728\u8FD9\u91CC\u3002\u53EA\u60F3\u7EC3\u4E60\u7684\u8BDD\uFF0C\u6309 Esc \u5173\u95ED {step}",
  "tut.own": "\u53D1\u9001\u540E\uFF0C\u56DE\u7B54\u4F1A\u663E\u793A\u5728\u8FD9\u91CC {step}",
  "tut.2": "\u610F\u89C1\u662F\u9488\u5BF9\u8FD9\u4E00\u884C\u7684\u8BBA\u70B9\u3002\u770B\u4EE3\u7801\u5224\u65AD\u5B83\u662F\u5426\u6210\u7ACB {step}",
  "tut.3": "\u6210\u7ACB\u6309 {key.accept} \u63A5\u53D7\uFF0C\u5426\u5219\u6309 {key.dismiss} \u9A73\u56DE\u3002\u73B0\u5728\u8BD5\u7740\u6309\u4E00\u4E2A {step}",
  "tut.4": "\u5DF2\u8FDB\u5165\u4E0B\u4E00\u6761\u610F\u89C1\u3002\u6309\u9519\u4E86\u53EF\u4EE5\u6309 {key.undo} \u64A4\u9500 {step}",
  "tut.comment": "\u4E0D\u786E\u5B9A\u7684\u8BDD\u6309 {key.comment} \u5199\u8BC4\u8BBA\u3002\u6309\u201C\u53D1\u5E03\u5E76\u4EA4\u4ED8\u201D\u540E\uFF0C\u5728\u667A\u80FD\u4F53\u56DE\u7B54\u524D\u610F\u89C1\u4E0A\u4F1A\u663E\u793A\u201C\u7B49\u5F85\u667A\u80FD\u4F53\u56DE\u7B54\u201D {step}",
  "tut.focus": "\u60F3\u53EA\u9AD8\u4EAE\u5F53\u524D\u9700\u8981\u770B\u7684\u5730\u65B9\uFF0C\u8BF7\u6309 {key.focusView}\uFF0C\u6216\u5728\u8FD9\u91CC\u7684\u89C6\u56FE\u8BBE\u7F6E\u4E2D\u5F00\u542F\u3002\u518D\u6309\u4E00\u6B21 {key.focusView} \u5373\u53EF\u5173\u95ED {step}",
  "tut.5": "\u5168\u90E8\u5224\u65AD\u540E\uFF0C\u5728\u8FD9\u91CC\u5B8C\u6210\u8BC4\u5BA1\u3002\u6309 {key.guide} \u53EF\u518D\u770B\u4F7F\u7528\u8BF4\u660E {step}",
  "tut.pr.files": "\u8FD9\u4E9B\u662F\u6539\u52A8\u7684\u6587\u4EF6\u3002{key.nextFile}/{key.previousFile} \u5207\u6362\uFF0C\u6309 {key.viewed} \u6216\u52FE\u9009\u201C\u5DF2\u67E5\u770B\u201D\u5728 GitHub \u4E0A\u6807\u8BB0\u4E3A\u5DF2\u67E5\u770B {step} \xB7 Esc \u8DF3\u8FC7",
  "tut.pr.plus": "\u628A\u9F20\u6807\u79FB\u5230\u884C\u53F7\u4E0A\u4F1A\u51FA\u73B0 +\uFF0C\u70B9\u51FB\u6216\u62D6\u8FC7\u591A\u884C\u5373\u53EF\u5199\u8BC4\u8BBA {step}",
  "tut.pr.threads": "\u8FD9\u91CC\u6C47\u96C6\u4E86 PR \u7684\u8BC4\u8BBA\u3001\u8BC4\u5BA1\u548C\u8BA8\u8BBA\u3002\u70B9\u51FB\u8BA8\u8BBA\u7684\u4F4D\u7F6E\u5373\u53EF\u5728\u4EE3\u7801\u4E2D\u67E5\u770B\uFF0C\u5E76\u5728\u90A3\u91CC\u56DE\u590D\u6216\u89E3\u51B3 {step}",
  "tut.pr.submit": "\u65B0\u8BC4\u8BBA\u5148\u4F5C\u4E3A\u5F85\u63D0\u4EA4\u4FDD\u5B58\uFF0C\u5728\u8FD9\u91CC\u4F5C\u4E3A\u4E00\u6B21\u8BC4\u5BA1\u63D0\u4EA4\uFF1A\u8BC4\u8BBA\u3001\u6279\u51C6\u6216\u8BF7\u6C42\u4FEE\u6539 {step}",
  "tut.pr.agent": "\u4E3A\u8FD9\u4E2A PR \u6253\u5F00\u667A\u80FD\u4F53\u4F1A\u8BDD\uFF0C\u5411\u5B83\u63D0\u95EE\u6216\u8BA9\u5B83\u4FEE\u590D {step}",
  "tut.pr.open": "\u6309 \u2318\u2325G \u6253\u5F00\u5176\u4ED6\u62C9\u53D6\u8BF7\u6C42\u3002\u6309 {key.guide} \u53EF\u518D\u770B\u4F7F\u7528\u8BF4\u660E {step}",
  "fix.fixed": "\u65B0\u4FEE\u590D",
  "fix.ok": "\u786E\u8BA4\u4FEE\u590D",
  "fix.reopen": "\u8981\u6C42\u91CD\u65B0\u4FEE\u590D",
  "fix.okDone": "\u5DF2\u786E\u8BA4\u4FEE\u590D",
  "fix.reopenedDone": "\u5DF2\u8981\u6C42\u91CD\u65B0\u4FEE\u590D",
  "fix.say": "\u67E5\u770B\u667A\u80FD\u4F53\u7684\u4FEE\u590D\uFF0C\u7136\u540E\u786E\u8BA4\u6216\u8981\u6C42\u91CD\u65B0\u4FEE\u590D\u3002",
  "fix.noChange": "\u65E0\u9700\u66F4\u6539\uFF1A{reason}",
  "fix.sayNoChange": "\u667A\u80FD\u4F53\u6CA1\u6709\u505A\u4EFB\u4F55\u6539\u52A8\u3002\u540C\u610F\u5C31\u786E\u8BA4\uFF0C\u5426\u5219\u8981\u6C42\u4FEE\u590D\u3002",
  "fix.okToast": "\u5DF2\u786E\u8BA4\u4FEE\u590D\u3002",
  "fix.reopenToast": "\u4E0B\u6B21\u4EA4\u4ED8\u65F6\u4F1A\u9000\u56DE\u7ED9\u667A\u80FD\u4F53\u3002",
  "delta.since": "\u4E0A\u6B21\u67E5\u770B\u4E4B\u540E",
  "delta.fixed": "\u65B0\u4FEE\u590D {n}",
  "delta.answered": "\u65B0\u56DE\u7B54 {n}",
  "delta.outside": "\u6307\u6458\u4E4B\u5916\u7684\u53D8\u66F4 {n} \u884C",
  "delta.next": "\u4E0B\u4E00\u4E2A\u65B0\u5185\u5BB9 ({n})",
  "delta.clear": "\u5168\u90E8\u6807\u4E3A\u5DF2\u770B",
  "delta.outsideAt": "\u6307\u6458\u4E4B\u5916\u7684\u53D8\u66F4 \xB7 {path}:{line} (+{adds} \u2212{dels})",
  "delta.outsideCut": "\u6307\u6458\u4E4B\u5916\u7684\u53D8\u66F4 \xB7 {path}:{line} \xB7 \u592A\u5927\uFF0C\u65E0\u6CD5\u5728\u6B64\u663E\u793A",
  "checks.pass": "\u68C0\u67E5\u901A\u8FC7",
  "checks.skipped": "\u68C0\u67E5\u5DF2\u8DF3\u8FC7",
  "checks.fail": "{n} \u9879\u68C0\u67E5\u5931\u8D25",
  "checks.pending": "\u68C0\u67E5\u8FDB\u884C\u4E2D",
  "checks.aria": "\u9879\u76EE\u68C0\u67E5",
  "checks.agent": "\u7531\u4FEE\u590D\u667A\u80FD\u4F53\u8FD0\u884C \xB7 {time}",
  "checks.agentEarlier": "\u7531\u4FEE\u590D\u667A\u80FD\u4F53\u5728\u8F83\u65E9\u7684\u63D0\u4EA4\u4E0A\u8FD0\u884C \xB7 {time}",
  "checks.earlier": "\u8F83\u65E9\u63D0\u4EA4\u7684\u68C0\u67E5",
  "checks.github": "GitHub \xB7 {head} \u7684 PR",
  "checks.noGh": "\u672A\u627E\u5230 gh\uFF0C\u65E0\u6CD5\u663E\u793A GitHub \u68C0\u67E5\u3002",
  "checks.st.pass": "\u901A\u8FC7",
  "checks.st.fail": "\u5931\u8D25",
  "checks.st.pending": "\u8FDB\u884C\u4E2D",
  "checks.st.skipped": "\u5DF2\u8DF3\u8FC7",
  "bulk.desc": "\u53EF\u4EE5\u4E00\u8D77\u5224\u65AD\u7684\u610F\u89C1",
  "bulk.descInfo": "\u65E0\u9700\u4FEE\u590D\u7684\u610F\u89C1",
  "bulk.accept": "\u5168\u90E8\u63A5\u53D7\uFF08{n} \u6761\uFF09",
  "bulk.dismiss": "\u5168\u90E8\u9A73\u56DE\uFF08{n} \u6761\uFF09\u2026",
  "section.fix": "\u9700\u8981\u4FEE\u590D",
  "section.decide": "\u9700\u8981\u51B3\u5B9A",
  "section.note": "\u53C2\u8003",
  "section.together": "\u4EC5\u4E3A\u53EF\u80FD",
  "section.outside": "\u53D8\u66F4\u8303\u56F4\u5916\u770B\u5230\u7684",
  "outside.desc": "\u65E0\u9700\u5224\u65AD",
  "part.background": "\u80CC\u666F",
  "part.what": "\u53D1\u751F\u4EC0\u4E48",
  "part.result": "\u7ED3\u679C",
  "part.fix": "\u5982\u4F55\u4FEE\u590D",
  "part.edit": "\u5EFA\u8BAE\u7F16\u8F91 \xB7 {place}",
  "basis.rule": "\u89C4\u5219",
  "basis.requirement": "\u9700\u6C42",
  "basis.scenario": "\u573A\u666F",
  "basis.open": "\u6253\u5F00\u6307\u5357",
  "conf.plausible": "\u672A\u6838\u5B9E",
  "conf.plausibleTitle": "\u8BC4\u5BA1\u8005\u672A\u6838\u5B9E\u6B64\u610F\u89C1",
  "agreed.badge": "{who} \u4E5F\u6307\u51FA",
  "agreed.title": "{who} \u4E5F\u6307\u51FA\u4E86\u8FD9\u4E00\u70B9",
  "row.revisit": "\u91CD\u65B0\u51B3\u5B9A",
  "revisit.line": "\u6B64\u524D\u7684\u51B3\u5B9A\uFF1A{decision}\uFF08{commit}\uFF09\u3002\u4E4B\u540E\u6B64\u5904\u6709\u6539\u52A8\u3002",
  "revisit.similarHead": "\u6B64\u524D\u7684\u51B3\u5B9A",
  "revisit.similar": "\u4F60\u5728\u6B64\u5904\u5BF9\u7C7B\u4F3C\u610F\u89C1\u505A\u8FC7\u51B3\u5B9A\uFF1A\u201C{title}\u201D \u2014 {decision}\u3002\u8FD9\u53EF\u80FD\u662F\u53E6\u4E00\u4E2A\u95EE\u9898\u3002",
  "revisit.dismissed": "\u5DF2\u9A73\u56DE\uFF08{reason}\uFF09",
  "revisit.chose": "\u9009\u62E9\u4E86\u201C{choice}\u201D",
  "decide.say": "\u8BF7\u9009\u62E9\u4E00\u9879",
  "status.chosen": "\u2713 \u5DF2\u9009\u62E9\uFF1A{choice}",
  "toast.chosen": "\u5DF2\u9009\u62E9\uFF1A{choice} \xB7 \u6309 {key.undo} \u64A4\u9500",
  "fix.serves": "\u2192 {title}",
  "fix.reason": "\u4E0E\u610F\u89C1\u65E0\u5173\u7684\u6539\u52A8\uFF1A{reason}",
  "fix.unexplained": "\u6CA1\u6709\u8BF4\u660E\u7684\u6539\u52A8",
  "cue.looseFix": "\u8FD9\u5904\u6539\u52A8\u4E0D\u5BF9\u5E94\u4EFB\u4F55\u610F\u89C1",
  "head.whatItDoes": "\u6B64\u53D8\u66F4\u505A\u4E86\u4EC0\u4E48",
  "head.verdict": "\u7ED3\u8BBA",
  "head.notChecked": "\u672A\u80FD\u6838\u5B9E",
  "head.aria": "\u8BC4\u5BA1\u6458\u8981",
  "welcome.title": "\u60F3\u5148\u5BA1\u67E5\u4EC0\u4E48\uFF1F",
  "welcome.desc": "\u6253\u5F00 GitHub PR\uFF0C\u6216\u8BF7\u4EE3\u7406\u5BA1\u67E5\u4F60\u7684\u6539\u52A8\u3002",
  "welcome.github": "\u67E5\u770B GitHub PR",
  "welcome.ghDesc": "\u76F4\u63A5\u5728 Verdict \u4E2D\u6253\u5F00\u3002",
  "welcome.agent": "\u8BF7\u4EE3\u7406\u5BA1\u67E5",
  "welcome.agentDesc": "\u5BA1\u67E5\u6B64\u5206\u652F\u7684\u6539\u52A8\uFF0C\u5E76\u5728\u8FD9\u91CC\u67E5\u770B\u7ED3\u679C\u3002",
  "welcome.checking": "\u6B63\u5728\u68C0\u67E5\u2026",
  "welcome.ghReady": "GitHub CLI \u5DF2\u767B\u5F55",
  "welcome.recheck": "\u91CD\u65B0\u68C0\u67E5",
  "welcome.ghAuth": "gh \u672A\u767B\u5F55 GitHub\u3002\u8BF7\u5728\u7EC8\u7AEF\u8FD0\u884C gh auth login\uFF0C\u7136\u540E\u70B9\u51FB\u201C{recheck}\u201D\u3002",
  "welcome.ghMissing": "\u672A\u5B89\u88C5 GitHub CLI (gh)\u3002\u8BF7\u5728\u7EC8\u7AEF\u8FD0\u884C brew install gh \u5B89\u88C5\uFF0C\u518D\u8FD0\u884C gh auth login\uFF0C\u7136\u540E\u70B9\u51FB\u201C{recheck}\u201D\u3002",
  "welcome.prInput": "PR \u94FE\u63A5\u6216\u7F16\u53F7",
  "welcome.open": "\u6253\u5F00",
  "welcome.start": "\u4F7F\u7528 {agent} \u5F00\u59CB\u5BA1\u67E5",
  "welcome.target": "\u5206\u652F {branch} \xB7 \u6539\u52A8\u6587\u4EF6 {count} \u4E2A",
  "welcome.noGit": "\u6B64\u5DE5\u4F5C\u533A\u4E0D\u5728 Git \u4ED3\u5E93\u4E2D\u3002",
  "welcome.noChanges": "\u6B64\u5206\u652F\u6CA1\u6709\u53EF\u5BA1\u67E5\u7684\u6539\u52A8\u3002",
  "welcome.working": "\u6B63\u5728\u5BA1\u67E5\u2026",
  "welcome.openReview": "\u6253\u5F00\u5BA1\u67E5",
  "welcome.keys": "\u5BA1\u67E5\u5FEB\u6377\u952E",
  "welcome.reopen": "\u5728\u547D\u4EE4\u9762\u677F\u8FD0\u884C {command} \u53EF\u91CD\u65B0\u6253\u5F00",
  "welcome.docs": "\u9605\u8BFB\u4F7F\u7528\u6307\u5357",
  "gh.err.noGh": "\u672A\u5B89\u88C5 GitHub CLI (gh)\u3002\u8BF7\u5148\u5B89\u88C5 (brew install gh)\uFF0C\u518D\u8FD0\u884C gh auth login\u3002",
  "gh.err.auth": "gh \u672A\u767B\u5F55 GitHub\u3002\u8BF7\u5728\u7EC8\u7AEF\u8FD0\u884C gh auth login\uFF0C\u7136\u540E\u5237\u65B0\u3002",
  "gh.err.sso": "\u7EC4\u7EC7\u7684 SAML \u5355\u70B9\u767B\u5F55\u62E6\u622A\u4E86 gh \u7684\u4EE4\u724C\u3002\u8BF7\u4E3A\u8BE5\u7EC4\u7EC7\u6388\u6743\u540E\u5237\u65B0: {url}",
  "gh.err.forbidden": "GitHub \u62D2\u7EDD\u4E86: {detail}",
  "gh.err.notFound": "\u5728 GitHub \u4E0A\u627E\u4E0D\u5230\uFF0C\u6216 gh \u8D26\u53F7\u65E0\u6743\u67E5\u770B: {detail}",
  "gh.err.rateLimited": "GitHub \u901F\u7387\u9650\u5236\u5DF2\u7528\u5B8C\u3002\u8BF7\u5728 {at} \u4E4B\u540E\u91CD\u8BD5\u3002",
  "gh.err.network": "\u65E0\u6CD5\u8FDE\u63A5 GitHub: {detail}",
  "gh.err.invalid": "GitHub \u62D2\u7EDD\u4E86\u8BF7\u6C42: {detail}",
  "gh.err.graphql": "GitHub \u9519\u8BEF: {detail}",
  "gh.err.stale": "PR \u6709\u65B0\u63D0\u4EA4 (head {detail})\u3002\u5199\u5165\u524D\u8BF7\u5148\u5237\u65B0\uFF1B\u4F60\u5199\u7684\u5185\u5BB9\u4F1A\u4FDD\u7559\u3002",
  "gh.err.localAhead": "\u6B64\u8BC4\u5BA1\u7684 diff \u4E0D\u662F PR \u7684 head ({detail})\u3002\u5237\u65B0\u540E\u53EF\u5728 PR \u7684 head \u4E0A\u7EE7\u7EED\uFF08\u5982\u6709\u81EA\u5DF1\u7684\u63D0\u4EA4\uFF0C\u8BF7\u5148\u63A8\u9001\uFF09\uFF1B\u4F60\u5199\u7684\u5185\u5BB9\u4F1A\u4FDD\u7559\u3002",
  "gh.err.unknownOutcome": "\u4E0D\u786E\u5B9A\u662F\u5426\u5DF2\u9001\u8FBE GitHub ({detail})\u3002\u91CD\u65B0\u53D1\u9001\u524D\u8BF7\u5237\u65B0\u786E\u8BA4\uFF1B\u4F60\u5199\u7684\u5185\u5BB9\u4F1A\u4FDD\u7559\u3002",
  "gh.err.changed": "\u6B64\u5185\u5BB9\u5728\u6B64\u5904\u663E\u793A\u540E\u5DF2\u5728 GitHub \u4E0A\u53D1\u751F\u53D8\u5316\uFF0C\u56E0\u6B64\u672A\u53D1\u9001\u3002\u73B0\u5728\u663E\u793A\u7684\u662F\u6700\u65B0\u72B6\u6001\uFF1A\u8BF7\u786E\u8BA4\u540E\u91CD\u8BD5\u3002\u60A8\u7684\u6587\u5B57\u5DF2\u4FDD\u7559\u3002",
  "gh.err.busy": "\u4E0A\u4E00\u4E2A\u8BF7\u6C42\u4ECD\u5728\u53D1\u9001\u4E2D\u3002",
  "gh.err.noPr": "\u8BE5\u5206\u652F\u5728 GitHub \u4E0A\u6CA1\u6709\u62C9\u53D6\u8BF7\u6C42\u3002",
  "gh.err.whichPr": "\u65E0\u6CD5\u786E\u5B9A\u6B64\u5206\u652F\u5C5E\u4E8E\u54EA\u4E2A PR\uFF1A{detail}\u3002{gone, select, none {} other {\u60A8\u9009\u8FC7\u7684 {gone} \u5DF2\u4E0D\u518D\u662F\u6B64\u5206\u652F\u7684 PR\u3002}}{full, select, none {} other {{full} \u4E2D\u6765\u81EA\u540C\u540D\u5206\u652F\u7684\u6253\u5F00\u7684 PR \u592A\u591A\uFF0C\u672A\u80FD\u5168\u90E8\u8BFB\u53D6\u3002}}{shown, plural, =0 {} other {\u4EC5\u663E\u793A\u524D # \u4E2A\u9009\u9879\u3002}}\u8BF7\u9009\u62E9\u4E00\u4E2A\uFF0C\u6216\u7528 URL \u6253\u5F00\u3002",
  "gh.err.account": "gh \u73B0\u5728\u4F7F\u7528\u7684\u662F\u8D26\u6237 {detail}\uFF0C\u800C\u4E0D\u662F\u8BFB\u53D6\u6B64 PR \u65F6\u7684\u8D26\u6237\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u3002\u4F60\u5199\u7684\u5185\u5BB9\u4FDD\u7559\u5728\u4E4B\u524D\u7684\u8D26\u6237\u4E0B\uFF1Agh \u518D\u6B21\u4F7F\u7528\u8BE5\u8D26\u6237\u65F6\u4F1A\u91CD\u65B0\u663E\u793A\u5728\u8FD9\u91CC\u3002",
  "gh.err.oldDraft": "\u4F60\u7684\u5F85\u63D0\u4EA4\u8BC4\u5BA1\u662F\u5728\u8F83\u65E7\u7684\u63D0\u4EA4\uFF08{detail}\uFF09\u4E0A\u5F00\u59CB\u7684\uFF0C\u5176\u8BC4\u8BBA\u4F4D\u4E8E\u8BE5\u63D0\u4EA4\u7684\u884C\u4E0A\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u3002\u8BF7\u901A\u8FC7\u201C\u63D0\u4EA4\u8BC4\u5BA1 \u2192 \u653E\u5F03\u201D\u5220\u9664\u5B83\u6216\u5728 GitHub \u4E0A\u63D0\u4EA4\uFF0C\u7136\u540E\u518D\u8BD5\u3002\u4F60\u5199\u7684\u5185\u5BB9\u5DF2\u4FDD\u7559\u3002",
  "gh.err.draftCommit": "GitHub \u6CA1\u6709\u8BF4\u660E\u4F60\u7684\u5F85\u63D0\u4EA4\u8BC4\u5BA1\u4F4D\u4E8E\u54EA\u4E2A\u63D0\u4EA4\u4E0A\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u3002\u8BF7\u901A\u8FC7\u201C\u63D0\u4EA4\u8BC4\u5BA1 \u2192 \u653E\u5F03\u201D\u5220\u9664\u5B83\u6216\u5728 GitHub \u4E0A\u63D0\u4EA4\uFF0C\u7136\u540E\u518D\u8BD5\u3002\u4F60\u5199\u7684\u5185\u5BB9\u5DF2\u4FDD\u7559\u3002",
  "gh.err.draftLarge": "\u4F60\u7684\u5F85\u63D0\u4EA4\u8BC4\u5BA1\u6709 {detail} \u6761\u8BC4\u8BBA\uFF0C\u8D85\u8FC7 Verdict \u4E00\u6B21\u8BFB\u53D6\u80FD\u6838\u5BF9\u7684\u6570\u91CF\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u3002\u8BF7\u5728 GitHub \u4E0A\u63D0\u4EA4\u6216\u653E\u5F03\u5B83\u3002\u4F60\u5199\u7684\u5185\u5BB9\u5DF2\u4FDD\u7559\u3002",
  "gh.err.mergeChanged": "\u663E\u793A\u4E4B\u540E\uFF0CGitHub \u4E0A\u7684\u5408\u5E76\u6761\u4EF6\u5DF2\u66F4\u6539\uFF0C\u56E0\u6B64\u672A\u5408\u5E76\u3002\u8BF7\u5237\u65B0\u5E76\u786E\u8BA4\u540E\u91CD\u8BD5\u3002",
  "gh.err.mergePolicy": "\u65E0\u6CD5\u8BFB\u53D6 {detail} \u7684\u5408\u5E76\u89C4\u5219\uFF0C\u56E0\u6B64\u4E0D\u63D0\u4F9B\u5408\u5E76\u65B9\u5F0F\u3002",
  "gh.err.mergeBypass": "\u6B64\u8D26\u53F7\u53EF\u4EE5\u7ED5\u8FC7 {detail} \u7684\u89C4\u5219\uFF0C\u4ECE\u8FD9\u91CC\u5408\u5E76\u53EF\u80FD\u4F1A\u5728\u6CA1\u6709\u63D0\u793A\u7684\u60C5\u51B5\u4E0B\u8DF3\u8FC7\u89C4\u5219\u3002\u8BF7\u5728 GitHub \u4E0A\u5408\u5E76\u3002",
  "gh.badUrl": "\u8FD9\u4E0D\u662F\u62C9\u53D6\u8BF7\u6C42\uFF1A\u8BF7\u8F93\u5165 PR URL\u3001owner/repo#123\u3001owner/repo 123 \u6216 123\u3002",
  "gh.noRepo": "gh \u5728\u6B64\u5DE5\u4F5C\u533A\u627E\u4E0D\u5230 GitHub \u4ED3\u5E93\uFF1A\u8BF7\u8F93\u5165 owner/repo#123\u3002",
  "file.renamedFrom": "\u7531 {path} \u91CD\u547D\u540D",
  "moved.to": "\u79FB\u81F3 {place}",
  "moved.from": "\u79FB\u81EA {place}",
  "moved.toFile": "\u79FB\u81F3\u53E6\u4E00\u4E2A\u6587\u4EF6",
  "moved.fromFile": "\u79FB\u81EA\u53E6\u4E00\u4E2A\u6587\u4EF6",
  "moved.toHere": "\u79FB\u81F3\u6B64\u6587\u4EF6\u7684\u53E6\u4E00\u5904",
  "moved.fromHere": "\u79FB\u81EA\u6B64\u6587\u4EF6\u7684\u53E6\u4E00\u5904",
  "moved.changed": "{n} \u884C\u4E2D\u4EC5 {changed} \u884C\u6709\u53D8\u5316",
  "moved.same": "\u6CA1\u6709\u884C\u53D1\u751F\u53D8\u5316",
  "moved.short": "{changed}/{n} \u884C\u53D8\u5316",
  "moved.seeNew": "\u67E5\u770B\u65B0\u4F4D\u7F6E",
  "moved.seeOld": "\u67E5\u770B\u539F\u4F4D\u7F6E",
  "screens.button": "\u754C\u9762 {n}",
  "screens.title": "\u6B64\u6587\u4EF6\u6240\u6539\u754C\u9762\u7684\u524D\u540E\u56FE\u7247",
  "screens.views": "\u6BD4\u8F83\u65B9\u5F0F",
  "screens.view.side": "\u5E76\u6392",
  "screens.view.swipe": "\u6ED1\u52A8",
  "screens.view.changes": "\u6539\u52A8\u5904",
  "screens.before": "\u4E4B\u524D",
  "screens.after": "\u4E4B\u540E",
  "screens.added": "\u65B0\u56FE\u7247\uFF0C\u6CA1\u6709\u4E4B\u524D\u7684\u7248\u672C\u3002",
  "screens.deleted": "\u56FE\u7247\u5DF2\u5220\u9664\uFF0C\u6CA1\u6709\u4E4B\u540E\u7684\u7248\u672C\u3002",
  "screens.areas": "{n} \u5904\u6539\u52A8",
  "screens.same": "\u6CA1\u6709\u53EF\u89C1\u5DEE\u5F02",
  "screens.same.frames": "\u4EC5\u6BD4\u8F83\u7B2C\u4E00\u5E27\uFF1A\u76F8\u540C",
  "screens.same.colours": "\u5FFD\u7565\u7EC6\u5FAE\u989C\u8272\u53D8\u5316\uFF1A\u76F8\u540C",
  "screens.same.both": "\u4EC5\u6BD4\u8F83\u7B2C\u4E00\u5E27\uFF0C\u5FFD\u7565\u7EC6\u5FAE\u989C\u8272\u53D8\u5316\uFF1A\u76F8\u540C",
  "screens.uncompared": "\u65E0\u6CD5\u6BD4\u8F83\u56FE\u7247",
  "screens.split": "\u4E4B\u524D\u4E0E\u4E4B\u540E\u7684\u5206\u754C\u7EBF",
  "screens.previous": "\u4E0A\u4E00\u5F20\u56FE\u7247",
  "screens.next": "\u4E0B\u4E00\u5F20\u56FE\u7247",
  "screens.reading": "\u6B63\u5728\u8BFB\u53D6\u56FE\u7247\u2026",
  "screens.failed": "\u65E0\u6CD5\u8BFB\u53D6\u56FE\u7247\u3002",
  "screens.never": "\u6B64\u56FE\u7247\u65E0\u6CD5\u5728\u8FD9\u91CC\u663E\u793A\u3002Verdict \u53EF\u663E\u793A 5 MiB\u30015000 \u4E07\u50CF\u7D20\u4EE5\u5185\u7684 PNG\u3001JPEG\u3001GIF \u548C WebP\u3002",
  "make.button": "\u751F\u6210\u524D\u540E\u5BF9\u6BD4\u56FE",
  "make.title": "\u7528\u9879\u76EE\u7684 Storybook \u751F\u6210\u7684\u53D8\u66F4\u524D\u540E\u56FE\u7247",
  "make.making": "\u6B63\u5728\u751F\u6210\u56FE\u7247\u2026",
  "make.note": "\u8FD9\u4F1A\u5728\u672C\u673A\u8FD0\u884C\u6B64 PR \u7684\u4EE3\u7801\uFF1A\u5728\u4E34\u65F6\u76EE\u5F55\u4E2D\u5B89\u88C5\u53D8\u66F4\u524D\u540E\u7684\u4F9D\u8D56\u5305\u5E76\u6784\u5EFA Storybook\u3002\u9700\u8981\u51E0\u5206\u949F\uFF0C\u671F\u95F4\u53EF\u4EE5\u7EE7\u7EED\u5BA1\u67E5\u3002",
  "make.reach.mac": "\u6C99\u76D2\u4F1A\u963B\u6B62\u4EE3\u7801\u63A5\u89E6\u4F60\u7684\u5176\u4ED6\u6587\u4EF6\u3001\u767B\u5F55\u4FE1\u606F\u548C\u5176\u4ED6\u7A0B\u5E8F\u3002\u5B89\u88C5\u4F9D\u8D56\u5305\u65F6\uFF0C\u5B83\u53EF\u4EE5\u8BBF\u95EE\u4E92\u8054\u7F51\u548C\u672C\u5730\u7F51\u7EDC\uFF0C\u5E76\u53EF\u80FD\u628A\u6B64 PR \u7684\u6E90\u4EE3\u7801\u548C\u4ECE\u4F60\u7684\u68C0\u51FA\u76EE\u5F55\u590D\u5236\u7684\u4F9D\u8D56\u5305\u53D1\u9001\u51FA\u53BB\u3002\u53EA\u6709\u5728\u4E0D\u8FD0\u884C\u5B89\u88C5\u811A\u672C\u5C31\u65E0\u6CD5\u6784\u5EFA\u65F6\uFF0C\u624D\u4F1A\u8FD0\u884C\u8FD9\u4E9B\u811A\u672C\u3002\u7ED3\u675F\u540E\u53EF\u80FD\u6709\u8FDB\u7A0B\u7559\u5728\u6C99\u76D2\u5185\uFF0C\u4F46\u65E0\u6CD5\u8BBF\u95EE\u7F51\u7EDC\u3002",
  "make.reach.linux": "\u6C99\u76D2\u4F1A\u963B\u6B62\u4EE3\u7801\u63A5\u89E6\u4F60\u7684\u5176\u4ED6\u6587\u4EF6\u548C\u767B\u5F55\u4FE1\u606F\u3002\u5B89\u88C5\u4F9D\u8D56\u5305\u65F6\uFF0C\u5B83\u53EF\u4EE5\u8BBF\u95EE\u4E92\u8054\u7F51\u3001\u672C\u5730\u7F51\u7EDC\u548C\u672C\u673A\u4E0A\u7684\u670D\u52A1\u5668\uFF0C\u5E76\u53EF\u80FD\u628A\u6B64 PR \u7684\u6E90\u4EE3\u7801\u548C\u4ECE\u4F60\u7684\u68C0\u51FA\u76EE\u5F55\u590D\u5236\u7684\u4F9D\u8D56\u5305\u53D1\u9001\u51FA\u53BB\u3002\u53EA\u6709\u5728\u4E0D\u8FD0\u884C\u5B89\u88C5\u811A\u672C\u5C31\u65E0\u6CD5\u6784\u5EFA\u65F6\uFF0C\u624D\u4F1A\u8FD0\u884C\u8FD9\u4E9B\u811A\u672C\u3002",
  "make.run": "\u8FD0\u884C\u5E76\u751F\u6210",
  "make.stop": "\u505C\u6B62",
  "make.meanwhile": "\u4F60\u53EF\u4EE5\u7EE7\u7EED\u5BA1\u67E5\u3002\u79BB\u5F00\u6B64\u6807\u7B7E\u9875\u540E\u4ECD\u4F1A\u7EE7\u7EED\u3002",
  "make.made": "\u56FE\u7247\u5DF2\u751F\u6210\u3002",
  "make.none": "\u672C\u6B21\u8FD0\u884C\u6CA1\u6709\u751F\u6210\u6B64\u6587\u4EF6\u7684\u56FE\u7247\uFF1AStorybook \u4E2D\u6CA1\u6709\u5B83\u7684 story\uFF0C\u6216\u5DF2\u8FBE\u5230\u6BCF\u6B21 60 \u4E2A story \u7684\u4E0A\u9650\u3002\u4ECE\u8FD9\u91CC\u751F\u6210\u4F1A\u5148\u5904\u7406\u6B64\u6587\u4EF6\u3002",
  "make.stopped": "\u5DF2\u505C\u6B62\uFF0C\u6CA1\u6709\u4FDD\u7559\u4EFB\u4F55\u5185\u5BB9\u3002",
  "make.output": "\u9879\u76EE\u5DE5\u5177\u7684\u8F93\u51FA",
  "make.unstable": "\u4E0D\u7A33\u5B9A",
  "make.unstableTitle": "\u540C\u4E00\u63D0\u4EA4\u62CD\u6444\u7684\u4E24\u5F20\u56FE\u7247\u4E0D\u540C\uFF0C\u56E0\u6B64\u8FD9\u91CC\u7684\u5DEE\u5F02\u53EF\u80FD\u4E0D\u662F\u7531\u6B64\u53D8\u66F4\u5F15\u8D77\u7684\u3002",
  "make.step.files": "\u6B63\u5728\u5C06\u4E24\u4E2A\u63D0\u4EA4\u5199\u5165\u5DE5\u4F5C\u76EE\u5F55",
  "make.step.install": "\u6B63\u5728\u5B89\u88C5\u4F9D\u8D56\u5305",
  "make.step.scripts": "\u6B63\u5728\u8FD0\u884C\u4F9D\u8D56\u5305\u7684\u5B89\u88C5\u811A\u672C",
  "make.step.build": "\u6B63\u5728\u6784\u5EFA Storybook",
  "make.step.pictures": "\u6B63\u5728\u62CD\u6444\u56FE\u7247",
  "make.lacks.sandbox": "\u751F\u6210\u56FE\u7247\u9700\u8981\u7528\u6C99\u76D2\u9694\u79BB PR \u7684\u4EE3\u7801\uFF1AmacOS\uFF0C\u6216\u5B89\u88C5\u4E86 bubblewrap (bwrap) \u7684 Linux\u3002\u51C6\u5907\u597D\u540E\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u5BA1\u67E5\u3002",
  "make.lacks.browser": "\u751F\u6210\u56FE\u7247\u9700\u8981\u672C\u673A\u88C5\u6709 Chrome\u3001Edge\u3001Brave \u6216 Chromium\u3002\u51C6\u5907\u597D\u540E\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u5BA1\u67E5\u3002",
  "make.lacks.node": "\u751F\u6210\u56FE\u7247\u9700\u8981\u672C\u673A\u88C5\u6709 Node.js\u3002\u51C6\u5907\u597D\u540E\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u5BA1\u67E5\u3002",
  "make.failed.busy": "\u6B63\u5728\u751F\u6210\u5176\u4ED6\u56FE\u7247\uFF0C\u8BF7\u5728\u5B8C\u6210\u540E\u91CD\u8BD5\u3002",
  "make.failed.browser": "\u6D4F\u89C8\u5668\u5DF2\u9000\u51FA\u6216\u6CA1\u6709\u54CD\u5E94\u3002",
  "make.failed.node": "\u5728\u672C\u673A\u627E\u4E0D\u5230 Node.js\u3002",
  "make.failed.files": "\u65E0\u6CD5\u5C06\u4E24\u4E2A\u63D0\u4EA4\u5199\u5165\u5DE5\u4F5C\u76EE\u5F55\u3002",
  "make.failed.lock": "\u9879\u76EE\u6CA1\u6709 lockfile\uFF0C\u65E0\u6CD5\u6309\u5176\u8981\u6C42\u5B89\u88C5\u4F9D\u8D56\u5305\u3002",
  "make.failed.tool": "\u6682\u4E0D\u652F\u6301 Bun\u3002\u652F\u6301 npm\u3001Yarn \u548C pnpm\u3002",
  "make.failed.corepack": "\u5728\u672C\u673A\u4F7F\u7528 Yarn \u548C pnpm \u9700\u8981 Corepack\u3002\u8BF7\u5B89\u88C5 (`npm install -g corepack`) \u540E\u91CD\u8BD5\u3002",
  "make.failed.install": "\u65E0\u6CD5\u5B89\u88C5\u4F9D\u8D56\u5305\u3002\u4EE3\u7801\u62FF\u4E0D\u5230\u4F60\u7684\u767B\u5F55\u4FE1\u606F\uFF0C\u56E0\u6B64\u4E0D\u80FD\u4F7F\u7528\u79C1\u6709\u6E90\u3002\u5982\u679C\u67D0\u4E2A\u68C0\u51FA\u76EE\u5F55\u6709\u76F8\u540C\u7684 lockfile\uFF0C\u4E14\u4F9D\u8D56\u5305\u662F\u5728\u8BE5 lockfile \u6700\u540E\u4E00\u6B21\u66F4\u6539\u4E4B\u540E\u5B89\u88C5\u7684\uFF0C\u5219\u4F1A\u6539\u7528\u5B83\u4EEC\u3002",
  "make.failed.scripts": "\u4E0D\u8FD0\u884C\u4F9D\u8D56\u5305\u7684\u5B89\u88C5\u811A\u672C\u65F6\u6784\u5EFA\u5931\u8D25\u3002\u8FD0\u884C\u5373\u53EF\u8FDE\u540C\u811A\u672C\u4E00\u8D77\u91CD\u8BD5\u3002",
  "make.failed.build": "\u65E0\u6CD5\u6784\u5EFA Storybook\u3002",
  "make.failed.refused": "\u6784\u5EFA\u5C1D\u8BD5\u4E86\u6C99\u76D2\u4E0D\u5141\u8BB8\u7684\u64CD\u4F5C\uFF0C\u4F8B\u5982\u8BBF\u95EE\u7F51\u7EDC\u6216\u5DE5\u4F5C\u76EE\u5F55\u4E4B\u5916\u7684\u6587\u4EF6\u3002",
  "make.failed.storybook": "\u9879\u76EE\u6CA1\u6709 Storybook 7 \u6216\u66F4\u9AD8\u7248\u672C\u3002",
  "make.failed.stories": "Storybook \u5DF2\u6784\u5EFA\uFF0C\u4F46\u5176\u4E2D\u6CA1\u6709\u8FD9\u4E9B story\u3002",
  "make.failed.time": "\u5DF2\u8D85\u8FC7 20 \u5206\u949F\uFF0C\u56E0\u6B64\u7EC8\u6B62\u3002",
  "make.failed.memory": "\u5185\u5B58\u5360\u7528\u8D85\u8FC7 4 GB\uFF0C\u56E0\u6B64\u7EC8\u6B62\u3002",
  "make.failed.other": "\u65E0\u6CD5\u751F\u6210\u56FE\u7247\u3002",
  "file.note.binary": "\u4E8C\u8FDB\u5236\u6587\u4EF6\uFF1A\u6CA1\u6709\u53EF\u663E\u793A\u6216\u8BC4\u8BBA\u7684\u884C\u3002",
  "file.note.missing": "\u8FD9\u91CC\u6CA1\u6709\u6B64\u6587\u4EF6\u7684 diff\uFF1AGitHub \u6CA1\u6709\u8FD4\u56DE\u8865\u4E01\uFF0C\u6216 PR \u592A\u5927\uFF0C\u4E00\u4E2A\u8BC4\u5BA1\u6587\u4EF6\u653E\u4E0D\u4E0B\u3002\u8BF7\u5728 GitHub \u4E0A\u6253\u5F00\u3002",
  "file.note.renamed": "\u4EC5\u91CD\u547D\u540D\uFF0C\u65E0\u6539\u52A8\u3002",
  "file.note.rebuilt": "\u91CD\u5EFA\u7684 diff",
  "file.note.rebuiltTitle": "GitHub \u6CA1\u6709\u8FD4\u56DE\u8865\u4E01\uFF0C\u6B64 diff \u7531 base \u548C head \u6587\u4EF6\u91CD\u5EFA\u3002GitHub \u53EF\u80FD\u62D2\u7EDD\u5BF9\u5176\u81EA\u8EAB diff \u4E4B\u5916\u7684\u884C\u8BC4\u8BBA\u3002",
  "gh.loading": "GitHub\uFF1A\u6B63\u5728\u52A0\u8F7D PR\u2026",
  "gh.failed": "GitHub\uFF1A\u672A\u8FDE\u63A5",
  "gh.cachedReadFailed": "\u65E0\u6CD5\u5237\u65B0\u62C9\u53D6\u8BF7\u6C42\u3002\u5F53\u524D\u663E\u793A\u7684\u4FE1\u606F\u53EF\u80FD\u4E0D\u662F\u6700\u65B0\u7684\u3002",
  "gh.readFailed": "\u65E0\u6CD5\u52A0\u8F7D\u62C9\u53D6\u8BF7\u6C42\u4FE1\u606F\u3002",
  "gh.retry": "\u91CD\u8BD5",
  "gh.refresh": "\u4ECE GitHub \u5237\u65B0",
  "gh.changePr": "\u66F4\u6362 PR",
  "gh.changePrTitle": "\u9009\u62E9\u6B64\u5206\u652F\u6240\u5C5E\u7684\u53E6\u4E00\u4E2A PR",
  "gh.pickPr": "\u8BF7\u9009\u62E9\u6B64\u8BC4\u5BA1\u5BF9\u5E94\u7684 PR\uFF1A",
  "gh.onlyPr": "\u6CA1\u6709\u5176\u4ED6 PR \u4E0E\u6B64\u5206\u652F\u5339\u914D\u3002",
  "gh.openInBrowser": "\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00 PR #{n}",
  "gh.sending": "\u6B63\u5728\u53D1\u9001\u5230 GitHub\u2026",
  "gh.reconciled": "\u8FDE\u63A5\u4E2D\u65AD\u4E86\uFF0C\u4F46 GitHub \u663E\u793A\u5DF2\u7ECF\u6210\u529F\u3002",
  "gh.pr.open": "\u5F00\u653E",
  "gh.pr.draft": "\u8349\u7A3F",
  "gh.pr.closed": "\u5DF2\u5173\u95ED",
  "gh.pr.merged": "\u5DF2\u5408\u5E76",
  "gh.decision.APPROVED": "\u5DF2\u6279\u51C6",
  "gh.decision.CHANGES_REQUESTED": "\u8981\u6C42\u4FEE\u6539",
  "gh.decision.REVIEW_REQUIRED": "\u9700\u8981\u8BC4\u5BA1",
  "gh.pendingSubmit": "\u5F85\u63D0\u4EA4 {n} \u6761 \xB7 \u63D0\u4EA4\u8BC4\u5BA1",
  "gh.capped": "GitHub \u6700\u591A\u5217\u51FA 3,000 \u4E2A\u6587\u4EF6\uFF1A\u663E\u793A {total} \u4E2A\u4E2D\u7684 {shown} \u4E2A\u3002\u5176\u4F59\u4E0D\u5728\u6B64\u8BC4\u5BA1\u4E2D\u3002",
  "gh.headMoved": "PR \u6709\u65B0\u63D0\u4EA4(head {head},\u6B64\u8BC4\u5BA1\u4E3A {mine}),\u56E0\u6B64\u884C\u8BC4\u8BBA\u5DF2\u88AB\u963B\u6B62\u3002\u5237\u65B0\u540E\u4F1A\u4FDD\u7559\u4F60\u7684\u51B3\u5B9A\u548C\u6587\u5B57,\u5728\u65B0\u7684 diff \u4E0A\u7EE7\u7EED\u3002",
  "gh.rebuild": "\u5237\u65B0",
  "gh.headDiffers": "\u6B64\u8BC4\u5BA1\u7684 diff \u4E0D\u662F GitHub \u4E0A\u7684 PR head(PR \u6709\u65B0\u63D0\u4EA4,\u672C\u5730\u5206\u652F\u843D\u540E,\u6216\u6B64 diff \u7531\u667A\u80FD\u4F53\u81EA\u884C\u7F16\u5199),\u56E0\u6B64\u884C\u8BC4\u8BBA\u5DF2\u88AB\u963B\u6B62\u3002\u5237\u65B0\u540E\u4F1A\u4FDD\u7559\u4F60\u7684\u51B3\u5B9A\u548C\u6587\u5B57,\u5728 PR head \u4E0A\u7EE7\u7EED\u3002",
  "gh.unpushed": "\u672C\u5730\u5206\u652F\u6709 {n} \u4E2A GitHub \u4E0A\u6CA1\u6709\u7684\u63D0\u4EA4,\u6B64\u8BC4\u5BA1\u663E\u793A\u7684\u662F PR \u4E2D\u6CA1\u6709\u7684\u4EE3\u7801\u3002\u8BF7\u63A8\u9001\u540E\u5237\u65B0\u3002\u5728\u6B64\u4E4B\u524D\u884C\u8BC4\u8BBA\u88AB\u963B\u6B62\u3002",
  "gh.refreshed": "\u5DF2\u5207\u6362\u5230 PR head\u3002{n} \u4E2A\u6587\u4EF6\u6709\u53D8\u5316,\u5DF2\u6E05\u9664\u5176\u5DF2\u67E5\u770B\u6807\u8BB0:{list}",
  "gh.refreshedSame": "\u5DF2\u5207\u6362\u5230 PR head\u3002\u6CA1\u6709\u6587\u4EF6\u7684 diff \u53D8\u5316\u3002",
  "gh.refreshRaced": "\u5237\u65B0\u671F\u95F4\u8BC4\u5BA1\u7684 diff \u4E00\u76F4\u5728\u53D8(\u6709\u667A\u80FD\u4F53\u6216\u5176\u4ED6\u6807\u7B7E\u9875\u6B63\u5728\u5199\u5165)\u3002\u5B8C\u6210\u540E\u8BF7\u518D\u5237\u65B0\u4E00\u6B21\u3002",
  "gh.diffMoved": "\u68C0\u67E5\u671F\u95F4\u8BC4\u5BA1\u7684 diff \u53D1\u751F\u4E86\u53D8\u5316\uFF0C\u56E0\u6B64\u672A\u53D1\u9001\u3002\u60A8\u7684\u6587\u5B57\u5DF2\u4FDD\u7559\uFF1A\u8BF7\u786E\u8BA4\u5B83\u73B0\u5728\u7684\u4F4D\u7F6E\uFF0C\u7136\u540E\u91CD\u65B0\u53D1\u9001\u3002",
  "gh.prLoading": "\u6B64\u8BC4\u5BA1\u7684\u62C9\u53D6\u8BF7\u6C42\u4ECD\u5728\u52A0\u8F7D\uFF0C\u56E0\u6B64\u672A\u53D1\u9001\u3002\u60A8\u7684\u6587\u5B57\u5DF2\u4FDD\u7559\uFF1A\u52A0\u8F7D\u5B8C\u6210\u540E\u8BF7\u91CD\u65B0\u53D1\u9001\u3002",
  "gh.linesUnread": "\u6B64\u6587\u4EF6\u7684\u884C\u5C1A\u672A\u8BFB\u5165\uFF0C\u56E0\u6B64\u672A\u53D1\u9001\u3002\u60A8\u7684\u6587\u5B57\u548C\u4F4D\u7F6E\u5DF2\u4FDD\u7559\uFF1A\u8BF7\u5237\u65B0\uFF0C\u6216\u5C06\u5176\u590D\u5236\u5230\u6587\u4EF6\u8BC4\u8BBA\u4E2D\u3002",
  "gh.refreshedApart": "\u90E8\u5206\u53D1\u73B0\u6307\u5411\u65B0 diff \u4E2D\u5DF2\u4E0D\u5B58\u5728\u7684\u884C,\u56E0\u6B64\u65B0\u7684 head \u5DF2\u4F5C\u4E3A\u5355\u72EC\u7684\u8BC4\u5BA1\u6253\u5F00;\u6B64\u8BC4\u5BA1\u4FDD\u6301\u4E0D\u53D8\u3002",
  "gh.refreshedBig": "\u52A0\u4E0A\u95EE\u9898\u3001\u5907\u6CE8\u548C\u6253\u5F00\u7684\u8F93\u5165\u6846\u6240\u5728\u7684\u884C\uFF0C\u65B0\u7684 diff \u8D85\u8FC7\u4E00\u4E2A\u8BC4\u5BA1\u6587\u4EF6\u7684\u4E0A\u9650\uFF088 MiB\uFF09\uFF0C\u56E0\u6B64\u6CA1\u6709\u66FF\u6362\u3002\u6B64\u8BC4\u5BA1\u4FDD\u6301\u4E0D\u53D8\u3002",
  "gh.notReady": "GitHub \u5C1A\u672A\u52A0\u8F7D\u3002",
  "gh.conversation": "\u5BF9\u8BDD",
  "gh.noConversation": "\u8FD8\u6CA1\u6709\u8BC4\u8BBA\u6216\u8BA8\u8BBA",
  "gh.kind.comment": "\u8BC4\u8BBA",
  "gh.kind.thread": "\u8BA8\u8BBA",
  "gh.review.APPROVED": "\u5DF2\u6279\u51C6",
  "gh.review.CHANGES_REQUESTED": "\u8981\u6C42\u4FEE\u6539",
  "gh.review.COMMENTED": "\u5DF2\u8BC4\u8BBA",
  "gh.review.DISMISSED": "\u5DF2\u64A4\u9500\u7684\u8BC4\u5BA1",
  "gh.replies": "{n} \u6761\u56DE\u590D",
  "gh.hidden": "\u5DF2\u5728 GitHub \u4E0A\u9690\u85CF\u7684\u8BC4\u8BBA\uFF08{reason}\uFF09",
  "gh.toCode": "\u5728\u4EE3\u7801\u4E2D\u67E5\u770B",
  "gh.toCodeNow": "\u5199\u5728\u65E7\u4EE3\u7801\u4E0A\u7684\u8BA8\u8BBA\u3002\u8F6C\u5230\u5F53\u524D\u4EE3\u7801\u4E2D\u7684\u540C\u4E00\u884C\u3002",
  "gh.toFile": "\u65E0\u6CD5\u786E\u5B9A\u662F\u540C\u4E00\u884C\uFF0C\u4EC5\u6253\u5F00\u6587\u4EF6",
  "gh.moreCode": "\u663E\u793A\u66F4\u591A\u4EE3\u7801",
  "gh.lessCode": "\u6536\u8D77\u4EE3\u7801",
  "gh.codeLines": "\u4EE3\u7801 {n} \u884C",
  "gh.wide": "\u5C55\u5F00\u67E5\u770B",
  "gh.wideHere": "\u6B63\u5728\u53F3\u4FA7\u67E5\u770B",
  "gh.backToCode": "\u8FD4\u56DE\u4EE3\u7801",
  "gh.unread.comments": "\u65E0\u6CD5\u8BFB\u53D6\u4E00\u822C\u8BC4\u8BBA\u3002",
  "gh.unread.reviews": "\u65E0\u6CD5\u8BFB\u53D6\u8BC4\u5BA1\u603B\u7ED3\u3002",
  "gh.unread.slow": "GitHub \u4ECD\u5728\u53D1\u9001\u3002\u5176\u4F59\u5185\u5BB9\u5DF2\u5148\u663E\u793A\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002",
  "gh.state.unresolved": "\u672A\u89E3\u51B3",
  "gh.state.outdated": "\u5DF2\u8FC7\u65F6",
  "gh.state.resolved": "\u5DF2\u89E3\u51B3",
  "gh.resolvedReadOnly": "\u82E5\u8981\u56DE\u590D\u6216\u91CD\u65B0\u6253\u5F00\u6B64\u8BA8\u8BBA\uFF0C\u8BF7\u5728\u5DE5\u4F5C\u6811\u4E2D\u6253\u5F00\u8BE5 PR\u3002",
  "gh.apart.unanchored": "\u65E0\u5F53\u524D\u884C",
  "gh.apart.headDiffers": "\u5176\u4ED6\u7248\u672C",
  "gh.apart.noFile": "\u6587\u4EF6\u4E0D\u5728\u6B64\u8BC4\u5BA1\u4E2D",
  "gh.originalHunk": "\u6B64\u8BA8\u8BBA\u6240\u9488\u5BF9\u7684\u4EE3\u7801",
  "gh.threadAria": "{where} \u4E0A\u7684 GitHub \u8BA8\u8BBA\uFF0C{state}",
  "gh.left": "\u65E7",
  "gh.ghost": "\u5DF2\u5220\u9664\u7528\u6237",
  "gh.authorBadge": "\u4F5C\u8005",
  "gh.pendingBadge": "\u5F85\u63D0\u4EA4",
  "gh.edit": "\u7F16\u8F91",
  "gh.delete": "\u5220\u9664",
  "gh.save": "\u4FDD\u5B58",
  "gh.editPlaceholder": "\u7F16\u8F91\u8BC4\u8BBA (Markdown)",
  "gh.expand": "\u663E\u793A",
  "gh.fold": "\u9690\u85CF",
  "gh.resolve": "\u89E3\u51B3",
  "gh.unresolve": "\u53D6\u6D88\u89E3\u51B3",
  "gh.reply": "\u56DE\u590D",
  "gh.replyNow": "\u56DE\u590D\uFF08\u7ACB\u5373\u53D1\u5E03\uFF09",
  "gh.replyPending": "\u56DE\u590D\uFF08\u52A0\u5165\u5F85\u63D0\u4EA4\u7684\u8BC4\u5BA1\uFF09",
  "gh.replyKept": "\u56DE\u590D\uFF1A\u6709\u672A\u53D1\u9001\u7684\u5185\u5BB9",
  "gh.replyNowHint": "\u7ACB\u5373\u53D1\u5E03\uFF0CPR \u4E0A\u7684\u6240\u6709\u4EBA\u90FD\u80FD\u770B\u5230\u3002",
  "gh.replyPendingHint": "\u52A0\u5165\u4F60\u5F85\u63D0\u4EA4\u7684\u8BC4\u5BA1\uFF1B\u63D0\u4EA4\u540E\u5176\u4ED6\u4EBA\u624D\u80FD\u770B\u5230\u3002",
  "gh.replySuggested": "\u5EFA\u8BAE\u7684\u56DE\u590D\uFF1A{text} \u5728\u7A7A\u7684\u56DE\u590D\u6846\u4E2D\u6309 Tab \u4F7F\u7528\uFF0C\u6309 Esc \u9690\u85CF\u3002",
  "gh.replyUse": "\u4F7F\u7528\u5EFA\u8BAE\u7684\u56DE\u590D (Tab)",
  "gh.comment": "\u8BC4\u8BBA",
  "gh.commentTitle": "\u8BC4\u8BBA\u6240\u9009\u884C\uFF08\u52A0\u5165\u5F85\u63D0\u4EA4\u7684\u8BC4\u5BA1\uFF09",
  "gh.crossHunk": "\u8BC4\u8BBA\u4E0D\u80FD\u8DE8\u8D8A\u4E24\u4E2A hunk",
  "gh.notInDiff": "\u8BE5\u884C\u4E0D\u5728 GitHub \u7684 diff \u4E2D\uFF1A\u6539\u4E3A\u6587\u4EF6\u8BC4\u8BBA\u3002",
  "gh.newComment": "\u65B0\u8BC4\u8BBA \xB7 {where}",
  "gh.composeAria": "{where} \u4E0A\u7684\u65B0 GitHub \u8BC4\u8BBA",
  "gh.composePlaceholder": "\u64B0\u5199\u8BC4\u8BBA (Markdown)\u3002\u63D0\u4EA4\u8BC4\u5BA1\u524D\u4E0D\u4F1A\u53D1\u5E03\u3002",
  "gh.pendingHint": "\u52A0\u5165\u4F60\u5F85\u63D0\u4EA4\u7684\u8BC4\u5BA1\uFF1A\u63D0\u4EA4\u524D\u53EA\u6709\u4F60\u80FD\u770B\u5230\u3002",
  "gh.commentOnLine": "\u8BC4\u8BBA\u7B2C {from} \u884C",
  "gh.commentOnLines": "\u8BC4\u8BBA\u7B2C {from} \u81F3 {to} \u884C",
  "gh.askOnLine": "\u8BE2\u95EE\u7B2C {from} \u884C",
  "gh.askOnLines": "\u8BE2\u95EE\u7B2C {from} \u81F3 {to} \u884C",
  "gh.askPlaceholder": "\u5C31\u8FD9\u4E9B\u884C\u5411\u4EE3\u7406\u63D0\u95EE",
  "gh.askHint": "\u4EE3\u7406\u4F1A\u5C31\u8FD9\u4E9B\u884C\u4F5C\u7B54\u3002",
  "gh.singleHint": "\u5355\u6761\u8BC4\u8BBA\u4F1A\u7ACB\u5373\u53D1\u5E03\uFF1B\u5F00\u59CB\u8BC4\u5BA1\u4F1A\u4FDD\u7559\u5230\u63D0\u4EA4\u4E3A\u6B62\u3002",
  "gh.addSingle": "\u6DFB\u52A0\u5355\u6761\u8BC4\u8BBA",
  "gh.startReview": "\u5F00\u59CB\u8BC4\u5BA1",
  "gh.addReviewComment": "\u6DFB\u52A0\u8BC4\u5BA1\u8BC4\u8BBA",
  "gh.fileComment": "\u6587\u4EF6",
  "gh.commentFile": "\u8BC4\u8BBA\u6574\u4E2A\u6587\u4EF6",
  "gh.askFile": "\u8BE2\u95EE\u6574\u4E2A\u6587\u4EF6",
  "gh.askOnFile": "\u8BE2\u95EE\u6574\u4E2A\u6587\u4EF6 {path}",
  "gh.askFilePlaceholder": "\u5C31\u6B64\u6587\u4EF6\u5411\u4EE3\u7406\u63D0\u95EE",
  "gh.askFileHint": "\u56DE\u7B54\u4F1A\u663E\u793A\u5728\u8FD9\u91CC\u3002",
  "gh.lostText": "\u672A\u53D1\u9001\u7684\u6587\u5B57",
  "gh.lostThread": "\u5DF2\u5220\u9664\u7684\u8BC4\u8BBA\u6216\u8BA8\u8BBA",
  "gh.lostTextHint": "\u5B83\u6240\u5728\u7684\u4F4D\u7F6E\u5DF2\u4E0D\u5728\u6B64 pull request \u4E2D\u3002\u8BF7\u590D\u5236\u9700\u8981\u7684\u5185\u5BB9\uFF0C\u7136\u540E\u4E22\u5F03\u3002",
  "storage.full": "\u6B64\u8BBE\u5907\u4E0A\u7684 Verdict \u5B58\u50A8\u5DF2\u6EE1\uFF0C\u5176\u4E2D\u7684\u8BC4\u5BA1\u90FD\u5728\u4F7F\u7528\u4E2D\u3002\u5728\u6709\u8BC4\u5BA1\u4E00\u5929\u672A\u4F7F\u7528\u4E4B\u524D\uFF0C\u9605\u8BFB\u4F4D\u7F6E\u3001\u5DF2\u770B\u6587\u4EF6\u548C\u8D39\u7528\u4E0D\u4F1A\u4FDD\u5B58\u3002",
  "draft.failed": "\u65E0\u6CD5\u5728\u6B64\u8BBE\u5907\u4E0A\u4FDD\u5B58\u6B64\u8349\u7A3F\u3002{detail}",
  "draft.tooLong": "\u8349\u7A3F\u8FC7\u957F\uFF0C\u65E0\u6CD5\u4FDD\u5B58\u3002\u79BB\u5F00\u6807\u7B7E\u9875\u524D\u8BF7\u590D\u5236\u6587\u5B57\u3002",
  "box.unknownHint": "\u53D1\u9001\u7ED3\u679C\u672A\u77E5\u3002\u5DF2\u4FDD\u5B58\u7684\u95EE\u9898\u51FA\u73B0\u524D\uFF0C\u8FD9\u6BB5\u6587\u5B57\u4F1A\u4FDD\u7559\u5728\u8FD9\u91CC\u3002",
  "box.lostHint": "\u5B83\u5728\u6B64\u8BC4\u5BA1\u4E2D\u5DF2\u6CA1\u6709\u5BF9\u5E94\u7684\u4F4D\u7F6E\u3002\u8BF7\u590D\u5236\u9700\u8981\u7684\u5185\u5BB9\uFF0C\u7136\u540E\u4E22\u5F03\u3002",
  "box.otherHint": "\u8FD9\u662F\u5728\u53E6\u4E00\u4E2A\u8BC4\u5BA1\u4E2D\u5199\u7684\u6587\u5B57\u3002\u518D\u6B21\u6253\u5F00\u8BE5\u8BC4\u5BA1\u65F6\u4F1A\u56DE\u5230\u539F\u5904\u3002\u53EF\u4EE5\u590D\u5236\u9700\u8981\u7684\u5185\u5BB9\uFF0C\u6216\u5C06\u5176\u4E22\u5F03\u3002",
  "box.noteHint": "\u8FD9\u662F\u4E3A\u5176\u4ED6\u95EE\u9898\u5199\u7684\u9A73\u56DE\u5907\u6CE8\uFF0C\u4E0E\u5F53\u524D\u9009\u62E9\u7684\u4E0D\u540C\u3002\u53EA\u9A73\u56DE\u90A3\u4E9B\u95EE\u9898\u65F6\u4F1A\u518D\u6B21\u51FA\u73B0\u3002",
  "box.keysHeld": "\u60A8\u521A\u624D\u8F93\u5165\u7684\u6587\u672C\u6846\u5DF2\u4E0D\u5728\u6B64\u5904\u3002\u6309 Esc \u6216\u70B9\u51FB\u540E\u5373\u53EF\u4F7F\u7528\u5FEB\u6377\u952E\u3002",
  "gh.lostTextDiscard": "\u4E22\u5F03\u6587\u5B57",
  "gh.away": "{n} \u6BB5\u672A\u53D1\u9001\u7684\u8349\u7A3F",
  "gh.awayAccount": "\u8D26\u53F7 {account}",
  "gh.copy": "\u590D\u5236",
  "gh.copied": "\u5DF2\u590D\u5236\u3002",
  "gh.viewed": "\u5DF2\u67E5\u770B",
  "gh.viewedTitle": "\u5728 GitHub \u4E0A\u6807\u8BB0\u4E3A\u5DF2\u67E5\u770B",
  "gh.dismissed": "\u67E5\u770B\u540E\u6709\u6539\u52A8",
  "gh.dismissedTitle": "\u4F60\u6807\u8BB0\u4E3A\u5DF2\u67E5\u770B\u540E\u5B83\u53C8\u6539\u52A8\u4E86\uFF1A\u8BF7\u518D\u770B\u4E00\u904D\u3002",
  "gh.toPr": "\u8F6C\u4E3A PR \u8BC4\u8BBA",
  "gh.toPrTitle": "\u7528\u6B64\u610F\u89C1\u7684\u6587\u5B57\u6253\u5F00 GitHub \u8BC4\u8BBA\u4F9B\u4F60\u7F16\u8F91\uFF1B\u53EA\u6709\u4F60\u6DFB\u52A0\u540E\u624D\u4F1A\u8FDB\u5165\u5F85\u63D0\u4EA4\u7684\u8BC4\u5BA1\u3002",
  "gh.suggestion": "\u5EFA\u8BAE\u7684\u4FEE\u6539",
  "gh.submitTitle": "\u63D0\u4EA4\u8BC4\u5BA1",
  "gh.submitPending": "{n} \u6761\u5F85\u63D0\u4EA4\u8BC4\u8BBA\u5C06\u4E00\u8D77\u53D1\u5E03\u3002",
  "gh.submitNoPending": "\u6CA1\u6709\u5F85\u63D0\u4EA4\u8BC4\u8BBA\uFF1A\u53EA\u53D1\u5E03\u4E0B\u9762\u7684\u6458\u8981\u3002",
  "gh.submitUnsent": "{n} \u6761\u672A\u53D1\u9001\u7684\u8BC4\u8BBA\u4E0D\u4F1A\u5305\u542B\u5728\u6B64\u8BC4\u5BA1\u4E2D\u3002",
  "gh.submitUnsentShow": "\u67E5\u770B\u8BC4\u8BBA",
  "gh.submitPlaceholder": "\u6458\u8981\uFF08\u8BC4\u8BBA\u65F6\u53EF\u9009\uFF1BMarkdown\uFF09",
  "gh.event.COMMENT": "\u8BC4\u8BBA",
  "gh.event.APPROVE": "\u6279\u51C6",
  "gh.event.REQUEST_CHANGES": "\u8981\u6C42\u4FEE\u6539",
  "gh.eventDesc.COMMENT": "\u53EA\u7ED9\u53CD\u9988\uFF0C\u4E0D\u6279\u51C6\u3002",
  "gh.eventDesc.APPROVE": "\u6279\u51C6\u5408\u5E76\u8FD9\u4E9B\u6539\u52A8\u3002",
  "gh.eventDesc.REQUEST_CHANGES": "\u5408\u5E76\u524D\u5FC5\u987B\u5904\u7406\u7684\u53CD\u9988\u3002",
  "gh.submit": "\u63D0\u4EA4\u8BC4\u5BA1",
  "gh.merge.MERGE": "\u521B\u5EFA\u5408\u5E76\u63D0\u4EA4",
  "gh.merge.SQUASH": "\u538B\u7F29\u5408\u5E76",
  "gh.merge.REBASE": "\u53D8\u57FA\u5408\u5E76",
  "gh.merge.title.MERGE": "\u521B\u5EFA\u5408\u5E76\u63D0\u4EA4\u4EE5\u5408\u5E76 #{n}\uFF1F",
  "gh.merge.title.SQUASH": "\u538B\u7F29\u5408\u5E76 #{n}\uFF1F",
  "gh.merge.title.REBASE": "\u53D8\u57FA\u5408\u5E76 #{n}\uFF1F",
  "gh.merge.choose": "\u9009\u62E9\u5408\u5E76\u65B9\u5F0F",
  "gh.merge.queue": "\u5728 GitHub \u4E0A\u52A0\u5165\u5408\u5E76\u961F\u5217",
  "gh.merge.queued": "\u5DF2\u5728\u5408\u5E76\u961F\u5217\u4E2D",
  "gh.merge.none": "\u6B64\u5206\u652F\u7684\u89C4\u5219\u4E0D\u5141\u8BB8\u4EFB\u4F55\u5408\u5E76\u65B9\u5F0F\u3002",
  "gh.merge.why.conflicts": "\u4E0E\u76EE\u6807\u5206\u652F\u51B2\u7A81",
  "gh.merge.why.changes": "\u5DF2\u8BF7\u6C42\u66F4\u6539",
  "gh.merge.why.approvals": "\u6279\u51C6\u4E0D\u8DB3",
  "gh.merge.why.failed": "{n} \u9879\u5FC5\u9700\u68C0\u67E5\u5931\u8D25",
  "gh.merge.why.running": "{n} \u9879\u5FC5\u9700\u68C0\u67E5\u672A\u5B8C\u6210",
  "gh.merge.why.threads": "{n} \u4E2A\u672A\u89E3\u51B3\u7684\u5BF9\u8BDD",
  "gh.merge.why.behind": "\u843D\u540E\u4E8E\u76EE\u6807\u5206\u652F",
  "gh.merge.why.checking": "\u6B63\u5728\u68C0\u67E5\u80FD\u5426\u5408\u5E76",
  "gh.merge.why.blocked": "\u88AB GitHub \u89C4\u5219\u963B\u6B62",
  "gh.merge.why.moved": "\u8BC4\u5BA1\u4E0D\u5728 PR \u7684\u6700\u65B0\u63D0\u4EA4\u4E0A\uFF0C\u8BF7\u5237\u65B0",
  "gh.merge.why.method": "\u6B64\u65B9\u5F0F\u5DF2\u4E0D\u518D\u5141\u8BB8\u3002\u8BF7\u53D6\u6D88\u540E\u91CD\u65B0\u9009\u62E9\u3002",
  "gh.merge.why.changed": "\u6253\u5F00\u6B64\u7A97\u53E3\u540E\u5408\u5E76\u6761\u4EF6\u5DF2\u66F4\u6539\u3002\u8BF7\u53D6\u6D88\u540E\u91CD\u65B0\u68C0\u67E5\u3002",
  "gh.merge.why.unknown": "\u5408\u5E76\u8BF7\u6C42\u5DF2\u53D1\u9001\uFF0C\u4F46\u7ED3\u679C\u5C1A\u4E0D\u6E05\u695A\u3002\u6B63\u5728\u7EE7\u7EED\u68C0\u67E5 GitHub\u3002",
  "gh.merge.over": "GitHub \u663E\u793A\u6B64 PR \u4ECD\u5904\u4E8E\u6253\u5F00\u72B6\u6001\uFF0C\u5C31\u76EE\u524D\u6240\u89C1\u5C1A\u672A\u5408\u5E76\u3002\u4F60\u53EF\u4EE5\u518D\u6B21\u5408\u5E76\u3002",
  "gh.merge.unapproved": "\u5C1A\u65E0\u5177\u6709\u5199\u5165\u6743\u9650\u7684\u4EBA\u6279\u51C6",
  "gh.merge.older": "\u6279\u51C6\u4E4B\u540E\u53C8\u6DFB\u52A0\u4E86\u63D0\u4EA4\u3002",
  "gh.merge.checks": "{n, plural, =0 {\u6CA1\u6709\u901A\u8FC7\u7684\u68C0\u67E5} other {# \u9879\u68C0\u67E5\u901A\u8FC7}}",
  "gh.merge.running": "{n} \u9879\u4ECD\u5728\u8FD0\u884C",
  "gh.merge.approvals": "{n} \u4E2A\u6279\u51C6",
  "gh.merge.noConflicts": "\u65E0\u51B2\u7A81",
  "gh.merge.optional": "\u975E\u5FC5\u9700\u68C0\u67E5\u5931\u8D25\uFF1A{names}",
  "gh.merge.pending": "\u6709 {n} \u6761\u5F85\u63D0\u4EA4\u8BC4\u8BBA\u5C1A\u672A\u63D0\u4EA4\u3002\u5408\u5E76\u4E0D\u4F1A\u53D1\u5E03\u5B83\u4EEC\u3002",
  "gh.discard": "\u4E22\u5F03\u5F85\u63D0\u4EA4\u7684\u8BC4\u5BA1",
  "gh.discardConfirm": "\u518D\u6309\u4E00\u6B21\u4EE5\u5220\u9664 {n} \u6761\u5F85\u63D0\u4EA4\u8BC4\u8BBA",
  "gh.openTitle": "\u6253\u5F00\u62C9\u53D6\u8BF7\u6C42",
  "gh.openDesc": "\u7C98\u8D34 PR \u7684 URL\uFF0C\u6216\u8F93\u5165 owner/repo#123\u3001owner/repo 123\uFF1B\u82E5\u662F\u6B64\u5DE5\u4F5C\u533A\u7684\u4ED3\u5E93\uFF0C\u53EA\u8F93\u5165 123 \u5373\u53EF\u3002",
  "gh.local.open": "\u4F5C\u4E3A\u672C\u5730 worktree \u6253\u5F00",
  "gh.local.remote": "\u4E0D\u68C0\u51FA\u76F4\u63A5\u67E5\u770B",
  "gh.local.noProject": "\u6CA1\u6709\u4EE5 {repo} \u4E3A\u8FDC\u7A0B\u4ED3\u5E93\u7684 Orca \u9879\u76EE\uFF0C\u65E0\u6CD5\u4F5C\u4E3A\u672C\u5730 worktree \u6253\u5F00\u3002\u53EF\u4EE5\u4E0D\u68C0\u51FA\u76F4\u63A5\u67E5\u770B\u3002",
  "gh.local.pick": "\u6709\u591A\u4E2A Orca \u9879\u76EE\u4EE5 {repo} \u4E3A\u8FDC\u7A0B\u4ED3\u5E93\u3002\u8BF7\u9009\u62E9\u4E00\u4E2A\u3002",
  "gh.local.project": "\u9879\u76EE",
  "gh.local.existing": "\u5DE5\u4F5C\u533A {name} \u5DF2\u5728\u6B64 PR \u7684\u5206\u652F\u4E0A\uFF0C\u5C06\u5728\u90A3\u91CC\u6253\u5F00\u3002",
  "gh.local.forkPush": "\u6765\u81EA fork \u7684 PR\uFF1A\u63A8\u9001\u4F1A\u5230\u4F5C\u8005\u7684 fork \u5206\u652F\uFF08\u4F5C\u8005\u5141\u8BB8\u7EF4\u62A4\u8005\u4FEE\u6539\uFF09\u3002",
  "gh.local.forkNoPush": "\u6765\u81EA fork \u7684 PR\uFF0C\u4E14\u4F5C\u8005\u4E0D\u5141\u8BB8\u7EF4\u62A4\u8005\u4FEE\u6539\uFF1A\u4F60\u7684\u63A8\u9001\u4E0D\u4F1A\u8FDB\u5165\u8BE5 PR\u3002",
  "ask.changeTitle": "\u8981\u5C06\u8FD9\u4E9B\u66F4\u6539\u5E94\u7528\u5230\u6B64 PR \u5417\uFF1F",
  "ask.changeAwaiting": "\u6B63\u5728\u7B49\u5F85\u4F60\u7684\u6279\u51C6",
  "ask.changeNew": "\u521B\u5EFA\u65B0\u5DE5\u4F5C\u6811\uFF0C\u7531 {agent} \u5904\u7406",
  "ask.changePush": "\u63D0\u4EA4\u5E76\u63A8\u9001\u5230 {repo} \u7684 {branch}",
  "ask.changeCommit": "\u5728\u672C\u5730\u63D0\u4EA4",
  "ask.changeApprovePush": "\u6279\u51C6\u5E76\u63A8\u9001",
  "ask.changeApprove": "\u6279\u51C6\u5E76\u5F00\u59CB\u4FEE\u6539",
  "ask.changeSending": "\u6B63\u5728\u5411 {agent} \u53D1\u9001\u8BF7\u6C42\u2026",
  "ask.changeWorking": "\u6B63\u5728\u5904\u7406\u8BF7\u6C42",
  "ask.changeCancelled": "\u5DF2\u53D6\u6D88\u66F4\u6539\u8BF7\u6C42",
  "ask.changeHead": "PR \u5DF2\u66F4\u6539\u3002\u8BF7\u5237\u65B0\u5BA1\u67E5\u5E76\u91CD\u65B0\u63D0\u95EE\u3002",
  "ask.changeDone.fetch": "\u5DF2\u83B7\u53D6 PR \u6700\u65B0\u63D0\u4EA4",
  "ask.changeDone.create": "\u5DF2\u521B\u5EFA\u5DE5\u4F5C\u533A",
  "ask.changeDone.checkout": "\u5DF2\u68C0\u51FA PR \u5206\u652F",
  "ask.changeDone.send": "\u5DF2\u53D1\u9001\u8BF7\u6C42",
  "ask.changeLocalOnly": "\u65E0\u6CD5\u786E\u8BA4\u63A8\u9001\u6743\u9650\uFF0C\u66F4\u6539\u5C06\u4FDD\u7559\u5728\u672C\u5730\u3002",
  "ask.changeExisting": "\u7531\u65B0\u7684 {agent} \u4F1A\u8BDD\u5728\u5DE5\u4F5C\u533A {name} \u4E2D\u5904\u7406",
  "ask.changeBusy": "{agent} \u6B63\u5728\u6B64\u5DE5\u4F5C\u533A\u4E2D\u5DE5\u4F5C\u3002\u5B8C\u6210\u540E\u5373\u53EF\u6279\u51C6\u3002",
  "ask.changeBehind": "\u5DE5\u4F5C\u533A {workspace} \u843D\u540E\u4E8E\u6B64 PR\u3002\u8BF7\u5148\u83B7\u53D6 PR \u7684\u6700\u65B0\u63D0\u4EA4\uFF0C\u7136\u540E\u91CD\u8BD5\u3002",
  "ask.changeAhead": "\u6B64\u5DE5\u4F5C\u533A\u7684 {n} \u4E2A\u672C\u5730\u63D0\u4EA4\u4E5F\u4F1A\u4E00\u5E76\u63A8\u9001\uFF1A",
  "ask.changeDirty": "\u6B64\u5DE5\u4F5C\u533A\u6709\u672A\u63D0\u4EA4\u7684\u66F4\u6539\u3002\u5DF2\u8981\u6C42\u4EE3\u7406\u4E0D\u8981\u63D0\u4EA4\u8FD9\u4E9B\u66F4\u6539\u3002",
  "ask.changeExpired": "\u6B64\u63D0\u8BAE\u5DF2\u65E0\u6CD5\u6279\u51C6\u3002\u8BF7\u91CD\u65B0\u63D0\u95EE\u3002",
  "ask.changeAgain": "\u6279\u51C6\u524D\u5185\u5BB9\u53D1\u751F\u4E86\u53D8\u5316\uFF0C\u56E0\u6B64\u672A\u53D1\u9001\u3002\u8BF7\u67E5\u770B\u4E0B\u65B9\u5185\u5BB9\u5E76\u91CD\u65B0\u6279\u51C6\u3002",
  "ask.changeNotSaved": "\u65E0\u6CD5\u4FDD\u5B58\u3002\u6CA1\u6709\u5411\u4EE3\u7406\u53D1\u9001\u4EFB\u4F55\u5185\u5BB9\u3002\u8BF7\u91CD\u8BD5\u3002",
  "gh.local.step.fetch": "\u6B63\u5728\u83B7\u53D6 PR head\u2026",
  "gh.local.step.create": "\u6B63\u5728\u521B\u5EFA\u5DE5\u4F5C\u533A\uFF08\u8FD0\u884C setup\uFF09\u2026",
  "gh.local.step.checkout": "\u6B63\u5728\u68C0\u51FA PR \u5206\u652F\u2026",
  "gh.local.step.open": "\u6B63\u5728\u6253\u5F00\u8BC4\u5BA1\u2026",
  "gh.local.done": "\u5DF2\u5728\u672C\u5730 worktree \u4E2D\u6253\u5F00\u8BC4\u5BA1\u3002",
  "gh.local.lost": "\u627E\u4E0D\u5230\u65B0\u5EFA\u7684\u5DE5\u4F5C\u533A\u3002",
  "gh.local.looking": "\u6B63\u5728\u67E5\u627E PR\u2026",
  "gh.openUrlAria": "\u62C9\u53D6\u8BF7\u6C42 URL",
  "gh.opening": "\u6B63\u5728\u4ECE GitHub \u8BFB\u53D6 PR\u2026",
  "gh.opened": "\u5DF2\u5728\u65B0\u6807\u7B7E\u9875\u6253\u5F00\u3002",
  "tabs.aria": "\u5217\u8868",
  "behavior.title": "\u884C\u4E3A\u53D8\u5316",
  "behavior.ask": "\u5C31\u6B64\u53D8\u5316\u5411\u667A\u80FD\u4F53\u63D0\u95EE",
  "tabs.findings": "\u610F\u89C1 {n}",
  "tabs.files": "\u6587\u4EF6 {n}",
  "tabs.conversation": "\u5BF9\u8BDD {n}",
  "order.title": "\u5BA1\u9605\u987A\u5E8F",
  "order.collapse": "\u6536\u8D77\u5173\u7CFB\u56FE",
  "order.expand": "\u5C55\u5F00\u5173\u7CFB\u56FE",
  "order.current": "\u6B63\u5728\u67E5\u770B",
  "order.viewed": "\u5DF2\u67E5\u770B",
  "order.more": "\u53E6\u6709 {n} \u9879",
  "order.startTitle": "\u4ECE\u54EA\u91CC\u5F00\u59CB",
  "order.intro": "\u5C55\u5F00\u5173\u7CFB\u56FE\uFF0C\u67E5\u770B\u53D8\u66F4\u6587\u4EF6\u4E4B\u95F4\u7684\u8054\u7CFB\u3002",
  "order.show": "\u67E5\u770B\u5173\u7CFB\u56FE",
  "order.start": "\u4ECE\u7B2C\u4E00\u4E2A\u6587\u4EF6\u5F00\u59CB",
  "order.later": "\u7A0D\u540E",
  "order.first": "\u4F18\u5148\u67E5\u770B",
  "order.types": "\u7C7B\u578B\u548C API",
  "order.typesReason": "\u5148\u67E5\u770B\u8FD9\u6B21\u53D8\u66F4\u6D89\u53CA\u7684\u63A5\u53E3\u7EA6\u5B9A\u3002",
  "order.core": "\u6838\u5FC3\u903B\u8F91",
  "order.coreReason": "\u67E5\u770B\u884C\u4E3A\u5982\u4F55\u53D8\u5316\u3002",
  "order.callers": "\u8C03\u7528\u65B9",
  "order.callersReason": "\u67E5\u770B\u54EA\u4E9B\u4EE3\u7801\u4F7F\u7528\u4E86\u65B0\u7684\u884C\u4E3A\u3002",
  "order.tests": "\u6D4B\u8BD5",
  "order.testsReason": "\u68C0\u67E5\u53D8\u66F4\u8986\u76D6\u4E86\u54EA\u4E9B\u60C5\u51B5\u3002",
  "order.skim": "\u53EF\u7565\u8BFB",
  "order.skimReason": "\u7565\u8BFB\u751F\u6210\u6587\u4EF6\u3001\u9501\u6587\u4EF6\u3001mock\u3001story\u3001\u56FE\u7247\u3001\u91CD\u547D\u540D\u548C\u5BFC\u5165\u53D8\u66F4\u3002",
  "files.viewedAria": "\u5728 GitHub \u4E0A\u5DF2\u67E5\u770B\uFF1A{path} ({key.viewed})",
  "files.threads": "{n} \u4E2A\u672A\u89E3\u51B3\u8BA8\u8BBA",
  "agent.choose": "\u9009\u62E9\u667A\u80FD\u4F53\u548C\u6A21\u578B",
  "agent.openChoice": "\u6253\u5F00 {agent}",
  "agent.opening": "\u6B63\u5728\u6253\u5F00 {agent}\u2026",
  "agent.searchChoice": "\u641C\u7D22\u667A\u80FD\u4F53\u548C\u6A21\u578B",
  "agent.modelDefault": "\u9ED8\u8BA4",
  "agent.effort": "\u63A8\u7406\u5F3A\u5EA6",
  "agent.loadingList": "\u6B63\u5728\u52A0\u8F7D\u667A\u80FD\u4F53\u2026",
  "agent.loadingModels": "\u6B63\u5728\u52A0\u8F7D\u6A21\u578B\u2026",
  "agent.modelsMissing": "\u65E0\u6CD5\u8BFB\u53D6\u6B64\u667A\u80FD\u4F53\u7684\u6A21\u578B\u3002",
  "agent.listMissing": "\u65E0\u6CD5\u8BFB\u53D6\u5DF2\u5B89\u88C5\u7684\u667A\u80FD\u4F53\u5217\u8868\u3002",
  "agent.choiceNext": "\u5C06\u5728\u4E0B\u6B21\u542F\u52A8\u65B0\u667A\u80FD\u4F53\u65F6\u751F\u6548\u3002",
  "agent.toolsSettings": "\u5728 Orca \u8BBE\u7F6E \u2192 MCP \u670D\u52A1\u5668\u4E2D\u4E3A\u6B64\u667A\u80FD\u4F53\u542F\u7528 Verdict\uFF0C\u5426\u5219\u56DE\u7B54\u4EC5\u5728\u7EC8\u7AEF\u663E\u793A\u3002",
  "agent.toolsTerminal": "\u56DE\u7B54\u4EC5\u5728\u7EC8\u7AEF\u663E\u793A\u3002",
  "agent.noChoiceMatches": "\u672A\u627E\u5230\u5339\u914D\u7684\u667A\u80FD\u4F53\u6216\u6A21\u578B\u3002",
  "agent.choiceUnavailable": "{agent} \u65E0\u6CD5\u6253\u5F00\u3002\u8BF7\u9009\u62E9\u5DF2\u5B89\u88C5\u7684\u667A\u80FD\u4F53\u3002{detail}",
  "agent.openFailed": "{agent} \u65E0\u6CD5\u6253\u5F00\uFF1A{error}",
  "agent.defaultUnknown": "\u65E0\u6CD5\u8BFB\u53D6 Orca \u9ED8\u8BA4\u6253\u5F00\u54EA\u4E2A\u667A\u80FD\u4F53 ({reason})\uFF0C\u56E0\u6B64\u6CA1\u6709\u6253\u5F00\u4EFB\u4F55\u5185\u5BB9\u3002\u8BF7\u91CD\u8BD5\uFF0C\u6216\u5728\u8BC4\u5BA1\u6807\u9898\u680F\u6216 Verdict \u8BBE\u7F6E\u4E2D\u9009\u62E9\u667A\u80FD\u4F53\u3002",
  "agent.modelUnavailable": "{agent} \u65E0\u6CD5\u4F7F\u7528 {model}\u3002\u8BF7\u9009\u62E9\u5176\u4ED6\u6A21\u578B\u3002",
  "agent.launchUnconfirmed": "{agent} \u53EF\u80FD\u6CA1\u6709\u542F\u52A8\u3002\u91CD\u8BD5\u524D\u8BF7\u68C0\u67E5\u7EC8\u7AEF\u3002",
  "agent.open": "\u6253\u5F00\u667A\u80FD\u4F53",
  "agent.openTitle": "\u5728 {workspace} \u4E2D\u4E3A\u6B64\u8BC4\u5BA1\u542F\u52A8\u667A\u80FD\u4F53\u4F1A\u8BDD\uFF08\u82E5\u5DF2\u5728\u8FD0\u884C\u5219\u5207\u6362\u8FC7\u53BB\uFF09\u3002\u4E4B\u540E\u7684\u63D0\u95EE\u90FD\u53D1\u7ED9\u5B83\u3002",
  "agent.chip": "{agent} \xB7 {state}",
  "agent.chipTitle": "\u63A5\u6536\u4F60\u63D0\u95EE\u7684 {workspace} \u4E2D\u7684\u667A\u80FD\u4F53\u4F1A\u8BDD\u3002\u70B9\u51FB\u663E\u793A\u5176\u7EC8\u7AEF\u3002",
  "agent.state.working": "\u5DE5\u4F5C\u4E2D",
  "agent.state.blocked": "\u9700\u8981\u4F60",
  "agent.state.waiting": "\u9700\u8981\u4F60",
  "agent.state.done": "\u5C31\u7EEA",
  "agent.noWorkspace": "{remote, select, none {\u6CA1\u6709\u68C0\u51FA {repo} \u4E2D\u8FD9\u4E2A PR \u7684 Orca \u5DE5\u4F5C\u533A\u3002\u6DFB\u52A0\u4E00\u4E2A\uFF08\u6216\u6253\u5F00\u5176\u6587\u4EF6\u5939\uFF09\u5373\u53EF\u5C31\u6B64 PR \u8BE2\u95EE\u667A\u80FD\u4F53\u3002} other {{repo} \u53EA\u68C0\u51FA\u5728\u8FDC\u7A0B\uFF08SSH\uFF09\u5DE5\u4F5C\u533A {remote} \u4E2D\u3002Verdict \u53EA\u5728\u672C\u673A\u8FD0\u884C\u667A\u80FD\u4F53\u548C git\uFF1A\u6DFB\u52A0 {repo} \u7684\u672C\u5730\u5DE5\u4F5C\u533A\u540E\u5373\u53EF\u5C31\u6B64 PR \u8BE2\u95EE\u667A\u80FD\u4F53\u3002}}",
  "agent.blocked": "{agent} \u9700\u8981\u4F60\u7684\u8F93\u5165",
  "agent.blockedHow": "\u5B83\u6B63\u5728\u7EC8\u7AEF\u4E2D\u7B49\u5F85\u56DE\u7B54\u3002\u70B9\u51FB\u72B6\u6001\u680F\u4E2D\u7684 Verdict \u524D\u5F80\u3002",
  "agent.blockedAsk": "{agent} \u6B63\u5728\u7EC8\u7AEF\u4E2D\u7B49\u5F85\u56DE\u7B54\uFF0C\u56E0\u6B64\u672A\u53D1\u9001\u3002\u5DF2\u6253\u5F00\u5B83\u7684\u7EC8\u7AEF\uFF1A\u56DE\u7B54\u540E\u518D\u95EE\u4E00\u6B21\u3002",
  "agent.stopped": "{agent} \u505C\u6B62\u4E86\uFF0C\u672A\u5199\u51FA\u8BC4\u5BA1",
  "agent.exited": "{agent} \u5DF2\u9000\u51FA\uFF0C\u672A\u5199\u51FA\u8BC4\u5BA1",
  "agent.timeout": "30 \u5206\u949F\u540E\u4ECD\u6CA1\u6709 {agent} \u7684\u8BC4\u5BA1",
  "agent.stoppedHow": "{tail, select, none {\u70B9\u51FB\u72B6\u6001\u680F\u4E2D\u7684 Verdict \u6253\u5F00\u5176\u7EC8\u7AEF\u67E5\u770B\u539F\u56E0\uFF0C\u7136\u540E\u518D\u8BF7\u6C42\u4E00\u6B21\u3002} other {\u6700\u540E\u51E0\u884C\uFF1A\u201C{tail}\u201D\u3002\u70B9\u51FB\u72B6\u6001\u680F\u4E2D\u7684 Verdict \u6253\u5F00\u5176\u7EC8\u7AEF\uFF0C\u7136\u540E\u518D\u8BF7\u6C42\u4E00\u6B21\u3002}}",
  "agent.gaveUp": "{what}\u3002{how}",
  "agent.questionNoSession": "\u6CA1\u6709\u53EF\u56DE\u7B54\u7684\u4EE3\u7406\u4F1A\u8BDD\u3002\u8BF7\u5728\u5BA1\u67E5\u9875\u9876\u90E8\u6253\u5F00\u6216\u542F\u52A8\u4EE3\u7406\uFF0C\u7136\u540E\u91CD\u65B0\u63D0\u95EE\u3002",
  "agent.notKept": "Orca \u663E\u793A\u4EE3\u7406\u671F\u95F4 Verdict \u65E0\u6CD5\u4FDD\u5B58\u8FD9\u4E2A\u63D0\u95EE\uFF0C\u6240\u4EE5\u6CA1\u6709\u53D1\u9001\u3002\u8BF7\u5C11\u9009\u51E0\u884C\u6216\u5173\u95ED\u4E00\u4E9B\u63D0\u95EE\u5361\u7247\uFF0C\u7136\u540E\u518D\u95EE\u4E00\u6B21\u3002",
  "agent.notShown": "Orca \u672A\u80FD\u6253\u5F00\u4EE3\u7406\u6240\u5728\u7684 {workspace}\uFF0C\u6240\u4EE5\u63D0\u95EE\u6CA1\u6709\u53D1\u9001\u3002\u8BF7\u518D\u95EE\u4E00\u6B21\u3002",
  "agent.askUnknown": "\u65E0\u6CD5\u786E\u8BA4\u8FD9\u4E2A\u63D0\u95EE\u662F\u5426\u5DF2\u9001\u8FBE\uFF0C\u4EE3\u7406\u53EF\u80FD\u5DF2\u7ECF\u6536\u5230\u3002\u8BF7\u5148\u67E5\u770B\u5B83\u7684\u7EC8\u7AEF\uFF0C\u518D\u91CD\u65B0\u63D0\u95EE\u3002",
  "agent.findingGone": "\u8FD9\u4E2A\u95EE\u9898\u5DF2\u4E0D\u5728\u5BA1\u67E5\u6587\u4EF6\u4E2D\uFF0C\u6240\u4EE5\u63D0\u95EE\u6CA1\u6709\u53D1\u9001\u3002\u8BF7\u91CD\u65B0\u6253\u5F00\u5BA1\u67E5\u540E\u518D\u95EE\u3002",
  "statusbar.more": "{text} \xB7 \u53E6\u6709 {n} \u4E2A",
  "skills.fail.lastLines": "\u6700\u540E\u51E0\u884C\uFF1A\u201C{tail}\u201D\u3002",
  "skills.refreshing": "\u6B63\u5728\u5237\u65B0\u2026",
  "skills.opensAgent": "\u8FD0\u884C\u65F6\u4F1A\u5148\u6253\u5F00\u667A\u80FD\u4F53",
  "skills.typed": "/ \u8F93\u5165\u8FD0\u884C",
  "skills.typedTitle": "\u50CF\u4F60\u5728\u4F1A\u8BDD\u4E2D\u8F93\u5165 /\u540D\u79F0 \u4E00\u6837\u8FD0\u884C\uFF08\u667A\u80FD\u4F53\u65E0\u6CD5\u81EA\u884C\u8C03\u7528\uFF09",
  "skills.fail.gone": "\u667A\u80FD\u4F53\u7684\u7EC8\u7AEF\u5DF2\u5173\u95ED",
  "skills.fail.notStarted": "\u667A\u80FD\u4F53\u5728\u4E00\u5206\u949F\u5185\u6CA1\u6709\u5F00\u59CB",
  "skills.fail.noDone": "\u667A\u80FD\u4F53\u7ED3\u675F\u65F6\u6CA1\u6709\u8C03\u7528 review_skill_done\uFF1A\u8BF7\u67E5\u770B\u5176\u7EC8\u7AEF\uFF08\u6709\u4E9B\u6280\u80FD\u5728\u6709\u672A\u63D0\u4EA4\u66F4\u6539\u65F6\u4F1A\u62D2\u7EDD\u8FD0\u884C\uFF09",
  "skills.fail.timeout": "\u4E24\u5C0F\u65F6\u5185\u6CA1\u6709\u7ED3\u679C",
  "skills.fail.lost": "Verdict \u4E22\u5931\u4E86\u8FD9\u6B21\u8FD0\u884C\u5DF2\u53D1\u9001\u5185\u5BB9\u7684\u8BB0\u5F55\uFF1A\u8BF7\u91CD\u65B0\u8FD0\u884C",
  "skills.button": "\u5BA1\u67E5\u6280\u80FD",
  "skills.title": "\u9009\u62E9\u667A\u80FD\u4F53\u4F1A\u8BDD\u7684\u5BA1\u67E5\u6280\u80FD\u5E76\u5728\u6B64\u5BA1\u67E5\u4E0A\u8FD0\u884C",
  "skills.aria": "\u5BA1\u67E5\u6280\u80FD",
  "skills.loading": "\u6B63\u5728\u83B7\u53D6\u5217\u8868\u2026",
  "skills.refresh": "\u5237\u65B0",
  "skills.empty": "\u6B64\u4F1A\u8BDD\u672A\u62A5\u544A\u5BA1\u67E5\u6280\u80FD",
  "skills.run": "\u8FD0\u884C\uFF08{n} \u4E2A\uFF09",
  "skills.importing": "\u6B63\u5728\u5BFC\u5165 {name} \u7684\u7ED3\u679C",
  "skills.importFailed": "\u5BFC\u5165\u5931\u8D25\uFF1A{reason}",
  "skills.waitFocus": "\u6253\u5F00 {workspace} \u5DE5\u4F5C\u533A\u540E\u7EE7\u7EED",
  "skills.running": "\u6280\u80FD\u4ECD\u5728\u8FD0\u884C",
  "skills.otherReview": "\u6807\u7B7E\u9875\u73B0\u5728\u663E\u793A\u7684\u662F\u53E6\u4E00\u4EFD\u8BC4\u5BA1\u6216\u6587\u4EF6\uFF0C\u56E0\u6B64\u6CA1\u6709\u53D1\u9001\u6280\u80FD",
  "skills.mcpHelp": "\u5982\u679C\u7F3A\u5C11 {server}\uFF0C\u8BF7\u5728 Orca \u7684 MCP \u670D\u52A1\u5668\u8BBE\u7F6E\u4E2D\u4E3A\u6B64\u4EE3\u7406\u548C\u5DE5\u4F5C\u533A\u542F\u7528\u5B83\u3002\u5728\u6B64\u6253\u5F00\u65B0\u7EC8\u7AEF\uFF0C\u5728 Claude Code \u4E2D\u7528 /mcp \u68C0\u67E5\u8FDE\u63A5\uFF0C\u7136\u540E\u70B9\u51FB\u5237\u65B0\u3002",
  "skills.noSession": "\u6CA1\u6709\u6253\u5F00\u7684\u667A\u80FD\u4F53\u4F1A\u8BDD\u3002\u5148\u6253\u5F00\u667A\u80FD\u4F53\uFF0C\u5B83\u4F1A\u53D1\u9001\u6280\u80FD\u5217\u8868\u3002",
  "skills.sent": "\u5DF2\u5C06 {name} \u53D1\u9001\u7ED9 {agent}",
  "skills.noReviewMd": "\u8FD8\u6CA1\u6709 REVIEW.md",
  "skills.noReviewMdWhy": "\u5B83\u8BF4\u660E\u5148\u770B\u54EA\u4E9B\u4EE3\u7801\u3001\u54EA\u4E9B\u53EF\u4EE5\u7565\u8BFB\u3002\u667A\u80FD\u4F53\u4F1A\u5728\u65B0\u7684\u5DE5\u4F5C\u6811\u4E2D\u9605\u8BFB\u4ED3\u5E93\u3001\u4EE5\u5F80\u7684 PR \u548C\u4F60\u81EA\u5DF1\u7684\u8BC4\u5BA1\uFF0C\u5E76\u5199\u51FA\u8349\u7A3F\u3002\u8FD9\u4F1A\u4F7F\u7528\u667A\u80FD\u4F53\u7684\u4EE4\u724C\u3002",
  "skills.draftReviewMd": "\u8D77\u8349 REVIEW.md",
  "skills.addTitle": "\u8865\u5145 REVIEW.md",
  "skills.addWhy": "\u667A\u80FD\u4F53\u4F1A\u5728\u65B0\u7684\u5DE5\u4F5C\u6811\u4E2D\u9605\u8BFB\u4F60\u5728 GitHub \u548C Verdict \u4E2D\u7684\u8BC4\u5BA1\uFF0C\u5982\u679C\u6709\u81F3\u5C11\u5728\u4E09\u4E2A PR \u4E2D\u63D0\u51FA\u8FC7\u7684\u610F\u89C1\uFF0C\u5C31\u5199\u6210\u53E5\u5B50\u4F9B\u4F60\u9009\u62E9\u3002\u8FD9\u4F1A\u4F7F\u7528\u667A\u80FD\u4F53\u7684\u4EE4\u724C\u3002",
  "skills.addReviewMd": "\u6839\u636E\u6211\u7684\u8BC4\u5BA1\u5EFA\u8BAE\u8865\u5145\u5185\u5BB9",
  "skills.addNone": "\u667A\u80FD\u4F53\u5DF2\u505C\u6B62\uFF0C\u6CA1\u6709\u5EFA\u8BAE\u8865\u5145\u5185\u5BB9",
  "skills.addNoFile": "\u4ED3\u5E93\u7684\u9ED8\u8BA4\u5206\u652F\u6CA1\u6709 REVIEW.md\uFF0C\u56E0\u6B64\u6CA1\u6709\u542F\u52A8\u667A\u80FD\u4F53\u3002",
  "skills.draftAway": "\u4E0D\u518D\u5728\u6B64\u4ED3\u5E93\u4E2D\u63D0\u793A REVIEW.md",
  "skills.draftStarted": "\u667A\u80FD\u4F53\u6B63\u5728\u65B0\u7684\u5DE5\u4F5C\u6811 {workspace} \u4E2D\u5904\u7406 REVIEW.md",
  "skills.draftLeft": "{error} \u4E3A\u8349\u7A3F\u521B\u5EFA\u7684\u5DE5\u4F5C\u6811 {workspace} \u4ECD\u7136\u4FDD\u7559\u3002",
  "skills.draftStarting": "\u4EE3\u7406\u53EF\u80FD\u4ECD\u5728\u542F\u52A8\u3002\u8BF7\u67E5\u770B\u5176\u7EC8\u7AEF\uFF0C\u6216\u4E00\u5206\u949F\u540E\u91CD\u8BD5\u3002",
  "skills.draftExists": "\u4ED3\u5E93\u7684\u9ED8\u8BA4\u5206\u652F\u5DF2\u6709 REVIEW.md\uFF0C\u56E0\u6B64\u6CA1\u6709\u542F\u52A8\u4EE3\u7406\u3002",
  "skills.draftNoProject": "Orca \u4E2D\u6CA1\u6709\u6B64\u4ED3\u5E93\u7684\u672C\u5730\u9879\u76EE\uFF0C\u65E0\u6CD5\u8D77\u8349\u3002",
  "skills.draftWriting": "\u667A\u80FD\u4F53\u6B63\u5728\u5904\u7406 REVIEW.md",
  "skills.draftReady": "REVIEW.md \u7684\u5EFA\u8BAE\u5DF2\u51C6\u5907\u597D",
  "skills.viewDraft": "\u67E5\u770B\u5EFA\u8BAE",
  "skills.draftStopped": "\u4EE3\u7406\u5DF2\u505C\u6B62\uFF0C\u4F46\u6CA1\u6709\u5199\u51FA REVIEW.md",
  "skills.draftGone": "\u8349\u7A3F\u5DF2\u4E0D\u5B58\u5728\u3002",
  "skills.cancel": "\u53D6\u6D88\u5176\u4F59",
  "skills.chipsAria": "\u5BA1\u67E5\u6280\u80FD\u8FD0\u884C",
  "skills.chipTitle": "{name} \xB7 {status} \xB7 \u70B9\u51FB\u53EA\u663E\u793A\u5176\u53D1\u73B0",
  "skills.status.queued": "\u6392\u961F\u4E2D",
  "skills.status.running": "\u8FD0\u884C\u4E2D",
  "skills.status.done": "\u5B8C\u6210",
  "skills.status.none": "\u65E0\u53D1\u73B0",
  "skills.status.failed": "\u5931\u8D25",
  "skills.status.cancelled": "\u5DF2\u53D6\u6D88",
  "git.noPath": "{ref} \u4E2D\u6CA1\u6709 {path}",
  "git.notFile": "\u65E0\u6CD5\u5C06 {path} \u4F5C\u4E3A\u6587\u4EF6\u8BFB\u53D6",
  "agent.ask": "\u63D0\u95EE",
  "agent.askTitle": "\u5C31\u6B64\u8BA8\u8BBA\u8BE2\u95EE\u667A\u80FD\u4F53\u4F1A\u8BDD",
  "agent.askPlaceholder": "\u4F60\u7684\u95EE\u9898\uFF08\u8BA8\u8BBA\u53CA\u5176\u4EE3\u7801\u4F1A\u4E00\u8D77\u53D1\u9001\uFF09",
  "agent.askHint": "\u53D1\u9001\u7ED9 {agent}\uFF1B\u5B83\u5728\u81EA\u5DF1\u7684\u7EC8\u7AEF\u4E2D\u56DE\u7B54\u3002",
  "agent.askHintNone": "\u5728\u6B64 PR \u7684\u5DE5\u4F5C\u533A\u542F\u52A8\u667A\u80FD\u4F53\uFF0C\u6216\u4F7F\u7528\u6B63\u5728\u8FD0\u884C\u7684\u90A3\u4E2A\u3002",
  "agent.send": "\u53D1\u9001",
  "agent.sentCard": "\u5DF2\u53D1\u9001\u7ED9 {agent}\u3002\u56DE\u7B54\u4F1A\u51FA\u73B0\u5728\u6B64\u610F\u89C1\u7684\u8BA8\u8BBA\u4E2D\u3002",
  "agent.sentTerminal": "\u5DF2\u53D1\u9001\u7ED9 {agent}\u3002\u5B83\u5728\u7EC8\u7AEF\u4E2D\u56DE\u7B54\uFF1A\u70B9\u51FB\u667A\u80FD\u4F53\u6309\u94AE\u67E5\u770B\u3002",
  "ask.waitingReply": "\u6B63\u5728\u7B49\u5F85\u56DE\u590D",
  "ask.waiting": "\u4EE3\u7406\u6B63\u5728\u56DE\u7B54\u2026 ",
  "ask.late": `\u8FD9\u91CC\u8FD8\u6CA1\u6709\u6536\u5230\u56DE\u7B54\u3002\u5982\u679C\u4F1A\u8BDD\u6CA1\u6709 ${MCP_NAME4} MCP \u5DE5\u5177\uFF0C\u56DE\u7B54\u5728\u5B83\u7684\u7EC8\u7AEF\u91CC\u3002`,
  "ask.lateRestart": "\u8FD9\u91CC\u8FD8\u6CA1\u6709\u6536\u5230\u56DE\u7B54\u3002\u6B64\u4F1A\u8BDD\u53EF\u80FD\u5728 Verdict \u6709\u5728\u6B64\u4F5C\u7B54\u7684\u5DE5\u5177 (review_reply) \u4E4B\u524D\u542F\u52A8\uFF1A\u90A3\u6837\u56DE\u7B54\u5728\u7EC8\u7AEF\u91CC\uFF0C\u91CD\u542F\u4F1A\u8BDD\u540E\u56DE\u7B54\u4F1A\u663E\u793A\u5728\u8FD9\u91CC\u3002",
  "ask.aboutThread": "\u5173\u4E8E\u6B64\u8BA8\u8BBA\u7684\u63D0\u95EE",
  "ask.toSession": "\u5728\u4F1A\u8BDD\u4E2D\u67E5\u770B",
  "ask.more": "\u7EE7\u7EED\u63D0\u95EE\uFF08\u672C\u6B21\u5BF9\u8BDD\u4F1A\u4E00\u8D77\u53D1\u9001\uFF09",
  "ask.followUp": "\u7EE7\u7EED\u63D0\u95EE",
  "ask.cardAria": "\u5173\u4E8E\u6240\u9009\u884C\u7684\u63D0\u95EE",
  "agent.explainFinding": "\u8BF7\u89E3\u91CA\u8FD9\u6761\u610F\u89C1\u3002",
  "prs.title": "\u62C9\u53D6\u8BF7\u6C42",
  "prs.requested": "\u8BF7\u6C42\u6211\u5BA1\u67E5",
  "prs.requestedHint": "\u7B49\u5F85\u4F60\u6216\u4F60\u7684\u56E2\u961F\u5BA1\u67E5\u7684 PR",
  "prs.mine": "\u6211\u7684 PR",
  "prs.mineHint": "\u4F60\u6253\u5F00\u7684 PR",
  "prs.unapproved": "\u5C1A\u672A\u6279\u51C6",
  "prs.unapprovedHint": "\u4ED6\u4EBA\u6253\u5F00\u7684\u3001\u65E2\u975E\u8349\u7A3F\u4E5F\u672A\u83B7\u6279\u51C6\u7684 PR",
  "prs.wip": "\u6392\u9664\u8FDB\u884C\u4E2D",
  "prs.wipHint": "\u9690\u85CF\u5E26\u6709 {labels} \u6807\u7B7E\u7684 PR",
  "prs.filters": "\u7B5B\u9009\u5668",
  "prs.filterOn": "\u5F00",
  "prs.filterOff": "\u5173",
  "prs.showAny": "\u8981\u663E\u793A\u7684 PR \xB7 \u5F00\u542F\u591A\u4E2A\u65F6\u5408\u5E76\u663E\u793A",
  "prs.showNone": "\u8981\u663E\u793A\u7684 PR \xB7 \u5747\u672A\u5F00\u542F\uFF0C\u663E\u793A\u6240\u6709\u6253\u5F00\u7684 PR",
  "prs.narrow": "\u8FDB\u4E00\u6B65\u7B5B\u9009",
  "prs.keep": "\u5C06 {name} \u653E\u5728\u5217\u8868\u4E0A\u65B9",
  "prs.unkeep": "\u5C06 {name} \u4ECE\u5217\u8868\u4E0A\u65B9\u79FB\u9664",
  "prs.edit": "\u7F16\u8F91 {name}",
  "prs.editing": "\u7F16\u8F91\u201C{name}\u201D",
  "prs.name": "\u540D\u79F0",
  "prs.description": "\u8BF4\u660E\uFF08\u60AC\u505C\u65F6\u663E\u793A\uFF09",
  "prs.condition": "\u5B9E\u9645\u6761\u4EF6",
  "prs.deleteFilter": "\u5220\u9664\u7B5B\u9009\u5668",
  "prs.deleted": "\u5DF2\u5220\u9664\u201C{name}\u201D",
  "prs.noFilters": "\u6CA1\u6709\u7B5B\u9009\u5668\uFF0C\u56E0\u6B64\u663E\u793A\u6240\u6709\u6253\u5F00\u7684 PR",
  "prs.condRequested": "\u5DF2\u8BF7\u6C42\u4F60\u6216\u4F60\u7684\u56E2\u961F\u5BA1\u67E5",
  "prs.condNotRequested": "\u672A\u8BF7\u6C42\u4F60\u6216\u4F60\u7684\u56E2\u961F\u5BA1\u67E5",
  "prs.condMine": "\u7531\u4F60\u6253\u5F00",
  "prs.condOthers": "\u7531\u4ED6\u4EBA\u6253\u5F00",
  "prs.condDraft": "\u662F\u8349\u7A3F",
  "prs.condNoDraft": "\u4E0D\u662F\u8349\u7A3F",
  "prs.condReview": "\u5BA1\u67E5\u72B6\u6001\u4E3A\u4EE5\u4E0B\u4E4B\u4E00\uFF1A{states}",
  "prs.condNoReview": "\u5BA1\u67E5\u72B6\u6001\u4E0D\u662F\u4EE5\u4E0B\u4EFB\u4F55\u4E00\u79CD\uFF1A{states}",
  "prs.condNone": "\u5C1A\u65E0\u5BA1\u67E5",
  "prs.condLabel": "\u5E26\u6709\u4EE5\u4E0B\u4EFB\u4E00\u6807\u7B7E\uFF1A{labels}",
  "prs.condNoLabel": "\u4E0D\u5E26\u4EE5\u4E0B\u4EFB\u4F55\u6807\u7B7E\uFF1A{labels}",
  "prs.ask": "\u5199\u4E0B\u8981\u6DFB\u52A0\u3001\u66F4\u6539\u6216\u5220\u9664\u7684\u5185\u5BB9",
  "prs.askShort": "\u8981\u6539\u4EC0\u4E48\uFF1F",
  "prs.asking": "\u6B63\u5728\u66F4\u6539\u7B5B\u9009\u5668\u2026",
  "prs.askUnusable": "\u667A\u80FD\u4F53\u7684\u56DE\u7B54\u65E0\u6CD5\u4F7F\u7528\uFF0C\u56E0\u6B64\u6CA1\u6709\u4EFB\u4F55\u66F4\u6539\u3002\u8BF7\u6362\u4E2A\u8BF4\u6CD5\u518D\u8BD5\u3002",
  "prs.askUnknown": "GitHub \u4E0A\u6CA1\u6709\u6B64\u8D26\u53F7\uFF0C\u56E0\u6B64\u6CA1\u6709\u4EFB\u4F55\u66F4\u6539\uFF1A{people}",
  "prs.askStale": "\u7B5B\u9009\u5668\u5728\u6B64\u671F\u95F4\u5DF2\u66F4\u6539\uFF0C\u56E0\u6B64\u6CA1\u6709\u6267\u884C\u3002\u8BF7\u91CD\u65B0\u53D1\u9001\u3002",
  "prs.askNothing": "\u65E0\u9700\u66F4\u6539\uFF1A\u7B5B\u9009\u5668\u5DF2\u7ECF\u662F\u8FD9\u6837\u3002",
  "prs.checkNames": "GitHub \u4E0D\u4F1A\u63D0\u793A\u6807\u7B7E\u6216\u5206\u652F\u4E0D\u5B58\u5728\uFF0C\u8BF7\u68C0\u67E5\u62FC\u5199\uFF1A{names}",
  "prs.added": "\u5DF2\u6DFB\u52A0\u201C{name}\u201D\uFF0C\u5DF2\u6253\u5F00\u5E76\u653E\u5728\u5217\u8868\u4E0A\u65B9\u3002{description}",
  "prs.addedOnly": "\u5DF2\u6DFB\u52A0\u201C{name}\u201D\u3002{description}",
  "prs.renamed": "\u5DF2\u5C06\u201C{old}\u201D\u91CD\u547D\u540D\u4E3A\u201C{name}\u201D",
  "prs.changed": "\u5DF2\u66F4\u6539\u201C{name}\u201D\u3002{description}",
  "prs.turnedOn": "\u5DF2\u6253\u5F00\u201C{name}\u201D",
  "prs.turnedOff": "\u5DF2\u5173\u95ED\u201C{name}\u201D",
  "prs.nowKept": "\u5DF2\u5C06\u201C{name}\u201D\u653E\u5728\u5217\u8868\u4E0A\u65B9",
  "prs.nowUnkept": "\u5DF2\u5C06\u201C{name}\u201D\u4ECE\u5217\u8868\u4E0A\u65B9\u79FB\u8D70",
  "prs.reordered": "\u5DF2\u66F4\u6539\u987A\u5E8F",
  "prs.left": "\u5269\u4F59 PR\uFF1A{count}",
  "prs.me": "\u4F60",
  "prs.condNot": "\u4E0D\u7B26\u5408\uFF1A{condition}",
  "prs.condAskedOf": "\u5DF2\u8BF7\u6C42\u4EE5\u4E0B\u4EFB\u4E00\u4EBA\u5BA1\u67E5\uFF1A{people}",
  "prs.condBy": "\u7531\u4EE5\u4E0B\u4EFB\u4E00\u4EBA\u6253\u5F00\uFF1A{people}",
  "prs.condReviewedBy": "\u4EE5\u4E0B\u4EFB\u4E00\u4EBA\u5DF2\u5BA1\u67E5\uFF1A{people}",
  "prs.condCommenter": "\u4EE5\u4E0B\u4EFB\u4E00\u4EBA\u5DF2\u8BC4\u8BBA\uFF1A{people}",
  "prs.condMentions": "\u63D0\u53CA\u4EE5\u4E0B\u4EFB\u4E00\u4EBA\uFF1A{people}",
  "prs.condAssignee": "\u5206\u914D\u7ED9\u4EE5\u4E0B\u4EFB\u4E00\u4EBA\uFF1A{people}",
  "prs.condPending": "\u68C0\u67E5\u672A\u5B8C\u6210\u6216\u6CA1\u6709\u68C0\u67E5",
  "prs.condTitle": "\u6807\u9898\u5305\u542B\u4EE5\u4E0B\u4EFB\u4E00\u9879\uFF1A{words}",
  "prs.condBase": "\u5408\u5E76\u5230\u4EE5\u4E0B\u4EFB\u4E00\u5206\u652F\uFF1A{branches}",
  "prs.condCommentsMin": "\u8BC4\u8BBA\u6570\u81F3\u5C11\u4E3A {count}",
  "prs.condCommentsMax": "\u8BC4\u8BBA\u6570\u81F3\u591A\u4E3A {count}",
  "prs.condOpenedBefore": "\u6253\u5F00\u5DF2\u8D85\u8FC7 {time}",
  "prs.condOpenedWithin": "\u5728\u6700\u8FD1 {time} \u5185\u6253\u5F00",
  "prs.condUpdatedBefore": "\u4E0A\u6B21\u66F4\u65B0\u5DF2\u8D85\u8FC7 {time}",
  "prs.condUpdatedWithin": "\u5728\u6700\u8FD1 {time} \u5185\u66F4\u65B0",
  "prs.noneLeft": "\u6CA1\u6709\u7B26\u5408\u5DF2\u5F00\u542F\u7B5B\u9009\u5668\u7684 PR",
  "prs.refresh": "\u5237\u65B0",
  "prs.search": "\u6807\u9898\u3001\u7F16\u53F7\u3001\u4F5C\u8005\u3001\u9879\u76EE",
  "prs.refreshFailed": "\u5237\u65B0\u5931\u8D25\uFF0C\u4ECD\u663E\u793A\u4E0A\u6B21\u7684\u5217\u8868\u3002",
  "prs.loading": "\u6B63\u5728\u8BFB\u53D6\u62C9\u53D6\u8BF7\u6C42\u2026",
  "prs.open": "\u5F00\u653E",
  "prs.required": "\u9700\u8981\u8BC4\u5BA1",
  "prs.approved": "\u5DF2\u6279\u51C6",
  "prs.passed": "\u68C0\u67E5\u901A\u8FC7",
  "prs.running": "\u68C0\u67E5\u8FDB\u884C\u4E2D",
  "prs.comments": "\u8BC4\u8BBA",
  "prs.openedByAt": "{author} \u4E8E{time}\u521B\u5EFA",
  "prs.openedAt": "\u521B\u5EFA\u4E8E{time}",
  "prs.openedBy": "\u7531 {author} \u521B\u5EFA",
  "prs.updatedAt": "\u66F4\u65B0\u4E8E{time}",
  "prs.failed": "\u68C0\u67E5\u5931\u8D25",
  "prs.changes": "\u8981\u6C42\u4FEE\u6539",
  "prs.commits": "\u6709\u65B0\u63D0\u4EA4",
  "prs.draft": "\u8349\u7A3F",
  "prs.opening": "\u6B63\u5728\u6253\u5F00\u2026",
  "prs.openFailed": "\u65E0\u6CD5\u6253\u5F00\u5BA1\u67E5",
  "prs.more": "\u52A0\u8F7D\u66F4\u591A",
  "prs.partial": "\u65E0\u6CD5\u8BFB\u53D6\u90E8\u5206\u9879\u76EE",
  "prs.noMatch": "\u6CA1\u6709\u5339\u914D\u7684\u62C9\u53D6\u8BF7\u6C42",
  "prs.noAll": "\u6CA1\u6709\u6253\u5F00\u7684\u62C9\u53D6\u8BF7\u6C42",
  "prs.hideRepo": "\u5728\u4FA7\u8FB9\u680F\u4E2D\u9690\u85CF {repo}",
  "prs.show": "\u663E\u793A",
  "prs.showRepo": "\u5728\u4FA7\u8FB9\u680F\u4E2D\u663E\u793A {repo}",
  "prs.hiddenRepos": "\u5DF2\u9690\u85CF\u7684\u4ED3\u5E93\uFF08{count}\uFF09",
  "prs.allHidden": "\u6240\u6709\u4ED3\u5E93\u90FD\u5DF2\u9690\u85CF",
  "prs.allHiddenHint": "\u53EF\u4ECE\u4E0B\u65B9\u7684\u201C\u5DF2\u9690\u85CF\u7684\u4ED3\u5E93\u201D\u4E2D\u91CD\u65B0\u663E\u793A",
  "prs.unreadable": "\u8BF7\u68C0\u67E5\u9879\u76EE\u8BBF\u95EE\u6743\u9650\u540E\u5237\u65B0\u3002",
  "prs.workspace": "\u6B64\u9879\u76EE\u6CA1\u6709\u53EF\u7528\u7684\u4E3B\u5DE5\u4F5C\u533A\u3002",
  "prs.account": "GitHub \u8D26\u6237\u5DF2\u66F4\u6539\uFF0C\u8BF7\u5237\u65B0\u5217\u8868\u3002",
  "prs.previous": "\u4E0A\u4E00\u9875",
  "prs.next": "\u4E0B\u4E00\u9875",
  "prs.truncated": "Orca \u4EC5\u8FD4\u56DE\u4E86\u90E8\u5206\u9879\u76EE\u3002",
  "prs.searchLimit": "GitHub \u5728\u6B64\u4EC5\u8FD4\u56DE\u6BCF\u4E2A\u9879\u76EE\u6700\u8FD1\u66F4\u65B0\u7684 1,000 \u4E2A PR\u3002"
};

// src/i18n.ts
var CATALOGS = { en, ko, ja, zh, es, fr, pt };
var current = "en";
var MARK = "\u2063i18n:";
var coded = (key, params) => `${MARK}${key}${params ? JSON.stringify(params) : ""}`;
function codeOf(s) {
  const at2 = typeof s === "string" ? s.indexOf(MARK) : -1;
  if (at2 < 0) return void 0;
  const key = s.slice(at2 + MARK.length).split("{")[0];
  return key in en ? key : void 0;
}
function t(key, params = {}, loc = current) {
  const msg = CATALOGS[loc][key] ?? en[key];
  return msg.includes("{key.") ? withKeys(msg, params, loc) : format(msg, params, loc);
}
function withKeys(msg, params, loc) {
  const named2 = (s) => [...s.matchAll(/\{key\.(\w+)\}/g)].map((m) => m[1]);
  const whole = (s) => named2(s).every(keyOf);
  let text2 = msg.replace(/\s?[（(]\{key\.\w+\}[）)]/g, (s) => whole(s) ? s : "");
  if (!text2.includes("{step}")) text2 = text2.split(" \xB7 ").filter(whole).join(" \xB7 ") || text2;
  const keys = Object.fromEntries(named2(text2).map((a) => [`key.${a}`, keyOf(a) ?? `\u201C${t(ACTIONS[a][1], {}, loc)}\u201D`]));
  return format(text2, { ...keys, ...params }, loc);
}
function format(msg, params, loc = current, hash) {
  let out = "";
  for (let i = 0; i < msg.length; i++) {
    const c = msg[i];
    if (c === "#" && hash !== void 0) {
      out += hash;
      continue;
    }
    if (c !== "{") {
      out += c;
      continue;
    }
    const end = closing(msg, i);
    const body = msg.slice(i + 1, end);
    i = end;
    const [name, kind, ...rest] = splitTop(body);
    const v = params[name.trim()];
    if (kind === void 0) {
      out += v === void 0 ? "" : String(v);
      continue;
    }
    const cases = parseCases(rest.join(","));
    if (kind.trim() === "plural") {
      const n = Number(v ?? 0);
      const exact = cases.get(`=${n}`);
      const pick2 = exact ?? cases.get(new Intl.PluralRules(loc).select(n)) ?? cases.get("other") ?? "";
      out += format(pick2, params, loc, String(n));
    } else {
      out += format(cases.get(String(v)) ?? cases.get("other") ?? "", params, loc, hash);
    }
  }
  return out;
}
function closing(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  return s.length - 1;
}
function splitTop(body) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < body.length && parts.length < 2; i++) {
    if (body[i] === "{") depth++;
    else if (body[i] === "}") depth--;
    else if (body[i] === "," && !depth) {
      parts.push(body.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(body.slice(from));
  return parts;
}
function parseCases(s) {
  const cases = /* @__PURE__ */ new Map();
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf("{", i);
    if (open < 0) break;
    const end = closing(s, open);
    cases.set(s.slice(i, open).trim(), s.slice(open + 1, end));
    i = end + 1;
  }
  return cases;
}
var ACTIONS = {
  nextFinding: ["J", "key.nextFinding"],
  previousFinding: ["K", "key.previousFinding"],
  nextFile: ["Shift+J", "key.nextFile"],
  previousFile: ["Shift+K", "key.previousFile"],
  accept: ["A", "action.accept"],
  dismiss: ["D", "action.dismiss"],
  comment: ["C", "action.comment"],
  undo: ["U", "keys.undo"],
  nextNew: ["N", "key.nextNew"],
  fixAgain: ["R", "fix.reopen"],
  select: ["X", "keys.select"],
  layout: ["S", "key.layout"],
  fileLayout: ["Shift+S", "key.fileLayout"],
  list: ["B", "key.list"],
  focusView: ["F", "focus.label"],
  openFile: ["O", "key.openFile"],
  explain: ["E", "action.explain"],
  ask: ["?", "ask.button"],
  lineHistory: ["T", "history.title"],
  marks: ["M", "selectionMarks.title"],
  guide: ["H", "help.again"],
  guideLevel: ["L", "level.label"],
  viewed: ["V", "gh.viewed"]
};
var IDS = Object.keys(ACTIONS);
var settingOf = (a) => `key${a[0].toUpperCase()}${a.slice(1)}`;
var mac = () => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");
var BASE = "`1234567890-=[]\\;',./";
var SHIFTED = '~!@#$%^&*()_+{}|:"<>?';
var CODES = ["Backquote", ...[..."1234567890"].map((d) => `Digit${d}`), "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Comma", "Period", "Slash"];
var NAMED = { plus: "+", minus: "-", equal: "=", underscore: "_", comma: ",", period: ".", slash: "/", backslash: "\\", semicolon: ";", quote: "'", backquote: "`", bracketleft: "[", bracketright: "]" };
var MODIFIER = {
  mod: "Mod",
  cmd: "Mod",
  command: "Mod",
  meta: "Mod",
  cmdorctrl: "Mod",
  commandorcontrol: "Mod",
  ctrl: "Control",
  control: "Control",
  alt: "Alt",
  option: "Alt",
  opt: "Alt",
  shift: "Shift"
};
var GLYPH = { "\u2318": "Cmd+", "\u2303": "Ctrl+", "\u2325": "Alt+", "\u21E7": "Shift+" };
var kept = () => ["F12", "Shift+F12", "Alt+F12", "F4", "Shift+F4", ...mac() ? ["Control+-", "Control+Shift+-"] : []];
function parseKey(text2) {
  const s = text2.trim().replace(/[⌘⌃⌥⇧]/g, (g) => GLYPH[g]);
  if (s.toLowerCase() === "none") return "";
  const parts = s.split("+").map((x) => x.trim()).filter(Boolean);
  if (/(^|\+)\s*\+$/.test(s)) parts.push("+");
  const mods = /* @__PURE__ */ new Set();
  let key = "";
  for (const part of parts) {
    const mod = Object.hasOwn(MODIFIER, part.toLowerCase()) ? MODIFIER[part.toLowerCase()] : void 0;
    if (mod) mods.add(mod !== "Mod" ? mod : mac() ? "Meta" : "Control");
    else if (key) return void 0;
    else key = Object.hasOwn(NAMED, part.toLowerCase()) ? NAMED[part.toLowerCase()] : part;
  }
  const f = /^f([1-9]|1\d|2[0-4])$/i.test(key);
  if (!f && !/^[!-~]$/.test(key)) return void 0;
  key = f ? key.toUpperCase() : key.toLowerCase();
  if (f || mods.has("Meta") || mods.has("Control") || mods.has("Alt")) {
    const at2 = SHIFTED.indexOf(key);
    if (at2 >= 0) mods.add("Shift"), key = BASE[at2];
    const chord = withMods((m) => mods.has(m), key);
    return kept().includes(chord) ? void 0 : chord;
  }
  if (!mods.has("Shift")) return /[1-9]/.test(key) ? void 0 : key;
  return /[a-z]/.test(key) ? key.toUpperCase() : SHIFTED[BASE.indexOf(key)] ?? key;
}
var withMods = (has, key) => [...["Meta", "Control", "Alt", "Shift"].filter(has), key].join("+");
function resolveKeys(settings) {
  const wants = IDS.map((a) => {
    const own2 = parseKey(ACTIONS[a][0]);
    const value = settings[settingOf(a)];
    const read = typeof value === "string" && value.trim() ? parseKey(value) : own2;
    const key = read ?? own2;
    return { a, key, chosen: key !== own2, ...read === void 0 ? { unread: value } : {} };
  });
  const owner = /* @__PURE__ */ new Map();
  const out = /* @__PURE__ */ new Map();
  for (const { a, key, chosen, unread } of [...wants.filter((w) => w.chosen), ...wants.filter((w) => !w.chosen)]) {
    const to = key ? owner.get(key) : void 0;
    if (key && !to) owner.set(key, a);
    out.set(a, { ...to ? { key: "", lost: { key, to } } : { key }, changed: chosen || !!unread, ...unread ? { unread } : {} });
  }
  return out;
}
var bound = resolveKeys({});
var show = (key) => {
  if (/^[a-z]$/.test(key)) return key.toUpperCase();
  if (/^[A-Z]$/.test(key)) return `\u21E7${key}`;
  if (key.length === 1) return key;
  const glyph = mac() ? { Meta: "\u2318", Control: "\u2303", Alt: "\u2325" } : { Meta: "Meta+", Control: "Ctrl+", Alt: "Alt+" };
  return key.replace(/(Meta|Control|Alt)\+/g, (_, m) => glyph[m]).replace("Shift+", "\u21E7").toUpperCase().replace(/(CTRL|ALT|META)\+/g, (m) => m[0] + m.slice(1).toLowerCase());
};
var keyOf = (a) => show(bound.get(a).key) || void 0;

// src/cost.ts
var AGENT_KEYS = ["costUsd", "inputTokens", "outputTokens", "cacheReadTokens", "cacheCreationTokens", "durationMs"];
function agentUsageOf(v) {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return "usage: expected an object";
  const o = v;
  const out = {};
  for (const k of AGENT_KEYS) {
    if (o[k] === void 0) continue;
    if (typeof o[k] !== "number" || !Number.isFinite(o[k]) || o[k] < 0) return `usage.${k}: expected a number >= 0`;
    out[k] = o[k];
  }
  if (o.model !== void 0) {
    if (typeof o.model !== "string") return "usage.model: expected a string";
    out.model = o.model.slice(0, 80);
  }
  return out;
}
function addAgentUsage(a, b) {
  const out = { ...a };
  for (const k of AGENT_KEYS) if (b[k] !== void 0) out[k] = (out[k] ?? 0) + b[k];
  if (b.model) out.model = b.model;
  return out;
}

// src/cursor/cue.ts
var FORMS = ["pointer", "label", "ring", "spotlight", "highlight", "scroll-hint", "idle"];
var PR_KINDS = ["summary", "risk", "test-gap"];
var ARRIVES = ["pointer", "ring", "highlight"];
var PRIORITY = { answer: 90, tutorial: 80, walk: 70, offscreen: 60, done: 50, hint: 40, rest: 30, recap: 20, move: 10, idle: 0 };
var DIRECTOR_PRIORITY = { pointer: PRIORITY.move, label: PRIORITY.hint, ring: PRIORITY.move, spotlight: PRIORITY.move, highlight: PRIORITY.hint, "scroll-hint": PRIORITY.offscreen, idle: PRIORITY.idle };
var PLAN_SCHEMA = {
  type: "object",
  properties: {
    cues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          form: { type: "string", enum: [...FORMS] },
          target: { type: "string" },
          text: { type: "string" },
          durationMs: { type: "integer" },
          until: { type: "string", enum: ["time", "click", "key", "input", "scroll"] },
          arrive: { type: "string", enum: ["", ...ARRIVES] }
        },
        required: ["form", "target", "text", "durationMs", "until", "arrive"],
        additionalProperties: false
      }
    }
  },
  required: ["cues"],
  additionalProperties: false
};
var ITEM = PLAN_SCHEMA.properties.cues.items;
var PR_PLAN_SCHEMA = {
  ...PLAN_SCHEMA,
  properties: {
    cues: {
      type: "array",
      items: {
        ...ITEM,
        properties: { ...ITEM.properties, kind: { type: "string", enum: ["", ...PR_KINDS] }, basis: { type: "string" }, reason: { type: "string" } },
        required: [...ITEM.required, "kind", "basis", "reason"]
      }
    }
  }
};

// src/pr-digest.ts
var PR_SCHEMA = {
  ...PR_PLAN_SCHEMA,
  properties: {
    ...PR_PLAN_SCHEMA.properties,
    start: {
      type: "array",
      items: { type: "object", properties: { path: { type: "string" }, reason: { type: "string" } }, required: ["path", "reason"], additionalProperties: false }
    },
    summaries: {
      type: "array",
      items: { type: "object", properties: { hunk: { type: "string" }, text: { type: "string" } }, required: ["hunk", "text"], additionalProperties: false }
    }
  },
  required: ["cues", "start", "summaries"]
};

// src/explain.ts
var CHOICES = [{ choice: "why" }, { choice: "path" }, { choice: "fix" }];
var LEGACY_CHOICE_TEXT = { why: "\uC65C \uBB38\uC81C\uC778\uC9C0", path: "\uC5B4\uB5A4 \uACBD\uB85C\uB85C \uD130\uC9C0\uB294\uC9C0", fix: "\uC5B4\uB5BB\uAC8C \uACE0\uCE58\uB294\uC9C0" };
var LIVE_ID = /^live-(.+)-\d+$/;
function liftLiveSteps(f) {
  const steps = f.explain?.steps ?? [];
  if (!steps.some((s) => s.live)) return f;
  const groups = /* @__PURE__ */ new Map();
  for (const s of steps.filter((x) => x.live)) {
    const key = LIVE_ID.exec(s.id)?.[1] ?? "live";
    groups.set(key, [...groups.get(key) ?? [], s]);
  }
  const requests = f.explain?.requests ?? [];
  const lifted = [...groups].map(([key, group]) => {
    const q = requests.find((r) => r.id.startsWith(key));
    const label = CHOICES.map((c) => ({ choice: c.choice, label: LEGACY_CHOICE_TEXT[c.choice] })).find((c) => q?.text?.startsWith(c.label));
    const choice = label?.choice ?? (q?.kind === "trace" ? "path" : "more");
    const question = (label ? q.text.slice(label.label.length).replace(/^:\s*/, "") : q?.kind === "question" ? q.text : "") || void 0;
    const answer = group.filter((s) => s.kind === "claim").map((s) => s.kind === "claim" ? s.text : "").join(" ") || void 0;
    return {
      id: `answer-${q?.id ?? key}`,
      ...q ? { requestId: q.id } : {},
      choice,
      ...question ? { question } : {},
      at: q?.answeredLive ?? q?.at ?? (/* @__PURE__ */ new Date(0)).toISOString(),
      ...answer ? { answer } : {},
      steps: group.filter((s) => s.kind !== "claim")
    };
  });
  const explain = f.explain;
  return { ...f, explain: { ...explain, steps: steps.filter((s) => !s.live), answers: [...explain.answers ?? [], ...lifted] } };
}

// src/skills.ts
import { MCP_NAME as MCP_NAME5 } from "../src/build.mjs";
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var STATUSES = ["queued", "running", "done", "failed", "cancelled"];
var NAME_MAX = 120;
var DESC_MAX = 300;
var SAID_MAX = 500;
var typable = (text2) => text2.replace(/\r\n?/g, "\n").replace(/\t/g, "  ").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "\uFFFD");
function saidOf(raw) {
  const out = {};
  for (const k of ["verdict", "notChecked"]) {
    const v = raw[k];
    const chars = typeof v === "string" ? [...typable(v).replace(/\s+/g, " ").trim()] : [];
    if (chars.length) out[k] = chars.length > SAID_MAX ? `${chars.slice(0, SAID_MAX - 1).join("")}\u2026` : chars.join("");
  }
  return out;
}
var oneLine = (v) => typable(v) === v && !v.includes("\n");
var isName = (v) => typeof v === "string" && !!v.trim() && v.length <= NAME_MAX && oneLine(v) && !/[`"]/.test(v);
var isSession = (v) => typeof v === "string" && !!v.trim() && v.length <= 200 && oneLine(v) && !v.includes('"');
function skillsOf(raw) {
  if (!Array.isArray(raw) || raw.length > 100) return "expected an array of at most 100 { name, description }";
  const out = [];
  for (const [i, s] of raw.entries()) {
    const name = isObj(s) && typeof s.name === "string" ? s.name.trim() : void 0;
    if (!isName(name)) return `[${i}].name: a skill name (at most ${NAME_MAX} characters, no quotes or control characters)`;
    const description = typeof s.description === "string" ? s.description.trim().split("\n")[0].slice(0, DESC_MAX) : "";
    if (!out.some((x) => x.name === name)) out.push({ name, description });
  }
  return out;
}
function parseSkillList(raw) {
  if (!isObj(raw) || !isSession(raw.session) || typeof raw.at !== "string") return "expected { session, at, list }";
  const list = skillsOf(raw.list);
  return typeof list === "string" ? `list${list}` : { session: raw.session, at: raw.at, list };
}
function parseSkillRun(raw) {
  if (!isObj(raw) || !isSession(raw.session) || !Array.isArray(raw.items)) return "expected { session, items: [{ name, status }] }";
  const items = [];
  for (const [i, x] of raw.items.entries()) {
    if (!isObj(x) || !isName(x.name) || !STATUSES.includes(x.status)) return `items[${i}]: expected { name, status: ${STATUSES.join("|")} }`;
    items.push({ name: x.name, status: x.status, ...x.typed === true ? { typed: true } : {}, ...typeof x.note === "string" && x.note.trim() ? { note: x.note.slice(0, 300) } : {}, ...x.status === "done" ? saidOf(x) : {}, ...Number.isInteger(x.had) ? { had: x.had } : {}, ...x.status === "done" && x.none === true ? { none: true } : {} });
  }
  return { session: raw.session, ...typeof raw.id === "string" && /^[a-z0-9]{1,20}$/.test(raw.id) ? { id: raw.id } : {}, items };
}
var runningSkill = (r) => r.skillRun?.items.find((x) => x.status === "running");
var had = (r) => r.findings ? { had: r.findings.length } : {};
var noted = ({ note: _was, ...x }, note) => ({ ...x, ...note?.trim() ? { note: note.trim().slice(0, 300) } : {} });
var holdSkill = (r, name, note, run2) => !r.skillRun || run2 && run2 !== r.skillRun.id ? r : { ...r, skillRun: { ...r.skillRun, items: r.skillRun.items.map((x) => x.name === name && x.status === "running" ? noted(x, note) : x) } };
function sentFindings(r, skill) {
  const items = r.skillRun?.items ?? [];
  const nobody = !items.some((x) => x.name === skill);
  const doubted = (x) => (x.had !== void 0 || x.none) && (nobody || x.status === "running" || x.name === skill);
  return items.some(doubted) ? { ...r, skillRun: { ...r.skillRun, items: items.map((x) => doubted(x) ? { ...x, had: void 0, none: void 0 } : x) } } : r;
}
function finishSkill(r, name, status, note, run2, said2 = {}) {
  if (run2 && run2 !== r.skillRun?.id) return { review: r };
  const items = r.skillRun?.items ?? [];
  const at2 = items.findIndex((x) => x.name === name && x.status === "running");
  if (at2 < 0 && items.some((x) => x.name === name && x.status === "cancelled")) return { review: r };
  if (at2 < 0) return `${name} is not running in this review (running: ${runningSkill(r)?.name ?? "none"})`;
  if (!run2 && r.skillRun?.id) return `run: required for ${name}; pass the run id from the prompt that asked for this skill. If that prompt named none, it was for an earlier run: stop here`;
  const nextAt = items.findIndex((x) => x.status === "queued");
  const { had: before, ...ended } = items[at2];
  const none = status === "done" && before !== void 0 && before === r.findings?.length && !r.findings.some((f) => f.skill === name) && codeOf(ended.note) !== "skills.importing";
  const next = items.map((x, i) => i === at2 ? { ...noted(ended, note), status, ...status === "done" ? saidOf(said2) : {}, ...none ? { none: true } : {} } : i === nextAt ? { ...x, status: "running", ...had(r) } : x);
  return { review: { ...r, skillRun: { ...r.skillRun, items: next } }, ...nextAt >= 0 ? { next: items[nextAt].name, ...items[nextAt].typed ? { nextTyped: true } : {} } : {} };
}
var at = (path, review, workspace, key = "path") => `${workspace ? `workspace: "${workspace}", ` : ""}${key}: "${path}"${review ? `, review: "${review}"` : ""}`;
var doneCall = (path, name, review, workspace, run2) => `review_skill_done { ${at(path, review, workspace)}, name: "${name}"${run2 ? `, run: "${run2}"` : ""}, status: "done", verdict, notChecked }`;
var SAID_HOW = "verdict is the skill's conclusion and notChecked what it could not check, each one or two sentences in the user's language (leave out one that has nothing to say); Verdict shows both on the review. Anything worth knowing that is not a finding belongs in verdict.";
var runSkillPrompt = (path, name, review, workspace, run2) => [
  `[Verdict] Run the review skill "${name}" on the change of the review at ${path} (its repo base...head, or its files), reviewing only, without changing code.`,
  `Put its findings into that review: review_import { ${at(path, review, workspace, "into")}, skill: "${name}", data, repo } for a code-review findings array or report, or review_create { ${at(path, review, workspace, "into")}, skill: "${name}", title, findings } (into keeps the review's diff; repo and files are not needed).`,
  `When it has finished, also with no findings, call ${doneCall(path, name, review, workspace, run2)}. ${SAID_HOW}`,
  `If you cannot invoke "${name}" (not in your skill list, or it refuses to run), call review_skill_done with the same name and run, status "failed" and a reason saying why. Never put an earlier report or other results in its place.`,
  "Its result names the next skill to run, if any; run nothing else."
].join(" ");
var DRIVE = { pollMs: 2e3, startMs: 6e4, maxMs: 2 * 60 * 6e4 };

// src/format.ts
var FILE_NOTES = ["binary", "missing", "rebuilt", "renamed", "emptied"];
var answerAgentId = (id) => id === "claude" || id === "codex" ? id : void 0;
var VERDICTS = ["confirmed", "refuted", "unknown"];
var readHead = (r) => r?.headSha ?? r?.readAt;
var selectionMarkKey = ({ path, side, line, endLine, col, endCol, head, code, question, id }) => question ? JSON.stringify([id]) : JSON.stringify([path, side, line, endLine, col, endCol, head, code]);
var uniqueSelectionMarks = (entries) => [...new Map(entries.map((entry) => [selectionMarkKey(entry), entry])).values()];
var SENDS = 10;
var FORMAT_VERSION = 4;
var DISMISS_REASONS = ["false-positive", "intended", "out-of-scope"];
var STATUSES2 = ["open", "submitted", "fixing", "done"];
var LINE_TYPES = ["add", "del", "ctx"];
var REFS = ["base", "head"];
var BASIS_KINDS = ["rule", "requirement", "scenario"];
var REACHES = ["observed", "reachable", "hypothetical"];
var FINDING_KINDS = ["defect", "improvement", "pre-existing", "decide"];
var CONFIDENCES = ["confirmed", "plausible"];
var FILE_STATUSES = ["modified", "added", "untracked", "deleted"];
function fileStatus(f) {
  if (f.status) return f.status;
  const hunks = f.hunks ?? [];
  const lines2 = hunks.flatMap((x) => x.lines);
  if (!lines2.length) return "modified";
  if (lines2.every((l) => l.type === "add") && hunks.every((x) => /^@@ -0(,0)? /.test(x.header))) return "added";
  if (lines2.every((l) => l.type === "del") && hunks.every((x) => / \+0(,0)? @@/.test(x.header))) return "deleted";
  return "modified";
}
var bothSides = (f) => {
  const read = fileStatus(f);
  return read === (f.status ?? "modified") ? f : read === "deleted" ? { ...f, note: "emptied" } : { ...f, status: "modified" };
};
var REQUEST_KINDS = ["more", "trace", "question"];
var ANSWER_CHOICES = ["why", "path", "fix", "more"];
var isRepoPath = (v) => typeof v === "string" && v.trim() !== "" && !/^[\\/]|^[A-Za-z]:/.test(v) && !v.split(/[\\/]/).includes("..") && !v.includes("\0");
var isTreePath = (v) => typeof v === "string" && isRepoPath(v.replace(/^\\+/, ""));
var isRepoSlug = (owner, repo) => typeof owner === "string" && /^[A-Za-z0-9_-]+$/.test(owner) && typeof repo === "string" && /^[A-Za-z0-9._-]+$/.test(repo) && repo !== "." && repo !== "..";
var unconfirmedOf = (o) => o.unconfirmed === true ? { unconfirmed: true } : {};
var MAX_ERRORS = 20;
var isObj2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isLineNo = (v) => Number.isSafeInteger(v) && v > 0;
var textTag = (text2) => {
  let h = 5381;
  for (let i = 0; i < text2.length; i++) h = h * 33 ^ text2.charCodeAt(i);
  return `${text2.length.toString(36)}.${(h >>> 0).toString(36)}`;
};
var hopPlace = (h, step, track, lines2 = false) => JSON.stringify([
  track ?? "",
  step,
  "place",
  h.ref,
  h.path,
  h.symbol,
  textTag(JSON.stringify([h.snippet, h.note])),
  ...lines2 ? [h.line, h.endLine] : []
]);
var hopStopKey = (h, step, track) => h.id ? JSON.stringify([track ?? "", step, "hop", h.id]) : void 0;
function hopOrigin(h, hops, step, track) {
  const place = hopPlace(h, step, track);
  const peers = hops.filter((x) => hopPlace(x, step, track) === place);
  if (peers.length === 1) return place;
  const exact = hopPlace(h, step, track, true);
  if (peers.filter((x) => hopPlace(x, step, track, true) === exact).length === 1) {
    return JSON.stringify([exact, peers.map((x) => [x.line, x.endLine]).sort((a, b) => a[0] - b[0] || (a[1] ?? 0) - (b[1] ?? 0))]);
  }
}
var isPlace = (shown, path, line, outside, endLine) => {
  const at2 = (n) => isLineNo(n) && typeof path === "string" && (outside ? isRepoPath(path) : shown.has(path) && (shown.get(path)?.has(n) ?? true));
  return at2(line) && (endLine === void 0 || at2(endLine) && endLine >= line);
};
var placeRef = (ref) => {
  const [, path, first, last] = typeof ref === "string" && /^(.+):(\d+)(?:-(\d+))?$/.exec(ref) || [];
  const line = Number(first);
  const endLine = last === void 0 ? void 0 : Number(last);
  return isRepoPath(path) && !path.includes("://") && isLineNo(line) && (endLine === void 0 || isLineNo(endLine) && endLine >= line) ? { path, line, ...endLine === void 0 ? {} : { endLine } } : void 0;
};
var freeId = (want, used) => {
  let id = want;
  for (let n = 2; used(id); n++) id = `${want}-${n}`;
  return id;
};
var oneOf = (list, v) => typeof v === "string" && list.includes(v);
var REVIEW_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
function welcomeWorkspace(text2) {
  try {
    const value = JSON.parse(text2);
    if (isObj2(value) && value.verdict === "get-started" && typeof value.workspacePath === "string") return value.workspacePath;
  } catch {
    return void 0;
  }
}
function isPrForm(text2) {
  try {
    const o = JSON.parse(text2);
    return isObj2(o) && o.verdict === "open-pull-request" && (Object.keys(o).length === 1 || Object.keys(o).length === 3 && typeof o.which === "string" && typeof o.workspacePath === "string");
  } catch {
    return false;
  }
}
function parseReview(text2) {
  let data;
  try {
    data = JSON.parse(text2);
  } catch (error) {
    return { ok: false, errors: [`Not valid JSON: ${error.message}`], text: text2 };
  }
  const errors = [];
  const repaired = [];
  const err = (msg) => {
    if (errors.length < MAX_ERRORS) errors.push(msg);
  };
  const str2 = (o, key, at2, optional = false) => {
    const v = o[key];
    if (v === void 0 && optional) return void 0;
    if (typeof v !== "string" || !optional && v.trim() === "") {
      err(`${at2}.${key}: expected ${optional ? "a string" : "a non-empty string"}`);
      return void 0;
    }
    return v;
  };
  const parseHunks = (raw, at2, seen) => {
    const hunks = [];
    if (!Array.isArray(raw)) {
      err(`${at2}: expected an array`);
      return hunks;
    }
    raw.forEach((h, hi) => {
      const hat = `${at2}[${hi}]`;
      if (!isObj2(h)) return err(`${hat}: expected an object`);
      const header = str2(h, "header", hat, true) ?? "";
      if (!Array.isArray(h.lines)) return err(`${hat}.lines: expected an array`);
      const lines2 = [];
      h.lines.forEach((l, li) => {
        const lat = `${hat}.lines[${li}]`;
        if (!isObj2(l)) return err(`${lat}: expected an object`);
        if (!oneOf(LINE_TYPES, l.type)) return err(`${lat}.type: expected "add", "del" or "ctx"`);
        if (typeof l.text !== "string") return err(`${lat}.text: expected a string`);
        for (const key of ["oldNo", "newNo"])
          if (l[key] !== void 0 && !isLineNo(l[key])) err(`${lat}.${key}: expected a positive integer`);
        if (l.type !== "del" && !isLineNo(l.newNo)) err(`${lat}.newNo: required for "${l.type}" lines`);
        if (l.type !== "add" && !isLineNo(l.oldNo)) err(`${lat}.oldNo: required for "${l.type}" lines`);
        const line = { type: l.type, text: l.text };
        if (isLineNo(l.oldNo) && l.type !== "add") line.oldNo = l.oldNo;
        if (isLineNo(l.newNo) && l.type !== "del") {
          line.newNo = l.newNo;
          seen?.add(l.newNo);
        }
        lines2.push(line);
      });
      hunks.push({ header, lines: lines2 });
    });
    return hunks;
  };
  if (!isObj2(data)) return { ok: false, errors: ["The document must be a JSON object."], text: text2 };
  const version = data.version ?? 1;
  if (typeof version === "number" && version > FORMAT_VERSION)
    err(`$.version: this file was written by a newer Verdict (format ${version}); this one reads up to ${FORMAT_VERSION}. Update the plugin, then restart the agent session (or reconnect its ${MCP_NAME6} MCP server) to load the current tools.`);
  else if (![1, 2, 3, FORMAT_VERSION].includes(version)) err(`$.version: expected 1 to ${FORMAT_VERSION}, got ${JSON.stringify(version)}`);
  const title = str2(data, "title", "$");
  const summary = str2(data, "summary", "$", true) ?? "";
  const status = data.status ?? "open";
  if (!oneOf(STATUSES2, status)) err(`$.status: expected one of ${STATUSES2.join(", ")}`);
  let repo;
  if (data.repo !== void 0) {
    if (!isObj2(data.repo)) err("$.repo: expected an object");
    else {
      const base = str2(data.repo, "base", "$.repo");
      const head2 = str2(data.repo, "head", "$.repo");
      const workspacePath = str2(data.repo, "workspacePath", "$.repo", true);
      const o = data.repo;
      const sha = (k) => typeof o[k] === "string" && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(o[k]) ? { [k]: o[k] } : {};
      if (base && head2) repo = { ...workspacePath ? { workspacePath } : {}, base, head: head2, ...sha("headSha"), ...sha("readAt"), ...sha("mergeBase") };
    }
  }
  const files = [];
  const newLines = /* @__PURE__ */ new Map();
  if (!Array.isArray(data.files) || data.files.length === 0) err("$.files: expected a non-empty array");
  else
    data.files.forEach((f, fi) => {
      const at2 = `files[${fi}]`;
      if (!isObj2(f)) return err(`${at2}: expected an object`);
      const path = str2(f, "path", at2);
      if (path && newLines.has(path)) err(`${at2}.path: "${path}" is listed twice`);
      let fstatus;
      if (f.status !== void 0) {
        if (!oneOf(FILE_STATUSES, f.status)) err(`${at2}.status: expected one of ${FILE_STATUSES.join(", ")}`);
        else fstatus = f.status;
      }
      let content;
      if (f.content !== void 0) {
        if (!isObj2(f.content) || Object.entries(f.content).some(([k, v]) => !oneOf(REFS, k) || typeof v !== "string"))
          err(`${at2}.content: expected { base?: string, head?: string }`);
        else content = f.content;
      }
      const extra = {};
      if (f.note !== void 0) {
        if (!oneOf(FILE_NOTES, f.note)) err(`${at2}.note: expected one of ${FILE_NOTES.join(", ")}`);
        else extra.note = f.note;
      }
      if (f.previousPath !== void 0) {
        if (!isRepoPath(f.previousPath)) err(`${at2}.previousPath: expected a repository path`);
        else extra.previousPath = f.previousPath;
      }
      if (f.hunks === void 0) {
        if (!repo) err(`${at2}.hunks: required when the review has no repo to read the diff from`);
        if (path) {
          newLines.set(path, void 0);
          files.push({ path, ...fstatus ? { status: fstatus } : {}, ...content ? { content } : {}, ...extra });
        }
        return;
      }
      const seen = /* @__PURE__ */ new Set();
      const hunks = parseHunks(f.hunks, `${at2}.hunks`, seen);
      if (path) {
        const deleted = fileStatus({ status: fstatus, hunks }) === "deleted";
        newLines.set(path, deleted ? new Set(hunks.flatMap((x) => x.lines.map((l) => l.oldNo ?? 0)).filter(Boolean)) : seen);
        files.push({ path, ...fstatus ? { status: fstatus } : {}, hunks, ...content ? { content } : {}, ...extra });
      }
    });
  const findings = [];
  const ids = /* @__PURE__ */ new Set();
  if (!Array.isArray(data.findings)) err("$.findings: expected an array");
  else
    data.findings.forEach((f, i) => {
      const at2 = `findings[${i}]`;
      if (!isObj2(f)) return err(`${at2}: expected an object`);
      const id = str2(f, "id", at2);
      if (id && ids.has(id)) err(`${at2}.id: "${id}" is used twice`);
      if (id) ids.add(id);
      const file = str2(f, "file", at2);
      const outside = f.kind === "pre-existing";
      const lines2 = file === void 0 || outside ? void 0 : newLines.get(file);
      const line = f.line;
      if (file !== void 0) {
        if (!outside && !newLines.has(file)) err(`${at2}.file: "${file}" is not one of files[].path`);
        if (outside && !isRepoPath(file)) err(`${at2}.file: expected a path inside the repository`);
      }
      if (!isLineNo(line)) err(`${at2}.line: expected a positive integer`);
      else if (lines2 && !lines2.has(line)) err(`${at2}.line: ${line} is not a new-side line shown in ${file}`);
      const endLine = f.endLine;
      if (endLine !== void 0) {
        if (!isLineNo(endLine) || isLineNo(line) && endLine < line) err(`${at2}.endLine: expected an integer >= line`);
        else if (lines2 && !lines2.has(endLine)) err(`${at2}.endLine: ${endLine} is not a new-side line shown in ${file}`);
      }
      if (typeof f.severity !== "string" || !f.severity.trim() || f.severity.length > 40) err(`${at2}.severity: expected a level id (a short word, such as one of the review's scale)`);
      const ftitle = str2(f, "title", at2);
      const shortTitle = str2(f, "shortTitle", at2, true);
      const groupId = str2(f, "groupId", at2, true);
      const message = str2(f, "message", at2);
      const suggestion = str2(f, "suggestion", at2, true);
      const commentDraft = str2(f, "commentDraft", at2, true);
      const decision = f.decision === void 0 ? void 0 : parseDecision(f.decision, `${at2}.decision`, err);
      const thread = parseThread(f.thread, `${at2}.thread`, err);
      let fix;
      if (f.fix !== void 0) {
        if (!isObj2(f.fix)) err(`${at2}.fix: expected an object`);
        else {
          const commit = str2(f.fix, "commit", `${at2}.fix`, true);
          const fbase = str2(f.fix, "base", `${at2}.fix`, true);
          const hunks = parseHunks(f.fix.hunks, `${at2}.fix.hunks`);
          const fat = str2(f.fix, "at", `${at2}.fix`, true);
          const verdict = f.fix.verdict;
          const noChange = str2(f.fix, "noChange", `${at2}.fix`, true);
          const read = str2(f.fix, "read", `${at2}.fix`, true);
          const fpath = str2(f.fix, "path", `${at2}.fix`, true);
          if (fpath !== void 0 && !isRepoPath(fpath)) err(`${at2}.fix.path: expected a path inside the repository`);
          if (verdict !== void 0 && verdict !== "ok" && verdict !== "reopened") err(`${at2}.fix.verdict: expected "ok" or "reopened"`);
          if (!commit && !fbase && !(noChange && !hunks.length)) err(`${at2}.fix: expected a commit, or the base of an uncommitted fix`);
          else {
            const notes2 = f.fix.notes === void 0 ? void 0 : parseFixNotes(f.fix.notes, hunks.length, `${at2}.fix.notes`, err);
            fix = { ...commit ? { commit } : fbase ? { base: fbase } : {}, hunks, ...fat ? { at: fat } : {}, ...verdict === "ok" || verdict === "reopened" ? { verdict, ...typeof f.fix.judgedAt === "string" ? { judgedAt: f.fix.judgedAt } : {} } : {}, ...notes2 ? { notes: notes2 } : {}, ...noChange && !hunks.length ? { noChange } : {}, ...typeof f.fix.choice === "string" ? { choice: f.fix.choice } : {}, ...read ? { read } : {}, ...fpath && isRepoPath(fpath) ? { path: fpath } : {} };
          }
        }
      }
      const explain = f.explain === void 0 ? void 0 : parseExplain(f.explain, `${at2}.explain`, err, (m) => repaired.push(m), (path) => newLines.has(path));
      const undoneAt = str2(f, "undoneAt", at2, true);
      const undid = Array.isArray(f.undid) ? f.undid.filter((x) => typeof x === "string") : [];
      const v4 = parseV4(f, at2, err);
      if (id && file && isLineNo(line) && ftitle && message !== void 0)
        findings.push({
          id,
          file,
          line,
          ...isLineNo(endLine) ? { endLine } : {},
          severity: f.severity,
          title: ftitle,
          ...shortTitle?.trim() ? { shortTitle } : {},
          ...groupId?.trim() ? { groupId: groupId.trim() } : {},
          message,
          ...suggestion ? { suggestion } : {},
          ...commentDraft?.trim() ? { commentDraft } : {},
          ...decision ? { decision } : {},
          ...undoneAt ? { undoneAt } : {},
          ...undid.length ? { undid } : {},
          thread,
          ...v4,
          ...fix ? { fix } : {},
          ...explain ? { explain } : {}
        });
    });
  const notes = [];
  if (data.notes !== void 0 && !Array.isArray(data.notes)) err("$.notes: expected an array");
  else
    (data.notes ?? []).forEach((n, i) => {
      const at2 = `notes[${i}]`;
      if (!isObj2(n)) return err(`${at2}: expected an object`);
      const id = str2(n, "id", at2);
      const file = str2(n, "file", at2);
      const ntext = str2(n, "text", at2);
      const nat = str2(n, "at", at2);
      if (!isLineNo(n.line)) err(`${at2}.line: expected a positive integer`);
      if (n.exportToPr !== void 0 && typeof n.exportToPr !== "boolean") err(`${at2}.exportToPr: expected a boolean`);
      if (id && file && ntext && nat && isLineNo(n.line))
        notes.push({ id, file, line: n.line, text: ntext, at: nat, ...n.exportToPr === true ? { exportToPr: true } : {}, ...unconfirmedOf(n) });
    });
  const selectionExplanations = /* @__PURE__ */ new Map();
  if (data.selectionExplanations !== void 0 && !Array.isArray(data.selectionExplanations)) err("$.selectionExplanations: expected an array");
  else for (const entry of data.selectionExplanations ?? []) {
    if (!isObj2(entry)) {
      err("$.selectionExplanations: expected an object");
      continue;
    }
    const { id, path, side, line, endLine, col, endCol, head: head2, baseRevision, code, summary: summary2, text: text3, question, unread, steps, diffTag } = entry;
    if (typeof id !== "string" || !id || selectionExplanations.has(id) || !isTreePath(path) || side !== "old" && side !== "new" || !isLineNo(line) || !isLineNo(endLine) || !isLineNo(col) || !isLineNo(endCol) || endLine < line || line === endLine && endCol <= col || typeof head2 !== "string" || typeof code !== "string" || typeof summary2 !== "string" || !summary2 || typeof text3 !== "string" || !text3) {
      err("$.selectionExplanations: invalid entry");
      continue;
    }
    const agentId = answerAgentId(entry.agentId);
    const parsedSteps = steps === void 0 ? void 0 : parseExplain({ steps }, "$.selectionExplanations", err)?.steps;
    selectionExplanations.set(id, { id, path, side, line, endLine, col, endCol, head: head2, ...typeof baseRevision === "string" && baseRevision ? { baseRevision } : {}, code, summary: summary2, text: text3, ...typeof question === "string" && question ? { question, ...agentId ? { agentId } : {}, ...unread === true ? { unread } : {}, ...parsedSteps?.length ? { steps: parsedSteps } : {}, ...typeof diffTag === "string" ? { diffTag } : {} } : {} });
  }
  const opt = (o, k) => typeof o[k] === "string" && o[k].trim() ? { [k]: o[k] } : {};
  let createdBy;
  if (data.createdBy !== void 0) {
    if (!isObj2(data.createdBy)) err("$.createdBy: expected { agent?, sessionId? }");
    else createdBy = { ...opt(data.createdBy, "agent"), ...opt(data.createdBy, "sessionId") };
  }
  let scale;
  if (data.scale !== void 0) {
    if (!Array.isArray(data.scale) || !data.scale.length) err("$.scale: expected a non-empty array of { id, label, rank, tone, batch? }");
    else {
      scale = [];
      data.scale.forEach((l, i) => {
        const lat = `$.scale[${i}]`;
        if (!isObj2(l)) return err(`${lat}: expected an object`);
        if (typeof l.id !== "string" || !l.id.trim() || l.id.length > 40) return err(`${lat}.id: expected a short word`);
        if (scale.some((x) => x.id === l.id)) return err(`${lat}.id: "${l.id}" is declared twice`);
        if (typeof l.rank !== "number" || !Number.isFinite(l.rank)) return err(`${lat}.rank: expected a number (lower = more important)`);
        if (!oneOf(TONES, l.tone)) return err(`${lat}.tone: expected one of ${TONES.join(", ")}`);
        if (l.batch !== void 0 && typeof l.batch !== "boolean") return err(`${lat}.batch: expected a boolean`);
        const label = typeof l.label === "string" && l.label.trim() ? l.label.slice(0, 40) : l.id;
        scale.push({ id: l.id, label, rank: l.rank, tone: l.tone, ...l.batch ? { batch: true } : {} });
      });
    }
  }
  const ledgerFrom = isObj2(data.ledgerFrom) && typeof data.ledgerFrom.name === "string" && data.ledgerFrom.name && !data.ledgerFrom.name.includes("/") && isObj2(data.ledgerFrom.marks) ? { name: data.ledgerFrom.name, marks: Object.fromEntries(Object.entries(data.ledgerFrom.marks).flatMap(([id, marks]) => Array.isArray(marks) ? [[id, marks.filter((mark) => typeof mark === "string")]] : [])) } : void 0;
  const rid = typeof data.id === "string" && REVIEW_ID_RE.test(data.id) ? data.id : void 0;
  if (data.id !== void 0 && !rid) err('$.id: letters, digits, "-" and "_" only (max 80)');
  const previous = typeof data.previous === "string" && data.previous.trim() && !/[\\/\0]/.test(data.previous) ? data.previous : void 0;
  if (data.previous !== void 0 && !previous) err("$.previous: a review id or file name");
  let agentUsage;
  if (data.agentUsage !== void 0) {
    if (!isObj2(data.agentUsage)) err("$.agentUsage: expected { review?, fix? }");
    else
      for (const k of ["review", "fix"]) {
        if (data.agentUsage[k] === void 0) continue;
        const u = agentUsageOf(data.agentUsage[k]);
        if (typeof u === "string") err(`$.agentUsage.${k}: ${u}`);
        else agentUsage = { ...agentUsage, [k]: u };
      }
  }
  let checks;
  if (data.checks !== void 0) {
    const c = data.checks;
    const items = isObj2(c) && typeof c.at === "string" ? checksOf(c.items) : "expected { at, items }";
    if (typeof items === "string") err(`$.checks: ${items}`);
    else checks = { at: c.at, items, ...typeof c.commit === "string" ? { commit: c.commit } : {}, ...c.earlier === true ? { earlier: true } : {} };
  }
  let github;
  if (data.github !== void 0) {
    const g = data.github;
    const ok = isObj2(g) && typeof g.url === "string" && /^https:\/\/github\.com\//.test(g.url) && isRepoSlug(g.owner, g.repo) && Number.isInteger(g.number) && g.number > 0 && typeof g.headSha === "string" && /^[0-9a-f]{40}$/.test(g.headSha) && typeof g.baseSha === "string" && /^[0-9a-f]{40}$/.test(g.baseSha);
    if (!ok) err("$.github: expected { url: https://github.com/\u2026, owner, repo, number, headSha, baseSha, mergeBase?, baseRef?, filesCapped? }");
    else github = { url: g.url, owner: g.owner, repo: g.repo, number: g.number, headSha: g.headSha, baseSha: g.baseSha, ...typeof g.mergeBase === "string" && /^[0-9a-f]{40}$/.test(g.mergeBase) ? { mergeBase: g.mergeBase } : {}, ...typeof g.baseRef === "string" ? { baseRef: g.baseRef } : {}, ...Number.isInteger(g.filesCapped) ? { filesCapped: g.filesCapped } : {} };
  }
  const skills = data.skills === void 0 ? void 0 : parseSkillList(data.skills);
  if (typeof skills === "string") err(`$.skills: ${skills}`);
  const skillRun = data.skillRun === void 0 ? void 0 : parseSkillRun(data.skillRun);
  if (typeof skillRun === "string") err(`$.skillRun: ${skillRun}`);
  let handoff;
  if (data.handoff !== void 0) {
    const o = data.handoff;
    if (!isObj2(o) || !["live", "resume", "launch"].includes(o.path) || ["at", "agent", "terminalId", "workspace", "key"].some((k) => typeof o[k] !== "string"))
      err("$.handoff: expected { at, path: live|resume|launch, agent, sessionId?, terminalId, workspace, key }");
    else handoff = { at: o.at, path: o.path, agent: o.agent, ...opt(o, "sessionId"), terminalId: o.terminalId, workspace: o.workspace, key: o.key, ...opt(o, "send"), ...o.queued === true ? { queued: true } : {} };
  }
  const d = data.delivering;
  const delivering = isObj2(d) && typeof d.key === "string" && typeof d.gen === "string" ? { key: d.key, gen: d.gen, ...opt(d, "send") } : void 0;
  const sends = Array.isArray(data.sends) ? data.sends.filter((x) => typeof x === "string").slice(-SENDS) : [];
  const head = {};
  for (const k of ["whatItDoes", "verdict", "notChecked"]) {
    const v = str2(data, k, "$", true);
    if (v?.trim()) head[k] = v;
  }
  if (errors.length > 0 || !title) return { ok: false, errors, text: text2 };
  findings.forEach((f, i) => {
    const lifted = liftLiveSteps(f);
    if (lifted !== f) findings[i] = lifted, repaired.push(`findings "${f.id}": appended live steps moved into answer tracks`);
  });
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const f = findings.find((x) => x.file === n.file && n.line >= x.line && n.line <= (x.endLine ?? x.line));
    if (!f) continue;
    if (!f.thread.some((e) => e.id === n.id)) f.thread.push({ id: n.id, from: "human", text: n.text, at: n.at, handoff: false });
    f.thread.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
    notes.splice(i, 1);
    repaired.push(`notes[${i}] moved into findings "${f.id}" thread as a comment`);
  }
  return {
    ok: true,
    review: { version: FORMAT_VERSION, title, summary, ...head, status, ...repo ? { repo } : {}, files, findings, notes, ...selectionExplanations.size ? { selectionExplanations: uniqueSelectionMarks([...selectionExplanations.values()]) } : {}, ...createdBy && Object.keys(createdBy).length ? { createdBy } : {}, ...handoff ? { handoff } : {}, ...delivering ? { delivering } : {}, ...sends.length ? { sends } : {}, ...rid ? { id: rid } : {}, ...ledgerFrom ? { ledgerFrom } : {}, ...typeof data.branch === "string" && data.branch.trim() ? { branch: data.branch } : {}, ...previous ? { previous } : {}, ...scale ? { scale } : {}, ...agentUsage ? { agentUsage } : {}, ...checks ? { checks } : {}, ...github ? { github } : {}, ...skills && typeof skills !== "string" ? { skills } : {}, ...skillRun && typeof skillRun !== "string" ? { skillRun } : {} },
    ...repaired.length ? { repaired } : {}
  };
}
function parseV4(f, at2, err) {
  const out = {};
  const s = (k) => {
    if (f[k] === void 0) return;
    if (typeof f[k] !== "string") return err(`${at2}.${k}: expected a string`);
    if (f[k].trim()) out[k] = f[k];
  };
  Object.assign(out, unconfirmedOf(f));
  s("background");
  s("consequence");
  s("quote");
  if (f.skill !== void 0) typeof f.skill === "string" && f.skill.trim() && f.skill.length <= 120 ? out.skill = f.skill : err(`${at2}.skill: expected a skill name`);
  if (f.kind !== void 0) oneOf(FINDING_KINDS, f.kind) ? out.kind = f.kind : err(`${at2}.kind: expected one of ${FINDING_KINDS.join(", ")}`);
  if (f.reach !== void 0) oneOf(REACHES, f.reach) ? out.reach = f.reach : err(`${at2}.reach: expected one of ${REACHES.join(", ")}`);
  if (f.confidence !== void 0) oneOf(CONFIDENCES, f.confidence) ? out.confidence = f.confidence : err(`${at2}.confidence: expected one of ${CONFIDENCES.join(", ")}`);
  if (f.basis !== void 0) {
    const b = f.basis;
    if (!isObj2(b) || !oneOf(BASIS_KINDS, b.kind) || typeof b.quote !== "string" || !b.quote.trim() || b.ref !== void 0 && typeof b.ref !== "string")
      err(`${at2}.basis: expected { kind: ${BASIS_KINDS.join("|")}, quote, ref? }`);
    else out.basis = { kind: b.kind, quote: b.quote, ...typeof b.ref === "string" && b.ref.trim() ? { ref: b.ref } : {}, .../^[a-f0-9]{7,40}$/i.test(typeof b.sha === "string" ? b.sha : "") ? { sha: b.sha } : {}, ...b.file === false || b.file === true && isRepoPath(b.ref) ? { file: b.file } : {} };
  }
  const strings = (k) => {
    if (f[k] === void 0) return;
    const v = f[k];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !x.trim())) return err(`${at2}.${k}: expected an array of non-empty strings`);
    if (v.length >= (k === "options" ? 2 : 1)) out[k] = v;
  };
  strings("options");
  strings("agreedBy");
  if (f.edits !== void 0) {
    if (!Array.isArray(f.edits)) err(`${at2}.edits: expected an array`);
    else
      out.edits = f.edits.flatMap((e, i) => {
        if (!isObj2(e) || !isRepoPath(e.path) || !isLineNo(e.line) || typeof e.before !== "string" || typeof e.after !== "string")
          return err(`${at2}.edits[${i}]: expected { path, line, before, after }`), [];
        return [{ path: e.path, line: e.line, before: e.before, after: e.after, ...unconfirmedOf(e) }];
      });
  }
  if (f.revisit !== void 0) {
    const r = f.revisit;
    if (!isObj2(r) || r.state !== "dismissed" && r.state !== "chosen" || typeof r.commit !== "string" || typeof r.at !== "string") err(`${at2}.revisit: expected { state: dismissed|chosen, commit, at, reason?, text?, choice? }`);
    else
      out.revisit = {
        state: r.state,
        ...oneOf(DISMISS_REASONS, r.reason) ? { reason: r.reason } : {},
        ...typeof r.text === "string" && r.text ? { text: r.text } : {},
        ...typeof r.choice === "string" && r.choice ? { choice: r.choice } : {},
        commit: r.commit,
        at: r.at,
        ...typeof r.similar === "string" && r.similar ? { similar: r.similar } : {}
      };
  }
  return out;
}
function parseFixNotes(raw, hunks, at2, err) {
  if (!Array.isArray(raw) || raw.length !== hunks) return err(`${at2}: expected one entry per hunk (${hunks})`), void 0;
  return raw.map((n, i) => {
    if (n === null) return null;
    if (!isObj2(n) || n.findingId !== void 0 && typeof n.findingId !== "string" || n.reason !== void 0 && typeof n.reason !== "string") return err(`${at2}[${i}]: expected { findingId?, reason? } or null`), null;
    const note = { ...typeof n.findingId === "string" && n.findingId ? { findingId: n.findingId } : {}, ...typeof n.reason === "string" && n.reason.trim() ? { reason: n.reason } : {} };
    return note.findingId || note.reason ? note : null;
  });
}
function parseDecision(raw, at2, err) {
  if (!isObj2(raw)) return err(`${at2}: expected an object`), void 0;
  if (raw.state !== "accepted" && raw.state !== "dismissed") return err(`${at2}.state: expected "accepted" or "dismissed"`), void 0;
  if (typeof raw.at !== "string") return err(`${at2}.at: expected a string`), void 0;
  if (raw.reason !== void 0 && !oneOf(DISMISS_REASONS, raw.reason))
    return err(`${at2}.reason: expected one of ${DISMISS_REASONS.join(", ")}`), void 0;
  if (raw.text !== void 0 && typeof raw.text !== "string") return err(`${at2}.text: expected a string`), void 0;
  return {
    state: raw.state,
    ...raw.reason ? { reason: raw.reason } : {},
    ...typeof raw.text === "string" && raw.text ? { text: raw.text } : {},
    ...typeof raw.choice === "string" && raw.choice ? { choice: raw.choice } : {},
    at: raw.at,
    ...raw.submitted === true ? { submitted: true } : {},
    ...typeof raw.sentAt === "string" ? { sentAt: raw.sentAt } : {}
  };
}
function parseThread(raw, at2, err) {
  if (raw === void 0) return [];
  if (!Array.isArray(raw)) return err(`${at2}: expected an array`), [];
  const out = [];
  raw.forEach((e, i) => {
    const eat = `${at2}[${i}]`;
    if (!isObj2(e)) return err(`${eat}: expected an object`);
    if (e.from !== "human" && e.from !== "agent") return err(`${eat}.from: expected "human" or "agent"`);
    if (typeof e.text !== "string" || !e.text.trim()) return err(`${eat}.text: expected a non-empty string`);
    if (typeof e.at !== "string") return err(`${eat}.at: expected a string`);
    const id = typeof e.id === "string" && e.id ? e.id : `${e.from}-${e.at}-${i}`;
    if (e.handoff !== void 0 && typeof e.handoff !== "boolean") return err(`${eat}.handoff: expected a boolean`);
    if (e.requestId !== void 0 && typeof e.requestId !== "string") return err(`${eat}.requestId: expected a string`);
    const agentId = e.from === "agent" ? answerAgentId(e.agentId) : void 0;
    out.push({ id, ...agentId ? { agentId } : {}, ...typeof e.requestId === "string" ? { requestId: e.requestId } : {}, from: e.from, text: e.text, at: e.at, ...typeof e.handoff === "boolean" ? { handoff: e.handoff } : {}, ...e.citationsStale === true ? { citationsStale: true } : {} });
  });
  return out;
}
function parseExplain(raw, at2, err, fix = () => {
}, shown = () => false) {
  if (!isObj2(raw)) return err(`${at2}: expected { steps, requests }`), void 0;
  const list = (key) => raw[key] === void 0 ? [] : Array.isArray(raw[key]) ? raw[key] : (err(`${at2}.${key}: expected an array`), []);
  const place = (o, pat) => {
    const bad = (m) => (err(`${pat}${m}`), void 0);
    if (!isRepoPath(o.path) && !(isTreePath(o.path) && shown(o.path))) return bad(".path: expected a path inside the repository");
    if (!oneOf(REFS, o.ref)) return bad('.ref: expected "base" or "head"');
    if (!isLineNo(o.line)) return bad(".line: expected a positive integer");
    if (o.endLine !== void 0 && (!isLineNo(o.endLine) || o.endLine < o.line)) return bad(".endLine: expected an integer >= line");
    if (typeof o.note !== "string" || !o.note.trim()) return bad(".note: expected a non-empty string");
    if (o.snippet !== void 0 && typeof o.snippet !== "string") return bad(".snippet: expected a string");
    return { path: o.path, ref: o.ref, line: o.line, ...isLineNo(o.endLine) ? { endLine: o.endLine } : {}, note: o.note, ...typeof o.snippet === "string" ? { snippet: o.snippet } : {}, ...unconfirmedOf(o) };
  };
  const stepIds = /* @__PURE__ */ new Set();
  const idOf = (o, fallback, pat) => {
    const want = typeof o.id === "string" && o.id ? o.id : fallback;
    const id = freeId(want, (x) => stepIds.has(x));
    if (id !== want) fix(`${pat}.id: "${want}" was used twice; renamed to "${id}"`);
    stepIds.add(id);
    return id;
  };
  const plainId = (o, fallback) => typeof o.id === "string" && o.id ? o.id : fallback;
  const parseSteps = (raw2, sat0, prefix) => {
    const steps2 = [];
    raw2.forEach((s, i) => {
      const sat = `${sat0}[${i}]`;
      if (!isObj2(s)) return err(`${sat}: expected an object`);
      const id = idOf(s, `${prefix}${i + 1}`, sat);
      const live = s.live === true ? { live: true } : {};
      if (s.kind === "claim") {
        if (typeof s.text !== "string" || !s.text.trim()) return err(`${sat}.text: expected a non-empty string`);
        if (s.suggestion !== void 0 && typeof s.suggestion !== "string") return err(`${sat}.suggestion: expected a string`);
        steps2.push({ id, kind: "claim", text: s.text, ...typeof s.suggestion === "string" && s.suggestion ? { suggestion: s.suggestion } : {}, ...live });
      } else if (s.kind === "code") {
        const p = place(s, sat);
        if (p) steps2.push({ id, kind: "code", ...p, ...live });
      } else if (s.kind === "trace") {
        if (!Array.isArray(s.hops) || s.hops.length === 0) return err(`${sat}.hops: expected a non-empty array`);
        const hops = [];
        s.hops.forEach((h, hi) => {
          const hat = `${sat}.hops[${hi}]`;
          if (!isObj2(h)) return err(`${hat}: expected an object`);
          if (h.symbol !== void 0 && typeof h.symbol !== "string") return err(`${hat}.symbol: expected a string`);
          const p = place(h, hat);
          if (p) hops.push({ ...p, ...typeof h.id === "string" && h.id ? { id: h.id } : {}, ...typeof h.symbol === "string" && h.symbol ? { symbol: h.symbol } : {} });
        });
        if (hops.length === s.hops.length) steps2.push({ id, kind: "trace", hops, ...live });
      } else err(`${sat}.kind: expected "claim", "code" or "trace"`);
    });
    return steps2;
  };
  const steps = parseSteps(list("steps"), `${at2}.steps`, "step-");
  const answers = [];
  list("answers").forEach((a, i) => {
    const aat = `${at2}.answers[${i}]`;
    if (!isObj2(a)) return err(`${aat}: expected an object`);
    const id = plainId(a, `answer-${i + 1}`);
    if (!oneOf(ANSWER_CHOICES, a.choice)) return err(`${aat}.choice: expected one of ${ANSWER_CHOICES.join(", ")}`);
    if (typeof a.at !== "string") return err(`${aat}.at: expected a string`);
    for (const k2 of ["requestId", "question", "answer", "stepId"]) if (a[k2] !== void 0 && typeof a[k2] !== "string") return err(`${aat}.${k2}: expected a string`);
    if (a.mode !== void 0 && a.mode !== "investigate") return err(`${aat}.mode: expected "investigate"`);
    if (a.verdict !== void 0 && !oneOf(VERDICTS, a.verdict)) return err(`${aat}.verdict: expected one of ${VERDICTS.join(", ")}`);
    const evidence = Array.isArray(a.evidence) ? a.evidence.filter((e) => isObj2(e) && typeof e.text === "string" && !!e.text.trim()).map((e) => ({ text: e.text, ...typeof e.url === "string" && /^https?:\/\//.test(e.url) ? { url: e.url } : {} })) : [];
    const asteps = a.steps === void 0 ? [] : Array.isArray(a.steps) ? parseSteps(a.steps, `${aat}.steps`, `${id}-step-`) : (err(`${aat}.steps: expected an array`), []);
    const opt = (k2) => typeof a[k2] === "string" && a[k2].trim() ? { [k2]: a[k2] } : {};
    const next = {
      id,
      ...opt("requestId"),
      choice: a.choice,
      ...opt("question"),
      at: a.at,
      ...opt("answer"),
      steps: asteps,
      ...opt("stepId"),
      ...a.citationsStale === true ? { citationsStale: true } : {},
      ...a.mode === "investigate" ? { mode: "investigate" } : {},
      ...a.verdict ? { verdict: a.verdict } : {},
      ...evidence.length ? { evidence } : {}
    };
    const k = answers.findIndex((x) => x.id === id);
    if (k < 0) return answers.push(next);
    fix(`${aat}.id: "${id}" was used twice; merged into the first`);
    answers[k] = { ...answers[k], ...next, at: answers[k].at, steps: [...answers[k].steps, ...asteps] };
  });
  const requests = [];
  list("requests").forEach((q, i) => {
    const qat = `${at2}.requests[${i}]`;
    if (!isObj2(q)) return err(`${qat}: expected an object`);
    const id = plainId(q, `request-${i + 1}`);
    if (!oneOf(REQUEST_KINDS, q.kind)) return err(`${qat}.kind: expected "more", "trace" or "question"`);
    if (typeof q.at !== "string") return err(`${qat}.at: expected a string`);
    if (q.text !== void 0 && typeof q.text !== "string") return err(`${qat}.text: expected a string`);
    if (q.answeredAt !== void 0 && typeof q.answeredAt !== "string") return err(`${qat}.answeredAt: expected a string`);
    if (q.answeredLive !== void 0 && typeof q.answeredLive !== "string") return err(`${qat}.answeredLive: expected a string`);
    if (q.stepIds !== void 0 && (!Array.isArray(q.stepIds) || q.stepIds.some((id2) => typeof id2 !== "string"))) return err(`${qat}.stepIds: expected step ids`);
    if (q.walkStop !== void 0 && typeof q.walkStop !== "string") return err(`${qat}.walkStop: expected a stop key`);
    if (q.retryOf !== void 0 && typeof q.retryOf !== "string") return err(`${qat}.retryOf: expected a request id`);
    if (q.agent !== void 0 && q.agent !== true) return err(`${qat}.agent: expected true`);
    if (q.error !== void 0 && typeof q.error !== "string") return err(`${qat}.error: expected a string`);
    const agentId = answerAgentId(q.agentId);
    const recipientId = answerAgentId(q.recipientId);
    const next = { id, ...agentId ? { agentId } : {}, ...recipientId ? { recipientId } : {}, ...Array.isArray(q.stepIds) ? { stepIds: q.stepIds } : {}, ...typeof q.retryOf === "string" ? { retryOf: q.retryOf } : {}, ...typeof q.walkStop === "string" ? { walkStop: q.walkStop } : {}, ...q.agent === true ? { agent: true } : {}, ...typeof q.error === "string" ? { error: q.error } : {}, kind: q.kind, ...typeof q.text === "string" && q.text ? { text: q.text } : {}, at: q.at, ...typeof q.answeredAt === "string" ? { answeredAt: q.answeredAt } : {}, ...typeof q.answeredLive === "string" ? { answeredLive: q.answeredLive } : {} };
    if (isObj2(q.origin)) {
      const { path, line, endLine, ref } = q.origin;
      if (isRepoPath(path) && isLineNo(line) && (ref === "base" || ref === "head") && (endLine === void 0 || isLineNo(endLine) && endLine >= line)) {
        next.origin = { path, line, ref, ...typeof endLine === "number" ? { endLine } : {} };
      }
    }
    if (q.citationsStale === true) next.citationsStale = true;
    const k = requests.findIndex((x) => x.id === id);
    if (k < 0) return requests.push(next);
    fix(`${qat}.id: "${id}" was used twice; merged into the first`);
    requests[k] = { ...requests[k], ...next, at: requests[k].at };
  });
  return { steps, requests, ...answers.length ? { answers } : {} };
}
var MAX_REVIEW_BYTES = 8 * 1024 * 1024;
function pinQuestionHops(f) {
  const explain = f.explain;
  if (!explain?.requests.some((q) => q.walkOrigin)) return f;
  const pinned = /* @__PURE__ */ new Map();
  const keys = (steps2, track) => steps2.flatMap((s) => s.kind === "trace" ? s.hops.map((h) => hopStopKey(h, s.id, track)) : []);
  const saved = /* @__PURE__ */ new Set([...keys(explain.steps), ...(explain.answers ?? []).flatMap((a) => keys(a.steps, a.id))]);
  const pin = (steps2, track) => steps2.map((s) => s.kind !== "trace" ? s : {
    ...s,
    hops: s.hops.map((hop) => {
      const origin = hopOrigin(hop, s.hops, s.id, track);
      const request = origin && explain.requests.find((q) => q.walkOrigin === origin && !saved.has(q.walkStop));
      if (!request) return hop;
      const next = hop.id ? hop : { ...hop, id: request.id };
      pinned.set(origin, hopStopKey(next, s.id, track));
      return next;
    })
  });
  const steps = pin(explain.steps);
  const answers = explain.answers?.map((a) => ({ ...a, steps: pin(a.steps, a.id) }));
  const requests = explain.requests.map(({ walkOrigin, ...q }) => walkOrigin && !saved.has(q.walkStop) && pinned.has(walkOrigin) ? { ...q, walkStop: pinned.get(walkOrigin) } : q);
  return { ...f, explain: { ...explain, steps, requests, ...answers ? { answers } : {} } };
}
var serializeReview = (review) => JSON.stringify(review.findings?.some((f) => f.explain?.requests.some((q) => q.walkOrigin)) ? { ...review, findings: review.findings.map(pinQuestionHops) } : review, null, 2).replace(/\{\n +("type": "(?:add|del|ctx)",\n(?: +"(?:text|oldNo|newNo)": .*\n)+) +\}/g, (_m, line) => `{ ${line.trim().replace(/\n +/g, " ")} }`) + "\n";
var TONES = ["critical", "caution", "minor", "info", "neutral"];
var KNOWN = [
  [/^(blocking|blocker|critical|important|p0|must|error|severe|high)$/, { rank: 0, tone: "critical" }],
  [/^(warning|warn|major|p1|should|medium|bug)$/, { rank: 1, tone: "caution" }],
  [/^(minor|p2|could|low|suggestion|consider)$/, { rank: 2, tone: "minor" }],
  [/^(nit|nitpick|nits|style|trivial|cosmetic|optional)$/, { rank: 3, tone: "minor", batch: true }],
  [/^(info|note|fyi|question|p3|pre[_-]?existing|praise)$/, { rank: 4, tone: "info", batch: true }]
];
var known = (id) => KNOWN.find(([re]) => re.test(id.trim().toLowerCase()))?.[1];
function inferLevel(id, order = 0) {
  const k = known(id);
  return k ? { id, label: id, ...k } : { id, label: id, rank: 10 + order, tone: "neutral" };
}
function scaleOf(r) {
  const levels = [...r.scale ?? []];
  const unknown = [];
  for (const f of r.findings) if (!levels.some((l) => l.id === f.severity) && !unknown.includes(f.severity)) unknown.push(f.severity);
  levels.push(...unknown.map((id, i) => inferLevel(id, i)));
  return levels.sort((a, b) => a.rank - b.rank);
}
var mustLevels = (r) => scaleOf(r).filter((l) => l.tone === "critical");
var CHECK_STATUSES = ["pass", "fail", "pending", "skipped"];
function checksOf(v) {
  if (!Array.isArray(v)) return "expected an array of { name, status, url? }";
  if (v.length > 100) return "at most 100 checks";
  const out = [];
  for (const [i, c] of v.entries()) {
    if (!isObj2(c) || typeof c.name !== "string" || !c.name.trim() || c.name.length > 200) return `[${i}].name: expected a non-empty string (at most 200 characters)`;
    if (!CHECK_STATUSES.includes(c.status)) return `[${i}].status: expected "pass", "fail", "pending" or "skipped"`;
    if (c.url !== void 0 && !(typeof c.url === "string" && /^https?:\/\/\S+$/.test(c.url) && c.url.length <= 2e3)) return `[${i}].url: expected an http(s) URL`;
    out.push({ name: c.name.trim(), status: c.status, ...c.url ? { url: c.url } : {} });
  }
  return out;
}

// src/gh-model.ts
import { REVIEW_EXT as REVIEW_EXT8 } from "../src/build.mjs";

// src/decisions.ts
var time = (at2) => {
  const t2 = Date.parse(at2 ?? "");
  return Number.isNaN(t2) ? -Infinity : t2;
};
var cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
var compareSaid = (a, b) => {
  const sight = (s) => !s?.state ? 3 : s.choice ? 1 : s.state === "dismissed" ? 0 : 2;
  const words = (s) => JSON.stringify([s?.choice ?? "", s?.reason ?? "", s?.text ?? ""]);
  return cmp(time(a?.at), time(b?.at)) || cmp(sight(a), sight(b)) || cmp(words(a), words(b));
};
var decidedAt = (f) => time(f.undoneAt) > time(f.decision?.at) ? f.undoneAt : f.decision?.at ?? "";
var unchanged = (now, made) => compareSaid(now, made) === 0;
var fixAnswers = (fix, d) => d.state === "accepted" && (fix.choice === void 0 || fix.choice === (d.choice ?? "")) && (d.sentAt === void 0 || fix.read !== void 0 && fix.read >= d.sentAt);
var newestSent = (r) => r.findings.reduce((m, f) => f.decision?.sentAt && (m === void 0 || f.decision.sentAt > m) ? f.decision.sentAt : m, void 0);
var openQuestion = (f) => f.thread.slice(f.thread.map((e) => e.from).lastIndexOf("agent") + 1).filter((e) => e.from === "human" && e.handoff !== false).at(-1);
function findingState(f) {
  if (f.decision) return f.decision.state;
  if (openQuestion(f)) return "question";
  if (f.thread.some((e) => e.from === "agent")) return "answered";
  return "undecided";
}
function progress(review) {
  const own2 = review.findings.filter(needsDecision);
  const decided = own2.filter((f) => f.decision).length;
  const total = own2.length;
  const must = mustLevels(review);
  const blockingLeft = own2.filter((f) => must.some((l) => l.id === f.severity) && !f.decision).length;
  const mustLabel = must.map((l) => l.label).join("\xB7");
  const text2 = [t("progress.decided", { decided, total }), ...must.length ? [t("progress.left", { label: mustLabel, n: blockingLeft })] : []].join(" \xB7 ");
  return { decided, total, blockingLeft, mustLabel, text: text2 };
}
var KEY_V = "v6;";
var esc = (s) => s.replace(/[%,:]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
var V6 = { val: esc, at: esc };
var unesc = (s) => s.replace(/%(25|2c|3a)/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
var uri = (s) => {
  try {
    return encodeURIComponent(s);
  } catch {
    return esc(s);
  }
};
var OLD = { val: uri, at: (s) => s };
var structured = (sent) => sent.startsWith(KEY_V) || sent.startsWith("v5;");
var codecOf = (sent) => structured(sent) ? V6 : OLD;
var literal = (s) => s.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
var fromV5 = (findings, body) => findings.reduce((b, { id, fix }) => fix?.at ? b.replace(new RegExp(`((?:^|,)${literal(esc(id))}:[^,]*?:reopened@)${literal(fix.at)}(?=:note@|:ask@|,|$)`), (_m, head) => head + esc(fix.at)) : b, body);
var newest = (f, handed) => f.thread.filter((e) => e.from === "human" && e.handoff !== false === handed).at(-1);
var entryOf = (f, { val: enc, at: encAt }, choice = true, note = true, ask = true, why = true) => {
  const d = f.decision?.submitted ? f.decision : void 0;
  const last = note ? newest(f, false) : void 0;
  const q = ask ? newest(f, true) : void 0;
  return [f.id, `${d?.state ?? "open"}${choice && d?.choice ? `=${enc(d.choice)}` : ""}${why && (d?.reason || d?.text) ? `:why@${enc(`${d.reason ?? ""}/${d.text ?? ""}`)}` : ""}${f.fix?.verdict === "reopened" ? `:reopened@${encAt(f.fix.at ?? "")}` : ""}${last ? `:note@${enc(last.id)}` : ""}${q ? `:ask@${enc(q.id)}` : ""}`];
};
var sentEntries = (findings, sent) => {
  const fixAt = new Map(findings.map((f) => [f.id, f.fix?.at === void 0 ? void 0 : codecOf(sent).at(f.fix.at)]));
  const bare2 = sent.replace(/^v\d+;/, "");
  const body = sent.startsWith("v5;") ? fromV5(findings, bare2) : bare2;
  const list = structured(sent) ? body.split(",").filter(Boolean).map((x) => split(x)).map(([id, rest]) => [unesc(id), rest]) : olderEntries(findings, body);
  return list?.map(([id, rest]) => [id, rest.replace(/:reopened@(.*?)(?=:note@|:ask@|$)/, (mark, at2) => (fixAt.get(id) ?? at2) === at2 ? mark : "")]);
};
var split = (x) => x.includes(":") ? [x.slice(0, x.indexOf(":")), x.slice(x.indexOf(":") + 1)] : [x, ""];
var ENTRY = /^(open|accepted|dismissed)(=[^:]*)?(:why@[^:]*)?(:reopened@.*?)?(:note@[^:]*)?(:ask@[^:]*)?$/;
function olderEntries(findings, body) {
  const state = new Set(findings.map((f) => f.id));
  const readings = [];
  const walk = (p, acc) => {
    if (readings.length > 16) return;
    if (p >= body.length) return void readings.push(acc);
    const end = (from) => body.indexOf(",", from) < 0 ? body.length : body.indexOf(",", from);
    let known2 = false;
    for (const id of state) {
      if (!body.startsWith(`${id}:`, p)) continue;
      const from = p + id.length + 1;
      const rest = body.slice(from, end(from));
      if (ENTRY.test(rest)) known2 = true, walk(end(from) + 1, [...acc, [id, rest]]);
    }
    const x = body.slice(p, end(p));
    if (!known2) walk(end(p) + 1, x ? [...acc, split(x)] : acc);
  };
  walk(0, []);
  return readings.length === 1 ? readings[0] : void 0;
}
function handedOver(r, f) {
  const d = f.decision;
  return !!d && (!!d.submitted && (!r.delivering || inKey(r.findings, r.delivering.key, { ...f, decision: d })) || agentHas(r, f, d));
}
function agentHas(r, f, d) {
  return !!r.handoff && inKey(r.findings, r.handoff.key, { ...f, decision: d }) && (!r.delivering || inKey(r.findings, r.delivering.key, { ...f, decision: d }));
}
function inKey(findings, sent, f) {
  const [id, mine] = entryOf({ ...f, decision: { ...f.decision, submitted: true } }, codecOf(sent), true, false, false);
  return !!sentEntries(findings, sent)?.some((x) => x[0] === id && x[1].replace(/:(?:note|ask)@[^:]*/g, "") === mine);
}
var unfixed = (r) => r.findings.filter((f) => f.decision?.state === "accepted" && handedOver(r, f) && (f.fix ? f.fix.verdict === "reopened" || !fixAnswers(f.fix, f.decision) : !(r.status === "done" && f.decision.choice)));
var SUMMARY_MAX = 60;
var TITLE_SOFT_MAX = 90;
var MESSAGE_SOFT_MAX = 500;
var QUOTE_SEARCH = 20;
var LINE_REF = /[\w-]+\.[A-Za-z]{1,5}:\d+|\bL\d+\b|\blines? \d+|\d+\s*번(째)?\s*줄|\d+\s*行目|第\s*\d+\s*行/i;
var hasLineRef = (s) => !!s && LINE_REF.test(s);
var DEFECT_NAME_END = /(누락|없음|부재|미흡|미비|오류|버그|결함|위반|미처리|미사용|부족|문제)[.。]?$|(?:^|\s)(missing|lacks?|bug|issue|violation|problem|error)[.]?$/i;
var DEFECT_NAME_START = /^(missing|no|lack of|unused|incorrect|wrong|bad|improper|unhandled|potential)\b/i;
var readsAsDefectName = (title) => DEFECT_NAME_END.test(title.trim()) || DEFECT_NAME_START.test(title.trim());
var NEVER = [
  [/\btype ?(error|check)|\bTS\d{4}\b|타입 (에러|오류)|型エラー|类型错误/i, "a type error (the type checker catches it)"],
  [/\bformat(ting)?\b|\bindent(ation)?\b|trailing (comma|whitespace)|\bwhitespace\b|포맷|들여쓰기|공백|フォーマット|格式/i, "formatting (the formatter fixes it)"],
  [/\b(es|ox)?lint\b.*\b(--fix|auto-?fix|fixable|fixer)\b|\b(--fix|auto-?fix|fixable)\b.*\blint/i, "a lint rule with a fixer (the linter fixes it)"],
  [/import[ /](order|sort)|imports? (are |is )?(not )?(sorted|ordered)|import 순서|インポート順|导入顺序/i, "import order (the linter fixes it)"]
];
function neverReview(f) {
  const text2 = `${f.category ?? ""} ${f.title} ${f.message}`;
  return NEVER.find(([re]) => re.test(text2))?.[1];
}
function softWarnings(f) {
  const at2 = `finding ${f.id}`;
  const out = [];
  if (f.title.length > TITLE_SOFT_MAX) out.push(`${at2}: title is ${f.title.length} characters; say in one short sentence what happens if it stays (\u2264 ${TITLE_SOFT_MAX}).`);
  if (readsAsDefectName(f.title)) out.push(`${at2}: title "${f.title}" names the defect; write the consequence instead ("\uBC1C\uC0DD \uC0C1\uD669": e.g. "\uC7AC\uC2DC\uB3C4\uD558\uBA74 \uACB0\uC81C\uAC00 \uB450 \uBC88 \uCC98\uB9AC\uB3FC\uC694").`);
  if (f.message.length > MESSAGE_SOFT_MAX) out.push(`${at2}: message (\uBC1C\uC0DD \uC0C1\uD669) is ${f.message.length} characters; keep it to the concrete situation in 1-3 sentences (\u2264 ${MESSAGE_SOFT_MAX}).`);
  for (const k of ["title", "background", "message", "consequence"])
    if (hasLineRef(f[k])) out.push(`${at2}: ${k} has a line number in a sentence; the card shows the place, so say "the flagged line" instead.`);
  const never = neverReview(f);
  if (never) out.push(`${at2}: looks like ${never}, which is on the Never Review list; leave it to the tool unless no tool catches it here.`);
  return out;
}
var needsDecision = (f) => f.kind !== "pre-existing";

// src/gh-model.ts
var givenTexts = (files) => files.flatMap(
  (f) => ["base", "head"].flatMap((side) => {
    const text2 = f.content?.[side];
    if (text2 === void 0) return [];
    const path = side === "base" ? f.previousPath ?? f.path : f.path;
    return [{ key: `${side}:${path}`, side, path, text: text2 }];
  })
);
var sideText = (read) => read.catch((e) => codeOf(String(e)) === "git.noPath" ? "" : Promise.reject(e));
var ownFiles = (files, real, texts) => givenTexts(files).some((g) => g.text !== texts.get(g.key)) || changedFiles(files.map((f) => f.hunks ? f : real.find((x) => x.path === f.path) ?? f), real).length > 0;
async function isOwn(files, repo, real, read) {
  const at2 = { base: `${repo.mergeBase ?? repo.base}...${repo.headSha}`, head: repo.headSha };
  const texts = new Map(await Promise.all(givenTexts(files).map(async (g) => [g.key, await read(at2[g.side], g.path)])));
  return !ownFiles(files, real, texts);
}
var samePr = (a, b) => !!a && a.number === b.number && `${a.owner}/${a.repo}`.toLowerCase() === `${b.owner}/${b.repo}`.toLowerCase();
function remoteAt(url) {
  const m = /^(https?):\/\/(?:[^/@]*@)?([\w.-]+)(?::\d+)?\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(url) ?? /^(ssh):\/\/(?:[^/@]*@)?([\w.-]+)(?::\d+)?\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(url) ?? /^()(?:[^/@:]*@)?(\w[\w.-]+):\/?([^/:][^/]*\/[^/]+?)(?:\.git)?\/?$/.exec(url);
  return m ? { host: m[2], repo: m[3].toLowerCase(), ssh: !/^http/i.test(m[1]) } : void 0;
}
var repoOfRemote = (url) => {
  const at2 = remoteAt(url);
  return at2 && (at2.ssh ? ["github.com", "ssh.github.com"] : ["github.com", "www.github.com"]).includes(at2.host.toLowerCase()) ? at2.repo : void 0;
};
var inlineCommentCode = /(`+)[\s\S]*?(?<!`)\1(?!`)/g;
var commentLink = /\[([^[\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;
var commentCodeOrLink = new RegExp(`${inlineCommentCode.source}|${commentLink.source}`, "g");
var reviewExtension = REVIEW_EXT8.replace(/^\.dev/, ".");
var diffKey = (files) => JSON.stringify(files.map((f) => [f.path, f.previousPath ?? "", (f.hunks ?? []).map((h) => h.lines.map((l) => [l.type, l.oldNo ?? 0, l.newNo ?? 0, l.text]))]));
function changedFiles(before, after) {
  const [was, now] = [before, after].map((l) => new Map(l.map((f) => [f.path, f])));
  return [.../* @__PURE__ */ new Set([...was.keys(), ...now.keys()])].filter((p) => {
    const [a, b] = [was.get(p), now.get(p)];
    return !a || !b || diffKey([a]) !== diffKey([b]) || !!a.status && !!b.status && a.status !== b.status;
  });
}
var FIT_BYTES = MAX_REVIEW_BYTES - 1024 * 1024;

// src/merge.ts
var spotOf = (f) => Array.isArray(f) ? f : [textTag(JSON.stringify([f.id, f.file, f.title])), textTag(JSON.stringify([f.id, f.file, f.message]))];
var shareFinding = (a, b) => {
  const [titles, messages] = [0, 1].map((i) => new Set(b.map((g) => spotOf(g)[i])));
  return a.map(spotOf).some(([t2, m]) => titles.has(t2) || messages.has(m));
};
var sameReview = (a, b) => !(a.branch && b.branch && a.branch !== b.branch) && !(a.github && b.github && !samePr(a.github, b.github)) && (a.id && b.id ? a.id === b.id : a.findings.length && b.findings.length ? shareFinding(a.findings, b.findings) : a.title === b.title);
var promptReview = ({ id, github }) => id && github ? `${id}@${encodeURIComponent(github.owner.toLowerCase())}/${encodeURIComponent(github.repo.toLowerCase())}#${github.number}` : id;

// mcp/tools.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { lstat as lstat4, readdir as readdir3, readFile as readFile3, realpath as realpath2, rm as rm2, stat as stat3, writeFile as writeFile2 } from "node:fs/promises";
import { basename as basename3, dirname as dirname4, isAbsolute as isAbsolute2, join as join4, resolve as resolve2, sep as sep2 } from "node:path";

// src/ledger-io.ts
import { REVIEW_EXT as REVIEW_EXT9, LEDGER_PREFIX } from "../src/build.mjs";
import { createHash } from "node:crypto";
import { appendFile, lstat as lstat3, mkdir as mkdir2, readdir as readdir2, readFile as readFile2, realpath } from "node:fs/promises";
import { basename as basename2, dirname as dirname3, join as join3, resolve } from "node:path";

// src/ask-reply.ts
import { DATA_DIR } from "../src/build.mjs";
import { lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
function changeProposal(value) {
  if (!value || typeof value !== "object") return;
  const { changes, commit, push } = value;
  if (!Array.isArray(changes) || !changes.length || changes.length > 6 || !changes.every((line) => typeof line === "string" && line.trim() && line.length <= 300 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{DI}]/u.test(line)) || typeof commit !== "boolean" || typeof push !== "boolean" || push && !commit) return;
  return { changes, commit, push };
}
function suggestedReply(value) {
  if (value === void 0) return "";
  if (typeof value !== "string") return;
  const text2 = value.replace(/\r\n?/g, "\n").trim();
  return text2.length > 1e3 || /[^\P{Cc}\n\t]|(?![\u200c\u200d\ufe0f])[\p{Cf}\p{Zl}\p{Zp}\p{DI}]|[\u200c\u200d\ufe0f]{3}/u.test(text2) ? void 0 : text2;
}
var ASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
var changeContextFile = (home, id) => /^work-[a-f0-9-]{36}$/.test(id) ? join(repliesDir(home), `${id}.context.json`) : void 0;
var repliesDir = (home) => join(home, DATA_DIR, "replies");
async function writeAtomic(file, text2, mode) {
  const tmp = join(dirname(file), `.${basename(file)}.${randomUUID()}.tmp`);
  await writeFile(tmp, text2, { flag: "wx", ...mode === void 0 ? {} : { mode } }).then(() => rename(tmp, file)).catch(async (e) => {
    await rm(tmp, { force: true });
    throw e;
  });
}
async function writeReply(home, id, reply) {
  if (!ASK_ID_RE.test(id)) throw new Error('id: letters, digits, "-" and "_" only (max 80)');
  const dir = repliesDir(home);
  await mkdir(dir, { recursive: true });
  await writeAtomic(join(dir, `${id}.json`), JSON.stringify(reply));
}

// src/git.ts
import { execFile, spawn } from "node:child_process";
import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { lstat as lstat2 } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname as dirname2, isAbsolute, join as join2, resolve as fullPath, sep } from "node:path";
var WIN = process.platform === "win32";
var isFullPath = (dir) => WIN ? /^([A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(dir) : dir.startsWith("/");
var pathDirs = (path) => WIN ? [...path.matchAll(/(?:"[^"]*"?|[^;"])+/g)].map((m) => m[0].replaceAll('"', "")) : path.split(":");
var trim = (d) => d.replace(WIN ? /[\\/]+$/ : /\/+$/, "");
var same = (a, b) => WIN || process.platform === "darwin" ? a.toLowerCase() === b.toLowerCase() : a === b;
var realOr = (p) => {
  try {
    return realpathSync.native(p);
  } catch {
    return p;
  }
};
var exists = (p) => {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
};
var own = (d) => /^([A-Za-z]:)?$/.test(d) || same(d, realOr(homedir()));
function checkoutsOf(avoid) {
  const top = (from) => {
    for (let d = from; ; d = dirname2(d)) {
      if (exists(join2(d, ".git"))) return own(trim(d)) ? from : d;
      if (dirname2(d) === d) return from;
    }
  };
  const tops = avoid.flatMap((dir) => [fullPath(dir), realOr(dir)]).map(top).flatMap((t2) => [t2, realOr(t2)]);
  return [...new Set(tops.map(trim))].filter((t2) => !own(t2));
}
var within = (file, tops) => {
  const at2 = [fullPath(file), realOr(file)];
  return tops.some((t2) => at2.some((f) => same(f.slice(0, t2.length + 1), t2 + sep) || same(f, t2)));
};
var fits = (file, tops) => isFullPath(file) && isProgram(file) && !within(file, tops);
var programEnv = (avoid, env = process.env) => envFor(checkoutsOf(avoid), env);
function envFor(tops, env = process.env) {
  if (env.PATH === void 0) return env;
  const keep = pathDirs(env.PATH).filter((d) => isFullPath(d) && !within(d, tops));
  const { PATH: _, ...rest } = env;
  return keep.length ? { ...rest, PATH: keep.map((d) => WIN && d.includes(";") ? `"${d}"` : d).join(WIN ? ";" : ":") } : rest;
}
function isProgram(file) {
  try {
    if (!statSync(file).isFile()) return false;
    if (!WIN) accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
if (process.env.PATH) {
  const env = programEnv([]);
  if (env.PATH === void 0) delete process.env.PATH;
  else process.env.PATH = env.PATH;
}
if (WIN) process.env.NoDefaultCurrentDirectoryInExePath = "1";
function* programs(name, path, more, tops) {
  for (const dir of [...pathDirs(path), ...more]) {
    if (!isFullPath(dir)) continue;
    for (const ext of WIN ? [".com", ".exe"] : [""]) {
      const file = `${trim(dir)}${WIN ? "\\" : "/"}${name}${ext}`;
      if (fits(file, tops)) yield file;
    }
  }
}
var unstartable = (e) => !!e && !!e.syscall?.startsWith("spawn") && !["EAGAIN", "EMFILE", "ENFILE", "ENOMEM", "E2BIG"].includes(String(e.code));
var pathOr = (path) => path ?? (WIN ? "" : "/usr/bin:/bin");
function execProgram(name, args, options, done, stdin, beforeStart) {
  const avoid = [fullPath(options.cwd ?? "."), ...args[0] === "-C" && args[1] ? [fullPath(options.cwd ?? ".", args[1])] : []];
  const tops = checkoutsOf(avoid);
  const files = isAbsolute(name) ? [name].filter((f) => fits(f, tops)).values() : programs(name, pathOr((options.env ?? process.env).PATH), [], tops);
  const env = envFor(tops, options.env);
  const start = (failed) => {
    const file = files.next().value;
    if (!file) return void done(failed ?? Object.assign(new Error(`spawn ${name} ENOENT`), { code: "ENOENT" }), "", "");
    try {
      beforeStart?.();
    } catch (e) {
      return void done(e, "", "");
    }
    let child;
    try {
      child = execFile(file, args, { ...options, env }, (e, out, err) => unstartable(e) ? start(failed ?? e) : done(e, out, err));
    } catch (e) {
      return unstartable(e) ? start(failed ?? e) : void done(e, "", "");
    }
    if (stdin !== void 0) {
      child.stdin?.on("error", () => {
      });
      child.stdin?.end(stdin);
    }
    return child;
  };
  return start();
}
var isSafeRef = (ref) => typeof ref === "string" && /^(?![-^~./]|@(?:$|\{))(?:[\w./~^@{}#+,&!%=()-]|[^\0-\x9f\u2028\u2029\p{Cs}\p{Bidi_Control}]){1,200}$/u.test(ref) && !ref.includes("..");
var C_ESC = { a: "\x07", b: "\b", t: "	", n: "\n", v: "\v", f: "\f", r: "\r" };
function gitPath(s, prefix = "") {
  const q = /^"((?:[^"\\]|\\.)*)"/.exec(s);
  const bytes2 = [];
  for (const [seg, e] of q?.[1].matchAll(/\\([0-7]{3}|.)|[^\\]+/g) ?? []) bytes2.push(...e === void 0 ? new TextEncoder().encode(seg) : [/^[0-7]/.test(e) ? parseInt(e, 8) : (C_ESC[e] ?? e).charCodeAt(0)]);
  const path = q ? new TextDecoder("utf-8", { ignoreBOM: true }).decode(new Uint8Array(bytes2)) : s.replace(/\t$/, "");
  return prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path;
}
function headerPath(rest) {
  const q = /"(?:[^"\\]|\\.)*"$/.exec(rest);
  if (q) return gitPath(q[0], "b/");
  const half = (rest.length - 1) / 2;
  return rest.slice(half) === ` b/${rest.slice(2, half)}` ? rest.slice(2, half) : "";
}
function parseUnifiedDiff(diff) {
  const files = [];
  let file;
  let hunk;
  let oldNo = 0;
  let newNo = 0;
  let oldLeft = 0;
  let newLeft = 0;
  let oldPath = "";
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("diff --git ")) {
      files.push(file = { path: headerPath(raw.slice(11)), hunks: [] });
      hunk = void 0;
      oldPath = "";
      continue;
    }
    if (!hunk || !(/^[ +\-\\]/.test(raw) || raw === "" && oldLeft > 0 && newLeft > 0)) {
      if (raw.startsWith("--- ")) oldPath = gitPath(raw.slice(4), "a/");
      else if (raw.startsWith("+++ ")) {
        const newPath = gitPath(raw.slice(4), "b/");
        if (!file) files.push(file = { path: "", hunks: [] });
        file.path = newPath === "/dev/null" ? oldPath : newPath;
        if (newPath === "/dev/null") file.status = "deleted";
        else if (oldPath === "/dev/null") file.status = "added";
      } else if (file && raw.startsWith("new file mode ")) file.status = "added";
      else if (file && raw.startsWith("deleted file mode ")) file.status = "deleted";
      else if (file && raw.startsWith("Binary files ")) file.note = "binary";
      else if (file && raw.startsWith("rename from ")) file.previousPath = gitPath(raw.slice(12));
      else if (file && raw.startsWith("rename to ")) file.path = gitPath(raw.slice(10));
      else {
        const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw);
        if (m && file) {
          oldNo = Number(m[1]);
          newNo = Number(m[3]);
          oldLeft = Number(m[2] ?? 1);
          newLeft = Number(m[4] ?? 1);
          hunk = { header: raw, lines: [] };
          file.hunks.push(hunk);
        }
      }
      continue;
    }
    if (raw.startsWith("\\")) continue;
    const text2 = raw.slice(1);
    let line;
    if (raw[0] === "+") line = { type: "add", newNo: newNo++, text: text2 };
    else if (raw[0] === "-") line = { type: "del", oldNo: oldNo++, text: text2 };
    else line = { type: "ctx", oldNo: oldNo++, newNo: newNo++, text: text2 };
    if (line.type !== "add") oldLeft--;
    if (line.type !== "del") newLeft--;
    hunk.lines.push(line);
  }
  const one = [];
  for (const f of files) {
    const prev = one.at(-1);
    if (!(f.path && prev?.path === f.path && prev.status === "deleted" && f.status === "added")) {
      one.push(f);
      continue;
    }
    const lines2 = [...prev.hunks, ...f.hunks].flatMap((h) => h.lines);
    const dels = lines2.filter((l) => l.type === "del").length;
    const adds = lines2.length - dels;
    one[one.length - 1] = { path: f.path, hunks: lines2.length ? [{ header: `@@ -${dels ? 1 : 0},${dels} +${adds ? 1 : 0},${adds} @@`, lines: lines2 }] : [] };
  }
  return one.filter((f) => f.path).map(bothSides);
}
var gitShow = (cwd, ref, path) => gitFileAt(cwd, ref, path).then((file) => file.text);
async function commitAt(cwd, ref, path) {
  const refs = ref.split("...");
  if (refs.length > 2 || !refs.every(isSafeRef)) throw new Error("ref must be a plain git ref");
  if (!isTreePath(path)) throw new Error("path must be inside the repository");
  return refs.length === 2 ? (await run(cwd, ["merge-base", ...refs])).trim() : ref;
}
async function gitFileAt(cwd, ref, path, resolveSuffix = false) {
  const at2 = await commitAt(cwd, ref, path);
  const { error, text: text2 } = await new Promise((resolve3) => execProgram("git", ["-C", cwd, "cat-file", "blob", `${at2}:${path}`], { maxBuffer: 8 * 1024 * 1024 }, (error2, text3) => resolve3({ error: error2, text: text3 })));
  if (!error) return { path, text: text2 };
  const listed = await run(cwd, ["ls-tree", "-z", at2, "--", literal2(path)]).catch(() => void 0);
  const isDir = listed?.startsWith("040000 tree ");
  if (resolveSuffix && (listed === "" || isDir)) {
    const tree = await run(cwd, ["ls-tree", "-r", "-z", "--full-tree", at2]);
    const matches = tree.split("\0").flatMap((item) => {
      const tab = item.indexOf("	");
      return /^\d+ blob /.test(item) && item.endsWith("/" + path) ? [item.slice(tab + 1)] : [];
    });
    if (matches.length === 1) return gitFileAt(cwd, at2, matches[0]);
    if (!matches.length) throw new Error(coded("cited.none", { path }));
    return { path, text: "", matches };
  }
  if (isDir || listed?.startsWith("160000 commit ")) throw new Error(coded("git.notFile", { path }));
  throw new Error(listed === "" ? coded("git.noPath", { path, ref }) : `git cat-file failed: ${error.message}`);
}
function gitDiff(cwd, base, head) {
  if (!isSafeRef(base) || !isSafeRef(head)) return Promise.reject(new Error("base and head must be plain git refs"));
  return run(cwd, [...DIFF, "-U3", `${base}...${head}`, "--"]).then(parseUnifiedDiff);
}
var DIFF = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--submodule=short", "--src-prefix=a/", "--dst-prefix=b/", "-M"];
var run = (cwd, args, ok = [0]) => new Promise(
  (resolve3, reject) => execProgram("git", ["-C", cwd, "-c", "diff.relative=false", ...args], { maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
    const code = error?.code;
    if (error && (typeof code !== "number" || !ok.includes(code))) reject(new Error(`git ${args[0]} failed: ${error.message}`));
    else resolve3(stdout);
  })
);
var literal2 = (path) => `:(top,literal)${path}`;
var gitTop = (cwd) => run(cwd, ["rev-parse", "--show-toplevel"]).then((x) => x.replace(/\r?\n$/, ""), () => cwd);
var gitPrefix = (cwd) => run(cwd, ["rev-parse", "--show-prefix"]).then((x) => x.replace(/\r?\n$/, ""), () => "");
async function topPaths(cwd, refs = []) {
  const [top, prefix] = await Promise.all([gitTop(cwd), gitPrefix(cwd)]);
  const there = async (path) => {
    if (await lstat2(join2(top, path)).then(() => true, () => false)) return true;
    for (const ref of refs) if (await run(top, ["cat-file", "-e", `${ref}:${path}`]).then(() => true, () => false)) return true;
    return false;
  };
  const find = async (path) => prefix && isRepoPath(path) && !path.startsWith(prefix) && !await there(path) && await there(prefix + path) ? prefix + path : path;
  const seen = /* @__PURE__ */ new Map();
  return (path) => seen.get(path) ?? seen.set(path, find(path)).get(path);
}
async function gitWorkingDiff(cwd, path) {
  if (!isRepoPath(path)) throw new Error("path must be inside the repository");
  const base = (await run(cwd, ["rev-parse", "HEAD"])).trim();
  let out = await run(cwd, [...DIFF, "-U3", "HEAD", "--", literal2(path)]);
  if (!out.trim() && (await run(cwd, ["ls-files", "--others", "--exclude-standard", "--", literal2(path)])).trim())
    out = await run(await gitTop(cwd), [...DIFF, "-U3", "--no-index", "--", "/dev/null", `./${path}`], [0, 1]);
  return { base, files: parseUnifiedDiff(out).map((f) => f.path.startsWith("./") ? { ...f, path: f.path.slice(2) } : f) };
}
async function gitSnapshot(cwd) {
  const stash = (await run(cwd, ["stash", "create"])).trim();
  return stash || (await run(cwd, ["rev-parse", "HEAD"])).trim();
}
var lineOf = (out) => out.replace(/\r?\n$/, "");
var gitHead = (cwd) => run(cwd, ["rev-parse", "HEAD"]).then((x) => x.trim(), () => "");

// src/cursor/screen.ts
var P = PRIORITY.tutorial;

// src/cursor/interact.ts
var norm = (s) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function commonRun(a, b) {
  let best = 0;
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const row = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) best = Math.max(best, row[j] = prev[j - 1] + 1);
    prev = row;
  }
  return best;
}
function repeatsCard(label, card) {
  const a = norm(label);
  const pool = card.map(norm).filter(Boolean);
  if (!a || !pool.length) return false;
  if (Math.max(...pool.map((b) => commonRun(a, b))) >= Math.max(8, a.length * 0.5)) return true;
  const known2 = new Set(pool.join(" ").split(" "));
  const words = a.split(" ");
  const last = words.length - 1;
  const hits = words.filter((w, i) => known2.has(w) || i === last && /…$/.test(label.trim()) && [...known2].some((k) => k.startsWith(w))).length;
  return hits / words.length >= 0.7;
}

// src/ledger-io.ts
var reviewsDirOf = (root) => join3(root, ".orca", "reviews");
async function realReviewsDir(root) {
  const real = await realpath(root);
  const dir = reviewsDirOf(real);
  for (const p of [join3(real, ".orca"), dir]) if ((await lstat3(p).catch(() => void 0))?.isSymbolicLink()) throw new Error(".orca/reviews must be a real folder inside the workspace, not a link");
  await mkdir2(dir, { recursive: true });
  return dir;
}
var excluded = /* @__PURE__ */ new Map();
function excludeReviews(root, log = (m) => console.warn(m)) {
  let p = excluded.get(root);
  if (!p)
    excluded.set(
      root,
      p = addExclude(root).catch((e) => {
        excluded.delete(root);
        log(`verdict: .orca/reviews/ not added to the git exclude: ${e.message}`);
      })
    );
  return p;
}
async function addExclude(root) {
  const [out, prefix] = await Promise.all([run(root, ["rev-parse", "--git-path", "info/exclude"]), run(root, ["rev-parse", "--show-prefix"])].map((p) => p.then((s) => s.replace(/\r?\n$/, ""), () => void 0)));
  if (!out || prefix === void 0) return;
  if (await run(root, ["check-ignore", "-q", "--no-index", ".orca/reviews/"]).then(() => true, () => false)) return;
  const file = resolve(root, out);
  const text2 = await readFile2(file, "utf8").catch(() => "");
  await mkdir2(dirname3(file), { recursive: true });
  const own2 = prefix.replace(/[\\*?[\]]/g, "\\$&").replace(/^[#!]/, "\\$&");
  await appendFile(file, `${text2 && !text2.endsWith("\n") ? "\n" : ""}${own2}.orca/reviews/
`);
}
var refCommit = (root, ref) => run(root, ["rev-parse", "--verify", "-q", `${ref}^{commit}`], [0, 1]).then(lineOf);
var isBranch = (root, b) => isSafeRef(b) && b !== "HEAD" && refCommit(root, `refs/heads/${b}`).then(Boolean);
async function localBranch(root, ref) {
  const short = ref.startsWith(HEADS) ? ref.slice(HEADS.length) : void 0;
  for (const b of [short, ref]) if (b && await isBranch(root, b)) return b;
  return void 0;
}
var HEADS = "refs/heads/";
var tipRef = async (root, branch) => !isSafeRef(branch) || await isBranch(root, branch) ? HEADS + branch : branch;
var bare = (ref) => ref.startsWith(HEADS) ? ref.slice(HEADS.length) : ref;
var named = async (root, ref) => ref && ref !== "HEAD" && isSafeRef(ref) ? localBranch(root, ref) : void 0;
async function checkout(root) {
  const symref = () => run(root, ["symbolic-ref", "-q", "HEAD"], [0, 1]).then(lineOf);
  let ref = await symref().catch((e) => {
    if (/not a git repository/i.test(e.message)) return void 0;
    throw e;
  });
  if (ref === void 0) return { commit: "" };
  const read = (at2) => run(root, ["rev-parse", "--verify", "-q", `${at2 || "HEAD"}^{commit}`], at2 ? [0, 1] : [0]).then(lineOf);
  let commit = await read(ref);
  if (!ref && (ref = await symref())) commit = await read(ref);
  return { ...ref.startsWith(HEADS) ? { branch: ref.slice(HEADS.length) } : {}, commit };
}
var lines = (out) => out.split("\n").filter(Boolean);
var ledgerBranch = async (root, ref) => ref === void 0 ? (await checkout(root)).branch ?? "HEAD" : await named(root, ref) ?? bare(ref);
var SHA = /^[0-9a-f]{7,64}$/;
var commitOf = (r) => [readHead(r.repo), r.repo?.head].find((c) => !!c && SHA.test(c));
async function branchOf(root, r, making) {
  if (r.branch) return r.branch;
  const head = r.repo?.head ?? "HEAD";
  const known2 = await named(root, head);
  if (known2) return known2;
  const name = isSafeRef(head) && head !== "HEAD" && !SHA.test(head) && !/[~^]|@\{/.test(head) ? bare(head) : void 0;
  if (typeof making !== "object" && name && !await run(root, ["rev-parse", "--verify", "-q", head], [0, 1]).then(lineOf)) return name;
  if (!making) return void 0;
  const sha = commitOf(r);
  if (making !== "submit") {
    const here = making.branch;
    if (!here && !name) return "HEAD";
    if (here && (sha ? making.commit && lineOf(await run(root, ["merge-base", sha, making.commit], [0, 1])).startsWith(sha) : head === "HEAD")) return here;
  }
  const on = sha ? lines(await run(root, ["for-each-ref", "--format=%(refname)", `--contains=${sha}`, HEADS])) : [];
  return on.length === 1 ? on[0].slice(HEADS.length) : making === "submit" ? void 0 : name;
}
var ledgerPath = (root, branch) => join3(reviewsDirOf(root), ledgerName(branch));
var ledgerPaths = (root, branch) => LEDGER_PREFIX ? [ledgerPath(root, branch)] : [ledgerPath(root, branch), join3(reviewsDirOf(root), `${branch.replace(/[^A-Za-z0-9._-]+/g, "__").replace(/^\.+/, "_")}.decisions.json`)];
async function readLedger(root, branch) {
  const own2 = ledgerPath(root, branch);
  for (const file of ledgerPaths(root, branch)) {
    const l = await ledgerFile(file);
    if (l?.branch === branch) return migrate(root, l);
    if (l && file === own2) throw unreadable(file, `it is not the ledger of ${branch}`);
  }
  return migrate(root, emptyLedger(branch));
}
var unreadable = (file, why) => new Error(`the decision ledger ${file} cannot be read (${why}); repair it, or delete it to start over`);
async function ledgerFile(file, history = false) {
  const raw = await lstat3(file).then((st) => {
    if (!st.isFile()) throw new Error("expected a regular file");
    return readFile2(file, "utf8");
  }).catch((e) => {
    if (e.code === "ENOENT" || e.code === "ENAMETOOLONG") return void 0;
    throw unreadable(file, e.message);
  });
  if (raw === void 0) return void 0;
  let l;
  try {
    l = JSON.parse(raw);
  } catch (e) {
    throw unreadable(file, e.message);
  }
  const valid = (e) => e && [e.id, e.file, e.title, e.at].every((value) => typeof value === "string");
  if (!l || typeof l.branch !== "string" || !Array.isArray(l.entries) || !history && !l.entries.every((e) => valid(e) && typeof e.commit === "string")) throw unreadable(file, "it is not a decision ledger");
  const entries = history ? l.entries.filter((e) => valid(e) && Number.isFinite(e.line) && (e.state === "dismissed" || e.state === "chosen") && [e.reason, e.text, e.choice, e.undoneAt].every((value) => value === void 0 || typeof value === "string")) : l.entries;
  return { ...emptyLedger(l.branch), entries, ...Array.isArray(l.migrated) ? { migrated: l.migrated.filter((m) => typeof m === "string") } : {}, ...l.dropped && typeof l.dropped === "object" ? { dropped: Object.fromEntries(Object.entries(l.dropped).filter(([, at2]) => typeof at2 === "string")) } : {} };
}
async function migrate(root, l) {
  let next = l;
  let copies;
  for (const old of [`refs/heads/${l.branch}`, `refs/heads/refs/heads/${l.branch}`]) {
    if (next.migrated?.includes(old)) continue;
    const from = await ledgerFile(ledgerPath(root, old)).catch(() => void 0);
    if (from?.branch !== old || await isBranch(root, old)) continue;
    copies ??= (await reviewCopies(root)).filter((review) => !review.branch || review.branch === l.branch);
    const ids = new Set(from.entries.map((e) => e.id));
    const settled = copies.flatMap(settledOf).filter((x) => ids.has(x.id) && dated(x.at));
    next = { ...addEntries(next, from.entries.filter((e) => !takenBack(copies, e)), settled, await datesOf(root, [...next.entries, ...from.entries])).ledger, migrated: [...next.migrated ?? [], old] };
  }
  if (next !== l) await writeAtomic(join3(await realReviewsDir(root), ledgerName(l.branch)), JSON.stringify(next, null, 2) + "\n");
  return next;
}
function takenBack(copies, e) {
  const same2 = copies.filter((r) => e.id === entryId(r, { id: e.findingId }));
  const gone = same2.flatMap(settledOf).filter((x) => x.id === e.id);
  return gone.some((x) => dated(x.at) && compareSaid(x, said(e)) > 0) || gone.some((x) => !dated(x.at)) && !same2.some((r) => entriesOf(r, "").some((x) => x.id === e.id));
}
async function reviewCopies(root, own2) {
  const dir = reviewsDirOf(root);
  const read = (await readdir2(dir, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isFile() && entry.name.endsWith(REVIEW_EXT9) && (!own2 || own2.has(entry.name))).map(async ({ name }) => {
    const p = parseReview(await readFile2(join3(dir, name), "utf8").catch(() => ""));
    return p.ok ? [{ ...p.review, id: p.review.id ?? name.slice(0, -REVIEW_EXT9.length) }] : [];
  });
  return (await Promise.all(read)).flat();
}
async function ownRemarks(root, repos) {
  const trees = (await run(root, ["worktree", "list", "--porcelain", "-z"])).split("\0").flatMap((l) => l.startsWith("worktree ") ? [l.slice(9)] : []);
  const found = /* @__PURE__ */ new Map();
  for (const dir of /* @__PURE__ */ new Set([root, ...trees])) {
    const [others, tracked] = await Promise.all([["--others", "-z", "--", ".orca/reviews"], ["-z", "--", `:(top,icase)*${REVIEW_EXT9}`]].map(async (args) => (await run(dir, ["ls-files", ...args])).split("\0").map((path) => basename2(path)))).catch(() => [[], []]);
    const plain = (name) => name.normalize("NFKC").toLowerCase();
    const theirs = new Set(tracked.map(plain));
    for (const r of await reviewCopies(dir, new Set(others.filter((name) => !theirs.has(plain(name)))))) {
      if (r.github && !repos.has(`${r.github.owner}/${r.github.repo}`.toLowerCase())) continue;
      const change = r.github ? `https://github.com/${r.github.owner}/${r.github.repo}/pull/${r.github.number}` : r.branch ?? r.repo?.head ?? "HEAD";
      const add = (id, x, texts, at2, d) => {
        const said2 = [...new Set(texts.flatMap((s) => s?.trim() ? [s.trim().slice(0, 500)] : []))].slice(-5);
        const key = `${r.id}/${id}`;
        if (!d && !said2.length || time(at2) <= time(found.get(key)?.at ?? "")) return;
        found.set(key, { change, at: at2, file: x.file, ...x.title ? { finding: x.title.slice(0, 300) } : {}, ...d ? { state: d.state } : {}, ...d?.reason ? { reason: d.reason } : {}, ...d?.choice ? { choice: d.choice } : {}, ...said2.length ? { said: said2 } : {} });
      };
      for (const f of r.findings) {
        const d = f.decision && handedOver(r, f) ? f.decision : void 0;
        const own2 = f.thread.filter((e) => e.from === "human");
        add(f.id, f, [...own2.map((e) => e.text), d?.text], [d?.at, ...own2.map((e) => e.at)].reduce((a, b) => b && !(time(a) >= time(b)) ? b : a, ""), d);
      }
      for (const n of r.notes) add(n.id, { file: n.file }, [n.text], n.at);
    }
  }
  return [...found.values()].sort((a, b) => time(b.at) - time(a.at)).slice(0, 100);
}
async function rekey(root, ledger, aliases) {
  let next = ledger;
  for (const { id, ledgerFrom } of aliases) {
    if (!id || !ledgerFrom) continue;
    for (const [finding, marks] of Object.entries(ledgerFrom.marks)) {
      const from = `${ledgerFrom.name}/${finding}`;
      const to = `${id}/${finding}`;
      if (from === to) continue;
      const entry = next.entries.find((e) => e.id === from && marks.includes(e.at));
      const dropped = { ...next.dropped };
      const at2 = dropped[from];
      const drop = at2 !== void 0 && marks.includes(at2);
      if (!entry && !drop) continue;
      if (drop) delete dropped[from];
      const moved = entry ? [{ ...entry, id: to }] : [];
      const dates = await datesOf(root, [...next.entries.filter((e) => e.id === to), ...moved]);
      next = addEntries({ ...next, entries: entry ? next.entries.filter((e) => e !== entry) : next.entries, dropped }, moved, drop ? [{ id: to, at: at2 }] : [], dates).ledger;
    }
  }
  return next;
}
async function fold(root, branch, entries, settled, aliases = []) {
  const original = await readLedger(root, branch);
  const ledger = await rekey(root, original, aliases);
  const dates = await datesOf(root, [...ledger.entries, ...entries]);
  const next = addEntries(ledger, entries, settled, dates);
  if (!next.added && ledger === original) return { ledger, added: 0 };
  const known2 = new Map(ledger.entries.map((e) => [e.id, e]));
  const fresh = next.ledger.entries.filter((e) => known2.get(e.id) !== e);
  const dir = await realReviewsDir(root);
  await excludeReviews(root);
  const latest = await readLedger(root, branch);
  const keyed = await rekey(root, latest, aliases);
  const out = addEntries(keyed, fresh, settled, dates);
  if (out.added || keyed !== latest) await writeAtomic(join3(dir, ledgerName(branch)), JSON.stringify(out.ledger, null, 2) + "\n");
  return out;
}
async function stampEntries(root, branch, entries, saved) {
  const known2 = new Map(saved.entries.map((e) => [e.id, e]));
  const fresh = [];
  let ref;
  let tip = "";
  for (const e of entries) {
    const old = known2.get(e.id);
    if (old && unchanged(old, e) && !e.commit) {
      if (time(since(e)) > time(since(old))) fresh.push({ ...old, undoneAt: e.undoneAt });
      continue;
    }
    if (old && compareSaid(said(old), said(e)) >= 0 && !unchanged(old, e)) continue;
    if (e.commit) {
      fresh.push(e);
      continue;
    }
    if (ref === void 0) {
      ref = await tipRef(root, branch);
      tip = branch === "HEAD" ? (await checkout(root)).commit : await refCommit(root, ref);
    }
    const then = tip && lineOf(await run(root, ["log", "-g", "-1", "--format=%H", `--before=${e.at}`, ref, "--"]));
    fresh.push({ ...e, commit: then || tip || "HEAD" });
  }
  return fresh;
}
var onBranch = (r) => !!r.repo || !r.github;
var missing = (e) => e.code === "ENOENT";
var folderNames = (dir) => readdir2(dir).catch((e) => {
  if (missing(e)) return [];
  throw e;
});
async function recordDecisions(root, review) {
  if (!onBranch(review)) return { added: 0 };
  const branch = await branchOf(root, review);
  if (!branch) throw new Error(`the review does not say which branch it was made on (${review.repo ? `its head is ${review.repo.head}` : "it names no head"}), and the checkout may be on another by now`);
  const own2 = await readLedger(root, branch);
  const entries = await stampEntries(root, branch, entriesOf(review, commitOf(review) ?? ""), own2);
  return fold(root, branch, entries, settledOf(review), [review]);
}
var reviewKey = (id) => id.split("/", 1)[0];
async function readReviews(dir, names, branch, warnings) {
  const reviews = [];
  const bad = /* @__PURE__ */ new Set();
  for (const name of names.filter((n) => n.endsWith(REVIEW_EXT9))) {
    const file = join3(dir, name);
    const filename = name.slice(0, -REVIEW_EXT9.length);
    let id;
    try {
      if (!(await lstat3(file)).isFile()) continue;
      const raw = await readFile2(file, "utf8");
      if (isPrForm(raw) || welcomeWorkspace(raw)) continue;
      const parsed2 = parseReview(raw);
      if (!parsed2.ok) {
        try {
          const data = JSON.parse(raw);
          if (data && typeof data === "object" && !Array.isArray(data) && data.branch === branch) {
            if (data.id === void 0) id = filename;
            else if (typeof data.id === "string" && REVIEW_ID_RE.test(data.id)) id = data.id;
          }
        } catch {
        }
        throw new Error(parsed2.errors.join(", "));
      }
      if (onBranch(parsed2.review)) reviews.push({ ...parsed2.review, id: parsed2.review.id ?? filename });
    } catch (e) {
      if (id !== void 0) bad.add(id);
      warnings.push(`the review ${file} cannot be read: ${e.message}`);
    }
  }
  return { reviews, bad };
}
async function syncedLedger(root, branch, from) {
  const own2 = await readLedger(root, branch);
  const dir = reviewsDirOf(root);
  const unread = [];
  const { reviews, bad } = await readReviews(dir, await folderNames(dir), branch, unread);
  const entries = [];
  const settled = [];
  const aliases = [];
  if (from && from !== root) {
    const there = await syncedLedger(from, branch).catch((e) => ({ ...emptyLedger(branch), unread: [e.message] }));
    entries.push(...there.entries);
    settled.push(...Object.entries(there.dropped ?? {}).map(([id, at2]) => ({ id, at: at2 })));
    unread.push(...there.unread ?? []);
  }
  for (const review of reviews) {
    if (review.status === "open") continue;
    const saved = entriesOf(review, commitOf(review) ?? "");
    try {
      if (await branchOf(root, review) !== branch) continue;
      entries.push(...saved);
      settled.push(...settledOf(review));
      if (review.ledgerFrom) aliases.push(review);
    } catch (e) {
      unread.push(e.message);
    }
  }
  let l = own2;
  try {
    const fresh = await stampEntries(root, branch, entries, own2);
    l = (await fold(root, branch, fresh, settled, aliases)).ledger;
  } catch (e) {
    unread.push(e.message);
    l = addEntries(own2, [], settled).ledger;
  }
  const undated = new Set(settled.filter((x) => !dated(x.at) && !entries.some((e) => e.id === x.id)).map((x) => x.id));
  if (l.entries.some((e) => undated.has(e.id))) unread.push("a take-back has no recorded time; its finding stays visible");
  return { ...l, entries: l.entries.filter((e) => !bad.has(reviewKey(e.id)) && !undated.has(e.id)), ...unread.length ? { unread: [...new Set(unread)] } : {} };
}
var NEAR = 3;
var NEIGHBOUR = 10;
async function placeOf(root, e, head, diffs, warnings) {
  if (!/^[0-9a-f]{7,64}$/.test(e.commit) || !isRepoPath(e.file)) return { changed: false, at: [[e.line, e.line]] };
  const read = () => run(root, [...DIFF, "-U0", e.commit, ...isSafeRef(head) ? [head] : [], "--", literal2(e.file)]).catch((e2) => {
    warnings?.add(e2.message);
    return void 0;
  });
  const key = head && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(head) ? `${e.commit}\0${head}\0${e.file}` : void 0;
  const out = await (key === void 0 ? read() : diffs.get(key) ?? diffs.set(key, read()).get(key));
  if (out === void 0) return { changed: true, at: [[0, Infinity]] };
  const quotes = (e.quote ?? "").split("\n").map(norm2).filter((q) => q.length >= 8);
  let shift = 0;
  const holds = (text2) => quotes.some((q) => norm2(text2).includes(q));
  let changed = false;
  const at2 = [];
  for (const h of parseUnifiedDiff(out).flatMap((f) => f.hunks ?? [])) {
    const [start, len, newStart, newLen] = (/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/.exec(h.header) ?? []).slice(1).map((n) => Number(n ?? 1));
    const end = start + Math.max(len, 1) - 1;
    if (start - NEAR <= e.line && e.line <= end + 1 + NEAR) at2.push([newStart, newStart + Math.max(newLen, 1) - 1]);
    if (end < e.line) shift += newLen - len;
    changed ||= h.lines.some((l) => holds(l.text));
    for (const l of h.lines) if (l.newNo && l.type === "add" && holds(l.text)) at2.push([l.newNo, l.newNo]);
  }
  return { changed: changed || at2.length > 0, at: [...at2, [e.line + shift, e.line + shift]] };
}
async function decidedBefore(root, l, f, heads, diffs = /* @__PURE__ */ new Map(), tree, warnings) {
  let here;
  let near;
  for (const entry2 of l.entries.filter((e) => e.file === f.file).sort((a, b) => compareSaid(said(b), said(a)) || (a.id < b.id ? -1 : 1))) {
    const equal = foldTitle(entry2.title) === foldTitle(f.title);
    const quoted2 = sameText(entry2.quote, f.quote);
    const alike = equal || sameSymptom({ file: entry2.file, title: entry2.title }, { file: f.file, title: f.title });
    if (!quoted2 && !alike) continue;
    const places = await Promise.all(heads.map((h) => placeOf(root, entry2, h ?? tree, diffs, warnings)));
    const changed = places.some((p) => p.changed);
    const at2 = places.flatMap((p) => p.at);
    if (heads.includes(void 0)) at2.push([entry2.line, entry2.line]);
    const within2 = (n) => at2.some(([from, to]) => f.line >= from - n && f.line <= to + n);
    if (equal && changed && within2(NEIGHBOUR)) return { entry: entry2, match: "changed" };
    if (equal && quoted2 && within2(0)) return { entry: entry2, match: "same" };
    const known2 = at2.every(([, to]) => Number.isFinite(to)) && (!changed || !!(entry2.quote && f.quote));
    if (quoted2 && known2 && within2(0)) here ??= entry2;
    else if (alike && within2(NEIGHBOUR)) near ??= entry2;
  }
  const entry = here ?? near;
  return entry && { entry, match: "similar" };
}
var since = (e) => e.undoneAt ?? e.at;
var said = (e) => ({ ...e, at: since(e) });
var emptyLedger = (branch) => ({ schema: "orca-review-decisions/1", branch, entries: [] });
var ledgerName = (branch) => `${LEDGER_PREFIX}${branch.replace(/[^A-Za-z0-9._-]+/g, "__").replace(/^\.+/, "_").slice(0, 80)}.${createHash("sha256").update(branch).digest("hex").slice(0, 12)}.decisions.json`;
function entriesOf(r, commit) {
  return r.findings.flatMap((f) => {
    const d = f.decision;
    if (!d || !handedOver(r, f) || d.state !== "dismissed" && !d.choice) return [];
    return [
      {
        id: entryId(r, f),
        findingId: f.id,
        file: f.file,
        line: f.line,
        title: f.title,
        ...f.shortTitle ? { summary: f.shortTitle } : {},
        ...f.quote ? { quote: f.quote } : {},
        state: d.choice ? "chosen" : "dismissed",
        ...d.reason ? { reason: d.reason } : {},
        ...d.text ? { text: d.text } : {},
        ...d.choice ? { choice: d.choice } : {},
        commit,
        at: d.at,
        ...time(f.undoneAt) > time(d.at) ? { undoneAt: f.undoneAt } : {}
      }
    ];
  });
}
var entryId = (r, f) => `${r.id ?? r.title}/${f.id}`;
var dated = (at2) => time(at2) > -Infinity;
var decisionKey = (e) => JSON.stringify([e.id, time(e.at), e.choice ? 1 : e.state === "dismissed" ? 0 : 2, e.choice ?? "", e.reason ?? "", e.text ?? ""]);
var atCommit = (decision, commit) => JSON.stringify([decision, commit]);
async function datesOf(root, entries) {
  const byDecision = /* @__PURE__ */ new Map();
  for (const e of entries) {
    const key = decisionKey(e);
    const commits2 = byDecision.get(key) ?? /* @__PURE__ */ new Set();
    commits2.add(e.commit);
    byDecision.set(key, commits2);
  }
  const groups = [...byDecision].filter(([, commits2]) => commits2.size > 1);
  const commits = new Set(groups.flatMap(([, group]) => [...group]).filter((c) => /^[0-9a-f]{7,64}$/.test(c)));
  const times = new Map(await Promise.all([...commits].map(async (c) => [c, await run(root, ["log", "-1", "--format=%ct", c, "--"]).then(Number, () => Infinity)])));
  const dates = /* @__PURE__ */ new Map();
  await Promise.all(groups.flatMap(([decision, group]) => [...group].map(async (c) => {
    const time2 = times.get(c) ?? Infinity;
    const ancestors = await Promise.all([...group].filter((x) => x !== c && time2 !== Infinity && times.get(x) === time2).map((x) => run(root, ["merge-base", "--is-ancestor", x, c]).then(() => 1, () => 0)));
    dates.set(atCommit(decision, c), time2 + ancestors.reduce((a, b) => a + b, 0) / group.size);
  })));
  return dates;
}
var settledOf = (r) => r.findings.filter((f) => !f.decision || f.decision.state !== "dismissed" && !f.decision.choice && handedOver(r, f)).map((f) => ({ id: entryId(r, f), at: decidedAt(f) }));
function addEntries(l, entries, settled = [], dates = /* @__PURE__ */ new Map()) {
  const age = (e) => dates.get(atCommit(decisionKey(e), e.commit)) ?? Infinity;
  const place = (e) => JSON.stringify([e.commit ? 0 : 1, e.commit, e.line, e.file, e.title, e.summary, e.quote]);
  const older = (a, b) => age(a) === age(b) ? place(a) <= place(b) : age(a) < age(b);
  const have = new Map(l.entries.map((e) => [e.id, e]));
  const dropped = { ...l.dropped };
  const latest = /* @__PURE__ */ new Map();
  for (const x of settled) if (!latest.has(x.id) || time(x.at) > time(latest.get(x.id))) latest.set(x.id, x.at);
  let added = 0;
  for (const [id, at2] of latest) {
    const was = have.get(id);
    if (!dated(at2) || (was ? compareSaid({ at: at2 }, said(was)) < 0 : time(at2) <= time(dropped[id]))) continue;
    have.delete(id);
    dropped[id] = at2;
    added++;
  }
  for (const e of entries) {
    const was = have.get(e.id);
    if (was && unchanged(was, e)) {
      const [made, back] = [older(was, e) ? was : e, time(since(was)) >= time(since(e)) ? was : e];
      if (made === was && back === was) continue;
      const { undoneAt: _was, ...rest } = made;
      have.set(e.id, { ...rest, ...back.undoneAt ? { undoneAt: back.undoneAt } : {} });
      added++;
      continue;
    }
    if (was ? compareSaid(said(was), said(e)) >= 0 : e.id in dropped && compareSaid({ at: dropped[e.id] }, said(e)) > 0) continue;
    have.set(e.id, e);
    delete dropped[e.id];
    added++;
  }
  return { ledger: { ...l, entries: [...have.values()], ...l.dropped || Object.keys(dropped).length ? { dropped } : {} }, added };
}
var norm2 = (s) => s.replace(/\s+/g, " ").trim();
var sameSpot = (a, b) => !!a.quote && !!b.quote && a.file === b.file && norm2(a.quote) === norm2(b.quote) && Math.abs(a.line - b.line) <= NEAR;
var foldTitle = (s) => norm2(s.normalize("NFC")).toLowerCase();
function sameText(a, b) {
  if (!a || !b) return true;
  const [short, long] = [norm2(a), norm2(b)].sort((x, y) => x.length - y.length);
  return short === long || short.length >= 8 && long.includes(short);
}
function sameSymptom(e, f) {
  if (e.file !== f.file) return false;
  const mine = [e.title, e.summary ?? ""].filter(Boolean);
  const theirs = [f.title, f.shortTitle ?? ""].filter(Boolean);
  return theirs.some((x) => repeatsCard(x, mine)) || mine.some((x) => repeatsCard(x, theirs));
}
var isObj3 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var str = (v) => typeof v === "string" && v.trim() ? v : void 0;
var hasBasis = (v) => isObj3(v) && !!(str(v.quote) || str(v.ref));
var cut = (s, n) => s.length > n ? s.slice(0, n - 1).replace(/[\uD800-\uDBFF]$/, "") + "\u2026" : s;
var clip = (s, n = SUMMARY_MAX) => cut(s.replace(/\s+/g, " ").trim(), n);
var SELF_REVIEW_SCALE = [
  { id: "red", label: "\u{1F534}", rank: 0, tone: "critical" },
  { id: "yellow", label: "\u{1F7E1}", rank: 1, tone: "caution" },
  { id: "green", label: "\u{1F7E2}", rank: 2, tone: "minor" },
  { id: "none", label: "\u2014", rank: 3, tone: "neutral" }
];
var CODE_REVIEW_SCALE = [
  { id: "important", label: "important", rank: 0, tone: "critical" },
  { id: "nit", label: "nit", rank: 1, tone: "minor", batch: true },
  { id: "pre_existing", label: "pre-existing", rank: 2, tone: "info", batch: true }
];
var SELF_REVIEW_SCHEMA = "self-review-report/1";
function detectImport(data) {
  if (isObj3(data) && data.schema === SELF_REVIEW_SCHEMA) return "self-review";
  const list = Array.isArray(data) ? data : isObj3(data) ? data.findings : void 0;
  if (Array.isArray(list) && list.every((f) => isObj3(f) && typeof f.file === "string" && typeof f.summary === "string")) return "code-review";
  return void 0;
}
function importReview(data) {
  const source = detectImport(data);
  if (source === "self-review") return { source, ...fromSelfReview(data) };
  if (source === "code-review") return { source, ...fromCodeReview(data) };
  throw new Error("not a self-review 10_report.json (schema self-review-report/1) nor a list of code-review findings ({ file, line, summary, failure_scenario, severity, verdict })");
}
var SECTION_KIND = { fix: "defect", decide: "decide", note: "improvement" };
function fromSelfReview(r) {
  const skipped = [];
  const findings = [];
  if (!Array.isArray(r.items)) skipped.push("items: not a list");
  for (const it of Array.isArray(r.items) ? r.items : []) {
    if (!isObj3(it)) {
      skipped.push("an item that is not an object");
      continue;
    }
    const n = it.n;
    const locations = (Array.isArray(it.locations) ? it.locations.filter(isObj3) : []).filter((l) => typeof l.path === "string" && Number.isInteger(l.line));
    const loc = locations[0];
    const title = str(it.title);
    if (!loc || !title) {
      skipped.push(`item ${String(n)}: no location in the code${title ? ` ("${clip(title, 40)}")` : ""}`);
      continue;
    }
    const section = String(it.section);
    const sev = typeof it.severity === "string" ? it.severity : "none";
    const options = (Array.isArray(it.options) ? it.options : []).filter(str);
    const kind = (section === "decide" && options.length < 2 ? void 0 : SECTION_KIND[section]) ?? (sev === "red" || sev === "yellow" ? "defect" : "improvement");
    const fix = isObj3(it.fix) ? it.fix : {};
    const ag = isObj3(it.agreement) ? it.agreement : {};
    const agreedBy = [ag.codex === true ? "codex" : "", ag.claudeCode === true ? "claude-code" : ""].filter(Boolean);
    findings.push({
      // The report's numbers never repeat on a target, so they are stable ids across re-reviews.
      id: `n${String(n)}`,
      file: loc.path,
      line: loc.line,
      // A range end as given (null too): review_create tries the next place on a bad one, and drops the end only when none fits.
      locations: locations.map((l) => ({ path: l.path, line: l.line, ...l.endLine !== void 0 ? { endLine: l.endLine } : {} })),
      severity: sev,
      kind,
      title,
      summary: clip(title),
      ...hasBasis(it.basis) ? { basis: it.basis } : {},
      ...str(it.background) ? { background: it.background } : {},
      message: str(it.what) ?? title,
      ...str(it.consequence) ? { consequence: it.consequence } : {},
      ...str(fix.text) ? { suggestion: fix.text } : {},
      ...str(it.commentDraft) ? { commentDraft: it.commentDraft } : {},
      ...Array.isArray(fix.edits) && fix.edits.length ? { edits: fix.edits } : {},
      ...options.length ? { options } : {},
      confidence: it.isVerified === false ? "plausible" : "confirmed",
      ...agreedBy.length ? { agreedBy } : {}
    });
  }
  const ild = isObj3(r.ildukm) ? r.ildukm : void 0;
  return {
    input: {
      // Cut to review_create's limits (title 200, summary 2000, verdict 300): one long text must not lose the report.
      title: cut(`self-review \u2014 ${str(r.target) ?? "report"}`, 200),
      ...str(r.summary) ? { summary: cut(r.summary, 2e3) } : {},
      ...ild && str(ild.verdict) ? { verdict: cut(`${ild.verdict}${str(ild.reason) ? ` \u2014 ${ild.reason}` : ""}`, 300) } : {},
      ...str(r.base) && str(r.head) ? { repo: { base: r.base, head: r.head } } : {},
      scale: SELF_REVIEW_SCALE,
      findings
    },
    skipped
  };
}
function fromCodeReview(data) {
  const list = (Array.isArray(data) ? data : data.findings).filter(isObj3);
  const skipped = [];
  const findings = [];
  list.forEach((f, i) => {
    const summary = str(f.summary);
    if (!summary || !Number.isInteger(f.line)) return void skipped.push(`finding ${i + 1}: no line`);
    const scenario = str(f.failure_scenario);
    const sev = f.severity === "important" || f.severity === "nit" || f.severity === "pre_existing" ? f.severity : "important";
    findings.push({
      id: `cc${i + 1}`,
      file: f.file,
      line: f.line,
      locations: [{ path: f.file, line: f.line }],
      severity: sev,
      kind: sev === "pre_existing" ? "pre-existing" : "defect",
      title: summary,
      summary: clip(str(f.short_summary) ?? summary),
      message: scenario ?? summary,
      ...str(f.commentDraft) ? { commentDraft: f.commentDraft } : {},
      ...hasBasis(f.basis) ? { basis: f.basis } : scenario ? { basis: { kind: "scenario", quote: scenario } } : {},
      ...f.verdict === "CONFIRMED" ? { confidence: "confirmed" } : f.verdict === "PLAUSIBLE" ? { confidence: "plausible" } : {},
      ...str(f.category) ? { category: f.category } : {}
    });
  });
  return { input: { title: "Claude Code code-review", scale: CODE_REVIEW_SCALE, findings }, skipped };
}

// mcp/tools.ts
import { homedir as homedir2 } from "node:os";
import { fileURLToPath } from "node:url";
var ToolError = class extends Error {
  name = "ToolError";
};
var fail = (message) => {
  throw new ToolError(message);
};
var isObj4 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var MAX_TEXT = 1e4;
function text(args, key, { optional = false, max = MAX_TEXT } = {}) {
  const v = args[key];
  if (v === void 0 && optional) return void 0;
  if (typeof v !== "string" || !v.trim()) return fail(`${key}: expected a non-empty string`);
  if (v.length > max) return fail(`${key}: longer than ${max} characters`);
  return v;
}
async function workspaceRoot(args, ctx) {
  const ws = args.workspace ?? ctx.cwd;
  if (typeof ws !== "string" || !isAbsolute2(ws)) fail("workspace: expected an absolute path");
  const root = await realpath2(ws).catch(() => fail(`workspace: ${ws} does not exist`));
  if (!(await stat3(root)).isDirectory()) fail("workspace: not a directory");
  return root;
}
async function reviewsDir(args, ctx, create) {
  const root = await workspaceRoot(args, ctx);
  const dir = create ? await realReviewsDir(root).catch((e) => fail(e.message)) : reviewsDirOf(root);
  const real = await realpath2(dir).catch(() => fail(`no reviews in ${root} (.orca/reviews is missing)`));
  if (real !== dir) fail(".orca/reviews must be a real folder inside the workspace, not a link");
  await excludeReviews(root);
  return { root, dir };
}
async function realReview(root, p) {
  const st = await lstat4(p).catch(() => fail(`path: ${p} does not exist`));
  if (st.isSymbolicLink() || !st.isFile()) fail("the review must be a regular file, not a link");
  const real = await realpath2(p);
  return real.startsWith(root + sep2) ? real : fail(`path: must be a ${EXT} file inside the workspace ${root}`);
}
async function locate(args, ctx) {
  const at2 = await locateFile(args, ctx);
  const check = (r) => {
    if (args.review !== void 0 && r.id !== args.review && promptReview(r) !== args.review) fail(`review: ${at2.file} now holds another review (${r.id}) than the one you were handed (${String(args.review)}). Do nothing with it; tell the person, and wait for a new prompt`);
    return r;
  };
  const review = check(await load(at2.file));
  return {
    ...at2,
    review,
    update: (change, read) => updateReview(at2.file, (r) => change(check(r)), read ?? { review })
  };
}
async function locateFile(args, ctx) {
  let id = args.id;
  if (args.path !== void 0) {
    if (typeof args.path !== "string" || !isAbsolute2(args.path) || !args.path.endsWith(EXT)) fail(`path: expected an absolute ${EXT} path`);
    const p = args.path;
    const fromPath = basename3(p).slice(0, -EXT.length);
    if (id !== void 0 && id !== fromPath) fail("id and path name different reviews");
    const root2 = await workspaceRoot(args, ctx);
    if (![root2, resolve2(String(args.workspace ?? ctx.cwd))].some((r) => resolve2(p).startsWith(r + sep2))) fail(`path: must be a ${EXT} file inside the workspace ${root2}`);
    return { root: root2, file: await realReview(root2, p), id: fromPath };
  }
  if (typeof id !== "string" || !ASK_ID_RE.test(id)) fail('id: letters, digits, "-" and "_" only (max 80)');
  const { root, dir } = await reviewsDir(args, ctx, false);
  const file = join4(dir, `${id}${EXT}`);
  const st = await lstat4(file).catch(() => fail(`review ${id} not found in ${dir}`));
  if (st.isSymbolicLink() || !st.isFile()) fail("the review must be a regular file, not a link");
  return { root, file, id };
}
var bytes = (text2) => new TextEncoder().encode(text2).length;
var readRaw = async (file) => {
  const raw = await readFile3(file, "utf8");
  return bytes(raw) > MAX_REVIEW_BYTES ? fail("review file is too large") : raw;
};
var parsed = (raw) => {
  const p = parseReview(raw);
  return p.ok ? p.review : fail(`review file is invalid:
${p.errors.join("\n")}`);
};
var load = async (file) => parsed(await readRaw(file));
async function save(file, review, exclusive = false) {
  const text2 = serializeReview(review);
  const check = parseReview(text2);
  if (!check.ok) fail(`refusing to write an invalid review:
${check.errors.join("\n")}`);
  if (bytes(text2) > MAX_REVIEW_BYTES) fail("review is too large to write (8 MiB at most)");
  if (exclusive) {
    await writeFile2(file, text2, { flag: "wx" }).catch(async (e) => {
      if (e.code === "EEXIST") return fail(`${basename3(file)} already exists`);
      if (e.syscall !== "open") await rm2(file, { force: true }).catch(() => void 0);
      fail(`${basename3(file)} could not be written: ${e.message}`);
    });
    return;
  }
  await writeAtomic(file, text2);
}
var pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== void 0).map((k) => [k, o[k]]));
var linesIn = (text2, from) => {
  const ls = text2.split("\n");
  return { at: (n) => ls[n - 1], from };
};
async function linesOf(top, repo, files, path, side) {
  const whole = (text2, from) => {
    const ls = linesIn(text2, from);
    return { at: (n) => shown.get(n) ?? ls.at(n), from };
  };
  const f = files.find((x) => x.path === path);
  const shown = /* @__PURE__ */ new Map();
  for (const l of f?.hunks?.flatMap((h) => h.lines) ?? []) {
    const n = side === "head" ? l.newNo : l.oldNo;
    if (n) shown.set(n, l.text);
  }
  if (f?.content?.[side] !== void 0) return whole(f.content[side], `${path} (content.${side})`);
  if (repo) {
    const head = repo.headSha ?? repo.head;
    const ref = side === "head" ? head : `${repo.mergeBase ?? repo.base}...${head}`;
    const at2 = side === "base" ? f?.previousPath ?? path : path;
    const text2 = await gitShow(top, ref, at2).catch(() => void 0);
    if (text2 !== void 0) return whole(text2, `${at2} at ${side === "head" ? repo.head : `${repo.base}...${repo.head}`}`);
    if (side === "head" && isRepoPath(path)) {
      const wt = await readFile3(join4(top, path), "utf8").catch(() => void 0);
      if (wt !== void 0) return whole(wt, `${path} (working tree)`);
    }
  }
  return f?.hunks ? { at: (n) => shown.get(n), from: `${path} (diff lines only)` } : void 0;
}
var squash = (s) => s.replace(/\s+/g, " ").trim();
function findQuote(lines2, line, quote, endLine) {
  const want = quote.trim().split("\n").map(squash);
  if (!want[0]) return void 0;
  const hit = (at2) => want.every((q, i) => {
    const got = squash(lines2.at(at2 + i) ?? "");
    return q.length < 8 ? got === q : got.includes(q);
  });
  if (endLine !== void 0) {
    for (let at2 = line; at2 <= endLine - want.length + 1 && lines2.at(at2) !== void 0; at2++) if (hit(at2)) return at2;
    return void 0;
  }
  for (let d = 0; d <= QUOTE_SEARCH; d++) for (const at2 of d ? [line - d, line + d] : [line]) if (at2 >= 1 && hit(at2)) return at2;
  return void 0;
}
var showLine = (lines2, n) => JSON.stringify((lines2.at(n) ?? "(no such line)").trim().slice(0, 120));
var FINDING_KEYS = ["id", "file", "line", "endLine", "severity", "title", "shortTitle", "groupId", "message", "suggestion", "commentDraft", "background", "consequence", "kind", "basis", "reach", "quote", "edits", "options", "confidence", "agreedBy"];
function decodePath(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return "";
  }
}
var newReviewId = () => `review-${(/* @__PURE__ */ new Date()).toISOString().replace(/[^0-9]/g, "").slice(0, 14)}-${randomUUID2().slice(0, 6)}`;
async function pinnedAt(root, repo, commit, warn) {
  const [base, head] = [repo.base, repo.head].map((ref) => commit ? ref.replace(/^HEAD(?=$|[~^])/, commit) : ref);
  const headSha = (await run(root, ["rev-parse", "--verify", "--quiet", `${head}^{commit}`], [0, 1]).catch(warn) ?? "").trim();
  const mergeBase = headSha && (await run(root, ["merge-base", base, headSha], [0, 1]).catch(warn) ?? "").trim();
  return { workspacePath: root, ...repo, ...headSha ? { headSha } : {}, ...mergeBase ? { mergeBase } : {} };
}
async function createReview(args, ctx, opts = { strict: true }) {
  const target = args.into === void 0 ? void 0 : await locate({ path: args.into, ...pick(args, ["workspace", "review"]) }, ctx);
  const into = target?.review;
  if (into && into.status !== "open") fail(`into: the review is ${into.status}, no longer open for findings`);
  const skill = args.skill === void 0 ? void 0 : text(args, "skill", { max: 120 });
  const title = into ? into.title : text(args, "title", { max: 200 });
  const summary = text(args, "summary", { optional: true, max: 2e3 });
  const head = {};
  for (const k of ["whatItDoes", "verdict", "notChecked"]) {
    const v = text(args, k, { optional: true, max: k === "whatItDoes" ? 1e3 : 300 });
    if (v) head[k] = v;
  }
  const id = into ? into.id ?? target.id : args.id ?? newReviewId();
  if (!into && (typeof id !== "string" || !ASK_ID_RE.test(id))) fail('id: letters, digits, "-" and "_" only (max 80)');
  if (args.previous !== void 0 && (typeof args.previous !== "string" || !REVIEW_ID_RE.test(args.previous))) fail("previous: the earlier review's id");
  if (!Array.isArray(args.findings) || args.findings.length > 500) fail("findings: expected an array of at most 500");
  let repo = into?.repo && { ...into.repo, headSha: readHead(into.repo) };
  if (!into && args.repo !== void 0) {
    if (!isObj4(args.repo) || !isSafeRef(args.repo.base) || !isSafeRef(args.repo.head)) fail("repo: expected { base, head } git refs");
    repo = { base: args.repo.base, head: args.repo.head };
  }
  const { root, dir } = into ? { root: target.root, dir: dirname4(target.file) } : await reviewsDir(args, ctx, true);
  const warnings = [...(opts.skipped ?? []).map((s) => `skipped ${s}`)];
  const warnGit = (e) => {
    warnings.push(e.message);
    return void 0;
  };
  const at2 = into ? void 0 : await checkout(root).catch(warnGit);
  if (at2 && repo) repo = await pinnedAt(root, repo, at2.commit, warnGit);
  const branch = await (into ? onBranch(into) ? branchOf(root, into) : void 0 : at2 && branchOf(root, { repo }, at2))?.catch(warnGit);
  let files = into ? into.files : args.files;
  if (!into && !repo && Array.isArray(files))
    files = await Promise.all(files.map(async (f) => isObj4(f) && (f.status === "untracked" || f.status === "modified") && !f.hunks && !f.content && typeof f.path === "string" ? { ...f, ...pick((await gitWorkingDiff(root, f.path).catch((e) => f.status === "modified" ? { files: [] } : Promise.reject(e))).files[0] ?? (f.status === "untracked" ? fail(`files: ${f.path} is not an untracked file here`) : {}), ["hunks"]) } : f));
  const fromGit = files === void 0;
  if (files === void 0) {
    if (!repo) fail("files: give the diff, or repo { base, head } to read it from git");
    files = await gitDiff(root, repo.mergeBase ?? repo.base, repo.headSha ?? repo.head);
    if (files.length === 0) fail(`git diff ${repo.base}...${repo.head} is empty`);
  }
  const refs = repo ? [repo.headSha ?? repo.head, repo.mergeBase ?? repo.base] : ["HEAD"];
  const [top, prefix, named2] = await Promise.all([gitTop(root), gitPrefix(root), topPaths(root, refs)]);
  const texts = /* @__PURE__ */ new Map();
  const textsOf = (path) => texts.get(path) ?? texts.set(path, Promise.all([readFile3(join4(top, path), "utf8"), ...refs.map((ref) => gitShow(top, ref, path))].map((p) => p.catch(() => ""))).then((l) => l.filter(Boolean))).get(path);
  const fromTop = async (path, quotes) => {
    const at3 = await named2(path);
    if (at3 !== path || !prefix || path.startsWith(prefix) || !isRepoPath(path)) return at3;
    const holds = async (p) => (await textsOf(p)).some((text2) => quotes.some((q) => findQuote(linesIn(text2, p), q.line, q.quote) !== void 0));
    return !await holds(path) && await holds(prefix + path) ? prefix + path : at3;
  };
  const given = /* @__PURE__ */ new Map();
  const toTop = async (path) => given.get(path) ?? named2(path);
  if (!fromGit && !into && Array.isArray(files)) {
    const quoted2 = args.findings.filter(isObj4).filter((f) => Number.isInteger(f.line) && typeof f.quote === "string");
    for (const f of files) if (isObj4(f) && typeof f.path === "string") given.set(f.path, await fromTop(f.path, quoted2.filter((q) => q.file === f.path)));
    files = await Promise.all(files.map(async (f) => isObj4(f) && typeof f.path === "string" ? { ...f, path: await toTop(f.path), ...typeof f.previousPath === "string" ? { previousPath: await toTop(f.previousPath) } : {} } : f));
  }
  const shaped = parseReview(JSON.stringify({ version: 4, title, files, findings: [], ...repo ? { repo } : {} }));
  if (!shaped.ok) return fail(`invalid review:
${shaped.errors.join("\n")}`);
  const reviewFiles = shaped.review.files;
  let kept2 = repo;
  if (repo?.headSha && args.files !== void 0 && !into) {
    const real = await gitDiff(root, repo.mergeBase ?? repo.base, repo.headSha).catch(() => []);
    const { headSha, ...rest } = repo;
    if (!await isOwn(reviewFiles, { ...repo, headSha }, real, (ref, path) => sideText(gitShow(top, ref, path)).catch(() => void 0))) kept2 = { ...rest, readAt: headSha };
  }
  const deleted = new Set(reviewFiles.filter((f) => fileStatus(f) === "deleted").map((f) => f.path));
  const shown = new Map(reviewFiles.map((f) => [f.path, f.hunks ? new Set(f.hunks.flatMap((h) => h.lines.map((l) => (deleted.has(f.path) ? l.oldNo : l.newNo) ?? 0))) : void 0]));
  const pathOf = async (p, quotes = []) => given.get(p) ?? (shown.has(p) ? p : fromTop(p, quotes));
  const basisPath = async (path, quotes = []) => {
    if (!isRepoPath(path) || path.includes("://")) return;
    const at3 = await pathOf(path, quotes);
    if (shown.has(at3) || await stat3(join4(top, at3)).then((s) => s.isFile(), () => false) || /^(?:[^\s/]+\/)*[^\s/]+\.[\w-]+$/.test(at3)) return at3;
  };
  const errors = [];
  const dropped = [];
  const round = into ? void 0 : await previousRound(root, dir, id, { head: repo?.head, branch }, args, ctx, warnings).catch(warnGit);
  const earlier = round?.findings ?? [];
  const previous = round && (args.previous !== void 0 || args.previousPath !== void 0) ? round : void 0;
  if (branch === void 0 && (!into || onBranch(into))) warnings.push(`findings decided before could not be left out, and this review's decisions will not be kept for the next one: it does not say which branch it is of${repo ? ` (${repo.head} is on no local branch, or on several)` : ""}`);
  const ledger = branch === void 0 ? emptyLedger("") : await ledgerOf(root, branch, args.previousWorkspace, ctx).catch((e) => {
    warnings.push(`some findings decided before may not be left out: ${e.message}`);
    return emptyLedger(branch ?? "");
  });
  if (ledger.unread) warnings.push(...ledger.unread.map((m) => `some findings decided before may not be left out: ${m}`));
  const reviewed = repo && (commitOf({ repo }) ?? repo.head);
  const asked = fromGit || reviewed && reviewed !== await gitHead(root) ? [reviewed] : [.../* @__PURE__ */ new Set([reviewed, void 0])];
  const heads = await Promise.all(asked.map(async (h) => h === void 0 || !isSafeRef(h) ? h : (await run(root, ["rev-parse", "--verify", "--quiet", `${h}^{commit}`]).catch(() => "")).trim() || h));
  const tree = heads.includes(void 0) ? await gitSnapshot(root).catch(() => void 0) : void 0;
  const diffs = /* @__PURE__ */ new Map();
  const read = /* @__PURE__ */ new Map();
  const linesAt = (path, side) => read.get(`${side}:${path}`) ?? read.set(`${side}:${path}`, linesOf(top, repo, reviewFiles, path, side)).get(`${side}:${path}`);
  let githubRepo;
  const githubRepoOf = () => githubRepo ??= (async () => {
    if (into?.github) return `${into.github.owner}/${into.github.repo}`.toLowerCase();
    const out = await run(top, ["remote", "-v"]).catch(() => "");
    const fetch = new Map(out.split("\n").map((line) => line.split(/\s+/)).filter((r) => r[2] === "(fetch)").map(([name, url]) => [name, url]));
    const baseRemote = /^(?:refs\/remotes\/)?([^/]+)\//.exec(repo?.base ?? "")?.[1];
    return repoOfRemote(fetch.get(baseRemote ?? "") ?? fetch.get("origin") ?? (fetch.size === 1 ? [...fetch.values()][0] : "") ?? "");
  })();
  const guides = /* @__PURE__ */ new Map();
  const guideText = (path) => guides.get(path) ?? guides.set(path, readFile3(join4(top, path), "utf8").catch(() => void 0)).get(path);
  const items = [];
  for (const [i, raw] of args.findings.entries()) {
    if (!isObj4(raw)) {
      items.push({ raw, f: {}, at: "" });
      continue;
    }
    const f = { ...raw };
    const at3 = `findings[${i}]${typeof f.id === "string" ? ` (${f.id})` : ""}`;
    const bad = (m) => void errors.push(`${at3}.${m}`);
    if (f.summary !== void 0 || f.shortTitle !== void 0) f.shortTitle = f.summary ?? f.shortTitle;
    if (f.shortTitle !== void 0 && (typeof f.shortTitle !== "string" || f.shortTitle.length > SUMMARY_MAX)) bad(`summary: at most ${SUMMARY_MAX} characters (it is the list row and the cursor label); it has ${String(f.shortTitle).length}`);
    if (f.kind === "decide" && (!Array.isArray(f.options) || f.options.length < 2)) bad("options: a decide finding needs at least 2 options for the person to pick from");
    if (opts.strict) {
      if (typeof f.shortTitle !== "string" || !f.shortTitle.trim()) bad(`summary: required, at most ${SUMMARY_MAX} characters, in the user's language (the list row and the cursor label)`);
      if (typeof f.suggestion !== "string" || !f.suggestion.trim()) bad("suggestion: required (\uC218\uC815 \uBC29\uBC95): what to change and how");
      if (!REACHES.includes(f.reach)) bad("reach: required, observed (it happened), reachable (a real path leads there) or hypothetical (it only could)");
      if (typeof f.quote !== "string" || !f.quote.trim()) bad("quote: required, the flagged line copied verbatim from the file");
    }
    if (!opts.strict && Array.isArray(f.locations)) {
      const places = await Promise.all(f.locations.filter(isObj4).map(async (l) => ({ ...l, path: typeof l.path === "string" ? await pathOf(l.path) : void 0 })));
      delete f.locations;
      const fits2 = (l, endLine) => isPlace(shown, l.path, l.line, f.kind === "pre-existing", endLine);
      const whole = places.find((l) => fits2(l, l.endLine));
      const hit = whole ?? places.map(({ endLine: _e, ...l }) => l).find((l) => fits2(l));
      if (!hit) {
        dropped.push({ id: String(f.id), why: `no place it names is a line the diff shows (${places.map((l) => `${String(l.path)}:${String(l.line)}`).join(", ")})` });
        continue;
      }
      Object.assign(f, { file: hit.path, line: hit.line }, hit.endLine !== void 0 ? { endLine: hit.endLine } : {});
    }
    const asGiven = f.file;
    if (typeof f.file === "string") f.file = await pathOf(f.file, Number.isInteger(f.line) && typeof f.quote === "string" ? [{ line: f.line, quote: f.quote }] : []);
    if (isObj4(f.explain) && Array.isArray(f.explain.steps)) f.explain = { ...f.explain, steps: await stepsFromTop(f.explain.steps, async (p) => p === asGiven ? f.file : toTop(p)) };
    const file2 = typeof f.file === "string" ? f.file : void 0;
    const line = Number.isInteger(f.line) ? f.line : void 0;
    if (file2 && line && typeof f.quote === "string" && f.quote.trim()) {
      const side = deleted.has(file2) ? "base" : "head";
      const lines3 = await linesAt(file2, side);
      const found = lines3 && findQuote(lines3, line, f.quote);
      if (!lines3) bad(`quote: cannot read ${file2} to check it; give files[].content.${side} or repo`);
      else if (found === void 0) bad(`quote: ${JSON.stringify(f.quote.trim().slice(0, 120))} is not at ${file2}:${line} (that line is ${showLine(lines3, line)}) nor within ${QUOTE_SEARCH} lines (${lines3.from}). Copy the flagged line verbatim and give its line number.`);
      else if (found !== line) {
        f.line = found;
        if (Number.isInteger(f.endLine)) f.endLine = f.endLine + found - line;
        warnings.push(`${at3}: line ${line} corrected to ${found}, where the quote is`);
      }
    }
    if (opts.strict || f.basis !== void 0) {
      const basis = isObj4(f.basis) ? f.basis : {};
      const rawRef = typeof basis.ref === "string" ? basis.ref : "";
      const ref = rawRef.trim();
      const quote = typeof basis.quote === "string" ? basis.quote.trim() : "";
      const knownKind = BASIS_KINDS.includes(basis.kind);
      const kind = knownKind ? basis.kind : "requirement";
      const blob = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([a-f0-9]{7,40})\/([^?#]+)#L(\d+)(?:-L(\d+))?$/i.exec(ref);
      const blobPlace = blob && placeRef(`${decodePath(blob[3])}:${blob[4]}${blob[5] ? `-${blob[5]}` : ""}`);
      const place = placeRef(rawRef) ?? placeRef(ref);
      const candidate = place?.path ?? /^(.+):-?\d+(?:-\S*)?$/.exec(ref)?.[1];
      const gpath = candidate && await basisPath(candidate, place && quote ? [{ line: place.line, quote }] : []);
      if (opts.strict ? !knownKind || !quote : !quote && !ref) bad("basis: required; give { kind: rule|requirement|scenario, quote: non-empty text, ref? }; ref accepts path:line[-end], a GitHub blob URL, a file path, or a text citation");
      else if (blob && blobPlace && await githubRepoOf() === blob[1].toLowerCase()) {
        const { path, line: line2, endLine } = blobPlace;
        f.basis = { kind, quote: quote || ref, ref: `${path}:${line2}${endLine === void 0 ? "" : `-${endLine}`}`, sha: blob[2] };
      } else if (place && gpath) {
        let line2 = place.line;
        if (opts.strict && kind === "rule") {
          const gtext = await guideText(gpath);
          const gl = gtext === void 0 ? void 0 : linesIn(gtext, gpath);
          const found = gl && findQuote(gl, line2, quote, place.endLine);
          if (!gl) bad(`basis.ref: ${gpath} is not a file in the workspace; use path:line[-end], a GitHub blob URL, a file path, or a text citation`);
          else if (place.endLine !== void 0 && gl.at(place.endLine) === void 0) bad(`basis.ref: ${ref} ends past the file; cite lines in ${gpath}`);
          else if (found === void 0) bad(`basis.quote: not found at ${ref} (that line is ${showLine(gl, line2)})${place.endLine === void 0 ? ` nor within ${QUOTE_SEARCH} lines` : ""}. Quote the rule verbatim from the guide.`);
          else if (place.endLine === void 0) line2 = found;
        }
        f.basis = { kind, quote: quote || ref, ref: `${gpath}:${line2}${place.endLine === void 0 ? "" : `-${place.endLine}`}` };
      } else if (!place && gpath && opts.strict && kind === "rule") {
        bad("basis.ref: use positive, ordered lines in path:line[-end], a GitHub blob URL, a file path, or a text citation");
      } else {
        const file3 = ref && (await basisPath(rawRef) ?? (rawRef === ref ? void 0 : await basisPath(ref)));
        f.basis = { kind, quote: quote || ref, ...ref ? { ref: file3 || ref } : {}, ...file3 ? { file: true } : place ? { file: false } : {} };
      }
    }
    if (Array.isArray(f.edits)) {
      const kept3 = [];
      for (const [j, raw2] of f.edits.entries()) {
        const e = isObj4(raw2) && typeof raw2.path === "string" ? { ...raw2, path: await pathOf(raw2.path, Number.isInteger(raw2.line) && typeof raw2.before === "string" ? [{ line: raw2.line, quote: raw2.before }] : []) } : raw2;
        if (!isObj4(e) || typeof e.path !== "string" || !Number.isInteger(e.line) || typeof e.before !== "string" || typeof e.after !== "string") {
          warnings.push(`${at3}.edits[${j}]: expected { path, line, before, after }; dropped`);
          continue;
        }
        const lines3 = await linesAt(e.path, "head");
        const held = (before) => !!lines3 && before.split("\n").every((b, k) => (lines3.at(e.line + k) ?? "\0").trimEnd() === b.trimEnd());
        const trim2 = held(e.before) ? (s) => s : (s) => s.replace(/\r?\n$/, "");
        if (held(trim2(e.before))) kept3.push({ path: e.path, line: e.line, before: trim2(e.before), after: trim2(e.after) });
        else warnings.push(`${at3}.edits[${j}]: before does not match ${e.path}:${String(e.line)}${lines3 ? ` (that line is ${showLine(lines3, e.line)})` : ""}; edit dropped`);
      }
      f.edits = kept3.length ? kept3 : void 0;
    }
    if (typeof f.title === "string" && typeof f.message === "string" && typeof f.id === "string")
      warnings.push(...softWarnings({ id: f.id, title: f.title, message: f.message, ...typeof f.background === "string" ? { background: f.background } : {}, ...typeof f.consequence === "string" ? { consequence: f.consequence } : {}, ...typeof f.category === "string" ? { category: f.category } : {} }));
    const lines2 = file2 ? shown.get(file2) : void 0;
    if (!opts.strict && f.kind !== "pre-existing" && file2 && Number.isInteger(f.line) && (!shown.has(file2) || lines2 && !lines2.has(f.line))) {
      dropped.push({ id: String(f.id), why: `${file2}:${String(f.line)} is not a line the diff shows` });
      continue;
    }
    const probe = file2 && typeof f.title === "string" ? { file: file2, line: f.line, title: f.title, ...typeof f.shortTitle === "string" ? { shortTitle: f.shortTitle } : {}, ...typeof f.quote === "string" ? { quote: f.quote } : {} } : void 0;
    items.push({ f, at: at3, ...probe ? { probe } : {} });
  }
  if (errors.length) fail(`fix these findings and call again (nothing was written):
${errors.join("\n")}`);
  const treeOf = (snap2) => run(root, ["rev-parse", `${snap2}^{tree}`]).then((x) => x.trim(), () => snap2);
  const live = heads.includes(void 0);
  let snap = tree;
  let decided = [];
  const diffWarnings = /* @__PURE__ */ new Set();
  const showAll = () => decided = decided.map((d) => d?.match === "same" ? { ...d, match: "similar" } : d);
  for (let tries = 0; ; tries++) {
    decided = [];
    for (let i = 0; i < items.length; i += 8) decided.push(...await Promise.all(items.slice(i, i + 8).map(({ probe }) => probe && decidedBefore(root, ledger, probe, heads, diffs, snap, diffWarnings))));
    if (!live) break;
    const now = snap && await gitSnapshot(root).catch(() => void 0);
    if (!snap || !now || tries === 2) {
      if (!snap || !now || await treeOf(now) !== await treeOf(snap)) showAll();
      break;
    }
    if (await treeOf(now) === await treeOf(snap)) break;
    snap = now;
  }
  warnings.push(...diffWarnings);
  const taken = /* @__PURE__ */ new Set();
  const reserved = new Set(earlier.map((x) => x.id));
  const used = (id2) => taken.has(id2) || reserved.has(id2);
  const linked = /* @__PURE__ */ new Set();
  items.forEach(({ f, at: at3, probe }, k) => {
    const before = decided[k];
    if (!probe || before?.match === "same") return;
    const e = before?.entry;
    if (e) f.revisit = { state: e.state, ...e.reason ? { reason: e.reason } : {}, ...e.text ? { text: e.text } : {}, ...e.choice ? { choice: e.choice } : {}, commit: e.commit, at: e.at, ...before.match === "similar" ? { similar: e.title } : {} };
    const same2 = before?.match !== "changed" && (earlier.find((x) => sameSymptom({ file: x.file, title: x.title, summary: x.shortTitle }, probe)) ?? earlier.find((x) => sameSpot(x, probe)));
    const to = before?.match === "changed" ? e.findingId : same2 ? same2.id : void 0;
    if (to === void 0 || taken.has(to)) return;
    if (same2 && to !== f.id) warnings.push(`${at3}: id ${String(f.id)} \u2192 ${to}, the same finding in the previous review`);
    f.id = to;
    taken.add(to);
    linked.add(k);
  });
  const findings = [];
  items.forEach(({ raw, f, at: at3 }, k) => {
    if (raw !== void 0) return void findings.push(raw);
    const e = decided[k]?.entry;
    if (e && decided[k].match === "same")
      return void dropped.push({ id: String(f.id), why: `decided before (${e.state === "chosen" ? `chose "${e.choice}"` : `dismissed${e.reason ? ` as ${e.reason}` : ""}`}${e.text ? `: ${e.text}` : ""}) at ${e.commit.slice(0, 7)}; ledger ${e.id}` });
    if (!linked.has(k) && typeof f.id === "string" && used(f.id)) {
      const id2 = freeId(f.id, used);
      warnings.push(`${at3}: id ${f.id} \u2192 ${id2}, another finding (in this call or the previous review) has ${f.id}`);
      f.id = id2;
    }
    if (!linked.has(k) && typeof f.id === "string") taken.add(f.id);
    findings.push({ ...pick(f, FINDING_KEYS), ...skill ? { skill } : {}, thread: [], ...isObj4(f.revisit) ? { revisit: f.revisit } : {}, ...isObj4(f.explain) ? { explain: { steps: f.explain.steps ?? [], requests: [] } } : {} });
  });
  if (into) return appendFindings(target, findings, { warnings, dropped }, into);
  const sid = process.env.CLAUDE_CODE_SESSION_ID;
  const createdBy = isObj4(args.createdBy) ? pick(args.createdBy, ["agent", "sessionId"]) : sid ? { agent: "claude", sessionId: sid } : void 0;
  const usage = args.usage === void 0 ? void 0 : agentUsageOf(args.usage);
  if (typeof usage === "string") fail(usage);
  const doc = { version: 4, id, ...previous?.id ?? args.previous ? { previous: previous?.id ?? args.previous } : {}, ...branch !== void 0 ? { branch } : {}, title, ...summary ? { summary } : {}, ...head, status: "open", ...createdBy ? { createdBy } : {}, ...usage ? { agentUsage: { review: usage } } : {}, ...args.scale !== void 0 ? { scale: args.scale } : {}, ...kept2 ? { repo: kept2 } : {}, files, findings, notes: [] };
  const parsed2 = parseReview(JSON.stringify(doc));
  if (!parsed2.ok) return fail(`invalid review:
${parsed2.errors.join("\n")}`);
  const file = join4(dir, `${id}${EXT}`);
  await save(file, parsed2.review, true);
  const revisits = parsed2.review.findings.filter((f) => f.revisit).map((f) => f.id);
  return { id, path: file, files: parsed2.review.files.length, findings: parsed2.review.findings.length, ...warnings.length ? { warnings } : {}, ...dropped.length ? { dropped } : {}, ...revisits.length ? { revisits } : {}, ledger: { ...branch !== void 0 ? { branch } : {}, entries: ledger.entries.length } };
}
var reviewCreate = (args, ctx) => createReview(args, ctx);
async function appendFindings({ file, update }, batch, extra, checked) {
  let findings = [];
  let skipped = [];
  let renamed = [];
  const next = await update((r) => {
    if (r.status !== "open") return `into: the review is ${r.status}, no longer open for findings`;
    if (JSON.stringify([r.files, r.repo]) !== JSON.stringify([checked.files, checked.repo])) return "into: the review's diff changed while these findings were checked; call again to check them against the new diff";
    if (r.branch !== checked.branch) return `into: the review is of ${r.branch ?? "no named branch"} now, not of ${checked.branch ?? "no named branch"} as when these findings were checked; read it and call again`;
    findings = batch.map((f) => ({ ...f }));
    skipped = [];
    renamed = [];
    const norm3 = (v) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const same2 = (a, b) => a.file === b.file && a.line === b.line && (a.endLine ?? a.line) === (b.endLine ?? b.line) && norm3(a.title) === norm3(b.title) && norm3(a.message) === norm3(b.message);
    const seen = [...r.findings];
    findings = findings.filter((f) => {
      const hit = seen.find((x) => same2(f, x));
      if (hit) skipped.push({ id: String(f.id), same: String(hit.id) });
      else seen.push(f);
      return !hit;
    });
    const ids = new Set(r.findings.map((f) => f.id));
    for (const f of findings) {
      const want = String(f.id);
      const id = freeId(want, (x) => ids.has(x));
      if (id !== want) renamed.push(`id ${want} \u2192 ${id}: the review already has ${want}`);
      ids.add(id);
      f.id = id;
    }
    const parsed2 = parseReview(JSON.stringify({ ...r, findings: [...r.findings, ...findings] }));
    return parsed2.ok ? parsed2.review : `invalid review:
${parsed2.errors.join("\n")}`;
  }, { review: checked });
  const warnings = [...extra.warnings, ...renamed];
  return { id: basename3(file).slice(0, -EXT.length), path: file, added: findings.map((f) => f.id), ...skipped.length ? { skipped, note: `${skipped.length} finding(s) were already in the review and were not added again` } : {}, findings: next.findings.length, ...warnings.length ? { warnings } : {}, ...extra.dropped.length ? { dropped: extra.dropped } : {} };
}
function movedOn({ review: was, findings = [], refuse }, now) {
  const name = (r) => JSON.stringify(r.id ?? r.title);
  if (was.id === now.id && was.branch && now.branch && was.branch !== now.branch)
    return refuse ?? `the review is of ${now.branch} now, not of ${was.branch} as when this call read it; nothing was written: read it again before you go on`;
  if (!sameReview(was, now))
    return refuse ?? `the file holds another review now (${name(now)}, not ${name(was)} as this call read it); nothing was written: read it again before you go on`;
  const lost = [...findings].flatMap((id) => {
    const [a, b] = [was, now].map((r) => r.findings.find((f) => f.id === id));
    return !a || !b ? [`${id} is gone`] : a.file !== b.file || a.title !== b.title ? [`${id} has another ${a.file !== b.file ? "file" : "title"} now (${JSON.stringify(a.file !== b.file ? b.file : b.title)})`] : [];
  });
  return lost.length ? refuse ?? `the review changed since this call read it: finding ${lost.join(", ")}; nothing was written: call review_get_decisions and send again what still holds` : void 0;
}
var writing = /* @__PURE__ */ new Map();
function updateReview(file, change, read, written) {
  const fresh = newReviewId();
  const run2 = async () => {
    for (let tries = 0; ; tries++) {
      const raw = await readRaw(file);
      const was = parsed(raw);
      const changed = (read && movedOn(read, was)) ?? await change(was);
      if (changed === void 0) return was;
      if (typeof changed === "string") return fail(changed);
      const name = basename3(file).slice(0, -EXT.length);
      const recorded = !changed.id && (was.status !== "open" || !!was.handoff);
      const id = changed.id ?? fresh;
      let ledgerFrom = changed.ledgerFrom;
      if (recorded && id !== name) {
        const marks = was.findings.map((f) => {
          return [f.id, [f.decision?.at, f.undoneAt, ...(f.undid ?? []).map((mark) => mark.split("|", 1)[0])].filter((mark) => !!mark)];
        });
        ledgerFrom = { name, marks: Object.fromEntries(marks) };
      }
      const next = { ...changed, id, ...ledgerFrom ? { ledgerFrom } : {} };
      if (tries < 5 && await readRaw(file) !== raw) continue;
      await save(file, next);
      written?.(raw, next);
      return next;
    }
  };
  const done = (writing.get(file) ?? Promise.resolve()).then(run2, run2);
  const tail = done.catch(() => void 0);
  writing.set(file, tail);
  void tail.then(() => writing.get(file) === tail && writing.delete(file));
  return done;
}
async function reviewSkillsReport(args, ctx) {
  const { file, update } = await locate(args, ctx);
  if (!isSession(args.session)) fail("session: the session string Verdict gave you");
  const list = skillsOf(args.skills);
  if (typeof list === "string") fail(`skills${list}`);
  const at2 = (/* @__PURE__ */ new Date()).toISOString();
  await update((r) => ({ ...r, skills: { session: args.session, at: at2, list } }));
  return { path: file, skills: list.length };
}
async function reviewSkillDone(args, ctx) {
  const { file, update } = await locate(args, ctx);
  const name = text(args, "name", { max: 120 });
  const status = args.status ?? "done";
  if (status !== "done" && status !== "failed") fail('status: expected "done" or "failed"');
  const reason = text(args, "reason", { optional: true });
  const run2 = text(args, "run", { optional: true, max: 20 });
  let next;
  let typed = false;
  const saved = await update((r) => {
    const active = runningSkill(r);
    const note = status === "failed" && active?.name === name && codeOf(active.note) === "skills.importFailed" ? active.note : reason;
    const out = finishSkill(r, name, status, note, run2, args);
    if (typeof out === "string") return out;
    next = out.next;
    typed = !!out.nextTyped;
    return out.review;
  });
  if (next && typed) return { next: { name: next, typed: true, instruction: `Verdict starts /${next} in this session itself. Stop here and do nothing more.` } };
  return next ? { next: { name: next, instruction: runSkillPrompt(file, next, promptReview(saved), typeof args.workspace === "string" ? args.workspace : void 0, saved.skillRun?.id) } } : { next: null, message: "No skill left to run (the rest were cancelled or all finished). Stop here." };
}
async function previousRound(root, dir, id, { head, branch }, { previous, previousPath, previousWorkspace, workspace }, ctx, warnings) {
  const read = async (file) => {
    const p = parseReview(await readFile3(file, "utf8").catch(() => ""));
    return p.ok ? { ...p.review, id: p.review.id ?? basename3(file).slice(0, -EXT.length) } : void 0;
  };
  const isPrevious = (r) => !!r && (previous === void 0 || r.id === previous);
  if (previousPath !== void 0) {
    const at2 = await locateFile({ path: previousPath, ...(previousWorkspace ?? workspace) !== void 0 ? { workspace: previousWorkspace ?? workspace } : {} }, ctx).catch((e) => void warnings.push(`previousPath: not read: ${e.message}`));
    const r = at2 && await read(at2.file);
    if (r && isPrevious(r)) return r;
  }
  const named2 = previous !== void 0 || previousPath !== void 0;
  const lost = `the earlier round ${String(previous ?? previousPath)} was not found, so this round's finding ids do not follow it`;
  const nowhere = head === void 0 || head === "HEAD" && (branch ?? "HEAD") === "HEAD";
  if (named2 ? previous === void 0 : nowhere) return void (named2 && warnings.push(lost));
  const names = (await readdir3(dir).catch(() => [])).filter((n) => n.endsWith(EXT) && n !== `${id}${EXT}`);
  const dated2 = await Promise.all(names.map(async (n) => ({ n, t: named2 && n === `${previous}${EXT}` ? Infinity : (await lstat4(join4(dir, n)).catch(() => void 0))?.mtimeMs ?? 0 })));
  for (const { n } of dated2.sort((a, b) => a.t < b.t ? 1 : a.t > b.t ? -1 : 0)) {
    const r = await realReview(root, join4(dir, n)).then(read, () => void 0);
    if (r && (named2 ? isPrevious(r) : r.repo?.head === head && await branchOf(root, r) === branch)) return r;
  }
  if (named2) warnings.push(`${lost}; pass previousPath, the absolute path of its file`);
  return void 0;
}
async function readReport(args, ctx) {
  const p = args.path;
  if (typeof p !== "string" || !isAbsolute2(p) || !p.endsWith(".json")) fail("path: expected the absolute path of a .json report (or pass data)");
  const root = await workspaceRoot(args, ctx);
  if (![root, resolve2(String(args.workspace ?? ctx.cwd))].some((r) => resolve2(p).startsWith(r + sep2))) fail(`path: must be inside the workspace ${root}`);
  const real = await realpath2(p).catch(() => fail(`path: ${p} does not exist`));
  if (!real.startsWith(root + sep2)) fail(`path: must be inside the workspace ${root}`);
  if ((await stat3(real)).size > MAX_REVIEW_BYTES) fail("report is too large");
  const text2 = await readFile3(real, "utf8");
  try {
    return { text: text2, data: JSON.parse(text2) };
  } catch (e) {
    return fail(`path: not JSON: ${e.message}`);
  }
}
async function reviewImport(args, ctx) {
  const data = args.data === void 0 ? (await readReport(args, ctx)).data : args.data;
  let imported;
  try {
    imported = importReview(data);
  } catch (e) {
    return fail(e.message);
  }
  const repo = args.repo ?? imported.input.repo;
  if (!repo && args.into === void 0) fail("repo: code-review findings carry no base/head; give repo { base, head } (the branch the review read)");
  const out = await createReview({ ...imported.input, ...pick(args, ["workspace", "id", "title", "whatItDoes", "verdict", "notChecked", "into", "review", "skill", "previous", "previousPath", "previousWorkspace"]), repo }, ctx, { strict: false, skipped: imported.skipped });
  return { source: imported.source, ...out };
}
async function ledgerOf(root, branch, previousWorkspace, ctx) {
  let wrong;
  const from = previousWorkspace === void 0 ? void 0 : await workspaceRoot({ workspace: previousWorkspace }, ctx).catch((e) => void (wrong = e.message));
  if (from && from !== root && !await sameRepository(from, root)) wrong = `${from} is not a checkout of the same repository`;
  const l = await syncedLedger(root, branch, wrong ? void 0 : from);
  return wrong ? { ...l, unread: [...l.unread ?? [], `previousWorkspace: ${wrong}`] } : l;
}
async function reviewGetLedger(args, ctx) {
  const root = await workspaceRoot(args, ctx);
  if (args.branch !== void 0 && !isSafeRef(args.branch)) fail("branch: expected a branch name");
  if (args.remarks === true) {
    const remotes = await run(root, ["remote", "-v"]).catch(() => "");
    const repos = [...remotes.matchAll(/^(?:origin|upstream)\t(\S+) \(fetch\)/gm)].flatMap(([, url]) => repoOfRemote(url)?.toLowerCase() ?? []);
    return { remarks: await ownRemarks(root, new Set(repos)).catch((e) => fail(e.message)) };
  }
  try {
    const at2 = args.branch === void 0 ? await checkout(root) : void 0;
    const branch = at2 ? at2.branch ?? "HEAD" : await ledgerBranch(root, args.branch);
    const l = await ledgerOf(root, branch, args.previousWorkspace, ctx).catch((e) => ({ ...emptyLedger(branch), unread: [e.message] }));
    return { branch, path: ledgerPath(root, branch), entries: l.entries, ...l.unread ? { warnings: l.unread } : {} };
  } catch (e) {
    return { entries: [], warnings: [e.message] };
  }
}
async function reviewGetDecisions(args, ctx) {
  const changeId = text(args, "changeId", { optional: true, max: 80 });
  if (changeId !== void 0) {
    const path = changeContextFile(homedir2(), changeId);
    if (!path) return fail("changeId: expected the ID Verdict provided");
    return { changeRequest: await readFile3(path, "utf8").catch(() => fail("Change request context is unavailable")) };
  }
  const { file, id, root, review: r } = await locate(args, ctx);
  const read = newestSent(r) ?? "0";
  const unrecorded = r.status === "open" ? void 0 : await recordDecisions(root, { ...r, id: r.id ?? id }).then(() => void 0, (e) => e.message);
  const decided = r.findings.map((f) => {
    if (f.decision && handedOver(r, f)) return { ...f, decision: { ...f.decision, submitted: true } };
    const { decision: _d, ...rest } = f;
    return rest;
  });
  const owed = new Set(unfixed(r).map((f) => f.id));
  return {
    id,
    path: file,
    status: r.status,
    read,
    ...unrecorded ? { warnings: [`the decisions were not added to the branch's ledger: ${unrecorded}`] } : {},
    progress: progress({ ...r, findings: decided }).text,
    // Decisions count only once the human finished (status submitted or later, decision.submitted true).
    findings: decided.map((f) => ({
      id: f.id,
      severity: f.severity,
      file: f.file,
      line: f.line,
      ...f.unconfirmed ? { unconfirmed: true } : {},
      title: f.title,
      ...f.kind ? { kind: f.kind } : {},
      state: findingState(f),
      ...f.decision ? { decision: f.decision } : {},
      ...f.options ? { options: f.options } : {},
      ...f.edits ? { edits: f.edits } : {},
      ...f.suggestion ? { suggestion: f.suggestion } : {},
      ...f.thread.length ? { thread: f.thread } : {},
      ...f.fix ? { fixed: f.fix.noChange ? `no change needed: ${f.fix.noChange}` : f.fix.commit ?? "uncommitted", ...owed.has(f.id) ? { fixVerdict: "reopened" } : f.fix.verdict === "ok" && f.decision && fixAnswers(f.fix, f.decision) ? { fixVerdict: "ok" } : {} } : {}
    })),
    pendingQuestions: decided.flatMap((f) => {
      const q = openQuestion(f);
      return q ? [{ findingId: f.id, question: q.text }] : [];
    }),
    // Every comment the person wrote that no agent entry follows yet. One box for questions and notes:
    // the agent decides which each one is.
    comments: r.findings.flatMap(
      (f) => f.thread.flatMap(
        (e, i) => e.from === "human" && !f.thread.slice(i + 1).some((x) => x.from === "agent") ? [{ findingId: f.id, entryId: e.id, text: e.text, at: e.at, handedOver: e.handoff !== false }] : []
      )
    ),
    notes: r.notes
  };
}
async function reviewAnswer(args, ctx) {
  const { update } = await locate(args, ctx);
  const findingId = text(args, "findingId");
  const answer = text(args, "text");
  const requestId = text(args, "requestId", { optional: true, max: 80 });
  const entry = { id: randomUUID2(), from: "agent", ...ctx.agentId ? { agentId: ctx.agentId } : {}, text: answer, at: (/* @__PURE__ */ new Date()).toISOString(), ...requestId ? { requestId } : {} };
  const next = await update((r) => {
    const f = r.findings.find((x) => x.id === findingId);
    if (!f) return `findingId: no finding ${findingId}`;
    if (requestId !== void 0 && !f.explain?.requests.some((q) => q.id === requestId)) return `requestId: no request ${requestId} on ${findingId}; nothing was written: the file may hold another review by now, read it again (review_get_decisions)`;
    const explain = requestId === void 0 || !f.explain ? f.explain : { ...f.explain, requests: f.explain.requests.map((q) => q.id === requestId && !q.answeredAt ? { ...q, answeredAt: entry.at } : q) };
    return { ...r, findings: r.findings.map((x) => x === f ? { ...f, thread: [...f.thread, entry], ...explain ? { explain } : {} } : x) };
  });
  return { findingId, entryId: entry.id, thread: next.findings.find((f) => f.id === findingId).thread.length };
}
async function reviewReply(args, ctx) {
  const id = text(args, "id", { max: 80 });
  if (!ASK_ID_RE.test(id)) fail('id: letters, digits, "-" and "_" only (max 80)');
  let steps;
  if (args.steps !== void 0) {
    if (!Array.isArray(args.steps) || args.steps.length > 50 || JSON.stringify(args.steps).length > 2e5) fail("steps: expected up to 50 code or trace steps");
    steps = parseExplain({ steps: args.steps }, "reply", fail)?.steps;
    if (steps?.some((step) => step.kind === "claim")) fail("steps: use code or trace steps");
  }
  const proposal = changeProposal(args.proposal);
  if (args.proposal !== void 0 && !proposal) fail("proposal: expected 1\u20136 short one-line change descriptions without invisible characters, and boolean commit and push flags (push requires commit)");
  const githubReply = suggestedReply(args.githubReply);
  if (githubReply === void 0) fail("githubReply: expected text of at most 1000 characters without invisible characters");
  await writeReply(homedir2(), id, { ...proposal ? { proposal } : {}, ...githubReply ? { githubReply } : {}, text: text(args, "text"), at: (/* @__PURE__ */ new Date()).toISOString(), ...ctx.agentId ? { agentId: ctx.agentId } : {}, ...steps?.length ? { steps } : {} });
  return { id, delivered: true };
}
async function commitFiles(root, commit) {
  if (/^parent /m.test((await run(root, ["cat-file", "-p", commit])).split("\n\n")[0])) return gitDiff(root, `${commit}~1`, commit);
  return parseUnifiedDiff(await run(root, [...DIFF, "-U3", await emptyTree(root), commit, "--"]));
}
var emptyTree = async (root) => (await run(root, ["hash-object", "-t", "tree", "/dev/null"])).trim();
var fixedFile = (files, path) => files.find((d) => d.path === path && fileStatus(d) !== "deleted") ?? files.find((d) => d.previousPath === path) ?? files.find((d) => d.path === path);
async function sameRepository(checkout2, home, r) {
  const of = async (at2) => {
    const [dir, remotes] = await Promise.all([["rev-parse", "--path-format=absolute", "--git-common-dir"], ["remote", "-v"]].map((args) => run(at2, args).catch(() => "")));
    return [dir.trim(), ...[...remotes.matchAll(/\t(\S+) \(fetch\)/g)].map(([, url]) => repoOfRemote(url) ?? url)].filter(Boolean);
  };
  const own2 = /* @__PURE__ */ new Set([...await of(home), ...r?.github ? [`${r.github.owner}/${r.github.repo}`.toLowerCase()] : []]);
  return (await of(checkout2)).some((x) => own2.has(x));
}
async function reviewAttachFix(args, ctx) {
  const { file, root: home, review: r, update } = await locate(args, ctx);
  const root = args.checkout === void 0 ? home : await workspaceRoot({ workspace: args.checkout }, ctx);
  if (root !== home && !await sameRepository(root, home, r)) fail(`checkout: ${root} is not a checkout of the review's repository`);
  if (args.commit !== void 0 && !isSafeRef(args.commit)) fail("commit: expected a git ref");
  const resolved = args.commit === void 0 ? void 0 : (await run(root, ["rev-parse", "--verify", "--quiet", `${args.commit}^{commit}`]).catch(() => "")).trim();
  const complete = Array.isArray(args.fixes) && args.fixes.every((fx) => isObj4(fx) && (fx.hunks !== void 0 || fx.noChange !== void 0));
  const sha = String(args.commit).toLowerCase();
  const commit = resolved || (args.commit !== void 0 && complete && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(sha) ? sha : args.commit === void 0 ? void 0 : fail(`commit: ${String(args.commit)} names no commit in ${root}`));
  const status = args.status ?? "fixing";
  const read = args.read === void 0 ? void 0 : typeof args.read === "string" && /^(0|\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z)$/.test(args.read) ? args.read : fail("read: expected the read value review_get_decisions returned, unchanged");
  if (status !== "fixing" && status !== "done") fail('status: expected "fixing" or "done"');
  if (!Array.isArray(args.fixes) || args.fixes.length === 0 && status !== "done") fail('fixes: expected a non-empty array of { findingId, hunks? } (empty only with status "done", when every accepted finding has its answer)');
  const asRead = r;
  let commitDiff;
  let wholeTree;
  let base;
  const byId = /* @__PURE__ */ new Map();
  const toTop = await reviewPaths(root, r);
  const unexplained = [];
  const unlinked = [];
  for (const fx of args.fixes) {
    if (!isObj4(fx) || typeof fx.findingId !== "string") fail("fixes[]: expected { findingId, hunks?, changes } or { findingId, noChange }");
    const f = r.findings.find((x) => x.id === fx.findingId) ?? fail(`fixes[]: no finding ${fx.findingId}`);
    if (byId.has(f.id)) fail(`fixes[]: ${f.id} is given twice; give one entry per finding, with the file that fixes it, and name the other files in its changes[].reason`);
    let hunks = fx.hunks;
    const why = fx.noChange;
    if (why !== void 0) {
      if (typeof why !== "string" || !why.trim() || why.includes("\n") || why.length > 160) fail("fixes[].noChange: one line of at most 160 characters, why this finding needs no change");
      if (hunks !== void 0 || fx.changes !== void 0) fail("fixes[]: give noChange, or the change (hunks, changes), not both");
      const now = commit ?? await gitHead(root);
      byId.set(f.id, { ...commit !== void 0 ? { commit } : now ? { base: now } : {}, hunks: [], noChange: why.trim() });
      continue;
    }
    if (hunks !== void 0 && !(Array.isArray(hunks) && hunks.every((h) => isObj4(h) && typeof h.header === "string" && Array.isArray(h.lines) && h.lines.every(isObj4))))
      fail("fixes[].hunks: expected [{ header, lines: [{ type, oldNo?, newNo?, text }] }]");
    const path = await toTop(f.file);
    const where = fx.path;
    if (where !== void 0 && (typeof where !== "string" || hunks === void 0 || !isRepoPath(where))) fail("fixes[].path: with hunks only, the file they are in (the finding's file moved), from the repository's top");
    let moved = where;
    let gone = false;
    if (commit === void 0 && hunks !== void 0) {
      base = await gitHead(root) || await emptyTree(root);
    } else if (commit === void 0) {
      if (!await gitHead(root)) fail(`${root} has no commit yet to compare with: pass the fix's hunks, or commit it and pass commit`);
      const w = await gitWorkingDiff(root, path);
      base = w.base;
      let got = fixedFile(w.files, path);
      if (!got || fileStatus(got) === "deleted") got = fixedFile(await (wholeTree ??= run(root, [...DIFF, "-U3", "HEAD", "--"]).then(parseUnifiedDiff)), path) ?? got;
      [hunks, moved, gone] = [got?.hunks ?? [], got?.path, !!got && fileStatus(got) === "deleted"];
    } else if (hunks === void 0) {
      commitDiff ??= await commitFiles(root, commit);
      const got = fixedFile(commitDiff, path);
      [hunks, moved, gone] = [got?.hunks ?? [], got?.path, !!got && fileStatus(got) === "deleted"];
    }
    if (gone && fx.deleted !== true) fail(`fixes[]: ${f.file} reads as deleted for ${f.id}; if you deleted it on purpose pass deleted: true, if you moved it pass hunks with path (the file it is in now)`);
    if (!hunks.length) fail(`fixes[]: no change to ${f.file} for ${f.id}${commit === void 0 ? " in the working tree" : ` in ${commit}`}; a fix made in another file passes its hunks; a finding that needs no change passes noChange with the reason`);
    byId.set(f.id, { ...commit === void 0 ? { base } : { commit }, hunks, ...moved && moved !== path ? { path: moved } : {}, notes: explainHunks(f, hunks, fx.changes, r, unexplained, unlinked) });
  }
  for (const fx of args.fixes) {
    if (fx.choice !== void 0 && typeof fx.choice !== "string") fail("fixes[].choice: expected the option you applied, as decision.choice gave it");
    if (fx.choice) byId.get(fx.findingId).choice = fx.choice;
  }
  if (unexplained.length)
    fail(`explain every changed hunk: give fixes[].changes [{ line, findingId }] (the finding it serves) or [{ line, reason }] (one line why), with line a new-side line inside the hunk. Not explained:
${unexplained.join("\n")}`);
  const at2 = (/* @__PURE__ */ new Date()).toISOString();
  const usage = args.usage === void 0 ? void 0 : agentUsageOf(args.usage);
  if (typeof usage === "string") fail(usage);
  const checks = args.checks === void 0 ? void 0 : checksOf(args.checks);
  const head = checks && commit !== void 0 ? commit : "";
  if (typeof checks === "string") fail(`checks${checks.startsWith("[") ? "" : ": "}${checks}`);
  let changed = [];
  let notRecorded = [];
  let stored = status;
  const named2 = new Set([...byId].flatMap(([id, fix]) => [id, ...(fix.notes ?? []).flatMap((n) => n?.findingId ?? [])]));
  await update((r2) => {
    if (r2.status === "open") return 'the person has not submitted this review yet: fix once review_get_decisions shows status "submitted"';
    const fixed = r2.findings.filter((f) => byId.has(f.id));
    const ids = (l) => l.map((f) => f.id).join(", ");
    const notSent = fixed.filter((f) => f.decision?.state !== "accepted" || !handedOver(r2, f));
    if (notSent.length) return `fixes[]: only accepted findings the person handed over are fixed; not: ${ids(notSent)}. Leave them out (nothing else left: fixes [] with status "done"); one the person hands over later comes back as accepted`;
    const unread = read === void 0 ? fixed.filter((f) => f.decision?.sentAt !== void 0) : [];
    const newest2 = newestSent(r2);
    const unreadChecks = read === void 0 && checks !== void 0 && newest2 !== void 0;
    if (unread.length || unreadChecks) return `read: required for ${unread.length ? ids(unread) : "checks"}; pass the read value review_get_decisions returned (call it again if you do not have it)`;
    const choices = fixed.flatMap((f) => {
      const [got, now] = [byId.get(f.id).choice, f.decision?.choice];
      if (!now) return got === void 0 || f.options?.includes(got) ? [] : [`${f.id}: no option is picked, leave choice out`];
      const options = [.../* @__PURE__ */ new Set([...f.options ?? [], now])];
      if (got === void 0) return [`${f.id}: pass the option you applied, picked now: ${JSON.stringify(now)}`];
      return options.includes(got) ? [] : [`${f.id}: ${JSON.stringify(got)} is not one of its options; pass the one you applied verbatim: ${options.map((o) => JSON.stringify(o)).join(" or ")} (picked now: ${JSON.stringify(now)})`];
    });
    if (choices.length) return `fixes[].choice (with a fix and with noChange alike):
${choices.join("\n")}`;
    const made = (f) => ({ ...byId.get(f.id), at: at2, choice: byId.get(f.id).choice ?? "", ...read ? { read } : {} });
    const late = fixed.filter((f) => f.fix && f.decision && f.fix.verdict !== "reopened" && fixAnswers(f.fix, f.decision) && !fixAnswers(made(f), f.decision));
    notRecorded = late.map((f) => f.id);
    const onlyLate = late.length > 0 && late.length === fixed.length;
    const checksHold = !late.length && (newest2 === void 0 || read !== void 0 && read >= newest2);
    const next = {
      ...r2,
      ...usage && typeof usage !== "string" ? { agentUsage: { ...r2.agentUsage, fix: addAgentUsage(r2.agentUsage?.fix, usage) } } : {},
      ...checks && typeof checks !== "string" && checksHold ? { checks: { at: at2, items: checks, ...head ? { commit: head } : {} } } : {},
      status: onlyLate ? r2.status : status,
      findings: r2.findings.map((f) => byId.has(f.id) && !late.includes(f) ? { ...f, fix: made(f) } : f)
    };
    const owed = unfixed({ ...next, status: "fixing" });
    const picked = (f) => f.decision?.choice ? `picked now: ${JSON.stringify(f.decision.choice)}` : "accepted now with no option";
    const moved = owed.filter((f) => f.fix && f.decision && !fixAnswers(f.fix, f.decision));
    const stale = (f) => f.fix.choice === (f.decision.choice ?? "");
    changed = [
      ...late.map((f) => `${f.id}: ${picked(f)} and already answered for it, so this fix for ${JSON.stringify(made(f).choice)} was not recorded`),
      ...checks && !checksHold ? ["checks: not recorded, they ran for decisions older than the ones sent now"] : [],
      ...moved.filter((f) => byId.has(f.id)).map((f) => stale(f) ? `${f.id}: sent again after the decisions you read (read), so this fix is kept but does not answer it; call review_get_decisions and answer it again` : `${f.id}: ${picked(f)}, so this fix for ${JSON.stringify(f.fix.choice)} is kept but does not answer it; send another answer`)
    ];
    if (status !== "done" || !owed.length) return stored = next.status, next;
    const why = owed.map((f) => moved.includes(f) ? stale(f) ? `${f.id} (sent again after the decisions its fix read)` : `${f.id} (${picked(f)}; the fix was made for ${JSON.stringify(f.fix.choice)})` : f.fix ? `${f.id} (sent back, or decided again since its fix)` : f.id);
    return `status: not done yet, accepted findings still need an answer: ${why.join(", ")}. Send for each { findingId, changes } with its fix, or { findingId, noChange: one line why } when it needs none, plus choice when it has decision.choice; or report only these fixes with status "fixing"`;
  }, { review: r, findings: named2 });
  return { status: stored, fixed: [...byId.keys()].filter((id) => !notRecorded.includes(id)), ...unlinked.length || changed.length ? { warnings: [...unlinked.map((u) => `${u}: serves no finding; the person sees it marked`), ...changed] } : {} };
}
function hunkRange(h) {
  const m = /\+(\d+)(?:,(\d+))?/.exec(h.header);
  const nums = h.lines.map((l) => l.newNo).filter((n) => !!n);
  const start = m ? Number(m[1]) : nums[0] ?? 0;
  const len = m ? m[2] === void 0 ? 1 : Number(m[2]) : nums.length;
  return [start, start + Math.max(len, 1) - 1];
}
function explainHunks(f, hunks, raw, r, unexplained, unlinked) {
  const changes = Array.isArray(raw) ? raw.filter(isObj4) : [];
  return hunks.map((h) => {
    const [a, b] = hunkRange(h);
    const where = `${f.file} ${h.header || `lines ${a}-${b}`} (new lines ${a}-${b})`;
    const c = changes.find((x) => Number.isInteger(x.line) && x.line >= a && x.line <= b);
    if (!c) return unexplained.push(`- fix of ${f.id}: ${where}`), null;
    const findingId = typeof c.findingId === "string" && c.findingId ? c.findingId : void 0;
    const reason = typeof c.reason === "string" && c.reason.trim() ? c.reason.trim() : void 0;
    if (findingId && !r.findings.some((x) => x.id === findingId)) fail(`fixes[].changes: no finding ${findingId}`);
    if (reason && (reason.includes("\n") || reason.length > 160)) fail(`fixes[].changes: reason for ${where} must be one line of at most 160 characters`);
    if (!findingId && !reason) return unexplained.push(`- fix of ${f.id}: ${where} (neither findingId nor reason)`), null;
    if (!findingId) unlinked.push(`${where} ("${reason}")`);
    return { ...findingId ? { findingId } : {}, ...reason ? { reason } : {} };
  });
}
async function reviewGetExplainRequests(args, ctx) {
  const { id, review: r } = await locate(args, ctx);
  const findingId = text(args, "findingId", { optional: true });
  const requestId = text(args, "requestId", { optional: true, max: 80 });
  return {
    id,
    requests: r.findings.filter((f) => findingId === void 0 || f.id === findingId).flatMap(
      (f) => (f.explain?.requests ?? []).filter((q) => !q.answeredAt && (requestId === void 0 || q.id === requestId)).map((q) => {
        const a = (f.explain?.answers ?? []).find((x) => x.requestId === q.id);
        const liveAnswer = a && { ...a.stepId ? { stepId: a.stepId } : {}, ...a.mode ? { mode: a.mode } : {}, ...a.answer ? { answer: a.answer } : {}, ...a.verdict ? { verdict: a.verdict } : {}, ...a.evidence ? { evidence: a.evidence } : {}, steps: a.steps.length };
        return { findingId: f.id, requestId: q.id, kind: q.kind, ...q.text ? { text: q.text } : {}, at: q.at, ...q.answeredLive ? { answeredLive: q.answeredLive } : {}, ...liveAnswer ? { liveAnswer } : {}, title: f.title, file: f.file, line: f.line, steps: f.explain?.steps ?? [], ...requestId !== void 0 ? { finding: f } : {} };
      })
    )
  };
}
var reviewPaths = (root, r) => topPaths(root, r.repo ? [readHead(r.repo) ?? r.repo.head, r.repo.mergeBase ?? r.repo.base].filter(isSafeRef) : ["HEAD"]);
var stepsFromTop = (steps, toTop) => {
  const place = async (o) => isObj4(o) && typeof o.path === "string" ? { ...o, path: await toTop(o.path) } : o;
  return Promise.all(steps.map(async (s) => isObj4(s) && Array.isArray(s.hops) ? { ...s, hops: await Promise.all(s.hops.map(place)) } : place(s)));
};
async function reviewAddExplainSteps(args, ctx) {
  const { file, root, review: r, update } = await locate(args, ctx);
  const findingId = text(args, "findingId");
  if (!Array.isArray(args.steps) || args.steps.length === 0 || args.steps.length > 50) fail("steps: expected an array of 1 to 50 steps");
  if (JSON.stringify(args.steps).length > 2e5) fail("steps: too large");
  const answers = args.answers ?? [];
  if (!Array.isArray(answers) || answers.some((a) => typeof a !== "string")) fail("answers: expected an array of request ids");
  const f = r.findings.find((x) => x.id === findingId) ?? fail(`findingId: no finding ${findingId}`);
  const requests = f.explain?.requests ?? [];
  const unasked = (has) => answers.filter((a) => !has.some((q) => q.id === a)).map((a) => `answers: no request ${a} on ${findingId}`)[0];
  const wrong = unasked(requests);
  if (wrong) fail(wrong);
  const toTop = await reviewPaths(root, r);
  const input = await stepsFromTop(args.steps, toTop);
  if (input.some((s) => !isObj4(s))) fail("steps: expected step objects");
  const at2 = (/* @__PURE__ */ new Date()).toISOString();
  let total = 0;
  await update((now) => (now.findings.some((x) => x.id === f.id) ? unasked(now.findings.find((x) => x.id === f.id).explain?.requests ?? []) : `findingId: no finding ${f.id} any more`) ?? {
    ...now,
    findings: now.findings.map((x) => {
      if (x.id !== f.id) return x;
      const existing = x.explain?.steps ?? [];
      const used = new Set([...existing, ...(x.explain?.answers ?? []).flatMap((a) => a.steps)].map((s) => s.id));
      const steps = input.map((s) => {
        const id = freeId(typeof s.id === "string" && ASK_ID_RE.test(s.id) ? s.id : randomUUID2(), (id2) => used.has(id2));
        used.add(id);
        return { ...s, id };
      });
      const stepIds = steps.map((s) => s.id);
      const explain = {
        ...x.explain,
        steps: [...existing, ...steps],
        requests: (x.explain?.requests ?? []).map((q) => answers.includes(q.id) ? { ...q, ...!q.answeredAt && ctx.agentId ? { agentId: ctx.agentId } : {}, answeredAt: at2, stepIds: [.../* @__PURE__ */ new Set([...q.stepIds ?? [], ...stepIds])] } : q)
      };
      total = explain.steps.length;
      return { ...x, explain };
    })
  }, { review: r, ...answers.length ? {} : { findings: [f.id] } });
  return { findingId, steps: total, answered: answers };
}
var STEP = {
  type: "object",
  description: "One explanation step. claim: { kind, text (one question-style sentence), suggestion? }. code: { kind, path, ref: base|head, line, endLine?, note, snippet? (the exact lines you believe are there; checked) }. trace: { kind, hops: [{ path, ref, line, endLine?, symbol?, note, snippet? }] } walks the path where the problem happens, file to file.",
  properties: {
    id: { type: "string" },
    kind: { enum: ["claim", "code", "trace"] },
    text: { type: "string" },
    suggestion: { type: "string" },
    path: { type: "string" },
    ref: { enum: ["base", "head"] },
    line: { type: "integer" },
    endLine: { type: "integer" },
    note: { type: "string" },
    snippet: { type: "string" },
    hops: { type: "array", items: { type: "object" } }
  },
  required: ["kind"]
};
var LOCATE = {
  workspace: { type: "string", description: "Absolute workspace path. Defaults to the server\u2019s working directory (the agent\u2019s workspace)." },
  id: { type: "string", description: `Review id (file name without ${EXT}, in <workspace>/.orca/reviews).` },
  path: { type: "string", description: `Or the absolute path of the review file: the one review_create returned, or the one a hand-off prompt names (any ${EXT} inside the workspace).` },
  review: { type: "string", description: "The review selector a Verdict prompt names, unchanged: refused when the file holds another review by now." }
};
var HUNKS = {
  type: "array",
  items: {
    type: "object",
    properties: {
      header: { type: "string" },
      lines: {
        type: "array",
        items: {
          type: "object",
          properties: { type: { enum: ["add", "del", "ctx"] }, oldNo: { type: "integer" }, newNo: { type: "integer" }, text: { type: "string" } },
          required: ["type", "text"]
        }
      }
    },
    required: ["lines"]
  }
};
var USAGE = {
  type: "object",
  description: "Optional: what you spent on this (from your own session, if you can tell). Shown in Verdict as the review agent / fix agent rows next to the editor\u2019s own calls.",
  properties: { costUsd: { type: "number" }, inputTokens: { type: "number" }, outputTokens: { type: "number" }, cacheReadTokens: { type: "number" }, cacheCreationTokens: { type: "number" }, model: { type: "string" }, durationMs: { type: "number" } }
};
var INTO = { type: "string", description: "Optional: the absolute path of an existing review to add these findings to (a review skill's run that Verdict asked for); its diff is used, so repo, files and title are not needed." };
var SKILL = { type: "string", description: "Optional: the review skill that produced these findings (as Verdict named it); every finding is tagged with it." };
var GUIDE = `# Verdict: the review loop

Verdict is a code review inbox in Orca. Use the ${MCP_NAME7} MCP server for this review. You write findings on a diff, the person decides on each one in Orca, and you answer their questions and fix what they accepted. The tools that read or change a review take it as id (in <workspace>/.orca/reviews) or path (any ${EXT} inside the workspace); review_reply's id is the question's id instead. workspace defaults to your working directory.

## 1. Write the review
- Call review_get_ledger first: what the person already dismissed or decided on this branch. Do not raise those again; review_create drops a match anyway unless its place changed since (then it comes back as "decide again").
- review_create the review. Each finding needs:
  - basis: a guide rule quoted verbatim, a requirement with its id, or a scenario (concrete input or state \u2192 wrong result); ref accepts a file path, path:line[-end], a same-repo GitHub blob URL with line anchors, or a text citation;
  - reach (observed / reachable / hypothetical), and the flagged line copied verbatim in quote (checked against the file);
  - the card: title = what happens if it stays (the consequence, not the defect's name), background, message, consequence (leave out when message says it), suggestion (required), summary (at most 60 characters);
  - a claim step: one sentence a reviewer would say first.
  - commentDraft (optional): write directly to the PR author using only context they can see in the diff. In the PR conversation's language, use at most three short sentences and 320 characters for the concrete failure case, impact, and a polite question or fix. Keep code identifiers as written. Omit Verdict, finding and severity labels, agents, decisions, review steps, internal IDs, and review links. A short inline code change is fine.
- Or review_import a report another tool wrote (a self-review 10_report.json or Claude Code code-review findings) instead of retyping it.
- Write what the person reads in the user's language. Then tell the person to open it in Orca (Verdict: open latest review).

## 2. While the person reviews
Poll review_get_decisions and review_get_explain_requests.
- comments[]: classify each entry yourself. A question gets an answer with review_answer. An instruction or note is applied when you fix that finding; reply only when handedOver is true (say what you will do).
- Explain requests: answer each with review_add_explain_steps, with code steps and traces whose snippets are copied from the real files, and mark the requests they answer.

## 3. Fix
Once status is "submitted": fix the accepted findings (a decide finding: the option in its decision.choice), leave dismissed ones (an edit with unconfirmed: true may no longer fit at its line: find its before text in the file first), run the project's checks, and call review_attach_fix with the checks and the read value review_get_decisions returned, explaining every changed hunk (the finding it serves, or a one-line reason). An accepted finding that needs no change gets { findingId, noChange: one line why } instead; the person reads it on the card. For a finding with decision.choice, pass choice (that option, verbatim) with the fix or the noChange. One that already has "fixed" is answered, unless its fixVerdict is "reopened": the person sent the fix back or changed the decision since, so answer it again. Pass status "fixing" while some are left and "done" with the last; "done" is refused while an accepted finding has neither. Nothing accepted (all dismissed): call review_attach_fix with status "done" and fixes []. Do not commit unless asked.

## When Verdict asks
- An inline PR question is answered with review_reply. When the person requests an edit, send a proposal and wait for a separate approved prompt. Only include commit or push if the person requested them.
- A finding question sent to your terminal names a review file, review selector, findingId and requestId. Use review_get_explain_requests with those arguments. For kind "trace", call review_add_explain_steps with the same path, review, findingId and workspace (if present), the walkthrough steps, and the exact requestId in answers. For other attached questions, use review_answer with the same arguments and your answer as text.
- A question from Verdict's inline box names an id: answer it with review_reply. On a GitHub thread, also suggest the reply to post there in githubReply, as the question asks.
- Asked for your review skills: report them with review_skills_report.
- Asked to run one: put its findings into that review (review_import or review_create with into and skill), then call review_skill_done, which names the next one or says to stop. ${SAID_HOW}
`;
var PREVIOUS_WORKSPACE = { type: "string", description: "The workspace of the earlier round (of previousPath), when Verdict's prompt names one: another folder than the code. What the person decided there on this branch counts here too." };
var TOOLS = [
  {
    name: "review_guide",
    description: `The full guide to working with Verdict: how to write findings, read the person's decisions, answer, and attach fixes. Call it before your first Verdict step, and again when its text is no longer in your context. With topic "init-review-md" it returns instead how to draft or update a repository's REVIEW.md, for when the person asks for one.`,
    inputSchema: { type: "object", properties: { topic: { enum: ["init-review-md"], description: "Leave out for the guide to Verdict." } } }
  },
  {
    name: "review_create",
    description: `Write a code review for a human to judge in Orca: findings on a diff, saved as <workspace>/.orca/reviews/<id>${EXT}. Call review_get_ledger first: findings the person already dismissed or decided on this branch are dropped here unless their place changed since (then they come back as "decide again"). Each finding needs a basis (a guide rule quoted verbatim with its path:line, a requirement quoted with its id, or a scenario: concrete input or state \u2192 wrong result), its reach, and the flagged line copied verbatim in quote: the server checks quote against the file at line (a small offset is corrected) and refuses the call with what to fix when it is not there. Write the card in four parts: title = what happens if it stays (the consequence, not the defect's name), background (\uBC30\uACBD: what the changed code does and how this diff changed it), message (\uBC1C\uC0DD \uC0C1\uD669: the concrete situation), consequence (\uACB0\uACFC: what breaks; leave out when message already says it), suggestion (\uC218\uC815 \uBC29\uBC95, required). summary is the list row and cursor label (at most 60 characters). No line numbers inside sentences: the card shows the place. kind says what the person does: defect (the diff made it wrong or left something out: fix it, whatever its severity), improvement (correct but could be better: the author's call), decide (needs the person's choice: give options), pre-existing (seen outside the change: listed, not decided). Severity only orders findings within those groups. Never Review (do not raise): type errors, formatting, lint violations a fixer fixes, import order: tools catch them. A shortcut: comment (or ponytail:) that names its limit is a decision, not a finding, unless the expected load already crosses it. No finding without a concrete case. Header: whatItDoes (\uBCC0\uACBD \uB0B4\uC6A9 \uC694\uC57D, 2-3 sentences), verdict (one line, e.g. "\uBC14\uB85C \uBCD1\uD569\uD560 \uC218 \uC788\uC5B4\uC694" or "1\uBC88\uACFC 3\uBC88\uC744 \uBA3C\uC800 \uC218\uC815\uD558\uC138\uC694"), notChecked (\uD655\uC778\uD558\uC9C0 \uBABB\uD55C \uD56D\uBAA9, one line). Write everything the person reads in the user's language, the one they write to you in; Orca shows its own UI in the person's Orca language. Give repo {base, head} to read the diff from git, or files with hunks. Pass the severity scale your review skill uses as \`scale\`. The result lists warnings (soft limits you crossed: fix them next time), dropped (matched the ledger) and revisits. Returns the path.`,
    inputSchema: {
      type: "object",
      properties: {
        workspace: LOCATE.workspace,
        id: { type: "string", description: "Optional id; default review-<timestamp>. Must not exist yet." },
        into: INTO,
        review: LOCATE.review,
        skill: SKILL,
        previous: { type: "string", description: "A re-review: the earlier round's review id, so Orca compares this round with it." },
        previousPath: { type: "string", description: "A re-review: the absolute path of the earlier round's file, as Verdict's prompt names it (the file may have another name or folder than its id says)." },
        previousWorkspace: PREVIOUS_WORKSPACE,
        title: { type: "string" },
        summary: { type: "string" },
        whatItDoes: { type: "string", description: "\uBCC0\uACBD \uB0B4\uC6A9 \uC694\uC57D: what this change does, 2-3 sentences, in the user's language." },
        verdict: { type: "string", description: 'One line: e.g. "\uBC14\uB85C \uBCD1\uD569\uD560 \uC218 \uC788\uC5B4\uC694" / "1\uBC88\uACFC 3\uBC88\uC744 \uBA3C\uC800 \uC218\uC815\uD558\uC138\uC694".' },
        notChecked: { type: "string", description: "\uD655\uC778\uD558\uC9C0 \uBABB\uD55C \uD56D\uBAA9: one line on what mattered and could not be checked." },
        repo: { type: "object", properties: { base: { type: "string" }, head: { type: "string" } }, required: ["base", "head"] },
        usage: USAGE,
        scale: {
          type: "array",
          description: `Optional: the severity levels this review uses, e.g. Claude code-review [{id:"important",label:"\uC911\uC694",rank:0,tone:"critical"},{id:"nit",label:"\uC0AC\uC18C\uD568",rank:1,tone:"minor",batch:true},{id:"pre_existing",label:"\uAE30\uC874 \uBB38\uC81C",rank:2,tone:"info",batch:true}]. rank orders importance within a group (lower first); tone picks Orca's colour.`,
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "What findings put in severity." },
              label: { type: "string", description: "Shown to the person, in their language." },
              rank: { type: "number" },
              tone: { enum: TONES },
              batch: { type: "boolean", description: "Offer accept all / dismiss all for this level (for nits and notes)." }
            },
            required: ["id", "rank", "tone"]
          }
        },
        createdBy: {
          type: "object",
          properties: { agent: { type: "string" }, sessionId: { type: "string" } },
          description: "Optional: your agent (claude, codex, ...) and its session id, so the fix comes back to this session. Claude Code fills it in."
        },
        files: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              status: {
                enum: FILE_STATUSES,
                description: "Optional. Without repo, an untracked file or one with uncommitted changes needs no hunks: they are read from the working tree. added/untracked/deleted files show as one full-width editor with a new file / deleted file label. Without it, an all-added hunk from -0,0 reads as added and an all-removed hunk to +0,0 as deleted. Findings on a deleted file use old (base) line numbers."
              },
              hunks: HUNKS,
              content: {
                type: "object",
                description: "Optional whole-file text per side, for reviews without repo (or files git cannot show, e.g. untracked): the walkthrough and code checks read it instead of git. Give base for deleted files, head for new ones, both for modified.",
                properties: { base: { type: "string" }, head: { type: "string" } }
              }
            },
            required: ["path"]
          }
        },
        findings: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "Stable: a re-review of the same finding keeps it (the server reuses the previous review's id for the same symptom)." },
              file: { type: "string" },
              line: { type: "integer", description: "The real file line (new side; old side on a deleted file), shown in the diff." },
              endLine: { type: "integer" },
              quote: { type: "string", description: "The flagged line, copied verbatim from the file (several lines joined by \\n for a range). Checked." },
              severity: { type: "string", description: "A level id from scale (or, without one, your skill's own word such as blocking, important, nit). Orders within a group only." },
              kind: { enum: FINDING_KINDS, description: "Default defect." },
              title: { type: "string", description: `What happens if it stays, one sentence: the consequence, not the defect's name ("\uC7AC\uC2DC\uB3C4\uD558\uBA74 \uACB0\uC81C\uAC00 \uB450 \uBC88 \uCC98\uB9AC\uB3FC\uC694", not "\uBA71\uB4F1 \uD0A4 \uB204\uB77D").` },
              summary: { type: "string", description: "At most 60 characters, in the user's language: the list row and the cursor label. Must not repeat the title word for word." },
              background: { type: "string", description: "\uBC30\uACBD: what the changed code does and how this diff changed it, 1-3 sentences." },
              message: { type: "string", description: "\uBC1C\uC0DD \uC0C1\uD669: the concrete situation where it shows, 1-3 sentences." },
              consequence: { type: "string", description: "\uACB0\uACFC: what breaks. Leave out when message already says it." },
              suggestion: { type: "string", description: "\uC218\uC815 \uBC29\uBC95 (required): what to change and how; lines starting with + or - show as a diff." },
              commentDraft: { type: "string", description: "Optional standalone GitHub comment for the PR author. Use the PR conversation\u2019s language, keep identifiers as written, and use at most three short sentences and 320 characters: failure case, impact, and a polite fix or question. Omit Verdict, finding or severity labels, agents, decisions, review steps, internal IDs, and review links." },
              edits: {
                type: "array",
                description: "Optional exact edits: before = the file's lines starting at line, verbatim (checked; a mismatch drops the edit with a warning). Shown, never applied.",
                items: { type: "object", properties: { path: { type: "string" }, line: { type: "integer" }, before: { type: "string" }, after: { type: "string" } }, required: ["path", "line", "before", "after"] }
              },
              basis: {
                type: "object",
                description: 'Why it holds. rule: quote the guide verbatim (AGENTS.md, CLAUDE.md, docs) with ref "path:line" (checked), a same-repo GitHub blob URL with line anchors, a file path, or a text citation. requirement: quote it, ref its id (R1, AC-2). scenario: "this input or state \u2192 this wrong result".',
                properties: { kind: { enum: BASIS_KINDS }, quote: { type: "string" }, ref: { type: "string" } },
                required: ["kind", "quote"]
              },
              reach: { enum: REACHES, description: "observed: it happened; reachable: a real path leads there; hypothetical: it only could (listed with the findings the person may decide together)." },
              options: { type: "array", items: { type: "string" }, description: "kind decide: 2 or more choices, each one line with its trade-off. The person picks one." },
              confidence: { enum: CONFIDENCES, description: "confirmed: verified (re-read, reproduced); plausible: not verified (shown as \uBBF8\uAC80\uC99D)." },
              agreedBy: { type: "array", items: { type: "string" }, description: "Other reviewers that raised it too: codex, claude-code, ..." },
              groupId: {
                type: "string",
                description: "Optional. Give findings that share one cause (the same mistake in several places, one fix for all) the same groupId: the list shows them as one row \xD7N and the human can accept or dismiss them together."
              },
              explain: {
                type: "object",
                description: 'Give every finding at least a claim step: one sentence a reviewer would say first ("X\uD558\uBA74 \uC774\uC0C1\uD55C\uB370 Y\uCC98\uB7FC \uBC14\uAFD4\uC57C \uD558\uC9C0 \uC54A\uB098\uC694?").',
                properties: { steps: { type: "array", items: STEP } }
              }
            },
            required: ["id", "file", "line", "quote", "severity", "title", "summary", "message", "suggestion", "basis", "reach"]
          }
        }
      },
      required: ["findings"]
    }
  },
  {
    name: "review_get_ledger",
    description: "Call this first, before review_create: what the person already dismissed or decided on this branch (file, title, flagged line, the decision with its reason or chosen option, and the commit it was made at). Do not raise those again unless the code there changed since; review_create drops a match anyway unless the place changed, then it asks the person to decide again.",
    inputSchema: { type: "object", properties: { workspace: LOCATE.workspace, branch: { type: "string", description: "Default: the workspace's current branch." }, previousWorkspace: PREVIOUS_WORKSPACE, remarks: { type: "boolean", description: "true, only when the init-review-md guide asks: instead of the ledger, what the person decided and wrote in every review of this repository on this computer, newest first (change = the PR or branch; finding = the agent's title; said = the person's own words, absent when they only decided)." } } }
  },
  {
    name: "review_import",
    description: "Open a review another tool already wrote, without retyping it: a self-review 10_report.json (schema self-review-report/1: sections, background/what/consequence, fix text and edits, options, agreement) or Claude Code code-review findings ({ file, line, summary, failure_scenario, severity important|pre_existing|nit, verdict CONFIRMED|PLAUSIBLE, category }). Same checks and ledger as review_create, except basis and quote are not required; findings outside the diff are dropped and listed.",
    inputSchema: {
      type: "object",
      properties: {
        workspace: LOCATE.workspace,
        path: { type: "string", description: "Absolute path of the .json report inside the workspace." },
        previous: { type: "string", description: "The earlier round's review id." },
        previousPath: { type: "string", description: "The absolute path of the earlier round's review file." },
        previousWorkspace: PREVIOUS_WORKSPACE,
        into: INTO,
        review: LOCATE.review,
        skill: SKILL,
        data: { description: "Or the report itself (the 10_report.json object, or the code-review findings array)." },
        id: { type: "string" },
        title: { type: "string" },
        whatItDoes: { type: "string" },
        verdict: { type: "string" },
        notChecked: { type: "string" },
        repo: { type: "object", properties: { base: { type: "string" }, head: { type: "string" } }, required: ["base", "head"], description: "Required for code-review findings (they carry no refs); a self-review report has its own." }
      }
    }
  },
  {
    name: "review_get_decisions",
    description: "Read what the human decided: status (open = still reviewing, submitted = finished, act on it), each finding\u2019s state and decision, and the human\u2019s comments. The human has one comment box per finding, so you must classify each entry of comments[]: a question (asks something, wants an explanation) gets an answer with review_answer; an instruction or note (says what to change or remember) is applied when you fix that finding, no reply needed. handedOver: true means the human handed the finding to you and is waiting: reply with review_answer soon, even for an instruction (say what you will do). pendingQuestions lists the newest question of each finding that still waits for an answer, also when a note follows it. notes are older line notes outside any finding.",
    inputSchema: { type: "object", properties: { ...LOCATE, changeId: { type: "string", description: "Read the context for this question-card handoff when the prompt names its reply ID." } } }
  },
  {
    name: "review_answer",
    description: "Reply on a finding, in the user's language: answer a comment you classified as a question, or acknowledge a handed-over instruction. It appears in the finding\u2019s thread in Orca at once and hands the finding back to the human.",
    inputSchema: {
      type: "object",
      properties: { ...LOCATE, findingId: { type: "string" }, text: { type: "string" }, requestId: { type: "string", description: "Only when Verdict's prompt names one: the question from the card this answers." } },
      required: ["findingId", "text"]
    }
  },
  {
    name: "review_reply",
    description: "Answer a question the reviewer asked from Verdict's inline box (the prompt gives its id). Markdown, brief, in the reviewer's language, citing file:line. It shows at once under the code they selected in Orca. If the question explicitly asks to change this PR, provide a proposal. Wait for approval. Force pushes, other branches, merging, and GitHub posts must be handled in the terminal.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, text: { type: "string" }, proposal: { type: "object", additionalProperties: false, required: ["changes", "commit", "push"], properties: { changes: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", maxLength: 300 } }, commit: { type: "boolean", description: "True only when the person asked to commit or push." }, push: { type: "boolean", description: "True only when the person asked to push to this PR branch." } } }, githubReply: { type: "string", maxLength: 1e3, description: `Only for a question on a GitHub thread: the reply the person could post there, for the whole conversation, in the thread's language. Shown as a suggestion, never posted by itself. Write it as the poster the question names (there, "the reviewer" only means the person asking). The author answers reviewers and may say "I will fix it". A reviewer accepts, asks for something concrete or, in a thread they opened, withdraws the point. In their own thread the poster continues their own point. In one between others, they speak as a third person. Use GitHub Flavored Markdown where it helps, never HTML tags: \`code\` for names, short lists, fenced code with a language, **bold** sparingly, links only to lines or commits you know. Keep a short reply plain. When the question gives suggestionLines, a small and exact change may be a \`\`\`suggestion block: it replaces exactly those lines, so write them whole with their indentation, and leave it out unless certain. Do not @mention people who are not in the thread. Never say something was changed, tested or posted when it was not, and do not mention this private conversation. Leave it out when no reply makes sense.` }, steps: { type: "array", items: STEP, description: "Optional ordered code or trace steps for the walkthrough. Use repository-relative paths." } }, required: ["id", "text"] }
  },
  {
    name: "review_attach_fix",
    description: 'Attach your fixes for accepted findings (for a decide finding, apply the option in decision.choice) and set status fixing or done. Run the project checks first and report them in checks. Without commit (the usual case: the owner reviews before anything is committed) it records each finding file\u2019s uncommitted working-tree diff against HEAD, shown as an uncommitted change; with a commit it takes that commit\u2019s diff. hunks override either. Explain every changed hunk in changes: the finding it serves, or a one-line reason; a hunk without either is refused, and a reason without a finding is marked for the person. An accepted finding that needs no change (already right, a picked option that keeps things as they are, left for later, a rejected fix you took back) is reported with noChange, one line why; the person reads it on the card. For a finding with decision.choice pass choice with either one: that option, verbatim. status "done" is refused while an accepted finding has neither, or has fixVerdict "reopened" (the person sent the fix back or changed the decision since): report part of them with "fixing". Nothing accepted: status "done" with fixes [] finishes the round.',
    inputSchema: {
      type: "object",
      properties: {
        ...LOCATE,
        checkout: { type: "string", description: "Absolute path of the checkout you made the fixes in, when Verdict's prompt names one: the review is in another folder." },
        commit: { type: "string", description: "Optional: only when the fix is already committed." },
        usage: { ...USAGE, description: "Optional: what this fix cost you; added up over calls. Shown as the fix agent row." },
        checks: {
          type: "array",
          description: "The project checks you ran after fixing (tests, type check, lint, build), each { name, status: pass|fail|pending|skipped, url? }. Replaces the last report; the owner sees them in the review header. Report failures too.",
          items: { type: "object", properties: { name: { type: "string" }, status: { enum: ["pass", "fail", "pending", "skipped"] }, url: { type: "string" } }, required: ["name", "status"] }
        },
        status: { enum: ["fixing", "done"] },
        read: { type: "string", description: "The read value of the review_get_decisions call whose decisions these fixes answer; required for decisions sent by this Verdict. A decision sent again since (the person sent a fix back) is not answered by them, and the checks of such a call are not shown." },
        fixes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              findingId: { type: "string" },
              hunks: HUNKS,
              path: { type: "string", description: "With hunks, when the finding's file moved: the file they are in now, from the repository's top." },
              deleted: { type: "boolean", description: "true when deleting the finding's file is the fix: without hunks, a deletion read from git is refused unless this says it is meant (a file moved but not added yet reads as deleted)." },
              noChange: { type: "string", description: "Instead of hunks and changes: this finding needs no change, and why in one line (at most 160 characters). Shown to the person." },
              choice: { type: "string", description: "Required for a finding with decision.choice, with a fix and with noChange alike: the option you applied, verbatim. Leave it out for any other finding." },
              changes: {
                type: "array",
                description: "One per hunk of this file's diff: line (a new-side line inside the hunk) and findingId (the finding it serves) or reason (one line, why the change is needed).",
                items: { type: "object", properties: { line: { type: "integer" }, findingId: { type: "string" }, reason: { type: "string" } }, required: ["line"] }
              }
            },
            required: ["findingId"]
          }
        }
      },
      required: ["fixes"]
    }
  },
  {
    name: "review_get_explain_requests",
    description: "Open requests from the human, with each finding\u2019s current steps and any answer already shown on the spot. With requestId, includes the full finding. Answer attached-agent questions with review_answer and walkthrough requests with review_add_explain_steps.",
    inputSchema: { type: "object", properties: { ...LOCATE, findingId: { type: "string" }, requestId: { type: "string" } } }
  },
  {
    name: "review_add_explain_steps",
    description: "Append explanation steps to a finding (code steps and traces with snippets copied from the real files; a wrong path, line or snippet shows as failed verification; notes in the user's language) and mark the requests they answer. They appear in Orca at once.",
    inputSchema: {
      type: "object",
      properties: {
        ...LOCATE,
        findingId: { type: "string" },
        steps: { type: "array", items: STEP },
        answers: { type: "array", items: { type: "string" }, description: "Request ids these steps answer." }
      },
      required: ["findingId", "steps"]
    }
  },
  {
    name: "review_skills_report",
    description: "Only when Verdict asks: report the review skills you can invoke in this session (built-in, user, project and plugin skills that review code), each { name as you invoke it, description: one line in the user's language }. Verdict shows them for the person to run.",
    inputSchema: {
      type: "object",
      properties: {
        ...LOCATE,
        session: { type: "string", description: "The session string Verdict gave you." },
        skills: { type: "array", items: { type: "object", properties: { name: { type: "string" }, description: { type: "string" } }, required: ["name"] } }
      },
      required: ["session", "skills"]
    }
  },
  {
    name: "review_skill_done",
    description: "A review skill Verdict asked you to run has finished (status done, or failed with a reason when it could not run: never substitute earlier results); call it after its findings went into the review (review_import / review_create with into and skill). With done, also give verdict and notChecked: the person reads them on the review, not your terminal. The result names the next skill to run with its instruction, or says to stop.",
    inputSchema: {
      type: "object",
      properties: { ...LOCATE, name: { type: "string" }, run: { type: "string", description: "The run id given with name; required when one was." }, status: { enum: ["done", "failed"] }, reason: { type: "string", description: "With failed: why, one line (e.g. it is not a skill you can invoke). Shown to the person." }, verdict: { type: "string", description: `With done: the skill's conclusion, one or two sentences in the user's language (at most ${SAID_MAX} characters). Anything worth knowing that is not a finding belongs here.` }, notChecked: { type: "string", description: `With done: what it could not check, one or two sentences in the user's language (at most ${SAID_MAX} characters).` } },
      required: ["name"]
    }
  }
];
var HANDLERS = {
  review_guide: async ({ topic }) => {
    if (topic == null) return { guide: GUIDE };
    if (topic !== "init-review-md") throw new ToolError(`topic: expected "init-review-md" or nothing, got ${JSON.stringify(topic)}`);
    return { guide: await readFile3(fileURLToPath(new URL("../skills/init-review-md/SKILL.md", import.meta.url)), "utf8") };
  },
  review_create: reviewCreate,
  review_get_ledger: reviewGetLedger,
  review_import: reviewImport,
  review_get_decisions: reviewGetDecisions,
  review_answer: reviewAnswer,
  review_reply: reviewReply,
  review_attach_fix: reviewAttachFix,
  review_get_explain_requests: reviewGetExplainRequests,
  review_add_explain_steps: reviewAddExplainSteps,
  review_skills_report: reviewSkillsReport,
  review_skill_done: reviewSkillDone
};
async function callTool(name, args, ctx) {
  const handler = Object.hasOwn(HANDLERS, name) ? HANDLERS[name] : fail(`unknown tool ${name}`);
  if (args !== void 0 && !isObj4(args)) fail("arguments: expected an object");
  const input = args ?? {};
  if (name !== "review_create" && name !== "review_import" || typeof input.into !== "string") return handler(input, ctx);
  const skill = input.skill;
  const { review, update } = await locate({ ...pick(input, ["workspace", "review"]), path: input.into }, ctx);
  if (!review.skillRun) return handler(input, ctx);
  let pending;
  await update((r) => {
    pending = void 0;
    if (typeof skill !== "string" || runningSkill(r)?.name !== skill) return;
    pending = coded("skills.importing", { name: skill, call: randomUUID2() });
    return holdSkill(r, skill, pending);
  });
  let failure;
  let empty = false;
  try {
    const out = await handler(input, ctx);
    empty = !out.added.length && !out.skipped && !out.dropped && !out.warnings;
    return out;
  } catch (e) {
    const [first, detail] = String(e.message).split("\n");
    failure = coded("skills.importFailed", { reason: (detail || first).trim().slice(0, 120) });
    throw e;
  } finally {
    await update((r) => {
      const told = pending && runningSkill(r)?.note === pending ? holdSkill(r, skill, failure) : r;
      const next = empty ? told : sentFindings(told, skill);
      return next === r ? void 0 : next;
    }).catch(() => void 0);
  }
}
export {
  GUIDE,
  TOOLS,
  ToolError,
  callTool,
  readReport,
  save,
  updateReview
};
