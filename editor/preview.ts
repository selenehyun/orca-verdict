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

// One first build at a time: switching a review to Preview can open many pages in one draw.
let pageStarts = Promise.resolve()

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
  key: string; el: HTMLElement; cancel: AbortController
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

export function mountPreview(on: Mounted | undefined, beside: HTMLElement, review: Review, file: ReviewFile): Mounted {
  const body = previewBody(review, file)
  if (on?.key === body.key) return on
  if (on && on.cancel !== on.drawn?.cancel) on.cancel.abort()
  const el = on?.el ?? h('div', { class: 'file-preview' })
  if (!on) beside.before(el)
  const mounted: Mounted = { key: body.key, el, cancel: new AbortController(), drawn: on?.drawn }
  function load() {
    if (!mounted.drawn) el.replaceChildren()
    const cancel = mounted.cancel
    const { signal } = cancel
    const timer = window.setTimeout(() => {
      if (!signal.aborted && !el.hasChildNodes()) el.append(h('p', { class: 'preview-status', role: 'status' }, t('preview.loading')))
    }, 400)
    if (isPage(file.path)) {
      if (mounted.drawn?.update) return void loadPage(signal).finally(() => clearTimeout(timer))
      pageStarts = pageStarts.then(() => {
        if (!signal.aborted) return loadPage(signal)
      }).catch(reportError).finally(() => clearTimeout(timer))
      return
    }
    void body.read().then(async next => {
      if (signal.aborted) return
      el.querySelector('.preview-error')?.remove()
      const was = mounted.drawn
      const sameText = was && next.before === was.before && next.after === was.after && next.path === was.path
      if (sameText && !/!\[|<img\b/i.test((next.before ?? '') + (next.after ?? ''))) return
      const stage = h('div')
      await drawMarkdownPreview(stage, signal, review, file, next.before, next.after)
      if (signal.aborted) return
      const scroller = el.closest('.diff')
      const top = scroller?.scrollTop
      const controls = 'a, button, [tabindex]'
      const focused = sameText ? [...el.querySelectorAll(controls)].indexOf(document.activeElement!) : -1
      if (sameText) {
        const old = el.querySelectorAll('[data-preview-picture]')
        stage.querySelectorAll('[data-preview-picture]').forEach((picture, i) => {
          const image = old[i]?.querySelector('img')
          if (image) picture.replaceChildren(image)
        })
      }
      was?.cancel.abort()
      el.replaceChildren(...stage.childNodes)
      if (scroller && top !== undefined) scroller.scrollTop = top
      if (focused >= 0) el.querySelectorAll<HTMLElement>(controls)[focused]?.focus({ preventScroll: true })
      mounted.drawn = { ...next, cancel }
    }).catch(() => {
      if (signal.aborted) return
      el.querySelector('.preview-error')?.remove()
      const error = h('p', { class: 'preview-status preview-error', role: 'alert' },
        t('preview.failed'), ' ', button(t('action.retry'), { class: 'link inline' }, load))
      if (mounted.drawn) el.prepend(error)
      else el.replaceChildren(error)
    }).finally(() => clearTimeout(timer))
  }
  async function loadPage(signal: AbortSignal) {
    if (mounted.drawn?.update) return mounted.drawn.update(review, file) // at once: what the old commit still reads ends here
    const stage = h('div')
    const update = await drawPage(stage, signal, review, file)
    if (signal.aborted) return
    keepRead(() => el.replaceChildren(stage))
    mounted.drawn = { path: file.path, cancel: mounted.cancel, update }
  }
  load()
  return mounted
}
