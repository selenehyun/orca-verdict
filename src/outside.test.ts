// What a file of another site can make this computer ask for. The names and the servers are stand-ins: nothing here leaves the computer.
import { assert, test } from 'orca/testing'
import { type Answer, outside } from './outside'

const PUBLIC = '93.184.215.14'
/** The world: the addresses of each name, and what is answered at each address. */
function world(names: Record<string, string[]>, answers: Record<string, { status?: number; headers?: Record<string, string>; body?: AsyncIterable<Uint8Array> | string }>) {
  const asked: string[] = []
  const find = async (name: string) => names[name] ?? [PUBLIC]
  const ask = async (url: URL, ip: string): Promise<Answer> => {
    asked.push(`${url.href} at ${ip}`)
    const { status = 200, headers = {}, body = '' } = answers[url.href] ?? { status: 404 }
    return { status, headers, body: typeof body === 'string' ? (async function* () { yield new TextEncoder().encode(body) })() : body }
  }
  return { asked, get: async (address: string, o = {}) => {
    const { bytes, ...file } = await outside(address, o, () => {}, find, ask)
    return { ...file, ...(bytes ? { text: new TextDecoder().decode(bytes) } : {}) }
  } }
}

test('a public https address gives its file', async () => {
  const { get, asked } = world({}, { 'https://a.example/x?y=1': { body: 'hello', headers: { 'content-type': 'Text/CSS; charset=utf-8' } } })
  assert.deepEqual(await get('https://a.example/x?y=1#z'), { at: 'https://a.example/x?y=1', type: 'text/css', text: 'hello' })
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

test('each address it is sent on to is checked again', async () => {
  const to = (location: string) => ({ status: 302, headers: { location } })
  const { get, asked } = world({ 'in.example': ['10.0.0.1'] }, {
    'https://a.example/1': to('/2'), 'https://a.example/2': to('https://b.example/3'), 'https://b.example/3': { body: 'there' },
    'https://a.example/ip': to('https://127.0.0.1/x'), 'https://a.example/name': to('https://in.example/x'), 'https://a.example/http': to('http://b.example/3'), 'https://a.example/round': to('/round')
  })
  assert.deepEqual(await get('https://a.example/1'), { at: 'https://b.example/3', text: 'there' })
  assert.deepEqual([await get('https://a.example/ip'), await get('https://a.example/name'), await get('https://a.example/http')], [{ not: 'local' }, { not: 'local' }, { not: 'address' }])
  assert.ok(!asked.some((x) => /127\.0|in\.example|http:/.test(x)))
  assert.deepEqual(await get('https://a.example/1', { stay: true }), { not: 'integrity' }, 'a CDN that is trusted speaks for itself alone')
  asked.length = 0
  assert.deepEqual(await get('https://a.example/round'), { not: 'offline' })
  assert.equal(asked.length, 6)
})

test('an answer ends at 10 MB, and with the page', async () => {
  let sent = 0
  const endless = async function* () { for (;;) (sent++, yield new Uint8Array(1024 * 1024)) }
  assert.deepEqual(await world({}, { 'https://a.example/big': { body: endless() } }).get('https://a.example/big'), { not: 'large' })
  assert.equal(sent, 11)
  const page = new AbortController()
  const never = async function* () { await new Promise(() => {}); yield new Uint8Array() }
  const got = world({}, { 'https://a.example/slow': { body: never() } }).get('https://a.example/slow', { stop: page.signal })
  setTimeout(() => page.abort(), 20)
  assert.deepEqual(await got, { not: 'offline' })
})
