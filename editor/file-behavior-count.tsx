/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'

export function FileBehaviorCount({ count, open, anchor, activate, fileHead }: { count: number; open: boolean; anchor?: string; fileHead?: boolean; activate(): void }) {
  if (count <= 0) return null
  const label = t('behavior.count', { n: count })
  return <button type="button" className="link behavior-count" title={fileHead ? label : undefined} data-anchor={anchor} aria-expanded={open} onClick={activate}>{label}</button>
}
