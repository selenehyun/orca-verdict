let fence
let htmlEnd
let checked = false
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
  const visible = line.replace(/<!--.*?(-->|$)|<pre\b[^>]*>.*?(<\/pre\s*>|$)/gi, (html, commentEnd, preEnd) => {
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
