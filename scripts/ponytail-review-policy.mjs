// An escaped backtick, or a backtick run up to the next one as long: no comment starts in either.
const code = /\\[\\`]|(?<ticks>`+)(?<span>.*?[^`]\k<ticks>(?!`))?/
const hidden = /<!--.*?(?<commentEnd>-->|$)|<pre\b[^>]*>.*?(?<preEnd><\/pre\s*>|$)/
let fence
let htmlEnd
let checked = false
// Whether the rest of the paragraph may be no inline code: a backtick run is still open, or it is an HTML block.
let unsure = false
for (const line of (process.env.PR_BODY ?? '').split(/\r?\n/)) {
  if (htmlEnd) {
    if (htmlEnd.test(line)) htmlEnd = undefined
    continue
  }
  const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
  if (fence) {
    if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined
    continue
  }
  if (marker && (marker[1][0] === '~' || !marker[2].includes('`'))) {
    fence = marker[1]
    continue
  }
  if (!line.trim()) unsure = false
  else if (/^[^\w`]*<[/a-z]/i.test(line)) unsure = true
  const raw = unsure || /^[^\w`]*<!--/.test(line)
  const visible = line.replace(new RegExp(raw ? hidden.source : `${code.source}|${hidden.source}`, 'gi'), (html, ...rest) => {
    const { ticks, span, commentEnd, preEnd } = rest.at(-1)
    if (ticks && !span) unsure = true
    if (commentEnd === undefined && preEnd === undefined) return html
    if (commentEnd === '') htmlEnd = /-->/
    if (preEnd === '') htmlEnd = /<\/pre\s*>/i
    return ' '.repeat(html.length)
  })
  const box = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\][ \t]+.*(?<![\w-])ponytail-review(?![\w-])/.exec(visible)
  if (!box) continue
  checked = box[1] !== ' '
  if (!checked) break
}

if (!checked) {
  console.error('Run ponytail-review on the final PR diff, then tick the ponytail-review checklist item in the PR description.')
  process.exitCode = 1
}
