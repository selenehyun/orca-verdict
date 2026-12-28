// Makes an HTML file of a commit into one page that needs nothing from outside: its styles, scripts, modules and pictures are put into it. The page is
// read with the browser's own parser, which runs and loads nothing; what each address means is the worker's to say (src/libraries.ts).
import type { NotLoaded, PageFile } from '../src/protocol'
import { BARRED, HEAD } from './page-guard'
import { type Compiled, runtime } from './page-modules'

/** An address the page asks for: the package it came from, or why it is not there. */
export type Asked = Omit<PageFile, 'data'> & { address: string }
export type Page = { html: string; asked: Asked[] }
/** `take`: asked with the length of a large answer before it comes; false: there is no room for it. `within`: the style sheet from outside that names
 *  the address. `site`: the person let what this one belongs to load from there. */
export type Read = {
  file(path: string, take: Take): Promise<PageFile>
  library(address: string, take: Take, how: { within?: string; site?: true }): Promise<PageFile>
  compile(at: string, text: string, jsx: boolean): Promise<Compiled>
}
export type Take = (size: number) => boolean
/** A file that is put in: where it is, and the sites the person let load for it. */
type Got = { at: URL; data: string; type?: string; sites: string[] }

/** Of one page: how many addresses are read, how many of them at once, how many the list of what is out has, how many characters of files
 *  (24 MiB) go into it, and how many one style sheet has, as each is searched. A file counts before it comes and each further time it is put in,
 *  with something for its work: style sheets that import each other twice, or one picture named a thousand times, end there. */
const MOST = { asked: 150, once: 6, rows: 300, chars: 32 * 1024 * 1024, sheet: 2 * 1024 * 1024 }
const EACH = 4096
/** Where the files of the commit are, for the addresses that name one: no real host. */
const COMMIT = 'https://commit.invalid/'
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf' }

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')
/** Also in templates, whose content is a document of its own. */
const all = <T extends Element = HTMLElement>(from: ParentNode, what: string): T[] =>
  [...from.querySelectorAll<T>(what), ...[...from.querySelectorAll('template')].flatMap((x) => all<T>(x.content, what))]
const URLS = /@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s"'();]+))\s*\)?([^;]*);?|url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s"'()]+))\s*\)|\/\*[^]*?(?:\*\/|$)/gi

/** `stop`: the page is closed, or its time is over. */
export async function buildPage(html: string, path: string, read: Read, stop: AbortSignal): Promise<Page> {
  const doc = parse(html)
  const here = COMMIT + path.split('/').map(encodeURIComponent).join('/')
  /** In the order of the page, whichever comes first. */
  const asked = new Map<string, Asked | undefined>()
  const reads = new Map<string, { file: Promise<PageFile | undefined>; used?: true }>()
  let chars = 0
  const take = (size: number) => chars + size + EACH <= MOST.chars && !!(chars += size + EACH)
  let free = MOST.once
  const line: (() => void)[] = []
  /** Waits for a place among those that are read at once. */
  async function inTurn(work: () => Promise<PageFile | undefined>) {
    if (free) free--
    else await new Promise<void>((go) => line.push(go))
    try {
      return await work()
    } finally {
      const next = line.shift()
      if (next) next()
      else free++
    }
  }
  function out(address: string, not: NotLoaded): undefined {
    address = address.slice(0, 300)
    if (asked.size < MOST.rows || asked.has(address)) asked.set(address, { address, not })
  }

  /** The file at `address`, named in a file at `base`, which came from `sites`; `within`: in that style sheet from outside. Undefined: it is not loaded, and `asked` says why. */
  function data(address: string, base: string, sites: string[] = [], within?: string): Promise<Got | undefined> | undefined {
    if (!address.trim() || /^\s*(?:#|(?:data|blob|about|javascript):)/i.test(address)) return
    if (!URL.canParse(address, base)) return out(address, 'address')
    const at = new URL(address, base)
    at.hash = ''
    const own = at.href.startsWith(COMMIT)
    if (own) at.search = ''
    const name = nameOf(at)
    const how = own ? {} : { ...(within ? { within } : {}), ...(sites.includes(at.host) ? { site: true as const } : {}) }
    const key = `${at.href} ${JSON.stringify(how)}`
    let one = reads.get(key)
    if (!one) {
      if (reads.size >= MOST.asked) return out(address, 'large')
      if (!asked.has(name)) asked.set(name, undefined)
      one = { file: inTurn(async () => {
        if (stop.aborted) return out(name, 'offline')
        let taken = false
        const once = (size: number) => (taken = take(size))
        const file = await (own ? read.file(name, once) : read.library(name, once, how))
        if (stop.aborted) return out(name, 'offline')
        if (file.data === undefined) return void asked.set(name, { ...file, address: name })
        return taken || take(file.data.length) ? file : out(name, 'large')
      }) }
      reads.set(key, one)
    }
    return one.file.then((file) => {
      if (!file) return
      const { data, at: moved, type, ...from } = file
      if (one.used && !take(data!.length)) return out(name, 'large')
      one.used = true
      if (from.name && !asked.get(name)?.not) asked.set(name, { ...from, address: name }) // what one of two lacks stays in the list
      return { at: moved ? new URL(moved) : at, data: data!, type, sites: from.name && !from.version ? from.name.split(', ') : [] }
    })
  }
  /** Whether a file is the one its element names by `integrity`, where it names one: the strongest kind counts, as in a browser. */
  async function right(el: HTMLElement, { at, data }: Got) {
    const named = [...(el.getAttribute('integrity') ?? '').matchAll(/(?:^|\s)sha(256|384|512)-([\w+/-]+={0,2})/g)].map((m) => [m[1]!, m[2]!.replaceAll('-', '+').replaceAll('_', '/')] as const)
    const best = named.map(([bits]) => bits).sort().at(-1)
    if (!best) return true
    const sum = new Uint8Array(await crypto.subtle.digest(`SHA-${best}`, await (await fetch(`data:;base64,${data}`)).arrayBuffer()))
    if (named.some(([bits, value]) => bits === best && value === btoa(String.fromCharCode(...sum)))) return true
    out(nameOf(at), 'integrity')
    return false
  }
  /** The browser's own decoder, off this thread: a library has millions of characters. */
  const text = async (base64: string) => (await fetch(`data:text/plain;charset=utf-8;base64,${base64}`)).text()
  async function inline(address: string, base: string, sites?: string[], within?: string): Promise<string> {
    const got = await data(address, base, sites, within)
    if (!got) return ''
    const type = TYPES[/\.(\w+)$/.exec(got.at.pathname)?.[1]?.toLowerCase() ?? ''] ?? (/^(?:image|font)\//.test(got.type ?? '') ? got.type : 'application/octet-stream')
    return `data:${type};base64,${got.data}`
  }
  /** `within`: the style sheets it is imported from. */
  async function css(source: string, base: string, sites?: string[], within: string[] = []): Promise<string> {
    if (source.length > MOST.sheet) return out(within.length ? nameOf(new URL(base)) : '<style>', 'large') ?? ''
    const outer = base.startsWith(COMMIT) ? undefined : base
    const parts = await Promise.all([...source.matchAll(URLS)].map(async (m) => {
      const from = m[1] ?? m[2] ?? m[3]
      const address = m[5] ?? m[6] ?? m[7]
      if (from !== undefined) {
        const got = await data(from, base, sites, outer)
        if (!got || within.includes(got.at.href)) return ''
        const sheet = await css(await text(got.data), got.at.href, got.sites, [...within, got.at.href])
        return m[4]!.trim() ? `@media ${m[4]!.trim()} {${sheet}}` : sheet
      }
      if (address === undefined || /^(?:data:|#)/i.test(address)) return m[0]
      return `url("${await inline(address, base, sites, outer)}")`
    }))
    let i = 0
    return source.replace(URLS, () => parts[i++]!)
  }

  const map: ImportMap = { imports: {}, scopes: {} }
  for (const el of all(doc, 'script[type="importmap" i]')) {
    readMap(map, el.textContent!, here)
    el.remove()
  }
  /** Each module once, by where it is, however it is named: its text for the page, and what each name it imports means. */
  const modules = new Map<string, string | undefined>()
  const table: Record<string, Record<string, string>> = {}
  async function module(at: string, source: string, sites: string[], jsx = false): Promise<void> {
    if (modules.has(at)) return
    modules.set(at, undefined)
    const own = nameOf(new URL(at))
    if (/\.json$/i.test(new URL(at).pathname)) return void modules.set(at, `System.register(${JSON.stringify(at)}, [], (give) => ({ setters: [], execute: () => give('default', JSON.parse(${JSON.stringify(source)})) }))`)
    const { code, names, running } = await read.compile(at, source, jsx).catch((): Compiled => ({ names: [] }))
    if (code === undefined) return out(own, stop.aborted ? 'offline' : 'syntax')
    if (!take(code.length)) return out(own, 'large')
    if (running) out(`${own}: import(…)`, 'running')
    modules.set(at, code)
    const means = table[at] = {} as Record<string, string>
    await Promise.all(names.map(async (name) => {
      const address = resolve(map, name, at.split('#')[0]!)
      if (address === undefined) return out(name, 'name')
      const got = await data(address, here, sites)
      if (!got) return
      means[name] = got.at.href
      await module(got.at.href, await text(got.data), got.sites)
    }))
  }

  for (const el of all(doc, 'iframe[src], object[data], embed[src], video[src], audio[src], video source[src], audio source[src]')) out(el.getAttribute('src') ?? el.getAttribute('data')!, 'kind')
  const sheets = all<HTMLLinkElement>(doc, 'link[rel~="stylesheet" i][href]').map(async (el) => {
    const got = await data(el.getAttribute('href')!, here)
    if (!got || !(await right(el, got))) return
    const style = doc.createElement('style')
    if (el.media) style.media = el.media
    style.textContent = safeStyle(await css(await text(got.data), got.at.href, got.sites, [got.at.href]))
    el.replaceWith(style)
  })
  const styles = all(doc, 'style').map(async (el) => { el.textContent = safeStyle(await css(el.textContent!, here)) })
  const inlines = all(doc, '[style*="url(" i]').map(async (el) => el.setAttribute('style', await css(el.getAttribute('style')!, here)))
  const images = all(doc, 'img, input[type="image" i], image, video[poster]').map(async (el) => {
    const name = ['src', 'href', 'xlink:href', 'poster'].find((x) => el.hasAttribute(x))
    const first = el.getAttribute('srcset')?.trim().split(/[\s,]/)[0]
    el.removeAttribute('srcset') // one size is enough
    const address = name ? el.getAttribute(name)! : first
    if (address && !/^\s*data:/i.test(address)) el.setAttribute(name ?? 'src', await inline(address, here))
  })
  /** Only a script with an address waits for the page. In it, it does so at its end. Orca's policy lets a frame run no other address, not even `data:`. */
  const late = new Set<HTMLScriptElement>()
  const inOrder = all<HTMLScriptElement>(doc, 'script')
  const scripts = inOrder.map(async (el, i) => {
    const src = el.getAttribute('src')
    const jsx = /^text\/(?:babel|jsx)$/i.test(el.type.trim()) && el.dataset.type === 'module'
    const isModule = jsx || /^module$/i.test(el.type.trim())
    if (src === null && !isModule) return
    if (/^\s*data:/i.test(src ?? '')) out(src!, 'address')
    const got = src === null ? { at: new URL(`${here}#${i}`), data: '', sites: [] } : el.noModule ? undefined : await data(src, here)
    if (!got || (src !== null && !(await right(el, got)))) return el.remove()
    if (isModule || el.defer || el.async) late.add(el)
    const code = src === null ? el.textContent! : await text(got.data)
    for (const name of ['src', 'integrity', 'crossorigin', 'defer', 'async', ...(isModule ? ['type'] : [])]) el.removeAttribute(name)
    if (!isModule) return void (el.textContent = safeScript(code))
    await module(got.at.href, code, got.sites, jsx)
    el.textContent = `window[Symbol.for('verdict')].start(${safeScript(JSON.stringify(got.at.href))})`
  })
  await Promise.all([...sheets, ...styles, ...inlines, ...images, ...scripts])
  const add = (code: string) => {
    const el = doc.createElement('script')
    el.textContent = safeScript(code)
    doc.body.append(el)
  }
  if (modules.size) add(`{ const __name = (f) => f; window[Symbol.for('verdict')] = (${runtime})(${JSON.stringify(table)}) }`)
  // One script each, so one that the browser can't read takes no other with it.
  for (const [at, code] of modules) if (code !== undefined) add(`{ const System = window[Symbol.for('verdict')]\n${code}\n}\n//# sourceURL=${at.replace(/\s/g, '')}`)
  doc.body.append(...inOrder.filter((x) => late.has(x)))

  // Written out and read again, some HTML becomes other elements than it was: what may not be there is looked for until none is.
  const gone = `${BARRED}, noscript, base, picture > source, meta[http-equiv]`
  let now = doc
  for (let i = 0; i < 5; i++) {
    for (const el of all(now, gone)) el.remove()
    const made = `<!doctype html>${HEAD}${now.documentElement.outerHTML}`
    now = parse(made)
    const [own, ...rest] = all(now, 'meta[http-equiv]') // Verdict's two are the first
    if (own && rest.length === 1 && !all(now, gone.replace(', meta[http-equiv]', '')).length) return { html: made, asked: [...asked.values()].filter((x) => x !== undefined) }
    for (const el of all(now, 'meta[http-equiv]')) el.remove()
    now.querySelector('script')?.remove() // `guard`: the next round has its own
  }
  throw new Error('the page does not settle')
}
const safeStyle = (css: string) => css.replace(/<(?=\/style)/gi, '<\\')
const safeScript = (code: string) => code.replace(/<(?=\/script)/gi, '<\\').replaceAll('<!--', '<\\!--')

type Names = Record<string, string>
type ImportMap = { imports: Names; scopes: Record<string, Names> }
const isAddress = (name: string) => /^(?:\.{0,2}\/|[a-z][a-z\d+.-]*:)/i.test(name)
/** Adds an import map of the page, its addresses made whole. One that is no JSON says nothing. */
function readMap(map: ImportMap, text: string, here: string) {
  const whole = (names: unknown): Names => Object.fromEntries(Object.entries(names ?? {}).flatMap(([name, to]) => typeof to === 'string' && isAddress(to) && URL.canParse(to, here)
    ? [[isAddress(name) && URL.canParse(name, here) ? new URL(name, here).href : name, new URL(to, here).href]] : []))
  try {
    const said = JSON.parse(text) as { imports?: unknown; scopes?: Record<string, unknown> } | null
    map.imports = { ...whole(said?.imports), ...map.imports }
    for (const [scope, names] of Object.entries(said?.scopes ?? {})) if (URL.canParse(scope, here)) map.scopes[new URL(scope, here).href] ??= whole(names)
  } catch (e) {
    console.warn('import map not read', e)
  }
}
/** The address a name in a module at `base` means, as a browser finds it. */
function resolve({ imports, scopes }: ImportMap, name: string, base: string): string | undefined {
  const address = isAddress(name) && URL.canParse(name, base) ? new URL(name, base).href : undefined
  const key = address ?? name
  const longest = (a: string, b: string) => b.length - a.length
  const within = Object.keys(scopes).filter((x) => x === base || (x.endsWith('/') && base.startsWith(x))).sort(longest)
  for (const names of [...within.map((x) => scopes[x]!), imports]) {
    if (Object.hasOwn(names, key)) return names[key]
    const start = Object.keys(names).filter((x) => x.endsWith('/') && key.startsWith(x)).sort(longest)[0]
    if (start && names[start]!.endsWith('/')) return new URL(key.slice(start.length), names[start]).href
  }
  return address
}
/** A file of the commit by its path, any other by its address. */
const nameOf = (at: URL) => at.href.startsWith(COMMIT) ? decode(at.pathname.slice(1)) : at.href
function decode(path: string) {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
