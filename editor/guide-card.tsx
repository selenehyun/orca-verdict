/** @jsxImportSource ../vendor/react */
import type { CSSProperties } from '../vendor/react/react.js'
import { t } from '../src/i18n'
import { Icon } from './icons'

export function GuideCard({ rect, close }: { rect: Pick<DOMRect, 'left' | 'bottom' | 'width'>; close(): void }) {
  const width = Math.min(320, innerWidth - 24)
  const left = Math.max(12, Math.min(rect.left, innerWidth - width - 12))
  const arrow = Math.max(14, Math.min(rect.left + rect.width / 2 - left, width - 14))
  return <aside className="feature-guide" style={{ left, top: rect.bottom + 10, width, '--guide-arrow': `${arrow}px` } as CSSProperties} aria-label={t('order.startTitle')}>
    <strong>{t('order.startTitle')}</strong>
    <p>{t('order.intro')}</p>
    <button type="button" className="icon-btn" aria-label={t('action.close')} aria-keyshortcuts="Escape" onClick={close}><Icon name="close" /></button>
  </aside>
}
