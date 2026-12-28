import { fileStatus, type Review, type ReviewFile } from '../src/format'
import { t } from '../src/i18n'
import { sameReview } from '../src/merge'
import { button, h } from './diff'
import { drawMarkdownPreview } from './markdown-preview'
import { diffText } from './walk'

const picked = new Set<string>()
let source: Review | undefined

export function previewReview(next: Review) {
  if (source && !sameReview(source, next)) picked.clear()
  source = next
}

export const hasPreview = (path: string) => /\.(?:md|markdown)$/i.test(path)
export const previewsFile = (path: string) => picked.has(path)
export const showFileCode = (path: string) => picked.delete(path)
export const showFilePreview = (path: string) => picked.add(path)

type Mounted = { key: string; el: HTMLElement; cancel: AbortController }

/** The format chooses its own body. Only an open preview reads or renders it. */
function previewBody(review: Review, file: ReviewFile) {
  const status = fileStatus(file)
  const before = status !== 'added' && status !== 'untracked' ? diffText('base', file.path, review) : undefined
  const after = status !== 'deleted' ? diffText('head', file.path, review) : undefined
  return {
    key: JSON.stringify([before?.key, after?.key, status]),
    async draw(el: HTMLElement, signal: AbortSignal) {
      const [old, next] = await Promise.all([before?.read(), after?.read()])
      if (signal.aborted) return
      if (before && old === undefined || after && next === undefined) throw new Error()
      await drawMarkdownPreview(el, signal, review, file, old, next)
    },
  }
}

export function removePreview(on?: Mounted) {
  on?.cancel.abort()
  on?.el.remove()
}

export function mountPreview(on: Mounted | undefined, beside: HTMLElement, review: Review, file: ReviewFile): Mounted {
  const body = previewBody(review, file)
  if (on?.key === body.key) return on
  removePreview(on)
  const cancel = new AbortController()
  const { signal } = cancel
  const el = h('div', { class: 'file-preview' })
  beside.before(el)
  function load() {
    el.replaceChildren()
    const timer = window.setTimeout(() => {
      if (!signal.aborted && !el.hasChildNodes()) el.append(h('p', { class: 'preview-status', role: 'status' }, t('preview.loading')))
    }, 400)
    void body.draw(el, signal).catch(() => {
      if (signal.aborted) return
      el.replaceChildren(h('p', { class: 'preview-status', role: 'alert' },
        t('preview.failed'), ' ', button(t('action.retry'), { class: 'link' }, load)))
    }).finally(() => clearTimeout(timer))
  }
  load()
  return { key: body.key, el, cancel }
}
