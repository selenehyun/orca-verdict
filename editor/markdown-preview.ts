import { citationRef } from '../src/explain'
import { isTreePath, type Review, type ReviewFile } from '../src/format'
import { MarkdownPreviewLimit, markdownRelative, parseMarkdown, type Block } from '../src/markdown'
import { diffMarkdownBlocks } from '../src/markdown-diff'
import { button, h } from './diff'
import { createElement as jsx, Fragment, memo, type ReactNode } from '../vendor/react/react.js'
import { t } from '../src/i18n'
import { decoded, fitPicture, lessMotion, markdownLink, markdownView, pictureNear, roomOf, wordsOf } from './github'
import { keepRead } from './main'
import { whole } from './pending'
import { broke, drawSlot, dropSlot } from './review-root'
import { PictureAt, pictureAnswered, picturePlace } from './unread-picture'
import { whereOf } from './walk'

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
const PreviewSlice = memo(({ children }: { children?: ReactNode }) => children)
/** The pictures whose last read failed, by side and path: a document drawn again, also at a new commit, starts with their frames. */
const unread = new Set<string>()
const pause = () => new Promise<void>(resolve => setTimeout(resolve))

/** Draws a picture that came late: the text under the pointer, or else the first below the file's head, stays where it is. */
function drawLate(el: HTMLElement, draw: () => void) {
  const preview = el.closest('.md-preview'), view = preview?.closest('.diff')?.getBoundingClientRect()
  if (!preview || !view || !el.getClientRects().length || el.getBoundingClientRect().bottom >= view.bottom) return draw()
  const top = Math.max(view.top, preview.closest('.file')!.querySelector('.file-head')!.getBoundingClientRect().bottom)
  const visible = [...preview.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,pre,table,blockquote')].filter(node => {
    const box = node.getBoundingClientRect()
    return box.height && box.bottom > top && box.top < view.bottom
  })
  const anchor = visible.filter(node => node.matches(':hover')).at(-1) ?? visible[0]
  if (anchor) keepRead(draw, anchor)
  else draw()
}

export async function drawMarkdownPreview(el: HTMLElement, signal: AbortSignal, review: Review, file: ReviewFile, before?: string, after?: string, beside?: HTMLElement) {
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
  const images = new Map<string, Promise<HTMLImageElement | 'failed' | null>>()
  /** Those with a frame here, and how each is read again once it is near. */
  const failed = new Map<HTMLElement, () => void>()
  const pictures = new Map<HTMLElement, () => Promise<void>>()
  let imageReads = Promise.resolve<HTMLImageElement | 'failed' | null>(null)
  let imageRoom = 32 * 1024 * 1024
  // One press reads again all that failed in the document, each once it is near.
  const retry = () => {
    const again = [...failed.values()]
    failed.clear()
    for (const near of again) near()
  }
  const node = markdownView({ link: (part, children, old, alone) => {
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
    const key = JSON.stringify([ref, picture.path]), id = `${side}:${picture.path}`, place = picturePlace()
    return [jsx(PictureAt, { place, id, name: wordsOf(children), anchor: `preview-retry:${id}`, failed: unread.has(id), alone, size: part.size, retry }, render((a) => {
      if (!a) return
      a.dataset.previewPicture = ''
      const alt = a.textContent ?? ''
      const fallback = [...a.childNodes]
      if (!unread.has(id)) fitPicture(a, roomOf(part.size))
      const read = () => {
        pictures.delete(a)
        if (unread.has(id)) place.show('again')
        if (!images.has(key)) {
          imageReads = imageReads.then(async () => {
            if (signal.aborted || imageRoom <= 0) return null
            const github = gh ? { owner: gh.owner, repo: gh.repo, number: gh.number } : where.github
            const { data, moves, never } = await whole('file.picture', { ref, path: picture.path, ...(github ? { github } : {}) }, { signal })
            if (!data && !never) return 'failed'
            if (!data || signal.aborted || (moves && lessMotion()) || data.length > imageRoom) return null
            imageRoom -= data.length
            return decoded(data)
          }).catch(() => 'failed' as const)
          const answer = imageReads.then(img => {
            if (signal.aborted) return img
            if (img !== 'failed') unread.delete(id)
            else unread.add(id)
            pictureAnswered(id, img === 'failed')
            return img
          })
          images.set(key, answer)
        }
        return images.get(key)!.then(img => {
          if (signal.aborted) return
          const shown = img instanceof HTMLImageElement && img
          drawLate(a, () => {
            fitPicture(a, shown ? roomOf(part.size, [shown.naturalWidth, shown.naturalHeight]) : undefined)
            a.replaceChildren(...(shown ? [Object.assign(shown.cloneNode(), { alt })] : fallback))
            place.show(img === 'failed' ? 'failed' : undefined)
          })
          if (img === 'failed') failed.set(a, () => { images.delete(key); pictureNear(a, signal, read) })
        })
      }
      pictures.set(a, read)
    }))]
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
  if (beside && pictures.size) await preparePictures(el, beside, signal, pictures)
  if (!signal.aborted) for (const [element, read] of pictures) pictureNear(element, signal, read)
}

async function preparePictures(stage: HTMLElement, beside: HTMLElement, signal: AbortSignal, pictures: Map<HTMLElement, () => Promise<void>>) {
  if (signal.aborted) return
  const viewport = beside.closest('.diff')?.getBoundingClientRect()
  const bounds = beside.getBoundingClientRect()
  const head = beside.closest('.file')?.querySelector('.file-head')?.getBoundingClientRect()
  const top = Math.max(bounds.top, head?.bottom ?? bounds.top)
  if (!viewport || !bounds.width || top >= viewport.bottom || bounds.bottom <= viewport.top) return
  // Measure the document where it will take the code's place, out of the page's flow.
  stage.classList.add('file-preview')
  stage.style.cssText = `position:fixed;top:${top}px;left:${bounds.left}px;width:${bounds.width}px;visibility:hidden;pointer-events:none`
  document.body.append(stage)
  try {
    const visible = [...pictures].filter(([element]) => {
      const box = element.getBoundingClientRect()
      return box.bottom > viewport.top && box.top < viewport.bottom
    })
    if (!visible.length) return
    const end = AbortSignal.any([signal, AbortSignal.timeout(150)])
    await Promise.race([
      Promise.all(visible.map(([, read]) => read())),
      new Promise<void>(done => end.addEventListener('abort', () => done(), { once: true })),
    ])
  } finally {
    stage.remove()
  }
}
