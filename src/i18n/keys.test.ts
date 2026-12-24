import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { type Action, actionOf, ACTIONS, ariaKey, changedKeys, isKeySetting, keyOf, lostKeys, setKeys, setLocale, t, withKey, unreadKeys } from '../i18n'

type Mods = Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>>
const hit = (key: string, mods: Mods = {}, code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : '') =>
  actionOf({ key, code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods })
/** Runs as on `platform`, then puts the default keys back. */
const on = (platform: string, run: () => void) => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { platform }, configurable: true })
  try { run() } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had)
    else delete (globalThis as { navigator?: unknown }).navigator
    setKeys({})
  }
}

// First in this file: before any other test has read keys.
test('settings that cannot be read never give a key to another action', () => {
  setKeys(undefined)
  assert.deepEqual([hit('d'), hit('a'), keyOf('dismiss'), unreadKeys(), lostKeys()], [undefined, undefined, undefined, [], []], 'none read yet: no key acts')
  assert.equal(setKeys({ keyAccept: 'D', keyDismiss: 'A' }), true)
  assert.equal(changedKeys(), 'Accept: D; Dismiss: A')
  assert.equal(setKeys(undefined), false)
  assert.deepEqual([hit('d'), hit('a')], ['accept', 'dismiss'], 'the last read keys stay')
  setKeys({})
})

test('nothing chosen: every key is what it was, Shift+letter included', () => {
  setKeys({})
  const was: [string, Action][] = [['j', 'nextFinding'], ['k', 'previousFinding'], ['J', 'nextFile'], ['K', 'previousFile'], ['a', 'accept'], ['A', 'accept'], ['d', 'dismiss'], ['c', 'comment'], ['u', 'undo'], ['n', 'nextNew'], ['r', 'fixAgain'], ['x', 'select'], ['s', 'layout'], ['S', 'fileLayout'], ['b', 'list'], ['f', 'focusView'], ['o', 'openFile'], ['e', 'explain'], ['?', 'ask'], ['m', 'marks'], ['h', 'guide'], ['l', 'guideLevel'], ['v', 'viewed']]
  for (const [key, action] of was) assert.equal(hit(key), action, key)
  assert.deepEqual([hit('ㅁ', {}, 'KeyA'), hit('b', { metaKey: true }), hit('j', { altKey: true }), hit('Enter')], [undefined, undefined, undefined, undefined])
  assert.deepEqual([keyOf('nextFile'), ariaKey('nextFile'), changedKeys(), lostKeys()], ['⇧J', 'Shift+J', '', []])
})

test('a chosen key works, the old one does not, and both read the same everywhere', () => on('MacIntel', () => {
  assert.equal(setKeys({ keyAccept: ' g ', keyList: 'cmd + SHIFT + k', keyComment: 'shift+q', keyUndo: 'Alt+Slash', keyAsk: 'Ctrl+F7' }), true)
  assert.equal(setKeys({ keyAccept: 'G', keyList: 'Cmd+Shift+K', keyComment: 'Shift+Q', keyUndo: 'Alt+/', keyAsk: 'Ctrl+F7' }), false, 'the same keys written another way')
  assert.deepEqual([hit('g'), hit('a'), hit('A')], ['accept', undefined, undefined])
  assert.deepEqual([hit('k', { metaKey: true, shiftKey: true }), hit('ㅏ', { metaKey: true, shiftKey: true }, 'KeyK'), hit('k', { metaKey: true }), hit('b')], ['list', 'list', undefined, undefined])
  assert.deepEqual([hit('Q', { shiftKey: true }), hit('q'), hit('c')], ['comment', undefined, undefined])
  assert.deepEqual([hit('÷', { altKey: true }, 'Slash'), hit('F7', { ctrlKey: true }), hit('?')], ['undo', 'ask', undefined])
  assert.deepEqual((['accept', 'list', 'comment', 'undo', 'ask'] as const).map((a) => [keyOf(a), ariaKey(a)]), [['G', 'G'], ['⌘⇧K', 'Meta+Shift+K'], ['⇧Q', 'Shift+Q'], ['⌥/', 'Alt+/'], ['⌃F7', 'Control+F7']])
  assert.equal(withKey('Fold the list', 'list'), 'Fold the list (⌘⇧K)')
}))

test('Cmd in a setting is Ctrl off the Mac', () => on('Win32', () => {
  setKeys({ keyList: 'Cmd+Shift+K' })
  assert.deepEqual([hit('K', { ctrlKey: true, shiftKey: true }), hit('K', { metaKey: true, shiftKey: true }), keyOf('list')], ['list', undefined, 'Ctrl+⇧K'])
}))

test('none is no key; what cannot be read, or cannot be changed, leaves the default', () => {
  for (const v of ['none', 'None']) {
    setKeys({ keyAccept: v })
    assert.deepEqual([hit('a'), keyOf('accept'), ariaKey('accept'), withKey('Accept', 'accept')], [undefined, undefined, undefined, 'Accept'], JSON.stringify(v))
  }
  for (const v of ['ab', 'ㅁ', 'Shift+', 'A+B', 'Hyper+A', '1', 'Enter', 'Cmd+Enter', 'Esc', 'Tab', 'Space', 'ArrowUp', 3, null]) {
    setKeys({ keyAccept: v })
    assert.deepEqual([hit('a'), keyOf('accept')], ['accept', 'A'], JSON.stringify(v))
  }
  setKeys({})
})

test('a blank setting is the default, with nothing to say of it', () => {
  for (const v of ['', ' ', '\t ']) {
    setKeys({ keyAccept: v })
    assert.deepEqual([hit('a'), keyOf('accept'), unreadKeys()], ['accept', 'A', []], JSON.stringify(v))
  }
  setKeys({})
})

test('what cannot be read is said, short and on one line, with the key that works instead', () => {
  const said = () => unreadKeys().map((u) => t('keys.unread', u))
  setLocale('en')
  assert.equal(setKeys({ keyAccept: 'ㅁ', keyUndo: 'none', keyList: 'G' }), true)
  assert.deepEqual(said(), ["Accept: “ㅁ” in settings can't be used. A works for now."])
  setKeys({ keyAccept: ' Control and\n\u202eShift and A', keyViewed: 'A' })
  assert.deepEqual(said(), ["Accept: “Control and…” in settings can't be used."], 'A went to another action')
  setLocale('ko')
  setKeys({ keyAccept: 'ㅁ' })
  assert.deepEqual(said(), ['수락: 설정에 적은 “ㅁ” 키는 쓸 수 없어요. 지금은 A 키가 동작해요.'])
  assert.equal(setKeys({}), true, 'and the line goes when it is put right')
  assert.deepEqual(said(), [])
})

test('the keys that go to definitions and usages stay theirs, and View settings says so', () => {
  const kept = (platform: string, values: string[]) => on(platform, () => {
    for (const v of values) {
      setKeys({ keyAccept: v })
      assert.deepEqual([hit('a'), keyOf('accept'), unreadKeys().map((u) => u.text)], ['accept', 'A', [v]], `${platform} ${v}`)
    }
  })
  kept('MacIntel', ['F12', 'shift+f12', 'Alt+F12', 'F4', '⇧F4', 'Ctrl+-', 'Ctrl+Shift+-', 'Ctrl+_'])
  kept('Win32', ['F12', 'Shift+F12', 'Alt+F12', 'F4', 'Shift+F4', 'Alt+←'])
  // Not theirs.
  on('MacIntel', () => {
    setKeys({ keyAccept: 'Cmd+F12', keyDismiss: 'Cmd+-', keyComment: 'F5' })
    assert.deepEqual([keyOf('accept'), keyOf('dismiss'), keyOf('comment')], ['⌘F12', '⌘-', 'F5'])
  })
  on('Win32', () => {
    setKeys({ keyAccept: 'Ctrl+-' })
    assert.equal(keyOf('accept'), 'Ctrl+-')
  })
})

test('one key, two actions: a chosen one wins over a default, and of two chosen ones the first in the list', () => {
  setKeys({ keyViewed: 'A' })
  assert.deepEqual([hit('a'), keyOf('accept'), lostKeys()], ['viewed', undefined, [{ action: 'accept', key: 'A', to: 'viewed' }]])
  setKeys({ keyViewed: 'G', keyDismiss: 'G' })
  assert.deepEqual([hit('g'), hit('v'), hit('d'), lostKeys()], ['dismiss', undefined, undefined, [{ action: 'viewed', key: 'G', to: 'dismiss' }]])
  setKeys({ keyAccept: 'D', keyDismiss: 'A' })
  assert.deepEqual([hit('d'), hit('a'), lostKeys()], ['accept', 'dismiss', []])
  setKeys({})
})

test('every action has a setting with its key, in the same order, and every key setting an action', () => {
  const settings: { key: string; type: string; default: string }[] = JSON.parse(readFileSync(new URL('../../orca-plugin.json', import.meta.url), 'utf8')).contributes.settings
  const keys = settings.filter((s) => /^key[A-Z]/.test(s.key))
  assert.ok(keys.every((s) => s.type === 'string' && isKeySetting(s.key)))
  assert.deepEqual(keys.map((s) => [s.key[3].toLowerCase() + s.key.slice(4), s.default]), Object.entries(ACTIONS).map(([a, [key]]) => [a, key]))
})

test('texts name the key an action has now, and do without one it has not', () => {
  setLocale('en')
  const said = () => [t('toast.chosen', { choice: 'x' }), t('selectionMarks.tooltip'), t('tut.3', { step: '1/5' }), t('hint.btn.accept')]
  setKeys({ keyUndo: '#', keyMarks: '{', keyAccept: 'Shift+G' })
  assert.deepEqual(said(), ['Chose: x · # to undo', 'Choose how to show explains on code you dragged ({)', '⇧G to accept if it holds, D to dismiss if not. Try one now 1/5', '⇧G · Accept and go to the next finding'])
  setKeys({ keyUndo: 'none', keyMarks: 'none', keyAccept: 'none' })
  assert.deepEqual(said(), ['Chose: x', 'Choose how to show explains on code you dragged', '“Accept” to accept if it holds, D to dismiss if not. Try one now 1/5', 'Accept and go to the next finding'])
  setKeys({})
})
