// Validate before the harness transports a value with JSON.stringify.
function json(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object' || seen.has(value)) return false
  const proto = Object.getPrototypeOf(value)
  const array = Array.isArray(value)
  const local = array ? Array.prototype : Object.prototype
  // Structured cloning a cross-frame plain object gives it the receiver's prototype.
  if (proto !== local && (array || proto !== null)) {
    const constructor = proto && Object.getOwnPropertyDescriptor(proto, 'constructor')?.value
    if (typeof constructor !== 'function' || constructor.prototype !== proto ||
      Function.prototype.toString.call(constructor) !== Function.prototype.toString.call(local.constructor)) return false
  }
  seen.add(value)
  const valid = (array ? Array.from(value) : Object.values(value)).every((item) => json(item, seen))
  seen.delete(value)
  return valid
}

const utf8 = new TextEncoder()

/** What the worker stores. */
export function jsonBody(input) {
  if (!json(input)) throw Object.assign(new Error('input: Invalid input'), { code: 'invalid_params' })
  return JSON.stringify(input)
}

/** What a frame sends (a request's input, a stored value): Orca's frame transport refuses over 64 KiB or 10,000 values. */
export function requestBody(input) {
  const body = jsonBody(input)
  let bytes = 0
  let values = 0
  const measure = (item) => {
    values++
    if (typeof item === 'string') bytes += utf8.encode(item).length
    else if (item === null || typeof item !== 'object') bytes += 8
    else {
      if (Array.isArray(item)) bytes += 8
      for (const [key, value] of Object.entries(item)) {
        if (!Array.isArray(item)) bytes += key.length
        measure(value)
      }
    }
  }
  measure(input)
  if (bytes > 64 * 1024 || values > 10_000) throw Object.assign(new Error('message too large'), { code: 'too_large' })
  return body
}

// Orca's installed app.asar, PluginPanelBridge.request and measureStructuredCloneMessage.
const ANSWER_BYTES = 1024 * 1024
const MAX_OBJECTS = 10_000
const MAX_DEPTH = 100

function answerLimit(value) {
  const seen = new WeakSet()
  let bytes = 0
  let objects = 0
  let refusal
  function measure(item, depth) {
    if (typeof item === 'number') bytes += 8
    else if (typeof item === 'string') bytes += utf8.encode(item).length
    else if (item === null || typeof item !== 'object') bytes += 1
    else if (seen.has(item)) bytes += 8
    else {
      if (++objects > MAX_OBJECTS) return void (refusal = 'answer has more than 10,000 objects')
      if (depth > MAX_DEPTH) return void (refusal = 'answer exceeds 100 levels of nesting')
      seen.add(item)
      const array = Array.isArray(item)
      if (array) bytes += 8
      for (const key of Object.keys(item)) {
        bytes += 4 + (array ? 0 : utf8.encode(key).length)
        measure(item[key], depth + 1)
        if (refusal || bytes > ANSWER_BYTES) break
      }
    }
  }
  measure(value, 0)
  return refusal ?? (bytes > ANSWER_BYTES ? 'answered with more than 1 MiB' : undefined)
}

export function answer(name, value) {
  const result = value ?? null
  const refusal = answerLimit(result)
  if (refusal) throw Object.assign(new Error(name + ' ' + refusal), { code: 'too_large' })
  if (!json(result)) throw Object.assign(new Error(name + ' answered with a non-JSON value'), { code: 'action_failed' })
  return result
}

export const REFUSAL_PREFIX = 'Unexpected panel answer: '
export const refusedAnswers = []

export function hostAnswer(name, value) {
  try {
    return answer(name, value)
  } catch (error) {
    refusedAnswers.push(error.message)
    if (typeof window !== 'undefined') console.error(REFUSAL_PREFIX + error.message)
    throw error
  }
}
