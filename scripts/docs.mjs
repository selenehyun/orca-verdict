// Regenerates or checks the docs blocks. Checks links, image references and the picture generator's outputs.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { imagePaths } from '../design/marketing/make.mjs'
import { docParts, renderDocs } from './docs-parts.mjs'

const root = join(import.meta.dirname, '..')
const check = process.argv.includes('--check')
const generated = new Set(imagePaths)
const read = (p) => readFileSync(join(root, p), 'utf8')
if (!check) execFileSync('sh', [join(root, 'scripts/build-mcp.sh')], { stdio: ['ignore', 'ignore', 'inherit'] })
const { TOOLS } = await import('../mcp/tools.mjs')
const manifest = JSON.parse(read('orca-plugin.json'))
const stale = []
const broken = []

for (const [file, parts] of Object.entries(docParts(manifest, TOOLS))) {
  const now = read(file)
  const next = renderDocs(now, parts)
  if (next === now) continue
  stale.push(`${file}: a generated block is out of date`)
  if (!check) writeFileSync(join(root, file), next)
}

const pictures = [manifest.cover.path, ...manifest.screenshots.map((s) => s.path)]
const shown = [...pictures] // and the README's, added below
const referenced = new Set(pictures)

// GitHub's heading anchors.
const slug = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
const prose = (doc) => doc.replace(/^```[\s\S]*?^```/gm, '')
for (const file of ['README.md', 'AGENTS.md', 'docs/reference.md']) {
  const doc = prose(read(file))
  const links = [...doc.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)|^\[[^\]]+\]:\s+(\S+)|(?:src|href)="([^"]+)"|srcset="([^"]+)"/gm)]
  for (const link of links.flatMap(([, md, ref, html, set]) => set?.split(',').map((c) => c.trim().split(/\s+/)[0]) ?? [md ?? ref ?? html])) {
    if (/^[a-z]+:/.test(link)) continue
    const [path, anchor] = link.split('#')
    const target = path ? join(dirname(file), path) : file
    referenced.add(target)
    if (file === 'README.md' && /\.(png|gif|jpe?g|svg|webp)$/.test(target)) shown.push(target)
    if (!existsSync(join(root, target))) broken.push(`${file}: ${link} does not exist`)
    else if (anchor && ![...prose(read(target)).matchAll(/^#+ (.+)$/gm)].some((m) => slug(m[1]) === anchor)) broken.push(`${file}: ${link}: no such heading`)
  }
}
const readme = read('README.md')
for (const image of [manifest.cover, ...manifest.screenshots]) {
  if (!image.alt?.trim()) broken.push(`orca-plugin.json: ${image.path} needs alt text`)
}
for (const tag of readme.match(/<img\b[^>]*>/gi) ?? []) {
  const alt = /\balt=(?:"([^"]*)"|'([^']*)')/i.exec(tag)
  if (!(alt?.[1] ?? alt?.[2])?.trim()) broken.push(`README.md: image needs alt text: ${tag}`)
}
for (const match of readme.matchAll(/!\[([^\]]*)\]\(/g)) {
  if (!match[1].trim()) broken.push('README.md: Markdown image needs alt text')
}
for (const p of pictures) if (!existsSync(join(root, p))) broken.push(`orca-plugin.json: ${p} does not exist`)
for (const [block] of readme.matchAll(/<picture>[\s\S]*?<\/picture>/g)) {
  const versions = {
    'light source': /<source media="\(prefers-color-scheme: light\)" srcset="[^"]*-light\./,
    'dark fallback img': /<img [^>]*src="[^"]*-dark\./,
    ...(block.includes('.webp') && {
      'still light source': /<source media="\(prefers-reduced-motion: reduce\) and \(prefers-color-scheme: light\)" srcset="[^"]*-light\.png"/,
      'still dark source': /<source media="\(prefers-reduced-motion: reduce\)" srcset="[^"]*-dark\.png"/,
    }),
  }
  for (const [name, version] of Object.entries(versions)) if (!version.test(block)) broken.push(`README.md: a picture has no ${name}: ${block}`)
}
for (const p of new Set(shown))
  if (!generated.has(p)) broken.push(`${p} has no scene in design/marketing/make.mjs`)
for (const f of readdirSync(join(root, 'assets'), { recursive: true })) {
  const p = `assets/${f}`
  if (!statSync(join(root, p)).isDirectory() && p !== manifest.icon && !referenced.has(p)) broken.push(`${p} is used nowhere: delete it`)
}
for (const [, name] of readme.matchAll(/`(review_\w+)`/g)) if (!TOOLS.some((t) => t.name === name)) broken.push(`README.md: there is no MCP tool ${name}`)

if (check && stale.length) console.error(`${stale.join('\n')}\nRun: node scripts/docs.mjs   (then read README.md against your change and commit the result)`)
else for (const s of stale) console.log(`updated: ${s}`)
if (broken.length) console.error(`${broken.join('\n')}\nFix these by hand.`)
process.exitCode = broken.length || (check && stale.length) ? 1 : 0
