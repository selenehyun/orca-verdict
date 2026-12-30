import { citationRef } from '../src/explain'
import { isTreePath, type Review, type ReviewFile } from '../src/format'
import { MarkdownPreviewLimit, markdownRelative, parseMarkdown, type Block } from '../src/markdown'
import { diffMarkdownBlocks } from '../src/markdown-diff'
import { button, h } from './diff'
import { createElement as jsx, Fragment, memo, type ReactNode } from '../vendor/react/react.js'
import { t } from '../src/i18n'
import { decoded, lessMotion, markdownLink, markdownView, pictureNear } from './github'
import { whole } from './pending'
import { broke, drawSlot, dropSlot } from './review-root'
import { whereOf } from './walk'

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
const PreviewSlice = memo(({ children }: { children?: ReactNode }) => children)
const pause = () => new Promise<void>(resolve => setTimeout(resolve))

export async function drawMarkdownPreview(el: HTMLElement, signal: AbortSignal, review: Review, file: ReviewFile, before?: string, after?: string) {
  // Let the selected control and its header paint before working on the document.
  await pause()
  if (signal.aborted) return
  let original: Block[], updated: Block[]
  try {
    original = before === undefined ? [] : parseMarkdown(before, true)
    await pause()
    if (signal.aborted) return
    updated = after === undefined ? [] : parseMarkdown(after, true)
  } catch (error) {
    if (!(error instanceof MarkdownPreviewLimit)) throw error
    const message = h('p', { class: 'preview-status', role: 'status' }, t('preview.tooLong'), ' ',
      button(t('file.view.code'), { class: 'link inline' }, () => message.closest('.file')?.querySelector<HTMLButtonElement>('[data-anchor^="file-view:code:"]')?.click()))
    el.append(message)
    return
  }
  const sourceOnly = before !== undefined && after !== undefined && before !== after && JSON.stringify(original) === JSON.stringify(updated)
  if (sourceOnly) el.append(h('p', { class: 'preview-status', role: 'status' }, t('preview.sourceOnly')))
  await pause()
  if (signal.aborted) return
  const blocks = before === undefined || sourceOnly ? updated : after === undefined ? original : diffMarkdownBlocks(original, updated)
  const deleted = after === undefined
  const images = new Map<string, Promise<HTMLImageElement | null>>()
  let imageReads = Promise.resolve<HTMLImageElement | null>(null)
  let imageRoom = 32 * 1024 * 1024
  const node = markdownView({ link: (part, children, old) => {
    const side = old || deleted ? 'base' : 'head'
    const from = side === 'base' ? file.previousPath ?? file.path : file.path
    const target = part.relative && markdownRelative(part.href, from)
    const picture = part.imageSource ? markdownRelative(part.imageSource, from) : part.image && target
    const where = picture && whereOf(side, file.path, review).where
    const ref = (target || picture) && citationRef(review, side)
    const gh = review.github
    // A ref pair is a worker lookup, never a GitHub blob URL.
    const href = part.relative
      ? target && gh && ref && !ref.includes('...') && `https://github.com/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/blob/${ref}/${encodePath(target.path)}${target.hash ? '#' + encodeURIComponent(target.hash) : ''}`
      : part.href
    const render = (anchor?: (el: HTMLAnchorElement | null) => void) => href ? markdownLink(href, part.title, children, anchor) : jsx('span', { ref: anchor }, ...children)
    if (!where || !ref || !picture || !isTreePath(picture.path)) return [render()]
    return [render((a) => {
      if (!a) return
      a.dataset.previewPicture = ''
      const alt = a.textContent ?? ''
      const fallback = [...a.childNodes]
      pictureNear(a, signal, () => {
        const key = JSON.stringify([ref, picture.path])
        if (!images.has(key)) {
          imageReads = imageReads.then(async () => {
            if (signal.aborted || imageRoom <= 0) return null
            const github = gh ? { owner: gh.owner, repo: gh.repo, number: gh.number } : where.github
            const { data, moves } = await whole('file.picture', { ref, path: picture.path, ...(github ? { github } : {}) }, { signal })
            if (!data || signal.aborted || (moves && lessMotion()) || data.length > imageRoom) return null
            imageRoom -= data.length
            return decoded(data)
          }).catch(() => null)
          images.set(key, imageReads)
        }
        void images.get(key)!.then(img => {
          if (signal.aborted) return
          if (!img && a.querySelector('img')) a.replaceChildren(...fallback)
          if (img) {
            const copy = img.cloneNode() as HTMLImageElement
            copy.alt = alt
            a.replaceChildren(copy)
          }
        })
      })
    })]
  } })
  const box = h('div', { class: 'md md-preview' })
  el.append(box)
  signal.addEventListener('abort', () => dropSlot(box), { once: true })
  // Keep long lists of blocks from taking a frame's whole budget to construct and insert.
  let start = performance.now()
  const slices: ReactNode[] = []
  let pending: ReactNode[] = []
  const commit = () => {
    if (!pending.length) return
    slices.push(jsx(PreviewSlice, { key: slices.length }, ...pending))
    pending = []
    const content = jsx(Fragment, null, ...slices)
    drawSlot(box, content)
    if (broke(content)) {
      dropSlot(box)
      throw new Error('Markdown preview did not draw')
    }
  }
  for (const block of blocks) {
    pending.push(node(block))
    if (performance.now() - start > 8) {
      commit()
      await pause()
      if (signal.aborted) return
      start = performance.now()
    }
  }
  commit()
}
