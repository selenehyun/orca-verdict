// The review order: its line of steps and its map above the diff, and the groups of the files tab.
import type { PluginRequestInput } from 'orca'
import type { Review } from '../src/format'
import { codeOf, locale, t } from '../src/i18n'
import { bundlesOf, byReason, guidedReason, guideOrder, type OrderStep, readFirst, requestOrder, restoreReviewOrder, type ReviewOrder, type ReviewRule, ruleOrder, skimmed } from '../src/panel-model'
import { button, DIFF_PAD, h, inView } from './diff'
import { changedPlaces, cursor, diffEl, restore } from './main'
import type { FileRow } from './panel/panel'
import { frameRequest, onFrame, sent, store, tab } from './pending'

const GUIDE_KEY = 'verdict.reviewOrder.guide'
const MAP_BOXES = 3
/** Rules this soon after the diff is drawn, before any input, order it as if they had been there first. */
const SETTLE_MS = 1500
const short = (path: string) => path.split('/').at(-1)!
const svg = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS('http://www.w3.org/2000/svg', tag)

export function mountReviewOrder(host: {
  show(path: string, header?: boolean): void
  showFiles(): void
  draw(): void
  seen(): readonly string[]
  historicallySeen(): readonly string[]
  restored(key: string): unknown
  store(key: string, order: ReviewOrder): void
  current(): string | undefined
  expanded(): Record<string, boolean>
  expand(key: string, open: boolean): void
  map(): { open: boolean; scroll: number } | undefined
  storeMap(open: boolean, scroll: number): void
}) {
  const bar = h('section', { class: 'review-order', hidden: true, 'aria-label': t('order.title') })
  const stepsEl = h('div', { class: 'review-order-grid review-order-steps' })
  const toggle = button('', { class: 'btn sm', 'data-order-focus': 'toggle', 'aria-controls': 'review-order-map' }, () => changeMap(!open))
  const graph = h('div', { class: 'review-order-grid review-order-graph' })
  const arrows = svg('svg')
  arrows.classList.add('review-order-arrows')
  arrows.setAttribute('aria-hidden', 'true')
  const relationText = h('div', { class: 'review-order-relations', role: 'status', hidden: true })
  const clip = h('div', { class: 'review-order-clip' }, graph, relationText)
  const map = h('div', { class: 'review-order-map', id: 'review-order-map' }, clip)
  const bubble = h('div', { class: 'review-order-guide', hidden: true, role: 'group' })
  bar.append(h('div', { class: 'review-order-header' }, stepsEl, toggle), map, bubble)
  let open = false
  let key = ''
  let basis: ReviewOrder = { steps: [], features: {}, relations: [], guided: {} }
  let order = basis
  let files: Review['files'] | undefined
  let language = locale()
  let requested = ''
  let orderReason: PluginRequestInput<'review.orderStatus'>['reason'] | undefined
  let orderStarted = performance.now()
  function warnOrderRequest(error: unknown, request: 'review.order' | 'review.orderStatus' | 'review.rules', start: number, files: number) {
    const { code, message } = (error ?? {}) as { code?: string; message?: string }
    const codes = ['invalid_request', 'invalid_params', 'unknown_method', 'capability_denied', 'consent_required',
      'not_permitted', 'rate_limited', 'unavailable', 'action_failed', 'cancelled', 'timeout', 'conflict', 'too_large']
    const reason = code && codes.includes(code) ? code : 'unknown'
    // Worker errors can contain paths, upload tokens or diff text. Keep only fixed host diagnostics.
    const detail = codeOf(message) === 'handoff.olderTab' ? 'handoff.olderTab'
      : typeof message === 'string' && message === message.trim() && /^(?:host did not answer|too many calls in flight|plugin worker is not running|input(?:\.(?:author|cost|files|relations|key|language))?: Invalid input)$/.test(message)
        ? message : 'message omitted'
    console.warn(`review order: ${request} ${reason} ${Math.round(performance.now() - start)} ms ${files} files (${detail})`)
  }
  function logOrder(reason: NonNullable<typeof orderReason>, files: number) {
    if (orderReason === reason) return
    orderReason = reason
    const ms = Math.round(performance.now() - orderStarted)
    const start = performance.now()
    void frameRequest('review.orderStatus', { reason, files, ms }).catch((error: unknown) =>
      warnOrderRequest(error, 'review.orderStatus', start, files))
  }
  /** Asks again while the plugin worker is still starting. Null when it did not answer. */
  async function untilUp<T>(request: 'review.order' | 'review.rules', files: number, wanted: () => boolean, ask: () => Promise<T>) {
    for (const delay of [0, 300, 900]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      if (!wanted()) return null
      const start = performance.now()
      try {
        return await ask()
      } catch (error) {
        warnOrderRequest(error, request, start, files)
        if ((error as { code?: string } | undefined)?.code !== 'unavailable') return null
      }
    }
    return null
  }
  /** REVIEW.md as last read for this base branch, what its rules were asked for, and when they are in. */
  let guidance: { hash: string; text?: string; rules: ReviewRule[] } | undefined
  let guidanceOf = ''
  /** The last read of this base branch found no REVIEW.md, and one can be drafted. False while unknown and after a failed read. */
  let draftable = false
  let asked = ''
  let guidanceReady: Promise<void> = Promise.resolve()
  /** The key an agent was said to order by REVIEW.md, and what of ours can still wait for it: the read of the rules, the turn that refines. */
  let ordering = ''
  let rulesRead: Promise<void> | undefined
  let refining = -1
  const waits = () => !!rulesRead || refining === turn
  function ended(moved = false) {
    const shown = !!ordering
    ;[ordering, refining] = ['', -1]
    if (moved || shown) host.draw()
  }
  onFrame('review.ordering', ({ key: of }) => {
    // 400 ms, as for the rest of the sign: a faster answer is not worth a name.
    setTimeout(() => {
      if (of !== key || ordering || !waits()) return
      ordering = of
      host.draw()
    }, 400)
  })
  let touched = false
  /** When the first frame with this diff was drawn: a slow start is not time to read. */
  let drawnAt: number | undefined
  /** The order shown was not kept from an earlier visit. */
  let fresh = true
  for (const event of ['pointerdown', 'keydown', 'wheel']) addEventListener(event, () => { touched = true }, { capture: true, passive: true })
  /** The files under the eye: from the top of the diff to the first one that starts on screen. The 64 px a jump leaves above its file (scroll-padding) do not count. */
  const readFiles = () => {
    const view = diffEl.getBoundingClientRect()
    const shown = Array.from(diffEl.querySelectorAll('.file')).filter((section) => {
      const at = section.getBoundingClientRect()
      return at.bottom > view.top + 64 && at.top < view.bottom
    })
    return shown.slice(0, shown.findIndex((section) => section.getBoundingClientRect().top >= view.top) + 1 || undefined)
  }
  /** What is read: the chosen file while all of it shows, else the file at the top. */
  const reading = (chosen = host.current()) => {
    const view = diffEl.getBoundingClientRect()
    const own = inView(chosen)
    const box = own?.getBoundingClientRect()
    return box && box.top >= view.top && box.bottom <= view.bottom ? own : readFiles()[0]
  }
  /** The rows that keep their place when a late answer arrives: seen, chosen, or being read. */
  const pinnedRows = (chosen = currentPath()) =>
    new Set([...host.historicallySeen(), ...host.seen(), chosen ?? '', ...readFiles().map((section) => section.getAttribute('aria-label') ?? '')])
  /** The skim files that were pinned when their first such entry came: they keep that step until the review is next opened. */
  const held = new Set<string>()
  /** Never in skim: files with a finding or a Changed behavior entry, but for the held ones. */
  function keptUp(r: Review) {
    const keep = new Set([...r.findings.map(({ file }) => file), ...changedPlaces().map(({ path }) => path)])
    const late = skimmed(order).filter((path) => keep.has(path) && !held.has(path))
    // The file chosen at the last draw: the new finding may have become the current one since. None before the first draw: nobody reads yet.
    const pinned = late.length && lastCurrent !== undefined ? pinnedRows(lastCurrent) : nobody
    for (const path of late) if (pinned.has(path)) held.add(path)
    for (const path of held) keep.delete(path)
    return keep
  }
  const nobody: ReadonlySet<string> = new Set()
  /** Takes files out of skim that got such an entry since. Whether any moved. */
  function lift(r: Review) {
    if (files !== r.files) return false
    const skims = skimmed(order)
    if (!skims.length) return false
    const keep = keptUp(r)
    const only = new Set(skims.filter((path) => keep.has(path)))
    if (!only.size) return false
    order = guideOrder(order, r.files, locale(), { rules: guidance?.rules ?? [], keep, pinned: nobody, only })
    host.store(key, order)
    return true
  }
  async function readGuidance(r: Review, ask: boolean, cost?: string) {
    const at = key
    const author = r.createdBy?.agent
    const { owner, repo, baseSha, baseRef } = r.github ?? {}
    const input: PluginRequestInput<'review.rules'> = {
      key: at, ask, ...(owner && repo && baseSha ? { github: { owner, repo, baseSha, ...(baseRef ? { baseRef } : {}) } } : r.repo ? { base: r.repo.base } : {}),
      ...(author === undefined ? {} : { author }), ...(cost === undefined ? {} : { cost })
    }
    const read = await untilUp('review.rules', r.files.length, () => at === key, () => tab('review.rules', input, { timeoutMs: 28_000 }))
    // Unread, or read without an answer from the agent: the order stays, and the next open asks again.
    if (at !== key) return
    if (draftable !== !!read?.draftable) (draftable = !draftable), host.draw()
    if (!read || !files) return
    const same = () => (order.review ?? '') === read.hash
    const early = fresh && !touched && (drawnAt === undefined || performance.now() - drawnAt < SETTLE_MS)
    // A jump under way, or the old place being put back, would end off its file when others land above it: late rules wait until the diff is at rest.
    for (let from; read.rules && !same() && !early && (restore || from !== diffEl.scrollTop);) {
      from = diffEl.scrollTop
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    if (at !== key || !files) return
    // Not before the wait: a review written meanwhile would be ordered by the rules with nothing held.
    guidance = { hash: read.rules ? read.hash : '', text: read.text, rules: read.rules ?? [] }
    if (!read.rules || same()) return
    // The chosen file and the files under the eye keep their step. What is read stays where it is on screen.
    const chosen = host.current() ?? ''
    const pinned = pinnedRows(chosen)
    order = { ...guideOrder(order, files, locale(), { rules: read.rules, keep: keptUp(r), pinned: early ? nobody : pinned }), review: read.hash, unrefined: true }
    requested = ''
    host.store(at, order)
    // By hand: the browser does not hold the place at the very top.
    const section = early ? undefined : reading(chosen)
    const y = section?.getBoundingClientRect().top ?? 0
    host.draw()
    const moved = section ? section.getBoundingClientRect().top - y : 0
    if (Math.abs(moved) > 1) diffEl.scrollTop += moved
  }
  /** The per-change refinement, on top of the rules. */
  function refine(r: Review, head: string, own: number, cost?: string) {
    if (own !== turn) return
    const initial = order
    const { text, rules = [] } = guidance ?? {}
    // Without rules this refinement is not made from REVIEW.md.
    if (!text || !rules.length) ended()
    const byPath = new Map(r.files.map((file) => [file.path, file]))
    const input = initial.steps.flatMap(({ id, paths }) => paths.map((path) => ({
      path, step: id, excerpt: (byPath.get(path)?.hunks?.flatMap(({ lines }) => lines.filter(({ type }) => type !== 'ctx').slice(0, 5).map(({ type, text }) => `${type}: ${text.slice(0, 100)}`)).slice(0, 5).join('\n') ?? '')
    })))
    void requestOrder(initial, async () => {
      const author = r.createdBy?.agent
      const payload = {
        key: head, ...(text && rules.length ? { guide: text } : {}), language: locale(), files: input, relations: initial.relations.slice(0, 250),
        ...(author === undefined ? {} : { author }), ...(cost === undefined ? {} : { cost })
      }
      const answer = await untilUp('review.order', input.length, () => own === turn && cursor?.orderMode() === 'enabled',
        () => sent('review.order', payload, { timeoutMs: 28_000, signal: AbortSignal.timeout(30_000) }))
      return answer?.result
    }, pinnedRows, (only, pinned) =>
      guideOrder(initial, r.files, locale(), { rules, keep: new Set([...keptUp(r), ...only]), pinned, only })).then((refined) => {
      if (own !== turn) return
      const moved = refined !== initial
      if (moved) {
        order = refined
        host.store(head, order)
      }
      ended(moved)
    })
  }
  let turn = 0
  let done: boolean | undefined
  let guide: 'offer' | 'start' | undefined
  let eligible = false
  let guidePoint: HTMLElement | undefined
  let mapBoxes = new Map<string, HTMLElement>()
  let pendingScroll: string | undefined
  let lastCurrent: string | undefined
  let visibleFile: string | undefined
  const storeMap = (next: boolean) => host.storeMap(next, open ? clip.scrollTop : host.map()?.scroll ?? 0)
  clip.addEventListener('scroll', () => {
    if (open && clip.scrollTop !== host.map()?.scroll) storeMap(true)
  }, { passive: true })

  function endGuide() {
    done = true
    guide = undefined
    void store(GUIDE_KEY, true).catch(() => {})
  }

  function changeMap(next: boolean) {
    if (guide === 'offer' && next) {
      endGuide()
      guide = 'start'
    } else if (guide === 'start') guide = undefined
    storeMap(next)
    open = next
    map.classList.add('animate')
    host.draw()
    toggle.focus({ preventScroll: true })
  }

  orca.storage.onDidChange(({ key }) => {
    if (key !== GUIDE_KEY || done) return
    void orca.storage.get(GUIDE_KEY).then((value) => {
      if (value !== true) return
      done = true
      if (guide === 'offer') guide = undefined
      host.draw()
    }).catch(() => {})
  })
  void orca.storage.get(GUIDE_KEY).catch(() => null).then((value) => {
    if (done === undefined) done = value === true
    host.draw()
  })

  const currentPath = () => host.current() ?? order.steps[0]?.paths[0]
  const seen = () => new Set(host.seen())
  const count = (paths: string[], looked: Set<string>) => paths.filter((path) => looked.has(path)).length
  const grouped = (step: OrderStep) => bundlesOf(step, order)
  const first = (paths: string[], looked: Set<string>) => paths.find((path) => !looked.has(path)) ?? paths[0]
  const stepKey = (step: OrderStep) => `step:${step.id}`
  /** One line for the whole step: the project's reason only when it is about every file in it. */
  const stepReason = (step: OrderStep) => guidedReason(order, step.paths) ?? (step.paths.some((path) => order.guided[path] !== undefined) ? step.name : step.reason)
  const bundleKey = (step: OrderStep, name: string, paths: string[]) => [stepKey(step), name, guidedReason(order, paths)].filter((part) => part !== undefined).join(':')

  let pointerPreview = false
  function drawArrows() {
    if (!open || !graph.isConnected) return
    const hover = graph.querySelector('.review-order-box:hover')
    const override = pointerPreview ? hover : graph.querySelector('.review-order-box:focus-visible') ?? hover
    const reading = visibleFile ?? currentPath()
    const active = override ?? mapBoxes.get(reading ?? '')
    const connections = new Map<HTMLElement, Set<HTMLElement>>()
    const related = new Set<HTMLElement>()
    for (const [source, target] of basis.relations) {
      const from = mapBoxes.get(source)
      const to = mapBoxes.get(target)
      if (!from || !to || from === to || (override ? active !== from && active !== to : reading !== source && reading !== target)) continue
      const targets = connections.get(from) ?? new Set<HTMLElement>()
      targets.add(to)
      connections.set(from, targets)
      related.add(from === active ? to : from)
    }
    for (const box of new Set(mapBoxes.values())) box.classList.toggle('related', related.has(box))
    const narrow = graph.clientWidth < 140 * order.steps.length + 64
    graph.classList.toggle('narrow', narrow)
    arrows.replaceChildren()
    const edges = [...connections].flatMap(([from, targets]) => [...targets].map((to) => ({ from, to })))
    const label = (box: HTMLElement) => box.querySelector('span')?.textContent ?? ''
    const message = narrow ? edges.map(({ from, to }) => `${label(from)} → ${label(to)}`).join(' · ') : ''
    relationText.hidden = !message
    if (relationText.textContent !== message) relationText.textContent = message
    if (narrow) return
    const bounds = graph.getBoundingClientRect()
    const heads = new Set<string>()
    for (const { from, to } of edges) {
      const a = from.getBoundingClientRect()
      const b = to.getBoundingClientRect()
      const sameColumn = Math.abs(a.left - b.left) < 1
      const right = a.left <= b.left
      const side = right ? 1 : -1
      const intoLeft = right && !sameColumn
      const start = (right ? a.right : a.left) - bounds.left + 4 * side
      const end = (intoLeft ? b.left - 4 : b.right + 4) - bounds.left
      const y1 = a.top - bounds.top + a.height / 2
      const y2 = b.top - bounds.top + b.height / 2
      const bend = sameColumn ? start + 12 : (start + end) / 2
      const top = from === active ? 6 : 13
      const path = svg('path')
      // Every connector shares the active box. Its outgoing and incoming branches use separate rails.
      path.setAttribute('d', Math.abs(start - end) > 72
        ? `M${start} ${y1} H${start + 13 * side} V${top} H${end - 13 * side} V${y2} H${end}`
        : `M${start} ${y1} H${bend} V${y2} H${end}`)
      arrows.append(path)
      const tip = `${end} ${y2}`
      if (heads.has(tip)) continue
      heads.add(tip)
      const tail = end + (intoLeft ? -6 : 6)
      const head = svg('path')
      head.classList.add('head')
      head.setAttribute('d', `M${tail} ${y2 - 4} L${tip} L${tail} ${y2 + 4}`)
      arrows.append(head)
    }
  }

  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) {
    graph.addEventListener(event, (e) => {
      if (event === 'pointerover') pointerPreview = true
      if (event === 'focusin' && (e.target as Element).matches(':focus-visible')) pointerPreview = false
      requestAnimationFrame(drawArrows)
    })
  }

  let graphWidth = 0
  const size = new ResizeObserver(() => {
    if (graphWidth === graph.clientWidth) return
    graphWidth = graph.clientWidth
    drawArrows()
  })
  size.observe(graph)
  addEventListener('pagehide', () => size.disconnect(), { once: true })

  function draw() {
    const focused = document.activeElement instanceof HTMLElement && bar.contains(document.activeElement) ? document.activeElement.dataset.orderFocus : undefined
    const current = currentPath()
    if (lastCurrent !== current) visibleFile = undefined
    lastCurrent = current
    const reading = visibleFile ?? current
    const looked = seen()
    bar.hidden = order.steps.length < 2
    bar.setAttribute('aria-label', t('order.title'))
    guidePoint = undefined
    if (bar.hidden) return
    const active = order.steps.find(({ paths }) => current && paths.includes(current)) ?? order.steps[0]
    bar.style.setProperty('--review-order-cols', String(order.steps.length))
    toggle.textContent = open ? t('order.collapse') : t('order.expand')
    toggle.setAttribute('aria-expanded', String(open))
    const number = (step: OrderStep) => count(step.paths, looked) === step.paths.length ? '✓' : String(order.steps.indexOf(step) + 1)
    stepsEl.replaceChildren(...order.steps.map((step) => {
      const progress = `${count(step.paths, looked)}/${step.paths.length}`
      const selected = step === active
      return button([
        h('span', { class: `review-order-number${number(step) === '✓' ? ' done' : ''}`, 'aria-hidden': 'true' }, number(step)),
        h('span', { class: 'review-order-name' }, step.name),
        h('span', { class: 'review-order-count' }, progress),
        selected && current && step.paths.includes(current) ? h('span', { class: 'review-order-file', title: current }, short(current)) : null
      ], { class: 'review-order-step', 'aria-current': selected ? 'step' : 'false', 'aria-label': `${step.name} ${progress}${selected && current ? `, ${short(current)}` : ''}`, title: stepReason(step), 'data-order-focus': stepKey(step) }, () => {
        const path = first(step.paths, looked)
        if (path) host.show(path)
      })
    }))
    map.classList.toggle('open', open)
    map.inert = !open
    if (open) {
      mapBoxes = new Map()
      const names = new Map<string, number>()
      for (const { paths } of order.steps) for (const path of paths) {
        const name = short(path)
        names.set(name, (names.get(name) ?? 0) + 1)
      }
      const mapScroll = host.map()?.scroll ?? 0
      graph.replaceChildren(arrows, ...order.steps.map((step) => {
        const bundles = grouped(step)
        const hidden = bundles.slice(MAP_BOXES)
        const entries = bundles.length ? bundles.slice(0, MAP_BOXES) : step.paths.map((path) => ({ name: names.get(short(path)) === 1 ? short(path) : path.split('/').slice(-2).join('/'), paths: [path] }))
        if (hidden.length) entries.push({ name: t('order.more', { n: hidden.length }), paths: hidden.flatMap(({ paths }) => paths) })
        return h('div', { class: 'review-order-column' }, ...entries.map(({ name, paths }, index) => {
          const currentBox = !!reading && paths.includes(reading)
          const checked = count(paths, looked)
          const state = currentBox ? t('order.current') : checked === paths.length ? t('order.viewed') : ''
          const detail = bundles.length ? `${checked}/${paths.length}${state ? ` · ${state}` : ''}` : state
          const box = button([h('span', {}, name), detail ? h('small', {}, detail) : null], {
            class: `review-order-box${checked === paths.length ? ' done' : ''}`, 'aria-current': String(currentBox),
            'aria-label': detail ? `${name}, ${detail}` : name,
            title: bundles.length ? name : paths[0], 'data-order-focus': bundles.length ? bundleKey(step, index === MAP_BOXES ? '' : name, paths) : `file:${paths[0]}`
          }, () => {
            const path = first(paths, looked)
            if (!path) return
            const bundle = bundles.find(({ paths }) => paths.includes(path))
            if (bundle) {
              host.expand(stepKey(step), true)
              pendingScroll = bundleKey(step, bundle.name, bundle.paths)
              host.expand(pendingScroll, true)
              host.showFiles()
            }
            host.show(path, true)
          })
          box.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || event.defaultPrevented || event.altKey) return
            event.preventDefault()
            if (!event.repeat) box.click()
          })
          for (const path of paths) mapBoxes.set(path, box)
          return box
        }))
      }))
      drawArrows()
      if (clip.scrollTop !== mapScroll) clip.scrollTop = mapScroll
    }
    const leading = order.steps[0]!
    const path = leading.paths[0]!
    const offer = guide === 'offer'
    const target = eligible && (offer ? toggle : guide === 'start' && mapBoxes.get(path))
    bubble.hidden = !target
    if (target) {
      guidePoint = target
      bubble.replaceChildren(
        h('strong', {}, offer ? t('order.startTitle') : short(path)),
        h('p', {}, offer ? t('order.intro') : guidedReason(order, [path]) ?? leading.reason),
        h('div', { class: 'review-order-guide-actions' },
          button(offer ? t('order.show') : t('order.start'), { class: 'btn sm review-order-guide-primary', 'data-order-focus': 'guide-action' }, () => {
            if (offer) {
              changeMap(true)
              bubble.querySelector('button')?.focus({ preventScroll: true })
              return
            }
            endGuide()
            storeMap(false)
            open = false
            host.show(path)
            toggle.focus()
          }),
          offer ? button(t('order.later'), { class: 'btn sm', 'data-order-focus': 'guide-later' }, () => {
            endGuide()
            host.draw()
            toggle.focus()
          }) : null))
      const rect = target.getBoundingClientRect()
      bubble.style.top = `${rect.bottom + 12}px`
      bubble.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - bubble.offsetWidth - 8))}px`
    }
    if (focused) bar.querySelector<HTMLElement>(`[data-order-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  }

  return {
    bar,
    redraw: draw,
    reading,
    lift,
    followScroll() {
      if (!open || diffEl.hidden) return
      const top = diffEl.getBoundingClientRect().top + DIFF_PAD + 1
      const file = Array.from(diffEl.querySelectorAll('.file')).find((section) => section.getBoundingClientRect().bottom >= top)
      const path = file?.getAttribute('aria-label') ?? undefined
      if (path === visibleFile || !path) return
      visibleFile = path
      draw()
    },
    point: () => guidePoint,
    first: () => readFirst(order),
    orderedFiles(r: Review) {
      const ordered = files === r.files ? order : ruleOrder(r.files, locale(), keptUp(r))
      const byPath = new Map(r.files.map((file) => [file.path, file]))
      return ordered.steps.flatMap(({ paths }) => paths.flatMap((path) => byPath.get(path) ?? []))
    },
    update(r: Review, head: string, cursorMode: 'loading' | 'off' | 'enabled', hasSource: boolean, cursorReady: boolean, cost?: string) {
      if (key !== head) {
        // Another review, not a new diff of the one on screen.
        if (JSON.parse(key || '[]')[0] !== JSON.parse(head)[0]) (held.clear(), (lastCurrent = undefined))
        key = head
        ordering = ''
        touched = false
        const base = JSON.stringify([r.github?.owner, r.github?.repo, r.github?.baseRef, r.repo?.base])
        if (guidanceOf !== base) (guidance = undefined), (draftable = false)
        guidanceOf = base
        orderReason = undefined
        orderStarted = performance.now()
        drawnAt = undefined
        requestAnimationFrame(() => { if (key === head) drawnAt ??= performance.now() })
        turn++
        files = undefined
        open = host.map()?.open === true
        map.classList.remove('animate')
        visibleFile = undefined
        guide = undefined
      }
      if (files !== r.files || language !== locale()) {
        if (files && (files.length !== r.files.length || files.some((file, i) => file.path !== r.files[i]?.path))) {
          requested = ''
          turn++
        }
        files = r.files
        language = locale()
        basis = ruleOrder(files, locale(), keptUp(r))
        if (guidance) basis = { ...guideOrder(basis, files, locale(), { rules: guidance.rules, keep: keptUp(r), pinned: nobody }), review: guidance.hash }
        if (requested !== key) {
          const saved = restoreReviewOrder(basis, host.restored(key), locale())
          order = saved ?? basis
          fresh = !saved
          if (!saved && guidance?.rules.length) host.store(key, order)
          if (saved && !saved.unrefined) {
            requested = key
            logOrder('restored', r.files.length)
          }
        }
      }
      lift(r)
      eligible = cursorReady
      const asking = `${key}\n${cursorMode}`
      if (asked !== asking && cursorMode !== 'loading' && hasSource && basis.steps.length) {
        asked = asking
        const read = rulesRead = guidanceReady = readGuidance(r, cursorMode === 'enabled', cost)
        // A refinement that follows ends the wait itself, so the name does not blink between the two.
        const over = (failed: boolean) => {
          if (rulesRead !== read) return
          rulesRead = undefined
          if (failed || refining !== turn) ended()
        }
        void read.then(() => over(false), () => over(true))
      }
      if (eligible && done === false && basis.steps.length > 1 && !guide && !host.map()) guide = 'offer'
      draw()
      if (requested === key || cursorMode === 'loading') return
      if (cursorMode === 'off') return logOrder('cursor_off', r.files.length)
      if (!hasSource) return logOrder('workspace_pending', r.files.length)
      if (!basis.steps.length) return logOrder('empty_diff', r.files.length)
      if (r.repo && !r.files.every((file) => file.hunks)) return logOrder('diff_pending', r.files.length)
      requested = key
      const own = refining = ++turn
      void guidanceReady.then(() => refine(r, head, own, cost))
    },
    draftable: () => draftable,
    /** An agent is working on the order made from REVIEW.md. */
    ordering: () => !!ordering && waits(),
    groups(rows: FileRow[], tree: (rows: FileRow[], directories?: boolean) => HTMLElement) {
      const byPath = new Map(rows.map((row) => [row.path, row]))
      const current = currentPath()
      const looked = seen()
      const expanded = host.expanded()
      const renderPaths = (paths: string[], directories = true) => tree(paths.flatMap((path) => byPath.get(path) ?? []), directories)
      const disclosure = (id: string, name: string, paths: string[], children: () => HTMLElement[], reason?: string) => {
        // What the project wants read first is open until it is seen, also when it came late.
        const isOpen = expanded[id] ?? ((!!current && paths.includes(current)) || (id === 'step:-1' && paths.some((path) => !looked.has(path))))
        const node = h('div', { class: 'review-order-group', 'data-order-group': id },
          button([h('span', { 'aria-hidden': 'true' }, isOpen ? '▾' : '▸'), h('span', {}, name), h('small', {}, `${count(paths, looked)}/${paths.length}`)], {
            class: 'review-order-disclosure', 'aria-expanded': String(isOpen), title: reason ?? name
          }, () => {
            host.expand(id, !isOpen)
            host.draw()
            document.querySelector<HTMLElement>(`[data-order-group="${CSS.escape(id)}"] > button`)?.focus({ preventScroll: true })
          }))
        if (isOpen) node.append(...children())
        return node
      }
      if (!order.steps.length) return tree(rows)
      const group = h('div', { class: 'review-order-groups' }, ...order.steps.map((step) => {
        const bundles = grouped(step)
        const why = (reason = step.reason) => reason ? [h('p', {}, reason)] : []
        return disclosure(stepKey(step), step.name, step.paths, () => bundles.length
          ? byReason(order, bundles, ({ paths }) => paths[0]!).flatMap(({ reason, items }) => [...why(reason),
            h('div', { class: 'review-order-bundles' }, ...items.map(({ name, paths }) => disclosure(bundleKey(step, name, paths), name, paths, () => [renderPaths(paths, false)])))])
          : byReason(order, step.paths, (path) => path).flatMap(({ reason, items }) => [...why(reason), renderPaths(items)]), stepReason(step))
      }))
      if (pendingScroll) {
        const target = group.querySelector<HTMLElement>(`[data-order-group="${CSS.escape(pendingScroll)}"]`)
        if (target) {
          pendingScroll = undefined
          requestAnimationFrame(() => {
            const list = target.closest<HTMLElement>('.plist')
            const header = target.firstElementChild
            if (!list || !header) return
            const rect = header.getBoundingClientRect()
            const y = rect.top - list.getBoundingClientRect().top
            list.scrollTop += y < 0 ? y : Math.max(0, y + rect.height - list.clientHeight)
          })
        }
      }
      return group
    }
  }
}
