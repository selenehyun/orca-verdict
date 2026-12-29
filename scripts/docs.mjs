// Regenerates or checks the docs blocks. Checks links, image references and the picture generator's outputs.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Marked } from '../vendor/marked/marked.js'
import { imagePaths } from '../design/marketing/make.mjs'
import { docParts, renderDocs } from './docs-parts.mjs'

const root = join(import.meta.dirname, '..')
const check = process.argv.includes('--check')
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

const pictures = [manifest.cover, ...manifest.screenshots]
const required = new Set(pictures.map(({ path }) => path))
const referenced = new Set(required)
const madePictures = new Set([...imagePaths, 'assets/icon.png', 'assets/icon-blue.png', 'assets/symbol.svg', 'assets/symbol-blue.svg'])
for (const { path, alt } of pictures) {
  if (!alt?.trim()) broken.push(`orca-plugin.json: ${path} needs alt text`)
  if (!existsSync(join(root, path))) broken.push(`orca-plugin.json: ${path} does not exist`)
}

// GitHub's heading anchors.
const slug = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
const markdown = new Marked()
function* htmlTags(html) {
  for (const [, name, attrs] of html.matchAll(/<!--[\s\S]*?-->|<([a-z][\w-]*)\b((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi)) {
    if (name) yield [name.toLowerCase(), Object.fromEntries([...attrs.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)]
      .map(([, key, double, single, bare]) => [key.toLowerCase(), double ?? single ?? bare ?? '']))]
  }
}
const candidates = (srcset = '') => [...srcset.matchAll(/[,\s]*(\S+)(?:(?<=,)|\s*[^,]*(?:,|$))/g)]
  .map(([, url]) => url.replace(/,+$/, ''))
const repo = RegExp.escape(new URL(manifest.repository).pathname)
const published = new RegExp(`^(?:raw\\.githubusercontent\\.com${repo}|github\\.com${repo}/(?:blob|raw))/.+?/(assets/.+)$`, 'i')
const decode = (url) => { try { return decodeURI(url) } catch { return url } }
const featurePages = readdirSync(join(root, 'docs/features')).filter((name) => name.endsWith('.md')).map((name) => `docs/features/${name}`)
const productDocs = ['README.md', ...featurePages]
for (const file of [...productDocs, 'AGENTS.md', 'docs/reference.md', 'docs/styleguide.md', 'docs/ux-review.md']) {
  const doc = read(file)
  const productDoc = productDocs.includes(file)
  const tokens = markdown.lexer(doc)
  const links = new Set(Object.values(tokens.links).map(({ href }) => href))
  markdown.walkTokens(tokens, (token) => {
    if (token.type === 'link' || token.type === 'image') links.add(token.href)
    if (productDoc && token.type === 'image' && !token.text.trim()) broken.push(`${file}: Markdown image needs alt text`)
    if (token.type !== 'html') return
    for (const [tag, { href, src, srcset, alt }] of htmlTags(token.raw)) {
      for (const link of [href, src, ...candidates(srcset)]) if (link) links.add(link)
      if (productDoc && tag === 'img' && !alt?.trim()) broken.push(`${file}: image needs alt text`)
    }
  })
  for (const link of links) {
    const url = URL.parse(link, `file:///${file}`)
    if (!url) { broken.push(`${file}: invalid link ${link}`); continue }
    const target = decode(url.protocol === 'file:' && !url.host ? url.pathname.slice(1) : published.exec(url.host + url.pathname)?.[1] ?? '')
    if (!target) continue
    referenced.add(target)
    if (productDoc && target.startsWith('assets/')) required.add(target)
    if (!existsSync(join(root, target))) broken.push(`${file}: ${link} does not exist`)
    else if (url.hash && /\.md$/i.test(target) && !markdown.lexer(read(target)).some((t) => t.type === 'heading' && slug(t.text) === decode(url.hash.slice(1)))) broken.push(`${file}: ${link}: no such heading`)
  }
  if (!productDoc) continue
  for (const [block] of doc.matchAll(/<picture>[\s\S]*?<\/picture>/g)) {
    const tags = [...htmlTags(block)]
    const source = (media, suffix) => tags.some(([name, attrs]) =>
      name === 'source' && attrs.media === media && candidates(attrs.srcset).some((url) => suffix.test(url)))
    const light = '(prefers-color-scheme: light)'
    const reduced = '(prefers-reduced-motion: reduce)'
    const versions = {
      'light source': source(light, /-light\./),
      'dark fallback img': tags.some(([name, { src }]) => name === 'img' && /-dark\./.test(src)),
      ...(block.includes('.webp') && {
        'still light source': source(`${reduced} and ${light}`, /-light\.png$/),
        'still dark source': source(reduced, /-dark\.png$/),
      }),
    }
    for (const [name, present] of Object.entries(versions)) if (!present) broken.push(`${file}: a picture has no ${name}: ${block}`)
  }
  for (const [, name] of doc.matchAll(/`(review_\w+)`/g)) if (!TOOLS.some((t) => t.name === name)) broken.push(`${file}: there is no MCP tool ${name}`)
}
for (const path of required) if (!madePictures.has(path)) broken.push(`${path} has no scene in design/marketing/make.mjs`)
for (const f of readdirSync(join(root, 'assets'), { recursive: true })) {
  const p = `assets/${f}`
  if (!statSync(join(root, p)).isDirectory() && p !== manifest.icon && !referenced.has(p)) broken.push(`${p} is used nowhere: delete it`)
}
if (check && stale.length) console.error(`${stale.join('\n')}\nRun: node scripts/docs.mjs   (then read the updated pages against your change and commit the result)`)
else for (const s of stale) console.log(`updated: ${s}`)
if (broken.length) console.error(`${broken.join('\n')}\nFix these by hand.`)
process.exitCode = broken.length || (check && stale.length) ? 1 : 0
