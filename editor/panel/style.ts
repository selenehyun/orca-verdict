// The left panel's CSS (v5). Colours from --orca-* and the editor's --sev-* / --focus; the 3px severity
// stripe on each row is the same colour as the open card's left rail.
export const css = String.raw`
body .body { grid-template-columns: var(--panel-w, 340px) minmax(0, 1fr); }
/* A narrow editor keeps most of its width for the diff: the list gets at most 30% of it, never under 240px,
   until the person drags the handle in this tab. */
@media (max-width: 1100px) { body:not(.list-sized, .list-collapsed) .body { grid-template-columns: min(var(--panel-w, 340px), max(240px, 30vw)) minmax(0, 1fr); } }
body.list-collapsed .panel { visibility: hidden; }
.panel { position: relative; display: flex; flex-direction: column; min-height: 0; min-width: 0; background: var(--orca-card); color: var(--orca-card-foreground); box-shadow: 1px 0 0 var(--orca-border); }
.panel kbd { height: 16px; min-width: 16px; font-size: 10px; }

.ph { padding: 14px 16px 12px; box-shadow: 0 1px 0 var(--orca-border); }
.ph .big { display: flex; align-items: baseline; gap: 8px; }
.ph .big b { font-size: 26px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; }
.ph .big span { color: var(--orca-muted-foreground); }

.plist { flex: 1; min-height: 0; overflow: auto; padding: 4px 0 8px; }
.sec { display: flex; align-items: center; gap: 8px; padding: 12px 16px 4px; font-size: 12px; color: var(--orca-muted-foreground); }
.sec .name { font-weight: 600; }
.sec .cnt { color: var(--orca-foreground); font-weight: 600; }
.sec .sp { flex: 1; }
.panel .row { position: relative; display: grid; grid-template-columns: 16px 1fr auto; column-gap: 8px; width: calc(100% - 12px); margin: 0 6px; padding: 5px 14px 5px 16px; border-radius: 6px; text-align: left; }
.panel .row::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--sev); }
.panel .row:hover { background: var(--ctl-hover); }
.panel .row .g { color: var(--orca-muted-foreground); font-size: 12px; line-height: 19px; text-align: center; }
.panel .row .t { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 19px; }
.panel .row .x { color: var(--orca-muted-foreground); font-size: 12px; line-height: 19px; }
.panel .row .m { grid-column: 2 / 4; display: flex; gap: 8px; font-size: 11px; color: var(--orca-muted-foreground); opacity: .85; }
.panel .row .m .verify { color: var(--orca-foreground); }
/* A handed-over finding stays in place: the badge says it waits on the agent; an answer is news. */
.panel .row .m .badge { white-space: nowrap; }
.panel .row .m .badge.waiting { color: #8b5cf6; }
html.dark .panel .row .m .badge.waiting { color: #a78bfa; }
.panel .row .m .badge.answered { color: var(--orca-foreground); font-weight: 600; }
.panel .row .m .badge.unverified { color: var(--tone-caution); }
.panel .row .m .badge.revisit { color: var(--tone-caution); font-weight: 600; }
.panel .row .m .badge.agreed { font: 11px var(--code-font); padding: 0 4px; border-radius: 3px; box-shadow: inset 0 0 0 1px var(--ctl-line); }
.panel .row.outside::before { background: var(--orca-muted-foreground); opacity: .4; }
.panel .row.outside .m { grid-column: 3; opacity: .7; font: 11px var(--code-font); }
.panel .row[aria-current="true"] { background: color-mix(in srgb, var(--focus) 14%, var(--orca-card)); box-shadow: inset 0 0 0 1px var(--focus); }
.panel .row.dup .x { color: var(--orca-foreground); font-weight: 600; }
.panel .row.mute .t { color: var(--orca-muted-foreground); }
.panel .row.compact { padding: 4px 12px 4px 16px; }
.panel .row.compact .t { -webkit-line-clamp: 1; }
.panel .row.compact .x { font: 11px var(--code-font); opacity: .8; }
.panel .row.clean::before { background: var(--orca-muted-foreground); opacity: .4; }
.panel .row.picked { background: color-mix(in srgb, var(--focus) 8%, transparent); }
.panel .sub { margin: 0 6px 4px 36px; padding-left: 10px; border-left: 1px dashed var(--ctl-line); display: grid; }
.panel .sub .loc { text-align: left; padding: 2px 0; font: 12px var(--code-font); color: var(--orca-muted-foreground); }
.panel .sub .loc:hover, .sub .loc[aria-current="true"] { color: var(--orca-foreground); }
.fold { display: flex; align-items: center; gap: 8px; margin: 2px 6px; padding: 0 8px 0 0; border-radius: 6px; border: 1px solid var(--line); background: var(--ctl); min-width: 0; }
.fold-toggle { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 8px 0 8px 12px; text-align: left; }
.fold-toggle::before { content: '▸'; color: var(--orca-muted-foreground); font-size: 10px; }
.fold.open .fold-toggle::before { content: '▾'; }
.fold-toggle .n { font-weight: 600; white-space: nowrap; }
.fold-toggle .d { flex: 1; min-width: 0; color: var(--orca-muted-foreground); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fold-toggle.solo { width: calc(100% - 12px); margin: 2px 6px; border-radius: 6px; border: 1px solid var(--line); background: var(--ctl); }
.done-line { padding: 6px 16px; font-size: 12px; color: var(--add); }

.pfoot { flex: none; }
.cov { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 16px; box-shadow: 0 -1px 0 var(--orca-border); text-align: left; }
.cov:hover { background: var(--ctl-hover); }
.cov .tx { font-size: 12px; color: var(--orca-muted-foreground); white-space: nowrap; }
.cov .tx b { color: var(--orca-foreground); }
.cov .covbar { flex: 1; height: 4px; min-width: 24px; border-radius: 2px; background: var(--orca-muted); overflow: hidden; display: block; }
.cov .covbar i { display: block; height: 100%; background: var(--add); }
.resize { position: absolute; right: -3px; top: 0; bottom: 0; width: 6px; cursor: col-resize; z-index: 3; }
.resize::after { content: ''; position: absolute; left: 2px; top: 50%; height: 28px; margin-top: -14px; width: 2px; border-radius: 1px; background: var(--ctl-line); }
.resize:hover::after { background: var(--focus); }

.bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 2px 12px 8px 26px; }
.bulk .d { flex: 1 1 100%; font-size: 12px; color: var(--orca-muted-foreground); }
/* Sub-headings under a section (a folder, 미해결/해결됨): one size, on the rows' left edge. */
.gh-list .gh-sub, .files .dir { padding: 8px 16px 2px; font-size: 11px; color: var(--orca-muted-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gh-list .row .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tabs { display: flex; gap: 4px; margin-top: 10px; }
.tab { display: inline-flex; align-items: center; height: var(--ctl-h-sm); padding: 0 var(--ctl-px); border-radius: var(--ctl-radius); font-size: var(--ctl-font); color: var(--orca-muted-foreground); }
.tab:hover { color: var(--orca-foreground); }
.tab[aria-selected="true"] { background: var(--orca-accent); color: var(--orca-accent-foreground); font-weight: 600; }
.files .dir { font-family: var(--orca-font-mono); }
.frow { display: flex; align-items: center; gap: 4px; padding: 0 12px 0 11px; }
.frow.cur { background: var(--orca-accent); }
.frow.mute .t { color: var(--orca-muted-foreground); }
/* The checkbox sits in a 24px label so the hit target is not just the 14px box. */
.frow .cb { display: inline-grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: var(--ctl-radius); cursor: pointer; }
.frow .cb:hover { background: var(--ctl-hover); }
.frow > .g { width: 24px; text-align: center; flex: none; color: var(--orca-muted-foreground); }
.frow .fname { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--ctl-gap); min-height: var(--ctl-h); line-height: 18px; padding: 0 0 0 2px; text-align: left; font-size: 12px; }
.frow .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--orca-font-mono); }
.frow .sp { flex: 1; }
.frow .plus { color: #1a7f37; font-size: 11px; } .frow .minus { color: var(--orca-destructive); font-size: 11px; }
.frow .plus, .frow .minus { font-variant-numeric: tabular-nums; white-space: nowrap; }
html.dark .frow .plus { color: #3fb950; }
.frow .badge { display: inline-flex; align-items: center; gap: 4px; flex: none; height: var(--chip-h); font-size: var(--chip-font); line-height: 1; color: var(--orca-muted-foreground); white-space: nowrap; }
.frow .badge .ic { display: inline-flex; width: 12px; height: 12px; } .frow .badge .ic svg { width: 100%; height: 100%; fill: currentColor; }
.frow .badge.warn { padding: 0 var(--chip-px); border-radius: var(--chip-radius); color: var(--tone-caution); border: 1px solid color-mix(in srgb, var(--tone-caution) 50%, transparent); }
`
