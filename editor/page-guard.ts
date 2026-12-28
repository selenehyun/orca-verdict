// What stands before everything else in an HTML page shown in the review (editor/page.tsx). The page runs in a sandboxed `srcdoc` frame, under
// Orca's own policy too; this is the part Verdict answers for. scripts/shots/html-preview-scene.mjs tries to get out of it.

/** The frame may run scripts and send a form's `submit` event to them. No origin, no windows, no dialogs, and no moving of any tab. */
export const SANDBOX = 'allow-scripts allow-forms'
/** Nothing is loaded: what the page needs is in it. Trusted Types put every string that becomes HTML through `guard`. */
export const POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types default"

/** The elements that reach the network past every policy: `link` opens connections (`preconnect`), and a frame in the page has the
 *  `RTCPeerConnection` that `guard` takes away. */
export const BARRED = 'link, iframe, frame, fencedframe, object, embed'
/** HTML without them. A tag's name can be written in one way only, so its text tells. */
export const barred = (html: string) => html.replace(/<((?:[^\s<>/:]+:)?(?:link|iframe|frame|fencedframe|object|embed))(?=[\s/>])/gi, '<x-$1').replace(/<!ENTITY/gi, '<!--')

/** Runs in the page before its own scripts, which share its built-in functions: what decides here is taken out of their reach first. Given as
 *  text, so it can use nothing but its argument. */
function guard(clean: typeof barred) {
  const [{ apply }, w, post] = [Reflect, window as any, parent.postMessage.bind(parent)]
  Object.freeze(RegExp.prototype)
  Object.defineProperty(String.prototype, 'replace', { writable: false, configurable: false })
  w.trustedTypes.createPolicy('default', { createHTML: (s: string) => clean(s), createScript: (s: string) => s, createScriptURL: (s: string) => s })
  // `trustedTypes`: a library's own policy would be refused. Without it the library hands over plain strings, and the policy above takes them.
  for (const name of Object.getOwnPropertyNames(w)) if (/^(?:(?:webkit)?RTC|trustedTypes$|XSLTProcessor$)/.test(name)) delete w[name]
  // Any other way from a string to HTML, also one a later browser brings.
  for (const at of [Element.prototype, ShadowRoot.prototype, Document.prototype, Document] as any[])
    for (const name of Object.getOwnPropertyNames(at)) if (/html/i.test(name) && !/^(?:(?:inner|outer|insertAdjacent|get)HTML|(?:set|parse)HTMLUnsafe)$/.test(name)) delete at[name]
  const [make, makeIn, define] = [Document.prototype.createElement, Document.prototype.createElementNS, CustomElementRegistry.prototype.define]
  const safe = (name: string) => clean(`<${name}>`) === `<${name}>` ? name : 'x-barred'
  Document.prototype.createElement = function (this: Document, name: string, o?: unknown) { return apply(make, this, [safe(`${name}`), o]) }
  Document.prototype.createElementNS = function (this: Document, space: string | null, name: string, o?: unknown) { return apply(makeIn, this, [space, safe(`${name}`), o]) } as typeof makeIn
  CustomElementRegistry.prototype.define = function (name, type) { apply(define, this, [name, type]) } // its third argument could make a link
  const command = Document.prototype.execCommand
  Document.prototype.execCommand = function (this: Document, name: string, ...o: any[]) { // what is copied is the person's
    name = `${name}`
    return !/^(?:copy|cut|paste)$/i.test(name) && apply(command, this, [name, ...o])
  }
  // One tag could come in two pieces.
  Document.prototype.write = Document.prototype.writeln = function (...s: unknown[]) { document.currentScript?.insertAdjacentHTML('beforebegin', s.join('')) }

  let told = 0
  addEventListener('securitypolicyviolation', (e) => { if (told++ < 20) post({ blocked: e.blockedURI.slice(0, 300) }, '*') })
  // The address of a `srcdoc` page is the review's: without this, a link to a place in the page would leave the page.
  addEventListener('click', (e) => {
    const to = !e.defaultPrevented && (e.target as Element | null)?.closest?.('a[href], area[href]')?.getAttribute('href')
    if (typeof to !== 'string' || /^javascript:/i.test(to)) return
    e.preventDefault()
    if (to === '#' || to === '#top') scrollTo(0, 0)
    else if (to.startsWith('#')) document.getElementById(decodeURIComponent(to.slice(1)))?.scrollIntoView()
  })
  addEventListener('submit', (e) => e.preventDefault()) // sending it is refused, and the refusal would take the place of the page
  document.currentScript!.remove()
}
/** The start of the page's `<head>`. `__name`: what a compiler may put around a function in it. */
export const HEAD = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta http-equiv="x-dns-prefetch-control" content="off"><script>{const __name=(f)=>f;(${guard})(${barred})}</script>`
