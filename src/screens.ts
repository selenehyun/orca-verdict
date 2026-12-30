// The pictures of screens in a change: which changed files are pictures, which UI file each belongs to, and where two pictures differ.
import type { ReviewFile } from './format'
import { locale, t } from './i18n'

/** Named as a picture the frame can show. */
export const PICTURE = /\.(?:png|jpe?g|gif|webp)$/i
/** A picture the frame can show that git or GitHub gave no lines for. (A Git LFS pointer has lines: those are shown.) GitHub calls a renamed one unchanged also when it is not. */
export const isPicture = (f: ReviewFile) => PICTURE.test(f.path) && !f.hunks?.length && (f.note === 'binary' || f.note === 'missing' || (f.note === 'renamed' && !!f.previousPath))

/** A picture's change by its data URIs, as they were read; a side it does not have is undefined. The same length may still be another picture. */
export type PictureChange = { same: boolean; before?: number; after?: number }
export const pictureChange = (before?: string, after?: string): PictureChange => ({ same: before === after, before: before && bytesOf(before), after: after && bytesOf(after) } as PictureChange)
const bytesOf = (data: string) => (data.length - data.indexOf(',') - 1) * 3 / 4 - /=*$/.exec(data)![0].length
/** What a binary file grew or shrank by, with the digits and units GitHub uses: `+3.77 KB (110%)`, the new size of the old one. */
export function sizeChange({ before, after }: PictureChange): string {
  const grown = (after ?? 0) - (before ?? 0)
  const n = Math.abs(grown)
  const short = (x: number) => x.toLocaleString(locale(), { maximumSignificantDigits: 3, useGrouping: false })
  const size = n < 1024 ? t('size.bytes', { n }) : n < 1024 ** 2 ? t('size.kb', { n: short(n / 1024) }) : t('size.mb', { n: short(n / 1024 ** 2) })
  const share = before && after !== undefined ? ` (${(after / before).toLocaleString(locale(), { style: 'percent', maximumSignificantDigits: 2, useGrouping: false })})` : ''
  return `${grown < 0 ? '−' : '+'}${size}${share}`
}

/** Which of the pictures read, the newest first, to forget by what is kept of each: past 40, or past the room for them. The newest 20 stay: one near the
 *  screen that went would be read again, and push out the next. */
export const pastRoom = (kept: { data?: string; img?: { src: string } }[], room: number) => kept.flatMap(({ data = '', img }, i) => ((room -= data.length + (img?.src.length ?? 0)) < 0 && i >= 20) || i >= 40 ? [i] : [])

/** One snapshot picture of a UI file: its path in the review, and the name of its test or story. */
export type Screen = { path: string; name: string }

/** What is known of a picture: `alone` has one side, `failed` can't be compared, `waiting` was not compared yet. */
export type Found = 'changed' | 'alone' | 'failed' | 'waiting' | 'same' | 'unstable'
/** Whether the choice of changed pictures leaves it out. A failed one stays in: it can hide a change. */
export const leftOut = (x: Found) => x === 'same' || x === 'unstable'
/** The first picture of the choice (`all` or the changed ones) from `from` on, round the end, or -1. */
export function seek(found: Found[], from: number, by: 1 | -1 = 1, all = false) {
  const n = found.length
  for (let i = 0; i < n; i++) {
    const at = (((from + by * i) % n) + n) % n
    if (all || !leftOut(found[at]!)) return at
  }
  return -1
}
/** Every picture of the review once, in the order of its files. One that belongs to a UI file is with that file. */
export function roundOf(files: { path: string }[], picturesOf: (path: string) => Screen[] | undefined, isOwn: (path: string) => boolean): { owner: string; shot: Screen }[] {
  const lists = files.map(({ path }) => ({ path, list: picturesOf(path) }))
  const owned = new Set(lists.flatMap(({ list }) => list?.map((shot) => shot.path) ?? []))
  const seen = new Set<string>()
  return lists.flatMap(({ path, list = isOwn(path) && !owned.has(path) ? [{ path, name: '' }] : [] }) =>
    list.filter((shot) => !seen.has(shot.path) && seen.add(shot.path)).map((shot) => ({ owner: path, shot })))
}

const TEST = /^(.+)\.(?:test|spec|stories|story)\.(?:[cm]?[jt]sx?|vue|svelte)$/
const TEST_KINDS = ['test', 'spec', 'stories', 'story'].flatMap((kind) => ['tsx', 'ts', 'jsx', 'js'].map((ext) => `.${kind}.${ext}`))
/** As lodash's kebabCase, which names the pictures of jest-image-snapshot. */
const kebab = (s: string) => (s.match(/[A-Z]{2,}(?=[A-Z][a-z]|[^A-Za-z]|$)|[A-Z]?[a-z]+|[A-Z]+|\d+/g) ?? []).join('-').toLowerCase()
/** As Storybook writes a title in a story's id. */
const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
/** A test in `__tests__` is about the files of the folder around it. */
const testedIn = (dir: string) => dir.replace(/(^|\/)__tests__\/$/, '$1')

/** `ends`: a title made of the file's place ends with one of these. */
type Ui = { path: string; dir: string; base: string; ends: string[] }
/** Whether a story's title is the file's own place, as Storybook makes it: every folder below `root` (the snapshots' folder is there), with or without a leading `src`. */
function titled(title: string, { dir, base }: Ui, root: string) {
  if (!dir.startsWith(root)) return false
  const parts = [...dir.split('/').filter(Boolean), base]
  const below = root.split('/').filter(Boolean).length
  const last = /^(?:src|app|lib)$/.test(parts[below] ?? '') ? below + 1 : below
  for (let from = 0; from <= last && from < parts.length; from++) {
    const place = parts.slice(from)
    if (slug(place.join('/')) === title) return true
    // Button/Button and Button/index are the title Button.
    if (place.length > 1 && (base === 'index' || base === place.at(-2)) && slug(place.slice(0, -1).join('/')) === title) return true
  }
  return false
}
/** The UI files a snapshot can be of, with its name there, by the folder conventions of Playwright, Vitest, jest-image-snapshot and Storybook. */
function ownersOf(path: string, uis: Ui[], inDir: Map<string, Ui[]>): Screen[][] {
  const stem = path.slice(path.lastIndexOf('/') + 1).replace(/\.\w+$/, '').replace(/-snap$/, '')
  const named = (dir: string, base: string, name: string) => (inDir.get(testedIn(dir)) ?? []).filter((u) => u.base === base).map((u) => [{ path: u.path, name }])
  // Button.spec.tsx-snapshots/primary-chromium-linux.png, __screenshots__/Button.test.tsx/primary-chromium-linux.png
  const folder = /^((?:.*\/)?)([^/]+)-snapshots\/(?:.*\/)?[^/]+$/.exec(path) ?? /^((?:.*\/)?)__screenshots__\/([^/]+)\/[^/]+$/.exec(path)
  if (folder) {
    const test = TEST.exec(folder[2]!)
    return test ? named(folder[1]!, test[1]!, stem) : []
  }
  const kept = /^((?:.*\/)?)__(?:image_)?snapshots__\/[^/]+$/.exec(path)
  if (!kept) return []
  const root = kept[1]!
  // __snapshots__/ui-button--primary.png: a story's id
  const story = /^(.+?)--(.+)$/.exec(stem)
  if (story) return uis.filter((u) => u.ends.some((end) => story[1]!.endsWith(end)) && titled(story[1]!, u, root)).map((u) => [{ path: u.path, name: story[2]! }])
  // __image_snapshots__/button-test-tsx-primary-1-snap.png; the number counts the pictures of one test
  return (inDir.get(testedIn(root)) ?? []).flatMap((u) => TEST_KINDS.flatMap((kind) => {
    const start = `${kebab(u.base + kind)}-`
    return stem.startsWith(start) ? [[{ path: u.path, name: stem.slice(start.length).replace(/-1$/, '') }]] : []
  }))
}
/** The changed snapshot pictures of each UI file of the change. One that could be of two files is of none. */
export function screensOf(files: ReviewFile[]): Map<string, Screen[]> {
  const uis = files.flatMap(({ path }): Ui[] => {
    const base = /([^/]+)\.(?:tsx|jsx|vue|svelte)$/.exec(path)?.[1]
    const dir = folderOf(path)
    return base && !TEST.test(path.slice(dir.length)) ? [{ path, dir, base, ends: [slug(base), ...(base === 'index' ? [slug(dir.split('/').at(-2) ?? '')] : [])] }] : []
  })
  const inDir = new Map<string, Ui[]>()
  for (const u of uis) inDir.get(u.dir)?.push(u) ?? inDir.set(u.dir, [u])
  const out = new Map<string, Screen[]>()
  if (uis.length) for (const file of files) if (isPicture(file)) {
    const owners = ownersOf(file.path, uis, inDir)
    if (owners.length !== 1) continue
    const [{ path, name }] = owners[0]!
    out.set(path, [...(out.get(path) ?? []), { path: file.path, name }])
  }
  return out
}

/** The changed UI files with a story, by the Storybook that holds it: the nearest folder up with `.storybook`. A story is the file's own
 *  (`X.stories.tsx` beside `X.tsx`), else one of the same folder that imports it. `read` gives files of the commit. */
export async function storiesOf(tree: string[], paths: string[], read: (paths: string[]) => Promise<(string | null | undefined)[]>): Promise<{ path: string; project: string; stories: string[] }[]> {
  const projects = tree.flatMap((f) => /^((?:.*\/)?)\.storybook\/main\.[cm]?[jt]sx?$/.exec(f)?.[1] ?? []).sort((a, b) => b.length - a.length)
  if (!projects.length) return []
  const beside = new Map<string, string[]>()
  for (const f of tree) if (/\.(?:stories|story)\.[cm]?[jt]sx?$/.test(f)) beside.get(folderOf(f))?.push(f) ?? beside.set(folderOf(f), [f])
  const texts = new Map<string, string | null | undefined>()
  const out: { path: string; project: string; stories: string[] }[] = []
  for (const path of paths) {
    const dir = folderOf(path)
    const base = /([^/]+)\.(?:tsx|jsx|vue|svelte)$/.exec(path)?.[1]
    const project = projects.find((p) => dir.startsWith(p))
    const near = beside.get(dir) ?? []
    if (!base || project === undefined || TEST.test(path.slice(dir.length)) || !tree.includes(path)) continue
    let stories = near.filter((f) => TEST.exec(f.slice(dir.length))?.[1] === base)
    if (!stories.length && near.length <= 12) {
      const unread = near.filter((f) => !texts.has(f))
      // shortcut: 60 story files of a review are looked into; raise it when large reviews miss their button.
      if (texts.size + unread.length > 60) continue
      if (unread.length) (await read(unread)).forEach((text, i) => texts.set(unread[i]!, text))
      stories = near.filter((f) => [...(texts.get(f) ?? '').matchAll(/\bfrom\s*['"]\.\/([^'"]+)['"]/g)].some((m) => m[1]!.replace(/\.(?:[jt]sx?|vue|svelte)$/, '') === base))
    }
    if (stories.length) out.push({ path, project: project.replace(/\/$/, ''), stories })
  }
  return out
}

/** A box of changed pixels. */
export type Area = { x: number; y: number; width: number; height: number }
/** Compare RGBA in strips with two neighbouring rows on either side. The worker embeds this function by its text. */
export function changedAreas(
  aSize: [number, number], bSize: [number, number],
  read: (y: number, rows: number) => [Uint8ClampedArray, Uint8ClampedArray],
  mark: (x: number, y: number) => void,
): Area[] {
  const [aw, ah] = aSize, [bw, bh] = bSize
  const width = Math.max(aw, bw), height = Math.max(ah, bh)
  const commonWidth = Math.min(aw, bw), commonHeight = Math.min(ah, bh)
  const distance = (a: Uint8ClampedArray, b: Uint8ClampedArray, i: number, j: number, lumaOnly = false, dark = false) => {
    const alpha = a[i + 3]! / 255, beta = b[j + 3]! / 255
    const r = (a[i]! - (dark ? 208 : 255)) * alpha - (b[j]! - (dark ? 208 : 255)) * beta
    const g = (a[i + 1]! - (dark ? 208 : 255)) * alpha - (b[j + 1]! - (dark ? 208 : 255)) * beta
    const bDiff = (a[i + 2]! - (dark ? 212 : 255)) * alpha - (b[j + 2]! - (dark ? 212 : 255)) * beta
    const y = .29889531 * r + .58662247 * g + .11448223 * bDiff
    if (lumaOnly) return y
    const chromaI = .59597799 * r - .27417610 * g - .32180189 * bDiff
    const chromaQ = .21147017 * r - .52261711 * g + .31114694 * bDiff
    return .5053 * y * y + .299 * chromaI * chromaI + .1957 * chromaQ * chromaQ
  }
  /* Anti-aliasing detector from pixelmatch v7.1.0 (https://github.com/mapbox/pixelmatch/blob/v7.1.0/index.js).
   * ISC License
   *
   * Copyright (c) 2025, Mapbox
   *
   * Permission to use, copy, modify, and/or distribute this software for any purpose
   * with or without fee is hereby granted, provided that the above copyright notice
   * and this permission notice appear in all copies.
   *
   * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
   * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
   * FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
   * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
   * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
   * TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
   * THIS SOFTWARE.
   */
  function antialiased(img: Uint8ClampedArray, x1: number, y1: number, width: number, height: number, a32: Uint32Array, b32: Uint32Array) {
    const x0 = Math.max(x1 - 1, 0)
    const y0 = Math.max(y1 - 1, 0)
    const x2 = Math.min(x1 + 1, width - 1)
    const y2 = Math.min(y1 + 1, height - 1)
    const pos = y1 * width + x1
    let zeroes = x1 === x0 || x1 === x2 || y1 === y0 || y1 === y2 ? 1 : 0
    let min = 0
    let max = 0
    let minX = 0
    let minY = 0
    let maxX = 0
    let maxY = 0

    // go through 8 adjacent pixels
    for (let x = x0; x <= x2; x++) {
      for (let y = y0; y <= y2; y++) {
        if (x === x1 && y === y1) continue

        // brightness delta between the center pixel and adjacent one
        const delta = distance(img, img, pos * 4, (y * width + x) * 4, true)

        // count the number of equal, darker and brighter adjacent pixels
        if (delta === 0) {
          zeroes++
          // if found more than 2 equal siblings, it's definitely not anti-aliasing
          if (zeroes > 2) return false

        // remember the darkest pixel
        } else if (delta < min) {
          min = delta
          minX = x
          minY = y

        // remember the brightest pixel
        } else if (delta > max) {
          max = delta
          maxX = x
          maxY = y
        }
      }
    }

    // if there are no both darker and brighter pixels among siblings, it's not anti-aliasing
    if (min === 0 || max === 0) return false

    // if either the darkest or the brightest pixel has 3+ equal siblings in both images
    // (definitely not anti-aliased), this pixel is anti-aliased
    return (hasManySiblings(a32, minX, minY, width, height) && hasManySiblings(b32, minX, minY, width, height)) ||
       (hasManySiblings(a32, maxX, maxY, width, height) && hasManySiblings(b32, maxX, maxY, width, height))
  }

  function hasManySiblings(img: Uint32Array, x1: number, y1: number, width: number, height: number) {
    const x0 = Math.max(x1 - 1, 0)
    const y0 = Math.max(y1 - 1, 0)
    const x2 = Math.min(x1 + 1, width - 1)
    const y2 = Math.min(y1 + 1, height - 1)
    const val = img[y1 * width + x1]
    let zeroes = x1 === x0 || x1 === x2 || y1 === y0 || y1 === y2 ? 1 : 0

    // go through 8 adjacent pixels
    for (let x = x0; x <= x2; x++) {
      for (let y = y0; y <= y2; y++) {
        if (x === x1 && y === y1) continue
        zeroes += +(val === img[y * width + x])
        if (zeroes > 2) return true
      }
    }
    return false
  }
  let cell = 8
  while (Math.ceil(width / cell) * Math.ceil(height / cell) > 1_000_000) cell *= 2
  let [cols, rows] = [Math.ceil(width / cell), Math.ceil(height / cell)]
  let marked = new Uint8Array(cols * rows)
  const original = marked
  const loX = new Int32Array(marked.length), loY = loX.slice(), hiX = loX.slice(), hiY = loX.slice()
  const originalCell = cell, originalCols = cols
  const threshold = 35215 * .063 ** 2
  const batch = Math.max(1, Math.min(256, Math.floor(1_000_000 / commonWidth) - 4))
  for (let top = 0; top < height; top += batch) {
    const start = Math.max(0, top - 2)
    const end = Math.min(height, top + batch)
    const lastCommon = Math.max(0, Math.min(commonHeight, end + 2) - start)
    const [a, b] = lastCommon ? read(start, lastCommon) : [new Uint8ClampedArray(), new Uint8ClampedArray()]
    const aWords = new Uint32Array(a.buffer, a.byteOffset, a.length / 4)
    const bWords = new Uint32Array(b.buffer, b.byteOffset, b.length / 4)
    for (let y = top; y < end; y++) for (let x = 0, limit = Math.max(y < ah ? aw : 0, y < bh ? bw : 0); x < limit; x++) {
      const row = y - start, i = row * commonWidth + x
      if (x >= commonWidth || y >= commonHeight) {
        if ((x < aw && y < ah) === (x < bw && y < bh)) continue
      } else {
        if (aWords[i] === bWords[i]) continue
        const at = i * 4, opaque = a[at + 3] === 255 && b[at + 3] === 255
        if (distance(a, b, at, at) <= threshold && (opaque || distance(a, b, at, at, false, true) <= threshold)) continue
        if (antialiased(a, x, row, commonWidth, lastCommon, aWords, bWords) || antialiased(b, x, row, commonWidth, lastCommon, bWords, aWords)) continue
      }
      const at = Math.floor(y / cell) * cols + Math.floor(x / cell)
      if (!marked[at]) (marked[at] = 1, loX[at] = hiX[at] = x, loY[at] = hiY[at] = y)
      else (loX[at] = Math.min(loX[at]!, x), hiX[at] = Math.max(hiX[at]!, x), hiY[at] = y)
      mark(x, y)
    }
  }
  for (;;) {
    // Marked cells with at most one cell between them are one area.
    const boxes: [number, number, number, number][] = []
    const left = marked.slice()
    const todo = new Int32Array(left.length)
    for (let start = 0; start < left.length && boxes.length <= 50; start++) {
      if (!left[start]) continue
      const box: [number, number, number, number] = [cols, rows, 0, 0]
      todo[0] = start
      let pending = 1
      left[start] = 0
      while (pending) {
        const at = todo[--pending]!
        const [x, y] = [at % cols, Math.floor(at / cols)]
        box[0] = Math.min(box[0], x), box[1] = Math.min(box[1], y), box[2] = Math.max(box[2], x), box[3] = Math.max(box[3], y)
        for (let ny = Math.max(0, y - 2); ny <= Math.min(rows - 1, y + 2); ny++) for (let nx = Math.max(0, x - 2); nx <= Math.min(cols - 1, x + 2); nx++) {
          if (left[ny * cols + nx]) (left[ny * cols + nx] = 0, todo[pending++] = ny * cols + nx)
        }
      }
      // A box inside or over another one says nothing more.
      for (let i = 0; i < boxes.length; i++) {
        const other = boxes[i]!
        if (box[0] > other[2] || other[0] > box[2] || box[1] > other[3] || other[1] > box[3]) continue
        box[0] = Math.min(box[0], other[0]), box[1] = Math.min(box[1], other[1]), box[2] = Math.max(box[2], other[2]), box[3] = Math.max(box[3], other[3])
        boxes.splice(i, 1)
        i = -1
      }
      boxes.push(box)
    }
    if (boxes.length <= 50) return boxes.map(([x1, y1, x2, y2]) => {
      const step = cell / originalCell
      let left = width, top = height, right = -1, bottom = -1
      for (let y = y1 * step; y < Math.min((y2 + 1) * step, loX.length / originalCols); y++)
        for (let x = x1 * step; x < Math.min((x2 + 1) * step, originalCols); x++) {
          const at = y * originalCols + x
          if (!original[at]) continue
          left = Math.min(left, loX[at]!)
          top = Math.min(top, loY[at]!)
          right = Math.max(right, hiX[at]!)
          bottom = Math.max(bottom, hiY[at]!)
        }
      return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
    })
    // Too many to read: the same on a grid twice as coarse.
    const [wide, high] = [Math.ceil(cols / 2), Math.ceil(rows / 2)]
    const coarse = new Uint8Array(wide * high)
    marked.forEach((on, i) => { if (on) coarse[Math.floor(i / cols / 2) * wide + Math.floor((i % cols) / 2)] = 1 })
    ;[marked, cols, rows, cell] = [coarse, wide, high, cell * 2]
  }
}
