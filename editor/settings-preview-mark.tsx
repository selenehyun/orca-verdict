/** @jsxImportSource ../vendor/react */
import { useLayoutEffect, useRef } from '../vendor/react/react.js'

export function SettingsPreviewMark() {
  const ref = useRef<HTMLDivElement>(null)
  const previous = useRef<HTMLElement | null>(null)

  const place = (slide: boolean) => {
    const mark = ref.current!
    const list = mark.parentElement!
    const setting = list.querySelector<HTMLElement>('[data-preview-setting]')!
    const { top } = setting.getBoundingClientRect()
    const listBox = list.getBoundingClientRect()
    // Use the list's own coordinates even while the dialog scales in.
    const scale = listBox.height / parseFloat(getComputedStyle(list).height)
    const position = (y: number) => `translateY(${(y - listBox.top) / scale + list.scrollTop - list.clientTop}px)`
    const end = { transform: position(top), height: getComputedStyle(setting).height }
    const from = mark.getBoundingClientRect()
    const moved = previous.current && previous.current !== setting
    previous.current = setting
    if (slide && end.transform === mark.style.transform && end.height === mark.style.height) return
    for (const animation of mark.getAnimations()) animation.cancel()
    Object.assign(mark.style, end)
    if (slide && moved && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      mark.animate([{ transform: position(from.top), height: `${from.height / scale}px` }, end], { duration: 150, easing: 'ease-out' })
    }
  }

  useLayoutEffect(() => place(true))
  useLayoutEffect(() => {
    const list = ref.current!.parentElement!
    const snap = () => place(false)
    const observer = new ResizeObserver(snap)
    observer.observe(list)
    for (const section of list.querySelectorAll('section')) observer.observe(section)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    motion.addEventListener('change', snap)
    window.addEventListener('resize', snap)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', snap)
      window.removeEventListener('resize', snap)
    }
  }, [])

  return <div ref={ref} className="settings-preview-mark" aria-hidden="true" />
}
