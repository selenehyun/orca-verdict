/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'
import { modKey } from '../src/cursor/geometry'

export function FileBehaviorCount({ count, open, activate }: { count: number; open: boolean; activate(): void }) {
  return count > 0 ? <button type="button" className="link behavior-count" aria-expanded={open} onClick={activate} onKeyDown={(e) => {
    if (e.key === 'Enter' && !e.repeat && !modKey(e) && !e.altKey && !e.shiftKey) {
      e.preventDefault()
      e.currentTarget.click()
    }
  }}>{t('behavior.count', { n: count })}</button> : null
}
