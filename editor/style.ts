// Styles for the review inbox: one focal point at a time. Surfaces, text, focus ring and primary come
// from Orca's --orca-* variables (live in both themes). Orca has no variables for diff add/remove or for
// warning/info hues, or for an accent hue (--orca-ring is neutral), so those keep their own light and dark values keyed off `html.dark`.
// Text sizes, radii and spacing: the steps in docs/styleguide.md.
// Controls share one size set (--ctl-*): buttons, toggles and inputs, and one for chips/badges (--chip-*).
import { SPEAKS } from './cursor/renderer'

export const css = String.raw`
.changed-behavior-head { color: var(--orca-muted-foreground); font-size: 11px; padding: 8px 12px 4px; }
.plist .row.changed-behavior-row { display: flex; align-items: center; gap: 8px; width: calc(100% - 12px); padding: 7px 12px; text-align: left; }
.changed-behavior-row .tx { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.changed-behavior-row small { max-width: 42%; min-width: 0; margin-left: auto; color: var(--orca-muted-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.changed-behavior-inline, .behavior-under { box-sizing: border-box; border: 0; background: none; color: var(--orca-muted-foreground); padding: 0; font: var(--chip-font) var(--orca-font-sans); white-space: nowrap; cursor: pointer; }
.changed-behavior-inline { height: 24px; min-width: 24px; margin-left: 8px; }
.changed-behavior-inline span { padding: 0 2px; }
.changed-behavior-inline:hover, .changed-behavior-inline[aria-expanded="true"], .behavior-under:hover { color: var(--orca-foreground); }
.behavior-deleted-inline { position: absolute; }
.behavior-under { display: block; width: 100%; height: 16px; line-height: 16px; text-align: left; padding-inline: 4px; overflow: hidden; }
.zone-inner:has(> .behavior-under:only-child) { padding-block: 0; }
.layer-zone .behavior-under { width: var(--old-w); }
.layer-zone .behavior-under[data-side="new"] { margin-left: var(--new-x); width: var(--new-w); }
/* An opened changed behavior: lines of the diff over both columns, the numbers' place included. Never outlined: its row and its name say it is the one. */
.zone-inner:has(> .behavior-lines) { padding-top: 0; }
.zone-inner:has(> .behavior-lines:only-child) { padding: 0; }
.behavior-lines { --at: var(--code-left); display: grid; margin-left: calc(-1 * var(--code-left)); width: calc(var(--code-left) + var(--new-x) + var(--new-w)); }
.behavior-lines[data-now] { outline: none !important; }
.behavior-lines.split { grid-template-columns: calc(var(--code-left) + var(--old-w)) minmax(0, 1fr); }
.behavior-lines.split > .before { grid-column: 1; }
.behavior-lines.split > .after { --at: calc(var(--new-x) - var(--old-w)); grid-column: 2; }
.behavior-side { position: relative; display: flex; align-items: start; min-width: 0; padding-left: var(--at); font-size: var(--ctl-font); line-height: 20px; background: linear-gradient(color-mix(in srgb, var(--behavior-tone) var(--tint), transparent) 0 0), var(--orca-background); }
.behavior-side.before { --behavior-tone: var(--del); }
.behavior-side.after { --behavior-tone: var(--add); }
.behavior-side.ranged::before { content: ''; position: absolute; left: 0; top: calc(-1 * var(--join, 0px)); bottom: 0; width: 3px; background: var(--orca-foreground); }
.behavior-side.after.ranged::before { left: var(--edge, 0px); }
.behavior-side.aside::before { margin-left: 6px; }
.behavior-side > i { position: absolute; left: calc(var(--at) - 9px); font: 10px/20px var(--code-font); }
.behavior-side > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.behavior-side b { margin-right: 6px; color: var(--orca-muted-foreground); font-weight: 500; }
.behavior-side > .link { flex: none; margin: -2px 4px -2px 0; }
.behavior-lines:not(:hover) .link:not(:focus-visible, [aria-expanded="true"]) { opacity: 0; }
.behavior-ask { min-width: 0; padding: 4px 8px 8px var(--at); background: var(--orca-background); }
.behavior-change { padding: 2px 4px; margin-top: 4px; border-radius: 4px; background: color-mix(in srgb, var(--behavior-tone) 4%, transparent); overflow-wrap: anywhere; }
.behavior-change.before { --behavior-tone: var(--del); }
.behavior-change.after { --behavior-tone: var(--add); }
.behavior-change > span:first-child { color: color-mix(in srgb, var(--behavior-tone) 45%, var(--orca-foreground)); }
.behavior-change b { color: var(--orca-muted-foreground); font-size: var(--ctl-font); font-weight: 500; }
.gh-asked.about-behavior { box-sizing: border-box; }
.gh-behavior { margin: 4px 0; overflow-wrap: anywhere; }

.selection-mark-gutter { display: flex; align-items: center; justify-content: center; }
.selection-mark-dot { position: relative; border: 0; border-radius: 3px; background: transparent; color: var(--orca-primary); cursor: pointer; }
.selection-mark-gutter .selection-mark-dot { display: grid; place-items: center; width: 100%; height: 100%; padding: 0; }
.selection-mark-point { pointer-events: none; display: block; height: min(11px, 100%); aspect-ratio: 1; border-radius: 50%; background: currentColor; }
.selection-mark-group { width: 100%; height: 100%; }
.selection-mark-points { --intervals: 1; pointer-events: none; display: flex; align-items: center; justify-content: center; direction: ltr; width: 100%; height: 100%; container-type: size; }
.selection-mark-points:has(.selection-mark-point:nth-child(3)) { --intervals: 2; }
.selection-mark-points .selection-mark-point { --point-size: min(11px, 100cqw, 100cqh); flex: none; width: var(--point-size); height: var(--point-size); box-sizing: border-box; border: 1px solid var(--orca-background); }
.selection-mark-points .selection-mark-point + .selection-mark-point { margin-left: calc(min(4.4px, (100cqw - var(--point-size)) / var(--intervals)) - var(--point-size)); }
.selection-mark-picker { position: fixed; inset: auto; margin: 0; max-width: min(360px, calc(100vw - 16px)); max-height: min(320px, calc(100vh - 16px)); overflow: auto; padding: 4px; border: 1px solid var(--orca-border); border-radius: 6px; color: var(--orca-popover-foreground); background: var(--orca-popover); }
.selection-mark-picker > strong { display: block; padding: 4px 6px; }
.selection-mark-choice { display: grid; gap: 3px; width: 100%; text-align: start; padding: 6px; background: transparent; border: 0; color: inherit; cursor: pointer; }
.selection-mark-choice:hover, .selection-mark-choice:focus-visible { background: var(--orca-accent); }
.selection-mark-choice code { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--orca-muted-foreground); }
.selection-mark-dot.changed { color: var(--orca-muted-foreground); }
.selection-mark-dot.changed .selection-mark-point { background: transparent; box-shadow: inset 0 0 0 1px currentColor; }
.selection-mark-dot.in-file { padding: 0 4px; font-size: .85em; }
.selection-mark-dot:focus-visible, .host .monaco-editor :is(.selection-mark-dot, .with-finding > .gm):focus-visible { outline: 1px solid var(--focus); outline-offset: -1px; }
.selection-mark-ink { cursor: pointer; background: color-mix(in srgb, var(--orca-primary) 16%, transparent); text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--orca-primary) 58%, transparent); text-underline-offset: 2px; }
.selection-mark-ink.changed { text-decoration-style: dashed; }
.ac-selection-stale { color: var(--orca-muted-foreground); }
.ac-selection-stale:lang(ko) { word-break: keep-all; overflow-wrap: anywhere; }

:root {
  --tone-critical: var(--orca-destructive); --tone-caution: #b45309; --tone-minor: var(--orca-muted-foreground); --tone-info: #2563eb; --tone-neutral: color-mix(in srgb, var(--orca-foreground) 55%, transparent);
  --add: #1a7f37; --del: var(--orca-destructive);
  --focus: #2f6fde;
  /* Code that only moved. */
  --moved: #2b7de9; --moved-tint: color-mix(in srgb, var(--moved) 12%, transparent); --moved-title: 24%;
  /* The box to look at now (main.ts showNow): grey, as blue is the keyboard's and purple the agent's. */
  --now: color-mix(in srgb, var(--orca-foreground) 60%, var(--orca-background));
  --code-font: var(--orca-font-mono); --code-size: 12px; --code-lh: 1.6;
  --tint: 5%; --tint-hot: 16%; --risk: #d4a72c; --tint-risk: 32%; --risk-ink: color-mix(in srgb, var(--tone-caution) 75%, var(--orca-foreground)); --tint-line: 9%;
  /* Cards and controls: a surface a step off the editor, hairlines from the foreground. */
  --surface: var(--orca-background); --line: color-mix(in srgb, var(--orca-foreground) 12%, transparent);
  --ctl: color-mix(in srgb, var(--orca-foreground) 3%, var(--orca-background)); --ctl-hover: color-mix(in srgb, var(--orca-foreground) 8%, var(--orca-background));
  --ctl-line: color-mix(in srgb, var(--orca-foreground) 22%, transparent); --ctl-line-hover: color-mix(in srgb, var(--orca-foreground) 38%, transparent);
  /* Orca's Button and Checkbox. */
  --btn: var(--orca-background); --btn-hover: var(--orca-accent); --btn-line: color-mix(in oklab, var(--orca-muted-foreground) 75%, transparent); --btn-shadow: 0 1px 2px rgb(0 0 0 / .05); --ghost-hover: var(--orca-accent);
  /* A list of boxes: what lies between them. */
  --well: color-mix(in srgb, var(--orca-foreground) 6%, var(--orca-background));
  --shadow: 0 1px 2px rgba(0,0,0,.06), 0 6px 20px rgba(0,0,0,.08);
  /* Orca's Popover, DropdownMenu and Dialog; --floating-border comes with its components. */
  --pop-shadow: 0 16px 36px rgba(0,0,0,.24), inset 0 1px 0 rgba(255,255,255,.14); --menu-shadow: 0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.08); --menu-hover: color-mix(in oklab, #000 8%, transparent); --menu-line: rgb(0 0 0 / .07); --thumb-shadow: 0 1px 3px rgba(0,0,0,.1), 0 1px 2px -1px rgba(0,0,0,.1);
  --dialog-shadow: 0 20px 60px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.08); --dialog-behind: color-mix(in oklab, #000 55%, transparent);
  --ctl-h: 28px; --ctl-h-sm: 24px; --ctl-px: 10px; --ctl-gap: 6px; --ctl-font: 12px; --ctl-radius: var(--orca-radius); --btn-radius: calc(var(--orca-radius) * .8);
  --chip-h: 18px; --chip-px: 6px; --chip-font: 11px; --chip-radius: 999px;
  color-scheme: light;
}
/* The box itself has the keyboard: blue inside the grey, so both show. */
[data-now]:focus-visible { box-shadow: inset 0 0 0 4px var(--focus); }
@media (forced-colors: active) { [data-now]:focus-visible { outline-width: 4px !important; outline-offset: -4px !important; } } /* no shadows there */
html.dark {
  --focus: #4c8dff; --moved: #4c9bff; --moved-tint: color-mix(in srgb, var(--moved) 17%, transparent); --moved-title: 34%; --tone-caution: #e3b341; --tone-info: #58a6ff; --add: #3fb950; --tint: 6%; --tint-hot: 14%; --risk: var(--tone-caution); --tint-line: 11%;
  --surface: color-mix(in srgb, #fff 5%, var(--orca-background)); --ctl: color-mix(in srgb, #fff 7%, var(--orca-background)); --ctl-hover: color-mix(in srgb, #fff 12%, var(--orca-background));
  --btn: color-mix(in oklab, var(--orca-input) 30%, transparent); --btn-hover: color-mix(in oklab, var(--orca-input) 50%, transparent); --btn-line: color-mix(in oklab, var(--orca-muted-foreground) 60%, transparent); --ghost-hover: color-mix(in oklab, var(--orca-accent) 50%, transparent);
  --well: var(--orca-background);
  --shadow: 0 1px 2px rgba(0,0,0,.3), 0 8px 24px rgba(0,0,0,.35);
  --pop-shadow: 0 20px 44px rgba(0,0,0,.42), inset 0 1px 0 rgba(255,255,255,.04); --menu-shadow: 0 12px 32px rgba(0,0,0,.45); --menu-hover: color-mix(in oklab, #fff 14%, transparent); --menu-line: rgb(255 255 255 / .09);
  --dialog-shadow: 0 24px 72px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.06);
  color-scheme: dark;
}
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: var(--orca-background); color: var(--orca-foreground); }
body { font: 13px/1.5 var(--orca-font-sans); display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto auto minmax(0, 1fr) auto auto; overflow: hidden; }
.list-slot { display: contents; }
button { font: inherit; color: inherit; cursor: pointer; background: none; border: 0; padding: 0; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
/* Orca's ShortcutKeyCombo, compact. */
kbd { display: inline-flex; align-items: center; justify-content: center; padding: 0 4px; border: 1px solid color-mix(in oklab, var(--orca-border) 80%, transparent); border-radius: 4px; background: color-mix(in oklab, var(--orca-secondary) 70%, transparent); font: 500 11px/16px var(--orca-font-sans); color: var(--orca-muted-foreground); }
/* Text fields, one look everywhere: a border that shows an empty field (3:1; the host's --orca-input is 1.3:1), a sans
   face, one focus ring (no outline beside the border; high contrast shows the transparent one). Listed by class so
   Monaco's own input area is never touched; :where keeps each field's own sizes winning. */
:where(.gh-input, .gh-url, .gh-pick, .ask-more textarea, .compose textarea, .compose input) { box-sizing: border-box; width: 100%; min-height: var(--ctl-h); padding: 5px var(--ctl-px); font: 13px/1.5 var(--orca-font-sans); color: inherit; background: transparent; border: 1px solid color-mix(in oklab, var(--orca-muted-foreground) 75%, transparent); border-radius: var(--btn-radius); transition: border-color .12s, box-shadow .12s; }
html.dark :where(.gh-input, .gh-url, .gh-pick, .ask-more textarea, .compose textarea, .compose input) { background: color-mix(in oklab, var(--orca-input) 30%, transparent); }
:where(.gh-input, .gh-url, .gh-pick, .ask-more textarea, .compose textarea, .compose input)::placeholder { color: var(--orca-muted-foreground); opacity: 1; }
/* The html prefix outranks Monaco's .monaco-editor textarea:focus outline (cards sit in its view zones; its CSS loads later). */
html :is(.gh-input, .gh-url, .gh-pick, .ask-more textarea, .compose textarea, .compose input):focus-visible { outline: 2px solid transparent; border-color: var(--focus); box-shadow: 0 0 0 3px color-mix(in oklab, var(--focus) 50%, transparent); }
:where(.gh-url, .gh-pick, .compose input) { padding-block: 0; }
.gh-pick option { background: var(--orca-popover); color: var(--orca-popover-foreground); }
/* Orca's Checkbox on the browser's own box, which keeps its keys, its focus and a click that is refused. */
input[type="checkbox"] { appearance: none; display: inline-grid; place-content: center; width: 16px; height: 16px; margin: 0; flex: none; border: 1px solid var(--btn-line); border-radius: 4px; background: var(--orca-background); box-shadow: var(--btn-shadow); cursor: pointer; }
input[type="checkbox"]:checked { border-color: var(--orca-primary); background: var(--orca-primary); color: var(--orca-primary-foreground); }
:is(input[type="checkbox"]:checked, .gh-merge-menu [aria-checked="true"])::before { content: ''; width: 14px; height: 14px; background: currentColor; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E"); }
input[type="checkbox"]:disabled { opacity: .5; cursor: not-allowed; }
@media (forced-colors: active) { input[type="checkbox"] { appearance: auto; } }
/* One chip: a small rounded label (state, author, pending, counts) on the text baseline of its row. */
.gh-badge, .gh-state, .file-status, .live-tag, span.verdict { display: inline-flex; align-items: center; height: var(--chip-h); padding: 0 var(--chip-px); border-radius: var(--chip-radius); font: 500 var(--chip-font)/1 var(--orca-font-sans); white-space: nowrap; flex: none; }
.st { display: inline-flex; align-items: center; gap: 6px; color: var(--orca-muted-foreground); white-space: nowrap; }
.st.fixed { color: var(--orca-foreground); }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--sev); flex: none; display: inline-block; }

/* Monaco diff editors: one per file, as tall as their content; the page scrolls. */
/* One grid cell: the top edge below stays under the stuck title row while the code box goes on up behind both. */
.track:not([hidden]) { position: relative; display: grid; grid-template: 100% / 100%; }
.track > .host, .track::before { grid-area: 1 / 1; top: var(--stick); }
/* The box's top line and corners, over the code and the title row's last pixel, with the page's colour outside the corners. */
.track::before { content: ''; position: sticky; z-index: 3; height: calc(var(--orca-radius) + 2px); margin-bottom: calc(var(--box-end) - var(--orca-radius) - 2px); border-radius: var(--orca-radius) var(--orca-radius) 0 0; outline: 1px solid var(--orca-border); box-shadow: 0 0 0 var(--orca-radius) var(--orca-background); clip-path: inset(-2px -2px 2px); /* 2px, or its bottom line shows in a zoomed window */ pointer-events: none; }
.host { position: sticky; isolation: isolate; border-radius: var(--orca-radius); overflow: hidden; outline: 1px solid var(--orca-border); }
.host.waits { content-visibility: hidden; }
.host.stale-form-marks .monaco-editor :is(.line-delete-selectable, .inline-deleted-margin-view-zone, .view-overlays .line-delete, .view-overlays .line-insert, .gutter-delete, .gutter-insert, .delete-sign, .insert-sign) { visibility: hidden; }
.host.stale-form-marks .monaco-editor :is(.char-insert, .char-delete) { background: none; border: 0; }
/* The halves meet in the box's own line, not in Monaco's shadows. */
.host .monaco-diff-editor.side-by-side .editor.original { box-shadow: none; }
.host .monaco-diff-editor.side-by-side .editor.modified { box-shadow: -1px 0 var(--orca-border); }
.host .monaco-editor:not([data-caret]) .cursors-layer { display: none; }
/* A press on an icon is one on what it stands in: Monaco reads the className of what is pressed as a string, which an SVG element's is not. A diagram's names are pressed themselves. */
.host svg:not(.answer-diagram svg) { pointer-events: none; }
.host .monaco-editor .hunk-line { background: var(--orca-muted); }
.host .monaco-editor .gap-line { background: color-mix(in srgb, var(--tone-info) 5%, transparent); }
/* A row with skipped lines, in both columns with their numbers. Opaque, as the grey under it ends at the code. */
.host .monaco-editor .gap-row { background: color-mix(in srgb, var(--tone-info) 13%, var(--orca-background)); }
/* On such a row: its button at the end of the line numbers of each column, and its two edges to drag, which leave the buttons free.
   The line on an edge is as Monaco draws it between unchanged regions; an open edge stays with the code it pulled. */
/* A file can have hundreds of them: those out of view cost no layout. The edges reach 2 px over the row. */
.gap-row-on { position: absolute; z-index: 4; top: 0; left: 0; right: 0; pointer-events: none; content-visibility: auto; overflow-clip-margin: 2px; --new-code: calc(var(--code-left) + var(--new-x)); --new-side: calc(var(--code-left) + var(--old-w)); }
.gap-row-on:has(.gap-edge:is(.extended, .dragging, :hover, :focus-visible)) { content-visibility: visible; }
.gap-row-on:has(.gap-edge.extended) { z-index: 6; } /* its edge can straddle the padding of a Split card */
.gap-btn { position: absolute; top: 0; left: calc(var(--new-code) - 24px); display: grid; place-items: center; width: 24px; height: var(--row); padding: 0; border: 0; border-radius: 4px; background: none; color: var(--orca-foreground); cursor: pointer; pointer-events: auto; }
.gap-btn.old { left: calc(var(--code-left) - 24px); }
.gap-btn[hidden] { display: none; }
.gap-btn:is(:hover, :focus-visible) { background: color-mix(in srgb, var(--orca-foreground) 14%, transparent); }
.gap-edge { position: absolute; left: 0; right: 0; height: 9px; transform: translateY(var(--rest, 0px)); }
.gap-edge.top { top: -2px; }
.gap-edge.bottom { bottom: -2px; }
.gap-edge::after { content: ''; position: absolute; left: 0; right: 0; height: 4px; transition: background-color .1s ease-out; }
.gap-edge.bottom::after { bottom: 0; }
.gap-edge:is(:hover, :focus-visible, .dragging)::after { background: var(--focus); }
.gap-edge:focus-visible { outline: 2px solid transparent; }
.gap-edge > i { position: absolute; top: 0; bottom: 0; pointer-events: auto; touch-action: none; }
.gap-edge > :nth-child(1) { left: 0; width: calc(var(--code-left) - 24px); }
.gap-edge > :nth-child(2) { left: var(--code-left); width: var(--old-w); }
.gap-edge > :nth-child(3) { left: var(--new-side); width: calc(var(--new-code) - var(--new-side) - 24px); }
.gap-edge > :nth-child(4) { left: var(--new-code); right: 0; }
.gap-edge.n > i { cursor: n-resize; }
.gap-edge.s > i { cursor: s-resize; }
.gap-edge.n.s > i { cursor: ns-resize; }
.gap-edge.dragging::after { transform: translateY(var(--grip, 0px)); }
.gap-edge:is(:hover, :focus-visible, .dragging)::before {
  content: ''; position: absolute; left: 50%; top: 50%; z-index: 1; width: 8px; height: 10px;
  transform: translate(-50%, calc(-50% + var(--grip, 0px)));
  background: var(--orca-foreground); clip-path: polygon(0 46%, 50% 0, 100% 46%, 65% 46%, 65% 100%, 35% 100%, 35% 46%);
}
.gap-edge.s:not(.n)::before { transform: translate(-50%, calc(-50% + var(--grip, 0px))) rotate(180deg); }
.gap-edge.n.s::before { clip-path: polygon(0 32%, 50% 0, 100% 32%, 65% 32%, 65% 68%, 100% 68%, 50% 100%, 0 68%, 35% 68%, 35% 32%); }
.gap-btn:focus-visible { outline-offset: -2px; }
:is(.gap-btn, .gap-edge)[aria-busy="true"] { opacity: .5; }
.gap-btn svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
/* The handles of Focus view's "N hidden lines": Monaco sizes them without their borders, and places the row by that. */
.host .diff-hidden-lines :is(.top, .bottom) { box-sizing: content-box; }
.host .monaco-editor .hunk-text { color: var(--orca-muted-foreground); }
.hot-line.tone-critical, .hot-edge.tone-critical { --sev: var(--tone-critical); } .hot-line.tone-caution, .hot-edge.tone-caution { --sev: var(--tone-caution); }
.hot-line.tone-minor, .hot-edge.tone-minor { --sev: var(--tone-minor); } .hot-line.tone-info, .hot-edge.tone-info { --sev: var(--tone-info); } .hot-line.tone-neutral, .hot-edge.tone-neutral { --sev: var(--tone-neutral); }
/* The evidence lines: a stronger tint and the card's rail colour on their left edge. */
.host .monaco-editor .hot-line { background: color-mix(in srgb, var(--sev, var(--focus)) var(--tint-hot), transparent); }
.host .monaco-editor .hot-edge { background: var(--sev, var(--focus)); width: 3px !important; margin-left: 2px; }
/* A line with a potential issue (new-code.tsx). See-through, so that a finding's tint, a selection and a comment's range show with it; its bar stands beside theirs. */
.host .monaco-editor .risk-line { background: color-mix(in srgb, var(--risk) var(--tint-risk), transparent); }
/* All yellow: over the green of an added line it would be olive. The green of its changed words stays. */
.host .monaco-editor :has(> .risk-line) > :is(.line-insert, .gutter-insert) { background: none; }
.host .monaco-editor .risk-edge { box-shadow: inset 3px 0 var(--risk); }
.host .monaco-editor :has(> .gh-range-edge) > .risk-edge { margin-left: 3px; }
.risk-sign { display: grid; place-items: center end; width: 100%; height: 100%; padding: 0; /* clear of the bars at its left */ transform: translateX(3px); border: 0; border-radius: 4px; background: none; color: var(--risk-ink); cursor: pointer; }
.risk-icon svg { display: block; width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.25; stroke-linecap: round; stroke-linejoin: round; }
.risk-ticks { position: fixed; z-index: 3; width: 8px; pointer-events: none; }
.risk-ticks > i { position: absolute; right: 0; width: 100%; height: 4px; background: var(--risk); forced-color-adjust: none; }
.risk-say { display: flex; align-items: center; gap: 8px; line-height: 1.5; } .risk-say > span { min-width: 0; } .risk-say > :is(.spin, .btn) { flex: none; } .risk-say > .btn { margin-left: auto; }
/* ...and that edge carries on down the margin and turns into the card. */
.zone-link { position: absolute; inset: 0; pointer-events: none; }
.zone-link::before { content: ''; position: absolute; left: var(--x); top: 0; width: 3px; height: var(--y); background: var(--sev); }
.zone-link::after { content: ''; position: absolute; left: var(--x); top: calc(var(--y) - 3px); width: calc(var(--w) + 2px); height: 3px; background: var(--sev); border-bottom-left-radius: 3px; }
.focus .host .monaco-editor .dim { opacity: .45; }
.host .gm { cursor: pointer; }
.host .gm::before { content: ''; position: absolute; left: 50%; top: 50%; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: var(--sev); }
.host .gm.decided::before { background: transparent; box-shadow: inset 0 0 0 1.5px var(--sev); }
.host .gm.current::before { width: 10px; height: 10px; margin: -5px 0 0 -5px; box-shadow: 0 0 0 2px var(--orca-background), 0 0 0 4px var(--sev); }
.host .question-band { box-shadow: inset 3px 0 rgb(var(--agent-line)); }
.host .gm.question-new::before { width: auto; height: auto; margin: 0; transform: translate(-50%, -50%); color: rgb(var(--agent-line)); background: none; box-shadow: none; line-height: 1; }
.host .gm.question-new::before { content: '•'; font-size: 20px; }
/* With an explanation on its line: both in the one lane, the dot of the explanation over the edge of this one. */
.selection-mark-gutter.with-finding { container-type: size; }
.with-finding > * { position: absolute; top: 0; } /* Monaco makes the box around them a block */
.with-finding > .gm { left: 0; width: 45%; height: 100%; padding: 0; border: 0; background: none; }
.with-finding > :not(.gm) { right: 0; width: 55%; }
.with-finding .selection-mark-point { height: min(11px, 55cqw); }
.with-finding .selection-mark-dot:not(.changed) > .selection-mark-point { box-shadow: 0 0 0 1px var(--orca-background); }
.with-finding .changed > .selection-mark-point { background: var(--orca-background); }
.with-finding .selection-mark-points .selection-mark-point { --point-size: min(7px, 100cqw, 100cqh); }
.host .with-finding > .gm::before { left: calc(min(8px, 40cqw) / 2 + 2.5px); margin: 0; transform: translate(-50%, -50%); }
.host .with-finding > .gm:not(.question-new)::before { width: min(8px, 40cqw); height: min(8px, 40cqw); }
.host .with-finding > .gm.current:not(.question-new)::before { box-shadow: 0 0 0 1px var(--orca-background), 0 0 0 2.5px var(--sev); }
.gm.tone-critical { --sev: var(--tone-critical); } .gm.tone-caution { --sev: var(--tone-caution); } .gm.tone-minor { --sev: var(--tone-minor); } .gm.tone-info { --sev: var(--tone-info); } .gm.tone-neutral { --sev: var(--tone-neutral); }
/* Above Monaco's .view-lines, which otherwise covers view zones: real clicks and text selection in a card went to the code layer. */
/* Off macOS, Monaco lets no text inside the editor be selected; a card's can be. */
.zone { user-select: text; white-space: normal; font: 13px/1.5 var(--orca-font-sans); color: var(--orca-foreground); letter-spacing: normal; z-index: 1; }
/* Monaco hides a zone past the edge, and the box typed in would lose the focus and the next letters: it stays, far out of view (as a split slot does). */
.zone:not([monaco-visible-view-zone], .layer-zone):is(.keep-focus, :has(textarea:focus, input[type="text"]:focus)) { display: block !important; top: -1000000px !important; }
.zone.cut, .zone-link.cut { overflow: clip; } /* the card that an edge is dragged over (gaps.ts) */
.zone-inner { width: var(--zone-w, auto); margin-left: var(--zone-x, 0); padding: 4px 0; }
.zone .card { margin: 4px 0 8px; }
.zone .chip { width: 100%; margin: 2px 0; }
.zone .note { margin: 4px 24px 8px 0; }
.loose .card, .loose .chip { margin-left: 8px; }
/* Split, and the line history: one layer over both columns; each slot sits at its (empty) zone's top. */
.zone-layer { position: absolute; left: 0; right: 0; top: 0; height: 0; z-index: 5; }
.layer-zone { position: absolute; left: var(--code-left, 0px); right: 0; }
.layer-zone .card, .layer-zone .chip, .layer-zone .note { margin-left: 0; }

/* Explanations: claim first, then the steps (a chain), then how to follow them. */
.explain-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 12px 0 4px; }
.steps { list-style: none; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 0; padding: 0; }
.steps li { display: inline-flex; align-items: center; gap: 4px; }
.steps .arrow { color: var(--orca-muted-foreground); font-size: 11px; opacity: .7; }
.step { font: var(--ctl-font) var(--code-font); height: var(--ctl-h-sm); padding: 0 8px; border-radius: var(--btn-radius); border: 1px solid var(--btn-line); background: var(--btn); box-shadow: var(--btn-shadow); color: var(--orca-foreground); white-space: nowrap; }
.step:hover { border-color: var(--orca-muted-foreground); background: var(--btn-hover); }
.step[aria-current="true"] { border-color: var(--focus); background: var(--btn-hover); }
.step.unverified { color: var(--orca-muted-foreground); text-decoration: line-through dotted; border-style: dashed; }
/* Orca's ghost-muted button in its size xs. */
.link { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: var(--ctl-h-sm); padding: 0 8px; border-radius: var(--btn-radius); font-size: var(--ctl-font); font-weight: 500; line-height: 16px; color: var(--orca-muted-foreground); transition: color .15s, background-color .15s; }
.link:hover { background: var(--ghost-hover); color: var(--orca-accent-foreground); }
/* In a sentence, Orca's inlineText: no box of its own. */
.link.inline { justify-content: start; min-height: 0; padding: 0; line-height: inherit; text-align: start; }
.link.inline:hover { background: none; text-decoration: underline; text-underline-offset: 4px; }
/* Under text: the words stay in line with it, and the row keeps its height. */
.link.more, .more-row .link, .answer-earlier > .link, .conv-more, .wide-old > .link { margin-inline-start: -8px; }
.more-row .link, .answer-earlier > .link, .cost-head .link, .skills-head .link { margin-block: -3px; } .answer-earlier > .link { align-self: start; }
.cost-head .link, .skills-head .link { margin-inline-end: -8px; }
.link kbd { height: 16px; min-width: 16px; }
.unverified-why { font-size: 12px; color: var(--orca-muted-foreground); margin: 4px 0; }
span.unverified-why { margin-left: 8px; }
.unverified-why::before { content: '●'; color: var(--tone-caution); margin-right: 6px; font-size: 8px; vertical-align: 1px; }
.narration kbd { margin-left: 2px; }
.narration:focus-visible { outline-offset: -2px; }
.more-row { display: inline-flex; align-items: center; gap: 10px; }
.more-row .asked { font-size: 11px; color: var(--orca-muted-foreground); }
.live-error { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12px; }
.ask-more { margin: 4px 0 8px; }
.ask-more .say { font-weight: 600; }
.ask-more .choices { display: flex; flex-wrap: wrap; gap: 8px; }
.ask-more textarea { resize: none; min-height: 32px; max-height: 9.5em; overflow-y: auto; }
/* The selected code the question is about: kept as code (its line breaks), a few lines then scroll. */
.ask-quote { margin: 0; border: 1px solid var(--line); border-radius: var(--orca-radius); background: var(--orca-muted); }
.ask-quote figcaption { display: flex; justify-content: space-between; align-items: center; padding: 2px 8px; font-size: 11px; color: var(--orca-muted-foreground); border-bottom: 1px solid var(--line); }
.ask-quote .link { width: var(--ctl-h-sm); margin-block: -3px; padding: 0; }
.ask-quote pre { margin: 0; padding: 6px 8px; font: 12px/1.45 var(--orca-font-mono); white-space: pre; overflow: auto; max-height: calc(6 * 1.45em + 12px); }
/* An on-the-spot answer: its own short track under the chain, set off by a rule on the left. */
.answer-row { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; padding-left: 10px; border-left: 2px solid var(--line); }
.answer-head { font-size: 11px; color: var(--orca-muted-foreground); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.answer-tail { display: inline-grid; white-space: nowrap; }
.answer-tail > * { grid-area: 1 / 1; }
.more-coming { margin-left: 6px; }
.spin, .monaco-hover .codicon-loading { display: inline-block; width: 8px; height: 8px; border: 1.5px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 1s linear infinite; vertical-align: -1px; }
@keyframes spin { to { transform: rotate(360deg); } }
.monaco-hover .codicon-loading::before { content: none; }
@media (prefers-reduced-motion: reduce) { .spin, .monaco-hover .codicon-loading { animation: none; } }
.answer-text { font-size: 12.5px; }
.answer-row .progress { font-size: 12px; color: var(--orca-muted-foreground); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.answer-row .progress .link { margin-left: 8px; }
span.verdict { font-weight: 600; }
.verdict.v-confirmed { color: color-mix(in srgb, var(--add) 80%, var(--orca-foreground)); background: color-mix(in srgb, var(--add) 14%, transparent); }
.verdict.v-refuted { color: color-mix(in srgb, var(--tone-critical) 80%, var(--orca-foreground)); background: color-mix(in srgb, var(--tone-critical) 14%, transparent); }
.verdict.v-unknown { color: var(--orca-muted-foreground); background: var(--ctl); }
.evidence { margin: 0; padding-left: 16px; font-size: 12px; display: grid; gap: 2px; }
.evidence li { overflow-wrap: anywhere; } .evidence li .link { margin-right: 6px; } .evidence code { white-space: pre-wrap; font-size: 11px; }
.narration .ask-more, .narration .answer-row { margin: 8px 0 0; }
.answer-earlier { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; font-size: 12px; }
.claim-line .track-q { color: var(--orca-muted-foreground); font-size: 11px; }
.live-tag { color: var(--orca-muted-foreground); border: 1px solid var(--line); }

/* Walkthrough: one full file in place of the diff, the step's lines lit and its note right under them. */
.body > .diff, .body > .walk { grid-column: 2; grid-row: 1; }
.walk { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.walk[hidden], .diff[hidden] { display: none; }
.narration { padding: 8px 24px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; overflow: auto; box-shadow: 0 1px 0 var(--orca-border); }
.narration .claim-line { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.narration:has(.thread) { max-height: 55%; }
.narration .thread { grid-auto-rows: max-content; max-height: 32vh; overflow: auto; margin: 4px 0; overflow-wrap: anywhere; }
.narration .steps { margin: 4px 0; }
.narration .nav { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.walk-location { position: relative; min-width: 0; }
.walk-file-chip { position: absolute; left: 0; top: 50%; translate: 0 -50%; width: max-content; max-width: 100%; display: inline-flex; gap: 4px; white-space: nowrap; padding: 2px 6px; border: 1px solid var(--focus); border-radius: var(--ctl-radius); background: var(--orca-accent); color: var(--orca-accent-foreground); font: 12px var(--code-font); }
.walk-file-chip[hidden] { display: none; }
.walk-file-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.walk-location:has(.walk-file-chip:not([hidden])) .where { opacity: 0; }
.narration .where { font: 12px var(--code-font); color: var(--orca-muted-foreground); }
.narration .spacer { flex: 1; }
.narration .trail .where { color: var(--orca-foreground); font-weight: 600; min-width: 0; overflow-wrap: anywhere; } .narration .trail .side { font-size: 11px; color: var(--orca-muted-foreground); }
/* Go to definition: the name under the pointer with the modifier held, and the list under its line. */
::highlight(symbol-link) { text-decoration: underline; color: var(--focus); }
html.symbol-link .monaco-editor .view-line, html.symbol-link .monaco-editor .view-line * { cursor: pointer !important; }
.symbols-said { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
html.symbols-busy, html.symbols-busy * { cursor: progress !important; }
html.symbols-caret .monaco-editor .cursors-layer { display: block; }
.monaco-editor .peekview-widget > .body { display: block; border-top-color: var(--line) !important; }
/* As a card: the accent on top alone, hairlines below. */
.monaco-editor .zone-widget .zone-widget-container.reference-zone-widget { border-bottom-color: var(--orca-border) !important; }
.peekview-widget .peekview-actions .action-label { border-radius: var(--ctl-radius); color: var(--orca-muted-foreground); }
.peekview-widget .peekview-actions .action-label:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
html .monaco-editor .monaco-editor-overlaymessage .message { border-radius: var(--ctl-radius); box-shadow: var(--shadow); }
.symbol-package-note {
  color: var(--orca-muted-foreground); font-size: 12px; font-style: normal;
}
.symbol-package-note { flex-basis: 100%; }
/* Monaco's hover: the type of a name, and the definition behind the link. It goes while the agent cursor speaks. */
html .monaco-editor .monaco-resizable-hover, html .monaco-editor .monaco-hover { border-radius: var(--ctl-radius); }
html .monaco-editor .monaco-resizable-hover { box-shadow: var(--shadow); }
.monaco-hover p:has(> :is(.codicon-info, .codicon-loading):first-child) {
  display: grid; grid-template-columns: 14px minmax(0, 1fr); align-items: start; gap: 6px; color: var(--orca-muted-foreground);
}
/* Match Monaco's hover selector so its inherited foreground and size do not win. */
.monaco-hover .markdown-hover .hover-contents p > :is(.codicon-info, .codicon-loading):first-child {
  box-sizing: border-box; width: 14px; height: 14px; margin: calc((1lh - 14px) / 2) 0 0;
  font-size: inherit; line-height: inherit; color: var(--orca-muted-foreground);
}
/* Monaco strips aria-hidden from Markdown; omit the glyph from the accessible text. */
.monaco-hover p > .codicon-info:first-child::before {
  display: block; width: max-content; margin-inline: auto; color: inherit; font-size: 14px; line-height: 14px; /* style-ok: The text size applies only to the 14px icon glyph. */
  content: var(--verdict-icon, '') / '' !important;
}
[style*="--verdict-type-room"] :is(.monaco-hover, .monaco-scrollable-element, .monaco-hover-content) {
  max-height: var(--verdict-type-room) !important;
}
.monaco-hover .codicon-copy { --verdict-icon: '⧉'; }
body:has(${SPEAKS}, .line-card:popover-open) .monaco-resizable-hover { display: none !important; } /* Monaco sets it on the element */
.peekview-widget .monaco-progress-container { position: relative; height: 0; overflow: visible; z-index: 1; }
.peekview-widget .progress-bit { background: var(--vscode-progressBar-background); }
@media (prefers-reduced-motion: reduce) { .peekview-widget .monaco-progress-container.infinite .progress-bit { width: 100%; animation: none; } }
.peekview-widget .monaco-tl-twistie { --verdict-icon: ''; transform: none !important; }
.peekview-widget .monaco-tl-twistie::before { flex: none; box-sizing: border-box; width: 7px; height: 7px; border: solid; border-radius: 0; border-width: 0 1.2px 1.2px 0; transform: translateY(-1.5px) rotate(45deg); }
.peekview-widget .monaco-tl-twistie.collapsed::before { transform: translateX(-1.5px) rotate(-45deg); }
.peekview-widget .monaco-tl-twistie:not(.collapsible)::before { display: none; }
.peek-note { box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 4px 8px 4px 20px; border-top: 1px solid var(--line); background: var(--surface); color: var(--orca-muted-foreground); font: 12px/1.5 var(--orca-font-sans, sans-serif); overflow-wrap: anywhere; }
.peek-note[hidden] { display: none; }
/* The heading above the first file of a kind, in the row of that file (symbols.ts HEAD_PX). Monaco gives a row the height of its line too. */
.peek-headed { line-height: 23px !important; }
.peek-headed .monaco-tl-row { box-sizing: border-box; padding-top: 24px; }
.peek-headed .monaco-tl-row::before { content: attr(data-heading); position: absolute; inset: 0 0 auto; height: 24px; padding-left: 12px; background: var(--vscode-peekViewResult-background); color: var(--orca-muted-foreground); font: 11px/24px var(--orca-font-sans, sans-serif); }
/* The history of lines (line-history.tsx), under them as that list is: as high from the start as it stays, and its sides one under the other where they are narrow. */
.line-history { container-type: inline-size; box-sizing: border-box; display: flex; flex-direction: column; height: min(400px, 60vh); min-height: 160px; overflow: hidden; resize: vertical; border-block: 1px solid var(--focus); border-bottom-color: var(--orca-border); background: var(--surface); color: var(--orca-foreground); font: 12px/1.5 var(--orca-font-sans, sans-serif); }
.line-history.lh-only-note { height: auto; min-height: 0; resize: none; }
.lh-head { display: flex; align-items: center; gap: 8px; min-height: var(--ctl-h); padding-left: 20px; border-bottom: 1px solid var(--line); }
.lh-head > b { flex: none; } .lh-head > :is(.where, .lh-count) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .lh-head .where, .lh-meta, .lh-count { color: var(--orca-muted-foreground); }
.lh-body { position: relative; flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; overflow-anchor: none; padding: 4px 20px 12px; background: var(--orca-background); } /* draw() holds the place */
.lh-commit { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr); column-gap: 12px; margin-inline: -8px; padding: 6px 8px 2px; }
.lh-commit:focus-visible, .lh-body:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; border-radius: 6px; }
.lh-commit::before { content: ''; position: absolute; left: 18px; top: 32px; bottom: -6px; border-left: 1px solid var(--orca-border); }
.lh-commit > .gh-avatar { margin: 2px 0 0; }
.lh-what { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; min-height: var(--ctl-h-sm); overflow-wrap: anywhere; }
.lh-what .gh-badge { gap: 4px; height: var(--ctl-h-sm); margin-left: auto; border-color: var(--btn-line); border-radius: var(--btn-radius); background: var(--btn); box-shadow: var(--btn-shadow); color: var(--focus); cursor: pointer; }
.lh-what .gh-badge:hover { border-color: var(--orca-muted-foreground); background: var(--btn-hover); }
html.dark .line-card .gh-badge { background: transparent; }
.lh-what .gh-badge svg { width: 10px; height: 10px; fill: currentColor; }
.lh-what .lh-file { margin-left: auto; } .lh-file + .gh-badge { margin-left: 0; }
.lh-hash { min-height: var(--ctl-h-sm); padding: 0 2px; border: 0; border-radius: var(--btn-radius); background: none; color: var(--orca-muted-foreground); font: var(--chip-font) var(--code-font); cursor: pointer; }
.lh-hash:hover { background: var(--ghost-hover); color: var(--orca-accent-foreground); }
.lh-of { grid-column: 2; display: grid; justify-items: start; gap: 6px; min-width: 0; margin-top: 4px; } .lh-of > .gh-hint { margin: 0; } .lh-comments { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: var(--ctl-h-sm); } .lh-comments .gh-hint { margin: 0; } .lh-diff, .lh-thread { justify-self: stretch; min-width: 0; }
.lh-diff { border: 1px solid var(--line); border-radius: 6px; overflow: hidden; } .lh-diff .rows { font: var(--code-size)/1.6 var(--code-font); } .lh-diff .rows + .rows { border-top: 1px solid var(--line); } .lh-diff .row { display: flex; }
.lh-diff .no { flex: none; min-width: 4ch; padding: 0 8px 0 4px; text-align: right; color: var(--orca-muted-foreground); user-select: none; } .lh-diff .sign { flex: none; width: 2ch; } .lh-diff .code { min-width: 0; font: inherit; tab-size: 4; }
.lh-diff mark { border-radius: 4px; background: color-mix(in srgb, var(--add) var(--tint-line), transparent); color: inherit; } .lh-diff .del mark { background: color-mix(in srgb, var(--del) var(--tint-line), transparent); }
.lh-thread + .lh-thread { border-top: 1px solid var(--line); padding-top: 4px; } .lh-more { margin: 4px 0 0 32px; }
.line-history .peek-note > *:empty { display: none; }
@container (max-width: 480px) { .lh-head .where { display: none; } .lh-head { padding-left: 8px; } .lh-body, .line-history .peek-note { padding-inline: 8px; } .lh-commit { margin-inline: -4px; padding-inline: 4px; } .lh-commit::before { display: none; } .lh-what b { flex: 1 0 100%; } .lh-of { grid-column: 1 / -1; } .lh-diff { overflow-x: auto; } .lh-diff .rows { width: max-content; min-width: 100%; font-size: 11px; } .lh-diff .code { white-space: pre; } .lh-more { margin-left: 0; } .line-history .btn.sm { height: auto; min-height: var(--ctl-h-sm); white-space: normal; text-align: left; } }
@media (max-width: 520px) { .line-history { margin-left: calc(-1 * var(--code-left, 0px)); } } /* as main.ts tiny() */
/* Who last changed the line, at its end (line-note.tsx), and its card. Where its export is used (reach.ts) looks the same. */
.line-note, .reach-note { box-sizing: border-box; height: var(--row); margin-left: 24px; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--orca-muted-foreground); font: 12px/var(--row) var(--orca-font-sans, sans-serif); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.line-note:is(:hover, :focus-visible, [aria-expanded="true"]), .reach-note:is(:hover, :focus-visible) { color: var(--orca-foreground); }
.risk-note { box-sizing: border-box; display: flex; align-items: center; gap: 6px; height: var(--row); margin-left: 24px; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--risk-ink); font: 600 12px/var(--row) var(--orca-font-sans, sans-serif); white-space: nowrap; cursor: pointer; }
.risk-note > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; } .risk-note > .risk-icon { flex: none; } .risk-note:hover { text-decoration: underline; }
.risk-note { pointer-events: none; } .risk-note > span { pointer-events: auto; } /* its start can be under the name of a changed behavior */
.risk-name { display: flex; align-items: center; gap: 6px; color: var(--risk-ink); font-weight: 600; } .risk-from { display: grid; gap: 4px; justify-self: stretch; min-width: 0; } .risk-from .lh-meta { overflow-wrap: anywhere; } .risk-card > b { font-size: 13px; }
.reach-notes { display: flex; gap: 16px; margin-left: 24px; }
.reach-note { display: flex; min-width: 0; margin-left: 0; white-space: pre; }
.reach-note > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.reach-note > .reach-what { flex-shrink: 1000; } /* the number stays longest */
.line-delete > .line-note-box { position: absolute; }
.line-card { box-sizing: border-box; position: fixed; inset: auto; width: min(430px, calc(100vw - 16px)); max-height: min(360px, calc(100vh - 16px)); margin: 0; padding: 12px; overflow: auto; overscroll-behavior: contain; border: 1px solid var(--orca-border); border-radius: 10px; background: var(--orca-card); color: var(--orca-foreground); box-shadow: var(--pop-shadow); font: 12px/1.5 var(--orca-font-sans, sans-serif); white-space: normal; cursor: default; }
.line-card:popover-open { display: grid; justify-items: start; gap: 8px; } .line-card > .lh-what, .line-card > .lh-diff { justify-self: stretch; } .line-card .gh-avatar { margin: 0; } .line-card .gh-hint { margin: 0; } .line-card .lh-diff { min-width: 0; }
.walk-host { flex: 1; min-height: 0; }
.walk-patch { overflow: auto; padding-left: 24px; font: var(--code-size)/1.6 var(--code-font); }
.walk { overflow: hidden; }
.walk-host .monaco-editor .walk-line { background: color-mix(in srgb, var(--focus) 16%, transparent); }
.walk-host .monaco-editor .walk-line.unverified { background: color-mix(in srgb, var(--orca-muted-foreground) 10%, transparent); }
@property --walk-trail-opacity { syntax: '<number>'; inherits: true; initial-value: 1; }
@property --walk-sweep-inset { syntax: '<percentage>'; inherits: true; initial-value: 100%; }
@property --walk-sweep-opacity { syntax: '<number>'; inherits: true; initial-value: 0; }
.walk-host .monaco-editor .walk-trail { background: color-mix(in srgb, var(--focus) 16%, transparent); opacity: var(--walk-trail-opacity); }
.walk-host .monaco-editor .walk-sweep { background: linear-gradient(90deg, color-mix(in srgb, var(--focus) 32%, transparent), transparent); clip-path: inset(0 var(--walk-sweep-inset) 0 0); opacity: var(--walk-sweep-opacity); }
@media (prefers-reduced-motion: reduce) {
  .walk-host .monaco-editor .walk-trail { opacity: 1; }
  .walk-host .monaco-editor .walk-sweep { display: none; }
}
.walk-host .monaco-editor .hot-edge { background: var(--focus); width: 3px !important; margin-left: 2px; }
.walk-host .monaco-editor .cursors-layer { display: none; }
.walk-note { margin: 4px 24px 12px 8px; padding: 12px 16px; max-width: 760px; border-radius: calc(var(--orca-radius) * 1.5); background: var(--orca-card); color: var(--orca-card-foreground); box-shadow: inset 3px 0 0 var(--ctl-line-hover), 0 0 0 1px var(--orca-border), 0 8px 24px rgba(0,0,0,.12); }
.walk-note p { margin: 4px 0; }
.walk-note .suggestion { color: var(--orca-muted-foreground); }
.walk-note-head { display: flex; align-items: center; gap: 8px; font-size: 11px; }
.walk-note-head .sev { font-weight: 600; color: var(--sev); }
.walk-note-head code { font: 11px var(--code-font); color: var(--orca-muted-foreground); }
.walk-note-head .loc { margin-left: auto; color: var(--orca-muted-foreground); }
.walk-note.unverified { box-shadow: inset 3px 0 0 var(--orca-muted-foreground), 0 0 0 1px var(--orca-border); }
.walk-note.unverified p { color: var(--orca-muted-foreground); }

/* Header */
header.top { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 8px 16px; min-width: 0; min-height: 48px; }
.top-title { container-type: inline-size; display: flex; align-items: center; gap: 12px; flex: 1 1 160px; min-width: 0; }
.top h1 { margin: 0; font-size: 13px; font-weight: 600; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.top :is(.progress, .review-numbers) { font-size: var(--ctl-font); color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; white-space: nowrap; }
.top .review-numbers { flex: none; max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.review-numbers > span + span::before { content: ' · '; white-space: pre; }
@container (max-width: 350px) {
  .review-numbers:has(> .waiting) > .blocking { display: none; }
  .review-numbers .blocking:first-child + .waiting::before { content: none; }
}
@media (max-width: 600px) {
  .top-title { flex-basis: calc(100% - var(--ctl-h) - 12px); }
}
@container (max-width: 280px) {
  .review-numbers:has(> .waiting) > .decided { display: none; }
  .review-numbers > .waiting::before { content: none; }
}
.top .progress b { color: var(--orca-foreground); }
.meter { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--orca-border); }
.meter span { display: block; height: 100%; background: var(--focus); transform-origin: 0 0; }
.icon-btn { width: var(--ctl-h); height: var(--ctl-h); flex: none; border-radius: var(--btn-radius); display: inline-grid; place-items: center; color: var(--orca-muted-foreground); transition: color .15s, background-color .15s, opacity .15s; }
.icon-btn:where(:hover:not(:disabled, [aria-disabled="true"])) { background: var(--ghost-hover); color: var(--orca-accent-foreground); }
/* Orca's segmented control, small. */
/* What folds: FoldArrow (icons.tsx) before its words, on their first line. */
.fold-arrow { flex: none; }
:is([aria-expanded="true"], details[open] > summary) .fold-arrow { rotate: 90deg; }
summary:has(> .fold-arrow) { position: relative; padding-left: 18px; list-style: none; cursor: pointer; }
summary > .fold-arrow { position: absolute; left: 0; top: calc((1lh - 14px) / 2); }
.segmented { display: inline-flex; flex: none; padding: 2px; border: 1px solid var(--orca-border); border-radius: var(--btn-radius); background: color-mix(in oklab, var(--orca-background) 50%, transparent); }
.seg { padding: 2px var(--ctl-px); border-radius: calc(var(--orca-radius) * .6); /* style-ok: Orca's rounded-sm */ font-size: var(--ctl-font); line-height: 16px; color: var(--orca-muted-foreground); white-space: nowrap; transition: color .15s, background-color .15s; }
.seg:hover { color: var(--orca-foreground); }
.seg[aria-checked="true"] { background: var(--orca-accent); color: var(--orca-accent-foreground); font-weight: 500; }
.hintbar { padding: 4px 16px; font-size: 11px; color: var(--orca-muted-foreground); background: var(--orca-muted); }
.hintbar:has(.btn, .gh-pick):not([hidden]) { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.hintbar .gh-pick { flex: 0 1 auto; min-width: 0; max-width: 100%; height: var(--ctl-h-sm); min-height: 0; font: 12px var(--code-font); color: var(--orca-foreground); }
.narrow-icon svg { margin-inline: 2px; vertical-align: -3px; }
.hintbar.draft-ready { color: var(--orca-foreground); }
.hintbar .btn { max-width: 100%; height: auto; min-height: var(--ctl-h-sm); white-space: normal; overflow-wrap: anywhere; }
.checks.fail { color: var(--tone-critical); border-color: color-mix(in srgb, var(--tone-critical) 45%, var(--btn-line)); }
.cdot { width: 7px; height: 7px; border-radius: 50%; background: var(--tone-neutral); }
.cdot.pass { background: var(--add); } .cdot.fail { background: var(--tone-critical); } .cdot.pending { background: var(--tone-caution); }
.checks-pop { position: fixed; z-index: 40; width: max-content; min-width: min(300px, calc(100vw - 24px)); max-width: min(460px, calc(100vw - 24px)); overflow: auto; padding: 10px 12px; border: 1px solid var(--floating-border); border-radius: var(--btn-radius); background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: var(--pop-shadow); font-size: 12px; }
.ck-group + .ck-group { margin-top: 10px; }
.ck-title { color: var(--orca-muted-foreground); margin: 6px 0 4px; }
.ck-group ul { list-style: none; margin: 0; padding: 0; }
.ck { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; overflow-wrap: anywhere; gap: 6px; padding: 2px 0; align-items: center; }
.ck .st { color: var(--orca-muted-foreground); }
.ck.fail .g, .ck.fail .st { color: var(--tone-critical); } .ck.pass .g { color: var(--add); } .ck.pending .g { color: var(--tone-caution); }
.delta { border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--focus) 7%, var(--orca-background)); }
.delta-row { display: flex; align-items: center; gap: 10px; padding: 5px 16px; font-size: 12px; min-height: 32px; }
.delta-row b { font-weight: 600; }
.delta-row .chip-n { padding: 1px 8px; border-radius: 999px; background: var(--orca-muted); color: var(--orca-foreground); white-space: nowrap; }
.delta-row .chip-n.fixed { background: color-mix(in srgb, var(--add) 18%, transparent); }
.delta-row .chip-n.answered { background: color-mix(in srgb, var(--tone-info) 16%, transparent); }
.delta-row .spacer { flex: 1; }
.delta-row .btn { height: var(--ctl-h-sm); }
.delta-hunk { margin: 0 16px 8px; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
.delta-hunk .label { padding: 5px 10px; font-size: 12px; color: var(--orca-muted-foreground); border-bottom: 1px solid var(--line); }
.delta-hunk .rows { font: var(--code-size)/1.6 var(--code-font); max-height: 180px; overflow: auto; background: var(--orca-background); }
.delta-hunk .row { display: grid; grid-template-columns: 16px 1fr; padding-left: 8px; white-space: pre; }
.fix.new { border-color: color-mix(in srgb, var(--add) 55%, var(--line)); }
.fix .label { display: flex; gap: 8px; align-items: center; }
.fix .fixed-tag { color: var(--add); font-weight: 600; }
.fix .verdict { margin-left: auto; }
.cta { white-space: nowrap; }

/* Layout */
.body { display: grid; grid-template-columns: 272px 1fr; min-height: 0; }
body.list-collapsed .body { grid-template-columns: 0 1fr; }

/* Diff */
.diff { overflow: auto; padding: 16px 24px 48px; min-width: 0; scroll-padding: 64px; }
/* Not padding: a box is never lower than its padding, so a low window would push the diff under the bar. */
@property --room { syntax: '<length>'; inherits: false; initial-value: 0px; }
.diff::after { content: ''; display: block; --room: inherit; height: var(--room); overflow-anchor: none; }
/* --box-end: when this much of the code box is left, its top edge and the title row go up with it, so it stays a whole box. */
.file { --box-end: calc(2 * var(--orca-radius) + 2px); display: flow-root; margin-bottom: 24px; }
.fold-picture { position: absolute; left: 0; overflow: clip; overflow-clip-margin: 2px; }
.file-fold-toolbar:has(button) { display: flex; justify-content: flex-end; padding: 0 8px 4px; }
.file-head { margin-bottom: var(--box-end); } .file-head + .gh-top { display: flow-root; margin-top: calc(-1 * var(--box-end)); }
.file-head { position: sticky; top: -16px; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px; min-height: 44px; background: var(--orca-background); box-shadow: -2px 0 var(--orca-background), 2px 0 var(--orca-background); /* over the box's side lines */ font: 12px var(--code-font); color: var(--orca-muted-foreground); }
.file.current .file-head { color: var(--orca-foreground); }
.file-head .form-diff-note { flex-basis: 100%; }
.file:has(> .track[hidden]) > .file-head .form-diff-note { display: none; }
.file-head .name { flex: 1 1 120px; min-width: 0; min-height: var(--ctl-h-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; font-weight: 600; }
.file-head .plus { color: var(--add); } .file-head .minus { color: var(--del); margin-right: 4px; }
.file-head .plus, .file-head .minus { font-variant-numeric: tabular-nums; white-space: nowrap; }
.file-head-name { display: contents; }
/* The count takes its room from the name beside it, so the row never wraps for it. Where the two have little, it is only a number. */
.file-head-name:has(> .risk-count) { container-type: inline-size; display: flex; flex: 1 1 120px; align-items: center; gap: 8px; min-width: 0; }
.file-head-name:has(> .risk-count) .name { flex: 0 1 auto; }
.risk-count { display: inline-flex; flex: none; align-items: center; gap: 4px; height: var(--ctl-h-sm); padding: 0 8px; border: 1px solid var(--risk); border-radius: var(--chip-radius); background: color-mix(in srgb, var(--risk) 18%, transparent); color: var(--risk-ink); font: 600 var(--chip-font)/1 var(--orca-font-sans); font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; }
.risk-count:hover { background: color-mix(in srgb, var(--risk) 30%, transparent); }
.risk-count > b { display: none; font-weight: 600; }
@container (width < 240px) { .risk-count { padding: 0 6px; } .risk-count > span { display: none; } .risk-count > b { display: inline; } }
.file-head .behavior-count { padding: 0 4px; margin-inline: -4px; font-family: var(--orca-font-sans); white-space: nowrap; font-variant-numeric: tabular-nums; }
.file-head .behavior-count:hover { background: transparent; color: var(--orca-foreground); text-decoration: underline; }
/* The size of a picture comes once it is read: until then its room is kept, so that the row does not wrap for it. A narrow row leaves it to the
   picture's box: both widths are the same file's, without its padding here and its border there. */
.file-head { container-type: inline-size; } .file-head .counts { display: contents; }
.file-head .counts.picture { display: inline-flex; justify-content: flex-end; gap: 8px; min-width: 3ch; }
.file-head .counts.sized { min-width: calc(12ch + 12px); } .file-head .counts.both { min-width: calc(20ch + 12px); }
@container (width < 704px) { .file-head .counts.picture { min-width: 3ch; } .file-head .counts .size { display: none; } }
@container (width >= 718px) { .screens-size { display: none; } }
.file-head-meta, .file-head-actions, .file-head-count, .file-head-end { display: contents; }
/* A review that names its PR can lay out its GitHub controls while their state is read. */
.file-head :is(.gh-viewed, .gh-pair > .btn)[inert] { visibility: hidden; }
.file-head .gh-pair > [inert] + .btn { border-radius: var(--btn-radius); border-inline-start-width: 1px; }
@container (width >= 480px) {
  .file-head:has(.file-head-count) .file-head-meta > * { order: 1; }
  .file-head:has(.file-head-count) :is(.file-head-actions > :not(.file-head-count), .file-head-end > *) { order: 2; }
}
@container (width < 720px) { /* the label holds the count's place before it comes, so nothing beside it moves */
  .file-head-count { display: grid; align-items: center; justify-items: start; font: 500 var(--ctl-font)/16px var(--orca-font-sans); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .file-head-count > *, .file-head-count::before { grid-area: 1 / 1; }
  .file-head-count::before { content: attr(data-label); visibility: hidden; }
}
@container (width < 480px) {
  .file-head-actions:has(.file-head-count) { display: flex; flex: 1 0 100%; flex-wrap: wrap; justify-content: end; min-width: 0; align-items: center; gap: 8px; }
  .file-head-count { flex: 1 0 auto; min-height: var(--ctl-h-sm); margin-inline-end: -4px; }
}
.file-head .btn, .file-head .gh-viewed, .file-head .gh-badge, .file-view { font-family: var(--orca-font-sans); }
.forms-turn { max-width: 100%; height: auto; min-height: var(--ctl-h); white-space: normal; }
.file-view .seg { min-height: 24px; font-weight: 500; }
.file-preview { min-width: 0; min-height: 64px; border: 1px solid var(--line); border-radius: var(--orca-radius); }
.preview-status { margin: 16px; color: var(--orca-muted-foreground); }
.file-preview.preview-waiting { position: sticky; top: var(--preview-stick); z-index: 2; height: 0; min-height: 0; border: 0; pointer-events: none; }
.preview-waiting > .preview-status { position: absolute; inset: 0 auto auto 0; margin: 0; padding: 4px 8px; background: var(--orca-background); }
.md-preview { padding: clamp(12px, 4vw, 36px); font: 13px/1.6 var(--orca-font-sans); overflow-wrap: anywhere; }
.md-preview :is(h1, h2, h3, h4, h5, h6) { margin: 20px 0 12px; line-height: 1.25; scroll-margin-top: 72px; }
.md-preview h1 { font-size: 24px; } /* style-ok: a rendered document title has the scale of GitHub's Markdown headings. */
.md-preview h2 { font-size: 20px; } /* style-ok: section titles in a rendered document sit between its title and a UI title. */
.md-preview h3 { font-size: 15px; }
.md-preview :is(h1, h2) { padding-bottom: 6px; border-bottom: 1px solid var(--line); }
.md.md-preview .pic { vertical-align: middle; } /* in a sentence it stays in the line, as on GitHub */
.md-preview [data-md-word] > .picture-at > .pic { max-width: calc(100% - 4px); margin: 2px; box-shadow: 0 0 0 2px var(--md-change); } /* it covers the mark behind it */
.md-preview [data-md-change] { --md-edge: linear-gradient(var(--del) 50%, var(--add) 50%); }
.md-preview :is([data-md-change="added"], [data-md-word="added"]) { --md-change: var(--add); --md-edge: linear-gradient(var(--add), var(--add)); }
.md-preview :is([data-md-change="removed"], [data-md-word="removed"]) { --md-change: var(--del); --md-edge: linear-gradient(var(--del), var(--del)); }
.md-preview :is(div, p, li, aside, h1, h2, h3, h4, h5, h6, blockquote)[data-md-change] {
  margin-block: 8px; padding-inline-start: 8px; background: var(--md-edge) left / 2px 100% no-repeat;
}
.md-preview tr[data-md-change] > :first-child { background: var(--md-edge) left / 2px 100% no-repeat; }
.md-preview [data-md-word] { position: relative; /* holds its hidden label: outside the diff's scroll it makes the whole page scroll */ background-color: color-mix(in srgb, var(--md-change) 22%, transparent); }
.md-preview ins[data-md-word] { text-decoration: none; }
.md-preview :is(p, th, td, h1, h2, h3, h4, h5, h6) > [data-md-word] { padding-inline: 2px; border-radius: 4px; }
.md-preview [data-md-word] + [data-md-word] { margin-inline-start: 2px; }
.md-preview div[data-md-change] > [data-md-word], .md-preview li[data-md-change] > [data-md-word] { display: block; }
.md-preview del[data-md-word] { text-decoration: line-through; }
.md-preview div[data-md-change] > del[data-md-word] { text-decoration: none; }
.md-preview div[data-md-change] > del[data-md-word] :is(p, li, pre, td, th, h1, h2, h3, h4, h5, h6) { text-decoration: line-through; }
.md-preview [data-md-change] > [data-md-word] > .md-code { background-color: color-mix(in srgb, var(--md-change) 10%, var(--orca-background)); }
.md-preview .md-alert { --alert: var(--tone-info); margin: 12px 0; padding: 4px 12px; border-inline-start: 3px solid var(--alert); }
.md-preview .md-alert[data-alert="tip"] { --alert: var(--add); }
.md-preview .md-alert[data-alert="warning"] { --alert: var(--tone-caution); }
.md-preview .md-alert[data-alert="caution"] { --alert: var(--del); }
.md-preview .md-alert-title { color: var(--alert); font-weight: 600; }
.md-preview .md-footnotes { margin-top: 16px; border-top: 1px solid var(--line); }
.md-preview .md-front-matter { background: var(--orca-muted); }
/* An HTML file as a page. It is as tall as the screen allows, whatever is in it: the frame tells nothing of its size. */
.file-preview .screens-name { flex-wrap: wrap; gap: 0 8px; white-space: normal; }
.file-preview .screens-name > :is(b, .gh-hint) { flex: 0 1 auto; overflow-wrap: anywhere; }
.page-frames { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 1px; background: var(--line); }
.page-frames figure { min-width: 0; margin: 0; display: flex; flex-direction: column; background: var(--orca-background); }
.page-frames figure[hidden] { display: none; }
.page-frames figcaption { padding: 6px 12px; border-bottom: 1px solid var(--line); font: 600 13px/1.5 var(--orca-font-sans); }
.page-frames p { margin: 16px; }
.page-frames iframe { display: block; width: 100%; height: min(70vh, 720px); border: 0; background: #fff; /* style-ok: a page without a colour of its own is white in a browser, in both themes */ color-scheme: light; }
.page-wide { margin-top: 16px; }
.page-wide .page-frames iframe { height: calc(100vh - 180px); min-height: 320px; }
.page-out { border-bottom: 1px solid var(--line); font: 13px/1.5 var(--orca-font-sans); }
.page-out p { margin: 0; padding: 0 12px 8px; font-size: 12px; }
.page-out ul { margin: 0; padding: 0; list-style: none; }
.page-out > ul { max-height: 280px; overflow: auto; }
.page-bar, .page-out li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; padding: 6px 12px; }
.page-out li { border-top: 1px solid var(--line); }
/* The name and what it is take what the buttons leave, in a narrow window too. */
.page-out li > :is(.page-fold, .page-what), .page-out li li > code { flex: 1 1 0; }
.page-bar > .page-fold { flex: 1 1 auto; }
.page-fold { display: flex; align-items: baseline; gap: 6px; min-width: 0; min-height: 24px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.page-fold svg { display: block; align-self: center; color: var(--orca-muted-foreground); }
.page-fold > [aria-hidden] { flex: none; align-self: flex-start; margin-top: 3px; }
.page-fold:focus-visible { outline: 1px solid var(--focus); outline-offset: 2px; }
.page-fold > span, .page-what { min-width: 0; overflow-wrap: anywhere; }
.page-what { min-height: 24px; align-content: center; }
.page-out :is(.page-fold, .page-what) b { margin-inline-end: 4px; }
.page-out :is(.page-fold, .page-what) .page-about { display: inline-block; }
.page-about { color: var(--orca-muted-foreground); }
.page-out li > ul { flex: 1 1 100%; padding-inline-start: 16px; }
.page-out li li { border: 0; padding: 2px 0; }
.page-out li li > .page-about { flex: 1 1 100%; order: 1; }
.page-out code { min-width: 0; overflow-wrap: anywhere; font: 12px/1.5 var(--code-font); }
/* Under the name where there is no room beside it. */
.page-in li > .page-what { flex: 1 1 200px; }
.page-kept { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; min-width: 0; overflow-wrap: anywhere; }
.page-told { margin: 0; padding: 6px 12px; border-bottom: 1px solid var(--line); font: 13px/1.5 var(--orca-font-sans); }
.gh-merge-menu:has(.page-way) { overflow-y: auto; }
.page-way { display: block; width: 100%; max-width: 268px; min-height: 26px; padding: 5px 10px; border: 0; border-radius: var(--btn-radius); background: transparent; color: inherit; font: 13px/16px var(--orca-font-sans); text-align: start; cursor: default; }
.page-way:focus { background: var(--menu-hover); }
.page-way:focus-visible { outline: 1px solid var(--focus); outline-offset: -2px; }
.page-way small { display: block; font-size: 11px; color: var(--orca-muted-foreground); }
/* Before and after pictures. Each picture has a room of one height, whatever its size and before it is there. */
.screens { --screens-h: 300px; container-type: inline-size; margin: 8px 0; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--orca-foreground); font: 13px/1.5 var(--orca-font-sans); }
.screens-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 6px 12px; border-bottom: 1px solid var(--line); }
/* One line each: what arrives late makes nothing taller. */
.screens-name { line-height: 20px; flex: 1 1 200px; min-width: 0; display: flex; gap: 8px; align-items: baseline; white-space: nowrap; }
.screens-name > b { overflow: hidden; text-overflow: ellipsis; }
.screens-name > .gh-hint { flex: 0 .01 auto; overflow: hidden; text-overflow: ellipsis; }
/* Beside a size, which is shown whole, the name and the note share what is left. */
@container (width < 718px) { .screens-name > .screens-size { flex: none; } .screens-size + .gh-hint { flex-shrink: 1; } }
.screens-step { display: inline-flex; gap: 4px; }
.screens-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.screens-pair.alone { grid-template-columns: minmax(0, 1fr); }
.screens-pair.alone > p { margin: 0; padding: 0 12px 12px; }
.screens figure { min-width: 0; margin: 0; padding: 8px 12px 12px; }
.screens figcaption { display: flex; justify-content: space-between; gap: 8px; height: 20px; overflow: hidden; white-space: nowrap; margin-bottom: 4px; font-size: var(--ctl-font); color: var(--orca-muted-foreground); }
.screens-shot { display: grid; place-items: center; height: var(--screens-h); border-radius: 4px; background: var(--well); overflow: hidden; }
.screens-shot > p { margin: 0; padding: 12px; text-align: center; }
/* A press on Stop never lands on the button that runs, which can come in that very moment: Stop alone is always at the right end of
   the first row. The buttons of the other states are one block: all in that row, the run first of them, or all below it. */
.screens-box .screens-name { line-height: var(--ctl-h); }
.screens-box .screens-name:has(+ .btn) { flex-basis: 0; }
.screens-do { display: flex; flex-wrap: wrap; gap: 4px 8px; }
/* One height for every state: how many rows the buttons take moves no code. */
.screens-box { display: flex; flex-direction: column; height: calc(var(--screens-h) + 85px); }
.screens-make { flex: 1; box-sizing: border-box; min-height: 0; padding: 12px; overflow: auto; }
.screens-make p { max-width: 72ch; margin: 0 0 8px; }
/* How the Storybook is built: what is allowed to run is shown whole. */
.screens-build { max-width: 760px; margin: 4px 0 12px; border: 1px solid var(--line); border-radius: 6px; }
.screens-build > div { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; padding: 6px 12px; }
.screens-build > div + div { border-top: 1px solid var(--line); }
.screens-build dt { color: var(--orca-muted-foreground); }
.screens-build dd { margin: 0; font-family: var(--code-font); font-size: var(--ctl-font); line-height: 20px; overflow-wrap: anywhere; }
.screens-make label { display: block; max-width: 760px; margin: 0 0 12px; }
.screens-make label > span { display: block; margin-bottom: 4px; font-size: var(--ctl-font); }
.screens-make .gh-url { height: var(--ctl-h); font-family: var(--code-font); font-size: var(--ctl-font); }
/* Reversed, it opens at its end: the error is there. */
.screens-make > pre { display: flex; flex-direction: column-reverse; max-height: 160px; overflow: auto; margin: 0 0 8px; padding: 8px 12px; border-radius: var(--orca-radius); background: var(--well); font: 11px/1.5 var(--code-font); white-space: pre-wrap; overflow-wrap: anywhere; }
.screens-frame { background: repeating-conic-gradient(#fff 0 25%, #d0d0d4 0 50%) 0 0 / 16px 16px; /* style-ok: under the clear parts of a picture, the same in both themes, as GitHub has it */ position: relative; width: min(100%, var(--w), calc(var(--screens-h) * var(--ratio))); aspect-ratio: var(--ratio); }
.screens-frame img { position: absolute; top: 0; left: 0; }
.screens-compare { flex-wrap: nowrap; }
.screens-compare .screens-name { flex-basis: 0; block-size: 1lh; }
.screens-compare .screens-name > b { min-width: min(8ch, 100%); }
.screens-position { align-self: center; padding: 0 5px; white-space: nowrap; }
@container (max-width: 620px) {
  /* Title and Open wide keep both rows occupied even without comparison controls. */
  .screens-compare { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: repeat(2, var(--ctl-h)); }
  .screens-compare > .screens-step { grid-area: 1 / 2; justify-self: end; }
  .screens-compare > .segmented { grid-area: 2 / 1; justify-self: start; max-width: 100%; box-sizing: border-box; }
  .screens-compare .seg { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .screens-compare > .btn { grid-area: 2 / 2; justify-self: end; }
}
@media (max-width: 369px) {
  .wide:has(> .screens[data-owner]) { padding-inline: 8px; }
  .screens-compare { padding-inline: 8px; grid-template-columns: minmax(0, 1fr) auto fit-content(9ch); }
  .wide .screens-compare { grid-template-columns: minmax(0, 1fr) auto fit-content(14ch); }
  .screens-compare .screens-name > .gh-hint:not(.screens-size) { flex-shrink: 1; }
  .screens-compare > .screens-step { grid-area: 1 / 2 / 2 / 4; }
  .screens-compare > .segmented { grid-area: 2 / 1 / 3 / 3; padding-block: 0; }
  .screens-compare > .btn { grid-area: 2 / 3; }
  .screens-compare .seg { min-width: min-content; min-height: 24px; padding: 1px 6px; line-height: 12px; white-space: normal; }
  .screens-compare > .btn { white-space: normal; line-height: 12px; padding-inline: 6px; max-width: 9ch; }
  .wide .screens-compare > .btn { max-width: 14ch; }
  .wide .screens-compare > .btn kbd { display: none; }
}
.screens-about { flex: 1 1 0; display: grid; min-width: 0; }
.screens-path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 20px; }
/* Room for the widest it can be: what the comparison finds moves no button. */
.screens-n, .screens-position { display: inline-grid; font-variant-numeric: tabular-nums; }
.screens-n { text-align: start; }
.screens-position { text-align: center; }
.screens [data-most]::after { content: attr(data-most); height: 0; overflow: hidden; visibility: hidden; white-space: pre; }
/* With a choice of pictures: two rows, then three, then four, whatever controls this picture has. */
@container (max-width: 900px) {
  .screens-compare.many { display: grid; grid-template: minmax(var(--ctl-h), auto) var(--ctl-h) / auto auto minmax(0, 1fr) auto; }
  .many > :is(.screens-name, .screens-about) { grid-area: 1 / 1 / 2 / 4; }
  .many > .btn { grid-area: 1 / 4; justify-self: end; }
  .many > .screens-choice { grid-area: 2 / 1; }
  .many > .screens-views { grid-area: 2 / 2; }
  .many > .screens-step { grid-area: 2 / 3 / 3 / 5; justify-self: end; }
}
@container (max-width: 620px) {
  .screens-compare.many { grid-template: minmax(var(--ctl-h), auto) repeat(2, var(--ctl-h)) / minmax(0, 1fr) auto; }
  .many > :is(.screens-name, .screens-about) { grid-area: 1 / 1 / 2 / 3; }
  .many > .screens-views { grid-area: 2 / 1; }
  .many > .btn { grid-area: 2 / 2; }
  .many > .screens-choice { grid-area: 3 / 1; }
  .many > .screens-step { grid-area: 3 / 2; }
}
@container (max-width: 400px) {
  .screens-compare.many { grid-template: minmax(var(--ctl-h), auto) repeat(3, var(--ctl-h)) / minmax(min-content, 1fr) fit-content(9ch); }
  .wide .screens-compare.many { grid-template-columns: minmax(min-content, 1fr) fit-content(14ch); }
  .many .seg { overflow-wrap: normal; }
  /* Not what the first column is made wider for. */
  .many > :is(.screens-name, .screens-about) { contain: inline-size; }
  .many > .screens-choice { grid-area: 3 / 1 / 4 / 3; }
  .many > .screens-step { grid-area: 4 / 1 / 5 / 3; }
}
/* No changed picture: the sentence stands in the room a pair takes. */
.screens-pair.none { position: relative; }
.none > figure { visibility: hidden; }
.screens-none { position: absolute; inset: 12px; display: grid; place-items: center; margin: 0; border-radius: 4px; background: var(--well); }
.screens-foot { margin: 0; padding: 6px 12px; line-height: 20px; border-top: 1px solid var(--line); }
.screens-foot[data-off] { visibility: hidden; }
.screens-switch { gap: 6px; }
.screens-pair > figure { padding-top: 4px; }
.screens .screens-caption { height: var(--ctl-h-sm); align-items: center; }
.screens-caption > span:first-child { overflow: hidden; text-overflow: ellipsis; }
.screens-caption-tools { display: flex; flex: none; align-items: center; gap: 6px; }
/* In a narrow box the name of the side goes before the size of the picture. */
@container (max-width: 280px) { .screens-caption .gh-hint { display: none; } }
.screens-paint { position: absolute; inset: 0; background-image: var(--paint); background-size: 100% 100%; pointer-events: none; }
.screens-frame[data-emphasis="false"] > .screens-paint { opacity: 0; }
.screens-shot.screens-crop { display: block; overflow: auto; }
.screens .screens-crop .screens-frame { width: 100%; }
.wide .screens .screens-shot.screens-crop { height: min(65vh, 560px); }
/* Each side is cut at the line, so that nothing of the other shows through a clear picture. */
.swipe { --cut: calc(var(--split) * 100%); }
.swipe > div { position: absolute; inset: 0; clip-path: inset(0 calc(100% - var(--cut)) 0 0); }
.swipe > div + div { clip-path: inset(0 0 0 var(--cut)); }
.swipe-ornament { position: absolute; inset: 0; z-index: 1; pointer-events: none; container-type: size; }
.swipe-ornament::before { content: ''; position: absolute; top: 0; bottom: 0; left: calc(var(--cut) - 1px); width: 2px; background: var(--focus); box-shadow: 0 0 0 1px var(--orca-background); }
.swipe-grip, .swipe-label { display: none; position: absolute; box-sizing: border-box; background: var(--surface); color: var(--orca-foreground); }
@container (min-width: 36px) and (min-height: 36px) {
  .swipe-grip { display: grid; place-items: center; top: 50%; left: clamp(calc(var(--ctl-h) / 2), var(--cut), calc(100% - var(--ctl-h) / 2)); transform: translate(-50%, -50%); width: var(--ctl-h); height: var(--ctl-h); border: 1px solid var(--ctl-line); border-radius: 50%; }
}
@container (min-width: 480px) and (min-height: 72px) {
  /* The widest translated chip plus 8px on each side. */
  .swipe-label { display: block; --share: var(--split); top: 8px; right: calc(100% - var(--cut) + 8px); padding: 0 6px; border: 1px solid var(--line); border-radius: var(--chip-radius); font-size: var(--chip-font); white-space: nowrap; opacity: max(0, sign(calc(100cqw * var(--share) - 89px))); }
  .swipe-label + .swipe-label { --share: calc(1 - var(--split)); left: calc(var(--cut) + 8px); right: auto; }
}
.swipe input { position: absolute; z-index: 1; inset: 0; width: 100%; height: 100%; margin: 0; appearance: none; background: none; cursor: ew-resize; }
.swipe input:focus-visible { outline-offset: -2px; }
.swipe input::-webkit-slider-thumb { appearance: none; width: 1px; height: 100%; }
.wide .screens { margin: 16px 0 0; }
.wide .screens-shot { height: auto; min-height: 200px; }
.wide .screens-frame { width: min(100%, var(--w)); }
@container (max-width: 560px) { .screens-box { height: 513px; } .screens-build > div { grid-template-columns: minmax(0, 1fr); gap: 0; } .screens-pair { grid-template-columns: minmax(0, 1fr); } .screens-pair .screens-shot { height: 180px; } .screens-pair .screens-frame { width: min(100%, var(--w), calc(180px * var(--ratio))); } .wide .screens-pair .screens-shot { height: auto; } .wide .screens-pair .screens-frame { width: min(100%, var(--w)); } }
/* New and deleted files: one full-width editor and a label; a deleted file's lines are its old lines, so
   they read as removed (Monaco draws them as inserted: the colours swap and the + goes). */
.file-status { border: 1px solid currentColor; }
.file-status.added, .file-status.untracked { color: var(--add); }
.file-status.deleted { color: var(--del); }
.file.deleted .monaco-editor {
  --vscode-diffEditor-insertedLineBackground: var(--vscode-diffEditor-removedLineBackground);
  --vscode-diffEditor-insertedTextBackground: var(--vscode-diffEditor-removedTextBackground);
}
.file.deleted .insert-sign { visibility: hidden; }
.one-add { background: color-mix(in srgb, var(--add) var(--tint), transparent); }
.one-del { background: color-mix(in srgb, var(--del) var(--tint), transparent); }
/* Moved code: blue, painted first (zIndex) and without the green and red after it. Lines changed on the way keep the colours. The title above it and the bar beside it lie over the editors (moved.tsx). */
.host .monaco-editor .moved-line { background: var(--moved-tint); }
.host .monaco-editor :is(.moved-line ~ :is(.line-insert, .line-delete, .char-insert, .char-delete, .one-add, .one-del), .moved-line .char-delete, .has-moved) { background: none; }
.host .monaco-editor .has-moved > .view-line:not(.moved-line) { background: var(--vscode-diffEditor-removedLineBackground); }
.host .monaco-editor .moved-sign { user-select: none !important; -webkit-user-select: none !important; } /* removed lines can be dragged out */
.moved-layer { position: absolute; top: 0; left: 0; right: 0; height: 0; z-index: 4; pointer-events: none; }
.moved-layer > div { position: absolute; left: 0; }
.moved-layer.split > .new { left: var(--old-w); }
.moved-beside { background: linear-gradient(var(--kept, transparent, transparent)); } .moved-beside.old { left: 0; width: calc(var(--old-w) + var(--new-x)); background: linear-gradient(var(--kept, transparent, transparent)) right / var(--new-x) 100% no-repeat, linear-gradient(var(--more, transparent, transparent)) left / var(--old-w) 100% no-repeat; } .moved-beside.new { width: var(--old-w); }
.moved-bar { width: 4px; background: var(--moved); }
.moved-cut { right: 0; height: 1px; background: var(--moved); } /* lines left out */
.moved-title { container-type: inline-size; display: flex; align-items: center; gap: 8px; right: 0; box-sizing: border-box; height: var(--row); padding: 0 4px 0 12px; color: var(--orca-foreground); background: color-mix(in srgb, var(--moved) var(--moved-title), var(--orca-background)); font: 12px/var(--row) var(--orca-font-sans); white-space: nowrap; outline: 1px solid transparent; outline-offset: -1px; /* shows in high contrast */ }
.moved-title.shown-line::after { content: ''; position: absolute; top: 0; left: 0; right: 0; height: var(--block); background: color-mix(in srgb, var(--focus) 28%, transparent); }
.moved-flight { position: fixed; z-index: 12; overflow: hidden; pointer-events: none; }
.moved-flight > .host { position: absolute; }
.moved-title[data-move-side="old"], .moved-bar[data-move-side="old"] { --move-side: var(--del); }
.moved-title[data-move-side="new"], .moved-bar[data-move-side="new"] { --move-side: var(--add); }
.moved-bar[data-move-side] { background: var(--move-side); }
.moved-side-glyph { display: grid; place-items: center; width: 16px; height: 14px; color: var(--move-side); background: color-mix(in srgb, var(--move-side) 17%, var(--orca-background)); }
.moved-context-wash, .moved-context { position: fixed; z-index: 10; overflow: hidden; pointer-events: none; background: var(--orca-background); }
.moved-context-wash { z-index: 9; }
.moved-travel-ground { position: fixed; z-index: 9; pointer-events: none; background: color-mix(in srgb, var(--moved) var(--tint-line), var(--orca-background)); }
.moved-strip { contain: strict; position: absolute; inset: 0 0 auto; overflow: hidden; transform-origin: top left; }
.moved-strip > .host { position: absolute; }
.moved-morph-edge { position: absolute; inset: 0 auto 0 0; width: 4px; transform-origin: top; }
.moved-morph-old { background: var(--del); }
.moved-morph-new { background: var(--add); }
@media (forced-colors: active) { .moved-side-glyph { border: 1px solid currentColor; } }
.moved-title > * { flex: none; }
/* The whole title opens and folds the block, but for the buttons in it. */
.moved-title > button.moved-fold { position: static; display: grid; place-items: center; width: 24px; margin-inline: -6px; padding: 0; }
.moved-fold::before { content: ''; position: absolute; inset: 0; cursor: pointer; }
.moved-title:has(> .moved-fold:hover) { background: color-mix(in srgb, var(--moved) calc(var(--moved-title) + 8%), var(--orca-background)); }
.moved-fold:focus-visible { outline-offset: -2px; }
.moved-title svg { display: block; pointer-events: none; }
/* What gives way, in turn: the folder of the place, the words, the name. The place keeps its line and its file, or the end of the row says nothing. */
.moved-title > :is(b, .moved-what) { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.moved-title > .moved-what { flex-shrink: 1000; }
.moved-what { display: flex; flex-wrap: wrap; height: var(--row); }
/* With no room for a few letters they wrap out of sight: a piece of one says nothing. */
.moved-what::before { content: ''; height: 100%; }
.moved-what > span { flex: 1 1 48px; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.moved-title > b { font-weight: 600; }
/* 24px to press, over the edges of a lower line. */
.moved-title > button { position: relative; height: 24px; margin-block: calc((var(--row) - 24px) / 2); color: inherit; pointer-events: auto; }
.moved-place { display: flex; flex: 0 999999 auto !important; min-width: max(24px, min(var(--place), 20) * 1ch + 5px); padding: 0 2px; overflow: hidden; font: 12px/24px var(--code-font); color: color-mix(in srgb, var(--moved) 60%, var(--orca-foreground)) !important; }
.moved-place > span { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.moved-place > span:first-child { flex-shrink: 999999; } .moved-place > span:last-child { flex: none; }
.moved-place:hover { text-decoration: underline; }
.moved-place:focus-visible { outline-offset: -2px; }
.moved-range, .moved-count { color: color-mix(in srgb, var(--orca-foreground) 75%, transparent); }
.moved-range::after { content: '·'; margin-left: 6px; }
.moved-range { margin-right: -2px; }
button.moved-count { min-width: 24px; padding: 0 2px; margin-inline: -2px; font: inherit; line-height: 24px; color: color-mix(in srgb, var(--moved) 60%, var(--orca-foreground)) !important; text-decoration: underline; text-underline-offset: 3px; }
button.moved-count:hover { color: var(--orca-foreground) !important; }
button.moved-count:focus-visible { outline-offset: -2px; }
.moved-go { display: flex; align-items: center; margin-left: auto; }
.moved-go { gap: 4px; min-width: 24px; justify-content: center; padding: 0 6px; font-size: 11px; line-height: 16px; }
.moved-go::before { content: ''; position: absolute; inset: max(3px, (24px - var(--row)) / 2 + 1px) 0; border: 1px solid color-mix(in srgb, var(--moved) 60%, transparent); border-radius: 4px; }
.moved-go:hover::before { background: color-mix(in srgb, var(--moved) 25%, transparent); }
.moved-way, .moved-count > span + span { display: none; }
.moved-way { margin-right: -6px; }
@container (max-width: 620px) { .moved-go > span { display: none; } .moved-way { display: block; } }
@container (max-width: 440px) { .moved-what, .moved-range { display: none; } .moved-place { min-width: max(24px, min(var(--place), var(--digits) + 4) * 1ch + 8px); } }
/* The place, itself a button, needs the room of the one at the end. */
@container (max-width: 360px) { .moved-go, .moved-count > span:first-child { display: none; } .moved-count > span + span { display: inline; } }
.moved-layer.split > .moved-title.old { right: auto; width: var(--old-w); }
.host .monaco-editor .form-text { color: transparent !important; }
.host .monaco-editor .form-line-open { background: var(--ctl-hover); }
/* As a line that is new, or gone, from end to end: the line's colour with the text's over it. */
.host .monaco-editor .form-line-old { --was: var(--vscode-diffEditor-removedLineBackground); --is: var(--was); --was-text: var(--vscode-diffEditor-removedTextBackground); --is-text: var(--was-text); }
.host .monaco-editor .form-line-new { --was: var(--is); --is: var(--vscode-diffEditor-insertedLineBackground); --was-text: var(--is-text); --is-text: var(--vscode-diffEditor-insertedTextBackground); }
.host .monaco-editor .form-line-both { --was: var(--vscode-diffEditor-removedLineBackground); --is: var(--vscode-diffEditor-insertedLineBackground); --was-text: var(--vscode-diffEditor-removedTextBackground); --is-text: var(--vscode-diffEditor-insertedTextBackground); }
.host .monaco-editor :is(.form-line-old, .form-line-new, .form-line-both) { background: linear-gradient(90deg, var(--was-text), var(--is-text) 45%), linear-gradient(90deg, var(--was), var(--is) 45%); }
.host .monaco-editor .form-edge-both { background: linear-gradient(var(--del) 50%, var(--add) 50%) left / 2px 100% no-repeat; }
.host .monaco-editor .form-edge-old { background: linear-gradient(var(--del), var(--del)) left / 2px 100% no-repeat; }
.host .monaco-editor .form-edge-new { background: linear-gradient(var(--add), var(--add)) left / 2px 100% no-repeat; }
.host .monaco-editor .form-sign::before { content: '±'; font-size: 10px; opacity: .7; }
.host .monaco-editor .line-numbers:is(.form-nos, .form-nos-long) { display: flex; justify-content: flex-end; white-space: nowrap; font-size: .85em; } /* style-ok: fits the numbers, whose size is the editor's */
.host .monaco-editor .line-numbers.form-nos-long { font-size: .77em; letter-spacing: -.05em; } /* style-ok: fits the numbers, whose size is the editor's */
.form-row { display: flex; align-items: center; gap: 6px; max-width: var(--form-room); height: 24px; margin-top: calc((var(--row) - 24px) / 2); padding: 0 4px 0 0; border: 0; background: none; color: var(--orca-foreground); font: var(--chip-font)/17px var(--orca-font-sans); white-space: nowrap; cursor: pointer; }
.form-row :is(b, svg) { flex: none; }
.form-row > :is(b, svg):first-child { margin-left: 3px; }
.form-row .plus + .form-why { margin-left: 4px; }
.form-row b { font: 12px var(--code-font); }
.form-row .minus { color: color-mix(in srgb, var(--del) 72%, var(--orca-foreground)); }
.form-row .plus { color: color-mix(in srgb, var(--add) 80%, var(--orca-foreground)); }
/* Too long for the screen, the code gives way first, down to its start; then the reason. */
.form-code { display: contents; }
.form-row code { flex: 0 1000 auto; min-width: min(var(--least), var(--form-room) * .45); overflow: hidden; text-overflow: ellipsis; white-space: pre; tab-size: 4; margin-right: 6px; color: inherit; font: var(--form-font); line-height: var(--row); }
.form-row code.more { margin-top: 2px; }
.form-row code.more::after { content: ' …'; }
.form-why { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.form-row:hover .form-why { text-decoration: underline; }
.form-row:focus-visible { outline-offset: -2px; }

.hunk-head { padding: 0 8px; color: var(--orca-muted-foreground); font: 11px var(--code-font); }

.sign { color: var(--orca-muted-foreground); user-select: none; }
.code { overflow-wrap: anywhere; white-space: pre-wrap; padding-right: 8px; }
.row.add { background: color-mix(in srgb, var(--add) var(--tint), transparent); box-shadow: inset 2px 0 0 color-mix(in srgb, var(--add) 60%, transparent); }
.row.del { background: color-mix(in srgb, var(--del) var(--tint), transparent); box-shadow: inset 2px 0 0 color-mix(in srgb, var(--del) 60%, transparent); }
.row.add .sign { color: var(--add); } .row.del .sign { color: var(--del); }

/* Cards: the current finding is the one open card, an inline zone of the editor (like a peek view): square, flush to the code column, hairlines top and bottom, the severity as a rail. */
.card { display: flex; flex-direction: column; height: var(--finding-card-height, auto); min-height: max(var(--finding-card-controls, 0px), var(--finding-card-sending-height, 0px)); max-height: 60vh; background: var(--surface); color: var(--orca-foreground); font: 13px/1.5 var(--orca-font-sans); white-space: normal; overflow-wrap: anywhere; border-top: 2px solid transparent; border-bottom: 1px solid var(--orca-border); box-shadow: inset 5px 0 0 var(--sev); overflow: hidden; }
.card:is(.finding-height-set, :has(.question-session)) { min-height: max(min(var(--finding-card-controls, 0px) + var(--finding-card-body-min, 0px), max(85vh, var(--finding-card-controls, 0px) + 48px)), var(--finding-card-sending-height, 0px)); }
.card.finding-height-set { max-height: 85vh; }
.card-head { flex: none; padding: 14px 18px 0 20px; }
.card-body { flex: 1 1 auto; padding: 0 18px 0 20px; overflow: auto; min-height: 0; }
.card-body::after { content: ''; display: block; height: 12px; }
.card-resize { display: grid; place-items: center; flex: 0 0 8px; border-top: 1px solid var(--line); cursor: row-resize; touch-action: none; user-select: none; }
.card-resize::after { content: ''; width: 28px; height: 2px; border-radius: 2px; background: currentColor; opacity: 0; }
.card-resize:is(:hover, :focus-visible)::after { opacity: .35; }
.card-resize:focus-visible { outline-offset: -2px; }
.card h3 { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; }
.card .meta { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 4px 0 10px; font-size: 12px; }
.card .meta .st { white-space: normal; }
.claim { margin: 0; font-size: 14px; line-height: 1.55; max-width: 960px; }
.claim.clamp { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.claim-more { margin: 8px 0 0; color: var(--orca-muted-foreground); max-width: 960px; }
.link.more { color: var(--focus); margin-block: -1px -3px; }
.sugg, .fix { margin: 12px 0 0; border-radius: 6px; border: 1px solid var(--line); overflow: hidden; }
.sugg { width: fit-content; max-width: 100%; }
.sugg[open] { width: auto; }
.sugg > summary:has(> .fold-arrow) { display: flex; align-items: center; gap: 8px; padding: 4px 10px; font-size: 12px; color: var(--orca-muted-foreground); background: var(--ctl); }
.sugg summary > .fold-arrow { position: static; }
.sugg summary:hover { color: var(--orca-foreground); background: var(--ctl-hover); }
.sugg[open] summary { border-bottom: 1px solid var(--line); }
.fix .label { padding: 6px 10px; font-size: 12px; color: var(--orca-muted-foreground); border-bottom: 1px solid var(--line); }
.sugg .rows, .fix .rows { font: var(--code-size)/1.6 var(--code-font); max-height: 220px; overflow: auto; background: var(--orca-background); }
.sugg .row, .fix .row { display: grid; grid-template-columns: 16px 1fr; padding-left: 8px; white-space: pre; }
/* v4 card: basis line, the four parts, exact edits, decide options, fix hunks under what they serve. */
.basis { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; margin: 0 0 10px; font-size: 12.5px; color: var(--orca-muted-foreground); max-width: 960px; }
.basis .k { font-weight: 600; color: var(--orca-foreground); white-space: nowrap; }
.basis q { quotes: '“' '”'; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; flex: 1 1 240px; }
.basis .ref { font: 11px var(--code-font); }
.basis .link.ref { min-height: 0; padding: 0; font-weight: 400; color: var(--focus); text-decoration: underline; text-underline-offset: 2px; }
.parts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 14px; margin: 0; max-width: 960px; }
.parts dt { font-size: 12px; font-weight: 600; color: var(--orca-muted-foreground); line-height: 1.55; padding-top: 1px; }
.parts dd { margin: 0; line-height: 1.55; }
.parts dd .rows, .edit .rows { margin-top: 4px; border: 1px solid var(--line); border-radius: 6px; font: var(--code-size)/1.6 var(--code-font); background: var(--orca-background); overflow: auto; max-height: 180px; }
.parts dd .row, .edit .row { display: grid; grid-template-columns: 16px 1fr; padding-left: 8px; white-space: pre; }
.edit { margin-top: 8px; }
.edit .label { font-size: 12px; color: var(--orca-muted-foreground); }
div.revisit { display: flex; gap: 8px; align-items: baseline; margin: 0 0 10px; padding: 6px 10px; border-radius: 6px; font-size: 12.5px; background: color-mix(in srgb, var(--tone-caution) 10%, var(--surface)); }
div.revisit b { color: color-mix(in srgb, var(--tone-caution) 80%, var(--orca-foreground)); white-space: nowrap; }
.meta .st.unverified { color: var(--tone-caution); }
.meta .st.agreed { font-size: 11px; padding: 0 6px; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--ctl-line); }
.card-foot.options .opts { display: flex; flex-wrap: wrap; gap: 6px; flex: 1 1 100%; }
.card-foot.options .btn.opt { height: auto; min-height: 28px; padding: 4px 8px 4px 10px; text-align: left; white-space: normal; }
.card-foot.options .btn.opt[aria-pressed="true"] { border-color: var(--focus); background: color-mix(in oklab, var(--orca-foreground) 12%, transparent); box-shadow: var(--btn-shadow); }
html.dark .card-foot.options .btn.opt[aria-pressed="true"] { background: var(--orca-accent); }
.fix-hunk + .fix-hunk { border-top: 1px dashed var(--line); }
.fix-hunk .hunk-note { padding: 4px 10px; font-size: 12px; color: var(--orca-muted-foreground); }
.fix-hunk.loose { box-shadow: inset 3px 0 0 var(--tone-caution); }
.fix-hunk.loose .hunk-note { color: var(--tone-caution); font-weight: 600; }
.brief { display: grid; gap: 2px; padding: 8px 16px 8px; font-size: 12.5px; line-height: 1.5; border-bottom: 1px solid var(--orca-border); background: var(--orca-card); }
.brief p { margin: 0; display: flex; gap: 10px; max-width: 1100px; overflow-wrap: anywhere; }
.brief b { flex: none; width: 9.5em; color: var(--orca-muted-foreground); font-weight: 600; }
.brief .verdict span { font-weight: 600; }
.thread { margin-top: 12px; display: grid; gap: 8px; }
.msg { padding: 8px 10px; border-radius: 6px; border: 1px solid var(--line); }
.msg.agent { background: color-mix(in srgb, var(--tone-info) 8%, var(--surface)); }
.question-response { min-height: 36px; }
.question-response.question-landed { background: rgba(var(--agent-line), .16); box-shadow: inset 3px 0 rgb(var(--agent-line)); }
.question-response .answer-text { white-space: pre-wrap; }
.question-response .btn { margin-top: 6px; } .question-response .md-code-head .btn { margin-top: 0; }
.question-progress { color: var(--orca-muted-foreground); font-size: 12px; }
.question-elapsed { display: inline-block; min-width: 4ch; font-variant-numeric: tabular-nums; }
.question-status, .keys-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.msg .who { font-size: 12px; font-weight: 600; color: var(--orca-muted-foreground); margin-right: 8px; }
.agent-who { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.agent-who .agent-picker-mark { width: 12px; height: 12px; }
/* Footer: the one sentence of what to do, then the buttons. */
.card-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 18px 12px 20px; border-top: 1px solid var(--line); flex: none; }
.card-foot .say { color: var(--orca-muted-foreground); }
.card-foot .spacer { flex: 1; }
.compose { margin-top: 8px; display: grid; gap: 8px; }
.compose textarea { resize: vertical; }
.compose .hint { font-size: 11px; color: var(--orca-muted-foreground); }
.reasons { display: flex; flex-wrap: wrap; gap: 8px; }

/* Other findings: one collapsed row each, inside the diff. */
.chip { display: flex; align-items: center; gap: 10px; width: calc(100% - 64px); margin: 4px 16px 4px 48px; padding: 5px 12px; border-top: 1px solid var(--orca-border); border-bottom: 1px solid var(--orca-border); background: var(--surface); color: var(--orca-foreground); font: 13px var(--orca-font-sans); text-align: left; white-space: nowrap; }
.chip:hover { border-color: var(--ctl-line-hover); background: var(--ctl-hover); }
.chip .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.chip .st { font-size: 12px; }
.chip.muted { background: transparent; color: var(--orca-muted-foreground); }
.chip.muted .dot { background: transparent; box-shadow: inset 0 0 0 1.5px var(--sev); }

.note { margin: 4px 16px 8px 48px; padding: 4px 8px; border-left: 2px solid var(--orca-border); font: 11px/1.5 var(--orca-font-sans); white-space: normal; color: var(--orca-muted-foreground); }
.note b { color: var(--orca-foreground); font-weight: 600; margin-right: 8px; }

/* Buttons: a box with a label and its key chip. All the same weight; only the send button fills, and only when nothing is left.
   The looks are Orca's Button (vendor/orca-ui/src/components/ui/button.tsx): outline-strong, .primary is default; toolbar, .sm is xs. */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--ctl-gap); flex: none; height: var(--ctl-h); padding: 0 var(--ctl-px); border-radius: var(--btn-radius); border: 1px solid var(--btn-line); background: var(--btn); box-shadow: var(--btn-shadow); color: var(--orca-foreground); font-size: var(--ctl-font); font-weight: 500; line-height: 16px; white-space: nowrap; transition: color .15s, background-color .15s, opacity .15s; }
.btn:where(:hover:not(:disabled, [aria-disabled="true"])) { background: var(--btn-hover); border-color: var(--orca-muted-foreground); color: var(--orca-accent-foreground); }
:is(.btn, .icon-btn):disabled { opacity: .5; cursor: default; }
.btn.primary { background: var(--orca-primary); border: 0; box-shadow: none; color: var(--orca-primary-foreground); }
.btn.primary:where(:hover:not(:disabled, [aria-disabled="true"])) { background: color-mix(in oklab, var(--orca-primary) 90%, transparent); }
.btn.primary kbd { border: 0; background: color-mix(in oklab, currentColor 15%, transparent); color: inherit; }
@media (forced-colors: active) { .btn.primary, .btn.primary kbd { border: 1px solid; } }
.btn[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--focus); }
.workspace-toast-slot { position: relative; height: 0; }
.workspace-toast-stack {
  position: absolute; right: 16px; bottom: 16px; z-index: 8;
  width: min(26rem, calc(100vw - 32px)); height: calc(var(--front-height) + var(--peek, 0px));
}
.workspace-toast-stack:has(> :nth-child(2)) { --peek: 7px; }
.workspace-toast-stack:has(> :nth-child(3)) { --peek: 14px; }
/* Keep the full hit area open through the gaps while the cards move. */
.workspace-toast-stack:is(:hover, :focus-within) { height: max(var(--stack-height), calc(var(--front-height) + var(--peek, 0px))); }
.workspace-toast {
  --fold-offset: 0px; --fold-scale: 1; --layer: 3;
  position: absolute; bottom: 0; z-index: var(--layer);
  box-sizing: border-box; width: 100%; height: var(--front-height);
  transform: translateY(var(--fold-offset)) scaleX(var(--fold-scale));
  border: 1px solid var(--floating-border); border-radius: 10px;
  background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: var(--pop-shadow);
  font-size: 13px; line-height: 1.35; overflow: clip;
}
.workspace-toast:nth-child(2) { --fold-offset: -7px; --fold-scale: 0.95; --layer: 2; }
.workspace-toast:nth-child(3) { --fold-offset: -14px; --fold-scale: 0.90; --layer: 1; }
.workspace-toast-stack:is(:hover, :focus-within) > .workspace-toast { height: var(--toast-height); transform: translateY(calc(-1 * var(--toast-offset))) scaleX(1); }
.workspace-toast-stack:not(:hover, :focus-within) > [data-front="false"] { pointer-events: none; }
.workspace-toast-stack:not(:hover, :focus-within) > [data-front="false"] > .workspace-toast-content { opacity: 0; visibility: hidden; }
html.dark .workspace-toast { background: color-mix(in srgb, var(--orca-foreground) 15%, var(--orca-popover)); }
.workspace-toast-content { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px; padding: 14px 16px; }
.workspace-toast-content > svg { flex: none; margin-top: 1px; }
.workspace-toast-copy { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.workspace-toast-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
.workspace-toast .icon-btn { flex: none; width: 24px; height: 24px; margin-block: -3px; }
.workspace-toast-action { flex-basis: 100%; padding-inline-start: 26px; }
@media (prefers-reduced-motion: no-preference) {
  .workspace-toast { transition: transform 400ms ease, height 400ms ease; animation: workspace-toast-in 180ms ease-out; }
  .workspace-toast-content { transition: opacity 400ms ease, visibility 0s; }
  .workspace-toast-stack:not(:hover, :focus-within) > [data-front="false"] > .workspace-toast-content { transition-delay: 0s, 400ms; }
  @keyframes workspace-toast-in { from { opacity: 0; translate: 0 8px; } }
}
.bar-wrap { box-shadow: 0 -1px 0 var(--line); }
.bar-wrap > .compose { margin: 0; padding: 8px 16px 0; }
.compose.in-card { margin: 0; padding: 8px 16px; border-top: 1px solid var(--line); }
.compose .label { font-size: 11px; color: var(--orca-muted-foreground); }
.bar { position: relative; display: flex; align-items: center; gap: 12px; height: 48px; padding: 0 16px 0 20px; min-width: 0; }
.bar .keys { color: var(--orca-muted-foreground); font-size: var(--ctl-font); line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.bar .msg-line { font-size: 12px; color: var(--focus); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
/* The keys give way to a message. A timed message takes the space beside the controls. */
.bar .keys:has(+ .msg-line:not(:empty)) { flex-basis: 0; visibility: hidden; }
.bar .keys:has(+ .msg-line.passing:not(:empty)) { display: none; }
.bar:has(.msg-line.passing:not(:empty)) { height: auto; min-height: 48px; }
.bar .msg-line.passing:not(:empty) { flex: 1; line-height: normal; white-space: normal; overflow-wrap: anywhere; }
.bar .msg-line.passing:not(:empty) + .spacer { display: none; }
.gh-field-focused .bar .msg-line.next { visibility: hidden; } /* ⌘↵ sends that text */
.bar .spacer { flex: 1; }
.bar .starting { min-width: 11px; font-size: var(--ctl-font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar .starting .spin { margin-right: 6px; }
.bar:has(.starting) .keys { flex-shrink: 1000000; } /* the key hints give way to it, not its words */
@media (max-width: 720px) { /* the spinner alone, in the gap before what follows: nothing shrinks or wraps for it */
  .bar .starting { position: relative; width: 11px; margin-left: -23px; } /* holds the hidden words: they would widen the page */
  .bar .starting > span:last-child { position: absolute; clip-path: inset(50%); }
}
.bar .st { gap: 0; font-size: var(--ctl-font); white-space: pre; }

/* Finish summary */
.overlay { position: fixed; inset: 0; background: var(--dialog-behind); display: grid; place-items: center; z-index: 10; }
.summary { width: min(480px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: hidden auto; border: 1px solid var(--floating-border); background: var(--orca-popover); color: var(--orca-foreground); border-radius: var(--orca-radius); padding: 24px 24px 0; scroll-padding-bottom: 76px; box-shadow: var(--dialog-shadow); }
/* Centred as it opened; then it grows and shrinks at its top. */
.summary[style] { --foot: max(16px, calc(50dvh - var(--opened) / 2)); position: absolute; bottom: var(--foot); max-height: calc(100dvh - 16px - var(--foot)); }
/* Its own width, so a scrollbar that appears moves no button. */
.summary .actions { position: sticky; bottom: 0; z-index: 1; width: calc(min(480px, 100vw - 32px) - 50px); padding-bottom: 24px; background: var(--orca-popover); }
.summary h2 { margin: 0 0 8px; font-size: 15px; }
.summary-counts { display: flex; align-items: baseline; gap: 8px; color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; }
.summary-dot { flex: 0 0 8px; height: 8px; border-radius: 50%; background: var(--orca-primary); }
.summary-remaining { display: grid; gap: 8px; border-top: 1px solid var(--orca-border); margin-top: 16px; padding-top: 16px; }
.summary-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; font-variant-numeric: tabular-nums; }
.summary details > summary { width: fit-content; color: var(--orca-muted-foreground); font-size: 12px; }
.summary details > summary:hover { color: var(--orca-foreground); }
.summary-files { max-height: 256px; overflow: auto; overscroll-behavior: contain; margin-top: 8px; border-top: 1px solid var(--orca-border); scroll-padding-top: 24px; }
.summary-files .dir { position: sticky; top: 0; z-index: 1; margin: 0; padding: 4px 8px; font-weight: 400; line-height: 16px; background: var(--orca-popover); }
.summary-files .frow { margin: 0; padding: 0; }
.summary-files .fname { padding: 0 8px; border-radius: var(--ctl-radius); }
.summary-files .fname:is(:hover, :focus-visible) { background: var(--orca-accent); }
.summary-files .fname:focus-visible { outline-offset: -2px; }
.summary .summary-files .fname :is(.plus, .minus, .bin, .zero, .file-open) { color: var(--orca-muted-foreground); }
.summary-files .file-open { width: 12px; flex: none; visibility: hidden; }
.summary-files .fname:is(:hover, :focus-visible) .file-open { visibility: visible; }
.summary .warn { background: var(--orca-card); margin: 8px 0 0; }
@media (max-width: 520px) {
  .summary { padding: 16px 16px 0; }
  .summary .actions { width: calc(min(480px, 100vw - 32px) - 34px); padding-bottom: 16px; }
  .bar { flex-wrap: wrap; justify-content: flex-end; height: auto; min-height: 48px; }
  .bar .keys { display: none; }
}
.summary [role="alert"] { overflow-wrap: anywhere; }
/* A hand-off on its way: the spinner, the text, then the way to the terminal of an agent that asks for input at the right. */
.summary .hint { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--orca-muted-foreground); } .summary .hint .spin { flex: none; } .summary .hint .btn { margin-left: auto; }
/* Block notices only: the 확인 후 변경됨 chips also carry .warn and must not take this margin/padding. */
.warn:where(:not(.badge, .gh-badge)) { padding: 8px; border-radius: var(--orca-radius); background: color-mix(in srgb, var(--tone-caution) 14%, transparent); margin-bottom: 16px; }
.summary .handoff .warn { grid-column: 1 / span 3; margin: 8px 0 0; }
.summary .handoff { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; align-items: center; margin: 0 0 16px; }
.summary .handoff .who { grid-row: 2; font-size: 11px; color: var(--orca-muted-foreground); } .summary .handoff .btn { grid-row: 1 / 3; grid-column: 2; }
.cost-wrap { position: relative; }
.cost { font-variant-numeric: tabular-nums; }
.cost .tick { border-radius: 4px; animation: cost-tick 1.2s ease-out; }
@keyframes cost-tick { from { color: var(--add); background: color-mix(in srgb, var(--add) 14%, transparent); } to { background: none; } }
@media (prefers-reduced-motion: reduce) { .cost .tick { animation: none; } }
.cost-pop { width: max-content; max-width: min(560px, calc(100vw - 24px)); padding: 12px; font-size: 12px; }
.cost-wrap .cost-pop { overflow-x: auto; } /* two classes, to win over Orca's overflow-hidden: the table is wider than a narrow page */
.checks-pop .cost-head, .cost-pop .cost-head { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 8px; }
.cost-pop table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
.cost-pop th { font-weight: 500; color: var(--orca-muted-foreground); text-align: right; padding: 2px 8px; } .cost-pop th:first-child, .cost-pop th:nth-child(2) { text-align: left; }
.cost-pop td { text-align: right; padding: 3px 8px; vertical-align: top; } .cost-pop td:first-child, .cost-pop td.model { text-align: left; }
.cost-pop td.model { color: var(--orca-muted-foreground); } .cost-pop td.usd { font-weight: 600; }
.cost-pop .warm { font-size: 11px; color: var(--orca-muted-foreground); }
.cost-pop .hint { margin: 8px 0 0; font-size: 11px; color: var(--orca-muted-foreground); max-width: 46ch; }
.summary .actions { display: flex; flex-wrap: wrap; gap: 16px; justify-content: flex-end; margin-top: 16px; }
.summary .primary { min-height: 32px; }
.error { padding: 24px; overflow: auto; } .error li { font-family: var(--code-font); }
/* GitHub PR sync (editor/github.ts). Threads are people's comments, not agent findings: a neutral rail, no
   severity colour, the author first. */
.btn.sm { height: var(--ctl-h-sm); gap: 4px; padding: 0 8px; }
/* A button that is only an icon: a square. */
.btn.icon { width: var(--ctl-h); padding: 0; }
.btn.icon.sm { width: var(--ctl-h-sm); }
.about-behavior > .gh-th-head .btn.icon { width: var(--ctl-h); }
:is(.btn.icon, .skills-btn) svg { display: block; }
/* Orca's ButtonGroup: joined buttons share one line. An error or a note may follow them. */
.btn-group { display: inline-flex; }
.btn-group > .btn:not(:first-of-type) { border-start-start-radius: 0; border-end-start-radius: 0; border-inline-start-width: 0; }
/* A filled button has no border to share: its line is that of Orca's filled split buttons. */
.btn-group > .btn.primary:not(:first-of-type) { border-color: color-mix(in oklab, var(--orca-primary-foreground) 20%, transparent); border-inline-start-width: 1px; border-inline-start-style: solid; }
.btn-group > .btn:not(:last-of-type) { border-start-end-radius: 0; border-end-end-radius: 0; }
.btn-group > .btn:is(:hover, :focus-visible) { position: relative; z-index: 1; }
.btn-group > .btn:focus-visible { z-index: 2; }
.btn.danger, .link.danger { color: var(--orca-destructive); }
.gh-pr { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: var(--ctl-font); color: var(--orca-muted-foreground); white-space: nowrap; }
.gh-pr .ic { display: inline-flex; width: 14px; height: 14px; } .gh-pr .ic svg { width: 100%; height: 100%; fill: currentColor; }
.gh-state { border: 1px solid var(--ctl-line); }
.gh-state.open { color: var(--add); border-color: color-mix(in srgb, var(--add) 45%, transparent); }
.gh-state.merged { color: #8250df; } html.dark .gh-state.merged { color: #a371f7; } .gh-state.closed { color: var(--orca-destructive); }
.gh-decision { color: var(--orca-foreground); }
.gh-banner { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 36px; margin: 0 16px 8px; padding: 6px 12px; border-radius: 6px; border: 1px solid var(--orca-border); background: var(--surface); font-size: 12px; }
.gh-banner.err { border-color: color-mix(in srgb, var(--orca-destructive) 50%, transparent); }
.gh-banner.warn { border-color: color-mix(in srgb, var(--tone-caution) 55%, transparent); }
.gh-banner > span { flex: 1; }
.gh-choice { gap: 8px; max-width: 100%; } .gh-choice-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 32ch; color: var(--orca-muted-foreground); }
.gh-choices:not([hidden]) { display: grid; gap: 8px; justify-items: start; } .gh-choices p { margin: 0; }
.gh-apart { margin: 0 16px 8px; }
/* Its height is all the room the line takes, its margin too. */
.gh-away-room { display: flow-root; }
#gh-away > .fold-toggle, .left-out > .fold-toggle { display: flex; gap: 8px; align-items: baseline; width: 100%; text-align: left; padding: 6px 0; font-size: 12px; color: var(--orca-muted-foreground); }
:is(#gh-away, .left-out) > .fold-toggle > .fold-arrow { align-self: start; margin-top: calc((1lh - 14px) / 2); }
#gh-away > .fold-toggle b, .left-out > .fold-toggle b { color: var(--orca-foreground); }
.left-out { overflow-wrap: anywhere; }
.left-out b { min-width: 0; }
.left-out ul { margin: 0; padding: 4px 0 4px 32px; font-size: 12px; line-height: 1.5; }
.gh-apart-list { max-height: 50vh; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.gh-apart-list:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.gh-snip { position: relative; margin: 8px 0; }
.gh { font: 13px/1.5 var(--orca-font-sans); color: var(--orca-foreground); white-space: normal; }
.gh-thread, .gh-compose, .gh-asked { margin: 4px 0 8px; }
:is(.gh-thread.gh-lost, .gh-thread.folded, .gh-thread[data-held], .gh-asked.about-behavior) { background: var(--surface); border: 1px solid var(--orca-border); border-left: 3px solid color-mix(in srgb, var(--orca-foreground) 35%, transparent); border-radius: 6px; padding: 8px 12px; }
.gh-asked .gh-where { font-family: var(--orca-font-sans); }
.gh-turn { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-top: 8px; }
.gh-change { margin-top: 8px; padding: 8px 10px; background: var(--surface-raised, var(--orca-background)); border: 1px solid var(--orca-border); border-radius: 6px; overflow-wrap: anywhere; }
.gh-change ul, .gh-change ol { padding-inline-start: 1.25em; margin-block: 6px; }
.gh-change ol { list-style: none; padding-inline-start: 0; color: var(--orca-muted-foreground); }
.gh-change .gh-row { flex-wrap: wrap; }
.gh-q { white-space: pre-wrap; overflow-wrap: anywhere; } .ac-question .gh-q { margin: 4px 0; font-weight: 600; }
.gh-waiting, .gh-late { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--orca-muted-foreground); font-size: 12px; }
.gh-elapsed { font-variant-numeric: tabular-nums; }
.gh-compose .gh-where { font-family: var(--orca-font-sans); }
.gh-suggestion-key { display: none; }
.gh-compose:has(textarea[data-suggestion]:placeholder-shown) .gh-suggestion-key { display: inline-flex; }
.gh-thread.folded { padding: 4px 12px; }
.gh-th-head, .gh-meta, .gh-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
.gh-th-head { min-height: var(--ctl-h-sm); } .gh-th-head .gh-where, .gh-th-head .gh-sum { flex: 0 1 auto; }
.gh-th-head { font-size: 12px; color: var(--orca-muted-foreground); }
.gh-disclosure { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; text-align: left; }
.gh-disclosure:hover .link { background: var(--ghost-hover); color: var(--orca-accent-foreground); }
.gh-mark { display: inline-flex; flex: none; width: 16px; height: 16px; color: var(--orca-foreground); }
.gh-mark svg { width: 100%; height: 100%; fill: currentColor; }
:is(.gh-hint, .hint):has(> .ask-mark) { display: flex; align-items: center; gap: 8px; }
.gh-where { font-family: var(--code-font); color: var(--orca-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gh-sum { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.spacer { flex: 1; }
.gh-badge { border: 1px solid var(--ctl-line); color: var(--orca-muted-foreground); }
.gh-badge.ok { color: var(--add); } .gh-badge.pending, .gh-badge.warn { color: var(--tone-caution); border-color: color-mix(in srgb, var(--tone-caution) 50%, transparent); }
/* Comments of one thread: a line from avatar to avatar, the text beside it. */
.gh-c { position: relative; padding: 4px 0 8px 28px; }
.gh-c:has(+ .gh-c)::before { content: ''; position: absolute; left: 9.5px; top: 30px; bottom: -2px; width: 1px; background: var(--ctl-line); }
/* The end of a thread: the reply box, then its buttons. */
.gh-foot { border-top: 1px solid var(--line); }
.gh-foot:has(> .gh-row:only-child:empty) { display: none; }
.gh-meta { font-size: 12px; min-height: var(--ctl-h-sm); }
.gh-avatar { margin-left: -28px; display: inline-grid; place-items: center; flex: none; width: 20px; height: 20px; border-radius: 50%; overflow: hidden; background: var(--orca-muted); color: var(--orca-muted-foreground); font: 600 11px/1 var(--orca-font-sans); }
.gh-avatar img { display: block; width: 100%; height: 100%; }
/* The header keeps its width for the title. */
.gh-pr .link { padding-inline: 4px; }
/* A place in the code, not an action. */
.link.gh-where { padding: 0 4px; font-weight: 400; }
.gh-meta time { color: var(--orca-muted-foreground); }
/* A GitHub comment's lines: a faint grey line and gutter with a 2px bar at the gutter's outer edge (the
   finding's 3px edge sits by the code); --gh-k 1 (card
   hovered or focused, or picked in the list) makes them strong. Grey keeps them apart from the finding's
   severity tint and the cursor's colour. Without --gh-k (a changed behavior that is not open or pointed at) there is no bar. */
.host .monaco-editor .gh-range { --gh-k: 0; background: color-mix(in srgb, var(--orca-foreground) calc(5% + var(--gh-k) * 9%), transparent); }
.host .monaco-editor .gh-range-edge { box-shadow: inset calc(2px + var(--gh-k) * 1px) 0 0 color-mix(in srgb, var(--orca-foreground) calc(45% + var(--gh-k) * 55%), transparent); }
/* A wrapped line's other rows in Unified, over the old side's margin. */
.row-bars { position: absolute; top: 0; left: 0; right: 0; height: 0; pointer-events: none; }
.row-bars > div { position: absolute; left: 0; right: 0; }
/* On a row with a comment's, a changed behavior's bar stands beside it. */
.host .monaco-editor .gh-range-edge.aside { margin-left: 6px; }
.host .monaco-editor .gh-range.ghr-composer { --gh-k: 1; }
/* GitHub's gutter "+": on the hovered line, over the line numbers' right edge; press and drag for a range. */
.host .monaco-editor .gh-plus { overflow: visible; }
.host .monaco-editor .gh-plus::after { content: '+'; position: absolute; z-index: 5; left: -14px; top: 50%; width: 20px; height: 20px; margin-top: -10px; border-radius: 4px; display: grid; place-items: center; background: var(--focus); color: #fff; font: 600 14px/1 var(--orca-font-sans); cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,.25); }
.host .monaco-editor .gh-plus:hover::after { transform: scale(1.1); }
.gh-hunk { margin: 8px 0; padding: 8px; border-radius: 4px; background: var(--orca-muted); font: var(--code-size)/var(--code-lh) var(--code-font); overflow-x: auto; white-space: pre; }
/* Text, code and tables as in Orca's chat (its native-chat-markdown.css and NativeChatCodeBlock). */
.md p, .md ul, .md ol, .md h4 { margin: 10px 0; }
.md blockquote, .md-code, .md-table, .answer-diagram { margin: 12px 0; }
.md > :first-child, .md :is(li, blockquote) > :first-child { margin-top: 0; }
.md > :last-child, .md :is(li, blockquote) > :last-child { margin-bottom: 0; }
.md :is(ul, ol) { padding-inline-start: 20px; }
.md li + li { margin-top: 3px; }
.md h4 { font-size: 13px; }
.md blockquote { padding-left: 8px; border-left: 2px solid var(--line); color: var(--orca-muted-foreground); }
.md code { font: 12px var(--code-font); background: color-mix(in srgb, var(--orca-foreground) 6%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orca-foreground) 8%, transparent); padding: 1px 4px; border-radius: 4px; }
.md pre { margin: 0; padding: 8px 14px 12px; overflow-x: auto; }
.md-code, .answer-diagram > pre { background: var(--orca-background); border: 1px solid var(--line); border-radius: var(--orca-radius); }
.md-code { overflow: hidden; }
.md-code-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 4px 0 14px; font: 12px var(--orca-font-sans); color: var(--orca-muted-foreground); user-select: none; }
.md pre code { background: none; box-shadow: none; padding: 0; white-space: pre; line-height: 1.6; }
.md a { color: var(--focus); }
.md .pic { display: inline-block; overflow: hidden; vertical-align: top; border-radius: 4px; }
.md .pic:not(:has(img)) { background: var(--orca-muted); }
.md .pic img { display: block; width: 100%; aspect-ratio: inherit; object-fit: contain; }
.md .pic:focus-visible { outline-offset: -2px; } /* a cut comment would clip it */
/* A picture that could not be read: a frame in its place, or a few signs in the sentence. Both texts keep their room, so the button beside them stays. */
.unread-icon { display: inline-grid; flex: none; place-items: center; color: var(--orca-muted-foreground); }
.unread-icon > *, .unread-said > * { grid-area: 1 / 1; }
.unread-icon > .spin, .unread-said > :last-child { visibility: hidden; }
.unread-said { font-size: 12px; color: var(--orca-muted-foreground); } .unread-said:not(.symbols-said) { display: inline-grid; }
.unread-said[title] { grid-template-columns: minmax(0, max-content); max-width: calc(100% - 76px); } .unread-said[title] > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } /* how long GitHub wants us to wait: longer than a small frame */
.picture-at[data-unread] { position: relative; } /* holds the words only a screen reader hears, or they would stretch the page */
.picture-at > .link { color: var(--focus); }
.picture-at[data-again] > .unread-icon > svg, .picture-at[data-again] > .unread-said > :first-child { animation: unread-gone 0s .2s both; } /* a fast answer changes nothing */
.picture-at[data-again] > .unread-icon > .spin { visibility: visible; animation: spin 1s linear infinite, hw-late 0s .2s both; } .picture-at[data-again] > .unread-said > :last-child { visibility: visible; animation: hw-late 0s .2s both; }
@keyframes unread-gone { to { visibility: hidden; } }
@media (prefers-reduced-motion: reduce) { .picture-at[data-again] > .unread-icon > .spin { animation: hw-late 0s .2s both; } }
.picture-at[data-unread="line"] { white-space: nowrap; } .picture-at[data-unread="line"] > :is(a, [data-preview-picture]) { white-space: normal; }
.picture-at[data-unread="line"] > .unread-icon { margin-inline-end: 3px; vertical-align: -2px; }
.picture-at[data-unread="line"] > .link { position: relative; display: inline-flex; margin-inline-start: 4px; vertical-align: -2px; } .picture-at[data-unread="line"] > .link::before { content: ''; position: absolute; inset: -6px; }
.picture-at[data-unread="line"]:has(~ .picture-at[data-unread="line"]) > .link { display: none; } /* one press reads them all: one button, after the last */
.picture-at[data-unread="box"] { display: inline-flex; box-sizing: border-box; flex-flow: row wrap; place-content: center; align-items: center; gap: 4px 6px; width: min(100%, 480px); height: 112px; padding: 4px 12px; vertical-align: top; text-align: center; border: 1px dashed color-mix(in srgb, var(--orca-muted-foreground) 45%, transparent); border-radius: var(--btn-radius); background: color-mix(in srgb, var(--orca-muted) 45%, transparent); container-type: size; }
.picture-at[data-sized] { height: auto; min-height: 48px; }
.picture-at[data-unread="box"] > .unread-icon { flex: 1 0 100%; }
.picture-at[data-unread="box"] > :is(a, [data-preview-picture]) { display: -webkit-box; flex: 1 0 100%; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
/* The list cuts a comment after a few lines: the words stand at the top of the frame, above the cut. */
.conv-cut .picture-at[data-unread="box"] { place-content: start; padding-block: 8px; text-align: start; } .conv-cut .picture-at[data-unread="box"]:not([data-sized]) { height: 64px; }
.conv-cut .picture-at[data-unread="box"] > .unread-icon { flex: none; } .conv-cut .picture-at[data-unread="box"] > :is(a, [data-preview-picture]) { flex: 1 1 calc(100% - 24px); -webkit-line-clamp: 1; }
@container (max-height: 84px) { .picture-at[data-unread="box"] > .unread-icon { flex: none; } .picture-at[data-unread="box"] > :is(a, [data-preview-picture]) { flex: 0 1 auto; max-width: calc(100% - 24px); -webkit-line-clamp: 1; } }
@container (max-height: 84px) and (max-width: 200px) { .picture-at[data-unread="box"] > .unread-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
.md .md-literal { white-space: pre-wrap; overflow-wrap: anywhere; }
.md li.md-task { list-style: none; }
.md .md-task > input { margin: 0 6px 0 -20px; vertical-align: middle; accent-color: var(--focus); }
.md .md-task > p:first-of-type { display: inline; }
.md details { margin: 4px 0; }
.md-table { max-width: 100%; overflow-x: auto; border: 1px solid var(--line); border-radius: var(--orca-radius); }
.md-table table { border-collapse: collapse; border-style: hidden; width: 100%; text-align: left; }
.md-table th, .md-table td { border: 1px solid var(--line); min-width: 72px; padding: 6px 8px; vertical-align: top; overflow-wrap: break-word; }
.md-table thead { background: color-mix(in srgb, var(--orca-foreground) 6%, transparent); }
.md-table [data-align="center"] { text-align: center; }
.md-table [data-align="right"] { text-align: right; }
.md .answer-ref { display: inline; min-height: 0; padding: 0; font: inherit; color: var(--focus); text-decoration: underline; }
.md .answer-ref span { color: inherit; }
.answer-diagram .md-code { margin: 0; }
.answer-diagram > [hidden] { display: none; }
.drawing-board { position: fixed; visibility: hidden; pointer-events: none; }
.diagram-image { overflow: auto; }
.diagram-image svg { display: block; max-width: 100%; height: auto; }
.diagram-ref { cursor: pointer; text-decoration: underline; }
.diagram-ref:focus-visible { outline: 2px solid var(--focus); }
.gh-input { display: block; min-height: 56px; resize: vertical; margin: 6px 0; }
.gh-hint { font-size: 11px; color: var(--orca-muted-foreground); }
/* An empty reply box rests as one line (like GitHub's "Reply…"); it opens on focus. */
.gh-reply:not(:focus-within, :has([data-suggestion], .gets-focus)):has(.gh-input:placeholder-shown) .gh-input { min-height: 0; height: var(--ctl-h); padding-block: 0; line-height: calc(var(--ctl-h) - 2px); resize: none; overflow: hidden; scrollbar-width: none; }
.gh-input.one-line { width: 100%; min-height: 0; height: var(--ctl-h); padding-inline: var(--ctl-px); border: 1px solid color-mix(in oklab, var(--orca-muted-foreground) 75%, transparent); resize: none; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; color: var(--orca-muted-foreground); }
/* A suggested reply lies over the empty box, which grows with it; the placeholder under it is the same text, for screen readers. */
.gh-box { display: grid; margin: 6px 0; }
.gh-box > * { grid-area: 1 / 1; min-width: 0; margin: 0; }
.gh-ghost { display: none; padding: 6px calc(var(--ctl-px) + 1px); color: var(--orca-muted-foreground); white-space: pre-wrap; overflow-wrap: anywhere; pointer-events: none; }
.gh-input[data-suggestion]:placeholder-shown + .gh-ghost { display: block; }
.gh-box > .gh-input[data-suggestion]:placeholder-shown { height: auto !important; resize: none; overflow: hidden; }
.gh-box > .gh-input[data-suggestion]::placeholder { color: transparent; }
.gh-take { margin-left: 4px; vertical-align: top; pointer-events: auto; }
.gh-take kbd { vertical-align: top; }
.gh-file-threads { padding: 0 0 4px; } .gh-file-threads > .gh { scroll-margin-top: 48px; } /* below the sticky file header */
/* The conversation tab (conversation.tsx): a box per entry, the current one marked as a list row is. */
.plist:has(> .conv) { background: var(--well); }
.conv-item { min-width: 0; margin: 0 8px 12px; padding: 12px; background: var(--surface); border: 1px solid var(--orca-border); border-radius: 6px; overflow-wrap: anywhere; scroll-margin: 8px; }
.conv-item:first-child { margin-top: 8px; }
.conv-item[aria-current="true"] { background: color-mix(in srgb, var(--focus) 14%, var(--surface)); border-color: var(--focus); box-shadow: inset 0 0 0 1px var(--focus); }
@media (forced-colors: active) { .conv-item[aria-current="true"] { border-color: Highlight; } }
:is(.conv-item, .conv-item > .gh-thread) > .gh-th-head { margin: -12px -12px 8px; padding: 8px 12px; background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); border-bottom: 1px solid var(--line); border-radius: 6px 6px 0 0; }
.conv-item > .gh-thread > .gh-th-head:last-child { margin-bottom: -12px; border-bottom: 0; border-radius: 6px; } /* folded */
.gh-place { flex: 0 0 100%; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; align-items: start; }
.gh-place > .gh-where { justify-self: start; }
.gh-folder { grid-column: 1 / -1; font-family: var(--code-font); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:is(.conv-item, .wide) .gh-thread { margin: 0; padding: 0; background: none; border: 0; }
.conv-item .conv-wide { margin: 0 -8px 0 auto; white-space: nowrap; }
.conv-item > .gh-c { padding-block: 0; }
.conv-item > .gh-c ~ .gh-hint { margin-left: 28px; }
.conv-item button.gh-where { font-family: var(--code-font); font-size: 12px; padding-inline: 0; color: var(--focus); text-align: left; }
.conv-item .gh-where { white-space: normal; }
.conv-item .link { color: var(--focus); }
.conv-item[aria-current="true"] :is(.link, .md a) { color: color-mix(in srgb, var(--focus) 80%, var(--orca-foreground)); }
.conv-cut { max-height: 9em; overflow: hidden; }
.conv-cut.bot { max-height: 3.4em; }
.conv-cut.over { mask-image: linear-gradient(#000 calc(100% - 1.6em), transparent); }
.conv-cut.open { max-height: none; mask-image: none; }
.conv-cut:not(.over, .open) + .conv-more { display: none; }
.conv .gh-banner { margin: 8px 12px; }
/* Code in the narrow list: one row of text. */
.conv-code { display: flex; align-items: center; gap: 8px; margin: 4px 0; font: 12px var(--orca-font-sans); color: var(--orca-muted-foreground); }
/* The source chosen in the thread's card is no choice for the list. A class: with :has(svg), every change of a large diff is slow. */
.conv-item .gh-c .answer-diagram.drawn > div { display: none; }
.conv-item .gh-c .answer-diagram.drawn > .diagram-image { display: block; }
.conv-code .ic { display: inline-flex; flex: none; width: 16px; height: 16px; }
.diff[inert], .walk[inert] { isolation: isolate; }
.wide { grid-column: 2; grid-row: 1; z-index: 1; min-width: 0; overflow: auto; padding: 0 24px 24px; background: var(--orca-background); font: 13px/1.5 var(--orca-font-sans); overflow-wrap: anywhere; }
.wide[hidden] { display: none; }
.wide:focus-visible { outline-offset: -2px; }
/* Inside the outline (2px), which it would cover. */
.wide-head { position: sticky; top: 2px; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin: 2px -22px 8px; padding: 6px 22px 8px; background: var(--orca-background); box-shadow: 0 1px 0 var(--orca-border); }
.wide pre { scroll-margin-top: 92px; }
/* Text keeps to a width that reads well; code may use the rest. */
.wide :is(.md > :not(.md-code, .answer-diagram), .gh-asked, .gh-ask, .gh-edit, .gh-foot) { max-width: 860px; }
.wide .gh-foot { margin-inline: 0; padding-inline: 0; }
.wide > .gh-c { padding: 0; }
.wide > .gh-c .gh-avatar { margin-left: 0; }
.wide button.gh-where { padding-inline: 0; color: var(--focus); text-align: left; }
.wide .link { color: var(--focus); }
/* The agent's cursor and its cards are about the code behind. */
body.wide-open > :is(.ac, .ac-dim, .ac-tag, .ac-cap, .ac-det),
body.wide-open .ac-ask { visibility: hidden !important; }
/* Keep the controls and the final layout in place while their marks move. */
@media (prefers-reduced-motion: no-preference) {
  .screens-paint { transition: opacity 150ms ease; }
  .file-fold-toolbar .fold-arrow { transition: rotate 150ms ease; }
  .selection-mark-picker:popover-open { animation: saved-picker-in 150ms ease; }
  .host .monaco-editor .cdr.shown-line { animation: arrival-mark 3000ms linear both; }
}
@keyframes saved-picker-in { from { opacity: .65; } to { opacity: 1; } }
@keyframes arrival-mark { 0%, 95% { opacity: 1; } 100% { opacity: 0; } }
.host .monaco-editor .shown-line { background: color-mix(in srgb, var(--focus) 28%, transparent); }
.host .monaco-editor .line-delete > .shown-line { background: none; box-shadow: inset 0 0 0 100vmax color-mix(in srgb, var(--focus) 45%, transparent); } /* over its own colour, among blue lines */
.gh-viewed { display: inline-flex; align-items: center; gap: var(--ctl-gap); height: var(--ctl-h); padding: 0 8px; border-radius: var(--ctl-radius); font-size: var(--ctl-font); color: var(--orca-foreground); cursor: pointer; white-space: nowrap; }
.gh-viewed:hover { background: var(--ctl-hover); }
.gh-sel { padding-left: 16px; margin-top: -2px; }
.gh-sel.over .btn-group { border-radius: var(--ctl-radius); background: var(--orca-popover); } /* on code, which would show through */
.gh-pair { flex: none; margin-left: auto; /* on a second line too: a button's name goes to its left */ }
.gh-sel-why { display: inline-flex; align-items: center; min-height: var(--ctl-h-sm); font-size: 11px; padding: 0 8px; border-radius: var(--ctl-radius); background: var(--orca-popover); color: var(--orca-muted-foreground); box-shadow: 0 0 0 1px var(--orca-border); }
.gh-submit { width: min(560px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; border: 1px solid var(--floating-border); background: var(--orca-popover); color: var(--orca-foreground); border-radius: var(--orca-radius); padding: 24px; box-shadow: var(--dialog-shadow); display: flex; flex-direction: column; gap: 8px; }
.gh-submit h2 { margin: 0; font-size: 14px; }
.gh-submit > * { flex-shrink: 0; } /* in a low window it scrolls: nothing is squeezed under what comes after it */
/* The shortcuts window (editor/keys.tsx). A row's look follows Orca's ShortcutCommandBlock. */
.keys-win { width: min(620px, calc(100vw - 32px)); height: min(740px, calc(100dvh - 32px)); padding: 0; gap: 0; }
.keys-win [hidden] { display: none; }
.keys-head { position: relative; display: grid; gap: 4px; padding: 16px 24px 12px; }
.keys-head h2 { font-size: 15px; }
.keys-head .gh-url { margin-top: 8px; height: 32px; }
.keys-head .icon-btn { position: absolute; top: 12px; right: 16px; }
.keys-list { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 0 24px 16px; border-top: 1px solid var(--line); }
.keys-list h3 { margin: 16px 0 6px; font-size: 13px; font-weight: 600; }
.keys-box { border: 1px solid var(--line); border-radius: 6px; padding: 0 12px; }
.keys-row { display: flex; align-items: center; gap: 4px; min-height: 44px; padding: 4px 0; }
.keys-row:not([hidden]) ~ .keys-row { border-top: 1px solid var(--line); }
.keys-name { flex: 1; min-width: 0; line-height: 18px; overflow-wrap: anywhere; }
.keys-name .gh-badge { margin-left: 8px; vertical-align: top; }
.keys-name small { display: block; font-size: 11px; line-height: 16px; color: var(--orca-muted-foreground); }
.keys-name small.bad { color: var(--tone-caution); }
.keys-win:lang(ko) :is(small, .gh-hint) { word-break: keep-all; }
.keys-row .icon-btn { width: var(--ctl-h-sm); height: var(--ctl-h-sm); }
@media (hover: hover) { .keys-row:not(:hover, :focus-within) .keys-remove { opacity: 0; } }
.keys-rec { flex: none; display: inline-flex; align-items: center; justify-content: flex-end; gap: 4px; min-height: var(--ctl-h); padding: 0 6px; margin-right: -6px; border: 1px solid transparent; border-radius: var(--ctl-radius); font-size: var(--ctl-font); color: var(--orca-muted-foreground); }
.keys-rec:hover { border-color: var(--ctl-line); background: var(--ctl-hover); }
.keys-rec[aria-pressed="true"] { padding: 0 10px; border-color: var(--orca-ring); outline: 2px solid transparent; background: var(--orca-accent); color: var(--orca-accent-foreground); box-shadow: 0 0 0 3px color-mix(in srgb, var(--orca-ring) 30%, transparent); }
.keys-rec kbd { min-width: 22px; height: 22px; background: var(--ctl); color: var(--orca-popover-foreground); }
.keys-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px 24px; border-top: 1px solid var(--line); }
.keys-foot .gh-hint { flex: 1 1 200px; }
@media (max-width: 520px) { .keys-head, .keys-list, .keys-foot { padding-inline: 16px; } }
/* A commit of the line history as a diff of the whole file in a tab of its own (editor/commit-tab.tsx). */
.commit-tab { position: fixed; inset: 0; display: flex; flex-direction: column; outline: none; background: var(--orca-background); color: var(--orca-foreground); }
.hw-head { display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-bottom: 1px solid var(--line); }
.hw-head h1 { flex: 1; min-width: 0; margin: 0; font: 600 13px/18px var(--code-font); overflow-wrap: anywhere; }
.commit-tab [hidden] { display: none; }
.hw-moves { display: flex; align-items: center; gap: 8px; }
.hw-at { position: relative; min-width: 9ch; text-align: center; font-size: var(--ctl-font); font-variant-numeric: tabular-nums; color: var(--orca-muted-foreground); }
.hw-at .spin { position: absolute; left: -2px; top: calc(50% - 4px); animation: spin 1s linear infinite, hw-late 0s .2s both; } /* a fast answer shows none */
@keyframes hw-late { from { visibility: hidden; } }
.hw-commit { display: grid; grid-template-columns: 20px minmax(0, 1fr); column-gap: 8px; padding: 8px 16px; } .hw-commit .gh-avatar { margin: 2px 0 0; }
.hw-order { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 0 16px 8px; } .hw-order .seg { padding-block: 4px; } .hw-order .gh-hint { min-height: 18px; }
.hw-failed { margin: 0; padding: 0 16px 8px; }
.commit-tab > .hw-box { container-type: inline-size; position: relative; flex: 1 1 0; display: flex; flex-direction: column; min-height: 160px; margin: 0 16px 16px; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; background: var(--orca-background); }
.hw-sides { display: flex; flex-wrap: wrap; gap: 2px 16px; min-height: 28px; box-sizing: border-box; padding: 4px 12px; border-bottom: 1px solid var(--line); background: var(--surface); font-size: var(--ctl-font); line-height: 20px; }
.hw-sides > div { min-width: 0; overflow-wrap: anywhere; } .hw-sides b { font-weight: 500; } .hw-sides code { font: 11px var(--code-font); } .hw-sides span { margin-left: 8px; color: var(--orca-muted-foreground); }
/* Monaco's sides: the marks of all changes at the right are 30px. */
@container (width > 720px) { .hw-sides.split { display: grid; grid-template-columns: calc((100% - 30px) / 2) minmax(0, 1fr); gap: 0; padding: 0; } .hw-sides.split > div { padding: 4px 12px; } .hw-sides.split > div + div { border-left: 1px solid var(--line); } }
.hw-area { position: relative; flex: 1; min-height: 0; } .hw-code { height: 100%; }
.commit-tab .hw-code .monaco-editor .cursors-layer { display: block; }
/* Monaco marks the first word of a new text, though that is off. */
.commit-tab .monaco-editor .wordHighlightText { background: none; border: 0; }
.hw-code .hw-line { box-sizing: border-box; border-left: 3px solid var(--focus); }
:is(.hw-code.born .original, .hw-code.gone .modified) :is(.line-delete, .line-insert, .line-numbers) { background: none; color: transparent; }
.hw-none { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 8px; padding: 16px; background: var(--orca-background); }
@media (max-width: 520px) { .hw-name { display: none; } .hw-at { min-width: 7ch; } .commit-tab > .hw-box { margin: 0 8px 8px; } .hw-head, .hw-commit, .hw-order { padding-inline: 8px; } .hw-order .gh-hint { flex-basis: 100%; } }
/* The cursor's settings window (editor/cursor-settings.tsx): the list, and the picture of one of them. */
.keys-win:has(.cur-set) { width: min(760px, calc(100vw - 32px)); height: auto; max-height: calc(100dvh - 32px); }
.overlay:has(.cur-set[hidden]) { visibility: hidden; } /* until the type server's state is read */
.cur-set { flex-shrink: 1; display: grid; grid-template: minmax(0, 1fr) auto / 318px minmax(0, 1fr); min-height: 0; border-top: 1px solid var(--line); }
.cur-list { position: relative; grid-row: 1 / 3; overflow: auto; overscroll-behavior: contain; padding: 0 12px 12px; border-right: 1px solid var(--line); }
.settings-preview-mark { position: absolute; top: 0; left: 0; pointer-events: none; border-left: 2px solid var(--orca-foreground); }
@media (forced-colors: active) { .settings-preview-mark { border-left-color: CanvasText; } }
.cur-use { margin: 0 16px 16px; padding-top: 12px; border-top: 1px solid var(--line); }
.cur-use h3 { margin: 0; font-size: 12px; font-weight: 600; color: var(--orca-muted-foreground); }
.cur-use .cur-about { margin-top: 8px; }
.cur-use dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 0; font-variant-numeric: tabular-nums; }
.cur-use dt { font-size: 11px; color: var(--orca-muted-foreground); }
.cur-use dd { margin: 0; font-size: 15px; font-weight: 600; }
.cur-use .gh-hint { min-height: 1lh; margin-top: 8px; }
.cur-keep { padding: 8px 12px; border-top: 1px solid var(--line); }
.cur-keep .gh-hint { margin: 0 8px; }
.cur-keep small { display: block; font-size: 11px; color: var(--orca-muted-foreground); }
.cur-list h3 { margin: 12px 8px 4px; font-size: 12px; font-weight: 600; color: var(--orca-muted-foreground); }
.cur-list .gh-hint { margin: 8px 8px 0; }
:is(.cur-list, .cur-keep) .bad { color: var(--tone-caution); }
.cur-list .ac-row { min-height: 38px; }
.cur-server:has(.cur-server-status) { padding-bottom: 8px; }
.cur-server:has(.cur-server-status) .ac-row { min-height: 32px; }
.cur-list .cur-server-status { margin: 0 8px; }
.cur-server > .btn { margin: 4px 8px 0; }
.cur-list .ac-row:hover { background: var(--ctl-hover); }
.cur-list .gh-badge { margin-left: 0; white-space: nowrap; }
.cur-show { overflow: auto; padding: 16px; }
.ed-part .ac-row:hover { background: none; }
.ed-part small { display: block; margin: 4px 8px 0; font-size: 11px; color: var(--orca-muted-foreground); }
.ed-kinds { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 0 8px 6px; }
.ed-kinds label { display: flex; align-items: center; column-gap: 8px; min-height: 28px; cursor: pointer; }
.ed-kinds label:has(+ small), .ed-kinds small { grid-column: 1 / -1; }
.ed-kinds small { margin: -9px 0 0; padding: 0 0 4px 24px; }
.ed-kinds span::first-letter { text-transform: uppercase; }
.ed-kinds span { display: inline-block; }
.ed-kinds code { color: var(--orca-muted-foreground); font: 12px var(--code-font); }
/* As high whatever is chosen: no choice moves the controls. */
.keys-win:has(.ed-set) { height: min(620px, calc(100dvh - 32px)); }
.ed-set { grid-template-rows: minmax(0, 1fr); flex: 1; }
.ed-stage .rows { font: 12px/20px var(--code-font); }
.ed-stage .row { position: relative; min-height: 20px; }
.ed-stage .dim { opacity: .45; }
.ed-stage .line-note { height: auto; }
.ed-stage .selection-mark-point { position: absolute; top: 6px; left: 5px; height: 9px; color: var(--orca-primary); }
.ed-stage .ed-fold { max-width: none; height: 20px; margin: 0; padding: 0 4px; border-radius: 0; cursor: default; box-shadow: none; background: linear-gradient(90deg, color-mix(in srgb, var(--del) var(--tint), transparent), color-mix(in srgb, var(--add) var(--tint), transparent) 45%); }
.ed-stage .ed-moved { background: var(--moved-tint); }
.ed-stage .ed-moved-title { display: flex; align-items: center; gap: 8px; height: 20px; padding: 0 8px; border-left: 4px solid var(--del); background: color-mix(in srgb, var(--moved) var(--moved-title), var(--orca-background)); font: 12px/20px var(--orca-font-sans); white-space: nowrap; overflow: hidden; }
.ed-stage .ed-cut { height: 1px; background: var(--moved); }
.cur-stage { display: block; width: 100%; border: 1px solid var(--line); border-radius: 6px; background: var(--orca-background); color: var(--orca-foreground); }
.cur-agent { stroke: rgba(255,255,255,.92); stroke-width: 1.3; filter: drop-shadow(0 1px 3px rgba(0,0,0,.35)); } /* style-ok: the agent cursor's own border and shadow (cursor/renderer.ts) */
.cur-start { fill: var(--orca-popover); stroke: rgb(var(--agent-line)); stroke-width: 1.3; }
.cur-about { display: grid; margin-top: 12px; }
.cur-about > div { grid-area: 1 / 1; }
.cur-about > [hidden] { display: block; visibility: hidden; }
.cur-about b { font-size: 13px; }
.cur-about p { margin: 4px 0 0; color: var(--orca-muted-foreground); }
.cur-about .cur-server-about { color: var(--orca-foreground); }
.cur-about .cur-server-about + :is(p, section) { margin-top: 8px; }
/* The npm consent form takes space only while asking for consent. */
.cur-about section:has(> #cur-npm-consent):not([role="alertdialog"]) { display: none; }
.cur-about .gh-actions { margin-top: 8px; }
:is(.cur-set, .cur-keep):lang(ko) { word-break: keep-all; }
@media (max-width: 680px) {
  .cur-set { grid-template: none / minmax(0, 1fr); overflow: auto; overscroll-behavior: contain; }
  .cur-show { order: -1; overflow: visible; padding-bottom: 8px; }
  .cur-stage { max-height: 34dvh; }
  .ed-stage { height: 34dvh; overflow: auto; }
  .cur-list { grid-row: auto; overflow: visible; border-right: 0; border-top: 1px solid var(--line); }
}
.gh-merge p { margin: 0; overflow-wrap: anywhere; } #gh-merge-facts { display: flex; flex-direction: column; gap: 8px; }
.gh-merge-warn { font-size: 12px; color: var(--orca-foreground); }
.gh-merge-warn::before { content: '⚠ '; content: '⚠ ' / ''; }
.gh-merge-line { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; max-width: 100%; }
.gh-merge-why { white-space: normal; overflow-wrap: anywhere; }
:is(.btn, .icon-btn, .link)[aria-disabled="true"], :is(.gh-viewed, .cb):has([aria-disabled="true"]) { opacity: .5; cursor: default; }
/* Orca's DropdownMenu: 26px rows, the mark of the chosen one at the left. */
.gh-merge-menu { position: fixed; inset: auto; margin: 0; min-width: 176px; max-width: calc(100vw - 16px); padding: 6px; border: 1px solid var(--menu-line); border-radius: 12px; /* style-ok: Orca's menu */ background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: var(--menu-shadow); }
.gh-merge-menu button[data-slot].agent-picker-row { display: flex; justify-content: flex-start; width: 100%; cursor: default; position: relative; height: auto; min-height: 26px; padding: 5px 10px 5px 32px; border-radius: var(--btn-radius); background: transparent; color: inherit; font-weight: inherit; font-size: 13px; line-height: 16px; box-shadow: none; transition: none; }
.gh-merge-menu [aria-checked="true"]::before { position: absolute; left: 10px; top: 6px; }
@media (forced-colors: active) {
  .gh-merge-menu button[data-slot].agent-picker-row { border: 0; }
  .gh-merge-menu button:focus-visible { outline-width: 4px !important; }
  .gh-merge-menu [aria-checked="true"]::before { forced-color-adjust: none; }
}
.gh-merge-menu button[data-slot].agent-picker-row:focus { background: var(--menu-hover); }
.gh-merge-menu button[data-slot].agent-picker-row:focus-visible { outline: 1px solid var(--focus); outline-offset: -2px; }
.gh-radios { display: flex; flex-direction: column; gap: 4px; }
.gh-radio { display: flex; gap: 8px; align-items: flex-start; padding: 4px 8px; margin: 0 -8px; border-radius: var(--ctl-radius); cursor: pointer; }
.gh-radio:hover { background: var(--ctl-hover); }
.gh-radio:has([aria-disabled="true"]) { background: none; }
.gh-radio:has([aria-disabled="true"]), .gh-submit textarea[aria-disabled="true"] { opacity: .5; cursor: default; }
.gh-radio input[aria-disabled="true"] { cursor: default; }
.gh-radio input { appearance: none; display: grid; place-content: center; width: 16px; height: 16px; margin: 2px 0 0; flex: none; border: 1px solid var(--btn-line); border-radius: 50%; cursor: pointer; } /* Orca's RadioGroupItem */
.gh-radio input:checked::before { content: ''; width: calc(8px * 22 / 24); height: calc(8px * 22 / 24); border-radius: 50%; background: var(--orca-primary); } /* its circle: 22 of 24 units */
@media (forced-colors: active) { .gh-radio input { appearance: auto; } .gh-radio input:checked::before { content: none; } }
.gh-radio small { display: block; color: var(--orca-muted-foreground); font-size: 11px; }
.gh-submit .gh-banner { margin: 0; }
.gh-compose .gh-banner { margin: 6px 0; }
.gh-submit .gh-input { min-height: 72px; }
.gh-submit > .gh-row { margin-top: 8px; }
.welcome { position: fixed; inset: 0; overflow: auto; padding: clamp(20px, 5vw, 56px); background: var(--orca-background); }
.welcome > * { max-width: 1060px; margin-inline: auto; }
.welcome h1 { margin-block: 0 8px; font-size: clamp(23px, 4vw, 35px); }
.welcome p, .welcome footer { color: var(--orca-muted-foreground); overflow-wrap: anywhere; }
.welcome-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 16px; margin-block: 24px; }
.welcome-card { min-width: 0; padding: 18px; border: 1px solid var(--orca-border); border-radius: 10px; background: var(--surface); }
.welcome-card h2 { margin: 0; font-size: 17px; }
.welcome-actions, .welcome-state, .welcome-keys, .welcome footer { display: flex; gap: 8px 14px; align-items: center; }
.welcome-actions .gh-url { flex: 1; min-width: 0; }
.welcome :is(.gh-preview, [role=status], [role=alert]):empty { display: none; }
.welcome [role=alert] { color: var(--orca-destructive); }
.welcome-state .btn[hidden] { display: none; }
.welcome-state code { white-space: nowrap; font-family: var(--orca-font-mono); }
.welcome-state.blocked { border: 1px solid var(--orca-border); border-radius: var(--ctl-radius); padding-inline: 8px; margin-top: 10px; justify-content: space-between; flex-wrap: wrap; }
.welcome-state.blocked [role=status] { flex: 1 1 65%; color: var(--orca-foreground); }
.welcome footer a { color: var(--orca-foreground); }
.welcome .agent-picker-control { width: fit-content; max-width: 100%; }
.welcome-keys { border-top: 1px solid var(--orca-border); padding-block: 16px; flex-wrap: wrap; }
.welcome-keys span { white-space: nowrap; }
.welcome footer { justify-content: space-between; flex-wrap: wrap; margin-top: 12px; }
/* The dialog that opens a PR hangs from a fixed place: its height changes while an address is typed. */
.gh-modal { place-items: start center; padding-top: 14vh; }
.gh-modal > .gh-open-scrim { display: none; }
.gh-modal > .gh-open { position: relative; inset: auto; translate: none; animation: none !important; width: min(560px, calc(100vw - 32px)); max-height: calc(86dvh - 16px); max-width: none; padding: 24px; display: flex; flex-direction: column; gap: 8px; }
.gh-open .gh-preview { margin: 0; min-height: 1.5em; font-size: 12px; overflow-wrap: anywhere; }
.gh-open p { margin: 0; }
.gh-open .gh-actions { margin-top: 8px; }
.welcome .gh-url, .gh-open :is(.gh-url, .gh-pick) { border: 1px solid color-mix(in oklab, var(--orca-muted-foreground) 75%, transparent); border-radius: var(--btn-radius); background: transparent; }
html.dark :is(.welcome .gh-url, .gh-open :is(.gh-url, .gh-pick)) { background: color-mix(in oklab, var(--orca-input) 30%, transparent); }
/* An empty live region stays in the tree (so its next text is announced) but gives back the gap above it. */
.gh-open :is([role=status], [role=alert]):empty { margin-top: -8px; }
.gh-actions { justify-content: flex-end; }
.gh-pick-row:not([hidden]) { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.gh-pick { flex: 1; width: auto; height: 34px; }
.gh-open .gh-pick { height: auto; min-width: 0; min-height: var(--ctl-h); padding-block: 2px; text-align: start; }
.gh-open .gh-pick > [data-slot=select-value], .gh-project-list [data-slot=select-item] > span:last-child { display: block; min-width: 0; overflow-wrap: anywhere; white-space: normal; }
.gh-project-list[data-slot=select-content] { max-width: var(--radix-select-content-available-width); }
.gh-open .gh-pick[data-slot=select-trigger] > svg { color: var(--orca-foreground); opacity: 1; }
.gh-open [role=alert] { color: var(--orca-destructive); }
.gh-open h1 { margin: 0; font-size: 16px; }
.gh-url { flex: none; height: 34px; }
:is(.gh-open, .welcome) .gh-url { font: 13px/1.5 var(--orca-font-sans); }
.welcome .gh-url:disabled { opacity: 1; }
.agent-picker-control { align-items: center; min-width: 0; max-width: 100%; }
.agent-picker-control .agent-chip { min-width: 0; max-width: 220px; }
.agent-chip-label, .agent-picker-error { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.agent-chip-effort { color: var(--orca-muted-foreground); }
.agent-picker-announcement { position: absolute; inset: 0 auto auto 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.agent-picker-loading { display: flex; align-items: center; gap: 8px; }
@media (prefers-reduced-motion: reduce) { .agent-picker-loading .spin { display: none; } }
.agent-picker-mark { display: block; flex: none; width: 16px; height: 16px; border-radius: 2px; }
.agent-picker-mark.monochrome { background: currentColor; mask-position: center; mask-size: contain; mask-repeat: no-repeat; }
.agent-picker-mark.neutral { display: grid; place-items: center; background: var(--orca-accent); color: var(--orca-muted-foreground); font-size: 10px; font-weight: 700; }
.agent-picker-error { margin-inline-start: 6px; max-width: 180px; color: var(--orca-destructive); font-size: 11px; }
.agent-picker-error.note { color: var(--orca-muted-foreground); }
.agent-picker { position: fixed; inset: auto; margin: 0; box-sizing: border-box; width: min(360px, calc(100vw - 16px)); max-height: calc(100vh - 112px); overflow: auto; padding: 0; border: 1px solid var(--floating-border); border-radius: var(--btn-radius); background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: var(--pop-shadow); font-size: 12px; }
.agent-picker > input { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 0; border-bottom: 1px solid var(--orca-border); background: transparent; color: inherit; font: inherit; }
.agent-picker-grid { display: grid; grid-template-columns: 44px minmax(0, 1fr); min-height: min(220px, 40vh); }
.agent-picker-rail { display: flex; flex-direction: column; gap: 4px; padding: 6px; border-inline-end: 1px solid var(--orca-border); }
.agent-picker :is(.agent-picker-rail button, .agent-picker-row) { border: 0; background: transparent; color: var(--orca-popover-foreground); font: inherit; cursor: pointer; }
.agent-picker :is(.agent-picker-rail button, .agent-picker-row):not(:focus-visible) { box-shadow: none; outline: none; }
.agent-picker-rail button { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: var(--btn-radius); }
.agent-picker .agent-picker-row { display: flex; justify-content: space-between; gap: 8px; align-items: center; min-height: var(--ctl-h); width: 100%; padding: 4px 8px; text-align: start; border-radius: var(--btn-radius); overflow-wrap: anywhere; }
.agent-picker button:is(:hover, [aria-pressed=true]) { background: var(--orca-accent); }
.agent-picker :is(button, input):focus-visible { outline: 1px solid var(--focus); outline-offset: -2px; box-shadow: none; }
.agent-picker-content p { margin: 8px 10px; color: var(--orca-muted-foreground); overflow-wrap: anywhere; }
.agent-picker-rows { min-width: 0; max-height: 224px; overflow: auto; padding: 6px; }
.agent-picker-rows .agent-picker-name { color: inherit; font-weight: 600; }
.agent-picker-effort { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--orca-border); }
.agent-picker-effort > span { flex: none; }
.agent-picker-scale { display: grid; gap: 4px; width: min(62%, 208px); min-width: 0; }
.agent-picker-scale [data-slot=slider-track] { background: color-mix(in oklab, var(--orca-muted-foreground) 40%, transparent); }
.agent-picker-scale [role=slider] { background: var(--orca-popover-foreground); }
.agent-picker-scale [role=slider]:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.agent-picker-stops { display: flex; justify-content: space-between; margin-inline: 8px; }
.agent-picker-stops i { width: 2px; height: 4px; background: var(--orca-popover-foreground); }
.agent-picker-content [role=alert] { color: var(--orca-destructive); }
.agent-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--orca-muted-foreground); }
.agent-dot.working { background: var(--focus); } .agent-dot.blocked, .agent-dot.waiting { background: var(--tone-caution); } .agent-dot.done { background: var(--add); }
.needs-you { color: var(--orca-foreground); white-space: nowrap; } .needs-you > .agent-dot { display: inline-block; margin-inline-end: 4px; }
:is(.needs-you, .question-session)[inert] { visibility: hidden; }
/* The menu opens from the header's right edge, not its button's: it fits wherever the button is. 100% in its height is the header's own, which wraps in a narrow pane. */
.skills-wrap { display: inline-flex; }
.btn.skills-btn { gap: 4px; }
.skills-indicator { display: grid; place-items: center; width: 9px; }
.skills-unread { width: 6px; height: 6px; border-radius: 50%; background: var(--focus); }
.skills-pop { position: absolute; top: 100%; right: 12px; z-index: 40; width: max-content; min-width: 280px; max-width: min(440px, calc(100vw - 24px)); max-height: calc(100vh - 100% - 8px); overflow: auto; padding: 9px 11px; border: 1px solid var(--floating-border); background: var(--orca-popover); color: var(--orca-popover-foreground); border-radius: var(--btn-radius); box-shadow: var(--pop-shadow); font-size: 12px; }
.skills-pop:has(.skills-mode) { box-sizing: border-box; width: min(440px, calc(100vw - 24px)); min-width: 0; }
.skills-pop .hint, .invite .hint { margin: 4px 0; color: var(--orca-muted-foreground); }
.skills-head, .skills-foot { display: flex; align-items: center; gap: 8px; }
.skills-head { justify-content: space-between; margin-bottom: 6px; } .skills-foot { margin-top: 8px; } .skills-foot .spacer { flex: 1; }
.skills-md { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--orca-border); } .skills-md .btn { flex: none; }
.skills-now { margin: 4px 0; } .skills-mode { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; margin-top: 8px; }
.skills-look-steps { list-style: none; margin: 8px 0; padding: 0; }
.skills-look-steps li { display: grid; grid-template-columns: 12px 1fr 6ch; align-items: baseline; gap: 6px; margin: 3px 0; }
.skills-look-mark { text-align: center; }
.skills-look-steps [data-step=done] .skills-look-mark { color: var(--add); }
.skills-look-steps :is([data-step=next], [data-step=unavailable]), .skills-look-clock { color: var(--orca-muted-foreground); }
.skills-look-clock { text-align: end; font-variant-numeric: tabular-nums; }
.skills-look-actions { min-height: var(--ctl-h-sm); }
@media (max-width: 390px) { .skills-look-steps li { min-height: 2lh; } }
.invite { box-sizing: border-box; padding: 4px 8px 8px; }
.invite .skills-md { margin: 0; padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); font-size: var(--ctl-font); }
.invite .skills-head { align-items: flex-start; margin: 0; } .invite .icon-btn { width: var(--ctl-h-sm); height: var(--ctl-h-sm); margin: -4px -8px 0 0; } .invite .skills-foot { flex-wrap: wrap; }
/* A slow press that failed (editor/pending.ts): why, beside the control, with 다시 시도. */
.fail-note { color: var(--tone-critical, var(--del)); } .fail-note .link { margin-left: 2px; }
.skills-rows { display: contents; }
.skills-rows[style] { display: flex; flex-direction: column; }
.skills-list { list-style: none; margin: 0; padding: 0; max-height: 320px; overflow: auto; }
.skills-list label { display: grid; grid-template-columns: auto 1fr; column-gap: 8px; padding: 5px 4px; border-radius: 4px; cursor: pointer; }
.skills-list label:hover { background: var(--orca-accent); }
.skills-list input { grid-row: span 2; margin: 2px 0 0; }
.skills-name { font-family: var(--orca-font-mono, monospace); font-weight: 500; }
.skills-typed { margin-left: 6px; padding: 0 5px; border: 1px solid var(--orca-border); border-radius: 8px; font-family: var(--orca-font-sans, system-ui); font-size: 10px; font-weight: 400; color: var(--orca-muted-foreground); cursor: help; vertical-align: 1px; }
.skills-desc { color: var(--orca-muted-foreground); grid-column: 2; }
.skill-chips { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; }
/* Orca's Toggle, its variant chip; a pressed one keeps the blue border. */
.skill-chip { display: inline-flex; align-items: center; gap: 4px; height: var(--ctl-h-sm); padding: 0 8px; border: 1px solid var(--orca-input); border-radius: var(--btn-radius); background: none; color: var(--orca-muted-foreground); font: 500 12px/16px var(--orca-font-sans); cursor: pointer; transition: color .15s, background-color .15s; }
.skill-chip:hover { background: color-mix(in oklab, var(--orca-foreground) 6%, transparent); color: var(--orca-foreground); }
.skill-chip[aria-pressed="true"] { background: color-mix(in oklab, var(--orca-foreground) 12%, transparent); border-color: var(--focus); color: var(--orca-foreground); }
html.dark .skill-chip:hover { background: var(--ghost-hover); } html.dark .skill-chip[aria-pressed="true"] { background: var(--orca-accent); }
.skill-chip.done .ic { color: var(--add); } .skill-chip.failed .ic { color: var(--tone-critical, var(--del)); font-weight: 700; }
.skill-chip.cancelled { text-decoration: line-through; }
.behavior-ask > .gh-ask { margin: 0; padding: 6px 8px; border-radius: 6px; background: var(--orca-muted); }
.msg > .gh-row, .about-behavior .msg > .gh-ask { margin: 8px 0 0; padding: 0; background: none; }
.file-note { color: var(--orca-muted-foreground); padding: 8px 12px; }
.file-status.renamed { font-family: var(--code-font); }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }

/* A press area of 24px around smaller controls; their look stays. Links in running text keep their line. */
:where(.question-progress .link, .progress .link, .fail-note .link, .summary summary, .card-resize) { position: relative; }
:where(.question-progress .link, .progress .link, .fail-note .link, .summary summary, .card-resize)::before { content: ''; position: absolute; inset: -3px -2px; }
/* The card clips below its handle, so the area goes up, under the footer's buttons. */
.card-resize::before { inset: -17px 0 0; }
.card-foot button { position: relative; z-index: 1; }

/* High contrast drops backgrounds and shadows: what is current or pressed gets an outline (thicker with the keyboard on it),
   and marks that are only a colour keep it. */
@media (forced-colors: active) {
  .host .monaco-diff-editor.side-by-side .editor.modified { border-left: 1px solid; }
  .lh-what .gh-badge:hover { text-decoration: underline; }
  :is([aria-current="true"], [aria-current="step"], [aria-pressed="true"], [aria-selected="true"], [aria-checked="true"]:not([role="switch"])) { outline: 2px solid Highlight; outline-offset: -2px; }
  :is([aria-current="true"], [aria-current="step"], [aria-pressed="true"], [aria-selected="true"], [aria-checked="true"]:not([role="switch"])):focus-visible { outline-width: 4px; }
  .dot, .cdot, .agent-dot, .summary-dot, .selection-mark-point, .hot-edge, .gap-edge::after, .host [class*='form-edge'], .moved-bar, .moved-cut, .host .gm::before, .zone-link::before, .zone-link::after, .behavior-side.ranged::before, .panel .row::before, .meter span, .covbar i, .ac-swatches button, [role="switch"] > i { forced-color-adjust: none; }
  /* The code above the description keeps the theme's colours, the description does not. */
  .behavior-side.ranged::before { background: linear-gradient(var(--orca-foreground) var(--join, 0px), CanvasText 0); }
  .host .form-row code span { color: inherit; }
}
:is(.gh-compose, .gh-thread:not(.gh-lost, .folded, [data-held]), .gh-asked:not(.about-behavior), .conv-item:has(> .gh-thread:not(.gh-lost)), .ask-more) {
  --box-space: 8px;
  --box-inset: 12px;
  --box-line: color-mix(in srgb, var(--orca-foreground) 10%, var(--orca-border));
  border: 1px solid var(--box-line);
  border-radius: 6px;
  padding: var(--box-space) var(--box-inset);
  background: var(--surface);
}
:is(.gh-compose, .gh-thread:not(.gh-lost, .folded, [data-held]), .gh-asked:not(.about-behavior)) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--box-space);
}
:is(.conv-item, .wide) .gh-thread:not(.gh-lost, .folded, [data-held]),
.gh-thread:not(.gh-lost) .gh-asked:not(.about-behavior) {
  border: 0;
  border-radius: 0;
  padding: 0;
  background: transparent;
}
.gh-thread:not(.gh-lost) .gh-asked:not(.about-behavior) { margin: 0; padding-top: var(--box-space); border-top: 1px solid var(--line); }
.conv-item > .gh-thread:not(.gh-lost) > .gh-th-head { margin: 0; padding: 0; background: transparent; border: 0; border-radius: 0; }
.gh-thread:not(.gh-lost) > .wide-head { margin-inline: 0; padding-inline: 0; }
.gh-compose > .gh-th-head > .gh-where { min-width: 0; font-weight: 600; }
.gh-thread:not(.gh-lost) > .gh-c { padding: 0; }
.gh-thread:not(.gh-lost) > .gh-c::before { content: none; }
.gh-thread:not(.gh-lost) .gh-avatar { margin-inline-start: 0; }
:is(.gh-compose, .gh-reply, .gh-edit, .gh-ask:not(:where(.behavior-ask > *, .about-behavior *))) > :is(.gh-input, .gh-box, .gh-row, .gh-banner) { margin: 0; }
:is(.gh-edit, .gh-ask:not(:where(.behavior-ask > *, .about-behavior *)), .gh-reply, .gh-foot, .ask-more) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--box-space, 8px);
}
:is(.gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior)) :is(.gh-ask:not(:where(.behavior-ask > *, .about-behavior *)), .gh-edit) { margin-top: 8px; }
.gh-foot { margin: 0; padding: var(--box-space, 8px) 0 0; }
:is(.gh-compose, .gh-ask:not(:where(.behavior-ask > *, .about-behavior *)), .gh-edit) > .gh-row { justify-content: end; }
:is(.gh-compose, .gh-ask:not(:where(.behavior-ask > *, .about-behavior *))) > .gh-row > .gh-hint { flex: 1 1 180px; }
:is(.gh-compose, .gh-edit) > .gh-row > .spacer { display: none; }
.gh-ask:not(:where(.behavior-ask > *, .about-behavior *)) > .gh-row > .spacer { flex: 1; }
.gh-asked:not(.about-behavior) .gh-turn { margin: 0; }
.gh-asked:not(.about-behavior) .gh-turn > .msg { padding: 0; border: 0; background: transparent; }
.gh-asked:not(.about-behavior) .gh-turn .msg > .md { margin-top: 4px; }
.gh-asked:not(.about-behavior) .gh-turn .msg > .gh-ask:not(:where(.behavior-ask > *, .about-behavior *)) { margin-top: 8px; }
.gh-asked:not(.about-behavior) .gh-turn .msg.agent > .who { display: flex; }
:is(.gh-compose, .gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior))[data-now] { outline-width: 1px !important; }
:is(.gh-compose, .gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior)) :is(.gh-input:not(:focus), .one-line) {
  border-color: var(--box-line);
}
:is(.gh-compose, .gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior)) :is(.gh-input, .gh-ghost) { --ctl-px: 8px; }
:is(.gh-compose, .gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior)) .link:not(.danger) { color: var(--focus); }
.card .thread > .msg { padding: 0; border: 0; background: transparent; }
@media (max-width: 480px) {
  :is(.gh-compose, .gh-thread:not(.gh-lost, .folded, [data-held]), .gh-asked:not(.about-behavior), .conv-item:has(> .gh-thread:not(.gh-lost)), .ask-more) { --box-inset: 8px; }
  .gh-compose > .gh-th-head > .gh-where { white-space: normal; overflow-wrap: anywhere; }
  :is(.gh-compose, .gh-edit, .gh-ask:not(:where(.behavior-ask > *, .about-behavior *))) > .gh-row > .btn,
  .ask-more .choices > .btn { max-width: 100%; min-height: var(--ctl-h-sm); height: auto; white-space: normal; text-align: center; }
  .ask-more .choices > .btn { min-height: var(--ctl-h); }
}

.gh-compose > .gh-th-head { flex-wrap: nowrap; }
.gh-compose > .gh-th-head > :is(.gh-mark, .ask-mark) { order: 0; margin: 0; flex: none; }
.gh-compose > .gh-th-head > .gh-where { flex: 1; white-space: normal; overflow-wrap: anywhere; }
.composer-close { order: 1; flex: none; width: var(--ctl-h-sm); padding-inline: 0; }
.gh-asked:not(.about-behavior) > .gh-th-head .gh-where { flex: 1; min-width: 0; }
.gh-asked:not(.about-behavior) > .gh-th-head .spacer { display: none; }
.composer-label { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; min-height: 24px; }
:is(.gh-compose, .gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior)) textarea.gh-input,
.ask-more textarea {
  border: 1px solid transparent;
  background: transparent;
  box-shadow: none;
  padding-inline: 0;
  border-radius: 0;
  transition: none;
}
html :is(.gh-compose, .gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior)) textarea.gh-input:focus-visible,
html .ask-more textarea:focus-visible {
  border-width: 0;
  padding-block: 6px;
  box-shadow: none;
  outline: none;
}
html :is(.gh-compose, .gh-asked:not(.about-behavior), .ask-more):has(textarea:focus-visible) {
  outline: 1px solid var(--focus) !important;
  outline-offset: -1px !important;
}
.composer-thread-actions { justify-content: start; gap: 4px; }
.composer-thread-actions .composer-reply-risk { flex: 1 0 100%; order: -1; }
.gh-foot:not(:has(.gh-reply:focus-within, .gh-reply :is(.gets-focus, [data-suggestion], textarea:not(:placeholder-shown)))) :is(.composer-reply-risk, .composer-reply-spacer, .composer-reply-send) { display: none; }
.gh-asked:not(.about-behavior) .gh-turn > .msg > .who { display: flex; margin: 0 0 4px; }
.gh-asked:not(.about-behavior) .gh-turn + .gh-turn { padding-top: 8px; border-top: 1px solid var(--line); }
.composer-own-actions { display: grid; max-width: 100%; margin-inline-start: auto; }
.composer-own-actions > span { grid-area: 1 / 1; display: flex; justify-content: end; align-items: center; }
.composer-own-actions > [inert] { visibility: hidden; }
.comment-actions > button { width: var(--ctl-h-sm); min-width: var(--ctl-h-sm); padding-inline: 0; }
.comment-delete { gap: 4px; }
.comment-delete > .btn { height: var(--ctl-h-sm); padding-inline: 4px; white-space: nowrap; }
.gh-meta { column-gap: 4px; }
.gh-meta > .spacer { min-width: 0; }
:is(.gh-compose, .gh-ask:not(:where(.behavior-ask > *, .about-behavior *)), .gh-edit) > .gh-row { border-top: 1px solid var(--line); padding-top: 4px; }
:is(.gh-compose, .gh-ask:not(:where(.behavior-ask > *, .about-behavior *)), .gh-edit, .gh-foot, .ask-more) :is(.gh-row, .choices) .btn { height: auto; min-height: var(--ctl-h-sm); max-width: 100%; white-space: normal; padding-inline: var(--composer-button-inset, 8px); }
@media (max-width: 480px) {
  :is(.gh-compose, .gh-thread:not(.gh-lost), .gh-asked:not(.about-behavior), .ask-more) { --composer-button-inset: 6px; }
  .ask-more .choices > .btn { height: auto; padding-block: 2px; }
}
.gh-row > .comment-feedback { flex: 1 1 100px; min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.gh-row > .comment-feedback.fail-note { color: var(--orca-destructive); }
.composer-thread-actions > .comment-feedback.fail-note { flex-basis: 100%; order: -1; }
/* Only the room left beside the buttons: the box keeps its height while it sends. */
.gh-row > .comment-feedback[data-sending] { flex: 1 1 0; margin-inline-end: -4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
body:has(.comment-feedback:not([hidden] *, [inert] *, .list-collapsed .list-slot *)) .gh-comment-sending { display: none; }
.composer-thread-actions > .composer-reply-spacer { min-width: 0; }
.gh-compose { container-type: inline-size; }
.gh-compose > .gh-row { column-gap: 4px; }
.composer-hint, .gh-compose[data-destination="github"] .btn.primary > .spin { display: none; }
@container (max-width: 300px) { /* too narrow for the words beside the buttons: the pressed button shows it */
  .gh-compose[data-destination="github"] .btn.primary[aria-busy] { position: relative; color: transparent; }
  .gh-compose[data-destination="github"] .btn.primary[aria-busy] > kbd { visibility: hidden; }
  .gh-compose[data-destination="github"] .btn.primary[aria-busy] > .spin { display: block; position: absolute; inset: 0; margin: auto; color: var(--orca-primary-foreground); }
}
@container (max-width: 200px) { .gh-compose > .gh-row > .comment-feedback[data-sending] { visibility: hidden; } }
@container (min-width: 720px) {
  .gh-compose[data-destination="github"] .composer-hint { display: block; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
@container (min-width: 340px) {
  .gh-compose[data-destination="agent"] .composer-hint { display: block; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
@container (max-width: 174px) {
  .gh-compose[data-destination="github"] .btn.primary kbd { display: none; }
}

/* A question and its public reply are two destinations within the same thread. */
.gh-thread:not(.gh-lost) .gh-ask:not(:where(.behavior-ask > *, .about-behavior *)) {
  padding: var(--box-space) var(--box-inset);
  border-radius: 6px;
  box-shadow: inset 0 1px var(--line);
}
.gh-thread:not(.gh-lost) .gh-reply > .one-line,
.gh-thread:not(.gh-lost) .gh-reply:not(:focus-within, :has([data-suggestion], .gets-focus)) > textarea.gh-input:placeholder-shown {
  margin: 0;
  background: var(--orca-muted);
  border: 1px solid var(--box-line);
  border-radius: 6px;
}
.gh-thread:not(.gh-lost) .gh-reply > .one-line { padding-inline: var(--box-inset); }
.gh-thread:not(.gh-lost) .gh-reply :is(textarea.gh-input, .gh-ghost) { padding-inline: var(--box-inset); }
.gh-thread:not(.gh-lost) .gh-asked:not(.about-behavior) > .gh-th-head { flex-wrap: wrap; }
.gh-thread:not(.gh-lost) .gh-asked:not(.about-behavior) > .gh-th-head .gh-where {
  flex: 1 0 min(100%, 16em);
  white-space: normal;
  word-break: keep-all;
}
.thread-answer-actions { display: flex; flex: none; max-width: 100%; align-items: center; gap: 8px; margin-inline-start: auto; }
.thread-answer-actions > :first-child:not(.composer-close) { min-width: 0; height: auto; white-space: normal; }
.conv-item:has(> .gh-thread:not(.gh-lost)) {
  border-color: var(--box-line);
  box-shadow: none;
}
.conv-item[aria-current="true"]:has(> .gh-thread:not(.gh-lost)) { border-color: var(--now); }
.diff .gh-thread:not(.gh-lost, .folded, [data-held]) {
  border-color: var(--box-current-rail, var(--box-line));
}
:is(.conv-item:has(> .gh-thread:not(.gh-lost):focus-visible), .diff .gh-thread:not(.gh-lost):focus-visible) { border-color: var(--focus); }
html :is(.conv-item > .gh-thread:not(.gh-lost), .diff .gh-thread:not(.gh-lost, .folded, [data-held]), .wide:has(.gh-thread:not(.gh-lost) textarea:focus-visible)) {
  outline: none !important;
  box-shadow: none;
}
.conv-item[aria-current]:has(> .gh-thread:not(.gh-lost) textarea:focus-visible),
.conv-item:has(> .gh-thread:not(.gh-lost) textarea:focus-visible),
.diff .gh-thread:not(.gh-lost):has(textarea:focus-visible) { border-color: var(--box-line); }
html .gh-thread:not(.gh-lost) .gh-asked:not(.about-behavior):has(.gh-ask:not(:where(.behavior-ask > *, .about-behavior *)) textarea:focus-visible) { outline: none !important; }
html .gh-thread:not(.gh-lost) :is(.gh-ask:not(:where(.behavior-ask > *, .about-behavior *)), .gh-reply, .gh-edit):has(textarea:focus-visible) {
  outline: 1px solid var(--focus);
  outline-offset: -1px;
  border-radius: 6px;
}
.gh-thread:not(.gh-lost) .composer-label { min-width: 0; }

@media (forced-colors: active) {
  html :is(.gh-compose, .gh-asked:not(.about-behavior), .ask-more, .gh-thread :is(.gh-ask, .gh-reply, .gh-edit)):has(textarea:focus-visible) { outline: 1px solid Highlight !important; }
  html :is(.conv-item:has(> .gh-thread:not(.gh-lost):focus-visible), .diff .gh-thread:not(.gh-lost):focus-visible) { outline: 1px solid Highlight !important; outline-offset: -1px !important; }
}

`

export const reviewOrderCss = String.raw`
.review-order { flex: none; border-bottom: 1px solid var(--orca-border); background: var(--orca-card); color: var(--orca-foreground); font-size: 12px; }
.review-order[hidden] { display: none; }
.review-order-header { display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-items: center; gap: 12px; padding: 4px 12px; }
.review-order-header > .btn { min-width: 104px; white-space: nowrap; }
.review-order-grid { display: grid; grid-template-columns: repeat(var(--review-order-cols), minmax(0, 1fr)); gap: 16px; }
.review-order-steps { flex: 1; min-width: 0; }
.review-order-step { min-width: 0; display: flex; align-items: center; gap: 5px; min-height: 24px; padding: 2px 4px; border: 0; border-radius: 6px; color: var(--orca-muted-foreground); background: transparent; white-space: nowrap; text-align: left; }
.review-order-step:not(:last-child)::after { content: ''; flex: 1; min-width: 8px; height: 1px; margin-left: 4px; background: var(--orca-border); }
.review-order-step:has(.done)::after { background: color-mix(in srgb, var(--add) 40%, var(--orca-border)); }
.review-order-step:hover, .review-order-disclosure:hover { background: var(--ctl-hover); }
.review-order-step[aria-current="step"] { color: var(--orca-foreground); font-weight: 600; }
.review-order-number { display: grid; place-items: center; flex: none; width: 18px; height: 18px; border-radius: 50%; background: var(--ctl-hover); font-variant-numeric: tabular-nums; }
.review-order-number.done { color: color-mix(in srgb, var(--add) 80%, var(--orca-foreground)); background: color-mix(in srgb, var(--add) 12%, transparent); }
.review-order-step[aria-current="step"] .review-order-number:not(.done) { color: color-mix(in srgb, var(--tone-info) 80%, var(--orca-foreground)); background: color-mix(in srgb, var(--tone-info) 15%, transparent); }
.review-order-name, .review-order-file { overflow: hidden; text-overflow: ellipsis; }
.review-order-count, .review-order-file, .review-order small, .review-order-group small { color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; font-weight: 400; }
.review-order-file { flex: 0 1 auto; }
.review-order-file::before { content: '· '; }
.review-order-map { display: grid; grid-template-rows: 0fr; }
.review-order-map.animate { transition: grid-template-rows 160ms ease; }
.review-order-map.open { grid-template-rows: 1fr; }
.review-order-clip { min-height: 0; max-height: min(360px, 32vh); overflow: hidden; }
.review-order-map.open .review-order-clip { overflow: auto; scrollbar-gutter: stable; }
.review-order-graph { align-items: start; position: relative; margin: 0 12px; padding: 20px 28px 12px; column-gap: 72px; border-top: 1px solid var(--orca-border); }
.review-order-column { min-width: 0; display: grid; gap: 8px; }
.review-order-box { position: relative; min-width: 0; height: 38px; display: grid; align-content: center; padding: 3px 7px; background: var(--ctl); border: 1px solid var(--orca-border); border-radius: 6px; color: var(--orca-foreground); text-align: left; }
.review-order-box:hover { background: var(--ctl-hover); }
.review-order-box span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.review-order-box.done { color: var(--add); }
.review-order-box[aria-current="true"] { border-color: var(--focus); background: color-mix(in srgb, var(--focus) 10%, var(--surface)); }
.review-order-relations { position: sticky; bottom: 0; z-index: 1; margin: 0 6px; padding: 4px 6px; background: var(--orca-card); overflow-wrap: anywhere; line-height: 16px; height: 40px; overflow: auto; }
.review-order-graph.narrow + .review-order-relations[hidden] { display: block; visibility: hidden; }
.review-order-graph.narrow { column-gap: 6px; padding: 8px 0 12px; }
.review-order-box.related { box-shadow: inset 0 0 0 2px var(--focus); }
.review-order-arrows { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; fill: none; stroke: var(--focus); stroke-width: 2.5; stroke-linejoin: round; }
.review-order-step:focus-visible, .review-order-box:focus-visible, .review-order-disclosure:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.review-order-group { padding: 2px 6px; }
.review-order-group .files { padding-bottom: 2px; }
.review-order-disclosure { width: 100%; display: grid; grid-template-columns: 14px minmax(0, 1fr) auto; align-items: center; gap: 5px; border-radius: 6px; padding: 5px 8px; border: 0; background: transparent; color: var(--orca-foreground); text-align: left; font-size: 12px; font-weight: 600; }
.review-order-disclosure > span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.review-order-group > p { color: var(--orca-muted-foreground); font-size: 12px; margin: 1px 8px 5px 25px; overflow-wrap: anywhere; }
.review-order-group > :not(button) + p { margin-top: 10px; }
.review-order-bundles { padding-left: 12px; }
@media (max-width: 720px) {
  .review-order-header { gap: 5px; padding-inline: 6px; }
  .review-order-grid { gap: 6px; }
  .review-order-steps { display: flex; }
  .review-order-graph { margin-inline: 6px; }
  .review-order-step::after { display: none; }
  .review-order-header > .btn { min-width: 0; }
  .review-order-step[aria-current="step"] { flex: 1; }
  .review-order-step:not([aria-current="step"]) :is(.review-order-name, .review-order-count) { display: none; }
}
@media (prefers-reduced-motion: reduce) { .review-order-map.animate { transition: none; } }
/* The same stack list appears in the preview, the header and the merge area. */
.stack-entries { margin: 0; padding: 0; list-style: none; text-align: start; border: 1px solid var(--orca-border); }
.stack-entry, .stack-base { display: flex; position: relative; align-items: center; }
.stack-entry::after { content: ''; position: absolute; top: 25px; bottom: -9px; inset-inline-start: 19px; border-inline-start: 1px solid var(--orca-border); pointer-events: none; }
.stack-entry[data-current] { background: color-mix(in srgb, var(--focus) 10%, var(--orca-popover)); box-shadow: inset 3px 0 var(--focus); }
.stack-entry-body, .stack-base { display: flex; align-items: start; gap: 8px; padding: 8px 12px; min-width: 0; color: var(--orca-foreground); }
.stack-entry-body { width: 100%; font: inherit; line-height: 18px; border: 0; background: transparent; text-align: start; }
button.stack-entry-body:hover { background: var(--orca-accent); }
button.stack-entry-body:focus-visible { outline-offset: -2px; }
.stack-entry-body svg, .stack-base > svg { flex: none; margin-top: 1px; color: var(--orca-muted-foreground); }
.stack-entry-body b { font-size: 13px; font-weight: 600; }
.stack-entry-body span { min-width: 0; }
.stack-entry-body :is(b, small) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stack-entry-body small { display: block; font-size: 12px; color: var(--orca-muted-foreground); }
.stack-entry-body .stack-reason { white-space: normal; }
.stack-entry-body code, .stack-ref { font: 12px/18px var(--orca-font-mono); }
.stack-ref { display: inline-flex; align-items: center; gap: 4px; border-radius: var(--btn-radius); }
code.stack-ref { padding: 0 6px; background: var(--ctl); color: var(--orca-foreground); }
.stack-base { align-items: center; }
.stack-base > .stack-ref { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stack-entry:is([data-outside-merge], [data-closed]) .stack-entry-body { color: var(--orca-muted-foreground); }
.stack-entry-body .stack-reason[title] { white-space: nowrap; }
.stack-header { display: inline-flex; align-items: center; gap: 4px; }
.stack-pop { position: fixed; inset: auto; margin: 0; width: min(352px, calc(100vw - 16px)); max-height: calc(100dvh - 160px); overflow: auto; padding: var(--btn-radius) 0; border: 0; border-radius: var(--btn-radius); background: var(--orca-popover); color: var(--orca-foreground); box-shadow: var(--pop-shadow); white-space: normal; }
.stack-merge-box { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 12px; border: 1px solid var(--orca-border); border-radius: var(--btn-radius); margin: 12px 8px; background: var(--surface); }
.stack-merge-box .stack-entries { border: 0; }
.stack-merge-box .gh-merge-line { display: flex; align-items: flex-start; flex-direction: column; }
.stack-exclude { flex: none; margin-inline-end: 8px; }
.stack-offer-wrap { display: inline-grid; justify-items: start; }
.stack-overlay.gh-modal { place-items: center; padding-top: 0; }
.stack-overlay > .stack-dialog { width: min(492px, calc(100vw - 24px)); padding: 20px; gap: 12px; }
.stack-dialog-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.stack-dialog > p { margin: 0; line-height: 1.5; }
@media (max-width: 400px) { .stack-overlay > .stack-dialog { padding: 16px; } }
`

export const featureGuideCss = String.raw`
.feature-guide-slot { display: contents; }
.feature-guide {
  --guide-surface: color-mix(in srgb, var(--orca-foreground) 7%, var(--orca-popover));
  --guide-border: color-mix(in srgb, var(--orca-foreground) 26%, var(--orca-border));
  position: fixed; z-index: 29; padding: 16px;
  border: 1px solid var(--guide-border); border-radius: 10px;
  color: var(--orca-popover-foreground); background: var(--guide-surface);
  box-shadow: var(--pop-shadow);
}
html.dark .feature-guide {
  --guide-surface: color-mix(in srgb, var(--orca-foreground) 17%, var(--orca-popover));
  --guide-border: color-mix(in srgb, var(--orca-foreground) 32%, var(--orca-border));
}
.feature-guide::before { content: ''; position: absolute; top: -6px; left: var(--guide-arrow); width: 10px; height: 10px; transform: translateX(-50%) rotate(45deg); border: solid var(--guide-border); border-width: 1px 0 0 1px; background: var(--guide-surface); pointer-events: none; }
.feature-guide strong { display: block; padding-inline-end: 23px; font-weight: 600; }
.feature-guide p { margin: 4px 0 0; color: var(--orca-muted-foreground); overflow-wrap: anywhere; }
.feature-guide p:lang(ko) { word-break: keep-all; }
.feature-guide .icon-btn { position: absolute; top: 10px; right: 10px; width: 24px; height: 24px; }
.feature-guide[data-above]::before { top: auto; bottom: -6px; transform: translateX(-50%) rotate(225deg); }
.feature-guide[data-detached]::before { display: none; }
.feature-guide footer { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; color: var(--orca-muted-foreground); }
`
