// What a file of another site can make this computer ask for. The names and the servers are stand-ins: nothing here leaves the computer.
import { assert, test } from 'orca/testing'
import { type Answer, outside } from './outside'

const PUBLIC = '93.184.215.14'
/** The world: the addresses of each name, and what is answered at each address. */
function world(names: Record<string, string[]>, answers: Record<string, { status?: number; headers?: Record<string, string>; body?: ((signal: AbortSignal) => AsyncIterable<Uint8Array>) | string }>) {
  const asked: string[] = []
  const find = async (name: string) => names[name] ?? [PUBLIC]
  const ask = async (url: URL, ip: string, signal: AbortSignal): Promise<Answer> => {
    asked.push(`${url.href} at ${ip}`)
    const { status = 200, headers = {}, body = '' } = answers[url.href] ?? { status: 404 }
    return { status, headers, body: typeof body === 'string' ? (async function* () { yield new TextEncoder().encode(body) })() : body(signal) }
  }
  return { asked, get: async (address: string, o: { sites?: string[]; stop?: AbortSignal } = {}) => {
    const { bytes, ...file } = await outside(address, { sites: [URL.canParse(address) ? new URL(address).host : ''], ...o }, () => {}, find, ask)
    return { ...file, ...(bytes ? { text: new TextDecoder().decode(bytes) } : {}) }
  } }
}

test('a public https address gives its file', async () => {
  const { get, asked } = world({}, { 'https://a.example/x?y=1': { body: 'hello', headers: { 'content-type': 'Text/CSS; charset=utf-8' } } })
  assert.deepEqual(await get('https://a.example/x?y=1#z'), { at: 'https://a.example/x?y=1', via: ['a.example'], type: 'text/css', text: 'hello' })
  assert.deepEqual(asked, [`https://a.example/x?y=1 at ${PUBLIC}`])
})

test('no address of this computer or its network is asked, however it is written', async () => {
  for (const [host, not] of [
    ['127.0.0.1', 'local'], ['127.1', 'local'], ['2130706433', 'local'], ['0x7f.1', 'local'], ['0', 'local'], ['10.0.0.8', 'local'], ['172.16.3.4', 'local'], ['192.168.1.1', 'local'], ['169.254.169.254', 'local'], ['100.64.0.1', 'local'], ['224.0.0.1', 'local'], ['255.255.255.255', 'local'],
    ['[::1]', 'local'], ['[::]', 'local'], ['[::ffff:127.0.0.1]', 'local'], ['[::ffff:7f00:1]', 'local'], ['[64:ff9b::7f00:1]', 'local'], ['[fe80::1]', 'local'], ['[fc00::1]', 'local'], ['[2002:7f00:1::]', 'local'], ['[2001:db8::1]', 'local'],
    ['localhost', 'local'], ['app.localhost', 'local'], ['printer', 'local'], ['printer.local', 'local'], ['db.internal', 'local'], ['localhost.', 'local'], ['app.local.', 'local'], ['user@a.example', 'address'], ['user:pw@a.example', 'address']
  ]) {
    const { get, asked } = world({}, {})
    assert.deepEqual([await get(`https://${host}/x`), asked], [{ not }, []], host)
  }
  for (const address of ['http://a.example/', 'file:///etc/hosts', 'ftp://a.example/', 'a.example']) assert.deepEqual(await world({}, {}).get(address), { not: 'address' }, address)
})

test('a name that leads to this network is not asked, also with a public address beside it', async () => {
  for (const ips of [['192.168.0.2'], [PUBLIC, '10.0.0.1'], ['fd00::1'], ['::ffff:10.0.0.1']]) {
    const { get, asked } = world({ 'a.example': ips }, {})
    assert.deepEqual([await get('https://a.example/x'), asked], [{ not: 'local' }, []])
  }
})

test('it is sent on only to a site the person let, and each address is checked again', async () => {
  const to = (location: string) => ({ status: 302, headers: { location } })
  const { get, asked } = world({ 'in.example': ['10.0.0.1'] }, {
    'https://a.example/1': to('/2'), 'https://a.example/2': to('https://b.example/3'), 'https://b.example/3': { body: 'there' },
    'https://a.example/ip': to('https://127.0.0.1/x'), 'https://a.example/name': to('https://in.example/x'), 'https://a.example/http': to('http://b.example/3'), 'https://a.example/round': to('/round'), 'https://a.example/far': to('https://b.example/far'), 'https://b.example/far': to('https://c.example/far'), 'https://c.example/far': { body: 'far' }
  })
  assert.deepEqual(await get('https://a.example/1'), { not: 'site', at: 'https://b.example/3' })
  assert.deepEqual(asked, [`https://a.example/1 at ${PUBLIC}`, `https://a.example/2 at ${PUBLIC}`])
  assert.deepEqual(await get('https://a.example/1', { sites: ['a.example', 'b.example'] }), { at: 'https://b.example/3', via: ['a.example', 'b.example'], text: 'there' })
  assert.deepEqual((await get('https://a.example/far', { sites: ['a.example', 'b.example', 'c.example'] })).via, ['a.example', 'b.example', 'c.example'], 'also the one in the middle')
  const sites = ['a.example', 'b.example', 'in.example', '127.0.0.1']
  assert.deepEqual([await get('https://a.example/ip', { sites }), await get('https://a.example/name', { sites }), await get('https://a.example/http', { sites })], [{ not: 'local' }, { not: 'local' }, { not: 'address' }])
  assert.ok(!asked.some((x) => /127\.0|in\.example|http:/.test(x)))
  asked.length = 0
  assert.deepEqual(await get('https://a.example/round'), { not: 'offline' })
  assert.equal(asked.length, 6)
})

test('an answer ends at 10 MB, and with the page', async () => {
  let sent = 0
  const endless = async function* () { for (;;) (sent++, yield new Uint8Array(1024 * 1024)) }
  assert.deepEqual(await world({}, { 'https://a.example/big': { body: endless } }).get('https://a.example/big'), { not: 'large' })
  assert.equal(sent, 11)
  const full = async function* () { yield new Uint8Array(10 * 1024 * 1024) }
  assert.equal((await world({}, { 'https://a.example/full': { body: full } }).get('https://a.example/full')).text?.length, 10 * 1024 * 1024)
  const page = new AbortController()
  // As the answer of a server: it ends with the signal it was asked by.
  let ended = false
  const never = async function* (signal: AbortSignal) { await new Promise((_, no) => signal.addEventListener('abort', () => (ended = true, no(signal.reason)))); yield new Uint8Array() }
  const got = world({}, { 'https://a.example/slow': { body: never } }).get('https://a.example/slow', { stop: page.signal })
  setTimeout(() => page.abort(), 20)
  assert.deepEqual([await got, ended], [{ not: 'offline' }, true])
})
