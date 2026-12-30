/** @jsxImportSource ../vendor/react */
import { guideBlock, guideDay, type Guides } from '../src/guide'
import { t } from '../src/i18n'
import { announce } from './github'
import { GuideCard } from './guide-card'
import { frame, frameRequest, onFrame } from './pending'
import { drawSlot } from './review-root'

export function mountGuide(slot: HTMLElement, host: {
  target(): HTMLElement | null
  scope(): string
  off(): boolean
  tutorial(): boolean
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
  let said = false
  let escaped = false
  let superseded = false
  const watching = () => claimed !== undefined || !!saved && !saved.mapSeen && !used

  const schedule = () => {
    if (watching() && !pending) paint ||= requestAnimationFrame(() => { paint = 0; draw() })
  }
  function show(rect?: DOMRect) {
    if (rect || shown) drawSlot(slot, rect ? <GuideCard rect={rect} close={close} /> : null)
    shown = !!rect
    if (shown && !said) {
      said = true
      announce(`${t('order.startTitle')}. ${t('order.intro')}`, 'guide')
    }
  }
  function close() {
    claimed = undefined
    show()
    if (!watching()) popups.disconnect()
  }

  function draw() {
    if (!claimed && (!saved || saved.mapSeen || pending)) return
    const target = host.target()
    const off = host.off()
    if (!target || off || (claimed && claimed !== host.scope())) {
      if (claimed) close()
      return
    }
    if (!claimed && saved?.day === guideDay()) return
    const rect = target.getBoundingClientRect()
    const outside = !rect.width || !rect.height || rect.top < 0 || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth
    const block = guideBlock({
      saved: claimed ? { mapSeen: false } : saved,
      off, used, tutorial: host.tutorial(), other: host.other(),
      popup: !!document.querySelector(':is([role="dialog"], [role="menu"]):not([hidden], .monaco-editor *), :popover-open, .peekview-widget, .line-history:not([hidden])'),
      writing: host.writing(), selecting: (!claimed && pressing) || host.selection(), scrolling: !claimed && !!scroll,
      inactive: document.hidden || !document.hasFocus(), outside
    })
    if (block) return show()
    if (claimed) return show(rect)
    const scope = host.scope()
    pending = true
    void frameRequest('guide.claim', {}).then((result) => {
      saved = result?.state ?? null
      if (result?.accepted && !superseded && !used && scope === host.scope()) claimed = scope
    }).catch(() => { saved = null }).finally(() => {
      pending = false
      if (!watching()) popups.disconnect()
      schedule()
    })
  }

  void frameRequest('guide.state', {}).then((result) => {
    if (!superseded) saved = result?.state ?? null
    if (watching()) popups.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open', 'inert', 'aria-expanded'] })
    schedule()
  }).catch(() => {})
  onFrame('guide.claimed', ({ owner }) => {
    if (owner === frame) return
    superseded = true
    if (saved) saved = { ...saved, mapSeen: true }
    close()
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
  addEventListener('pagehide', () => popups.disconnect(), { once: true })

  return {
    schedule, visible: () => shown,
    used() {
      if (used) return
      used = true
      close()
      void frameRequest('guide.used', {}).catch(() => {})
    },
    hideForTutorial: () => show()
  }
}
