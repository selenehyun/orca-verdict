import type { editor } from '../vendor/monaco/monaco.js'

type Part = { contents?: readonly { value: string }[] }
type Options = { anchor: { range: editor.IRange }; source: number }

// Monaco 0.55.1 computes decoration hovers once per operation. Keep the asynchronous
// parts and the same anchor, including an already visible type and its scroll position.
export type DefinitionHoverOperation = {
  options?: Options
  _state?: number
  _result?: Part[]
  _computer?: { computeSync?(options: Options): Part[] }
  _fireResult?(options: Options): void
}

export function addDefinitionHover(operation: DefinitionHoverOperation | undefined, name: editor.IRange, message: { value: string }, restorePlacement?: () => void) {
  const options = operation?.options
  const anchor = options?.anchor?.range
  if (!operation || !options || !anchor || options.source !== 0 ||
    anchor.startLineNumber !== name.startLineNumber || anchor.endLineNumber !== name.endLineNumber ||
    anchor.startColumn < name.startColumn || anchor.endColumn > name.endColumn) return
  const { _result, _state, _computer } = operation
  // The scheduled synchronous pass still picks up a quick reply.
  if (!_result || !_computer?.computeSync || !operation._fireResult || !(_state === 0 || _state === 3 || _state === 4) ||
    _result.some(part => part.contents?.includes(message))) return
  const definition = _computer.computeSync(options).find(part => part.contents?.includes(message))
  if (definition) {
    restorePlacement?.()
    _result.push(definition)
    operation._fireResult(options)
  }
}
