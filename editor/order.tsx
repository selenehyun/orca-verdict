/** @jsxImportSource ../vendor/react */
// The review order: its line of steps and its map above the diff, and the groups of the files tab.
import type { PluginRequestInput } from 'orca'
import { createRef, type CSSProperties, Fragment, type ReactNode } from '../vendor/react/react.js'
import type { Review } from '../src/format'
import { codeOf, locale, t } from '../src/i18n'
import { bundlesOf, byReason, fileTreeOf, type FileTreeNode, guidedReason, guideOrder, type OrderStep, readFirst, requestOrder, restoreReviewOrder, type ReviewOrder, type ReviewRule, ruleOrder, skimmed } from '../src/panel-model'
import { DIFF_PAD, inView } from './diff'
import { FoldArrow } from './icons'
import { changedPlaces, cursor, diffEl, restore } from './main'
import { type FileRow, moveRows, revealListRow } from './panel/panel'
import { frameRequest, onFrame, sent, tab } from './pending'
import { drawSlot } from './review-root'

const MAP_BOXES = 3
/** Rules this soon after the diff is drawn, before any input, order it as if they had been there first. */
const SETTLE_MS = 1500
const short = (path: string) => path.split('/').at(-1)!
const svg = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS('http://www.w3.org/2000/svg', tag)

/** `slot`: the element the line of steps and the map are drawn in. */
export function mountReviewOrder(slot: HTMLElement, host: {
  filesTree(): boolean
  show(path: string, header?: boolean): void
  showFiles(): void
  draw(): void
  /** Whether `draw` waits for a pointer press in the map to end: it would replace the button, and the browser would send no click. */
  waits(draw: () => void): boolean
  seen(): readonly string[]
  historicallySeen(): readonly string[]
  restored(key: string): unknown
  store(key: string, order: ReviewOrder): void
  current(): string | undefined
  expanded(): Record<string, boolean>
  expand(key: string, open: boolean): void
  map(): { open: boolean; scroll: number } | undefined
  storeMap(open: boolean, scroll: number): void
  usedMap(): void
}) {
  let made = 0
  const toggle = createRef<HTMLButtonElement>()
  const clip = createRef<HTMLDivElement>()
  const graph = createRef<HTMLDivElement>()
  const arrows = createRef<SVGSVGElement>()
  const relationText = createRef<HTMLDivElement>()
  /** The map glides open and shut only at a press. */
  let animate = false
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
  /** The last read of this base branch found no REVIEW.md and one can be drafted (`new`), or found one (`add`). Undefined while unknown and after a failed read. */
  let draftable: 'new' | 'add' | undefined
  let asked: { key: string } | undefined
  let guidanceReady: Promise<void> = Promise.resolve()
  /** The key an agent was said to order by REVIEW.md, and what of ours can still wait for it: the read of the rules, the turn that refines. */
  let ordering = ''
  let rulesRead: Promise<void> | undefined
  let refining = -1
  /** The turn whose order is still being made. */
  let making = -1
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
    const mine = asked
    const stale = () => at !== key || mine !== asked // another diff, or the guide went on or off: that one reads for itself
    const author = r.createdBy?.agent
    const { owner, repo, baseSha, baseRef } = r.github ?? {}
    const input: PluginRequestInput<'review.rules'> = {
      key: at, ask, ...(owner && repo && baseSha ? { github: { owner, repo, baseSha, ...(baseRef ? { baseRef } : {}) } } : r.repo ? { base: r.repo.base } : {}),
      ...(author === undefined ? {} : { author }), ...(cost === undefined ? {} : { cost })
    }
    const read = await untilUp('review.rules', r.files.length, () => !stale(), () => tab('review.rules', input, { timeoutMs: 28_000 }))
    // Unread, or read without an answer from the agent: the order stays, and the next open asks again.
    if (stale()) return
    const can = read?.draftable ? 'new' : read?.text ? 'add' : undefined
    // The header also shows a search while its menu is closed.
    if (draftable !== can) (draftable = can), host.draw()
    if (!read || !files) return
    const same = () => (order.review ?? '') === read.hash
    const early = fresh && !touched && (drawnAt === undefined || performance.now() - drawnAt < SETTLE_MS)
    // A jump under way, or the old place being put back, would end off its file when others land above it: late rules wait until the diff is at rest.
    for (let from; read.rules && !same() && !early && (restore || from !== diffEl.scrollTop);) {
      from = diffEl.scrollTop
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    if (stale() || !files) return
    // Not before the wait: a review written meanwhile would be ordered by the rules with nothing held.
    guidance = { hash: read.rules ? read.hash : '', text: read.text, rules: read.rules ?? [] }
    if (!read.rules || same()) return
    // The chosen file and the files under the eye keep their step. What is read stays where it is on screen.
    const chosen = host.current() ?? ''
    const pinned = pinnedRows(chosen)
    moveRows(undefined, 'files')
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
      making = -1
      const moved = refined !== initial
      if (moved) {
        moveRows(undefined, 'files')
        order = refined
        host.store(head, order)
      }
      ended(moved)
    })
  }
  let turn = 0
  let mapBoxes = new Map<string, HTMLElement>()
  let pendingScroll: { folderGroup: string } | { file: string } | undefined
  let lastCurrent: string | undefined
  let visibleFile: string | undefined
  /** The open map's scroll as last drawn or seen. */
  let mapTop: number | undefined
  /** Stores a scroll of the person's, also before its event. One that only went down to the end of a map that got shorter is the
   *  browser's: the stored place stays, for when the map is longer again. */
  function keepMapScroll() {
    if (!open || mapTop === undefined) return
    const { scrollTop, scrollHeight, clientHeight } = clip.current!
    const theirs = scrollTop > mapTop || (scrollTop < mapTop && scrollTop < scrollHeight - clientHeight - 1)
    mapTop = scrollTop
    if (theirs) host.storeMap(true, scrollTop)
  }
  const storeMap = (next: boolean) => {
    keepMapScroll()
    host.storeMap(next, host.map()?.scroll ?? 0)
  }

  function changeMap(next: boolean) {
    if (next) host.usedMap()
    storeMap(next)
    open = next
    animate = true
    host.draw()
    toggle.current!.focus({ preventScroll: true })
  }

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
  /** The lines go by where the boxes are on the page, so they are drawn after React has drawn those: what is in `arrows` and
   *  `relationText`, and the classes `narrow` and `related`, are this function's. */
  function drawArrows() {
    const map = graph.current
    if (!open || !map || !arrows.current) return
    const hover = map.querySelector('.review-order-box:hover')
    const override = pointerPreview ? hover : map.querySelector('.review-order-box:focus-visible') ?? hover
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
    const narrow = map.clientWidth < 140 * order.steps.length + 64
    map.classList.toggle('narrow', narrow)
    arrows.current.replaceChildren()
    const edges = [...connections].flatMap(([from, targets]) => [...targets].map((to) => ({ from, to })))
    const label = (box: HTMLElement) => box.querySelector('span')?.textContent ?? ''
    const message = narrow ? edges.map(({ from, to }) => `${label(from)} → ${label(to)}`).join(' · ') : ''
    const relation = relationText.current!
    relation.hidden = !message
    if (relation.textContent !== message) relation.textContent = message
    if (narrow) return
    const bounds = map.getBoundingClientRect()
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
      arrows.current.append(path)
      const tip = `${end} ${y2}`
      if (heads.has(tip)) continue
      heads.add(tip)
      const tail = end + (intoLeft ? -6 : 6)
      const head = svg('path')
      head.classList.add('head')
      head.setAttribute('d', `M${tail} ${y2 - 4} L${tip} L${tail} ${y2 + 4}`)
      arrows.current.append(head)
    }
  }

  let graphWidth = 0
  let graphSize: ResizeObserver | undefined
  addEventListener('pagehide', () => graphSize?.disconnect(), { once: true })
  function watchWidth(map: HTMLElement) {
    graphWidth = 0
    const size = new ResizeObserver(() => {
      if (graphWidth === map.clientWidth) return
      graphWidth = map.clientWidth
      drawArrows()
    })
    graphSize = size
    size.observe(map)
  }

  // What the last draw put in the bar: the map keeps its boxes while it is shut.
  let steps: ReactNode
  let columns: ReactNode
  /** The bar, the toggle and the map with its scroll stay; the steps and boxes are new at each draw (the key). */
  function show(hidden: boolean) {
    const before = graph.current
    const arrowsSoon = () => void requestAnimationFrame(drawArrows)
    drawSlot(slot,
      <section className="review-order" hidden={hidden} aria-label={t('order.title')} style={{ '--review-order-cols': String(order.steps.length) } as CSSProperties}>
        <div className="review-order-header">
          <div className="review-order-grid review-order-steps">{steps}</div>
          <button ref={toggle} type="button" className="btn sm" data-order-focus="toggle" aria-controls="review-order-map" aria-expanded={open} onClick={() => changeMap(!open)}>{open ? t('order.collapse') : t('order.expand')}</button>
        </div>
        <div className={`review-order-map${animate ? ' animate' : ''}${open ? ' open' : ''}`} id="review-order-map" inert={!open}>
          <div ref={clip} className="review-order-clip" onScroll={keepMapScroll}>
            <div ref={graph} className="review-order-grid review-order-graph" onPointerOver={() => { pointerPreview = true; arrowsSoon() }} onPointerOut={arrowsSoon} onFocus={(e) => {
              if (e.target.matches(':focus-visible')) pointerPreview = false
              arrowsSoon()
            }} onBlur={arrowsSoon}>
              {columns && <svg ref={arrows} className="review-order-arrows" aria-hidden="true" />}
              {columns}
            </div>
            <div ref={relationText} className="review-order-relations" role="status" hidden />
          </div>
        </div>
      </section>
    )
    if (graph.current !== before) {
      graphSize?.disconnect()
      if (graph.current) watchWidth(graph.current)
    }
  }

  function draw() {
    keepMapScroll()
    const focused = document.activeElement instanceof HTMLElement && slot.contains(document.activeElement) ? document.activeElement.dataset.orderFocus : undefined
    const current = currentPath()
    if (lastCurrent !== current) visibleFile = undefined
    lastCurrent = current
    const reading = visibleFile ?? current
    const looked = seen()
    if (order.steps.length < 2) return show(true)
    const active = order.steps.find(({ paths }) => current && paths.includes(current)) ?? order.steps[0]
    const key = ++made
    steps = <Fragment key={key}>{order.steps.map((step, i) => {
      const progress = `${count(step.paths, looked)}/${step.paths.length}`
      const done = count(step.paths, looked) === step.paths.length
      const file = step === active && current && step.paths.includes(current) ? current : undefined
      return (
        <button key={step.id} type="button" className="review-order-step" aria-current={step === active && 'step'} aria-label={`${step.name} ${progress}${step === active && current ? `, ${short(current)}` : ''}`} title={stepReason(step)} data-order-focus={stepKey(step)} onClick={() => {
          const path = first(step.paths, looked)
          if (path) host.show(path)
        }}>
          <span className={`review-order-number${done ? ' done' : ''}`} aria-hidden="true">{done ? '✓' : i + 1}</span>
          <span className="review-order-name">{step.name}</span>
          <span className="review-order-count">{progress}</span>
          {file && <span className="review-order-file" title={file}>{short(file)}</span>}
        </button>
      )
    })}</Fragment>
    if (open) {
      const boxes = mapBoxes = new Map<string, HTMLElement>()
      const names = new Map<string, number>()
      for (const { paths } of order.steps) for (const path of paths) {
        const name = short(path)
        names.set(name, (names.get(name) ?? 0) + 1)
      }
      columns = <Fragment key={key}>{order.steps.map((step) => {
        const bundles = grouped(step)
        const hidden = bundles.slice(MAP_BOXES)
        const entries = bundles.length ? bundles.slice(0, MAP_BOXES) : step.paths.map((path) => ({ name: names.get(short(path)) === 1 ? short(path) : path.split('/').slice(-2).join('/'), paths: [path] }))
        if (hidden.length) entries.push({ name: t('order.more', { n: hidden.length }), paths: hidden.flatMap(({ paths }) => paths) })
        return <div key={step.id} className="review-order-column">{entries.map(({ name, paths }, index) => {
          const currentBox = !!reading && paths.includes(reading)
          const checked = count(paths, looked)
          const state = currentBox ? t('order.current') : checked === paths.length ? t('order.viewed') : ''
          const detail = bundles.length ? `${checked}/${paths.length}${state ? ` · ${state}` : ''}` : state
          return (
            <button key={index} type="button" className={`review-order-box${checked === paths.length ? ' done' : ''}`} aria-current={currentBox} aria-label={detail ? `${name}, ${detail}` : name}
              title={bundles.length ? name : paths[0]} data-order-focus={bundles.length ? bundleKey(step, index === MAP_BOXES ? '' : name, paths) : `file:${paths[0]}`}
              ref={(box) => { if (box) for (const path of paths) boxes.set(path, box) }}
              onClick={() => {
                const path = first(paths, looked)
                if (!path) return
                const bundle = bundles.find(({ paths }) => paths.includes(path))
                if (host.filesTree()) {
                  pendingScroll = { file: path }
                  if (bundle) host.showFiles()
                } else if (bundle) {
                  host.expand(stepKey(step), true)
                  const folderGroup = bundleKey(step, bundle.name, bundle.paths)
                  pendingScroll = { folderGroup }
                  host.expand(folderGroup, true)
                  host.showFiles()
                }
                host.show(path, true)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.defaultPrevented || event.altKey) return
                event.preventDefault()
                if (!event.repeat) event.currentTarget.click()
              }}><span>{name}</span>{detail && <small>{detail}</small>}</button>
          )
        })}</div>
      })}</Fragment>
    }
    show(false)
    mapTop = undefined
    if (!clip.current) return
    if (open) {
      const mapScroll = host.map()?.scroll ?? 0
      drawArrows()
      if (clip.current!.scrollTop !== mapScroll) clip.current!.scrollTop = mapScroll
      mapTop = clip.current!.scrollTop
    }
    if (focused) slot.querySelector<HTMLElement>(`[data-order-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  }

  return {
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
      if (!host.waits(draw)) draw()
    },
    guideTarget: (includeOpen = false) => order.steps.length > 1 && (includeOpen || !open) ? toggle.current : null,
    first: () => readFirst(order),
    orderedFiles(r: Review) {
      const ordered = files === r.files ? order : ruleOrder(r.files, locale(), keptUp(r))
      const byPath = new Map(r.files.map((file) => [file.path, file]))
      return ordered.steps.flatMap(({ paths }) => paths.flatMap((path) => byPath.get(path) ?? []))
    },
    update(r: Review, head: string, cursorMode: 'loading' | 'off' | 'enabled', hasSource: boolean, cost?: string) {
      if (key !== head) {
        // Another review, not a new diff of the one on screen.
        if (JSON.parse(key || '[]')[0] !== JSON.parse(head)[0]) (held.clear(), (lastCurrent = undefined), (pendingScroll = undefined))
        key = head
        asked = undefined
        ordering = ''
        touched = false
        const base = JSON.stringify([r.github?.owner, r.github?.repo, r.github?.baseRef, r.repo?.base])
        if (guidanceOf !== base) (guidance = undefined), (draftable = undefined)
        guidanceOf = base
        orderReason = undefined
        orderStarted = performance.now()
        drawnAt = undefined
        requestAnimationFrame(() => { if (key === head) drawnAt ??= performance.now() })
        turn++
        files = undefined
        open = host.map()?.open === true
        animate = false
        mapTop = undefined
        visibleFile = undefined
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
      // Turned off while the order is being made: its late answer moves nothing, and turning on again makes one. A finished order stays.
      if (cursorMode === 'off' && making === turn) {
        turn++
        requested = ordering = ''
      }
      const asking = `${key}\n${cursorMode}`
      if (asked?.key !== asking && cursorMode !== 'loading' && hasSource && basis.steps.length) {
        asked = { key: asking }
        const read = rulesRead = guidanceReady = readGuidance(r, cursorMode === 'enabled', cost)
        // A refinement that follows ends the wait itself, so the name does not blink between the two.
        const over = (failed: boolean) => {
          if (rulesRead !== read) return
          rulesRead = undefined
          if (failed || refining !== turn) ended()
        }
        void read.then(() => over(false), () => over(true))
      }
      draw()
      if (requested === key || cursorMode === 'loading') return
      if (cursorMode === 'off') return logOrder('cursor_off', r.files.length)
      if (!hasSource) return logOrder('workspace_pending', r.files.length)
      if (!basis.steps.length) return logOrder('empty_diff', r.files.length)
      if (r.repo && !r.files.every((file) => file.hunks)) return logOrder('diff_pending', r.files.length)
      requested = key
      const own = refining = making = ++turn
      void guidanceReady.then(() => refine(r, head, own, cost))
    },
    draftable: () => draftable,
    /** An agent is working on the order made from REVIEW.md. */
    ordering: () => !!ordering && waits(),
    groups(rows: FileRow[], list: (rows: FileRow[], directories?: boolean) => ReactNode, file: (row: FileRow, depth: number) => ReactNode, keep?: string): ReactNode {
      const byPath = new Map(rows.map((row) => [row.path, row]))
      const current = currentPath()
      const looked = seen()
      const expanded = host.expanded()
      const useTree = host.filesTree()
      // The list may open later than the jump: only for the file still in view.
      if (pendingScroll && 'file' in pendingScroll && pendingScroll.file !== current) pendingScroll = undefined
      const planned = pendingScroll && 'file' in pendingScroll ? pendingScroll.file : undefined
      const revealPath = keep ?? planned
      const openFor = (id: string, paths: string[], open: boolean) => {
        if (open || !revealPath || !paths.includes(revealPath)) return open
        host.expand(id, true)
        return true
      }
      const scrollFile = (group: HTMLElement | null) => {
        if (!group || !planned || !pendingScroll || !('file' in pendingScroll) || pendingScroll.file !== planned) return
        const row = group.querySelector(`.frow[data-anchor="file.${CSS.escape(planned)}"]`)
        if (!row) return
        pendingScroll = undefined
        requestAnimationFrame(() => revealListRow(row))
      }
      const renderPaths = (paths: string[], directories = true) => list(paths.flatMap((path) => byPath.get(path) ?? []), directories)
      const turns = new Map<string, number>()
      const drawTree = (paths: string[], scope: number | undefined, depth: number) => {
        const draw = (nodes: FileTreeNode[], depth: number, parent: string): ReactNode => nodes.map((node) => {
          if (typeof node === 'string') {
            const row = byPath.get(node)
            return row && file(row, depth)
          }
          // By its turn among the same folders beside it: a new order of the files keeps the fold.
          const place = `${parent}/${node.name}`
          const turn = (turns.get(place) ?? 0) + 1
          turns.set(place, turn)
          const id = `${place}:${turn}`
          const isOpen = openFor(id, node.paths, expanded[id] !== false)
          const selector = `[data-anchor="${CSS.escape(id)}"]`
          return <Fragment key={id}>
            <div role="listitem">
              <button type="button" className="review-order-disclosure tree-folder" /* own-control: matches the review order disclosure */ data-anchor={id} aria-expanded={isOpen}
                title={node.folder.slice(0, -1)} style={{ '--depth': depth } as CSSProperties} onClick={() => {
                  host.expand(id, !isOpen)
                  moveRows(selector)
                  host.draw()
                  document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
                }}><FoldArrow /><span>{node.name}</span><small>{`${count(node.paths, looked)}/${node.paths.length}`}</small></button>
            </div>
            {isOpen && draw(node.children, depth + 1, id)}
          </Fragment>
        })
        return <div className="section files file-tree" role="list" data-anchor="section.files" ref={scrollFile}>{draw(fileTreeOf(paths), depth, `tree:${scope}`)}</div>
      }
      /** A list bundle opened from the map: its heading is brought into view. */
      const reveal = (id: string) => (group: HTMLElement | null) => {
        if (!group || !pendingScroll || !('folderGroup' in pendingScroll) || pendingScroll.folderGroup !== id) return
        pendingScroll = undefined
        const header = group.firstElementChild
        if (header) requestAnimationFrame(() => revealListRow(header))
      }
      const disclosure = (id: string, name: string, paths: string[], children: () => ReactNode, reason?: string) => {
        // What the project wants read first is open until it is seen, also when it came late.
        const isOpen = openFor(id, paths, expanded[id] ?? ((!!current && paths.includes(current)) || (id === 'step:-1' && paths.some((path) => !looked.has(path)))))
        return (
          <div key={id} ref={reveal(id)} className="review-order-group" data-order-group={id}>
            <button type="button" className="review-order-disclosure" aria-expanded={isOpen} title={reason ?? name} onClick={() => {
              host.expand(id, !isOpen)
              moveRows(`[data-order-group="${CSS.escape(id)}"] > button`)
              host.draw()
              document.querySelector<HTMLElement>(`[data-order-group="${CSS.escape(id)}"] > button`)?.focus({ preventScroll: true })
            }}><FoldArrow /><span>{name}</span><small>{`${count(paths, looked)}/${paths.length}`}</small></button>
            {isOpen && children()}
          </div>
        )
      }
      if (!order.steps.length) return useTree ? drawTree(rows.map(({ path }) => path), undefined, 0) : list(rows)
      return <div className="review-order-groups">{order.steps.map((step) => {
        const bundles = useTree ? bundlesOf(step, order, true) : grouped(step)
        const bundleIds = new Set<string>()
        const why = (reason = step.reason) => reason && <p>{reason}</p>
        return disclosure(stepKey(step), step.name, step.paths, () => bundles.length
          ? byReason(order, bundles, ({ paths }) => paths[0]!).map(({ reason, items }, i) => <Fragment key={i}>{why(reason)}
            <div className="review-order-bundles" ref={useTree ? scrollFile : undefined}>{items.map(({ name, paths }) => {
              const id = bundleKey(step, name, paths)
              const repeated = useTree && bundleIds.has(id)
              bundleIds.add(id)
              return disclosure(repeated ? `tree-feature:${JSON.stringify([id, paths[0]])}` : id, name, paths, () => renderPaths(paths, false))
            })}</div></Fragment>)
          : byReason(order, step.paths, (path) => path).map(({ reason, items }, i) => <Fragment key={i}>{why(reason)}{useTree ? drawTree(items, step.id, 1) : renderPaths(items)}</Fragment>), stepReason(step))
      })}</div>
    }
  }
}
