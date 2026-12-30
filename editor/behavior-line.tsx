/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'
import type { BehaviorPlace } from './github'

export function BehaviorLine({ id, place, row, deleted, activate }: {
  id: string; place: BehaviorPlace; row?: boolean; deleted?: boolean; activate(keyboard: boolean): void
}) {
  const label = (deleted ? `−L${place.line} · ` : '') + t('behavior.title')
  const detail = `${label}: ${place.text}`
  return <button /* own-control: Monaco line label */ type="button" className={row ? 'behavior-under' : 'changed-behavior-inline'}
    data-file={row ? place.path : undefined} data-anchor={row ? `under:${id}` : id} data-side={place.side} data-line={place.line}
    aria-expanded={place.open} aria-label={detail} title={detail} onMouseDown={e => e.stopPropagation()} onClick={e => activate(e.detail === 0)}>
    <span>{place.open ? '…' : label}</span>
  </button>
}
