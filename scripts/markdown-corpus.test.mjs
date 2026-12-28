import assert from 'node:assert/strict'
import test from 'node:test'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { MarkdownPreviewLimit, parseMarkdown } from '../src/markdown.ts'
import { diffMarkdownBlocks } from '../src/markdown-diff.ts'

const limit = 200_000
const fill = (section) => section.repeat(Math.floor(limit / Buffer.byteLength(section)))
function quotes(label, depth, insert) {
  let text = `Keep the ${label} label.`
  for (let i = 1; i <= depth; i++) {
    if (insert) text = `Read ${label} instruction ${i}.\n\n${text}`
    text = text.split('\n').map(line => `> ${line}`).join('\n')
  }
  return text
}
const pairs = {
  'short paragraphs': (v) => fill(`${v}\n\n`),
  'nested insertions': (v) => quotes(v, 20, v === 'final'),
  'nested quotes': (v) => fill(quotes(v, 22, true) + '\n\n'),
  'deep list': (v) => fill(Array.from({ length: 22 }, (_, i) => `${'  '.repeat(i)}- ${v} item ${i}`).join('\n') + '\n\n'),
  'wide table': (v) => fill(`| Item | Weight | Area |\n| --- | --- | --- |\n| ${v} label | 3 kg | Shelf 4 |\n| ${v} box | 4 kg | Shelf 5 |\n\n`),
  'shorter rich document': (v) => (`## ${v} labels\n\n**Print** the ${v} [label](./${v}.md) in ` + '`Code`.\n\n' + `- Keep a ${v} copy.\n\n`).repeat(800),
  'emphasis and links': (v) => fill(`Label **${v}** *today* [guide](./${v}.md) and ` + '`print`' + '.\n\n'),
  'long paragraph': (v) => fill(`Return the ${v} shipping label to the desk. `),
  'long wrapped line': (v) => `The ${v} label${' '.repeat(150_000)}\nwas printed.\n`,
  'HTML and Markdown': (v) => fill(`<details>\n<summary>${v}</summary>\n\n- Read <kbd>${v}</kbd>\n- Use ![label](./${v}.png)\n\n</details>\n\n`),
  'mixed manual': (v) => fill(`## ${v} labels\n\n> Keep a ${v} label.\n\n- [ ] Read **${v}** [instructions](./note.md)\n  - Check the printer.\n\n| Label |\n| --- |\n| ${v} |\n\n<img src="./${v}.png" alt="Label">\n\n`),
}

function measure(name) {
  const [before, after] = ['draft', 'final'].map(pairs[name])
  const start = performance.now()
  let blocks = 0, capped = false
  try {
    const a = parseMarkdown(before, true), b = parseMarkdown(after, true)
    if (parentPort) parentPort.postMessage({ parsed: Math.round(performance.now() - start) })
    for (const _ of diffMarkdownBlocks(a, b)) blocks++
  } catch (error) {
    if (!(error instanceof MarkdownPreviewLimit)) throw error
    capped = true
  }
  return { ms: Math.round(performance.now() - start), bytes: Math.max(Buffer.byteLength(before), Buffer.byteLength(after)), blocks, capped }
}

if (!isMainThread) parentPort.postMessage(measure(workerData))
else for (const name of Object.keys(pairs)) test(name, async () => {
  const worker = new Worker(new URL(import.meta.url), { workerData: name })
  let timer, parsed
  try {
    const result = await new Promise((resolve, reject) => {
      worker.on('message', message => {
        if ('parsed' in message) parsed = message.parsed
        else resolve(message)
      })
      worker.once('error', reject)
      timer = setTimeout(() => reject(new Error(`Document comparison exceeded 30 s: ${name} (parse: ${parsed ?? 'unfinished'} ms)`)), 30_000)
    })
    assert.ok(result.bytes <= limit)
    assert.ok(result.capped || result.blocks > 0)
    console.log(name, result)
  } finally {
    clearTimeout(timer)
    await worker.terminate()
  }
})
