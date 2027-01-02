/** @jsxImportSource ../vendor/react */
// The place of a picture in Markdown: its link, and while the picture could not be read a frame around that link, with a retry.
import { t } from '../src/i18n'
import type { PictureSize } from '../src/markdown'
import { flushSync } from '../vendor/react/react-dom.js'
import { useLayoutEffect, useRef, useState, type ReactNode } from '../vendor/react/react.js'
import { announce, roomOf } from './github'
import { Icon } from './icons'
import { Btn } from './ui'

/** `again`: it failed before, and is read once more. Without a state only the link shows, with its picture or its words. */
type Unread = 'failed' | 'again' | undefined
/** What the code that reads the picture holds of its place; it acts once the place is on the page. */
export type PicturePlace = { show(state: Unread): void }
export const picturePlace = (): PicturePlace => ({ show() {} })

/** The picture whose retry the person pressed, until its answer: only that one is spoken, once. */
let pressed: string | undefined
export function pictureAnswered(id: string, failed: boolean) {
  if (pressed !== id) return
  pressed = undefined
  if (failed) announce(t('screens.failed'))
}
export function focusPicture(link: HTMLElement) {
  if (!link.matches('a')) link.tabIndex = -1 // a picture with no page to open
  link.focus({ preventScroll: true })
}

/** `children`: the picture's link. `alone`: nothing else is on its line, so the frame can take the picture's room. */
export function PictureAt({ place, id, name, anchor, failed, alone, size, own, retry, children }: {
  place: PicturePlace; id: string; name: string; anchor: string; failed: boolean; alone: boolean; size?: PictureSize; own?: [number, number]; retry: () => void; children?: ReactNode
}) {
  const at = useRef<HTMLSpanElement>(null)
  const [state, setState] = useState<Unread>(failed ? 'failed' : undefined)
  useLayoutEffect(() => {
    place.show = (next) => {
      const held = document.activeElement?.parentElement === at.current && document.activeElement?.matches('button')
      flushSync(() => setState(next))
      if (held && !next) focusPicture(at.current!.firstElementChild as HTMLElement) // the button is gone
    }
  }, [place])
  const room = roomOf(size, own)
  const [width, height] = room ? [room.width, room.width * room.ratio[1] / room.ratio[0]] : [size?.width ?? Infinity, size?.height ?? Infinity]
  const box = alone && width >= 160 && height >= 64
  return <span ref={at} className="picture-at" data-unread={state && (box ? 'box' : 'line')} data-again={state === 'again' ? '' : undefined} data-sized={box && room ? '' : undefined}
    style={state && box && room ? { width: `min(100%, ${room.width}px)`, aspectRatio: room.ratio.join(' / ') } : undefined}>
    {state && <span className="unread-icon" aria-hidden="true"><Icon name="imageOff" size={box ? 16 : 14} /><span className="spin" /></span>}
    {children}
    {state && <>
      <span className={box ? 'unread-said' : 'unread-said symbols-said'}><span>{t('screens.failed')}</span><span>{t('screens.reading')}</span></span>
      <Btn className="link inline" data-anchor={anchor} aria-label={`${t('action.retry')}, ${name}`} title={box ? undefined : `${t('screens.failed')} ${t('action.retry')}`}
        aria-disabled={state === 'again' ? 'true' : undefined} onClick={() => {
          if (state === 'again') return
          pressed = id
          place.show('again')
          retry()
        }}>{box ? t('action.retry') : <Icon name="refresh" size={12} />}</Btn>
    </>}
  </span>
}
