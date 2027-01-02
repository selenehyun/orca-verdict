import { fileStatus, sidesOf, type Review, type ReviewFile } from '../src/format'
import { t } from '../src/i18n'
import { sameReview } from '../src/merge'
import { button, h } from './diff'
import { FileViews, type FileView } from './file-views'
import { keepRead } from './main'
import { drawMarkdownPreview } from './markdown-preview'
import { drawPage } from './page'
import { diffText } from './walk'

export const fileViews = new FileViews()
let eligible = new Set<string>()
let source: Review | undefined

export function previewReview(next: Review) {
  if (source === next) return
  if (!source || !sameReview(source, next)) fileViews.newReview()
  source = next
  const page = !!sidesOf(next)
  eligible = new Set(next.files.map(({ path }) => path).filter((path) => /\.(?:md|markdown)$/i.test(path) || (page && isPage(path))))
}

// Shift switching starts one new HTML preview at a time.
export type PreviewBatch = { first: string; tail: Promise<void> }

const isPage = (path: string) => /\.html?$/i.test(path)
/** An HTML page needs the review's original files and their commits. */
export const hasPreview = (path: string) => eligible.has(path)
export const previewsFile = (path: string) => hasPreview(path) && fileViews.of(path) === 'preview'
/** Going to a line shows its code without changing the last view chosen in a header. */
export function showFileCode(path: string) {
  if (!previewsFile(path)) return false
  fileViews.pick(path, 'code')
  return true
}

type Mounted = {
  key: string; el: HTMLElement; cancel: AbortController; pending: boolean; holding: boolean
  drawn?: { cancel: AbortController; before?: string; after?: string; path: string; /** A page (page.tsx) takes a newer review in itself. */ update?: Awaited<ReturnType<typeof drawPage>> }
}

/** The format chooses its own body. Only an open preview reads or renders it. A page reads its own. */
function previewBody(review: Review, file: ReviewFile) {
  const status = fileStatus(file)
  const before = status !== 'added' && status !== 'untracked' ? diffText('base', file.path, review) : undefined
  const after = status !== 'deleted' ? diffText('head', file.path, review) : undefined
  return {
    key: JSON.stringify([before?.key, after?.key, status]),
    async read() {
      const [old, next] = await Promise.all([before?.read(), after?.read()])
      if (before && old === undefined || after && next === undefined) throw new Error()
      return { before: old, after: next, path: file.previousPath ?? file.path }
    },
  }
}

export function removePreview(on?: Mounted) {
  on?.cancel.abort()
  on?.drawn?.cancel.abort()
  on?.el.remove()
}

export function mountPreview(on: Mounted | undefined, beside: HTMLElement, review: Review, file: ReviewFile, batch?: PreviewBatch, showInsteadOfCode?: (preview: HTMLElement, show: () => void) => void): Mounted {
  const body = previewBody(review, file)
  if (on?.key === body.key) return on
  if (on && on.cancel !== on.drawn?.cancel) on.cancel.abort()
  const el = on?.el ?? h('div', { class: 'file-preview' })
  if (!on) beside.before(el)
  const holding = on?.holding ?? !!showInsteadOfCode
  el.hidden = holding
  el.classList.remove('preview-waiting')
  const mounted: Mounted = { key: body.key, el, cancel: new AbortController(), drawn: on?.drawn, pending: true, holding }
  const reveal = (change: () => void) => {
    if (!mounted.holding) return keepRead(change)
    const { signal } = mounted.cancel
    const show = () => {
      if (signal.aborted) return
      const focused = document.activeElement
      if (focused && beside.contains(focused) && (focused.matches('textarea:not(.inputarea), input[type="text"], [contenteditable="true"]:not(.native-edit-context)') || focused.closest('.find-widget'))) {
        beside.addEventListener('focusout', () => requestAnimationFrame(show), { once: true, signal })
        return
      }
      const commit = () => {
        mounted.holding = false
        el.classList.remove('preview-waiting')
        el.hidden = false
        change()
      }
      if (showInsteadOfCode) showInsteadOfCode(el, commit)
      else keepRead(commit)
    }
    show()
  }
  function load() {
    if (!mounted.drawn) el.replaceChildren()
    const cancel = mounted.cancel
    const { signal } = cancel
    const timer = window.setTimeout(() => {
      if (signal.aborted || el.hasChildNodes()) return
      keepRead(() => {
        if (mounted.holding) {
          el.classList.add('preview-waiting')
          el.style.setProperty('--preview-stick', beside.style.getPropertyValue('--stick') || '0px')
          el.hidden = false
        }
        el.append(h('p', { class: 'preview-status', role: 'status' }, t('preview.loading')))
      })
    }, 400)
    mounted.pending = true
    const done = () => { mounted.pending = false; clearTimeout(timer) }
    if (isPage(file.path)) {
      const start = () => signal.aborted ? Promise.resolve() : loadPage(signal)
      if (!batch || mounted.drawn?.update) {
        void start().catch(reportError).finally(done)
      } else if (batch.first === file.path) {
        batch.tail = start().catch(reportError).finally(done)
      } else {
        // All files mount in document order; enqueue after the pressed file has started.
        queueMicrotask(() => { batch.tail = batch.tail.then(start).catch(reportError).finally(done) })
      }
      return
    }
    void body.read().then(async next => {
      if (signal.aborted) return
      el.querySelector('.preview-error')?.remove()
      const was = mounted.drawn
      const sameText = was && next.before === was.before && next.after === was.after && next.path === was.path
      if (sameText && !/!\[|<img\b/i.test((next.before ?? '') + (next.after ?? ''))) return
      const stage = h('div')
      await drawMarkdownPreview(stage, signal, review, file, next.before, next.after, mounted.holding ? beside : undefined)
      if (signal.aborted) return
      // The retry of a picture comes and goes: the focus on one is found again by its picture.
      const controls = 'a, [data-preview-picture], button:not(.picture-at > button), [tabindex]'
      const active = document.activeElement!, retry = active.matches('.picture-at > button')
      const focused = sameText ? [...el.querySelectorAll(controls)].indexOf(retry ? active.parentElement!.querySelector('[data-preview-picture]')! : active) : -1
      // All of it in there: the old document gets shorter on the way, and measured then the page would scroll up to its end.
      reveal(() => {
        if (sameText) {
          const old = el.querySelectorAll('[data-preview-picture]')
          stage.querySelectorAll('[data-preview-picture]').forEach((picture, i) => {
            const image = old[i]?.querySelector('img')
            if (!image) return
            picture.replaceChildren(image)
            picture.className = old[i]!.className
            picture.setAttribute('style', old[i]!.getAttribute('style') ?? '')
          })
        }
        was?.cancel.abort()
        el.replaceChildren(...stage.childNodes)
        const to = focused >= 0 && el.querySelectorAll<HTMLElement>(controls)[focused]
        if (to) retry ? (to.parentElement!.querySelector<HTMLElement>(':scope > button') ?? to).focus({ preventScroll: true }) : to.focus({ preventScroll: true })
        mounted.drawn = { ...next, cancel }
      })
    }).catch(reportError).finally(done)
  }
  function reportError() {
    if (mounted.cancel.signal.aborted) return
    el.querySelector('.preview-error')?.remove()
    const error = h('p', { class: 'preview-status preview-error', role: 'alert' },
      t('preview.failed'), ' ', button(t('action.retry'), { class: 'link inline' }, load))
    reveal(() => {
      if (mounted.drawn) el.prepend(error)
      else el.replaceChildren(error)
    })
  }
  async function loadPage(signal: AbortSignal) {
    if (mounted.drawn?.update) return mounted.drawn.update(review, file) // at once: what the old commit still reads ends here
    const stage = h('div')
    const update = await drawPage(stage, signal, review, file)
    if (signal.aborted) return
    reveal(() => {
      el.replaceChildren(stage)
      mounted.drawn = { path: file.path, cancel: mounted.cancel, update }
    })
  }
  load()
  return mounted
}
