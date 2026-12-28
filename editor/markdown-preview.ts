import { citationRef } from '../src/explain'
import { isTreePath, type Review, type ReviewFile } from '../src/format'
import { markdownRelative, parseMarkdown } from '../src/markdown'
import { diffMarkdown } from '../src/markdown-diff'
import { h } from './diff'
import { decoded, lessMotion, markdownLink, markdownView, pictureNear } from './github'
import { whole } from './pending'
import { whereOf } from './walk'

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
const pause = () => new Promise<void>(resolve => setTimeout(resolve))

export async function drawMarkdownPreview(el: HTMLElement, signal: AbortSignal, review: Review, file: ReviewFile, before?: string, after?: string) {
  // Let the selected control and its header paint before working on the document.
  await pause()
  if (signal.aborted) return
  const original = before === undefined ? [] : parseMarkdown(before, true)
  await pause()
  if (signal.aborted) return
  const updated = after === undefined ? [] : parseMarkdown(after, true)
  const blocks = before === undefined ? updated : after === undefined ? original : diffMarkdown(original, updated)
  const deleted = after === undefined
  const images = new Map<string, Promise<HTMLImageElement | null>>()
  let imageReads = Promise.resolve<HTMLImageElement | null>(null)
  let imageRoom = 32 * 1024 * 1024
  const { box, node } = markdownView(undefined, true, undefined, undefined, (part, children, old) => {
    const side = old || deleted ? 'base' : 'head'
    const from = side === 'base' ? file.previousPath ?? file.path : file.path
    const target = part.relative && markdownRelative(part.href, from)
    const where = target && whereOf(side, file.path, review).where
    const ref = target && citationRef(review, side)
    const gh = review.github
    // A ref pair is a worker lookup, never a GitHub blob URL.
    const href = part.relative
      ? target && gh && ref && !ref.includes('...') && `https://github.com/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/blob/${ref}/${encodePath(target.path)}${target.hash ? '#' + encodeURIComponent(target.hash) : ''}`
      : part.href
    const a = href ? markdownLink(href, part.title, children) : h('span', {}, ...children)
    if (where && ref && target && part.image && isTreePath(target.path)) pictureNear(a, signal, () => {
      const key = JSON.stringify([ref, target.path])
      if (!images.has(key)) {
        imageReads = imageReads.then(async () => {
          if (signal.aborted || imageRoom <= 0) return null
          const github = gh ? { owner: gh.owner, repo: gh.repo, number: gh.number } : where.github
          const { data, moves } = await whole('file.picture', { ref, path: target.path, ...(github ? { github } : {}) }, { signal })
          if (!data || signal.aborted || (moves && lessMotion()) || data.length > imageRoom) return null
          imageRoom -= data.length
          return decoded(data)
        }).catch(() => null)
        images.set(key, imageReads)
      }
      void images.get(key)!.then(img => {
        if (img && !signal.aborted) {
          const copy = img.cloneNode() as HTMLImageElement
          copy.alt = a.textContent ?? ''
          a.replaceChildren(copy)
        }
      })
    })
    return [a]
  })
  box.classList.add('md-preview')
  el.replaceChildren(box)
  // Keep long lists of blocks from taking a frame's whole budget to construct and insert.
  let start = performance.now()
  for (const block of blocks) {
    box.append(node(block))
    if (performance.now() - start > 8) {
      await pause()
      if (signal.aborted) return
      start = performance.now()
    }
  }
}
