// Fails on a look or a control the style guide does not have, only where the branch adds it: node scripts/style-policy.mjs [base] [head]
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/** The steps of docs/styleguide.md: scripts/docs.mjs writes its table from this list. */
export const STEPS = {
  Text: [
    ['10px', '', 'Key chips inside a button or row'],
    ['11px', '--chip-font', 'Captions, hints, chips'],
    ['12px', '--ctl-font', 'Buttons, labels, times, secondary lines, inline code'],
    ['13px', '', 'Everything people read: comments, answers, cards, text fields'],
    ['15px', '', 'The title of a finding or a dialog']
  ],
  Radius: [
    ['4px', '', 'Small things inside a box: key chips, inline code'],
    ['6px', '', 'Boxes and rows'],
    ['10px', '', 'Cards that float over the page'],
    ['', '--btn-radius', 'Buttons, text fields, popovers and the rows of a menu or of the left list'],
    ['', '--ctl-radius', 'Tabs and links'],
    ['', '--orca-radius', 'Code blocks and tables'],
    ['', '--chip-radius', 'Chips'],
    ['50%', '', 'Dots and avatars']
  ]
}
// shortcut: reads line by line, so a value on another line than its property is not seen; parse the CSS once it is wrapped.
const GUIDE = 'docs/styleguide.md'
const UNITS = '(?:px|r?em|pt|ch|ex|%|v[wh]|cq\\w+)'
const NAMED = new RegExp(`(?<![\\w.$-])(?:${'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgr[ae]y darkgreen darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategr[ae]y darkturquoise darkviolet deeppink deepskyblue dimgr[ae]y dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gr[ae]y green greenyellow honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgr[ae]y lightgreen lightpink lightsalmon lightseagreen lightskyblue lightslategr[ae]y lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategr[ae]y snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.replaceAll(' ', '|')})(?![\\w(-])`, 'gi')
const HEX = /(?<![\w&])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/gi
const FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?!\s*var\()[^)]*\)?/gi
const COLOUR_PROPERTY = /^(?:(?:[\w-]+-)?color|background(?:-image)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|outline|fill|stroke|(?:box|text)-shadow|filter|text-decoration|column-rule)$/
const RADIUS_PROPERTY = /^border-(?:[\w-]+-)?radius$/

// What a button may be: a look of the guide's Parts, or a row of a list or menu.
const BUTTONS = new Set('btn icon-btn link seg tab more fold-toggle row ac-row agent-picker-row fname'.split(' '))
const CONTROL = /<(?:button|Btn|BusyBtn|KeyButton|select|input|summary|div|span)\b|(?<![\w.])(?:h|btn|button|busyBtn)\((?!\))/g
const ICON = /([>'"`])\s*([×≡↻‹›▾▸▴])\s*(?=['"`<])/g

/** The own words of the tag or call that starts here: of `<button …>` up to its end, of `btn(label, { … })` without what is nested. */
function ownTag(text) {
  const jsx = text[0] === '<'
  let own = ''
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const string = /^(["'`])(?:\\.|(?!\1).)*\1/.exec(text.slice(i))?.[0]
    if (string) {
      if (jsx || depth <= 2) own += string
      i += string.length - 1
      continue
    }
    if (jsx && !depth && c === '>') break
    if ('({['.includes(c)) depth++
    if (jsx || depth <= 2) own += c
    if (')}]'.includes(c) && --depth <= 0 && !jsx) break
  }
  return own
}
/** The controls a line makes that are not the guide's. */
function ownControls(line) {
  const out = [...line.matchAll(ICON)].map(([, , icon]) => [`icon ${icon}`, `${icon} is an icon written as text. Use an inline SVG.`, 'icons'])
  for (const { index, 0: start } of line.matchAll(CONTROL)) {
    const tag = ownTag(line.slice(index))
    const name = start[0] === '<' ? start.slice(1) : start === 'h(' ? /^h\(\s*['"](\w+)/.exec(tag)?.[1] : 'button'
    const native = name === 'select' ? 'select' : name === 'input' && /\btype['"]?\s*[=:]\s*\{?['"]range/.test(tag) ? 'range' : /\brole['"]?\s*[=:]\s*\{?['"]separator/.test(tag) ? 'separator' : ''
    const classes = /\bclass(?:Name)?['"]?\s*[=:]\s*\{?[^"'`{},]*["'`]([^"'`]*)/.exec(tag)?.[1].trim().split(/\s+|\$\{/)
    if (native === 'select' && classes?.includes('gh-pick')) continue
    if (native) out.push([`control ${native}`, `A ${native} of its own does not look like Orca's. Use a part of the guide.`, 'parts'])
    else if (/^(?:button|Btn|BusyBtn|KeyButton|summary)$/.test(name) && classes?.[0] && !classes.some((x) => BUTTONS.has(x))) out.push([`control .${classes[0]}`, `.${classes[0]} is a button of its own. Use .btn, .icon-btn or .link.`, 'buttons'])
  }
  return out
}

/** The step a value should have been: its neighbours on the list, with their variables. */
function near(list, value) {
  if (!/(?:px|r?em)$/.test(value)) return `one of its steps, such as ${list[2][0]}`
  const steps = list.filter(([size]) => size.endsWith('px'))
  const px = parseFloat(value) * (/r?em$/.test(value) ? 13 : 1)
  const below = steps.filter(([size]) => parseFloat(size) <= px).at(-1)
  const above = steps.find(([size]) => parseFloat(size) >= px)
  return [...new Set([below, above].filter(Boolean))].map(([size, name]) => name ? `var(${name}) (${size})` : size).join(' or ')
}
function sizes(value, list) {
  const allowed = new Set(['0', '0px', ...list.map(([size]) => size)])
  // The person's own code size has no step, nor has what follows it.
  const bare = value.replace(/calc\(var\(--code-size\) [-+] [\d.]+px\)|var\([^)]*\)/g, ' ')
  const number = /^\s*([\d.]+)[\s,)]*$/.exec(bare) // React: fontSize: 13
  const found = number ? [`${number[1]}px`] : bare.match(new RegExp(`(?<![\\w.-])[\\d.]+${UNITS}`, 'g')) ?? []
  return found.filter((size) => !allowed.has(size))
}

/** Everything in a file that the guide does not have: `key` names it without its place, so that a moved one is known again. */
export function findings(text) {
  const out = []
  const lines = text.split('\n')
  // Comments become spaces, so that every line keeps its number.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n')
  let selector = ''
  code.forEach((full, i) => {
    const line = full.replace(/(^|\s)\/\/.*$/, '')
    if (/^\S/.test(line)) selector = line
    const why = (mark) => new RegExp(`(?:/\\*|//)\\s*${mark}:(.*?)(?:\\*/|$)`).exec(lines[i])?.[1].trim()
    const mark = (mark, reason) => (key, say, section) => {
      if (!out.some((x) => x.line === i + 1 && x.key === key)) out.push({ line: i + 1, key, mark, say: `${say} See ${GUIDE}#${section}.${reason === '' ? ` "${mark}:" needs a reason after it.` : ''}` })
    }
    const own = why('own-control')
    if (!own) for (const x of ownControls(line)) mark('own-control', own)(...x)
    const reason = why('style-ok')
    if (reason) return
    const add = mark('style-ok', reason)
    const colour = (name, value) => /^#(?:0{4}|0{8})$/.test(value) || add(`colour ${value.toLowerCase()}`, `${value} is a raw colour. ${/shadow/.test(name) ? 'Use var(--shadow).' : 'Use a variable, or a color-mix() of one.'}`, /shadow/.test(name) ? 'elevation' : 'colour')
    const inline = /\bstyle\s*[:=]\s*[`'"{]/.exec(line)?.index ?? Infinity
    const declarations = [
      ...[...line.matchAll(/(?<![\w$-])(--[\w-]+|[A-Za-z][\w-]*)['"]?\s*:\s*/g)].map((m) => ({ name: m[1], value: line.slice(m.index + m[0].length), inline: m.index > inline })),
      ...[...line.matchAll(/\.style\.(?:setProperty\(\s*['"`]([\w-]+)['"`]\s*,|(\w+)\s*=(?!=))\s*/g)].map((m) => ({ name: m[1] ?? m[2], value: line.slice(m.index + m[0].length), inline: true }))
    ]
    for (const d of declarations) {
      const name = d.name.startsWith('--') ? d.name : d.name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
      // Up to the next declaration or property; `color: Kind = 'purple'` is a type.
      const value = d.value.split(/[;{}]|,\s*['"]?[\w-]+['"]?\s*:|\s=\s/)[0]
      const isColour = COLOUR_PROPERTY.test(name)
      const isRadius = RADIUS_PROPERTY.test(name)
      if (d.inline && !/^(?:''|"")/.test(value) && (isColour || isRadius || name === 'font-size' || name === 'font')) add(`inline ${name}`, `An inline style sets ${name}. Put it in a class in editor/style.ts.`, isColour ? 'colour' : 'steps')
      if (isColour || (name.startsWith('--') && !/^(?::root|html\.dark)\s*\{/.test(selector)))
        for (const raw of [HEX, FUNCTION, NAMED]) for (const [found] of value.replace(/url\((?:'[^']*'|"[^"]*"|[^)]*)\)/g, ' ').matchAll(raw)) colour(name, found)
      if (name === 'font-size' || name === 'font')
        for (const size of sizes(name === 'font' ? `${value.split('/')[0]} ;` : value, STEPS.Text)) add(`text ${size}`, `${size} is not a text size here. Use ${near(STEPS.Text, size)}.`, 'steps')
      if (isRadius) {
        // The corner inside a rounded edge is that edge's radius less the gap.
        const outer = value.replace(/calc\(var\(--[\w-]*radius\) - \d+px\)/g, ' ')
        for (const size of outer.match(/calc\([^;]*\)/) ?? sizes(outer, STEPS.Radius))
          add(`radius ${size}`, `${size} is not a radius here. Use ${parseFloat(size) > 10 ? 'var(--chip-radius), or 10px' : near(STEPS.Radius, size) || '10px'}.`, 'steps')
      }
    }
    // A colour as a whole string, as Monaco's theme takes it. '#123' alone is a pull request.
    for (const [, found] of line.matchAll(/['"`](#[\da-f]{3,8})['"`]/gi)) if (!/^#\d{3,4}$/.test(found) && found.search(HEX) === 0) colour('', found)
  })
  return out
}

/** What `head` has and `base` does not. What a removed line had counts as moved, not new, once for each time. */
export function added(base, head, cwd = process.cwd()) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const files = []
  for (const line of git('diff', '--unified=0', '--no-color', '--no-ext-diff', '--find-renames', '--src-prefix=a/', '--dst-prefix=b/', base, head, '--', 'editor/').split('\n')) {
    const path = /^(---|\+\+\+) (?:[ab]\/(.+?)|\/dev\/null)\t?$/.exec(line)
    if (path?.[1] === '---') files.push({ was: path[2], old: new Set(), now: undefined, new: new Set() })
    else if (path && files.length) files.at(-1).now = path[2]
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (!hunk) continue
    const [, a, an = 1, b, bn = 1] = hunk.map((x) => x === undefined ? x : Number(x))
    for (let i = 0; i < an; i++) files.at(-1).old.add(a + i)
    for (let i = 0; i < bn; i++) files.at(-1).new.add(b + i)
  }
  const at = (rev, path, lines) => !path || !/\.(?:tsx?|css|html)$/.test(path) || /\.(?:test|check)\.tsx?$/.test(path) || !lines.size ? []
    : findings(git('show', `${rev}:${path}`)).filter((x) => lines.has(x.line)).map((x) => ({ ...x, path }))
  const gone = files.flatMap((f) => at(base, f.was, f.old)).map((x) => x.key)
  return files.flatMap((f) => at(head, f.now, f.new)).filter((x) => {
    const i = gone.indexOf(x.key)
    if (i >= 0) gone.splice(i, 1)
    return i < 0
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base = 'origin/main', head = 'HEAD'] = process.argv.slice(2)
  // With origin/main too: a pull request's base can be older than the main it merged.
  let from
  try {
    from = execFileSync('git', ['merge-base', head, base, 'origin/main'], { encoding: 'utf8', stdio: 'pipe' }).trim()
  } catch (error) {
    console.error(`Style check: cannot tell what this branch adds (${error.stderr.trim().split('\n')[0] || 'no commit in common with origin/main'}). Fetch origin/main with its history.`)
    process.exit(1)
  }
  const all = added(from, head)
  for (const x of all) console.error(`${x.path}:${x.line}: ${x.say}`)
  if (all.length) {
    for (const mark of new Set(all.map((x) => x.mark))) console.error(`If it has to stay, say why on the line${mark === 'own-control' ? ' (in JSX, inside the tag)' : ''}: /* ${mark}: <reason> */`)
    process.exitCode = 1
  }
}
