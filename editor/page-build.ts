// Makes an HTML file of a commit into one page that needs nothing from outside: its styles, scripts, modules and images are put into it. The page is
// read with the browser's own parser, which runs and loads nothing; what each address means is the worker's to say (src/libraries.ts).
import type { NotLoaded, PageFile } from '../src/protocol'
import { BARRED, HEAD } from './page-guard'
import { type Compiled, runtime } from './page-modules'

export const KINDS = ['image', 'style', 'font', 'script', 'module', 'video', 'sound'] as const
export type Kind = (typeof KINDS)[number]
/** An address the page asks for: the package it came from, or why it is not there. `why`: the error of a module that `failed`. */
export type Asked = Omit<PageFile, 'data' | 'via' | 'needs'> & { address: string; kinds?: Kind[]; why?: string }
export type Page = { html: string; asked: Asked[]; needs: Set<string> }
/** `room`: the most bytes it may have, as base64 like all that is sent. `take`: asked with the length of a large answer before it comes; undefined: there is no room for it.
 *  `within`: the file from outside that names the address, and the version of its package that was read. `sites`: the person let what the address
 *  belongs to load, from these; so may what the file it gives asks of its own `sites`. */
export type Read = {
  file(path: string, room: number, take: Take): Promise<PageFile>
  library(address: string, room: number, take: Take, how: { within?: { address: string; version?: string }; sites?: string[] }): Promise<PageFile & { sites: string[] }>
  compile(text: string): Promise<Compiled>
}
/** Gives what gives the room back, for an answer that then does not come. */
export type Take = (size: number) => (() => void) | undefined
type Came = PageFile & { sites?: string[] }
/** A file that is put in: where it is, how much of it `bytes` has already for this use, and the sites the person let load for it. */
type Got = { at: URL; data: string; counted: number; type?: string; sites: string[] }

/** Of one page: how many addresses are read, how many of them at once, how many the list of what is out has, how many bytes it has in the end
 *  (24 MiB of files), and how many one style sheet or module, as each is read through. A file counts before it comes and each further time it is put in,
 *  with something for its work (a module is put in once, however many import it): style sheets that import each other twice, or one image named a thousand times, end there. */
const MOST = { asked: 150, once: 6, rows: 300, bytes: 32 * 1024 * 1024, sheet: 2 * 1024 * 1024, module: 5 * 1024 * 1024 }
const EACH = 4096
/** Where the files of the commit are, for the addresses that name one: no real host. */
const COMMIT = 'https://commit.invalid/'
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac' }

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')
/** Also in templates, whose content is a document of its own. */
const all = <T extends Element = HTMLElement>(from: ParentNode, what: string): T[] =>
  [...from.querySelectorAll<T>(what), ...[...from.querySelectorAll('template')].flatMap((x) => all<T>(x.content, what))]
const URLS = /@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s"'();]+))\s*\)?([^;]*);?|url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s"'()]+))\s*\)|\/\*[^]*?(?:\*\/|$)/gi

/** `stop`: the page is closed, or its time is over. `shown`: the text the review itself has for the file, which may not be its commit's. */
export async function buildPage(path: string, read: Read, stop: AbortSignal, shown?: string): Promise<Page> {
  const linker = `{ const __name = (f) => f; window[Symbol.for('verdict')] = (${runtime})(() => arguments, () => typeof arguments) }`
  let bytes = sizeOf(linker) + sizeOf(shown ?? '')
  const take: Take = (size) => {
    if (bytes + size + EACH > MOST.bytes) return
    bytes += size + EACH
    return () => void (bytes -= size + EACH)
  }
  const html = shown === undefined ? await read.file(path, MOST.bytes - bytes, take) : undefined
  if (html && html.data === undefined) throw new Error(`${path}: ${html.not}`)
  const doc = parse(shown ?? await text(html!.data!))
  const here = COMMIT + path.split('/').map(encodeURIComponent).join('/')
  /** Of each file of a package, by where it is: the version it is from. */
  const versions = new Map<string, string>()
  /** In the order of the page, whichever comes first. */
  const asked = new Map<string, Asked | undefined>()
  const needs = new Set<string>()
  /** All it is used as. */
  const kinds = new Map<string, Set<Kind>>()
  const reads = new Map<string, { file: Promise<Came | undefined>; used?: true }>()
  let free = MOST.once
  const line: (() => void)[] = []
  /** Waits for a place among those that are read at once. */
  async function inTurn(work: () => Promise<Came | undefined>) {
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

  /** The file at `address`, named in a file at `base`, which came from `sites`. Undefined: it is not loaded, and `asked` says why. */
  function data(address: string, base: string, kind: Kind, sites: string[] = [], isModule = false, el?: HTMLElement): Promise<Got | undefined> | undefined {
    if (!address.trim() || /^\s*(?:#|(?:data|blob|about|javascript):)/i.test(address)) return
    if (!URL.canParse(address, base)) return out(address, 'address')
    const at = new URL(address, base)
    at.hash = ''
    const own = at.href.startsWith(COMMIT)
    if (own && !base.startsWith(COMMIT)) return out(address, 'sheet')
    const file = new URL(at)
    if (own || versions.has(base)) file.search = '' // `icons.woff?v=4.7`: the commit and a package have the file without it
    const name = nameOf(file)
    kinds.set(name, (kinds.get(name) ?? new Set()).add(kind))
    const how = own ? {} : { ...(base.startsWith(COMMIT) ? {} : { within: { address: base, version: versions.get(base) } }), ...(sites.includes(at.host) ? { sites } : {}) }
    const key = `${file.href} ${JSON.stringify(how)}`
    let one = reads.get(key)
    if (!one) {
      if (reads.size >= MOST.asked) return out(address, 'large')
      if (!asked.has(name)) asked.set(name, undefined)
      one = { file: inTurn(async () => {
        if (stop.aborted) return out(name, 'offline')
        const room = MOST.bytes - bytes - EACH
        if (room <= 0) return out(name, 'large')
        const file = await (own ? read.file(name, room, take) : read.library(name, room, take, how))
        if (stop.aborted) return out(name, 'offline')
        // Sent on to a site that waits for the person: the row is that site's.
        if (file.at && file.not && !asked.get(name)) asked.delete(name)
        if (file.at) kinds.set(file.at, kinds.get(name)!)
        if (file.data === undefined) return void asked.set(file.at ?? name, { ...file, address: file.at ?? name })
        return file
      }) }
      reads.set(key, one)
    }
    return one.file.then(async (file) => {
      if (!file) return
      const { data, at: moved, type, sites = [], via: _, needs: permissions, ...from } = file
      const there = moved ? new URL(moved) : at
      if (from.version) versions.set(there.href, from.version)
      const counted = one.used ? 0 : data!.length
      if (!counted && !isModule && !take(data!.length)) return out(name, 'large')
      one.used = true
      if (from.name && !asked.get(name)?.not) asked.set(name, { ...from, address: name }) // what one of two lacks stays in the list
      const got = { at: there, data: data!, counted, type, sites }
      if (el?.hasAttribute('integrity') && !(await right(el, got))) return
      for (const name of permissions ?? []) needs.add(name)
      return got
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
  async function inline(address: string, base: string, kind: Kind, sites?: string[]): Promise<string> {
    const got = await data(address, base, kind, sites)
    if (!got) return ''
    const type = TYPES[/\.(\w+)$/.exec(got.at.pathname)?.[1]?.toLowerCase() ?? ''] ?? (/^(?:image|font|video|audio)\//.test(got.type ?? '') ? got.type : 'application/octet-stream')
    return `data:${type};base64,${got.data}`
  }
  /** `within`: the style sheets it is imported from. */
  async function css(source: string, base: string, sites?: string[], within: string[] = []): Promise<string> {
    if (sizeOf(source) > MOST.sheet) return out(within.length ? nameOf(new URL(base)) : '<style>', 'large') ?? ''
    const fonts = [...source.matchAll(/@font-face\s*\{[^}]*/gi)].map((m) => [m.index, m.index + m[0].length] as const)
    const parts = await Promise.all([...source.matchAll(URLS)].map(async (m) => {
      const from = m[1] ?? m[2] ?? m[3]
      const address = m[5] ?? m[6] ?? m[7]
      if (from !== undefined) {
        const got = await data(from, base, 'style', sites)
        if (!got || within.includes(got.at.href)) return ''
        const sheet = await css(await text(got.data), got.at.href, got.sites, [...within, got.at.href])
        return m[4]!.trim() ? `@media ${m[4]!.trim()} {${sheet}}` : sheet
      }
      if (address === undefined || /^(?:data:|#)/i.test(address)) return m[0]
      return `url("${await inline(address, base, fonts.some(([from, to]) => m.index > from && m.index < to) ? 'font' : 'image', sites)}")`
    }))
    let i = 0
    return source.replace(URLS, () => parts[i++]!)
  }

  const inOrder = all<HTMLScriptElement>(doc, 'script')
  const map: ImportMap = { imports: {}, scopes: {} }
  for (const el of all(doc, 'script[type="importmap" i]')) {
    if (doc.contains(el)) readMap(map, el.textContent!, here) // one in a template says nothing
    el.remove()
  }
  /** The script of each module that is in the page, by its type and where it is, also by what stands after `#`: that makes two of one file. */
  const modules = new Map<string, string | undefined>()
  /** `size`: its bytes; `counted`: those that `bytes` has already. */
  async function module(id: string, url: string, name: string, given: () => string | Promise<string>, { size, counted, sites }: { size: number; counted: number; sites: string[] }): Promise<void> {
    if (modules.has(id)) return
    modules.set(id, undefined)
    if (size > MOST.module) return out(name, 'large')
    const source = await given()
    const made = await (id.startsWith('json ') ? ofJson(source) : read.compile(source).catch(() => undefined))
    if (!made) return out(name, 'offline')
    const { code, names, running, ...says } = made
    if (code === undefined) return out(name, 'syntax')
    if (running) out(`${name}: import(…)`, 'running')
    const means: Record<string, string> = {}
    await Promise.all(names.map(async (key) => {
      const [type, of] = [key.slice(0, key.indexOf(' ')), key.slice(key.indexOf(' ') + 1)]
      const address = resolve(map, of, url)
      if (address === undefined) return out(of, 'name')
      const got = await data(address, here, 'module', sites, true)
      if (!got) return
      if (type === 'js' && (got.type ? /\bjson$/.test(got.type) : /\.json$/i.test(got.at.pathname))) return out(nameOf(got.at), 'json')
      await fromFile(means[key] = idOf(type, got, address), got, address)
    }))
    const script = safeScript(`window[Symbol.for('verdict')].register(${JSON.stringify(id)}, ${JSON.stringify({ ...says, url, means })}, ${code})\n//# sourceURL=${url.replace(/\s/g, '')}`)
    if (!take(sizeOf(script) - counted)) return out(name, 'large')
    modules.set(id, script)
  }
  const whereIs = ({ at }: Got, address: string) => at.href + new URL(address, here).hash
  const idOf = (type: string, got: Got, address: string) => `${type} ${whereIs(got, address)}`
  const fromFile = async (id: string, got: Got, address: string) => modules.has(id) ? undefined
    : module(id, whereIs(got, address), nameOf(got.at), () => text(got.data), { size: atob(got.data.slice(-4)).length + (got.data.length / 4 - 1) * 3, counted: got.counted, sites: got.sites })

  for (const el of all(doc, 'iframe[src], object[data], embed[src]')) out(el.getAttribute('src') ?? el.getAttribute('data')!, 'kind')
  const sheets = all<HTMLLinkElement>(doc, 'link[rel~="stylesheet" i][href]').map(async (el) => {
    const got = await data(el.getAttribute('href')!, here, 'style', [], false, el)
    if (!got) return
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
    if (address && !/^\s*data:/i.test(address)) el.setAttribute(name ?? 'src', await inline(address, here, 'image'))
  })
  const plays = all(doc, 'video, audio').map(async (el) => {
    const { localName } = el
    // Without an address of its own, the first file that this browser plays is enough.
    const files = [...el.querySelectorAll('source')], can = document.createElement(localName as 'video')
    const from = el.hasAttribute('src') ? el : files.find((x) => x.hasAttribute('src') && (!x.type || can.canPlayType(x.type)))
    for (const x of files) if (x !== from) x.remove()
    const address = from?.getAttribute('src')
    if (address && !/^\s*data:/i.test(address)) from!.setAttribute('src', await inline(address, here, localName === 'video' ? 'video' : 'sound'))
  })
  /** Only a script with an address waits for the page. In it, it does so at its end. Orca's policy lets a frame run no other address, not even `data:`. */
  const late = new Set<HTMLScriptElement>()
  const scripts = inOrder.map(async (el, i) => {
    const src = el.getAttribute('src')
    const isModule = /^module$/i.test(el.type.trim())
    if (src === null && !isModule) return
    if (/^\s*data:/i.test(src ?? '')) out(src!, 'address')
    const got = src === null || el.noModule ? undefined : await data(src, here, isModule ? 'module' : 'script', [], isModule, el)
    if (src !== null && !got) return el.remove()
    if (doc.contains(el) && (isModule || el.defer || el.async)) late.add(el) // one in a template runs where the page puts it
    for (const name of ['src', 'integrity', 'crossorigin', 'defer', 'async', ...(isModule ? ['type'] : [])]) el.removeAttribute(name)
    if (!isModule) return void (el.textContent = safeScript(await text(got!.data)))
    const id = got ? idOf('js', got, src!) : `page ${i}`, name = got ? nameOf(got.at) : `${path}: <script> ${i + 1}`
    if (got) await fromFile(id, got, src!)
    else await module(id, here, name, () => el.textContent!, { size: sizeOf(el.textContent!), counted: sizeOf(el.textContent!), sites: [] })
    el.textContent = safeScript(`window[Symbol.for('verdict')].start(${JSON.stringify(id)}, ${JSON.stringify(name)})`)
  })
  await Promise.all([...sheets, ...styles, ...inlines, ...images, ...plays, ...scripts])
  const add = (code: string) => {
    const el = doc.createElement('script')
    el.textContent = code
    doc.body.append(el)
  }
  if (modules.size) add(safeScript(linker))
  // One script each, so one that the browser can't read takes no other with it.
  for (const script of modules.values()) if (script !== undefined) add(script)
  doc.body.append(...inOrder.filter((x) => late.has(x)))

  // Written out and read again, some HTML becomes other elements than it was: what may not be there is looked for until none is.
  const gone = `${BARRED}, noscript, base, picture > source, meta[http-equiv]`
  let now = doc
  for (let i = 0; i < 5; i++) {
    for (const el of all(now, gone)) el.remove()
    const made = `<!doctype html>${HEAD}${now.documentElement.outerHTML}`
    if (sizeOf(made) > MOST.bytes) throw new Error('the page is too large')
    now = parse(made)
    const [own, ...rest] = all(now, 'meta[http-equiv]') // Verdict's two are the first
    if (own && rest.length === 1 && !all(now, gone.replace(', meta[http-equiv]', '')).length) return { html: made, needs, asked: [...asked.values()].filter((x) => x !== undefined).map((x) => ({ ...x, kinds: [...kinds.get(x.address) ?? []] })) }
    for (const el of all(now, 'meta[http-equiv]')) el.remove()
    now.querySelector('script')?.remove() // `guard`: the next round has its own
  }
  throw new Error('the page does not settle')
}
/** The browser's own decoder, off this thread: a library has millions of characters. */
const text = async (base64: string) => (await fetch(`data:text/plain;charset=utf-8;base64,${base64}`)).text()
const sizeOf = (text: string) => new Blob([text]).size
const safeStyle = (css: string) => css.replace(/<(?=\/style)/gi, '<\\')
const safeScript = (code: string) => code.replace(/<(?=\/script)/gi, '<\\').replaceAll('<!--', '<\\!--')

/** JSON as a module. */
function ofJson(source: string): Compiled {
  const said: Compiled = { names: [], needs: [], takes: [], own: [['default', 'value']], on: [], stars: [] }
  try {
    JSON.parse(source)
  } catch {
    return said
  }
  return { ...said, code: `function* (it) { const value = JSON.parse(${JSON.stringify(source)}); it.give({ value }); yield }` }
}

/** null: the name is there, and means nothing. */
type Names = Record<string, string | null>
type ImportMap = { imports: Names; scopes: Record<string, Names> }
const isAddress = (name: string) => /^(?:\.{0,2}\/|[a-z][a-z\d+.-]*:)/i.test(name)
/** Adds an import map of the page, its addresses made whole. One that is no JSON says nothing. */
function readMap(map: ImportMap, text: string, here: string) {
  const whole = (names: unknown): Names => Object.fromEntries(Object.entries(names ?? {}).map(([name, to]) => {
    const address = typeof to === 'string' && isAddress(to) && URL.canParse(to, here) ? new URL(to, here).href : null
    return [isAddress(name) && URL.canParse(name, here) ? new URL(name, here).href : name, name.endsWith('/') && !address?.endsWith('/') ? null : address]
  }))
  try {
    const said = JSON.parse(text) as { imports?: unknown; scopes?: Record<string, unknown> } | null
    map.imports = { ...whole(said?.imports), ...map.imports }
    for (const [scope, names] of Object.entries(said?.scopes ?? {})) if (URL.canParse(scope, here)) {
      const at = new URL(scope, here).href
      map.scopes[at] = { ...whole(names), ...map.scopes[at] }
    }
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
    if (Object.hasOwn(names, key)) return names[key] ?? undefined
    const start = Object.keys(names).filter((x) => x.endsWith('/') && key.startsWith(x)).sort(longest)[0]
    if (start === undefined) continue
    const to = names[start]
    if (!to || !URL.canParse(key.slice(start.length), to)) return
    const { href } = new URL(key.slice(start.length), to)
    return href.startsWith(to) ? href : undefined // `lib/../x` does not leave its folder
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
