import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { findings } from './style-policy.mjs'

const found = (text) => findings(text).map(({ line, key }) => `${line} ${key}`)

test('what the guide has passes', () => {
  for (const line of [
    '.a { font-size: 12px; border-radius: 6px; color: var(--orca-foreground); background: color-mix(in srgb, var(--add) 14%, transparent); }',
    '.a { font: 500 var(--chip-font)/1 var(--orca-font-sans); border-radius: calc(var(--ctl-radius) - 2px) 0 0 50%; }',
    '.a { font: 13px/1.45 var(--orca-font-sans); box-shadow: 0 0 0 1px var(--orca-border), var(--shadow); white-space: nowrap; }',
    '.a { background: rgb(var(--agent)); border-color: rgba(var(--agent), .7); outline: 2px solid Highlight; color: currentColor; }',
    '.a { mask-image: linear-gradient(#000 calc(100% - 1.6em), transparent); }',
    '.a { font-size: calc(var(--code-size) - 1px); fill: url(#fade); background: url("../red.png") no-repeat; }',
    ':root { --add: #1a7f37; --shadow: 0 1px 2px rgba(0,0,0,.06); }',
    'html.dark {\n  --add: #3fb950;\n}',
    "  let color: CursorColor = 'purple'",
    "  h('p', { class: 'gh-hint', title: 'Fixes #123' }, '#123')",
    "  typography = { fontSize: t.fontSize, lineHeight: t.lineHeight }",
    "  'diffEditorGutter.insertedLineBackground': '#00000000',",
    '  h("i", { style: `width: ${n}%; --sev: var(--tone-info)` })',
    "  probe.style.color = ''",
    '  // was color: #fff and font-size: 9px',
    '/* color: red;\n   font-size: 9px */'
  ]) assert.deepEqual(found(line), [], line)
})

test('what the guide does not have fails', () => {
  for (const [line, ...keys] of [
    ['.a { color: #FFF; }', 'colour #fff'],
    ['.a { border: 1px solid rgb(0 0 0 / 25%); }', 'colour rgb(0 0 0 / 25%)'],
    ['.a { background: color-mix(in srgb, white 5%, var(--orca-background)); }', 'colour white'],
    ['.a { background: hsl(210 50% 40%); }', 'colour hsl(210 50% 40%)'],
    ['.a { --mine: #123456; }', 'colour #123456'],
    ["  'editorBracketHighlight.foreground2': '#dd7dda',", 'colour #dd7dda'],
    ['.a { font-size: 12.5px; }', 'text 12.5px'],
    ['.a { font: 600 14px/1 var(--orca-font-sans); }', 'text 14px'],
    ['.a { font-size: .85em; }', 'text .85em'],
    ['.a { font-size: calc(var(--ctl-font) + 2px); background: url(a.png) red; }', 'text 2px', 'colour red'],
    ['.a { border-radius: 99px 0 0 99px; }', 'radius 99px'],
    ['.a { border-radius: calc(var(--orca-radius) * 1.5); }', 'radius calc(var(--orca-radius) * 1.5)'],
    ["  h('span', { style: 'color: var(--add)' })", 'inline color'],
    ['  row.style.borderRadius = "6px"', 'inline border-radius'],
    ["  row.style.setProperty('font-size', size)", 'inline font-size'],
    ['  <b style={{ fontSize: 14 }} />', 'inline font-size', 'text 14px']
  ]) assert.deepEqual(found(line), keys.map((key) => `1 ${key}`), line)
})

test('a control that is not the guide\'s fails, by the class of its own tag', () => {
  for (const [line, ...keys] of [
    ['<button type="button" className="gap-btn" onClick={() => go()}>', 'control .gap-btn'],
    ["  h('button', { type: 'button', class: 'dot' }, 'L4')", 'control .dot'],
    ["  btn([h('b', { class: 'btn' }), name], { class: `mine ${state}` }, () => go())", 'control .mine'],
    ['<span className="hintbar"><Btn className={open ? \'btn\' : \'btn primary\'} /></span>'],
    ['<Btn className={`btn${open ? " primary" : ""}`}>'],
    ['<Btn onClick={() => go()}><span className="label" /></Btn>'],
    ["  btn(h('span', { class: 'label' }, name), { class: 'btn sm' }, go)"],
    ['<Btn className="btn">{t("more")}{" ▾"}</Btn>', 'icon ▾'],
    [".a::before { content: '▸'; }", 'icon ▸'],
    ["  t('size', `${w} × ${h}`)"],
    ['<select className="gh-pick">'],
    ['<select value={size}>', 'control select'],
    ["  h('input', { type: 'range', min: '0' })", 'control range'],
    ['<input type="checkbox" />'],
    ['<div className="resize" role="separator" tabIndex={0} />', 'control separator'],
    ['<button className="dot"> {/* own-control: a mark between two lines of code */}'],
    ['<button className="dot"> {/* own-control: */}', 'control .dot'],
    ['<button className="dot"> {/* style-ok: not the word for this */}', 'control .dot']
  ]) assert.deepEqual(found(line), keys.map((key) => `1 ${key}`), line)
})

test('an exception needs a reason', () => {
  assert.deepEqual(found('.a { font-size: 9px; } /* style-ok: a dot drawn as text */'), [])
  assert.deepEqual(found('  const theme = "#dd7dda" // style-ok: Monaco takes no variable'), [])
  assert.deepEqual(found('.a { font-size: 9px; } /* style-ok: */'), ['1 text 9px'])
})

test('only what the branch adds fails, with the line, the step and the section', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'verdict-style-policy-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
  const commit = (files) => {
    for (const [path, text] of Object.entries(files)) writeFileSync(join(cwd, path), text)
    git('add', '.')
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.test', 'commit', '--no-gpg-sign', '-m', 'x')
  }
  const policy = (base) => spawnSync(process.execPath, [join(import.meta.dirname, 'style-policy.mjs'), base], { cwd, encoding: 'utf8' })
  git('init', '-q', '-b', 'main')
  mkdirSync(join(cwd, 'editor'))
  const old = '.old { font-size: 9px; }\n'
  commit({ 'editor/style.ts': `${old}.a { gap: 8px; }\n.b { gap: 4px; }\n` })
  const base = git('rev-parse', 'HEAD')
  git('update-ref', 'refs/remotes/origin/main', base)
  git('switch', '-qc', 'work')

  // Moved to another file and indented; then the same line with one more property.
  commit({ 'editor/style.ts': '.a { gap: 8px; }\n.b { gap: 4px; }\n', 'editor/other.ts': `  ${old}` })
  assert.equal(policy(base).status, 0, policy(base).stderr)
  commit({ 'editor/style.ts': '.old { font-size: 9px; gap: 2px; }\n.a { gap: 8px; }\n.b { gap: 4px; }\n', 'editor/other.ts': '\n', 'editor/a.test.ts': old })
  assert.equal(policy(base).status, 0, policy(base).stderr)

  // The old one stays and a second one comes.
  commit({ 'editor/style.ts': `${old}.a { gap: 8px; }\n.b { gap: 4px; }\n.new { font-size: 9px; }\n` })
  const second = policy(base)
  assert.equal(second.status, 1)
  assert.equal(second.stderr, 'editor/style.ts:4: 9px is not a text size here. Use 10px. See docs/styleguide.md#steps.\nIf it has to stay, say why on the line: /* style-ok: <reason> */\n')

  // A control says its own word.
  commit({ 'editor/style.ts': `${old}.a { gap: 8px; }\n.b { gap: 4px; }\n`, 'editor/new.tsx': '<button className="gap-btn">\n' })
  assert.equal(policy(base).stderr, 'editor/new.tsx:1: .gap-btn is a button of its own. Use .btn, .icon-btn or .link. See docs/styleguide.md#buttons.\nIf it has to stay, say why on the line (in JSX, inside the tag): /* own-control: <reason> */\n')

  // Once main has it, a branch that merged main is not asked about it, also from the older base.
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  commit({ 'editor/other.ts': '.c { gap: 6px; }\n' })
  assert.equal(policy(base).status, 0, policy(base).stderr)

  // A clone of one branch: nothing to compare with, so no pass.
  git('update-ref', '-d', 'refs/remotes/origin/main')
  const alone = policy(base)
  assert.equal(alone.status, 1)
  assert.equal(alone.stderr, 'Style check: cannot tell what this branch adds (fatal: Not a valid object name origin/main). Fetch origin/main with its history.\n')
})
