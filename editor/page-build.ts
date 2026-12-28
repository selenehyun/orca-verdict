// Makes an HTML file of a commit into one page that needs nothing from outside: its styles, scripts and pictures are put into it. The page is
// read with the browser's own parser, which runs and loads nothing; what each address means is the worker's to say (src/libraries.ts).
import type { NotLoaded, PageFile } from '../src/protocol'
import { BARRED, HEAD } from './page-guard'

/** An address the page asks for: the package it came from, or why it is not there. */
export type Asked = Omit<PageFile, 'data'> & { address: string }
export type Page = { html: string; asked: Asked[] }
/** `room`: the most characters it may have. `take`: asked with the length of a large answer before it comes; undefined: there is no room for it.
 *  `within`: the file from outside that names the address, and the version of its package that was read. */
export type Read = { file(path: string, room: number, take: Take): Promise<PageFile>; library(address: string, room: number, take: Take, within?: { address: string; version: string }): Promise<PageFile> }
/** Gives what gives the room back, for an answer that then does not come. */
export type Take = (size: number) => (() => void) | undefined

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

/** `stop`: the page is closed, or its time is over. `shown`: the text the review itself has for the file, which may not be its commit's. */
export async function buildPage(path: string, read: Read, stop: AbortSignal, shown?: string): Promise<Page> {
  let chars = 0
  const take: Take = (size) => {
    if (chars + size + EACH > MOST.chars) return
    chars += size + EACH
    return () => void (chars -= size + EACH)
  }
  const html = shown === undefined ? await read.file(path, MOST.chars, take) : undefined
  if (html && html.data === undefined) throw new Error(`${path}: ${html.not}`)
  const doc = parse(shown ?? await text(html!.data!))
  const here = COMMIT + path.split('/').map(encodeURIComponent).join('/')
  /** Of each file of a package: the version it is from. */
  const versions = new Map<string, string>()
  /** In the order of the page, whichever comes first. */
  const asked = new Map<string, Asked | undefined>()
  const reads = new Map<string, { file: Promise<PageFile | undefined>; used?: true }>()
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

  /** The file at `address` in base64. Undefined: it is not loaded, and `asked` says why. */
  function data(address: string, base: string): { at: URL; got: Promise<string | undefined> } | undefined {
    if (!address.trim() || /^\s*(?:#|(?:data|blob|about|javascript):)/i.test(address)) return
    if (!URL.canParse(address, base)) return out(address, 'address')
    const at = new URL(address, base)
    at.hash = ''
    const own = at.href.startsWith(COMMIT)
    if (own && !base.startsWith(COMMIT)) return out(address, 'sheet')
    if (own || !base.startsWith(COMMIT)) at.search = '' // `icons.woff?v=4.7`: a package has the file without it
    const name = nameOf(at)
    const within = base.startsWith(COMMIT) ? undefined : { address: base, version: versions.get(base)! }
    const key = `${at.href} ${within?.address ?? ''}`
    let one = reads.get(key)
    if (!one) {
      if (reads.size >= MOST.asked) return out(address, 'large')
      if (!asked.has(name)) asked.set(name, undefined)
      one = { file: inTurn(async () => {
        if (stop.aborted) return out(name, 'offline')
        const room = MOST.chars - chars - EACH
        if (room <= 0) return out(name, 'large')
        const file = await (own ? read.file(name, room, take) : read.library(name, room, take, within))
        if (stop.aborted) return out(name, 'offline')
        if (file.data === undefined) return void asked.set(name, { ...file, address: name })
        return file
      }) }
      reads.set(key, one)
    }
    return { at, got: one.file.then((file) => {
      if (!file) return
      const { data, ...from } = file
      if (from.version) versions.set(at.href, from.version)
      if (one.used && !take(data!.length)) return out(name, 'large')
      one.used = true
      if (from.name && !asked.get(name)?.not) asked.set(name, { ...from, address: name }) // what one of two lacks stays in the list
      return data
    }) }
  }
  /** Whether a file is the one its element names by `integrity`, where it names one: the strongest kind counts, as in a browser. */
  async function right(el: HTMLElement, { at }: { at: URL }, base64: string) {
    const named = [...(el.getAttribute('integrity') ?? '').matchAll(/(?:^|\s)sha(256|384|512)-([\w+/-]+={0,2})/g)].map((m) => [m[1]!, m[2]!.replaceAll('-', '+').replaceAll('_', '/')] as const)
    const best = named.map(([bits]) => bits).sort().at(-1)
    if (!best) return true
    const sum = new Uint8Array(await crypto.subtle.digest(`SHA-${best}`, await (await fetch(`data:;base64,${base64}`)).arrayBuffer()))
    if (named.some(([bits, value]) => bits === best && value === btoa(String.fromCharCode(...sum)))) return true
    out(nameOf(at), 'integrity')
    return false
  }
  async function inline(address: string, base: string): Promise<string> {
    const file = data(address, base)
    const got = await file?.got
    return got === undefined ? '' : `data:${TYPES[/\.(\w+)$/.exec(file!.at.pathname)?.[1]?.toLowerCase() ?? ''] ?? 'application/octet-stream'};base64,${got}`
  }
  /** `within`: the style sheets it is imported from. */
  async function css(source: string, base: string, within: string[] = []): Promise<string> {
    if (source.length > MOST.sheet) return out(within.length ? nameOf(new URL(base)) : '<style>', 'large') ?? ''
    const parts = await Promise.all([...source.matchAll(URLS)].map(async (m) => {
      const from = m[1] ?? m[2] ?? m[3]
      const address = m[5] ?? m[6] ?? m[7]
      if (from !== undefined) {
        const file = data(from, base)
        const got = file && !within.includes(file.at.href) ? await file.got : undefined
        if (got === undefined) return ''
        const sheet = await css(await text(got), file!.at.href, [...within, file!.at.href])
        return m[4]!.trim() ? `@media ${m[4]!.trim()} {${sheet}}` : sheet
      }
      if (address === undefined || /^(?:data:|#)/i.test(address)) return m[0]
      return `url("${await inline(address, base)}")`
    }))
    let i = 0
    return source.replace(URLS, () => parts[i++]!)
  }

  for (const el of all(doc, 'iframe[src], object[data], embed[src], video[src], audio[src], video source[src], audio source[src]')) out(el.getAttribute('src') ?? el.getAttribute('data')!, 'kind')
  const sheets = all<HTMLLinkElement>(doc, 'link[rel~="stylesheet" i][href]').map(async (el) => {
    const file = data(el.getAttribute('href')!, here)
    const got = await file?.got
    if (got === undefined || !(await right(el, file!, got))) return
    const style = doc.createElement('style')
    if (el.media) style.media = el.media
    style.textContent = safeStyle(await css(await text(got), file!.at.href, [file!.at.href]))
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
  const scripts = inOrder.map(async (el) => {
    const src = el.getAttribute('src')
    if (/^module$/i.test(el.type.trim())) {
      out(src ?? '<script type="module">', 'module')
      return el.remove()
    }
    if (src === null) return
    if (/^\s*data:/i.test(src)) out(src, 'address')
    const file = el.noModule ? undefined : data(src, here)
    const got = await file?.got
    if (got === undefined || !(await right(el, file!, got))) return el.remove()
    if (el.defer || el.async) late.add(el)
    for (const name of ['src', 'integrity', 'crossorigin', 'defer', 'async']) el.removeAttribute(name)
    el.textContent = (await text(got)).replace(/<(?=\/script)/gi, '<\\').replaceAll('<!--', '<\\!--')
  })
  await Promise.all([...sheets, ...styles, ...inlines, ...images, ...scripts])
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
/** The browser's own decoder, off this thread: a library has millions of characters. */
const text = async (base64: string) => (await fetch(`data:text/plain;charset=utf-8;base64,${base64}`)).text()
const safeStyle = (css: string) => css.replace(/<(?=\/style)/gi, '<\\')
/** A file of the commit by its path, any other by its address. */
const nameOf = (at: URL) => at.href.startsWith(COMMIT) ? decode(at.pathname.slice(1)) : at.href
function decode(path: string) {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
