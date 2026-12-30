/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'
import { Icon } from './icons'

export function GuideCard({ rect, title = t('order.startTitle'), text = t('order.intro'), step, next, close }: {
  rect: Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width'>; title?: string; text?: string; step?: number; next?: () => void; close(): void
}) {
  const width = Math.min(320, innerWidth - 24)
  const left = Math.max(12, Math.min(rect.left, innerWidth - width - 12))
  const arrow = Math.max(14, Math.min(rect.left + rect.width / 2 - left, width - 14))
  const above = step !== undefined && innerHeight - rect.bottom < 160
  const below = step === 1 ? Math.max(rect.bottom, document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0) : rect.bottom
  const style = { left, ...(above ? { bottom: innerHeight - rect.top + 10 } : { top: below + 10 }), width, '--guide-arrow': `${arrow}px` }
  return <aside className="feature-guide" data-above={above || undefined} data-detached={below > rect.bottom || undefined} data-first-step={step} style={style} aria-label={title}>
    <strong>{title}</strong>
    <p>{text}</p>
    {step !== undefined && <footer><span>{step}/3</span><button className="btn sm primary" type="button" onClick={next ?? close}>{t(next ? 'first.next' : 'action.close')}</button></footer>}
    <button type="button" className="icon-btn" aria-label={t('action.close')} aria-keyshortcuts="Escape" onClick={close}><Icon name="close" /></button>
  </aside>
}
