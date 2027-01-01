/** @jsxImportSource ../vendor/react */
import { FEATURE_GUIDES, featureSeen, guideBlock, guideDay, type FeatureGuide, type Guides } from '../src/guide'
import { keyLabel } from '../src/cursor/geometry'
import { t } from '../src/i18n'
import { goes } from './appear'
import { announce } from './github'
import { GuideCard } from './guide-card'
import { frame, frameRequest, onFrame } from './pending'
import { drawSlot } from './review-root'

export type GuideChoice = 'first' | 'map' | FeatureGuide
export type GuideTarget = { rect: () => DOMRect | undefined; reveal?: (done: () => void) => () => void }

export function movedGuideRect(place: Element | null | undefined) {
  const button = place?.closest('.moved-title')?.querySelector('.moved-go')
  if (button?.checkVisibility({ visibilityProperty: true })) return button.getBoundingClientRect()
  return place?.checkVisibility({ visibilityProperty: true }) ? place.getBoundingClientRect() : undefined
}

export function mountGuide(slot: HTMLElement, host: {
  overlaysChanged(): void
  target(): HTMLElement | null
  diff: HTMLElement
  scope(): string
  file(): string | undefined
  off(): boolean
  first(step: number): { rect?: DOMRect; title: string; text: string }
  resumed(): void
  other(): boolean
  writing(): boolean
  selection(): boolean
}) {
  type Tip = { id: FeatureGuide; rect: () => DOMRect | undefined; scope: string }
  let offered: Tip | undefined
  let active: Tip | undefined
  let activeFile: string | undefined
  let dwell: { target: HTMLElement; tip: Tip; ready: boolean; timer: number } | undefined
  const usedFeatures = new Set<FeatureGuide>()
  let saved: Guides | null = null
  let claimed: string | undefined
  let pending = false
  let used = false
  let pressing = false
  let paint = 0
  let scroll = 0
  let shown = false
  let said = ''
  let step = 0
  let shownStep = 0
  let manual = false
  let replayTarget: GuideTarget | undefined
  let returnFocus: (() => void) | undefined
  let cancelReveal: (() => void) | undefined
  let escaped = false
  let superseded = 0
  const available = (id: FeatureGuide) => !!saved && !featureSeen(saved, id) && !usedFeatures.has(id)
  const watching = () => claimed !== undefined || !!saved && (!saved.firstSeen || (!saved.mapSeen && !used) || FEATURE_GUIDES.some(available))
  const visibleRect = (r?: DOMRect): r is DOMRect => !!r?.width && !!r.height && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth
  const nextStep = (from: number) => {
    for (let i = from + 1; i <= 3; i++) if (visibleRect(host.first(i).rect)) return i
    return 0
  }

  const schedule = () => {
    if (watching() && (!pending || manual)) paint ||= requestAnimationFrame(() => { paint = 0; draw() })
  }
  const inDiff = (rect?: DOMRect): rect is DOMRect => {
    const view = host.diff.getBoundingClientRect()
    return visibleRect(rect) && rect.top >= view.top && rect.bottom <= view.bottom && rect.left >= view.left && rect.right <= view.right
  }
  function moved(): Tip | undefined {
    const target = available('moved') && Array.from(host.diff.querySelectorAll<HTMLElement>('[data-move-side=new] .moved-place'))
      .find((el) => inDiff(el.getBoundingClientRect()) && el.checkVisibility({ visibilityProperty: true }))
    if (target !== dwell?.target) {
      clearTimeout(dwell?.timer)
      dwell = undefined
      if (target) {
        const anchor = target.dataset.anchor
        const rect = () => {
          return movedGuideRect(host.diff.querySelector(`[data-anchor="${CSS.escape(anchor!)}"]`))
        }
        const timer = window.setTimeout(() => { if (dwell?.target === target) { dwell.ready = true; schedule() } }, 1000)
        dwell = { target, tip: { id: 'moved', rect, scope: host.scope() }, ready: false, timer }
      }
    }
    return dwell?.ready ? dwell.tip : undefined
  }
  const eligible = (id: FeatureGuide) =>
    available(id) && !!saved?.firstSeen && !claimed && !pending && saved.day !== guideDay() && !host.off()
  const popup = () => !!document.querySelector(':is([role="dialog"], [role="menu"]):not([hidden], .monaco-editor *), :popover-open, .peekview-widget, .line-history:not([hidden])')
  function sideFor(id: FeatureGuide, rect: DOMRect): 'above' | 'below' | undefined {
    const width = Math.min(320, innerWidth - 24)
    const left = Math.max(12, Math.min(rect.left, innerWidth - width - 12))
    const labels = Array.from(host.diff.querySelectorAll('.changed-behavior-inline, .behavior-under, .behavior-lines, .reach-note, .line-note'))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height && r.width && r.left < left + width && r.right > left)
    // Leave room for the longest localized card and all line labels in its column.
    const height = 176
    const fits = (top: number) => top >= 12 && top + height <= innerHeight - 12 &&
      !labels.some((r) => r.top < top + height && r.bottom > top)
    const below = id === 'pending' ? Math.max(rect.bottom, document.querySelector('header.top')?.getBoundingClientRect().bottom ?? 0) : rect.bottom
    if (id === 'gap') return fits(below + 10) ? 'below' : undefined
    return id !== 'pending' && fits(rect.top - 10 - height) ? 'above' : fits(below + 10) ? 'below' : undefined
  }
  function show(rect?: DOMRect, content?: { title: string; text: string }, side?: 'above' | 'below') {
    const next = step && nextStep(step)
    if (rect || shown) {
      const go = shownStep && step !== shownStep ? goes(() => slot.firstElementChild) : undefined
      drawSlot(slot, rect ? <GuideCard rect={rect} close={close} {...content} step={step || undefined} next={next ? advance : undefined} side={side} feature={active?.id} /> : null)
      const from = go?.()
      shownStep = rect ? step : 0
      host.overlaysChanged()
      from?.()
    }
    shown = !!rect
    const id = active?.id ?? (step ? String(step) : 'map')
    if (shown && said !== id) {
      said = id
      announce(content ? `${content.title}. ${content.text}` : `${t('order.startTitle')}. ${t('order.intro')}`, 'guide')
    }
  }
  function close(focus = true) {
    const had = claimed !== undefined
    claimed = undefined
    active = undefined
    activeFile = undefined
    step = 0
    manual = false
    replayTarget = undefined
    const stop = cancelReveal
    cancelReveal = undefined
    stop?.()
    const restore = returnFocus
    returnFocus = undefined
    said = ''
    show()
    if (!watching()) popups.disconnect()
    if (focus && document.activeElement === document.body) restore?.()
    if (had) requestAnimationFrame(host.resumed)
  }
  function advance() {
    step = nextStep(step)
    if (step) draw()
    else close()
  }

  function draw() {
    if (!claimed && (!watching() || pending || saved?.day === guideDay())) return
    if (claimed && claimed !== host.scope()) return close(false)
    if (cancelReveal) return
    const off = host.off()
    if (off && !manual) {
      if (claimed) close()
      return
    }
    const first = claimed ? step : !saved?.firstSeen ? nextStep(0) : 0
    if (!claimed && !saved?.firstSeen && !first) return
    if (offered && offered.scope !== host.scope()) offered = undefined
    const tip = claimed ? active : !first ? (offered && available(offered.id) ? offered : moved()) : undefined
    const target = first || tip || replayTarget ? undefined : host.target()
    const introduction = first ? host.first(first) : undefined
    const content = introduction ?? (tip ? {
      title: t(`featureGuide.${tip.id}.title`),
      text: tip.id === 'definition' ? t('featureGuide.definition.body', { modifier: keyLabel('⌘').replace(/\+$/, '') })
        : t(`featureGuide.${tip.id}.body`)
    } : undefined)
    const rect = introduction?.rect ?? (tip ? tip.rect() : replayTarget?.rect() ?? target?.getBoundingClientRect())
    if ((!first && !target && !rect && !replayTarget?.reveal) || (claimed && !manual && !!active && activeFile !== undefined && activeFile !== host.file())) {
      if (claimed) close()
      else if (offered === tip) offered = undefined
      return
    }
    const inView = tip && tip.id !== 'pending' ? inDiff(rect) : visibleRect(rect)
    const side = tip && inView && rect ? sideFor(tip.id, rect) : undefined
    const block = guideBlock({
      saved: claimed || first || tip ? { mapSeen: false } : saved,
      off: off && !manual, used: !manual && !first && !tip && used, other: host.other(),
      popup: popup() ||
        !!tip && Array.from(document.querySelectorAll('.monaco-hover')).some((el) => el.checkVisibility({ visibilityProperty: true })),
      writing: host.writing(), selecting: ((!claimed || !!tip) && pressing) || host.selection(), scrolling: !claimed && !!scroll,
      inactive: document.hidden || !document.hasFocus(), outside: !inView || (!!tip && !side)
    })
    if (manual && block === 'target' && replayTarget?.reveal) {
      const reveal = replayTarget.reveal
      replayTarget = { rect: replayTarget.rect }
      const turn = superseded
      cancelReveal = reveal(() => {
        if (turn !== superseded || !cancelReveal) return
        cancelReveal = undefined
        schedule()
      })
      return
    }
    if (block) {
      if (!claimed && tip?.id === 'definition' && offered === tip) offered = undefined
      if (tip && !claimed && offered === tip && block !== 'scroll' && block !== 'writing' && block !== 'popup') offered = undefined
      return show()
    }
    if (claimed) return show(rect, content, side)
    const scope = host.scope()
    const turn = superseded
    pending = true
    void frameRequest('guide.claim', first ? { first: true } : tip ? { feature: tip.id } : {}).then((result) => {
      saved = result?.state ?? null
      if (result?.accepted && turn === superseded && !manual && (first || (tip ? !usedFeatures.has(tip.id) : !used)) && scope === host.scope()) {
        claimed = scope
        active = tip
        activeFile = tip ? host.file() : undefined
        if (offered === tip) offered = undefined
        step = first ? nextStep(0) : 0
        if (first && !step) close()
      }
    }).catch(() => { saved = null }).finally(() => {
      pending = false
      if (!watching()) popups.disconnect()
      schedule()
    })
  }

  void frameRequest('guide.state', {}).then((result) => {
    saved ??= result?.state ?? null
    if (watching()) observe()
    schedule()
  }).catch(() => {})
  onFrame('guide.claimed', ({ owner, state, used }) => {
    if (used) {
      saved = state
      usedFeatures.add(used)
      if (!manual && active?.id === used) close()
      schedule()
      return
    }
    if (owner === frame) return
    saved = state
    if (!manual) { superseded++; close() }
    schedule()
  })

  // Window capture runs before the review's Escape handlers. A dialog keeps its own Escape.
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if (!event.repeat) escaped = false
    if (shown) draw()
    if (!shown && !cancelReveal && !(event.repeat && escaped)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!event.repeat) {
      escaped = true
      close()
    }
  }, true)
  addEventListener('pointerdown', (event) => {
    pressing = !slot.contains(event.target as Node)
    schedule()
  }, true)
  for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, () => { pressing = false; schedule() }, true)
  for (const type of ['focus', 'focusin', 'focusout', 'resize', 'selectionchange', 'visibilitychange', 'compositionend', 'transitionend']) addEventListener(type, schedule, true)
  addEventListener('scroll', () => {
    if (!watching()) return
    clearTimeout(scroll)
    scroll = window.setTimeout(() => { scroll = 0; schedule() }, 150)
    schedule()
  }, { capture: true, passive: true })
  const popups = new MutationObserver(schedule)
  const observe = () => popups.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open', 'inert', 'aria-expanded'] })
  addEventListener('pagehide', () => popups.disconnect(), { once: true })

  return {
    schedule, visible: () => shown,
    canOfferDefinition(rect?: DOMRect) {
      return eligible('definition') && !offered && !host.other() && !popup() && !host.writing() && !host.selection() &&
        !pressing && !scroll && !document.hidden && document.hasFocus() && inDiff(rect) && !!sideFor('definition', rect)
    },
    offer(id: FeatureGuide, rect: Tip['rect']) {
      if (!eligible(id)) return
      offered = { id, rect, scope: host.scope() }
      schedule()
    },
    used(feature?: FeatureGuide) {
      if (feature) {
        if (active?.id === feature) close()
        if (offered?.id === feature) offered = undefined
        if (usedFeatures.has(feature) || (saved && featureSeen(saved, feature))) return
        usedFeatures.add(feature)
        void frameRequest('guide.used', { feature }).catch(() => {})
        return
      }
      if (!step && !active) close()
      if (used) return
      used = true
      void frameRequest('guide.used', {}).catch(() => {})
    },
    step: () => step,
    replay(choice: GuideChoice = 'first', target?: GuideTarget, focus?: () => void) {
      const first = choice === 'first' ? nextStep(0) : 0
      if (!first && !target) return
      close(false)
      claimed = host.scope()
      superseded++
      manual = true
      replayTarget = target
      returnFocus = focus
      if (choice !== 'first' && choice !== 'map' && target) active = { id: choice, rect: target.rect, scope: claimed }
      step = first
      observe()
      if (!focus && saved && !saved.firstSeen) {
        saved = { ...saved, firstSeen: true }
        void frameRequest('guide.used', { first: true }).catch(() => {})
      }
      schedule()
    }
  }
}
