import { assert, test } from 'orca/testing'
import { Cancelled, Finder } from './symbols-thread.mjs'

test('leaving a name during a local read keeps the files for the next hover', async () => {
  const text = 'export const total = 42\nexport const tax = 3\n'
  const path = 'total.ts'
  const finder = new Finder({
    tree: async () => [path],
    grep: async () => [],
    read: async () => {
      stopped = true
      return [text]
    }
  }, { types: true })
  let stopped = false
  finder.stopped = () => stopped
  const spot = { path, line: 1, col: 14, word: 'total' }
  try {
    await assert.rejects(finder.type(spot), (error) => error instanceof Cancelled)
    assert.equal(finder.texts.get(path), text)
    finder.stopped = undefined
    assert.deepEqual(await finder.type({ path, line: 2, col: 14, word: 'tax' }), { state: 'type', signature: 'const tax: 3', docs: '' })
  } finally {
    finder.dispose()
  }
})
