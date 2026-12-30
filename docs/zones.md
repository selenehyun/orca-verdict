# What each zone of the review screen promises

The review screen moves from `h()` to React zone by zone. This is what a move must keep, read from the code and the scenes at `3401897d`. `node scripts/shots/compare.mjs` ([How to run it](reference.md#same-screen-check)) finds a broken promise only where a scene goes, so write a scene for each **No scene** line of a zone on `main` before that zone moves. When a promise changes on purpose, change it here in the same PR.

"No scene" means that no command in `scripts/shots/scenes.txt` presses that key or reaches that state. A unit test may still cover the rule behind it. A scene of `real.mjs` that checks something is always in `scenes.txt`; `BY_HAND` in `scripts/shots/scenes.test.mjs` names the others.

## What every zone relies on

`render()` in `editor/main.ts` draws all zones again. The review root (`editor/review-root.tsx`) owns the body layout and draws the header, reading order, hint, list, bottom bar, dialogs and load error through portals into the existing slots. Each portal commits where the caller needs its DOM for focus, scroll or measurement. When a slot throws during a React draw, the other slots stay mounted and the failed slot tries again on its next draw. Two dialogs over each other fail and recover apart too. Monaco still owns its editor elements. The agent picker, the menu of ways to merge, View settings, the tooltip, the card at the end of a line, an open window of `window.tsx`, the head of each file, the cards under it and in place of its code, and each entry of the conversation are each a slot of this root too; the heads and cards of one draw go in together (`drawTogether`), and so do the entries; one that leaves the page is dropped (`dropSlot`). The boxes of the cards on the code (`.zone-inner`, inside Monaco's zones) are slots too, all of one file drawn in together. The note of a walkthrough, what is inside a line's history and the Open PR form keep their own mounts. Around that:

| Promise | Kept by | Scene |
| --- | --- | --- |
| The focus stays on the same control, found by `id`, `data-anchor`, `data-question`, `data-key` or `data-box`. If the control is gone, it goes to what opened the closed box, else to the nearest box. After a mouse click it is not given back, except to a text box, a checkbox or an open dialog. | `leftFocus`, `backOn` | `finish-dialog`, `remark-keys`, `list-toggle`, `gh line-answers` |
| A text box keeps its text, focus and selection. Keys meant for a box that just went away do not become review keys. | `keepTyping`, `typed` | `gh draft-remount`, `gh line-answers` |
| A box on the diff that left the screen keeps the focus. A letter, the caret keys or `Tab` scroll back to it; a key that sends only shows it, and the next press sends. A press elsewhere leaves it. | `backToBox`, `focusUnseen`, `outOfView` | `hidden-box` |
| Text selected in a card, a thread or a walkthrough step is selected again after a redraw. | `keepSelection` | `gh redraw-press` |
| Nothing is redrawn during text composition, during a press, or while Space is down on a button; it follows right after. What the person's own event draws does not wait. A press on **Submit**, **Merge** or **Viewed** drawn for one head is never sent to another. | `waitsForText`, `composed`, `released`, `snapshotHead` | `gh redraw-press`, `sent-composing` |
| The page stands still when a card or box comes, changes or goes: new cards are measured before they are drawn. | `measureZones`, `holdZone` | `new-card` |
| For 1.5 s an opening keeps its finding in view while heights settle. Input that scrolls the diff ends that. | `settle`, `scrollsDiff`, `endRestore` | `settling` |
| A popup keeps its scroll. | `keepPopupScroll` | `popup` |
| Behind a modal dialog nothing takes the focus or the pointer. | `coverPage` | `finish-dialog`, `gh merge` |
| Exactly one box has the current outline (`data-now`); its row has `aria-current`. | `nowBox`, `showNow` | `remark-keys`, `changed-behavior` |
| New text of a `data-say` element is spoken once, in the `role=status` line, and stays there for up to 10 s. A newer line of the same kind takes its place at once; an answer that arrived never gives way. | `announceDrawn`, `announce` | `disk-recovery`, `welcome` |
| Letter keys come from one capturing listener on the document, in the order it tests them. A held key decides, sends or toggles once. | `bindKeys` in `editor/cards.ts` | `remark-keys`, `decision-autosave`; `hint-line` for `N`; **no scene** for `⇧K` |
| The letters below are defaults: people choose the keys of the actions in Orca's settings. None acts before the settings are read. A changed key works at once, no button, title or message shows the old one, and the scroll and the focus stay. | `actionOf`, `keyOf`, `ariaKey` in `src/i18n.ts`; `readKeys` | `keys`, `keys-window` |
| A tab return, a reload or a restart brings back layout, folds, current finding and scroll (scroll within an hour). They are saved 300 ms after a change and on page hide, as `view:<review>`. A card is open only if one was open when the tab was left, with two exceptions: the first return to a fix that waits, once every finding is decided, opens its card; and a return when the saved scroll is an hour old or more, while a finding is undecided, opens the finding that was current last, or the first one if that is gone. | `savePrefs`, `storedPrefs`, `loadPrefs`, `restoreScroll` | `reopened`, `tabswitch-cache`, `focus-view`, `last-decision github`, `reading-place many` |
| A return shows the files on screen first; the others get their editor right after, or at once at a key or a click. | `drawSeen`, `drawRest` | `tabswitch-first` |
| The file or line that was being read comes back to its place on screen, also when a file above it opened, the file order changed, the tab closed while lines were loading, or the list folded or opened. | `takePlace`, `placeRead`, `lineLate`, `holdDiff` | `order review-md return`, `list-toggle` |
| What comes or goes above the code (GitHub's lines, a header or a card that grows) scrolls it along, so the line being read stays where it is on screen. The top of the page stays the top. | `readFrom`, `drawLine` | `reading-place github`, `reopened`, `new-card` |
| Unsent text comes back in its box, or under **Unsent text** when its place is gone. A line above the diff lists the texts whose box is not drawn; when it comes or goes, the code stays in place. A sent or discarded text does not come back. | `keepBox`, `recoverBoxes`, `lostBoxes`, `drawAway` | `gh draft-remount`, `disk-recovery`, `gh unsent-line`, `sent-composing` |
| A button that needs what the start still waits for (GitHub or the agent) refuses a press at once, and after 400 ms looks off (`aria-disabled`, so it keeps the focus). | `needs`, `startWaits` in `github.ts` | `starting` |
| When storage is full, one message says so. | `store` in `pending.ts` | `storage-full` |
| The status bar item gets the progress 300 ms after a draw, only when it changed, and again every 30 s. | `pushStatus` | **No scene** for the texts |

## Who owns what in a zone in React

- **Where it is drawn:** `drawIn` in `editor/ui.tsx` keeps one React root per box that is on the page anyway, such as the note of a walkthrough. `.zone-inner` for the cards of one line, `.gh-top` and `.loose` of a file and `.conv-item` are such boxes too, but slots of the review root (`drawSlot` and `drawAnew` in `review-root.tsx`; `.gh-top` with `drawSlot`, as the box of pictures in it stays the same element). At full width each entry is its own element (`elementOf`), as an entry shown again is the same one, and what is in it is a slot. No box is added for React, and Monaco moves the box with what is in it. A part that still makes its own elements goes in with `Own`, which adds nothing around it. React draws Markdown blocks and inline text for comments, answers and file preview. For Mermaid it also draws the figure, its controls and its status, with the rendered SVG in its own slot. Decoded pictures and a snippet's Monaco keep their adapters.
- **Elements:** each draw makes them anew, so the rules above hold unchanged. Only the walkthrough's open ask box and its list of files (`drawOver`) and the heads of the files (`drawHead`) stay. A button that stays must be named in `leftFocus` (`main.ts`), as those in the bottom bar and in the heads are: else it keeps the focus after a click, and the next `Space` presses it again. Nothing is kept with `useState`, as the next draw would lose it.
- **Text:** the desk's (`desk.drafts`) or the open card's (`draft`). The box is uncontrolled: `TextBox` makes it, and `wireBox` in `github.ts` fills it, listens to it and keeps its caret. A new one is scrolled to where its text was (`keepScroll`).
- **Text composition:** no draw comes while one is open (`waitsForText`), so no box sees one end.
- **Focus and selection:** `main.ts` gives them back by the names above. `focusKey` names the box that takes the focus when it is new.
- **Height:** `placeZones` draws a zone's cards first, then `measureZones` reads their height before Monaco shows them. So a draw is never left for later (`flushSync` in `drawTogether` and `drawIn`). The zones before them leave only after that: a text box that leaves the page blurs, and a card drawn then would not know that it is being written in.
- **A card that throws** on a line, in `.gh-top` or in `.loose` leaves the ones beside it (`apart`), an entry of the conversation, also at full width, the rest of the page. It is tried again on the next draw.
- **A draw that fails** throws out of `drawIn`, and `drawFile` tries that file again on the next draw.

## Header

- **Drawn by:** React, `showHeader` in `header.tsx`, with new elements each time. What it shows comes from `hub.header` and `hub.sessionChip` (`github.ts`), `skills.button` and `skills.chips`, `sentState` (`cards.ts`, one state of a sent review: working, done, or changed since) and `checksPill` (`walk.ts`). Put in as given: the gear with its menu (`cursor.controls`). The REVIEW.md row of the skills popover is `DraftRow` of `invite.tsx`, shared with the box above the file list. The shared agent picker and the merge method menu draw in their own React roots when opened by `github.ts`. The merge menu uses Orca buttons in the browser popover, which keeps its positioning, key handling and focus return.
- **Keys:** `B` (list), `⌘↵` (finish). In the merge menu and the agent picker the arrows, `Enter` and `Esc`; in View settings `S`, `F`, `M`, `L`, `H`. `Esc` closes any open popover and the focus returns to its button.
- **Focus:** while GitHub is read again, the focused PR button keeps it, else the PR number gets it.
- **Kept:** the gear and the View settings menu (React, `cursor/settings.tsx`) are one element, which each draw of the header puts back in its place. Picker, skills and checks popovers stay open over a redraw.
- **Said:** progress, loading and failure of the PR read, the merge state, how each review skill ended and each stage of a search for repeated remarks (`data-say`, `role=alert`). The search clock is visual only. When there are findings to decide, the header gives their progress and the meter is a `progressbar`. The header shows positive decision and waiting counts beside the other review controls.
- **State:** reads `review`, `prefs`, `cursor`, GitHub's `load`, `status`, `desk`, `session`, `merge`, and `gh` and `checksOpen` in `walk.ts`. Writes `mode`, `desk.submitOpen` and its own open popover.
- **Scenes:** `agent-picker`, `agent-choice`, `agent-picker-pr`, `view-settings`, `gh merge`, `gh merge-ends`, `popup`, `self-review-github`, `gh refresh`, `refresh-pinned`, `gh skill-none`, `gh review-md-draft`, `gh review-md-add`, `gh review-md-progress`, `header`, `review-numbers`.
- **No scene:** none found.

## Hint line

- **Drawn by:** React, `showHint` in `hint.tsx`, with new elements each time. `drawAway` draws the line of unsent texts again after the diff, whose boxes it asks for; until then the last one holds its room. What it shows comes from `skills.notice`, `hub.banners`, `lostBoxes`, `awayLine` and `deltaLine`. The question cards whose file is gone are `askedCard` of `questions.tsx`, the lines of an outside change `HunksDiff` of `finding-card.tsx`. Put in as given: the box of a text a hand-off could not put back, which is one element over all draws, so what is selected in it stays.
- **Keys:** `N` goes to the next new thing.
- **Focus:** by the general rule only.
- **Kept:** a copied or discarded text does not come back. The set of the last PR texts stays open or folded (`awayOpen`), as does the list of findings left out (`leftOutOpen`).
- **Said:** a changed file on disk, a refused bind, a moved head, sending (`data-say`); a refused write, and a failed read (`role=alert`). A failure that may pass is read again quietly up to three times first (`TRIES`).
- **State:** reads `review` (with its `leftOut`), `came`, the pressed skill chip (`skills.said`), `refusal`, `choices`, `diskChanged`, `boundFile`, `asideBoxes`, `unsent` (`sync.ts`), `desk`, `error`, `choosing`, `busy`, `outsideOpen`, `seen`. Writes `chosen`, `outsideOpen`, `desk.notice`.
- **Scenes:** `disk-recovery`, `gh refresh`, `gh finding-answer-refresh`, `gh selection-question`, `decision-autosave`, `gh skill-none`, `gh unsent-line`, `return-read`, `hint-line`.
- **No scene:** several files for one tab, where the person picks one (only by hand, `HOME_WS=ambiguous`); question cards whose file is gone.

## Left list

- **Drawn by:** React: `editor/panel/panel.tsx`, with the REVIEW.md box (`editor/invite.tsx`), and the review order's steps, map and file groups (`mountReviewOrder` in `editor/order.tsx`). The conversation’s PR read status is drawn in React. The panel, the list with its scroll, the handle, the map and its toggle stay; the rows, tabs and boxes in them are made anew at each draw. The lines of the map go by where its boxes are on the page (`drawArrows`).
- **Keys:** arrows, `Home` and `End` on the tabs and on the resize handle; `Enter` folds a group, or resets the handle; `Tab` from the page goes to the current card.
- **Focus:** a tab chosen by key keeps it, as does a clicked checkbox. In the files tab `J` and `K` step through files.
- **Kept:** the list stays attached, so its scroll stays, also when the REVIEW.md box above the files (`invited` in `skills.ts`) comes or goes. The tab the person picked stays (`tabPicked`). Same-cause groups and the outside, decided and clean lines stay open while the tab is open; the review order's groups and the width are saved.
- **Said:** nothing by itself. Rows and file names carry `aria-current`, folds `aria-expanded`.
- **State:** only its own, and 25 `PanelHost` callbacks. It imports nothing from `main.ts`.
- **Scenes:** `order`, `order review-md invite`, `list-toggle`, `gh viewed-fold`, `finding-answers`, `changed-behavior`, `left-list`.
- **No scene:** opening the outside line and the clean files line.

## Conversation

- **Drawn by:** `conversation.tsx`, inside the left list; its wide view covers the code. The entries are `Thread` and `Comment` of `thread.tsx`, in React, the same as on the code. Each entry is a box of its own, a slot of the review root; a thread ends with its reply box, **Ask** and **Resolve**, and a long comment has **More**.
- **Keys:** `Esc` and the review keys close the wide view (`bindKeys`); in a reply box `⌘↵` sends and `Tab` takes the suggested reply.
- **Focus:** any entry opens wide, and its boxes and buttons are then only there: the list keeps its first comment and says it is open on the right. An entry drawn again gives the focus back to the same control; closing the wide view gives it to the row that opened it, else to the tab, else to `≡`.
- **Kept:** an entry is drawn again only when its content or the theme changed, so unsent text, open details and scroll stay.
- **Said:** a failed read of comments or summaries (`role=alert`).
- **State:** its own `root`, `draw`, `wideAt`, `entries`, `wides`, `shownWhole`; reads `focusKey`, `picked` of `github.ts`.
- **Scenes:** `gh conversation`, `gh wide-code`, `gh resolved-thread`, `gh thread-reopen`, `gh comment-times`, `gh markdown`, `gh answer-look`, `gh wide-entry`, `gh thread-boxes`, `gh thread-foot`, `review-cards`.
- **No scene:** none found.

## Bottom bar

- **Drawn by:** React, `Bar` in `bar.tsx`; `drawBar` draws it alone. Its controls are [Orca's components](reference.md#orcas-components). It holds the dismiss note, the picked count when present, and the cost popover (`Cost`) when the estimate displays a nonzero amount. Its elements stay from draw to draw, but for the note's field: new ones would open the popover again. A button pressed there with the mouse gives the focus up at the next draw (`leftFocus`), as in the zones that are drawn anew.
- **Keys:** `Enter` in the note dismisses; `1`, `2`, `3` choose the reason; `Esc` closes.
- **Focus:** **Next unchecked file** keeps the focus over its own press; when it is gone, the finish button gets it.
- **Kept:** the note's text, caret and draft record.
- **Said:** its message through `flash` and `announce`, not by the line itself. When all is decided, the line shows the next step and says it (`data-say`), but not while a comment, question or dismiss box is open. What a start still waits for is said once after 400 ms, and again when an agent starts to make the review order from `REVIEW.md` (`startSign` in `github.ts`).
- **State:** reads `review`, `mode`, `draft`, `message`, `briefMessage`, `selected`, `currentId`, `currentLine`, `prefs`, `ledger`, `handoff`, and `loaded`, `prAsked`, `prRead`, `lookedFor` and the review order's `ordering` through `startSign`. Writes `draft` (`setDraft`) and `costOpen`.
- **Scenes:** `starting`, `order`, `finish-dialog`, `decision-autosave`, `last-decision`, `popup`, `view-settings`, `gh selection-marks`, `bottom-bar`.

## Dialogs

- **Drawn by:** React, `finishDialog` in `finish.tsx` (finish; each draw makes its elements anew, as before the move), `overlay` in `pr-dialogs.tsx` (submit and merge, a new dialog in a new overlay each draw; the stack preview, one element while it is open; one that throws takes its overlay with it), and the Open PR form (`openForm`), which runs without a review. The load failure alert also runs without a review and draws its errors and optional Retry button in React.
- **Keys:** finish: `Enter` only on the main button (hand over, also with files unchecked; the next finding while one is undecided), `↑` and `↓` in the file list, `Esc`, `⌘↵`. Submit: `⌘↵`, `Esc`. Merge: `⌘↵`, `Esc`.
- **Focus:** merge opens on **Cancel**, so the `Enter` that opened it, still held down, does not merge; it does not close while the merge is on its way. Finish opens on its next step (`data-autofocus`) and gives the focus back on close. `Tab` stays inside.
- **Unsent:** the submit dialog counts the comments, replies and edits that were written but not sent; **View comment** closes it, keeps its text and verdict, and goes to the first one.
- **Windows** (React, `window.tsx`, the frame of the three below): one that throws while it is drawn leaves the page drawn and in use, and is tried again on the next draw. One that throws in a change of its own state leaves its empty overlay over the page until the next draw or `Esc`. `Esc` closes a window alone, also under the stack preview.
- **Shortcuts window** (React, `keys.tsx` in the frame of `window.tsx`): one element over redraws, so its focus, scroll and search stay. No review key acts while it is open. `Esc` or a click elsewhere ends the wait for a key, a key in use is refused with the reason, and the focus stays in the row.
- **Cursor features window** (React, `cursor-settings.tsx` in the same frame): the picture follows the row under the pointer or the keyboard, one at a time, and is hidden from screen readers; the text beside it describes the row. A switch acts and saves at once, and goes back if it was not saved. The numbers below are of the same row; the usage record is read only when the window opens or the record changes, and its switch is outside the six.
- **Editor settings window** (React, `editor-settings.tsx` in the same frame): the sample follows the setting under the pointer or the keyboard and each choice, and is hidden from screen readers; the text beside it describes the setting. The window keeps its height, so no choice moves the controls. `F` and `M` work in it. A choice acts at once on the review behind it, where the code being read stays.
- **Tab of a commit** (React, `commit-tab.tsx`; no dialog, but it takes the whole page as the Open PR form does, without a review): opened from the line history by a double click on a commit, its button or `Enter`. `,` and `.` go to the older and newer commit, and the code on screen stays until the next one is ready. The switch between the commits of the line and those of the file keeps the commit on screen. The arrows, `Page Up`, `Page Down`, `Home` and `End` read the code; `Esc` does nothing. After a tab return the commit, the switch and the scroll are as they were left, in Orca's view state.
- **Kept:** the submit text, the chosen verdict and the armed **Discard**; the dialog is open again after a tab return.
- **Said:** hand-off result and refused write (`role=alert`, `data-say`).
- **State:** finish reads `review`, `prefs`, `currentLine`, `handoff`, `sending`. Submit and merge read and write `desk`, `merge`, `busy`.
- **Scenes:** `review-dialogs`, `finish-dialog`, `finish-command`, `gh merge`, `gh resolved-thread`, `answer-recovery`, `welcome`, `gh submit-unsent`, `keys-window`, `history-window`; the chosen verdict after a return: `gh draft-owner` (to the review), `return-read` (to the tab).
- **No scene:** none found.

## Open pull request, Get Started and agent picker

- **Drawn by:** one React tree for either launcher document, in `editor/launcher.tsx`. A picker opened from Get Started uses a portal in that tree. In the review it is a slot of the review's root. The browser popover keeps its anchor even if the review header moves.
- **Keys:** Enter uses the current open mode, or opens on GitHub when no local project fits. Esc clears the address. The project chooser moves with arrow keys and the selected project is sent to the worker. The picker keeps search focus as results come in, moves through the current rail or model rows with the up/down arrows, and gives focus back to its trigger on Esc. An effort change waits for key or pointer release before it is saved.
- **Kept:** an in-flight lookup cannot replace the preview of a newer address. A response or a change to the picker list keeps the field, selection and input composition. A new document starts with its own form state.
- **Scenes:** `pr-launcher`, `pr-launcher input`, `welcome`, `agent-picker`, `agent-choice` and `agent-picker-pr`.

## Code

- **Drawn by:** `renderDiff` in `diff.ts`: per file a head (React, `drawHead` in `file-head.tsx`, a slot of the review root in one `header` that stays, so a redraw keeps its elements. All heads, and the cards under them and in place of the code, are drawn before the code of any file, and a head only when something it shows changed, wherever that came from. One that throws leaves the others and the code of every file drawn; until the next draw it is empty, or as it was when one of its parts threw before React had it. It holds: fold button, status, line counts where they are known (`countsOf`; `BIN` for a binary file, with the size difference of a picture once its box has read it, which a narrow row leaves to that box), the button of its before and after pictures, a comment and a question on the whole file, **Viewed**, **Open**) and a Monaco diff editor, with the edges and the button for skipped lines on the `@@` rows (React, `gap-row.tsx`, one portal of the review root per file; `gaps.ts` keeps the drag, the lines, the colour of the row and where it stands), with the explanation dots and their picker (React, `line-tools.tsx`; in the head when their line is not on screen), the changed-behavior notes and the tools on a selection (React, `line-tools.tsx`, placed by `commentWidget`). Monaco keeps the selection, coordinates and reading marks. `symbols.ts` adds go to definition, usages and the type of a name the pointer rests on, `line-history.tsx` (React) the history of selected lines, `line-note.tsx` the text at the end of the line the caret is on, with its card (React), `reach.ts` the one at a changed export that is used, or a changed package that is imported, outside the review. `moved.tsx` paints moved code blue and puts a title above each end (React, `drawIn`; its line is part of the text, `shownFile`), and `forms.tsx` draws the row in place of folded formatting changes or above their opened lines, in Split on both sides (React, `drawIn`).
- **Compact history diffs:** React draws the author button, row numbers, signs, changed words and syntax spans. Monaco supplies the colours and places the author marker.
- **Keys:** `J`, `K` (finding, or file in the files tab), `⇧J`, `⇧K` (file), `S` (layout), `⇧S` (layout of one file), `V` (viewed), `O` (open), `M` (marks). `F12` and `⌘`-click go to a definition, `⇧F12` lists usages (held down it does not step on), `⌥F12` shows it in place; in the list `F4` steps on, `Enter` opens, `Esc` closes. The back and forward keys return (`historyKey`), from the other end of a move too. `⌘K ⌘I` shows the type of the name at the caret, pressed again it moves into the box; `Esc` closes that box alone. `T` opens the history of the lines, with the arrows, `Home`, `End` and `Esc` in it. After a return from a commit's tab it is open again, with the keyboard on that commit at the same place. `Tab` from the code reaches the text at a line's end; the one at a changed export opens its usages with `Enter`, the one at the caret's line its card; `Esc` closes that and goes back to the code.
- **Focus:** a folded or opened file keeps it on its name. `Esc` in a box on the whole file gives it back to the button that opened it. The picker of the dots opens on its first row and gives it back. A press in the title of moved code moves it to the place in the title at the other end, and the back key returns it. A press on what changed on the way leaves it there for the next one, also with the title out of view. `Enter` and `Space` on the row of formatting changes toggle it and keep the keyboard on the row. A selection over a row opens it once the pointer is up, and takes in its lines; the end that was moved stays where it is on screen. So does the line where a drag of the `+` over a row began, unless its box would be out of view. `Enter` on the button that opens all skipped lines of an `@@` row gives the first of them the keyboard; an edge of the row keeps it while the arrows, `Page Up`, `Page Down`, `Home` and `End` move it, and gives it to the button when no line is left to show.
- **Kept:** the elements on an `@@` row stay the same ones while lines open, wait or close, so an edge keeps the pointer and the focus. So do the cards of the file, with a box's text, caret, focus and composition (`placeZones`); of several cards at the end of the file, the one with the focus, or else the first. A card that a drag cuts (`cutCards`) is whole or gone when the drag ends, however it ends; until then all of it but a box with the focus is inert, and what comes for the card shows by that end. A row of formatting changes stays open for the session until it is folded again or **Formatting changes** in Editor settings is changed. So does a block of moved code that was opened, with **Moved code** there. So does the choice in a file's head to show its hidden formatting changes or its hidden moved code. Skipped lines that were opened stay open until a new commit or a switch to another file tab (`gaps.ts`); the place being read is kept by the line's own number. Each editor lives on while its file has the same content, so its selection and scroll stay. What is read stays at its place while files above change height. A file folded or Viewed is open while its fix waits, and the fold the person set stays theirs (`openForFix`).
- **Pictures:** the box of before and after pictures under a head (`screens.tsx`) is one element, drawn again in place, so a result that comes in takes no press, focus or scroll. Its height is fixed, so a picture that arrives moves no code, and it is read only near the screen. A result never moves a control or the picture shown to another place; under **Changed**, one that turns out the same stays until the person goes on. The choice of **Changed** or **All** is the review's. At full width the arrows go on over the files and keep the focus, every picture is compared until it closes, and the way back is the file of the picture shown. Side by side dims both images around the changed areas. The after image highlights changed pixels in green. Each switch keeps its state as you page or open another file in the review. Long images scroll together to their first change. Opened from a head that sticks, the diff goes to it; closed, the code stays. With a story and no pictures, the same box holds how the Storybook is built, the note, the progress and the end of a run (`make-screens.tsx`); none of them, nor the button that comes a second after the review, moves the code.
- **Markdown preview:** the head's **Code** and **Preview** switch changes the body below the file comments. **Code** opens by default. The choice holds across redraws and new commits of the same review. **Preview** reads the file on demand. Going to a finding, a thread or a line opens **Code**. Line comments are written there.
- **HTML preview:** the page (`page.tsx`) is read, asked for and run only after **Preview** was chosen, and **Code** removes its frame. A frame that is drawn again, or moved with anything but `moveBefore`, starts again. So it stays through every redraw, another side, full width and a new commit, until what it shows is another page. Until then the old one shows. Its list and buttons belong to the commits it was made of: once the review shows others, a press does nothing and says so. A choice that a new commit cuts off says so too, or what came of it when it was stored already. When it comes, or its list grows, the line being read stays (`keepRead`). A package or a file of another site loads by its button only, or because the person always allows its site in this repository; the choice holds for a new commit, and a site that comes later asks. Taking one back counts at once in every open preview of the repository, and what was loaded with a plain Load stays. The list (`page-list.tsx`) keeps what was folded. After a press in it the focus goes to the row that has that place by then, and back to the button of a menu that closes. What stopped a module is the page's word, shown as text. The page reaches nothing: the frame's sandbox and policy (`page-guard.ts`) are held by the attempts in the scene.
- **Said:** a failed read of the lines once, in the bottom bar and not in every head, which has **Retry** (`linesNote`); a search for a name (`symbols.ts`). Each head is a heading, and cards inside Monaco are open to screen readers (`exposeZones`).
- **State:** reads `review`, `prefs`, `currentId`, `currentLine`, `focusMode`, `lineNotes`, `explanationMarks`, `walk`, `live`; its own `codeSel` is read by `cards.ts`. `symbols.ts` has 17 `let`, none read elsewhere.
- **Scenes:** `list-toggle`, `gh viewed-fold`, `symbols`, `reach`, `line-history`, `history-window`, `syntax`, `changed-behavior`, `explanation-dot-stack`, `explanation-toggle-copy`, `order review-md`, `focus-view`, `gh file-ask`, `gh title-line`, `gh held-file`, `file-keys`, `moved`, `formatting`, `gaps`, `gh screens`, `file-heads`, `review-cards`, `markdown-preview`, `html-preview`, `html-modules`, `html-sites`.
- **No scene:** none found.

## Cards

- **Drawn by:** React for a finding (`finding-card.tsx`) and a note (`note.tsx`), placed by `placeZones` in `diff.ts` as Monaco view zones. In split view each card has an empty twin on the other side.
- **Keys:** `A`, `D`, `R`, `1` to `9`, `E`, `C`, `?`, `U`, `X`; `↑`, `↓` and `Enter` on the resize handle; `⌘↵` and `⇧⌘↵` in the box. From another box, or with the card off screen after a return, the first press only goes back to the finding.
- **Focus:** a decision moves on to the next undecided card without a scroll jump. After the last one the card closes, none opens by itself, and the focus goes to the finish button, or to the finding's row while that button is off (`closeLast`). `focusCurrent` gives the card the keyboard.
- **Kept:** the card body's scroll, or its end while an answer comes; the height the person chose (`card-height:`, `resizeFindingCard` in `cards.ts`); the text, caret and scroll of the open box (`mode`, `draft`, `keepScroll`).
- **Said:** the finding on every move, an answer, a waiting answer.
- **State:** reads and writes `review`, `mode`, `draft`, `currentId`, `selected`, `openTexts`, `handoff`; reads `live`, `walk`, `cursor`.
- **Scenes:** `finding-answers`, `finding-height`, `finding-range`, `finding-thread-width`, `answer-agents`, `answer-recovery`, `decision-autosave`, `last-decision`, `drag-explain`, `explanation-dot-stack`, `remark-keys`, `answer-place`, `hidden-box`, `new-card`, `picked-findings`.
- **No scene:** none found.

## GitHub threads

- **Drawn by:** React: a thread and its comments (`thread.tsx`); a question card with the edits proposed in it, the box of a new comment or question, and the note of a changed behavior (`questions.tsx`). They are zones from `hub.zones`.
- **Keys:** `C` on a line writes a comment; in a box `⌘↵`, `Esc` and `Tab` (suggestion). `Esc` in an empty question box gives the reply box back. Text boxes stop every other key.
- **Focus:** `focusKey` names the box that takes it when drawn; `focusSoon` gives up when the person has gone on (`focusEpoch`).
- **Selection:** the newest one has two icon buttons at its end, comment and question (`?`), each with its own draft. A question box starts with the icon of the agent that gets it, empty until that is known (`askMark`).
- **One box:** a thread shows one question box or its reply box, never both; the reply box is one line meanwhile, and no typed word is lost (`showBox`, `askBoxes`).
- **Resolve** on the diff, pressed at the end of a long thread, brings its folded row into view (`keepFolded`) and takes the focus.
- **Questions:** one on its way is kept when the tab goes, and its outcome is asked for on return: its card, or its box with the text and why (`pickUp`). One about a whole file opens under the file's head.
- **Pictures:** one attached to a comment loads near the screen, in the room its size gives; one that arrives above the reading place does not move it. One that cannot show stays a link (`showPicture`).
- **Kept:** each review round's `desk` (texts, open boxes, question cards, verdict), over a refresh to a new head and in the worker's memory while the editor tab lives.
- **Said:** an answer, a suggested reply, an edit that waits for approval, sending.
- **State:** `desk`, `threads`, `posts`, `load`, `busy`, `picked`, `focusKey`, `viewed`: 85 `let` in `github.ts`, 2 of them read elsewhere. It calls the rest through `HubHost`.
- **Scenes:** `gh draft-remount`, `gh box-space`, `gh change-approval`, `gh line-answers`, `gh optimistic`, `gh saved-at-once`, `gh reply-suggestion`, `gh finding-ghost`, `gh review-md-draft`, `gh thread-scroll`, `gh thread-steady`, `gh selection-marks`, `gh threadask`, `gh one-box`, `gh answer-look`, `gh pictures`, `gh select-buttons`, `gh ask-mark`, `gh draft-owner`, `gh file-ask`, `gh ask-kept`, `gh ask-left`, `gh redraw-press`, `gh thread-foot`, `pr-intent`, `sent-composing`, `box-scroll`.
- **No scene:** none found.

## Walkthrough

- **Drawn by:** React, `walkthrough.tsx`: the part above the code (`showNarration`), the choice among several files, the changed lines and the failure while a file is read, and the note in its view zone. `renderWalk` and `showStop` in `walk.ts` say when, and have the Monaco editor, its motion and the scroll and focus of the questions. Put in as given: the chip of a changed file, **Open file**. All elements are new each time, but for an open ask box and the list of files (`drawOver`).
- **Keys:** `Space`, `→`, `←`, `Esc`, `E`; `?` asks about the step. In an answer's trail only `Esc`. A list of files takes its own keys while it has the focus.
- **Focus:** it stays in the walkthrough from step to step. Closing goes back to the code at the place it was opened from.
- **Shortened path:** when several files match a cited one, the likeliest opens, and a line above the code names it, says how many match and lets the person take another; that choice is kept (`showMatches`, `picks`).
- **Kept:** step and place over a tab return; a press on **Next** survives a redraw between press and release (`waitsForText`). The code still arrives at the step when its file is read again on the way (`layoutWalk`).
- **Said:** the step through `data-say`, except while the walkthrough is hidden.
- **State:** `walk`, `walkStop`, `walkEditor`, `live` are read by other files, `walk` all over `main.ts` and `cards.ts`. It reads `review` of `main.ts` throughout.
- **Scenes:** `walk-question`, `walk-question-local`, `walk-bubble`, `walk-return`, `walk-anchor`, `walk-glide`, `walk-motion`, `walk-decide`, `walk-first-retry`, `walk-pr-import`, `reading-place walk`, `step-selection`, `gh line-answers` (a shortened path).
- **No scene:** the live tag of a note.

## Cursor

- **Drawn by:** `editor/cursor/`: layers over the page, placed from `data-anchor` names and Monaco coordinates.
- **Keys:** `H`, `M`, `L`, `Esc`; `Enter` jumps to what the guide points at; on a remark `Tab` opens it, then goes to its quote.
- **Focus:** it takes none, except the quote of an opened remark and View settings.
- **Kept:** tutorial and level in `orca.storage` and settings; the guide starts by itself only once, also when it was left early; the last shown cue is not said twice (`guideSaid`).
- **Shown once:** an answer is open in its card, or in the bubble while the card is out of sight, never in both (`inSight`). It counts as read only while the window has the focus.
- **Turned off:** a feature that is off shows nothing and asks nothing, from the moment its setting changes (`setOff`); until the settings are read, all of them are off.
- **Counted:** what comes up and what the person does with it, with `saw` and `did` ([usage record](reference.md#usage-record)).
- **Said:** the tutorial's text.
- **State:** its own only; it reads the review through `CursorHost`. **Every other zone owes it its `data-anchor` names.**
- **Scenes:** `remark-keys`, `explanation-toggle-copy`, `view-settings`, `answer-place`, `cursor-off`, `keys`, `focus-view`, `gh selection-mark-group`.
- **No scene:** the tutorial from its first to its last step (`tutorial-once` covers its start).

## Feature guides

- **Drawn by:** React in the review root (`editor/guide.tsx`). The map card anchors to **Expand map**, stays beside it on scroll, and waits while the tour, another cue, a dialog or an input is active.
- **Keys and focus:** Esc closes a visible card and stops there. The card leaves focus, scroll and the cursor in place. Its text is announced once.
- **Kept:** `guides` in `orca.storage`. The worker serializes claims across review tabs and saves a claim before a card can appear.
- **Scene:** `guide-card`.

## Order of the move

1. **In parallel, each in a PR of its own:** bottom bar (moved), hint line (moved), header (moved), left list (moved), finish dialog (moved). Each has one place in the page and is drawn from `render()` by one call, so none waits for another.
2. **In parallel too, from one base branch (all moved):** cards, GitHub threads, conversation, walkthrough, submit and merge dialogs. They share the text boxes (`mode`, `draft`, `desk`), the focus rules and `placeZones`, and a thread is drawn in two of them at once. Their common ground is in React ([who owns what](#who-owns-what-in-a-zone-in-react)): focus, text and height have one owner, whichever way a part draws itself.
3. **The code** stays as it is: Monaco draws it. Only its file heads are in React.
4. **Last, or not at all:** the cursor. It draws no controls but View settings, and depends on the others only by anchor names.
