/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'

export function FileBehaviorCount({ count, open, activate }: { count: number; open: boolean; activate(): void }) {
  return count > 0 ? <button type="button" className="link behavior-count" aria-expanded={open} onClick={activate}>{t('behavior.count', { n: count })}</button> : null
}
