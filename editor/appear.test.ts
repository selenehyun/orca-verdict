import { assert, test } from 'orca/testing'
import { endsEarly } from './appear'

test('a motion is ended once, however much comes after', () => {
  const page = new EventTarget(), reduced = new EventTarget()
  Object.assign(globalThis, { addEventListener: (type: string, listen: () => void) => page.addEventListener(type, listen), matchMedia: () => reduced })
  const ended: string[] = []
  endsEarly(() => ended.push('one'))
  endsEarly(() => ended.push('two'), (e) => e.type === 'resize')
  const over = endsEarly(() => ended.push('over'))
  over()
  for (const type of ['resize', 'resize', 'click', 'visibilitychange']) page.dispatchEvent(new Event(type))
  assert.deepEqual(ended, ['one', 'two'])
})
