// The box must be the PR template's own line, at column 0. Such a line ends every paragraph and list item before it,
// so only a fence or an HTML block can hide it: inline code and a `<!--` within a paragraph never do.
let end // closes the fence, comment or element the lines are in
let html // an HTML block, up to a blank line: '' at the top level, else its list or quote marks
let checked = false
for (const line of (process.env.PR_BODY ?? '').split(/\r?\n/)) {
  if (end) {
    if (end.test(line)) end = undefined
    continue
  }
  if (!line.trim() || (html && /^[^\s>]/.test(line))) html = undefined
  html ??= /^([\s>*+\-\d.)]*)<[a-z/]/i.exec(line)?.[1].trim()
  const fence = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1]
  if (fence) {
    end = new RegExp(`^ {0,3}${fence}${fence[0]}*\\s*$`)
    continue
  }
  if (html !== undefined || /^[\s>*+\-\d.)]*<[!?]/.test(line)) {
    const open = /<(!--)(?!.*-->)|<(pre|script|style|textarea|select)\b(?!.*<\/\2)|<[a-z/!?][^>]*$/i.exec(line)
    if (open) end = open[1] ? /-->(?!.*<!--)/ : open[2] ? new RegExp(`</${open[2]}`, 'i') : />/
    continue
  }
  const box = /^- \[([ xX])\] Passed ponytail-review(?![\w-])/.exec(line)
  if (!box) continue
  checked = box[1] !== ' '
  if (!checked) break
}

if (!checked) {
  console.error('Run ponytail-review on the final PR diff, then tick the ponytail-review checklist item in the PR description.')
  process.exitCode = 1
}
