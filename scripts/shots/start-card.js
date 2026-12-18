// Harness only (scene `start`): the real editor plus PR mode's start card on top, built into .shots/main.js
// by `START=1 sh build.sh`. The card is not wired into the cursor yet (design PR 6), so this mounts it here:
// the review from the same file, a fixture start order (design §4: core change, caller, the rest), and the
// merged idle clock (src/cursor/pr-signals.ts) on real time, so the card comes up at 45 s like it will.
import '../../editor/main'
import { mountStartCard } from '../../editor/cursor/start-card'
import { PrClock } from '../../src/cursor/pr-signals'

const ORDER = [
  { path: 'src/cart.ts', reason: '핵심 변경, 스레드 2' },
  { path: 'src/checkout.ts', reason: 'cart 호출부 (새 파일)' },
  { path: 'src/text.ts', reason: '금액 표시 형식' }
]
window.__startCard = async (level) => {
  window.__startDispose?.()
  const q = new URLSearchParams(location.search)
  const review = await (await fetch(`./${q.get('file')}`)).json()
  const card = mountStartCard({
    review: () => review,
    order: () => ORDER,
    blocked: () => false,
    view: () => { const b = document.querySelector('main.diff').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } },
    // The editor's reveal (main.ts revealTarget) is wired in PR 6; here the file's section comes to the top.
    reveal: (ref) => { window.__revealed = ref; document.querySelector(`section.file[aria-label="${CSS.escape(ref.path)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
  })
  const clock = new PrClock(performance.now())
  const timer = setInterval(() => { for (const e of clock.idle(performance.now())) { window.__events = [...(window.__events ?? []), e]; card.event(e, level) } }, 100)
  window.__startStop = () => clearInterval(timer)
  window.__startDispose = () => (clearInterval(timer), card.dispose())
  // FAST=1 in the scene: the 45 s (quiet: 90 s) idle now, the same event the clock sends.
  window.__startIdle = () => card.event({ kind: 'idle', seconds: level === 'quiet' ? 90 : 45, since: 'open' }, level)
  return true
}
