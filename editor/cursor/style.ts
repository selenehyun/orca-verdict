// The agent cursor's CSS. Its colour (purple by default, the cursorColor setting; src/cursor/geometry.ts)
// is used for nothing else on the screen, so the cursor never reads as a severity or the person's own
// pointer. --agent is the fill, --agent-ink the words on it, --agent-line rings and the name tag.
export const cursorCss = String.raw`
:root { --agent: 167, 139, 250; --agent-ink: 27, 20, 51; --agent-deep: 109, 40, 217; --agent-line: var(--agent-deep); }
html.dark { --agent-line: var(--agent); }
.ac, .ac-dim, .ac-tag, .ac-cap, .ac-det { position: fixed; left: 0; top: 0; pointer-events: none; }
.ac { z-index: 30; will-change: transform, width, height, border-radius; box-sizing: border-box; border: 1.5px solid rgba(255,255,255,.92); box-shadow: 0 2px 8px rgba(0,0,0,.35); overflow: hidden; display: flex; align-items: center; color: rgb(var(--agent-ink)); font: 600 13px/1 var(--orca-font-sans); white-space: nowrap; }
.ac[hidden], .ac-tag[hidden] { display: none; }
.ac.spot { border: 2px solid rgb(var(--agent-line)); box-shadow: 0 0 0 1px rgba(255,255,255,.35), 0 2px 8px rgba(0,0,0,.25); }
.ac.hl { border-color: transparent; box-shadow: none; }
.ac.go { pointer-events: auto; cursor: pointer; }
html.dark .ac.hl { mix-blend-mode: screen; }
.ac .ac-txt { padding: 0 12px 0 13px; opacity: 0; transition: opacity 90ms linear; }
.ac .ac-txt.in { opacity: 1; transition-delay: 110ms; }
/* A label wraps like a short note (geometry.labelBox sizes it): up to 4 lines, then an ellipsis. A guide's pill stays one line. */
.ac.lbl { white-space: normal; }
.ac.lbl .ac-txt { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; line-height: 17px; word-break: keep-all; overflow-wrap: anywhere; }
.ac.go .ac-txt, .ac:not(.lbl) .ac-txt { overflow: hidden; text-overflow: ellipsis; }
.ac .ac-txt.busy::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: currentColor; vertical-align: 1px; animation: ac-wait 1s ease-in-out infinite; }
/* A box's caption (geometry.labelBox sizes it, at most 4 lines): the label's look, beside the box. */
.ac-cap { z-index: 30; box-sizing: border-box; max-width: 320px; padding: 5px 12px 5px 13px; border-radius: 12px; border: 1.5px solid rgba(255,255,255,.92); box-shadow: 0 2px 8px rgba(0,0,0,.35); background: rgb(var(--agent)); color: rgb(var(--agent-ink)); font: 600 13px/17px var(--orca-font-sans); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; word-break: keep-all; overflow-wrap: anywhere; opacity: 0; transition: opacity 120ms linear; }
.ac-cap.in { opacity: 1; transition-delay: 120ms; }
/* A PR remark's detail (Tab): the basis quoted from the diff in mono (click = that line), one reason, the keys. Clickable, so it takes pointer events. */
.ac-det { z-index: 30; box-sizing: border-box; max-width: 440px; padding: 8px 12px; border-radius: 10px; border: 1.5px solid rgb(var(--agent-line)); background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: 0 4px 16px rgba(0,0,0,.35); font: 500 12px/1.5 var(--orca-font-sans); display: grid; gap: 4px; opacity: 0; visibility: hidden; transition: opacity 120ms linear, visibility 0s 120ms; }
.ac-det.in { opacity: 1; visibility: visible; pointer-events: auto; transition: opacity 120ms linear; }
.ac-det-head, .ac-det-keys { font-size: 11px; color: var(--orca-muted-foreground); }
.ac-det .ac-basis { all: unset; cursor: pointer; white-space: pre-wrap; overflow-wrap: anywhere; font: 500 12px/1.45 var(--orca-font-mono, monospace); color: rgb(var(--agent)); border-radius: 4px; }
html:not(.dark) .ac-det .ac-basis { color: rgb(var(--agent-deep)); }
.ac-det .ac-basis:hover, .ac-det .ac-basis:focus-visible { background: rgba(var(--agent), .14); }
.ac-det-why { word-break: keep-all; overflow-wrap: anywhere; }
@keyframes ac-wait { 0%, 100% { opacity: .25; transform: scale(.7); } 50% { opacity: 1; transform: scale(1); } }
.ac .ac-txt small { font-weight: 500; opacity: .72; margin-left: 6px; }
.ac .ac-arrow { width: 100%; text-align: center; font-size: 18px; opacity: 0; }
.ac .ac-arrow.in { opacity: 1; animation: ac-nudge 1.1s cubic-bezier(.4,0,.2,1) 3 forwards; }
@keyframes ac-nudge { 0%, 100% { transform: translateY(-4px); } 50% { transform: translateY(5px); } }
/* A few cycles, then still: a loop that never ends keeps pulling the eye off the code. */
.ac.idle { animation: ac-breathe 2.4s ease-in-out 3; }
@keyframes ac-breathe { 0%, 100% { filter: none; } 25% { filter: brightness(.85); } 75% { filter: brightness(1.15); } }
/* The dim is its own layer, not the cursor: it stays on the target while the cursor turns from ring into label. */
.ac-dim { z-index: 29; border-radius: 10px; box-shadow: 0 0 0 200vmax rgba(0,0,0,.45); opacity: 0; transition: opacity 180ms ease, transform 260ms cubic-bezier(.2,.8,.2,1), width 260ms cubic-bezier(.2,.8,.2,1), height 260ms cubic-bezier(.2,.8,.2,1); }
.ac-dim.in { opacity: 1; }
.ac-tag { z-index: 31; font: 600 10px/1 var(--orca-font-sans); letter-spacing: .02em; color: rgb(var(--agent-line)); opacity: 0; transition: opacity 150ms; }
.ac-tag.in { opacity: 1; }
/* The highlighter on code is a Monaco decoration (it scrolls, folds and wraps with the lines): it sweeps in, holds, fades (anchors.paint swaps the classes). */
.monaco-editor .ac-hl { background: rgba(var(--agent), .30); }
.monaco-editor .ac-hl.in { animation: ac-sweep 420ms cubic-bezier(.2,.8,.2,1) both; }
.monaco-editor .ac-hl.out { animation: ac-fade 300ms ease forwards; }
@keyframes ac-sweep { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
@keyframes ac-fade { to { opacity: 0; } }
/* A selected identifier's other uses in the diff (painted at every level but off), and the ask offer beside a selection. */
.monaco-editor .ac-use { background: rgba(var(--agent), .22); box-shadow: inset 0 -1.5px 0 rgba(var(--agent), .85); border-radius: 2px; }
.ac-ask { position: fixed; left: 0; top: 0; z-index: 32; display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(var(--agent), .7); background: var(--orca-popover); color: var(--orca-popover-foreground); font: 500 12px/1.4 var(--orca-font-sans); box-shadow: 0 2px 8px rgba(0,0,0,.25); cursor: pointer; white-space: nowrap; }
.ac-ask[hidden] { display: none; }
.ac-ask:hover, .ac-ask:focus-visible { background: rgba(var(--agent), .18); }
.ac-ask kbd { font: 500 11px/1 var(--orca-font-mono, monospace); opacity: .75; }
.ac.ac-answer { z-index: 31; align-items: flex-start; overflow: clip; pointer-events: auto; white-space: normal; }
.ac-selection { box-sizing: border-box; flex: none; width: min(320px, calc(100vw - 19px)); max-height: min(337px, 55vh); overflow: auto; padding: 10px 12px; opacity: var(--answer-open, 1); color: var(--orca-popover-foreground); font: 500 13px/1.45 var(--orca-font-sans); overflow-wrap: anywhere; }
.ac-selection:not(.ac-question) [role=status]::before { content: ''; display: inline-block; width: 9px; height: 9px; margin-right: 6px; border-radius: 2px 5px 5px; background: rgb(var(--agent-line)); }
.ac-selection [aria-busy=true]::before { animation: ac-wait 1s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .ac-selection [aria-busy=true]::before { animation: none; } }
.ac-selection-actions { display: flex; gap: 6px; margin: 6px 0; }
.ac-selection summary { cursor: pointer; }
.ac-selection p { margin: 5px 0 0; }
.ac-selection [hidden], .ac-selection[hidden] { display: none; }
.ac-question { width: min(420px, calc(100vw - 19px)); font-weight: 400; }
.ac-question.waiting { width: 46px; height: 28px; padding: 0; display: grid; place-items: center; }
.ac-question.waiting[hidden] { display: none; }
.ac-question-close { position: sticky; top: 0; float: inline-end; margin: 0 0 4px 8px; }
.ac-question .answer-text { overflow-wrap: anywhere; }
.ac-question-dots { display: flex; gap: 4px; }
.ac-question-dots i { width: 5px; height: 5px; border-radius: 50%; background: rgb(var(--agent-line)); animation: ac-wait 1s ease-in-out infinite; }
.ac-question-dots i:nth-child(2) { animation-delay: .15s; }
.ac-question-dots i:nth-child(3) { animation-delay: .3s; }
@media (prefers-reduced-motion: reduce) { .ac-question-dots i { animation: none; } }
/* Header: the gear and its view settings menu, fixed so that it fits a narrow, zoomed or wrapped header. */
.ac-ctl { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; }
.btn.ac-gear { width: var(--ctl-h); padding: 0; }
.ac-menu { position: fixed; z-index: 40; box-sizing: border-box; width: min(340px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow: auto; padding: 6px; border-radius: 8px; background: var(--orca-popover); color: var(--orca-popover-foreground); font-size: 12.5px; box-shadow: 0 0 0 1px var(--orca-border), 0 8px 24px rgba(0,0,0,.25); }
.ac-menu [hidden], .ac-menu[hidden] { display: none; }
.ac-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; box-sizing: border-box; width: 100%; min-height: 32px; padding: 4px 8px; border-radius: 6px; text-align: left; }
.ac-row > span { flex: 1 1 auto; min-width: 0; }
.ac-row span kbd { margin-left: 6px; }
.ac-row small { display: block; }
button.ac-row { flex-wrap: nowrap; }
.ac-menu :is(button.ac-row, .ac-levels button):is(:hover, :focus-visible) { background: var(--ctl-hover); }
.ac-menu small { color: var(--orca-muted-foreground); font-size: 11px; overflow-wrap: anywhere; }
.ac-menu:lang(ko) small { word-break: keep-all; }
.ac-menu .ac-keys { display: block; padding: 4px 8px; }
.ac-menu hr { border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
.ac-row [aria-expanded]::after { content: '▾'; }
.ac-row [aria-expanded="true"]::after { content: '▴'; }
[role="switch"] > i { position: relative; flex: none; width: 28px; height: 16px; border-radius: 99px; background: var(--orca-muted-foreground); }
[role="switch"] > i::after { content: ''; position: absolute; left: 2px; top: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; }
[role="switch"][aria-checked="true"] > i { background: var(--focus); }
[role="switch"][aria-checked="true"] > i::after { left: 14px; }
.ac-levels { display: grid; grid-template-columns: max-content max-content minmax(0, 1fr); column-gap: 8px; }
.ac-levels button { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: baseline; padding: 6px 8px; border-radius: 6px; text-align: left; }
.ac-levels span { white-space: nowrap; }
.ac-levels button::before { content: '●'; color: rgb(var(--agent-line)); font-size: 9px; }
.ac-levels button[aria-checked="false"]::before { visibility: hidden; }
.ac-swatches { display: flex; flex-wrap: wrap; gap: 8px; }
.ac-swatches button { flex: none; width: 16px; height: 16px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0,0,0,.25); }
.ac-swatches button[aria-checked="true"] { box-shadow: 0 0 0 2px var(--orca-popover), 0 0 0 3.5px var(--orca-foreground); }
.ac-swatches button:focus-visible { outline-offset: 4px; }
/* PR mode's start card (editor/cursor/start-card.ts): the agent's outline on a popover, top-right of the code. */
.ac-start { position: fixed; z-index: 32; width: max-content; max-width: min(360px, calc(100vw - 24px)); box-sizing: border-box; padding: 12px 14px 10px; border-radius: 10px; border: 1.5px solid rgb(var(--agent-line)); background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: 0 8px 24px rgba(0,0,0,.28); font: 13px/1.4 var(--orca-font-sans); opacity: 0; transform: translateY(-6px); transition: opacity 180ms ease, transform 220ms cubic-bezier(.2,.8,.2,1); }
.ac-start.in { opacity: 1; transform: none; }
.ac-start[hidden] { display: none; }
.ac-start h3 { margin: 0 0 6px; font-size: 14px; font-weight: 600; }
.ac-start ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 1px; }
.ac-start button { display: flex; align-items: baseline; gap: 8px; width: 100%; padding: 5px 6px; margin: 0 -6px; box-sizing: content-box; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ac-start button:hover, .ac-start button:focus-visible { background: rgba(var(--agent), .16); outline: none; }
.ac-start kbd { flex: none; min-width: 16px; padding: 1px 0; border-radius: 4px; background: rgba(var(--agent), .22); color: inherit; font: 600 11px/14px var(--orca-font-mono, monospace); text-align: center; }
.ac-start b { flex: none; max-width: 60%; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
.ac-start span { flex: 1; min-width: 0; color: var(--orca-muted-foreground); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
.ac-start p { margin: 8px 0 0; color: var(--orca-muted-foreground); font-size: 11px; }
.ac-notice { font-size: 11px; color: var(--orca-muted-foreground); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  .ac .ac-txt.busy::before { animation: none; }
  .ac.idle, .ac .ac-arrow.in { animation: none; }
  .ac-dim { transition: opacity 120ms; }
  .ac-start { transform: none; transition: opacity 120ms; }
  .monaco-editor .ac-hl.in { animation: none; }
}
`
