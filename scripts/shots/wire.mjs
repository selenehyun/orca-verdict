// Validate before the harness transports a value with JSON.stringify.
function json(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object' || seen.has(value)) return false
  const proto = Object.getPrototypeOf(value)
  const array = Array.isArray(value)
  if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) return false
  seen.add(value)
  const valid = (array ? Array.from(value) : Object.values(value)).every((item) => json(item, seen))
  seen.delete(value)
  return valid
}

export function requestBody(input) {
  if (!json(input)) throw Object.assign(new Error('input: Invalid input'), { code: 'invalid_params' })
  return JSON.stringify(input)
}

export function answer(name, value) {
  if (!json(value)) throw Object.assign(new Error(name + ' answered with a non-JSON value'), { code: 'action_failed' })
  return value
}
