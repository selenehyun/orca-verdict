// Makes an HTML file of a commit into one page that needs nothing from outside: its styles, scripts and pictures are put into it. The page is
// read with the browser's own parser, which runs and loads nothing; what each address means is the worker's to say (src/libraries.ts).
import type { NotLoaded, PageFile } from '../src/protocol'
import { BARRED, HEAD } from './page-guard'

/** An address the page asks for: the package it came from, or why it is not there. */
export type Asked = Omit<PageFile, 'data'> & { address: string }
export type Page = { html: string; asked: Asked[] }
export type Read = { file(path: string): Promise<PageFile>; library(address: string): Promise<PageFile> }

/** Of one page: how many addresses are read, how many the list of what is out has, and how many characters of files (24 MiB) go into it. A file counts each time it is put in, with
 *  something for its work: style sheets that import each other twice, or one picture named a thousand times, end there. */
const MOST = { asked: 150, rows: 300, chars: 32 * 1024 * 1024 }
const EACH = 4096
/** Where the files of the commit are, for the addresses that name one: no real host. */
const COMMIT = 'https://commit.invalid/'
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf' }

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')
/** Also in templates, whose content is a document of its own. */
const all = <T extends Element = HTMLElement>(from: ParentNode, what: string): T[] =>
  [...from.querySelectorAll<T>(what), ...[...from.querySelectorAll('template')].flatMap((x) => all<T>(x.content, what))]
const URLS = /@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s"'();]+))\s*\)?([^;]*);?|url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s"'()]+))\s*\)|\/\*[^]*?(?:\*\/|$)/gi
const MODULES = /(?:^|[\s;}])(?:import|export)\s*(?:[\w$*{][^'"`;()]{0,1000}?\bfrom\s*)?['"]([^'"\n]+)['"]|\bimport\(\s*['"]([^'"\n]+)['"]/g

export async function buildPage(html: string, path: string, read: Read): Promise<Page> {
  const doc = parse(html)
  const here = COMMIT + path.split('/').map(encodeURIComponent).join('/')
  const asked = new Map<string, Asked>()
  const reads = new Map<string, Promise<string | undefined>>()
  let chars = 0
  const out = (address: string, not: NotLoaded): undefined => void (asked.size < MOST.rows && asked.set(address.slice(0, 300), { address: address.slice(0, 300), not }))

  /** The file at `address` in base64. Undefined: it is not loaded, and `asked` says why. */
  function data(address: string, base: string): { at: string; got: Promise<string | undefined> } | undefined {
    if (!address.trim() || /^\s*(?:data|blob|about|javascript|#)/i.test(address)) return
    if (!URL.canParse(address, base)) return out(address, 'address')
    const url = new URL(address, base)
    url.hash = ''
    const own = url.href.startsWith(COMMIT)
    if (own || !base.startsWith(COMMIT)) url.search = '' // `icons.woff?v=4.7`: a package has the file without it
    const at = url.href
    let got = reads.get(at)
    if (!got) {
      if (reads.size >= MOST.asked) return out(address, 'large')
      const name = own ? decode(url.pathname.slice(1)) : at
      got = (own ? read.file(name) : read.library(at)).then(({ data, ...how }) => {
        if (how.not || how.name) asked.set(name, { address: name, ...how })
        return data
      })
      reads.set(at, got)
    }
    return { at, got: got.then((data) => data === undefined || (chars += data.length + EACH) <= MOST.chars ? data : out(address, 'large')) }
  }
  /** The browser's own decoder, off this thread: a library has millions of characters. */
  const text = async (base64: string) => (await fetch(`data:text/plain;charset=utf-8;base64,${base64}`)).text()
  async function inline(address: string, base: string): Promise<string> {
    const file = data(address, base)
    const got = await file?.got
    return got === undefined ? '' : `data:${TYPES[/\.(\w+)$/.exec(new URL(file!.at).pathname)?.[1]?.toLowerCase() ?? ''] ?? 'application/octet-stream'};base64,${got}`
  }
  /** `within`: the style sheets it is imported from. */
  async function css(source: string, base: string, within: string[] = []): Promise<string> {
    const parts = await Promise.all([...source.matchAll(URLS)].map(async (m) => {
      const from = m[1] ?? m[2] ?? m[3]
      const address = m[5] ?? m[6] ?? m[7]
      if (from !== undefined) {
        const file = data(from, base)
        const got = file && !within.includes(file.at) ? await file.got : undefined
        if (got === undefined) return ''
        const sheet = await css(await text(got), file!.at, [...within, file!.at])
        return m[4]!.trim() ? `@media ${m[4]!.trim()} {${sheet}}` : sheet
      }
      if (address === undefined || /^(?:data:|#)/i.test(address)) return m[0]
      return `url("${await inline(address, base)}")`
    }))
    return source.replace(URLS, () => parts.shift()!)
  }

  for (const el of all(doc, 'iframe[src], object[data], embed[src], video[src], audio[src], video source[src], audio source[src]')) out(el.getAttribute('src') ?? el.getAttribute('data')!, 'kind')
  const sheets = all<HTMLLinkElement>(doc, 'link[rel~="stylesheet" i][href]').map(async (el) => {
    const file = data(el.getAttribute('href')!, here)
    const got = await file?.got
    if (got === undefined) return
    const style = doc.createElement('style')
    if (el.media) style.media = el.media
    style.textContent = safeStyle(await css(await text(got), file!.at))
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
  const scripts = all<HTMLScriptElement>(doc, 'script').map(async (el) => {
    const src = el.getAttribute('src')
    const module = /^module$/i.test(el.type)
    if (module) {
      if (src !== null) out(src, 'module')
      for (const m of el.textContent!.slice(0, 100_000).matchAll(MODULES)) out(m[1] ?? m[2]!, 'module')
    } else if (src !== null && !el.noModule) {
      const got = await data(src, here)?.got
      el.textContent = got === undefined ? '' : await text(got)
      // Only a script with an address waits for the page. In it, it does so at its end.
      if (el.defer || el.async) doc.body.append(el)
    }
    for (const name of ['src', 'integrity', 'crossorigin', 'defer', 'async']) el.removeAttribute(name)
    el.textContent = el.textContent!.replace(/<(?=\/script)/gi, '<\\').replaceAll('<!--', '<\\!--')
  })
  await Promise.all([...sheets, ...styles, ...inlines, ...images, ...scripts])

  // Written out and read again, some HTML becomes other elements than it was: what may not be there is looked for until none is.
  const gone = `${BARRED}, noscript, base, picture > source, meta[http-equiv]`
  let now = doc
  for (let i = 0; i < 5; i++) {
    for (const el of all(now, gone)) el.remove()
    const made = `<!doctype html>${HEAD}${now.documentElement.outerHTML}`
    now = parse(made)
    const [own, ...rest] = all(now, 'meta[http-equiv]') // Verdict's two are the first
    if (own && rest.length === 1 && !all(now, gone.replace(', meta[http-equiv]', '')).length) return { html: made, asked: [...asked.values()] }
    for (const el of all(now, 'meta[http-equiv]')) el.remove()
    now.querySelector('script')?.remove() // `guard`: the next round has its own
  }
  throw new Error('the page does not settle')
}
const safeStyle = (css: string) => css.replace(/<(?=\/style)/gi, '<\\')
function decode(path: string) {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
