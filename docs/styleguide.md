# Review screen style guide

How everything in the review screen (`editor/`) looks and behaves. The variables and classes are in [`editor/style.ts`](../editor/style.ts), which holds their values; this file says which one to use. To review a finished screen, use the [UX review](ux-review.md).

Copied and adapted from Orca's [style guide](https://github.com/stablyai/orca/blob/046d18499b434214e5cce758290d8e470704c44f/docs/STYLEGUIDE.md) and its [`color`, `components`, `native-chat` and `ux-rules`](https://github.com/stablyai/orca/tree/046d18499b434214e5cce758290d8e470704c44f/docs/styleguide) pages at commit `046d1849`. MIT, Copyright (c) 2026 Lovecast Inc.; the full notice is in [`vendor/orca-agent-icons/LICENSE`](../vendor/orca-agent-icons/LICENSE).

The look is **monochrome and quiet**: neutral greys carry the screen, and colour means state. The code is what people came for, so everything around it recedes. When in doubt:

- Take the existing class or function from [Parts](#parts) before writing CSS.
- Take a grey (muted, accent, border) before a colour.
- Take a variable before a value.

Older code does not follow all of this yet. New lines do; leave the rest alone.

## Colour

Orca gives a frame its theme as `--orca-*` variables. They come in pairs, a **surface** and the text that is readable on it. Use both halves together.

| Role | Use it for | Not for |
| --- | --- | --- |
| `--orca-background` / `--orca-foreground` | The page, the code, default text | Menus and dialogs |
| `--orca-card` / `--orca-card-foreground` | The list and panels beside the code | The page itself |
| `--orca-popover` / `--orca-popover-foreground` | Menus, popovers, dialogs | Anything in the page's flow |
| `--orca-primary` / `--orca-primary-foreground` | The one affirmative action of a flow | Decoration, hover, a second action |
| `--orca-muted` / `--orca-muted-foreground` | Quiet fills / labels, times, hints, placeholders | Text people came to read |
| `--orca-accent` / `--orca-accent-foreground` | Hover in menus | Filled buttons |
| `--orca-destructive` | Delete and other actions that cannot be undone, errors | Cancel, Close |
| `--orca-border` | Edges of panels, cards and popovers | Emphasis |

Verdict adds these on top. Cards and controls sit one step off the page, in both themes:

| Variable | Use it for |
| --- | --- |
| `--surface` | A card or box in the page |
| `--well` | What lies between the boxes of a list, as in the Conversation tab |
| `--line` | Hairlines inside a card, edges of a box |
| `--ctl`, `--ctl-hover`, `--ctl-line`, `--ctl-line-hover` | A control's fill and edge, at rest and hovered; `--ctl-hover` is also a list row's hover |
| `--btn`, `--btn-hover`, `--btn-line`, `--btn-shadow`, `--ghost-hover` | Orca's `Button` and `Checkbox`: only `.btn`, `.icon-btn` (the last one) and check boxes. `--btn-radius` goes with them |
| `--focus` | Keyboard focus, links, what is selected or current. Orca's `--orca-ring` is a neutral grey |
| `--now` | The outline of the box to look at now; only `showNow` in `editor/main.ts` draws it |
| `rgb(var(--agent))` and its `-ink`, `-line`, `-deep` | The agent's cursor and what it draws, nothing else |

**Orca does not give frames its diff, warning, info or link colours.** Verdict has its own, each with a light and a dark value:

| Variable | Means |
| --- | --- |
| `--add`, `--del` | Added and removed lines. `--add` is also "passed" and "done" |
| `--moved`, `--moved-tint` | Code that only moved: its bar, title and lines. A selection (`--focus`) never tints the line numbers and has no bar |
| `--tone-critical`, `--tone-caution`, `--tone-minor`, `--tone-info`, `--tone-neutral` | Severity of a finding. `--tone-caution` is also the warning colour, `--tone-info` the tint of an agent's message and of a row of skipped lines |

- **A tint** mixes an existing variable, so both themes follow: `color-mix(in srgb, var(--add) 14%, transparent)`. Coloured text on its own tint is mixed toward the foreground to stay readable: `color-mix(in srgb, var(--add) 80%, var(--orca-foreground))`.
- **A new colour** is a new variable in `:root` and in `html.dark`, both in `editor/style.ts`.
- Colour is never the only sign of a state: add a word, a mark or an `aria-` state. High contrast mode drops backgrounds and shadows.

### List rows

| State | Look |
| --- | --- |
| Idle | Transparent |
| Hover | `--ctl-hover`; in a menu `--orca-accent` |
| Keyboard | The `--focus` outline, inside the row (`outline-offset: -2px`) so that nothing clips it |
| Current | `aria-current="true"`: a 14% tint of `--focus` and a 1px inset line of it, as `.panel .row` |

## Steps

Use these and nothing between them. A variable, where there is one, comes before the number.

<!-- generated:steps (scripts/docs.mjs; do not edit) -->

| | Step | Use it for |
| --- | --- | --- |
| Text | 10px | Key chips inside a button or row |
|  | `--chip-font` (11px) | Captions, hints, chips |
|  | `--ctl-font` (12px) | Buttons, labels, times, secondary lines, inline code |
|  | 13px | Everything people read: comments, answers, cards, text fields |
|  | 15px | The title of a finding or a dialog |
| Radius | 4px | Small things inside a box: key chips, inline code |
|  | 6px | Boxes and rows |
|  | 10px | Cards that float over the page |
|  | `--btn-radius` | Buttons, text fields, popovers and the rows of a menu or of the left list |
|  | `--ctl-radius` | Tabs and links |
|  | `--orca-radius` | Code blocks and tables |
|  | `--chip-radius` | Chips |
|  | 50% | Dots and avatars |

<!-- /generated:steps -->

| | Steps | Use them for |
| --- | --- | --- |
| Spacing | 2px, 4px, 6px | Inside a control or a dense row |
| | 8px, 12px | Inside a box, between its parts |
| | 16px, 24px | Between boxes, around the page and dialogs |
| Control | `--ctl-h` (28px) | Buttons, text fields, icon buttons |
| | `--ctl-h-sm` (24px) | Controls inside a box or a dense bar. 24px is the smallest press area |
| | `--chip-h` (18px) | Chips |

`scripts/style-policy.mjs`, part of `scripts/check-ci.sh`, fails when a branch adds a raw colour, a text size or radius that is not a step, or an inline `style` that sets one of these. When a value has to stay, say why on its line: `/* style-ok: <reason> */`.

It also fails when a branch adds a control that is not one of the [parts](#parts): a button whose own tag names only other classes, on the same line; an icon written as text (`×`, `▾`); a native `select` without `.gh-pick`, a range or a separator. When none of the parts fits, such as for a mark between two lines of code, say why on its line, in JSX inside the tag: `/* own-control: <reason> */`.

These stay outside the steps for a reason:

- **Code** in the diff and in a finding's rows is `var(--code-size)` in `var(--code-font)`, from the person's editor settings.
- **The welcome page's** headings (17px, and 23px to 35px) and **the list's count** (26px) are the only big text.
- **A finding's claim** (14px) is the one sentence the person decides on.
- **Marks drawn as text** (`●`, `+`, `•`) take the size at which they look right.
- **Dialogs** have Orca's own radius (`.gh-submit`, `.summary`). A `.gh-submit` title is 14px; in the one that opens a PR (`.gh-open`) it is 16px.
- **The address field** `.gh-url` on Get Started and in the dialog that opens a PR uses Orca's 36px input.
- **Joined buttons** (`.btn-group`), such as a button and its menu arrow, are round on their outer sides only, with one line between them: their border, or in filled ones 20% of the text's colour.

Orca's radius is 10px by default and can change with a theme, so `--ctl-radius` is not the same as 6px. The seeded shots use 6px.

### Elevation

Two levels, no third:

1. A hairline (`--line` or `--orca-border`): almost everything.
2. A hairline and a shadow: only what floats over the page. A popover has Orca's `var(--pop-shadow)`, a menu `var(--menu-shadow)` and a dialog `var(--dialog-shadow)`, with the hairlines `var(--floating-border)` and `var(--menu-line)`; anything else `var(--shadow)`.

## Parts

`h`, `button` and `btn` build elements. `btn` (in `editor/github.ts`) also stops the click there, for controls inside a pressable card. The bottom bar, Open Pull Request, Get Started and the shared agent picker use [Orca's components](reference.md#orcas-components), including `Button`, `Input`, `Popover`, `ShortcutKeyCombo`, `Dialog`, `Select` and `Slider`.

| You want | Use | Not |
| --- | --- | --- |
| A button | `.btn`, small `.btn.sm`; the one main action `.btn.primary`. [Buttons](#buttons) | A styled `div`, a second filled button |
| Buttons that belong together, a button and its menu arrow | `.btn-group` around `.btn`s, with `.icon` on each that is only an icon | A pill, a line of your own between them |
| A button that waits | `busyBtn`, and `failNote` beside it for why it failed | A button that stays pressable |
| A chip | `.gh-badge` with `.ok`, `.warn` or `.pending`; a PR's state `.gh-state` | A new pill |
| A question and its answer | `.msg.human` and `.msg.agent`, the name first in `.who` or from `agentWho` | A card inside a card |
| A finding | `findingCard` (`editor/finding-card.tsx`); folded to one row, `.chip` | Severity shown as a fill |
| A GitHub thread | `Thread` (`editor/thread.tsx`): comments joined by a line, the reply box and buttons in `.gh-foot`; in the list a box, `.conv-item` | A severity colour: people's comments have none; a full-width line between comments |
| A text field | `TextBox` (`editor/ui.tsx`): `.gh-input` with drafts, keys and sending; one line `.gh-url`; a choice `.gh-pick` | A class without the shared rule at the top of `editor/style.ts` |
| Text from a person or an agent | `markdown`, or `answerMarkdown` for an answer that names code | `innerHTML` |
| A code block, a table | The same two functions: `.md-code` with its language and Copy, `.md-table` | A bare `pre` or `table` |
| A menu | `popover="auto"`, `role="menu"` and Orca `Button` rows with `.agent-picker-row`, as in `.gh-merge-menu`; `appear` (`editor/appear.ts`) where it opens | A dialog |
| A dialog | `.overlay` around `.gh-submit`, with `role="dialog"` and `aria-modal` | A dialog for what a menu or an inline box can do |
| A result that passes | `toast(text)`: a short notice above the bottom bar, spoken too | A dialog |
| A message to act on | `.gh-banner`, with `.warn` or `.err`; inside a dialog `.warn` | `flash`: it goes away |
| Work going on | `.spin` with words that name the work | A spinner alone |

`sh scripts/shots/parts.sh` draws most of them in their states, one picture per part and theme and a sheet of them all, in `.shots/parts/`. With a name (`buttons`, `chips`, `dialog`, …) it draws only that part; `--dark` or `--light` only that theme. Look there before you build a part, and again after you change one. A new part or state goes in `scripts/shots/parts.ts`, drawn by the function the screen uses.

Do not style one of these to act like another: focus and `Esc` work differently in each.

### Buttons

The looks are those of Orca's `Button`: `outline-strong`, and `default` for `.primary`; its sizes `toolbar`, and `xs` for `.sm`.

- `.btn.primary`: the single affirmative action. A screen or dialog has one.
- `.btn`: every other action. All have the same weight.
- `.link`: the quiet action beside text or in the head of a comment (Ask, Edit, Fold), as Orca's `ghost-muted` `xs`; `.link.inline` is one inside a sentence (Retry after an error), without a box. In the **Conversation** tab and the wide view it is blue.
- `.icon-btn`: an icon alone, always with a [tooltip](#tooltips). Inside a `.btn-group` it is `.btn.icon`, with a tooltip too.
- `.danger` on `.btn` or `.link`: delete and discard of written text.
- **The way back stays quiet.** Cancel, Close and Dismiss lose nothing, so they are a `.link`, or a plain `.btn` beside another one: no colour, no fill. `Esc` does the same.

### Tooltips

A tooltip (`title`, with the same words in `aria-label`) names a control that has no visible words, or gives the full text of a cut one. Put the key after the name: `Files (B)`. What people need while they act is on the screen, not in a tooltip. It is drawn as Orca's (`editor/tip.tsx`), which the keyboard opens too: writing `title` is all it takes.

### Icons

- `Icon` (`editor/icons.tsx`) has the Lucide icons Orca shows; add one there. Else Octicons (MIT) or the SVG already used nearby, inline and with `currentColor`. No icon library, and no new icon written as text (`↻`, `×`, `▾`).
- What folds has `FoldArrow` before its words, in the button with `aria-expanded` or in the `summary`.
- 16px, 14px beside 12px text, or 12px alone in a 24px button. The colour comes from the text around it.
- `aria-hidden="true"` when words stand beside it.

### Shortcut chips

- `h('kbd', {}, keyLabel('⌘↵'))` inside the button, or `kbtn`; add `aria-keyshortcuts`. `keyLabel` writes the keys of the person's platform.
- Show only a key that works at that place. The handler and the chip name the same one.
- Keep keys out of translated labels.

### Forms

- A label above the field, a hint below it in `.gh-hint`.
- Keep the send button pressable when something is missing; on the press, say what under the field with `role="alert"`.
- `Enter` in one line, `Mod+Enter` in a text box, sends. Focus starts in the field people came for.

## Behaviour

### Feedback by duration

| Duration | Feedback |
| --- | --- |
| 0–100 ms | None. Anything visible reads as a glitch. |
| 100 ms–1 s | Disabled only. |
| 1–3 s | Disabled, with a spinner or other words. |
| 3 s and more, or several steps | Words that name the step, or progress. |

- Disable at once, so that nothing is sent twice. Show the spinner after about 200 ms, so that a fast answer shows nothing.
- Reserve the space a control will grow into (`width`, not `min-width`): it must not change size while it works.
- News that joins a waiting line goes at its end and has its place from the line's first draw, unseen and `inert` until needed, so nothing in the card moves when it comes or goes: **Waiting for a reply · 2:01 · Cancel · needs you · View in session**. An agent that asks for the person has the dot and the words of the header's agent button (`NeedsYou` in `editor/needs-you.tsx`).

### Siblings

Two parts that people see one after the other are one design: the same icons, keys and way to send. If yours must differ, either its role is different or the other one is wrong; then fix both. Without a sibling, match what is around it.

### Words

- Say only what is known. While something runs, say what runs; "sent", "found" and "deleted" need a result.
- Every text goes through `t()` and all languages in `src/i18n/`. Write each language as its own readers would, not word for word. `scripts/terms-policy.mjs`, part of `scripts/check-ci.sh`, fails when a word the [glossary](../src/i18n/GLOSSARY.md#replaced-words) replaced comes back.

How to write, with a pair from Verdict for each. The rules are drawn from VS Code's [setting descriptions](https://github.com/microsoft/vscode/wiki/Setting-Descriptions) and Korean strings, GitHub's [content guide](https://primer.style/foundations/content) and Orca's own texts; Korean also has the principles of `design/copy-v1.md`.

| | Rule | Do | Don't |
| --- | --- | --- | --- |
| 1 | A setting's name is a noun for what it controls | Selection explanations · 선택한 코드 설명 | Explain what you select · 드래그하면 설명 |
| 2 | Its description says the effect in one sentence, then the exception. It never repeats the name | …옆에 설명을 표시해요. 꺼도 선택 영역 옆의 버튼은 그대로 표시돼요. | 얼마나 자주 나올지는 … 정해요. |
| 3 | A button starts with its action and names what it acts on. Without that it has a verb alone | Submit review · 리뷰 제출 | OK · 확인 |
| 4 | A count has a noun as its label, and the labels of a row are of one kind | 표시 · 사용 · 닫기 · 무시 | 나옴 · 따라감 · 닫음 · 지나침 |
| 5 | A number in a sentence has its unit | 나머지 3회는 … · 평균 3.2초 | 나머지 3은 … |
| 6 | One word per concept, from the [glossary](../src/i18n/GLOSSARY.md). A new concept gets its row there first | 강조 for every highlight | 칠해요, 마킹해요, 강조해요 |
| 7 | A text that sends people to another control uses that control's name as it is on the screen | 보기 설정의 ‘커서 안내’ | 톱니바퀴에 있는 옵션 |
| 8 | Say what the software does, in the present. A person's act comes first only when it starts it | 이름을 더블클릭하면 사용처를 강조하고 … | 이름을 누르면 칠해 드려요 |
| 9 | Leave out filler: "please" (in English), "simply", "just", an apology, an exclamation mark | Try again. | Sorry, please just try again! |
| 10 | An error names what failed, what state things are in, and one thing to do | Couldn’t save the setting, so it was switched back. Try again. | Something went wrong. |
| 11 | English is in sentence case. Labels, titles and buttons have no full stop, descriptions have one | Cursor features | Cursor Features. |
| 12 | Korean sentences end in -요. Labels end in a noun, never in -음/-함/-됨 | 저장하지 않아요. · 사용 기록 | 저장하지 않습니다. · 기록 남김 |

### Motion

Only to show where something came from or went. Turn movement off under `prefers-reduced-motion`, keep the words that say it is working, and scroll with `scrollBehavior()`.

## When this guide is silent

Follow the nearest part in the same flow. If there is none, decide by the [UX criteria](../AGENTS.md#ux-criteria).
