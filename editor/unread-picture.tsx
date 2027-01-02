/** @jsxImportSource ../vendor/react */
// The place of a picture in Markdown: its link, and while the picture could not be read a frame around that link, with a retry.
import { t, text } from '../src/i18n'
import type { PictureSize } from '../src/markdown'
import { flushSync } from '../vendor/react/react-dom.js'
import { useLayoutEffect, useRef, useState, type ReactNode } from '../vendor/react/react.js'
import { announce, roomOf } from './github'
import { Icon } from './icons'
import { flash } from './main'
import { Btn } from './ui'

/** Why it could not be read, where that is known (`whyOf`). */
export type Failure = { why?: string }
/** `again`: it failed before, and is read once more. Without one only the link shows, with its picture or its words. */
type Unread = Failure | 'again' | undefined
/** What the code that reads the picture holds of its place; it acts once the place is on the page. */
export type PicturePlace = { show(state: Unread): void }
export const picturePlace = (): PicturePlace => ({ show() {} })

/** The picture whose retry the person pressed, until its answer: only that one is spoken, once. */
let pressed: string | undefined
export function pictureAnswered(id: string, failure?: Failure) {
  if (pressed !== id) return
  pressed = undefined
  if (failure?.why) flash(said(failure), 6000) // in full, and spoken: a small frame cuts it
  else if (failure) announce(said(failure))
}
const said = (failure: Failure) => failure.why ? text(failure.why) : t('screens.failed')
export function focusPicture(link: HTMLElement) {
  if (!link.matches('a')) link.tabIndex = -1 // a picture with no page to open
  link.focus({ preventScroll: true })
}

const LOWEST = 64
/** `children`: the picture's link. `alone`: nothing else is on its line, so the frame can take the picture's room. */
export function PictureAt({ place, id, name, anchor, failed, alone, size, own, retry, children }: {
  place: PicturePlace; id: string; name: string; anchor: string; failed?: Failure; alone: boolean; size?: PictureSize; own?: [number, number]; retry: () => void; children?: ReactNode
}) {
  const at = useRef<HTMLSpanElement>(null)
  const [failure, setFailure] = useState(failed)
  const [again, setAgain] = useState(false)
  const [low, setLow] = useState(false)
  const room = roomOf(size, own)
  /** A frame as low as the picture would be here cannot hold the words. Found once, when it failed: the frame stays as it is while it is read again. */
  const measure = () => {
    const wide = at.current?.closest('p')?.clientWidth // none once it has left the page
    setLow(!!wide && !!room && Math.min(wide, room.width) * room.ratio[1] / room.ratio[0] < LOWEST)
  }
  useLayoutEffect(() => {
    place.show = (next) => {
      const held = document.activeElement?.parentElement === at.current && document.activeElement?.matches('button')
      flushSync(() => {
        setAgain(next === 'again')
        if (next !== 'again') setFailure(next)
        if (next && next !== 'again' && !at.current?.dataset.unread) measure()
      })
      if (held && !next) focusPicture(at.current!.firstElementChild as HTMLElement) // the button is gone
    }
    // One that starts with its frame can be drawn before it is on the page: found with its first size, before it is painted.
    if (!failed) return
    const first = new ResizeObserver(() => {
      measure()
      first.disconnect()
    })
    first.observe(at.current!)
    return () => first.disconnect()
  }, [place])
  const [width, height] = room ? [room.width, room.width * room.ratio[1] / room.ratio[0]] : [size?.width ?? Infinity, size?.height ?? Infinity]
  const box = alone && !low && width >= 160 && height >= LOWEST
  const retryName = `${t('action.retry')}, ${name}`
  return <span ref={at} className="picture-at" role={failure && 'group'} aria-label={failure && name} data-unread={failure && (box ? 'box' : 'line')} data-again={again ? '' : undefined} data-sized={box && room ? '' : undefined}
    style={failure && box && room ? { width: `min(100%, ${room.width}px)`, aspectRatio: room.ratio.join(' / ') } : undefined}>
    {failure && <span className="unread-icon" title={box ? undefined : said(failure)} aria-hidden="true"><Icon name="imageOff" size={box ? 16 : 14} /><span className="spin" /></span>}
    {children}
    {failure && <>
      <span className={box ? 'unread-said' : 'unread-said symbols-said'} title={box && failure.why ? said(failure) : undefined}><span>{said(failure)}</span><span>{t('screens.reading')}</span></span>
      <Btn className="link inline" data-anchor={anchor} aria-label={retryName} title={box ? undefined : retryName}
        aria-disabled={again ? 'true' : undefined} onClick={() => {
          if (again) return
          pressed = id
          place.show('again')
          retry()
        }}>{box ? t('action.retry') : <Icon name="refresh" size={12} />}</Btn>
    </>}
  </span>
}
