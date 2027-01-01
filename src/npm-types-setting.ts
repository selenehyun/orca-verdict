export const NPM_TYPES_KEY = 'npmTypes'
export const NPM_TYPES_CONSENT = 1
export function npmTypesEnabled(value: unknown) {
  if (!value || typeof value !== 'object') return false
  const setting = value as { on?: boolean; consent?: number }
  return setting.on === true && setting.consent === NPM_TYPES_CONSENT
}
