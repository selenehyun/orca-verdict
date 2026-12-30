export const FEATURE_GUIDES = ['pending', 'moved', 'gap', 'definition'] as const
export type FeatureGuide = typeof FEATURE_GUIDES[number]
export type Guides = { mapSeen: boolean; firstSeen?: boolean; legacy?: boolean; day?: number; seen?: string[] }

export const featureSeen = (state: Guides, feature: FeatureGuide) =>
  (feature === 'pending' && !!state.legacy) || !!state.seen?.includes(feature)

type GuideCheck = {
  saved: Guides | null
  off: boolean
  used: boolean
  other: boolean
  popup: boolean
  writing: boolean
  selecting: boolean
  scrolling: boolean
  inactive: boolean
  outside: boolean
}

export function guideBlock(c: GuideCheck) {
  if (!c.saved) return 'storage'
  if (c.off) return 'off'
  if (c.saved.mapSeen) return 'seen'
  if (c.used) return 'used'
  if (c.other) return 'other'
  if (c.popup) return 'popup'
  if (c.writing) return 'writing'
  if (c.selecting) return 'selection'
  if (c.scrolling) return 'scroll'
  if (c.inactive) return 'inactive'
  if (c.outside) return 'target'
  return null
}

type GuideStorage = {
  get(key: string): Promise<unknown>
  set(key: string, value: Guides): Promise<void>
}

export const guideDay = (date = new Date()) => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()

export function guideQueue(storage: GuideStorage, welcome: Promise<{ keys: string[]; seen: boolean; used: boolean }>, now = () => new Date()) {
  const key = 'guides'
  const tourKey = 'cursor.tutorial'
  const mapKey = 'verdict.reviewOrder.guide'
  let saved = Promise.all([storage.get(key), storage.get(tourKey), storage.get(mapKey), welcome])
    .then(async ([value, oldTour, oldMap, { keys, seen, used }]): Promise<Guides | null> => {
      if ((value == null && keys.includes(key)) || (oldTour == null && keys.includes(tourKey)) || (oldMap == null && keys.includes(mapKey))) return null
      const raw = value as Guides | null | undefined
      const v = raw?.seen !== undefined && (!Array.isArray(raw.seen) || !raw.seen.every((id) => typeof id === 'string'))
        ? { ...raw, seen: undefined } : raw
      if (v != null && (typeof v.mapSeen !== 'boolean' || (v.day !== undefined && !Number.isSafeInteger(v.day)) ||
        (v.firstSeen !== undefined && typeof v.firstSeen !== 'boolean') || (v.legacy !== undefined && typeof v.legacy !== 'boolean'))) return null
      if (v?.legacy !== undefined && v.firstSeen !== undefined) return v
      const legacy = v?.legacy ?? (oldTour === 'done' || oldTour === 'skipped' || oldTour === 'told' ||
        oldMap === true || (v ? v.mapSeen : seen || used))
      const initial = { ...v, mapSeen: legacy || !!v?.mapSeen, legacy, firstSeen: legacy || !!v?.firstSeen }
      if (!legacy) await storage.set(key, initial)
      return initial
    }).catch(() => null)

  function take(used: boolean, first = false, feature?: FeatureGuide) {
    const claim = saved.then(async (state) => {
      const day = guideDay(now())
      if (!state || (feature ? featureSeen(state, feature) : first ? state.firstSeen : state.mapSeen) ||
        (!used && (state.day === day || (!first && !state.firstSeen)))) return { state, accepted: false }
      const next = { ...state, ...(feature ? { seen: [...(state.seen ?? []), feature] } : first ? { firstSeen: true } : { mapSeen: true }), ...(!used && { day }) }
      await storage.set(key, next)
      return { state: next, accepted: true }
    }).catch(() => ({ state: null, accepted: false }))
    saved = claim.then(({ state }) => state)
    return claim
  }

  return { state: () => saved, claim: (first = false, feature?: FeatureGuide) => take(false, first, feature), used: (first = false, feature?: FeatureGuide) => take(true, first, feature) }
}
