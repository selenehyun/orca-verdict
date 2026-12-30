/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'

export function FileBehaviorCount({ count, open, anchor, activate }: { count: number; open: boolean; anchor?: string; activate(): void }) {
  return count > 0 ? <button type="button" className="link behavior-count" data-anchor={anchor} aria-expanded={open} onClick={activate}>{t('behavior.count', { n: count })}</button> : null
}
