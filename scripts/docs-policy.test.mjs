import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { docParts } from './docs-parts.mjs'
import { Marked } from '../vendor/marked/marked.js'

test('README table GIFs avoid fixed pixel widths', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  for (const [table] of readme.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    for (const [gif] of table.matchAll(/<img\b[^>]*\.gif[^>]*>/gi)) {
      assert.doesNotMatch(gif, /\bwidth\s*=\s*["']?\d+(?:px)?(?=["'\s>])/i)
    }
  }
})

test('the settings table keeps each default in the same cell as its choices', () => {
  const settings = [{ title: 'Example', type: 'string', enum: ['first', 'second'], default: 'second' }]
  const contributes = { settings, commands: [], keybindings: [] }
  const parts = docParts({ engines: { orca: '*' }, contributes }, [])
  const [table] = new Marked().lexer(parts['docs/features/settings.md'].settings)
  assert.deepEqual(table.rows[0].map(({ text }) => text), ['Example', '`first`, `second` (default: `second`)'])
})

test('the former Korean Explain term is absent from shipped copy and documentation', () => {
  const oldTerm = ['여백', '점'].join(' ')
  const root = new URL('../', import.meta.url)
  const files = execFileSync('git', ['ls-files', 'src/i18n', 'README.md', 'AGENTS.md', 'docs', 'design'], {
    cwd: root, encoding: 'utf8'
  }).trim().split('\n').filter((file) => /\.(md|ts)$/.test(file))
  for (const file of files) assert.ok(!readFileSync(new URL(file, root), 'utf8').includes(oldTerm), file)
})

test('docs checks PR text on edits and when a PR becomes ready', () => {
  const workflow = readFileSync(new URL('../.github/workflows/docs.yml', import.meta.url), 'utf8')
  const textJob = workflow.split('\n  pr-text:\n')[1]?.split('\n  check:\n')[0] ?? ''
  assert.match(workflow, /^    types: \[.*\bedited\b.*\bready_for_review\b.*\]$/m)
  assert.match(textJob, /^    if: github\.event_name == 'pull_request'$/m)
  assert.match(textJob, /node scripts\/readme-policy\.mjs "\$BASE_SHA" "\$HEAD_SHA"/)
  assert.match(textJob, /node scripts\/ponytail-review-policy\.mjs/)
})

test('docs CI and the full check use the shared checks first', () => {
  const workflow = readFileSync(new URL('../.github/workflows/docs.yml', import.meta.url), 'utf8')
  assert.match(workflow, /^[ \t]+(?:-[ \t]+)?run:[ \t]+sh scripts\/check-ci\.sh(?:[ \t]|$)/m)
  const full = readFileSync(new URL('./check.sh', import.meta.url), 'utf8')
  const firstCheck = full.split('\n').find((line) => /\S/.test(line) && !/^(#|set -e$|export |cd )/.test(line))
  assert.match(firstCheck ?? '', /^sh scripts\/check-ci\.sh(?:[ \t]+(?:#.*)?)?$/)
})

test('the ponytail-review check requires a visible tick in the PR body', () => {
  const policy = (body) => spawnSync(process.execPath, [join(import.meta.dirname, 'ponytail-review-policy.mjs')], {
    env: { ...process.env, PR_BODY: body }, encoding: 'utf8'
  })
  assert.equal(policy('- [ ] Other check\n- [x] Passed ponytail-review').status, 0)
  assert.equal(policy('- [X] Passed ponytail-review on HEAD').status, 0)
  assert.equal(policy('```html\n<!--\n```\n- [x] Passed ponytail-review').status, 0)
  assert.equal(policy('<!-- a\nhint -->\n- [x] Passed ponytail-review').status, 0)
  assert.equal(policy('<details>\n\n- [x] Passed ponytail-review\n\n</details>').status, 0)
  // GitHub ends the text before a list line at column 0, so neither code nor an open `<!--` in that text hides the box.
  assert.equal(policy('Reads `<!--` as code, and an odd ` or <!-- too\n- [x] Passed ponytail-review').status, 0)
  assert.equal(policy('- A `<!--` in an item\n- [x] Passed ponytail-review').status, 0)
  for (const body of [
    '- [ ] Passed ponytail-review',
    '- [x] Other check',
    '',
    '<!--\n- [x] Passed ponytail-review\n-->',
    '<!--\n--> <!--\n- [x] Passed ponytail-review\n-->',
    '- <!-- a\n- [x] Passed ponytail-review\n-->',
    '<!-- a --> `<!--`\n- [x] Passed ponytail-review\n-->',
    '<div>\n- [x] Passed ponytail-review',
    '<div>\n`<!--`\n\n- [x] Passed ponytail-review\n-->',
    '- <div>\n  `<!--`\n- [x] Passed ponytail-review',
    '1. <div>\n   `<!--`\n   - [x] Passed ponytail-review\n   -->\n   </div>',
    '1. <!-- a --> `<!--`\n   - [x] Passed ponytail-review\n   -->',
    'Text <a title="`"> <!-- `\n2. [x] Passed ponytail-review\n-->',
    'Code `a\n2. [x] Passed ponytail-review`',
    '- ```\n  - [x] Passed ponytail-review\n  ```',
    '<b>x</b> y\n```\n\n- [x] Passed ponytail-review\n```',
    '1. Run:\n   ```\n   x\n\nA body such as\n```\n- [x] Passed ponytail-review\n```\npasses.\n\n- [ ] Passed ponytail-review on the final diff',
    'a\r<!--\n- [x] Passed ponytail-review\n-->',
    '<script>\n\n- [x] Passed ponytail-review\n</script>',
    '<![CDATA[\n\n- [x] Passed ponytail-review\n]]>',
    '- [x] Other check <!-- Passed ponytail-review -->',
    '<!-- </pre>\n- [x] Passed ponytail-review\n-->',
    '```md\n- [x] Passed ponytail-review\n```',
    '~~~~\n~~~\n- [x] Passed ponytail-review\n~~~~',
    '    - [x] Passed ponytail-review',
    '<pre><code>\n- [x] Passed ponytail-review\n</code></pre>'
  ]) {
    const result = policy(body)
    assert.equal(result.status, 1, body)
    assert.match(result.stderr, /tick the ponytail-review checklist item/)
  }
})

test('Published pictures need generator entries and every version on product pages', (t) => {
  const root = join(import.meta.dirname, '..')
  const cwd = mkdtempSync(join(tmpdir(), 'verdict-docs-images-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const path of ['.github', 'README.md', 'AGENTS.md', 'LICENSE', 'orca-plugin.json', 'assets', 'design/marketing', '.agents/skills/regenerate-pictures', 'docs', 'examples', 'mcp', 'scripts', 'skills', 'src', 'vendor', 'editor']) cpSync(join(root, path), join(cwd, path), { recursive: true })
  const readme = readFileSync(join(cwd, 'README.md'), 'utf8')
  const picture = (path) => {
    mkdirSync(join(cwd, dirname(path)), { recursive: true })
    cpSync(join(root, 'assets/icon.png'), join(cwd, path))
  }
  const check = (text = readme) => {
    writeFileSync(join(cwd, 'README.md'), text)
    return spawnSync(process.execPath, ['scripts/docs.mjs', '--check'], { cwd, encoding: 'utf8' })
  }

  const baseline = check()
  assert.equal(baseline.status, 0, baseline.stderr)

  const known = check(`${readme}\n\n![Icon](./assets/icon.png?v=1)\n![Published](https://github.com/selenehyun/orca-verdict/raw/main/assets/readme/hero-dark.png)\n![External](https://raw.githubusercontent.com/other/repo/main/assets/readme/extra.avif)\n`)
  assert.equal(known.status, 0, known.stderr)

  const feature = join(cwd, 'docs/features/example.md')
  writeFileSync(feature, '<img src="../../assets/icon.png">\n\n[Missing](missing.md)')
  const featureCheck = check()
  assert.equal(featureCheck.status, 1)
  assert.match(featureCheck.stderr, /^docs\/features\/example\.md: image needs alt text/m)
  assert.match(featureCheck.stderr, /^docs\/features\/example\.md: missing\.md does not exist/m)
  rmSync(feature)

  picture('assets/readme/unused.png')
  const unused = check()
  assert.equal(unused.status, 1)
  assert.match(unused.stderr, /^assets\/readme\/unused\.png is used nowhere/m)
  rmSync(join(cwd, 'assets/readme/unused.png'))

  for (const [name, reference] of [
    ['extra.avif', '<img src="assets/readme/extra.avif" alt="Example">'],
    ['extra.custom', "[Example](assets/readme/extra.custom)"],
    ['extra.png', "<img src='./assets/readme/extra.png?v=1#preview' alt='Example'>"],
    ['extra.png', '<img SRC=assets/readme/extra.png alt=Example>'],
    ['extra.avif', "<img alt='Example' srcset='assets/readme/hero-dark.png 1x, assets/readme/extra.avif 2x, assets/readme/hero-light.png 3x'>"],
    ['extra.avif', '![Example](<assets/readme/extra.avif>)'],
    ['extra.avif', '![Example][extra]\n\n[extra]: assets/readme/extra.avif'],
    ['extra.avif', '![Example](https://raw.githubusercontent.com/selenehyun/orca-verdict/refs/heads/main/assets/readme/extra.avif?v=1#preview)'],
    ['extra.avif', '<img src=https://github.com/selenehyun/orca-verdict/blob/feature/example/assets/readme/extra.avif?raw=true alt=Example>'],
    ['extra.avif', '![Example](https://github.com/selenehyun/orca-verdict/raw/main/assets/readme/extra%2Eavif)'],
  ]) {
    const path = `assets/readme/${name}`
    picture(path)
    const readmeExtra = check(`${readme}\n\n${reference}\n`)
    assert.equal(readmeExtra.status, 1, reference)
    assert.ok(readmeExtra.stderr.includes(`${path} has no scene`), reference)
    rmSync(join(cwd, path))
  }

  picture('assets/plugin-page/extra.png')
  const manifest = join(cwd, 'orca-plugin.json')
  const original = readFileSync(manifest, 'utf8')
  const extra = JSON.parse(original)
  extra.cover.path = 'assets/plugin-page/extra.png'
  writeFileSync(manifest, JSON.stringify(extra))
  const pluginExtra = check()
  assert.equal(pluginExtra.status, 1)
  assert.match(pluginExtra.stderr, /^assets\/plugin-page\/extra\.png has no scene/m)
  writeFileSync(manifest, original)
  rmSync(join(cwd, 'assets/plugin-page/extra.png'))

  // The line and its file go together, so no link breaks and nothing is left unused.
  for (const [doc, file, lost] of [
    ['README.md', 'hero-light.png', 'light source'],
    ['README.md', 'hero-dark.png', 'dark fallback img'],
    ['docs/features/judge-agent-review.md', 'ask-light.webp', 'light source'],
    ['docs/features/judge-agent-review.md', 'ask-dark.webp', 'dark fallback img'],
    ['docs/features/judge-agent-review.md', 'ask-still-light.png', 'still light source'],
    ['docs/features/judge-agent-review.md', 'ask-still-dark.png', 'still dark source'],
  ]) {
    const path = join(cwd, 'assets/readme', file)
    const document = join(cwd, doc)
    const original = readFileSync(document, 'utf8')
    const changed = original.split('\n').filter((line) => !line.includes(file)).join('\n')
    rmSync(path)
    if (doc !== 'README.md') writeFileSync(document, changed)
    const less = check(doc === 'README.md' ? changed : readme)
    assert.equal(less.status, 1, file)
    assert.ok(less.stderr.includes(`${doc}: a picture has no ${lost}:`))
    writeFileSync(document, original)
    cpSync(join(root, 'assets/readme', file), path)
  }
})

test('Picture generation removes the temporary bundle when loopback listen is denied', (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-picture-listen-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const denyListen = `import { Server } from 'node:net'
    Server.prototype.listen = function () {
      queueMicrotask(() => this.emit('error', Object.assign(new Error('listen EPERM'), { code: 'EPERM' })))
      return this
    }`
  const result = spawnSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(denyListen)}`,
    'design/marketing/make.mjs',
  ], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp }, encoding: 'utf8' })
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /listen EPERM/)
  assert.deepEqual(readdirSync(temp).filter((name) => name.startsWith('verdict-pictures-')), [])
})

test('Product docs and README exceptions use the committed diff', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'verdict-docs-policy-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
  const put = (file, body) => {
    mkdirSync(join(cwd, dirname(file)), { recursive: true })
    writeFileSync(join(cwd, file), body)
  }
  const commit = (message) => {
    git('add', '.')
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.test', 'commit', '--no-gpg-sign', '-m', message)
    return git('rev-parse', 'HEAD')
  }
  const policy = (base, body = '') => spawnSync(process.execPath,
    [join(import.meta.dirname, 'readme-policy.mjs'), base], { cwd, env: { ...process.env, PR_BODY: body }, encoding: 'utf8' })
  git('init', '-q', '-b', 'main')
  put('README.md', '# Example')
  put('orca-plugin.json', '{"contributes":{"commands":[]}}')
  put('editor/example.ts', 'export const label = "Old"')
  const base = commit('Initial fixture')
  put('editor/example.ts', 'export const label = "New"')
  commit('Change the UI')
  assert.equal(policy(base).status, 1)
  assert.match(policy(base).stderr, /Update README\.md/)
  assert.equal(policy(base, 'README: no change needed').status, 1)
  assert.equal(policy(base, 'README: no change needed — <reason>').status, 1)
  assert.equal(policy(base, 'README: no change needed — `<reason>` <!-- Replace this -->').status, 1)
  assert.equal(policy(base, 'README: no change needed — Already describes the control').status, 0)
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.test', 'commit', '--no-gpg-sign', '--allow-empty', '-m', 'README: no change needed — Already describes the control')
  assert.equal(policy(base).status, 0)
  put('README.md', '# Current example')
  commit('Describe the new UI')
  assert.equal(policy(base).status, 0)
  git('switch', '--detach', base)
  put('editor/example.ts', 'export const label = "Changed again"')
  put('docs/features/example.md', '')
  commit('Add an empty feature page')
  assert.equal(policy(base).status, 1)
  put('docs/features/example.md', '   \n')
  commit('Add a blank line to the feature page')
  assert.equal(policy(base).status, 1)
  put('docs/features/example.md', '# Explain the control')
  const documented = commit('Document the UI in its feature page')
  assert.equal(policy(base).status, 0)
  put('editor/example.ts', 'export const label = "Changed once more"')
  put('docs/features/example.md', '# Explain the control\n\n')
  commit('Touch the existing guide without changing its content')
  assert.equal(policy(documented).status, 1)
})
