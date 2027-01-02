import { assert, test } from 'orca/testing'
import { addDefinitionHover, type DefinitionHoverOperation } from './definition-hover'

const name = { startLineNumber: 5, startColumn: 13, endLineNumber: 5, endColumn: 20 }
const message = { value: 'function flatTax() {}' }
const definition = { contents: [message] }
const type = { contents: [{ value: 'const flatTax: () => number' }] }
const options = { source: 0, anchor: { range: { ...name, startColumn: 16, endColumn: 16 } } }

test('a late link adds its definition to the same hover without duplicating other parts', () => {
  const seen: unknown[] = []
  const operation: DefinitionHoverOperation = {
    options, _state: 0, _result: [type],
    _computer: { computeSync: () => [{ contents: [{ value: 'A different message' }] }, definition] },
    _fireResult: () => seen.push(operation._result?.map(part => part.contents?.[0].value))
  }
  const restore = () => seen.push('restore placement')
  addDefinitionHover(operation, name, message, restore)
  addDefinitionHover(operation, name, message, restore)
  assert.deepEqual(seen, ['restore placement', ['const flatTax: () => number', 'function flatTax() {}']])
})

test('a quick reply stays with the scheduled hover and a different anchor or keyboard hover stays untouched', () => {
  const operation: DefinitionHoverOperation = {
    options, _state: 2, _result: [],
    _computer: { computeSync: () => [definition] },
    _fireResult: () => { throw new Error('must leave the current hover operation alone') }
  }
  addDefinitionHover(operation, name, message)
  operation._state = 0
  addDefinitionHover(operation, { ...name, startColumn: 18 }, message)
  operation.options = { ...options, source: 2 }
  addDefinitionHover(operation, name, message)
  assert.deepEqual(operation._result, [])
})

test('missing Monaco hover members leave even an improved type alone', () => {
  const operation: DefinitionHoverOperation = { options, _state: 0, _result: [type], _computer: {} }
  addDefinitionHover(operation, name, message, () => { throw new Error('must keep the previous placement') })
  assert.deepEqual(operation._result, [type])
})
