/** @jsxImportSource ../vendor/react */
import { guideBlock, guideDay, type Guides } from '../src/guide'
import { t } from '../src/i18n'
import { announce } from './github'
import { GuideCard } from './guide-card'
import { frame, frameRequest, onFrame } from './pending'
import { drawSlot } from './review-root'

export function mountGuide(slot: HTMLElement, host: {
  overlaysChanged(): void
  target(): HTMLElement | null
  scope(): string
  off(): boolean
  first(step: number): { rect?: DOMRect; title: string; text: string }
  resumed(): void
  other(): boolean
  writing(): boolean
  selection(): boolean
}) {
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
  let manual = false
  let escaped = false
  let superseded = 0
  const watching = () => claimed !== undefined || !!saved && (!saved.firstSeen || (!saved.mapSeen && !used))
  const visibleRect = (r?: DOMRect): r is DOMRect => !!r?.width && !!r.height && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth
  const nextStep = (from: number) => {
    for (let i = from + 1; i <= 3; i++) if (visibleRect(host.first(i).rect)) return i
    return 0
  }

  const schedule = () => {
    if (watching() && !pending) paint ||= requestAnimationFrame(() => { paint = 0; draw() })
  }
  function show(rect?: DOMRect, first?: { title: string; text: string }) {
    const next = first && nextStep(step)
    if (rect || shown) {
      drawSlot(slot, rect ? <GuideCard rect={rect} close={close} {...(first && { ...first, step, next: next ? advance : undefined })} /> : null)
      host.overlaysChanged()
    }
    shown = !!rect
    const id = first ? String(step) : 'map'
    if (shown && said !== id) {
      said = id
      announce(first ? `${first.title}. ${first.text}` : `${t('order.startTitle')}. ${t('order.intro')}`, 'guide')
    }
  }
  function close() {
    const had = claimed !== undefined
    claimed = undefined
    step = 0
    manual = false
    said = ''
    show()
    if (!watching()) popups.disconnect()
    if (had) requestAnimationFrame(host.resumed)
  }
  function advance() {
    step = nextStep(step)
    if (step) draw()
    else close()
  }

  function draw() {
    if (!claimed && (!watching() || pending || saved?.day === guideDay())) return
    const off = host.off()
    if (off && !manual) {
      if (claimed) close()
      return
    }
    const first = claimed ? step : !saved?.firstSeen ? nextStep(0) : 0
    if (!claimed && !saved?.firstSeen && !first) return
    const target = first ? undefined : host.target()
    if ((!first && !target) || (claimed && claimed !== host.scope())) {
      if (claimed) close()
      return
    }
    const content = first ? host.first(first) : undefined
    const rect = first ? content?.rect : target?.getBoundingClientRect()
    const block = guideBlock({
      saved: claimed || first ? { mapSeen: false } : saved,
      off: off && !manual, used: !first && used, other: host.other(),
      popup: !!document.querySelector(':is([role="dialog"], [role="menu"]):not([hidden], .monaco-editor *), :popover-open, .peekview-widget, .line-history:not([hidden])'),
      writing: host.writing(), selecting: (!claimed && pressing) || host.selection(), scrolling: !claimed && !!scroll,
      inactive: document.hidden || !document.hasFocus(), outside: !visibleRect(rect)
    })
    if (block) return show()
    if (claimed) return show(rect, content)
    const scope = host.scope()
    const turn = superseded
    pending = true
    void frameRequest('guide.claim', first ? { first: true } : {}).then((result) => {
      saved = result?.state ?? null
      if (result?.accepted && turn === superseded && !manual && (first || !used) && scope === host.scope()) {
        claimed = scope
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
    if (!superseded) saved = result?.state ?? null
    if (watching()) observe()
    schedule()
  }).catch(() => {})
  onFrame('guide.claimed', ({ owner, state }) => {
    if (owner === frame) return
    superseded++
    saved = state
    if (!manual) close()
    schedule()
  })

  // Window capture runs before the review's Escape handlers. A dialog keeps its own Escape.
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if (!event.repeat) escaped = false
    if (shown) draw()
    if (!shown && !(event.repeat && escaped)) return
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
    used() {
      if (used) return
      used = true
      if (!step) close()
      void frameRequest('guide.used', {}).catch(() => {})
    },
    step: () => step,
    replay() {
      const first = nextStep(0)
      if (!first) return
      show()
      claimed = host.scope()
      superseded++
      manual = true
      step = first
      said = ''
      observe()
      if (saved && !saved.firstSeen) {
        saved = { ...saved, firstSeen: true }
        void frameRequest('guide.used', { first: true }).catch(() => {})
      }
      schedule()
    }
  }
}
