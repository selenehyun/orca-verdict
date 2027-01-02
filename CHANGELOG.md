# Changelog

## Unreleased

- **View as tree** in the **Files** tab groups files into folders within the reading order. Verdict remembers the view and each review’s folder folds.
- Fixed a press on a step or a box of the review map doing nothing while the code still scrolled from the last jump.

## 0.22.0

- **Potential issues** marks up to three added lines in yellow, each with a reason you can open to see the evidence. Turn on **Potential issues** in **Cursor features** to check TypeScript, JavaScript, Svelte and Vue in pull requests. The check is off by default. It reads the diff, repository rules and related code such as callers and tests, and can fetch the pull request’s code and read files beyond the diff. It uses your Claude login and tokens. It can miss problems, and a mark can be wrong.
- **Questions wait while the agent works.** A question about code or a finding stays open while the agent works on it, and so does a request in the filter box of the PR sidebar. Verdict shows how long you have waited or says that the answer is taking longer. **Cancel** on a finding or in the filter box stops the wait. If the agent’s session finishes without an answer, a question about code offers **View in session** and one about a finding offers **Try again**. A new review round also waits as long as its agent works.
- **Expand all files faster in large reviews.**
- In a narrow review, choosing a file or following a link to code closes the list to give the diff room. Reopen the list to return to its tab and scroll position.
- Going through many other PRs no longer drops the unsent drafts of a PR tab. With Orca 1.4.324 or newer, each tab and split pane also keeps its own when the same review is open more than once. If a comment reaches GitHub after you leave the tab, its draft is gone when you come back.
- A toast tells you when Verdict cannot read how you left a review or cannot read the **Cursor guide** setting. Verdict keeps the saved view for the next opening and turns the guide off in that tab until it can read the setting.
- The Markdown preview respects the pixel sizes the file gives its images. When only the size changes, it shows the original outlined in red and the modified size in green.
- An image that could not be read in a comment or Markdown preview leaves a dashed frame or a small icon. Use **Try again** to retry failed images.
- Image and HTML comparisons use **Original** and **Modified** in place of **Before** and **After**. The setting is now called **Original and modified images**. Text you have yet to send is called an **Unsent draft**, and the button for a new review guide says **Propose REVIEW.md**. **Viewed** names the GitHub mark you set by hand, and **Seen** names a file opened in a local review.
- Fixed the line or comment you were reading moving as the list opens or closes, or the code jumping when a hidden review tab returns after a change in height.
- Fixed a lost GitHub response sometimes making **Submit review** report success for a review with a different summary. The dialog also stays open and locks your verdict and summary until GitHub answers.
- Fixed links to definitions sometimes staying underlined after you let go of the shortcut key or move the pointer out of the code. The underline that marks uses of a name now has straight ends.
- Fixed moved code near the top of a diff sometimes getting its syntax colors only after it arrives at its other place.
- Fixed partial answers in finding cards losing their notice and **Try again** after reopening the review.
- Fixed the PR sidebar sometimes losing a loaded page when two repositories load more at once. Large reviews also keep the remaining pages of comments and **Viewed** marks when many tabs read GitHub together. If the PR changes while its file list is loading, Verdict reads the list again.
- Fixed Verdict sometimes overwriting saved review state when Orca refused to read it, or starting the agent cursor although it was off.
- Fixed missing types for nested pnpm projects that use dependencies declared at the lockfile root, and usage-limit messages showing an old reset date as a future one.
- Fixed answer and fix notifications disappearing when many reviews are open or appearing twice when another tab opens the same review. On Windows, saving also waits briefly when another program has the file open.
- Fixed links that fail to open in the browser leaving you without feedback. A toast also tells you when a PR in a stack could not be opened.
- **Orca asks for approval again on this update.** Verdict adds one setting, **Potential issues in new code**, and asks for no new access.

## 0.21.0

- **Large reviews and many files open faster.** The code on screen appears first when you open a review, open **Files** for the first time or expand all files. The other files follow. In a large review, comment and question boxes open faster while the list is closed, and a refresh from GitHub with a new commit holds up the page for less time.
- **Keep reading an answer while its steps arrive.** When you ask about a finding, the answer stays in its card instead of giving way to the step-by-step explanation at the first step. Press **Follow walkthrough** to go through the steps, even while more are coming.
- Scrolling through a large Split diff is smoother.
- Changing a filter or the sort in the pull request sidebar now always asks GitHub for an update. Recent rows stay on screen until the whole new list is in. **Refresh** shows loading rows until its list arrives.
- GitHub comment boxes show when they are sending and, if that fails, the reason. Your unsent draft stays in the box. Editing a comment in a thread opened with **Open wide** brings the whole box into view.
- In narrow file headers, the **Changed behavior** count appears under the file name, with room set aside so the buttons and code stay in place when it arrives.
- Fixed the comment, question and line history buttons sometimes falling out of sight when you select code on an overflowing line.
- Fixed the code you were reading sometimes moving when a refresh from GitHub brings new code.
- Fixed a finding’s **Ask** and **Comment** buttons turning into one button for a moment during a refresh from GitHub.
- Fixed the skills popover and **Cursor features** controls moving under the pointer when their contents arrive.
- Fixed the **Finish review** buttons moving when its summary changes.
- Fixed `Tab` leaving the merge confirmation or the **Submit review** dialog, and `Esc` failing to close it after a click on the title.
- Fixed the text you were reading in a finding jumping when the answer starts, and text in a Markdown preview moving as a picture loads.
- Fixed the agent cursor putting labels over the code for rows of the closed list.
- **Orca keeps your approval from 0.20.x and 0.19.0.** This release asks for no new access. If you come from 0.18.x, Orca 1.4.285 or newer also keeps your approval. Earlier supported Orca versions ask again because the **Automatic PR review opening** setting was reworded in 0.19.0. If you come from 0.17.0 or older, Orca asks for approval for the settings added since your version.

## 0.20.1

- **Switch between Unified and Split without waiting for the whole diff.** The files on screen change right away and the other open files follow. With 120 open files in a sample review on one Mac, the files on screen changed in about 0.1 seconds instead of 3.3.
- Fixed double-clicks in **Cursor features** and **Shortcuts** sometimes pressing a second button that moved under the pointer.
- Fixed the line you were reading sometimes leaving the screen when you switch between Unified and Split.
- **Orca keeps your approval from 0.20.0 and 0.19.0.** This release asks for no new access. If you come from 0.18.x, Orca 1.4.285 or newer also keeps your approval. Earlier supported Orca versions ask again because the **Automatic PR review opening** setting was reworded in 0.19.0. If you come from 0.17.0 or older, Orca asks for approval for the two settings added in 0.18.0.

## 0.20.0

- **Read types wherever TypeScript knows them.** Rest the pointer on names and on `this`, `super` or `new` in TypeScript or JavaScript. Verdict shows the best type it can tell and says so when it comes from a package that is missing or installed in another version. An info icon marks Verdict’s note just under the type, above the code’s documentation.
- **Download missing npm types (beta).** Turn on **npm type downloads (beta)** in **View settings → Cursor features** and confirm the first time. It is off by default. Verdict shows what it knows first and updates the same box if it finds a better type. If it cannot finish, the box says why. Only `registry.npmjs.org` receives package names and versions and sees your IP address. Verdict skips packages in the repository owner’s npm scope and workspace packages. Names of other private packages can be sent, including in private reviews. Verdict keeps declarations and package manifests in its local data folder. Turning the beta off clears that cache. [Read what is sent and stored](docs/reference.md#npm-type-downloads-beta).
- **Follow the review list as it moves.** The list and code slide together when the list opens or closes. Accepting or dismissing a finding moves it into **Decided**, and **Undo** brings it back. File groups and rows move into the review order as it arrives. When sections fold or a skill filters the list, nearby rows make room or close the gap. The current row mark, tab underline and progress bars move to their new positions.
- **See files and cards open in place.** Opening or folding one file slides its code and the files below it. An open finding or resolved comment grows from its heading and moves the code below it. A conversation entry grows over the code with **Open wide** and shrinks back when you return. Long comments and the **Cursor guide** and **Guides** sections slide open and closed. With reduced motion, these changes are immediate.
- **Keep reading while a preview loads.** Markdown and HTML leave the code in view until the preview is ready, then fade to it. A reply box or code search in use keeps focus until you leave it.
- The first guide card moves from one step to the next. The marks for the chosen layout and guidance level slide to the new choice, and a dismissed or expired toast slides away.
- A line or file’s arrival highlight fades away. Changed pixels fade in and out in image comparisons, the picker for saved explanations fades in, and the fold-all arrow turns.
- The sidebar’s filter box types examples at the pace of a fast typist and pauses between them. Your agent chooses them from counts of the list, such as how many PRs are drafts or have failing checks. Only one window types at a time, and with reduced motion the examples appear whole.
- Fixed screen readers sometimes repeating the status of an image comparison when its highlight is drawn.
- Fixed a new image run losing the previous before and after images if it stopped before the replacements were in place.
- Fixed old code snippets in the wide conversation losing their horizontal scroll position when a new commit arrives.
- Fixed the first finding in Unified jumping briefly as deleted lines appear when a review opens.
- Fixed other changes losing their red and green marks or deleted lines briefly when you open or fold formatting changes.
- Fixed clicks on saved explanations in the gutter sometimes missing while GitHub comments refresh.
- Fixed a scrollbar on just one side of a Split diff covering the last line of a file and making the code stay still when you first scroll back up.
- **Orca keeps your approval from 0.19.0.** This release asks for no new access. If you come from 0.18.x, Orca 1.4.285 or newer also keeps your approval. Earlier supported Orca versions ask again because the **Automatic PR review opening** setting was reworded in 0.19.0. If you come from 0.17.0 or older, Orca asks for approval for the two settings added in 0.18.0.

## 0.19.0

- **Read changed behavior in the diff.** Press **Changed behavior** at the end of a line or in the row below it. **Before** opens under the old code and **After** under the new code, or one under the other in Unified. A bar marks the code when the agent named its lines. The count in a file’s header opens the first note and goes on through the others, even when the file is folded. Press **Ask** beside a description to ask about the change.
- **Open the PR review you already started.** Opening a pull request from the sidebar, with a command or with **View without checkout** takes you to its existing local review, and a toast names the workspace if it is another one. **Open as local worktree** still starts a review in the new checkout. If automatic PR review opening is on, Verdict reopens the existing review in the background when Orca creates a workspace for the PR.
- **Go through only the images that changed.** **Changed** is on at first. **All** brings back the others in their usual order, with those that come out differently on each run. **Open wide** goes on through the whole pull request, and `Esc` returns to the file of the image on screen.
- **Choose how Markdown and HTML open.** Under **Markdown / HTML default view** in **Editor settings…**, choose **Code**, **Preview** or **Last chosen**. Hold Shift while choosing a view in a file’s header to switch all files with a preview in that review. Folded files stay folded.
- **Sort pull requests in the sidebar.** Open the current order at the right of the filter row. Choose **Recently updated**, **Least recently updated**, **Oldest opened** or an order you saved by asking in words. It applies within each project. Use the pencil in the filter list to rename or remove a saved order.
- **Learn the review controls where they appear.** Tips can appear for moved code, skipped lines and Go to definition, at most one a day. If you are new to Verdict, a first guide points out the list, code selection and where to submit, and tips for the review order map and pending comments can follow. If you used Verdict before, press `H` for the first guide. **Guides** in **View settings** replays the ones available in the review.
- **See review confirmations in toasts.** They appear above the bottom bar and spread out when you point at them or focus a button. A toast for a single decision names the finding you decided on. **Undo** on the newest decision takes back all of it, also when you decided on several findings at once. Scrolling over a toast scrolls the code or list behind it.
- **Expand or collapse all files** above the diff with one press. GitHub **Viewed** marks stay as they are. A folded file’s title says why it is folded.
- **Examples in the pull request filters.** When you open the filters, Verdict asks your agent CLI for short examples of requests and types them in the empty box. This uses your agent’s tokens. It pauses while you type, and reuses examples it already has for the same situation. With automatic agent selection, examples and requests switch to the other agent at a usage limit.
- A review disconnects from the shared type server (beta) five minutes after its last type or definition lookup, and reconnects at the next one.
- If the shared-tsserver you installed doesn’t start or doesn’t work with this version of Verdict, turning on the shared type server (beta) now offers Verdict’s own download if you don’t already have it. Before, it only asked you to update yours. Once yours works, Verdict uses it again.
- Fixed the shared type server switch sometimes ignoring a press while an earlier change was being saved or settings were loading.
- Fixed hidden GitHub comments folding again and open explanation pickers losing focus when an agent writes to the review.
- Fixed the question box opening out of view when you press `?` after scrolling down a long finding card. The first `1`, `2`, `3` or `Enter` now asks the question.
- Fixed a tooltip opened with Tab disappearing when the review redraws under a stationary pointer.
- Fixed the bottom of the diff slipping below the toolbar in short review windows.
- Fixed the code you were reading moving when you return to a review and its GitHub comments arrive late.
- Fixed explanations for selected walkthrough titles opening out of view. The card opens under the selected title, and moving to another step clears the selection.
- **No new access from 0.18.2.** This version adds no permissions and no settings. It only rewords the setting that opens a PR’s review in a new workspace. Orca 1.4.285 or newer keeps the approval you gave. An older Orca asks you to approve the update because of the new wording. If you come from 0.17.0 or older, Orca asks because of the two settings that 0.18.0 added.

## 0.18.2

- **The shared type server (beta) no longer updates itself.** Each Verdict version names the exact server version it downloads. When a later Verdict names a newer one, **Update** in **Cursor features** fetches it. If an automatic update left you with another version, Verdict asks before it downloads the named one. A server you installed with npm works as before.
- Fixed the two sides of a Split diff jumping apart for a moment as you drag skipped lines past a finding that covers several lines. They now stay level.
- **No new approval from 0.18.0 or 0.18.1.** This version asks for no new access and adds no settings, so Orca keeps the approval you gave. If you come from 0.17.0 or older, Orca asks you to approve it because of the two settings that 0.18.0 added.

## 0.18.1

- **Comments and findings appear as you drag over them.** When you drag an edge of skipped lines past one, it is uncovered as far as you drag, instead of leaving an empty space. When you let go, it opens if at least half of it shows, and closes if not. One taller than the view opens once it fills half of the view.
- A comment box you are typing in keeps the keyboard while you drag an edge of skipped lines in the same file.
- The shared type server (beta) can use TypeScript settings inherited from installed packages. Before, Verdict’s own search answered in such projects.
- If a dialog, menu or settings window can’t be drawn, the rest of the review keeps working.
- The question before deleting a comment no longer closes by itself when an agent writes to the review.
- **No new approval from 0.18.0.** This version asks for no new access and adds no settings, so Orca keeps the approval you gave. If you come from 0.17.0 or older, Orca asks you to approve it because of the two settings that 0.18.0 added.

## 0.18.0

- **Fold or hide moved code.** Choose **Fold** or **Hide** for **Moved code** in **Editor settings…**. Lines changed on the way always show. With **Hide**, a file’s title says how many lines are hidden, and a press shows them.
- **See what changed in before and after images.** **Side by side** dims both images around the changes and marks changed pixels in green on the after image. Turn off **Highlight** above either image for its original colors. This replaces the **Changes** view. Very tall images open at the first change, and changed images come first once all are compared.
- **Less noise in image comparisons.** Small color differences and blended edges are left out in every image format. Point at the position, such as **1 / 3**, to see how many images changed.
- **Shared type server (beta).** On macOS and Linux, turn it on in **Cursor features** to look up types and definitions with one local server for all reviews, which uses less memory when several are open. Verdict asks before it downloads the server and then updates it by itself, or you can install it yourself with `npm install -g shared-tsserver`. It is off by default.
- **Types and definitions with other package versions (beta).** With the shared type server on, turn on **Symbol lookup with mismatched packages** to use the installed packages when they differ from the pull request. A note says that they differ. It is off by default.
- **Steadier Storybook images.** Verdict holds animations and videos still before it takes a picture, and tries again when that fails. If one side of a story still can’t be captured, that side says so and the other images stay.
- Fixed the keyboard staying in the code when **Line history** is opened with its shortcut right after `Esc`.
- Fixed the page losing the caret when a selection made with the arrow keys opened folded formatting changes at the edge of the screen on a slow computer.
- Fixed moved code losing its titles in Unified when the text of a file got shorter.
- Fixed missing **Images** and **Make before/after images** buttons when a review was in two workspaces and its file was picked after the tab opened. They now appear without opening the tab again.
- If one part of the review screen can’t be drawn, the other parts keep working.
- **Orca asks you to approve this update** because it adds two settings: one for the shared type server and one for lookups with mismatched packages. Both are off by default. Verdict gets no new permissions.

## 0.17.0

- **Review and merge stacked pull requests.** Switch layers from the review header, or see the whole stack in Conversation, where each row can show a blocker or say that the pull request is outside the merge. Long titles and branch names stay within the list.
- **Make a stack from related pull requests.** For eligible pull requests, choose **Preview stack** under the merge action. Check the order and target branch, and leave out upper layers before creating or extending the stack.
- **Find closed pull requests in the sidebar.** Enter a number or URL for an exact match, or search the listed projects by text with open results before closed ones. Filter by state, merge date or close date.
- **See code change as it moves.** With reduced motion off, short blocks can show added, edited and removed lines changing as they move. Distant jumps to findings, cited lines or files can also glide into place.
- **Drag to open and fold skipped lines.** Drag either edge of the blue `@@` band in either direction, then drag back to fold. You can also move an edge with the arrow keys or click it to open up to 20 lines.
- **Choose which formatting changes to fold or hide.** Pick the kinds in **Editor settings…** and see a preview. Press an expanded row to fold it again, or press a file’s hidden-line count to show its hidden changes.
- **Reading switches in Editor settings.** The same window brings together **Focus view**, **Who last changed a line** and **Explanations**.
- **White space folds in every language.** A row marked **Only indentation changed** can include changes to what Python or YAML does. A Markdown table widened by one longer row can now show just the rows that changed.
- **See where changed exports and packages are used.** With a local clone, a changed export or a package whose version changed or that was removed can show a count of uses outside the pull request. Press the count to see those places first.
- **Follow imports to stylesheets and other text files.** Go to Definition follows supported imports, including stylesheet and SVG aliases, and takes CSS module classes to their rules. SCSS, Less, MDX, Vue and SVG have syntax colors.
- **See when a type lookup is working.** A slow hover shows that it is looking up the type. If the reviewed commit is missing, a type or definition lookup can fetch that commit from GitHub.
- **Track review progress in the header.** See decisions and findings waiting for the agent with the list closed. The Files panel counts pull request files marked **Viewed**.
- **See when a sent review is done.** Once its fixes and replies are in, the header shows **Done** and offers another review. Use **Retry** after two minutes if questions are still unanswered, the agent has stopped and there are no new decisions to send.
- **See progress while Verdict looks for repeated review remarks.** **Review skills** shows the current step and elapsed time, then the count of suggestions and a link to the proposal when one is ready.
- **Clearer comment and question boxes.** Close a new box with the top-right ×, and ask the agent from a separate box in a GitHub thread. Your comments have edit and delete icons, and deleting asks you to confirm.
- **Orca controls in more places.** Menu and fold icons, text buttons, skill chips and card controls use Orca’s look. A handle and labels make the two sides of an image swipe easier to tell apart.
- Fixed skipped lines opening as blank rows. They open once the file text is ready. If the text can’t be read, the band stays folded and says why.
- When a new commit removes the line for an open comment, closing the box uses nearby lines to restore the caret.
- Fixed the reading position moving when a thread folds in Split. New comment and question boxes take the keyboard as soon as their fields are ready.
- Fixed Storybook image builds on macOS when Yarn finds a `.yarnrc.yml` in the home folder. If a checkout disappears during a package copy, Verdict tries another copy or installs the packages for the build.
- Fixed reopening the agent picker right after `Esc`. The picker leaves out OpenCode 2 chat models and uses the terminal default.
- The cost estimate stays hidden while it rounds to $0.00.
- Verdict skips folders inside known review checkouts when looking for programs on `PATH`.
- **Orca keeps your approval from 0.16.0.** Access, settings, shortcuts, commands, hooks, tools and the minimum Orca version stay the same. The description of the cursor’s usages setting now mentions uses outside the pull request.

## 0.16.0

- **Preview HTML and Markdown changes.** Choose **Preview** in the file header. Markdown can mark individual words in the rendered document. HTML runs as a page in a sandbox. Press its buttons, compare before and after side by side, or choose **Open wide**. Many scripts and ES modules run. Alpine and Vue templates in the page don't run.
  - Eligible npm libraries and files from sites you've always allowed can load automatically. Load one file, one kind, one site or everything that is waiting for your choice. **Load and always allow** applies to this repository on this computer. When a preview learns you used **Stop allowing** under **Loaded** to take back a permission its page used, it removes the page at once and shows a loading message until the rebuilt page is ready. See the [HTML preview rules](docs/reference.md#html-preview).
- **See the whole file of a commit in a tab of its own.** Open a commit from **Line history**. In the tab, go to the older or newer commit and choose **Changed this line** or **Changed this file**. Another commit of the same lines opens in the same tab. Back on the review, **Line history** reopens at the commit you opened, unless more than an hour has passed, the review has newer commits, or the history was on skipped lines you opened. Close the tab as any other.
- **Open the lines a diff skips.** The `@@` row opens all skipped lines or, for longer gaps, opens them 20 at a time. Once they're all open, fold them from the same row. Expanding them starts a file read only when you press. You can ask your agent about them. See the [skipped-line controls and limits](docs/reference.md#skipped-lines).
- **See what changed when code moved.** Both places show how many lines were removed, added or edited, with their own line ranges when there's room. Press the count to go through the changes. Lines dropped on the way also appear in red at the new place. A highlight shows where you land when you jump to the other end.
- **Find types, definitions and usages in more JavaScript and TypeScript.** Plain JavaScript shows inferred types and goes to definitions from JSDoc, including JSX props typed there. A usages search follows plain CommonJS exports and `require` calls and says when some places couldn't be checked. Verdict can use a recognized published version of the project's installed TypeScript. It checks the requested range when it can read one and uses bundled TypeScript 6.0.3 when it cannot use the installed compiler. In large projects it can read more declarations when needed. If a type or definition is unknown and Verdict knows why, it says so. See [how Verdict reads types](docs/reference.md#definitions-and-usages).
- **Set the Storybook build command for a repository.** Choose **Make before/after images**, enter the command and output folder or ask an agent to propose them, then press **Run and make**. Verdict keeps them on this computer and can run a command automatically after you've run it yourself, for pull requests eligible for automatic images. Fixed package downloads ending early in the macOS build proxy.
- **This review came with the branch.** When a review file that git tracks came with decisions or comments in it, a line under the header and the status item tooltip say so. For example, “This review came with the branch: 3 decisions and 1 comment in it.”
- **Keep your reading place when switching tabs.** A review returns to where you were, even if you switched tabs right after scrolling. Two split panes on the same review return to their own places. Both need Orca 1.4.324 or newer.
- **See binary files marked BIN.** If Verdict cannot tell the line count, it leaves the count blank. Changed image files show how many bytes they gained or lost once their available sides have been read. See [before and after images](docs/reference.md#before-and-after-images).
- **Send a question about a finding with a button.** The question box in a finding’s card and in **Step-by-step** has an **Ask** button. `⌘↵` (`Ctrl+Enter` on Windows and Linux) still sends too. A double click on a send button no longer presses the button that moves up to its place.
- **Keep getting explanations and checks at a usage limit.** In **Auto**, a signed-in Codex can take over selection explanations, finding explanations and checks when Claude reaches its usage limit. If a finding explanation or check starts with Codex, Claude can take over too. The answer says who took over and when the limit resets, if known.
- **Get suggestions for REVIEW.md.** When a repository already has this file, Verdict looks for remarks you made in at least three separate pull requests. By default it uses your agent's tokens to look after you review 10 more pull requests by other people in that repository and submit or finish a review. Review any suggested sentences before keeping them, or choose **Notify only** under **Review skills** to start each search yourself.
- **See what each cursor feature does.** The six animations in **Cursor features** show how selection explanations, usages and definitions, answer bubbles, evidence, change summaries and suggestions for where to go next look in a review. Dialogs and the header's menus stay above the cursor.
- **Orca controls in the launcher and review.** The pull request launcher and agent picker use Orca controls, paired buttons sit together, and the review list has underlined tabs, a highlight when you point at a file, and a resize grip along the full edge. The review uses the theme background while it opens.
- **Opening a review.** Once Verdict starts listening for keys, it remembers navigation and view shortcuts pressed while the review opens and applies them when it draws. If you tried another review action, it asks you to try again. **Open as local worktree** says why it's unavailable when Orca has no matching project.
- **Orca keeps your approval from 0.15.0, 0.15.1 or 0.15.2.** The update adds no permissions, settings, shortcuts or tools. An update from 0.14.0 or older asks you to approve the eight settings added in 0.15.0.
- **Still open.** On macOS, Storybook image builds can still fail if Yarn finds a `.yarnrc.yml` in your home folder. A fix is being reviewed. Closing a comment can put the caret in the wrong place if a new commit removed its line and shifted the remaining lines.

## 0.15.2

- **Types, definitions, usages and folded formatting changes work again.** In the current version of Orca, resting on a name in TypeScript or JavaScript showed no type, going to a definition and finding usages failed, and rows of formatting changes opened again in every language. Orca now runs plugins in another program, which couldn’t start Verdict’s search.
  - **They now need Node.js 22 or later on your computer:** on your `PATH` or where Homebrew puts it. Verdict never uses one that lies inside the checkout under review. If it finds none, the bottom bar says so when you rest on a name. Formatting changes then stay open without a message.
- **Go to more definitions.** A name that the same file declares, such as a variable, a parameter or a function, is now found also when a package it depends on isn’t installed, or when the pull request is read without a clone. Before, Verdict said that its meaning is unknown. Its usages are found too. If Verdict can’t tell where an import leads, it goes to the import line.
- **Types before packages are installed.** Resting on a name now shows its type also when the project’s `tsconfig.json` extends one from a package that isn’t installed, such as in a new clone. Before, no type showed in such a project. Most types that depend on the missing settings still don’t show. In rare cases one can be wrong, such as that of a package with different types for each way of importing it. An attribute of a tag whose types are missing no longer shows the type of the value it is given.
- **See which findings a decision from the branch left out.** A new review leaves out findings that were already decided on the branch. If git tracks the file with the decision, so that it came with the branch, a line under the header now says how many findings were left out and names that file. Press it for their titles and places. Your own decisions work as before. The tooltip of Verdict’s status bar item also says when a self-review came with the branch.
- **No new approval from 0.15.0 or 0.15.1.** This version asks for no new access and adds no settings, so Orca keeps the approval you gave. If you come from 0.14.0 or older, Orca asks you to approve it because of the eight settings that 0.15.0 added.
- **Large reviews react faster.** In our test with 300 files, the next finding showed about 70 ms after `J` instead of 140, and with 1,000 files about 190 ms instead of 430. Decisions and answers show sooner too, and dragging the list wider is smoother.
- **Very large changes can be reviewed.** An agent’s review of a branch failed when its file passed 8 MB. It is now written, and the biggest files are listed without their lines. The agent gets a warning that says how many they are and names up to 20 of them, and the editor reads lines in while there is room. In a change of more than 16 MB, a finding can’t be on a file that no longer fits.
- **Pull requests with many pictures** open faster, and their pictures no longer use up the 60 files for which Verdict works out the lines when GitHub sends none.
- Fixed changes that were lost when two agents, or an agent and you, saved the same review or its decisions at nearly the same moment. Verdict now keeps both. If it can’t save, it says so, and decisions you submitted go back into the tab. **Restart agent sessions that were open before the update:** they still save the old way and can overwrite a change. So can Orca or another program that saves the file in the same few milliseconds.
- Review files, the record of your decisions and agents’ replies can now be read only by the user account that wrote them. Older files change the next time Verdict writes them. An agent that runs as another user, such as root in a container, now writes files that your own account can’t read. On Windows nothing changes here.
- Fixed very long lines, such as in generated files, that went whole to your agent’s model when you stayed on a change or asked for an explanation of a finding. That could cost many tokens or make the model refuse. Long code is now cut, and the model is told what is missing.
- Fixed the suggested reading order of a pull request with HTML or Markdown files, which could be made from only some of its files. An order Verdict already has for a commit stays until the next commit.
- Fixed the agent cursor’s mark on the lines of a finding, which didn’t show when the page had to scroll far to get there. It shows with **Cursor guide** on **Normal** or **Detailed**.
- Fixed the preview in the list of usages, which marked only the first use of the name in the file it opened with. It now marks all of them.
- Fixed questions and steps that hid why a file couldn’t be read. A question about a finding went to the model without the finding’s code, and the answer was a guess. The card now says why, and **Retry** reads the file again and sends the question with the code. A question to an attached agent goes as before, because that agent reads the files itself. A step said that its file wasn’t found; it now gives the true reason, and refreshing the pull request checks it again.
- Fixed decisions, undos and questions that looked saved in a review that Orca opened as read-only. The bar now says that it wasn’t saved, nothing looks decided, and the text of a question stays in its box.
- Fixed an answer that stopped coming, and every later one in that tab, after an error in one piece of it.
- Fixed opening a pull request in a worktree, refreshing a review and approving a change, which could wait for ever when `git fetch` got no answer. After 100 seconds Verdict now says what happened. A fetch that still brings data goes on in the background, so try again in a few minutes. One that is silent for 90 seconds is ended.
- Fixed opening a pull request in a worktree after a force-push, which failed. If your local branch no longer fits the pull request, it is left alone and the worktree gets a branch such as `pr-123`. Pressing twice no longer leaves a worktree half made.
- Fixed an agent’s `git add` or commit that could fail while Verdict recorded the state of your files.
- Fixed the empty place that the box for `REVIEW.md` left above the **Files** list when the draft was ready and the pointer was where the box had been.
- Fixed code that started further to the right in some files than in others. In **Split** this was the code of new and deleted files. In both views a finding and an explanation on the same line moved all code of their file. Both marks still show there and can be pressed.
- Fixed rows of formatting changes that stayed at **Checking…** when the review changed, or its tab was still connecting, during the check. They now get their answer. If none comes within 40 seconds, the lines open.
- **Still open:**
  - If you scroll and switch to another tab at once, the review can open again where you were before that scroll, or at the finding.
  - On macOS, making before and after pictures can fail because the download of a package is cut off at its end. The fix isn’t in this version.

## 0.15.1

- **Reviews and pull requests open again.** In 0.15.0 each one opened as a blank page in Orca.
- **Who has to approve this update.** If you come from 0.14.0 or older, Orca asks you to approve it because of the eight settings that 0.15.0 added. If you have already approved 0.15.0, Orca keeps that approval: this version adds no settings and asks for no new access.
- **See the whole file of a commit.** Double-click a commit in **Line history**, press **Open the whole file’s diff** or press `Enter` on it. A large window over the review shows the file before and after that commit, at your lines, with a blue bar beside them. `Esc`, `×` or a click beside the window closes it and takes you back to the commit you looked at last.
  - **Go on from there:** `,` goes to the older commit and `.` to the newer one, as **Older commit** and **Newer commit** do. A switch says which commits they go through: **Changed this line**, as at first, or **Changed this file**, also under the names the file had before. Your choice stays for as long as the review is open.
  - **Where it opens:** at the commit’s first change if the commit didn’t touch your lines, and the window then says **The line did not change here.** when that is certain. It also opens there, without a bar, if Verdict can’t tell for sure where your lines are.
  - **What it can’t show:** binary files and files over 1 MB. Without the commit in a local clone, both versions come from GitHub, and only for the first 300 files of a commit. If one branch renamed the file while another still changed it under the old name, that change can be missing under **Changed this file**.

## 0.15.0

This version was withdrawn because reviews opened as a blank page. 0.15.1 has all of it.

- **Orca asks you to approve this update** because it adds eight settings: six for what the agent cursor does, one for its usage record and one for before and after pictures. Verdict gets no new permissions.
- **Make before and after pictures.** If a changed component has a Storybook story next to it and the change has no snapshot pictures of it, its file header now has **Make before/after pictures**. Verdict builds the project’s Storybook on both commits, photographs the stories and shows the pictures above the code, as it does with committed ones. This takes minutes, and you can go on reviewing. A picture marked **Not stable** came out different twice on the same commit, so what differs there may not come from the change.
  - **When it runs:** only after you press **Run and make**. The setting **Before/after pictures** can start it by itself when a review opens and when it gets new commits, but only for a pull request opened from GitHub whose branch is in the same repository. One from a fork, and any other review, always asks.
  - **What it runs:** the pull request’s code, on your computer, in a sandbox and in temporary folders. Your checkout isn’t changed. The sandbox keeps it from your own files, environment variables and sign-ins. While packages are installed it can reach the internet and your local network. On Linux it can then also reach servers on your computer, which can include an X display that lets it read keys and type. During that step it could send out the pull request’s source code and packages copied from your checkout. The build has no network. Packages’ install scripts run only after a press, and only if the build fails without them.
  - **When it ends:** when it is done, when you press **Stop**, after 20 minutes, or above 4 GB of memory. On a Mac, a process that leaves the run on purpose can stay until you log out, in the sandbox and without a network. The pictures stay on your computer until you haven’t looked at them for 14 days, up to 200 MB.
  - **What it needs:** macOS, or Linux with bubblewrap; Node.js; Chrome, Edge, Brave or Chromium; Storybook 7 or newer; and a lockfile of npm, Yarn or pnpm. Yarn and pnpm may also need Corepack. We tried it only with a small Storybook 10 project.
  - **What it can’t do:** it doesn’t work on Windows or with Bun. It can’t sign in to a private registry, but it copies the packages of a checkout with the same lockfile if they are up to date. A component whose story is in another folder gets no button. One run takes up to 60 stories, and a picture ends at 4,000 pixels. The pull request’s code can change both pictures, so they prove nothing against someone who wants to deceive you.
- **Formatting changes are folded.** Changed lines that differ only in white space, line breaks, quotes and the like are now one row that says why, such as **−1 +4 Only line breaks, commas, semicolons changed**. Press it to see the lines. In TypeScript and JavaScript the code around them must be proven the same. In JSON, CSS, Go, Java, Kotlin, Swift, C, C++, C#, Objective-C and Rust, only spaces and tabs at the start or end of lines may differ in the whole file. Other languages, such as Python, never fold, nor do lines with a finding or comment. **Fold formatting changes** in **View settings** shows the first line of the code instead of the line counts, or turns it off.
- **Moved code is blue, with a title.** It was grey with a small label. A row above the block, at both ends, now says where it went or came from and how many of its lines changed, and names what moved when the block is only functions, classes or other declarations. **View new place** and **View old place** take you to the other end. Lines changed on the way stay red and green. Which code counts as moved is the same.
- **Who last changed this line.** Click a line, and faint text at its end says who last changed it, when and in which commit. Point at it to see what they did, or press it for the whole history. For a changed line, this is the code before the change; new lines show nothing. It is on by default, and **Who last changed a line** in **View settings** turns it off. It reads your local clone and may ask GitHub for the commit’s pull request. Without the commit in a clone, it asks GitHub for all of it.
- **Line history as one timeline.** All commits now stand below each other, each with its changes to these lines open, so you no longer choose one in a list. Review comments on these lines wait behind a button in each commit. `↑` and `↓` go from commit to commit.
- **Choose what the agent cursor does.** **Cursor details…** in **View settings** has a switch for each of six things: explaining a selection, usages and definition of a name, showing answers as they come, the lines of a finding, the one-line summary of a change, and where to look next. A moving preview shows what each one does. All are on at first. One that is off shows nothing new and asks no model. **Cursor guide** still sets how often the others step in.
- **A usage record of the cursor, on this computer only.** Verdict now counts how often each kind of cue comes up, how often you follow it, close it or pass it by, and how long following took. **Cursor details…** shows these numbers. It keeps only counts and times per day, for 30 days. It keeps no code, file names or text, and sends the record nowhere. It is on by default. Turn off **Keep a usage record** there to stop it and delete what was kept.
- **Switch to another agent.** Choosing another agent or model in the menu beside **Open agent** while one is attached now opens it and attaches it. From then on it gets this review’s questions and decisions, as long as its terminal is open. Before, your choice was kept for the next new agent. If an agent is still starting, your choice is still kept for the next one. The old agent stays open in its terminal and can still answer what you asked it. The new one doesn’t know that conversation. Choose the old one again while it is open, and Verdict goes back to it.
- Fixed `Cmd`/`Ctrl`+`Enter` in a box that is out of view, which sent its text at once: in the **Conversation** tab, in a thread on a whole file, and in a half-written question or note on a finding. The first press now shows the box, and the next one sends.
- Fixed the **Verdict: finish review…** command while the dialog to submit or merge was open: it opened a second dialog behind it, with the keyboard on its hand-over button. It now opens nothing.
- Fixed the finish dialog that could open by itself on a Mac when you sent a question with `Cmd`+`Enter` while composing a letter, such as in Korean.
- Fixed a comment box on a whole file, and the review summary, that lost the keyboard when GitHub answered while you were composing a letter.
- Fixed send buttons that only asked you to press again when you clicked them while composing a letter. **Submit review** still asks, and so does **Save** in an edit if the comment changed on GitHub meanwhile.
- Fixed long text in a comment, question or summary box that jumped back to its top when the review redrew.
- Fixed code that moved down while you read, when information from GitHub came in above it.
- Fixed very large reviews, with about 1,000 files with long paths, that forgot your folded files and your place.
- Fixed a walkthrough that could stop scrolling halfway to its next step.
- Fixed a new answer far down in split view that counted as read before you saw it, and the cursor’s pointer to such a card, which pointed up and took you to the top of the page.
- Fixed the explanation that didn’t come when you clicked a word and then dragged over the same word.
- Fixed the header that went on saying a pull request wasn’t merged when GitHub merged it more than three minutes late.
- Fixed suggested replies: in a very long thread the agent didn’t get the newest comments, and an answer that came after you had replied still suggested a reply.
- Fixed the **Fold** button of a long comment in the **Conversation** tab, whose first press did nothing after a new commit.

## 0.14.0

- **Orca asks you to approve this update** because it adds the setting for the key of **Line history**. Verdict gets no new permissions.
- **See what only moved.** Code that was cut in one place and pasted in another, in the same file or in another one, is now grey with a dashed line in the margin. Only the lines changed on the way stay red and green. A label at each end, such as **Moved to src/shipping/rates.ts:12**, takes you to the other end, and `Ctrl`+`-` (`Alt`+`←` on Windows and Linux) brings you back. Verdict leaves code red and green when it isn’t sure: short blocks, code with several copies, and code copied from lines that didn’t change. Within one file it marks only whole functions, methods, classes, types and constants with plain values.
- **Line history.** Select code and press the clock icon, or click a line and press `T`. The commits that changed those lines open under them, newest first, each with its pull request. Choose one to see what it did to these lines and which review comments there are surely about them. For changed lines you see the history of the code they replaced. New lines have none before the change, also when the code only moved there. Without the commit in a local clone, only the last commit of each line shows. You can change the key in **Change shortcuts…**.
- **Types on hover.** Rest the pointer on a name in TypeScript or JavaScript code to see its type, signature and doc comment. For the name at the caret, press `Cmd`+`K` `Cmd`+`I` (`Ctrl`+`K` `Ctrl`+`I`). Nothing shows when something missing could change the answer, such as a package that isn’t installed, or when the project uses a TypeScript version before 5.5. In a large repository the first one can take a few seconds. Without a local clone, Verdict asks GitHub for a limited number of files, so more names stay without a type. A few types can still be wrong, for example when a package isn’t installed and its version is known only as a range.
- **Pictures before and after.** A PNG, JPEG, GIF or WebP picture that the change adds, replaces or deletes now shows under its file’s header, where it only said that this is a binary file. If the change also updates snapshot pictures of a component from Playwright, Vitest, Jest or Storybook, the component’s header has a **Screens** button that opens them above the code. Look at both side by side, swipe between them, or outline what changed. Verdict shows only pictures that are committed in the change and makes none itself. It finds a component’s pictures by the usual folders and names; others show only under their own header. SVG files, Git LFS files and pictures over 5 MiB don’t show.
- **Additions to `REVIEW.md` from your own reviews.** If the repository has a `REVIEW.md`, **Review skills** now ends with **Suggest additions from my reviews**. Your agent looks for remarks you made in at least three pull requests and writes each as a sentence in a new worktree. You accept or dismiss each one beside its evidence. If it finds too little, it suggests nothing. **Draft REVIEW.md** now takes your own remarks in too, and **View draft** is now **View proposal**. Both start only when you press them and use your agent’s tokens.
- **An agent opens when you choose it.** Pressing an agent or a model in the menu beside **Open agent** now opens it at once, and the button says **Opening Codex…** until it is there. Before, the press only saved your choice, and you had to press **Open** as well. If it can’t open, the reason stands beside the button. While another agent is attached to the review or on its way, your choice doesn’t replace it: it is kept for the next new agent, and the button says so for a moment.
- **Large reviews open faster, at the first finding.** In our test a review of 300 files showed its code after about 1.3 seconds instead of 2.5. It now also opens at its first finding, as small ones do. Before, it stayed at the top of the page.
- **Controls look like Orca’s.** Buttons, check boxes, menus, dialogs, text fields and tooltips now have Orca’s look. Their keys work as before. Most tooltips now also open when you reach a control with `Tab`.
- Fixed a press on an agent or model in the menu that was lost when the list changed at that moment.
- Fixed the list of checks in the header: its left part could be cut off, and with many checks you couldn’t reach the last ones. It now stays in the window and scrolls.
- Fixed the dialogs to submit a review, merge and open a pull request in a low window, where their buttons could be out of reach. They now scroll.

## 0.13.0

- **Draft a `REVIEW.md` from the Files list.** If the repository has no `REVIEW.md`, the **Files** list now starts with a box that offers **Draft REVIEW.md** and then shows how the draft stands. Before, the offer was only at the end of **Review skills**, where it stays. As there, it needs the repository as a project in Orca on this computer, and it doesn’t show when the change under review adds a `REVIEW.md` itself. If your mouse is over the top of the list, the box waits until you move it away, so no file moves under it.
- **Put the box away.** `×` hides it in every review of that repository, also after a restart. It can’t be brought back, but **Review skills** keeps its button.
- **No new approval from 0.10.0 or later.** This version asks for no new access and adds no settings, so Orca keeps the approval you gave. If you update from an older version, Orca asks you to approve it.
- Fixed “The agent may still be starting”, which could show twice under **Review skills** when you tried a draft of `REVIEW.md` again. An error from starting the agent now also goes away once the agent is at work after all.

## 0.12.1

- **`REVIEW.md` always from GitHub.** A pull request’s review order now follows the `REVIEW.md` at the newest commit of its base branch on GitHub. Before, a local clone that was behind could order it by an older version. If GitHub can’t be read, Verdict doesn’t use the clone’s copy, and a pull request you haven’t opened before keeps the usual order. A review without a pull request still reads the file from your clone.
- **Mocks and stories are safe to skim.** Files in a `mocks/` or `__mocks__/` folder, files such as `user.mock.ts`, Go’s `mock_store.go` and `store_mock.go`, and Storybook stories such as `Quote.stories.tsx` now go under **Safe to skim**, unless they have a finding or a **Changed behavior** note. Tests stay under **Tests**. Product code in a folder named `mocks/` goes there too.
- **Look first comes first.** **Next unchecked file** now takes the files under **Look first** that you haven’t seen, and only then the others. Before, it could reach them last when the order arrived while you were already reading.
- **Select while a box is open.** With a comment or question box about code left open, text you select in a finding’s card now gets its **Ask** button, and a saved explanation opens from its dot. The box about code keeps its text. Code you drag over is explained then too, and each new explanation is one more call to your agent’s model. With **Cursor guide** **Off**, there is still no **Ask** button for that text and no new explanation. While the keyboard is in a box, selecting still shows nothing. An explanation now closes when you go to a text box.
- **No new approval from 0.10.0, 0.11.0 or 0.12.0.** This version asks for no new access and adds no settings, so Orca keeps the approval you gave. If you update from an older version, Orca asks you to approve it.
- Fixed sent text that came back into its box, the case still open in 0.12.0: if you were composing a letter, such as in Korean, Japanese or Chinese, while a comment, reply or review was being sent, the text could show again, and a second press would have posted it twice. The last letter could also stay behind in the box, or show twice in an edit, when you sent with `Cmd`/`Ctrl`+`Enter` while composing it. Now only what you wrote after sending stays. An input method that writes something else than it showed while composing can still leave that text in the box. It could also happen with plain letters typed right after a review was submitted. When you go on typing in an edit, its box still keeps the whole comment, because an edit replaces all of it.
- Fixed an older copy of a question that could be added below the one you were typing when the pull request got new commits.
- Fixed Focus view after a refresh: a file whose text had changed showed all its unchanged lines. It now folds them again, and lines you opened by hand stay open. The code you are reading moves only if the refresh added or removed lines above it. If the text of the old side changed too, for example because the base branch was merged in, the lines you opened fold again.
- Fixed the line of a finding that could stay folded when you turned on Focus view.
- Fixed the “hidden lines” row in Focus view, which lay over the code next to it.
- Fixed threads, boxes and finding cards in split view that covered code when a line next to them wrapped on one side only.
- Fixed a thread on an old line that covered a finding’s card on a new line of the same change in split view. The thread now starts below the card.
- Fixed the bubble with an agent’s answer that covered the lines it is about in a narrow pane. It now goes above or below them and scrolls inside when it is too tall. When the lines fill most of the pane, neither side has room and it still covers them. The mouse wheel over the bubble now scrolls its text and then the code, so you can move the lines out from under it.
- Fixed the page jumping to the top of the diff in split view when you closed an answer’s bubble and its card was far away. It now goes to the answer in the card.
- Fixed a comment or question box that opened partly below the screen when you pressed `+` on a line with a tall card under it.
- Fixed the box you are writing in being pushed down when your last comment appeared above it. It now stays where it is.
- Fixed the agent cursor’s labels, such as those of the guide: Japanese and Chinese text was cut off at the top, and in a very narrow pane labels ran past the right edge in every language.

## 0.12.0

- **Diagrams in GitHub comments.** Mermaid flowcharts and sequence diagrams in a comment, reply or review summary now show as pictures, on the diff and in the **Conversation** tab. **Show source** under a picture shows its code; in the tab, press **Open wide** first. Every other kind of diagram stays code as before. So does one with a syntax error, with `@{ … }` in it, with settings between `---` lines at its top, or with more than 4,096 characters, 400 characters in a line or 200 statements and arrows. So do a few correct ones, such as some with `<` in their text, as in `/users/<user_id>`, or with `/` or brackets in a participant’s name. Verdict doesn’t say why it left a diagram as code. A flowchart is drawn without the colors and links its author gave it.
- **The guide shows how to ask about code.** It has two new steps. In the first you drag over code, and the agent explains it. In the second you press `?` or the question mark icon beside the code, and a box opens with an example question, which goes out only if you send it. The guide waits at these steps until you do them or press `Esc`. They are left out when the review has no changed code, **Cursor guide** is **Off** or a walkthrough is open. Without an agent to ask, the second one is left out.
- **When the guide starts.** It starts by itself once at most, in the first review you open with **Cursor guide** on. If it has started for you before, also in an older version, press `H` to see the new steps.
- **No new approval from 0.10.0 or 0.11.0.** This version asks for no new access and adds no settings, so Orca keeps the approval you gave. If you update from an older version, Orca asks you to approve it.
- Fixed a question, edit or **Submit review** dialog that closed or lost the focus when you opened it before Verdict could read the pull request, for example after a short network failure. It now stays open with what you wrote. If the same box had unsent text from before, it shows both texts.
- Fixed a question that couldn’t be sent and came back while you were composing a letter, such as in Korean: the next letter wrote over it. One case is still open, as in 0.11.0: if you go on writing in a reply or comment box while its text is being sent, and are composing a letter when GitHub has saved it, the sent text can show in the box again. Delete it before you send the rest.
- Fixed the guide that could start by itself after you had started it with `H` and closed the review before its end. If Orca can’t read or save that you have seen it, it can still start once more.
- Fixed a step of the guide that stayed on screen when the tab went to another review.
- Fixed diagrams in an agent’s answer that stayed empty or showed an error when the answer came while another tab was in front. A few diagrams with `@{` in them, also in a label such as `HEAD@{1}`, and sequence diagrams with a `properties` or `details` line now show as code there, because Verdict can’t be sure that they load nothing from the internet.

## 0.11.0

- **Filters in the sidebar.** The **To review**, **Mine** and **All** tabs and the two checkboxes are now filters you turn on and off, with buttons under the search box. The filter button lists them all: a star puts one among the buttons, a pencil renames or deletes it. With no filter on under **PRs to show**, every open pull request shows. Your tab, checkboxes and labels are taken over, but **Hide work in progress** now also applies to your own pull requests and to the list of all. With any filter on, GitHub returns at most 1,000 pull requests per project.
- **Change the filters in your own words.** Write what to add, change or remove in the box under the filters, such as “only PRs older than two days”. Verdict says what changed, and **Undo** takes it back. It needs the Claude or Codex CLI and uses your own login and tokens. A request GitHub’s search can’t express, such as one about the size of a change, changes nothing and says why. The labels of **Hide work in progress** are changed here too: their setting in Orca is gone.
- **Ask about a whole file.** A file’s header now has two icons, one to comment on the whole file and one to ask the agent about it. The answer opens under the header. Without a GitHub pull request, or on a file outside the change, only the second one shows.
- **Comment or ask about selected code.** The end of a selection now has two buttons: **Comment** and **Ask the agent**. Without a GitHub pull request only the second one shows.
- **See who gets your question.** A question box shows the icon of the agent that gets the question, where a comment box has the GitHub mark. The place stays empty while Verdict doesn’t know the agent yet, and for a question about a finding that is answered in the background.
- **Questions reach the right agent.** A question, review skill or hand-off from a pull request’s review now goes to that pull request’s agent, also when it works in another workspace. Before, a hand-off could reopen the closed session of another pull request. If a question or hand-off finds no such agent, a new one starts. For an agent in another workspace, Orca shows that workspace for a moment and then your review again. When you run a review skill, Orca stays in the agent’s workspace. If Orca can’t show it, nothing is sent and your question is back in its box with the reason. Restart agent sessions that were open before the update, so they can also report fixes made in another workspace.
- **Threads in boxes of their own.** Each entry of the **Conversation** tab is now a separate box. The reply box, **Ask** and **Resolve** are at the end of a thread, on the diff too.
- **Read a whole thread at full width.** Every entry in the **Conversation** tab now has **Open wide**, also those without code. A thread opens with all its comments, questions and answers, and you can ask, reply and resolve there. Text you were writing moves with it. `Esc` goes back to the code where you left it.
- **Pictures in GitHub comments.** PNG, JPEG, GIF and WebP pictures attached to a comment on GitHub, up to 5 MiB, now show in place. Press one to open it in the browser. Videos, SVG files, pictures from other sites and older attachments with another kind of address stay links, and so do animated pictures when your system asks for reduced motion.
- **Comments you haven’t sent.** The **Submit review** dialog now says how many of your comments, replies and edits are not part of the review. **View comment** takes you to the first one. You can still submit without them.
- **Change your keys in the review.** Choose **Change shortcuts…** in **View settings**, press an action’s key, then the new one. It is saved at once. A key that another action uses, or one that can’t be changed, is refused with the reason. `↺` brings back the default key, `×` removes the key, and **Reset all** resets every key you changed. The **Key: …** settings in Orca still work.
- **Open a definition’s file in Orca.** When a definition opens in the whole file, **Open file** or `O` opens that file in Orca’s editor, at its top. If the version on disk is another one, Verdict says so first and opens it when you press again. Before, `O` opened the file of the diff behind it.
- **Shortened file links open.** When several files end with the path in an agent’s answer, Verdict opens the likeliest one and lists the others above the code. Before, it only showed an error. The first guess can be wrong.
- **Coming back to a review.** The code shows sooner, most of all in large reviews. Verdict also reads the pull request again by itself when the last read failed or is over a minute old, and tries again after a short network failure before it warns you.
- **Your place in the code stays.** Folding or opening the list no longer moves the line at the top of the diff. When you come back to a review tab within an hour, what you were reading is where you left it, also if the files changed order meanwhile. After that, the review opens at the current finding, as before. If every finding is decided and an agent’s fix came while you were away, the review opens at that fix.
- **Getting ready.** While a review opens, buttons that still need GitHub or the agent are off. The bottom bar also names the review order while an agent makes it from the project’s `REVIEW.md`.
- **Your default agent.** If you haven’t chosen an agent, Verdict opens the one Orca opens by default. When Orca takes long to name it, Verdict waits up to 8 seconds, and if it can’t find out, it opens nothing and says why. Before, it could open Claude instead.
- **Merged pull requests leave the sidebar at once** when you merge them in Verdict.
- **Old records make room.** Before Orca’s storage for Verdict is full, Verdict removes the reading place, seen files and costs of the reviews you haven’t used for longest. Before, new ones were no longer saved, without a word. Review files and unsent texts are not removed to make room.
- **No new approval from 0.10.0.** This version asks for no new access and adds no settings, so Orca keeps the approval you gave 0.10.0. If you update from an older version, Orca asks you to approve it.
- Fixed clicks and selections that were lost when the review redrew at that moment: a press on a button did nothing, or a selection got shorter.
- Fixed letters that were lost when the box you typed in on the diff left the screen. They now stay in the box, and the page scrolls back to it. A key that sends first shows a box that is out of view; press it again to send.
- Fixed the page moving by itself: it jumped when you sent a comment or a card changed, the code moved down while you typed because of a line about unsent drafts, and scrolling right after a review opened could be undone.
- Fixed sent or discarded text that came back as unsent after the tab had shown another review.
- Fixed a question sent right after **Open agent**: it could start a second agent or be refused.
- Fixed question cards in a review without a pull request that were gone after you closed the tab. They are kept for 30 days.
- Fixed the guide that could start again for people who had already seen it. It now starts by itself once at most; press `H` to replay it.
- Fixed replies and comments that could be posted twice: after a general error from GitHub, Verdict checks whether your text was saved before you can send it again. If it can’t tell, it keeps your text and asks you to refresh and check first.
- Fixed the keyboard focus in a thread with more than one proposed edit in the **Conversation** tab: after a press it could move to another proposal, so a second `Enter` could approve that one.
- Fixed definitions and usages: a search that ran out of memory could stop Verdict, holding `Shift+F12` ran through the list it had opened, and a package that isn’t installed could lead to a wrong place. Verdict now says more often that it can’t tell in that last case, but a few wrong places are still possible.
- Fixed `Cmd`/`Ctrl`+click on a name that could do nothing, however often you tried, after you closed a definition’s window or a walkthrough. On a Mac this happened on lines with characters outside plain ASCII, such as Korean.
- Fixed old line numbers that stood beside the wrong lines in the unified view after you closed a list of definitions.
- Fixed text in cards that couldn’t be selected on Windows and Linux, and the agent cursor arriving late at a walkthrough’s next step when the screen draws slowly.
- Fixed long first comments in the **Conversation** tab that were cut without a way to open them there: on threads that are on the diff, a comment without code had no **More** button.
- Fixed the top line and round corners of a file’s code box, which its title row covered.

## 0.10.0

- **Go to definitions and usages.** Hold `Cmd` (`Ctrl` on Windows and Linux) and click a name in the code, or click it and press `F12`, to go to its definition. If the pull request doesn’t show that line, Verdict opens the whole file at the reviewed commit, and `Esc` there takes you back to the line where you started. On a definition the same press lists its usages under the line; `Shift+F12` does so on any name. It works for TypeScript and JavaScript. Verdict shows only what TypeScript confirms and says when it can’t tell or stopped early. It names a definition inside a package but doesn’t open it. If the pull request’s commit isn’t in a local clone, only the pull request’s own files are searched for usages.
- **Choose your own keys.** Each of the review’s 22 letter and symbol keys now has a **Key: …** setting in Settings → Plugins → Verdict. Open reviews follow a change at once, and `none` removes a key. If two actions share a key or a text can’t be used, **View settings** says so. `Esc`, `Enter`, the arrows, the numbers and the keys for definitions stay fixed.
- **Orca asks you to approve this update** because it adds those settings. Verdict gets no new permissions.
- **Comments and answers are easier to read.** Code blocks have syntax colors, their language’s name and a **Copy** button, and tables fit the width. Questions about a thread and their answers look like the ones on a finding.
- **One box at a time in a thread.** Once an agent has answered in a thread, only the reply box is open. **Ask a follow-up** at the end of the answer opens a question box and folds the reply to one line. Text in either box is kept.
- **Getting ready.** While a review opens, the bottom bar names what it still waits for: the review file, GitHub or the agent.
- **Review skills that find nothing say so.** Their chip shows **No findings**, and the review’s header shows the verdict the agent gave and what it could not check. If Verdict can’t be sure, the chip keeps its plain check mark. Restart agent sessions that were open before the update to get this.
- **An answer shows in one place.** An answer to a question on a finding stays in its card when you can see it there. The agent cursor opens it in a bubble only when the card is out of view.
- **Finishing a review.** **Hand to agent** is now the finish dialog’s main button once every finding is decided, also with files left unopened, so `Enter` there hands the review over. Deciding the last finding closes its card, and the bottom bar shows the next step.
- **Fold the list with `B`.** It folds and opens the list on the left, like the button in the header.
- **Hide work in progress.** This checkbox replaces **PRs in progress** in the sidebar’s **To review** tab. It is on by default and leaves out pull requests labelled `WIP` or `DMG`. Turn it off to see them in their normal place. Point to the icon beside it to see which labels it uses.
- **Keyboard and screen readers.** The keyboard focus stays where you were when the review redraws, and goes back to what opened a box when you close it. The arrow keys move between the list’s tabs. Severity groups and file names are now headings for screen readers.
- Fixed suggested replies that never reached the reply box from agent sessions opened before an update, and **Changed behavior** notes that opened in the wrong column in split view.
- Fixed a file under **Safe to skim** that jumped away while you read it when its first finding arrived.

## 0.9.0

- **Conversation tab.** A pull request’s general comments, review summaries and threads are now in one list beside **Findings** and **Files**. Press a thread’s file and line to see it in the code while the list keeps your place. Code in a comment takes one row there: press **Open wide** to read the comment over the diff at full width, and `Esc` to go back to the code where you left it.
- **Merge from the header.** Once a pull request is approved, merge it from the review header with a method its repository allows. If it can’t be merged yet, the header says why. Nothing is merged until you press the merge button in the confirmation.
- **Edits from a question.** Ask for a change in a pull request question card. When the agent proposes one, the card shows the changes and where a push would go. After you approve, a new agent does the work in the pull request’s workspace and the result appears in the same card. Verdict starts no edit and pushes nothing until you approve.
- **Reply suggestions.** Ask an agent about a GitHub thread, and its answer can also suggest a reply in grey in the empty reply box. Press `Tab` to use it, then edit it. Nothing is posted until you press reply. Restart agent sessions that were open before the update to get suggestions.
- **Review order from `REVIEW.md`.** Write what to read first and what is safe to skim in a `REVIEW.md` at the top of your repository, in your own words. Verdict reads it from the base branch and puts the files to read first under **Look first**.
- **Draft a `REVIEW.md`.** If the repository has none, choose **Draft REVIEW.md** under **Review skills**. An agent writes it in a new worktree, and Verdict tells you when the draft is ready to view. The agent commits or opens a pull request only when you ask.
- **Viewed folds the file.** Marking a file **Viewed** folds its code, and unmarking it opens it again. Files stay folded or open the way you left them, also after a restart, until their code or Viewed state changes.
- **View settings.** The gear at the right end of the header now holds Unified or Split, Focus view, Explains, the cursor guide, its color and the guide. Their keys still work. The pull request’s number is now the one link to its GitHub page.
- **Pull requests in progress.** The sidebar’s **To review** tab now leaves out pull requests labelled `WIP` or `DMG`. Check **PRs in progress** to see only those. Change the labels in Settings → Plugins → Verdict.
- **Hide a repository.** Press the **X** on its row in the sidebar to take it out of every tab. Bring it back from **Hidden repositories** below the list.
- **Your project first.** The sidebar starts with the project of your current workspace, then those whose pull requests you opened recently. Each project appears as it arrives from GitHub. The last lists show at once after a restart. They include titles and authors of private pull requests and are stored unencrypted on this computer.
- **Orca asks you to approve this update** because it adds the setting for those labels. Verdict gets no new permissions.
- **One outline.** A grey outline shows the box you are on. From a thread or a note, the first `A`, `D` or `E` only goes back to the finding. Press it again to act.
- **Keyboard.** With the keyboard in the code, `C` comments on that line or the selected lines. `Tab` now reaches walkthroughs, explanation cards and everything after the code, and brings the current card into view.
- **Screen readers.** Verdict now exposes the text of cards, notes and threads, names each code editor, and announces where `J` and `K` went and when an answer arrives.
- **Contrast and zoom.** Small text, line numbers and text box borders have stronger colors, and high contrast mode outlines what is current or pressed. Cards and threads stay on screen in narrow windows and at 200% zoom.
- **Better answers.** Answers about a pull request’s code now take its title and description into account. Open a **Changed behavior** note and press **Ask** to ask the agent about it.
- **GitHub comments.** Replies, new comments and resolved threads show as soon as GitHub has saved them. A picture pasted as HTML shows as a link instead of its tag.
- Fixed questions, replies and comments that could stay unsent, or lose a letter, when the review updated while you typed or pressed send.
- Fixed a second empty space above changed lines in split view, comment threads that could be cut off, deleted lines without syntax colors, and walkthrough steps that left the screen when the window got shorter.

## 0.8.0

- **Changed behavior** is now on by default. After you open a GitHub pull request’s review, its Findings tab lists up to three AI-suggested changes in behavior. It uses your own Claude login, costs about $0.02 per pull request, runs again when you load new commits, and can miss important changes. To stop it, turn off **Changed behavior** in Settings → Plugins → Verdict. If you had already turned it off, it stays off.
- **Focus view** is now off by default. Turn it on with **Focus view** in the review header or by pressing `F`. If you had already turned it on or off, Verdict keeps your choice. The guide now introduces it; press `H` to replay the guide.
- Orca asks you to approve this update, and Verdict gets no new permissions.
- Reopening a pull request from the Verdict sidebar shows its last review right away while Verdict checks GitHub. If there are new commits, the review keeps its diff until you choose **Refresh**. Opening a pull request for the first time is faster too.
- The Verdict sidebar shows your last list when you reopen it or switch tabs, and keeps it on screen during a refresh. It also remembers your tab and search after a restart.
- In the sidebar’s **To review** tab, turn off **Only PRs assigned to me** to also see other people’s open pull requests that are neither drafts nor approved.
- Selecting a GitHub thread goes straight to it instead of shaking the page around it, and the page stays still when the whole thread is already in view.
- Syntax colors stay correct when a diff skips part of a file, such as the start of a long comment or string.
- GitHub comments from the last 30 days show how long ago they were written. Older ones show the date. Point to the time to see the full date and time.
- **Submit review** shows a pending count only when you have pending comments.

## 0.7.1

- Pull requests in the Verdict sidebar now show an open or draft icon and, when available, labels, the author, when the pull request was opened and last updated, review and check status, and the comment count. Each row shows up to ten labels, with a shared limit across visible rows. `+N` counts the hidden labels.

## 0.7.0

- Browse open GitHub pull requests by project in the Verdict sidebar. Open a review there without checking out the branch.
- Choose **Open GitHub pull request…** from the **+** menu in Orca’s tab bar to open a pull request by URL.
- **Viewed** checkboxes update as soon as you click them. If GitHub can’t save a change, Verdict restores the previous check and shows the error.
- GitHub thread comments, replies, and Markdown agent answers display tables, read-only task lists, nested lists, strikethrough, and collapsible details, even in long comments. Images become links only for HTTPS addresses, and Markdown over the size limit appears as its original text.
- Enable **Changed behavior** in Settings → Plugins → Verdict to see up to three suggestions in a pull request’s Findings tab, each linked to its line in the diff. This setting is off by default, uses your Claude login and tokens, and can miss important changes.
- Cursor guide labels stay on one line while descriptions wrap. The menu stays within the editor in narrow windows.
- Verdict’s Orca plugin listing has new cover art and screenshots.

## 0.6.1

- Refreshing a pull request after new commits now loads the new diff. The 0.6.0 release notes announced this, but the refresh could still fail.

## 0.6.0

- On first use, the Get Started tab helps you open a GitHub pull request or ask an agent to review your changes.
- Review files in a suggested reading order. Use the map to see how changed files relate and jump to a file.
- Choose which Orca agent and model Verdict uses. Answer cards show which agent replied.
- Pull request details and GitHub threads reappear when you return to a review tab. Open resolved threads from the thread list. Refresh after new commits to load the new diff and keep your decisions and unsent text.
- Explain reads the whole selection for typical code ranges. For very long selections, it keeps both ends and tells you when it uses an excerpt.
- The agent cursor shows line questions and replies beside the code.
- Verdict has a new icon. Use **Verdict: finish review…** in the command palette to open the finish dialog.

## 0.5.0

- Line questions show answers beside the code, render Mermaid diagrams inline, and offer a Follow button to follow the agent's walkthrough.
- Finding cards stay anchored to their code range as you scroll. Drag to resize a card and expand it to read long findings and replies.
- When reviewing your own PR, ask Verdict to suggest a natural reply in the GitHub thread and edit it before posting. Import GitHub comments as findings to track them in Verdict.
- Explain dots mark saved explanations, with names that help you tell them apart. Marks keep their place as the diff scrolls, and repeated selections reuse the saved explanation.
- Unsent drafts return when the review editor remounts, with text restored to the review and target where it was written.
- Review-loop fixes keep stored decisions tied to the right review, report MCP and submission errors, and keep question progress visible. The finish dialog makes remaining files easier to scan before sending.

## 0.4.2

- Verdict ships CSS symbols for its Monaco controls and checks each committed release for binaries disallowed by Orca's community catalog.
- The agent cursor defaults to Detailed, glides between walkthrough steps, and places explanations beside the selected code. Saved explanations can be reopened from the gutter.
- Walkthroughs show saved changes while their files load and read pinned PR files without a local checkout. Self-reviews load their own GitHub context.
- GitHub drafts, writes, notes and decisions stay with their PR, account and revision. A stale editor binding recovers within its own review tab.
- The review summary lets you jump to undecided findings and unchecked files before sending. Verdict saves unsaved decisions before delivery and shows when the save fails.
- Review skills can import findings with rule citations in prose. Verdict keeps local rule references scoped to the reviewed repository and shows feedback while the skill runs.
- The Korean UI uses clearer wording in reviews, selection explanations, and GitHub controls.
- The README describes the current review flow. A scheduled Ubuntu workflow refreshes the seeded review and PR images, and CI checks README updates for user-facing changes.
- Seeded checks exercise the full review flow, including agent answers, walkthroughs, handoff, and draft GitHub comments.

## 0.4.1

- Lines you ask about show a waiting mark while the agent prepares an answer. Finding questions can recover when delivery fails, and long findings fit in the agent’s input. Finding cards show the reply or open its walkthrough, and offer a retry when there’s nothing to show.
- The agent cursor helps you browse every review. Its guidance, skills and model costs stay with the review that requested them, and CLI errors say what went wrong.
- Walkthrough steps stay in view as you move between them. Each move plays once, and the cursor stays on the active line as you scroll.
- Select code and the agent cursor opens an explanation beside it. Expand the card to see its history, including Git blame, related pull requests and nearby review decisions.
- Open reviews keep working when their files change. You can keep asking questions, see answers, continue the walkthrough or open the latest review. Verdict recognizes its own autosaves. Drafts, decisions and answers stay with the right review when you switch, and text whose target disappeared is available under Unsent text.
- Each review tab keeps its own file and replies. A pull request tab can no longer pick up a different review’s file, and the recovery banner names the file open in that tab.
- Verdict Dev starts its own MCP server without using the installed Verdict’s server path. Headless Chrome checks use a mock keychain so they run without macOS keychain prompts.

## 0.4.0

- Verdict Dev can run beside an installed Verdict, with a separate review extension, MCP server, decision ledger and shortcut.
- Open pull requests by shortcut or in a local worktree. PR reviews can refresh changes and work with GitHub threads and submissions. The review editor keeps places and drafts attached to the right revision when the diff moves.
- Reviews can ask agents about selected code and GitHub threads, run skills from the review, and show when answers and fixes arrive.
- Fixes across handoffs, repeated review rounds and the decision ledger keep edits and decisions with the review, workspace and branch that produced them.
- The editor loads from a dedicated frame entry, and Codex explain and check runs isolate the agent’s tool configuration.
