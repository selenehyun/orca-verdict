// A file of any site, for an HTML page under review (editor/page.tsx), once the person pressed for it, or a module that a known CDN made of an npm
// package (libraries.ts). The address is the pull request's, so it must not reach what only this computer can: the name is looked up here, and the connection goes to the very address that was checked. Nothing
// but the address itself is sent: no cookie, no referrer, no word of the review.
import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import type { NotLoaded, PageFile } from './protocol'

const BYTES = 10 * 1024 * 1024
/** From the press to the last byte, with every address it is sent on to. */
const WAIT_MS = 20_000
const MOVES = 5

/** What is no public server, by the registries of special addresses (IANA). Of IPv6 only 2000::/3 is public at all. */
const closed = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) closed.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) closed.addSubnet(net, bits, 'ipv6')
const open6 = new BlockList()
open6.addSubnet('2000::', 3, 'ipv6')

/** `ip` is of this computer or its network, or of no public server. */
function isLocal(ip: string): boolean {
  const kind = isIP(ip) === 6 ? 'ipv6' : 'ipv4'
  if (closed.check(ip, kind) || (kind === 'ipv6' && !open6.check(ip, 'ipv6'))) return true
  // With IPv6 the computers beside this one have public addresses too.
  const here = new BlockList()
  for (const { cidr, family } of Object.values(networkInterfaces()).flatMap((x) => x ?? [])) {
    const [net, bits] = cidr?.split('/') ?? []
    if (net && bits) here.addSubnet(net, Number(bits), family === 'IPv6' ? 'ipv6' : 'ipv4')
  }
  return here.check(ip, kind)
}

export type Answer = { status: number; headers: Record<string, string | string[] | undefined>; body: AsyncIterable<Uint8Array> }
/** Asks `url` of the server at `ip`, whatever its name means by now. */
const askAt = (url: URL, ip: string, signal: AbortSignal) => new Promise<Answer>((ok, no) => {
  const name = url.hostname.replace(/^\[|\]$/g, '')
  request({
    host: ip, port: url.port || 443, path: url.pathname + url.search, agent: false, signal, ...(isIP(name) ? {} : { servername: name }),
    // Some sites refuse a request that names no browser. For this one Google Fonts gives each font as one file.
    headers: { host: url.host, 'user-agent': 'Mozilla/5.0', accept: '*/*', 'accept-encoding': 'identity' }
  }, (r) => ok({ status: r.statusCode ?? 0, headers: r.headers, body: r })).on('error', no).end()
})

/** The sites a file comes from: Google's font style sheets name their files on a second one. */
const SITES: Record<string, string> = { 'fonts.googleapis.com': 'fonts.gstatic.com' }
export const sitesOf = (host: string) => [host, ...(Object.hasOwn(SITES, host) ? [SITES[host]!] : [])]

class Not extends Error {
  not: NotLoaded
  at?: string
  constructor(not: NotLoaded) { super(not); this.not = not }
}
/** The address as one that may be asked for, or why not. What its name means is not looked up yet. */
export function siteAt(address: string): URL | { not: NotLoaded } {
  if (!URL.canParse(address)) return { not: 'address' }
  const url = new URL(address)
  if (url.protocol !== 'https:' || url.username || url.password) return { not: 'address' }
  const name = url.hostname.replace(/^\[|\]$|\.+$/g, '')
  if (isIP(name) ? isLocal(name) : !name.includes('.') || /\.(?:localhost|local|internal|home\.arpa)$/.test(name)) return { not: 'local' }
  url.hash = ''
  return url
}

/** `sites`: the hosts it may be asked of. Sent on to another one, it ends before that is looked up: `site`, with the address there as `at`. */
export async function outside(address: string, { sites, stop }: { sites: string[]; stop?: AbortSignal }, log: (text: string) => void, find: (name: string) => Promise<string[]> = async (name) => (await lookup(name, { all: true })).map((x) => x.address), ask = askAt): Promise<PageFile & { bytes?: Uint8Array }> {
  const signal = AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(stop ? [stop] : [])])
  const late = new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason)))
  late.catch(() => {})
  /** Every host that was asked, the first one first. */
  const via: string[] = []
  async function get(from: string, moves: number): Promise<PageFile & { bytes?: Uint8Array }> {
    const url = siteAt(from)
    if (!(url instanceof URL)) throw new Not(url.not)
    if (!sites.includes(url.host)) throw Object.assign(new Not('site'), { at: url.href })
    const name = url.hostname.replace(/^\[|\]$/g, '')
    const ips = isIP(name) ? [name] : await find(name)
    if (ips.some(isLocal)) throw new Not('local')
    if (!via.includes(url.host)) via.push(url.host)
    let answer: Answer | undefined, last: unknown = new Error('no address')
    for (const ip of ips.sort((a, b) => isIP(a) - isIP(b)).slice(0, 4)) {
      try {
        answer = await ask(url, ip, signal)
        break
      } catch (e) {
        last = e // this computer may have no way to the one, but to the other
      }
    }
    if (!answer) throw last
    const { status, headers, body } = answer
    const one = (header: string) => String(headers[header] ?? '')
    if ([301, 302, 303, 307, 308].includes(status) && one('location')) {
      for await (const _ of body) break // ends the answer
      if (!moves) throw new Error('sent on too often')
      return get(new URL(one('location'), url).href, moves - 1)
    }
    if (status !== 200 || !/^(?:identity)?$/i.test(one('content-encoding'))) throw status === 404 || status === 410 ? new Not('missing') : new Error(`HTTP ${status} ${one('content-encoding')}`)
    const parts: Uint8Array[] = []
    let size = 0
    for await (const part of body) {
      if ((size += part.length) > BYTES) throw new Not('large') // leaving the loop ends the download
      parts.push(part)
    }
    const bytes = new Uint8Array(size)
    let at = 0
    for (const part of parts) (bytes.set(part, at), (at += part.length))
    const type = /^[\w.+-]+\/[\w.+-]+/.exec(one('content-type'))?.[0].toLowerCase()
    return { at: url.href, via, bytes, ...(type ? { type } : {}) }
  }
  try {
    return await Promise.race([get(address, MOVES), late])
  } catch (e) {
    if (!(e instanceof Not) && !stop?.aborted) log(`page file of ${URL.canParse(address) ? new URL(address).host : 'no site'}: ${(e as Error).message}`)
    return { not: e instanceof Not ? e.not : 'offline', ...(e instanceof Not && e.at ? { at: e.at } : {}) }
  }
}
