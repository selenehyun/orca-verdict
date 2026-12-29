import { assert, test } from 'orca/testing'
import { currentSearch, localHits, searchInput, textSearch } from './pr-search'

const project = { key: 'example/cart', name: 'Shop web', count: 2, error: null, next: null, rows: [
  { number: 5, title: 'Upgrade 1284 invoice', author: 'octo' },
  { number: 1284, title: 'Round the total', author: 'octo' }
] }

test('a number keeps matching titles and an address matches its named repository', () => {
  assert.deepEqual(localHits([project], '#1284').map(pr => pr.number), [5, 1284])
  assert.deepEqual(localHits([project], 'shop web').map(pr => pr.number), [5, 1284])
  assert.deepEqual(localHits([project], 'octo').map(pr => pr.number), [5, 1284])
  assert.deepEqual(searchInput('https://github.com/example/Cart/pull/1284/files'), {
    query: 'https://github.com/example/Cart/pull/1284/files', key: 'example/cart', number: 1284
  })
  assert.deepEqual(localHits([project], 'https://github.com/example/elsewhere/pull/1284'), [])
})

test('text is quoted inside the repository and state scope, with safe author and project lookups', () => {
  const repos = [project, { key: 'example/mail', name: 'Mail service' }]
  assert.equal(textSearch('Invoice" OR repo:outside/repo is:open \\ (', repos, 'closed'),
    '(repo:example/cart OR repo:example/mail) AND is:pr AND is:closed AND ("Invoice OR repo outside repo is open" in:title) sort:updated-desc')
  assert.equal(textSearch('octo', repos, 'open'),
    '(repo:example/cart OR repo:example/mail) AND is:pr AND is:open AND ("octo" in:title OR author:octo) sort:updated-desc')
  assert.equal(textSearch('Shop web', [project], 'open', true),
    '(repo:example/cart) is:pr is:open sort:updated-desc')
  assert.equal(textSearch('SHOP WEB', [project], 'closed', true), '(repo:example/cart) is:pr is:closed sort:updated-desc')
  assert.deepEqual(localHits([project, { ...project, key: 'example/other', name: 'Other', rows: [
    { number: 9, title: 'Shop web', author: 'octo' }
  ] }], 'Shop web').map(pr => pr.number), [5, 1284])
  assert.equal(textSearch('  ', repos, 'open'), undefined)
})

test('a replaced or cleared query loses its signal before a late answer can land', async () => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const shown: string[] = []
  const search = currentSearch(async (query: string, signal) => {
    if (query === 'old') await held
    if (!signal.aborted) shown.push(query)
  })
  search('skipped', 60_000)
  search('old', 0)
  search('new', 0)
  release()
  await held
  assert.deepEqual(shown, ['new'])
  search('cleared', 60_000)
  search()
  assert.deepEqual(shown, ['new'])
})
