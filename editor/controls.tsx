/** @jsxImportSource ../vendor/react */
// What the header and the hint line share: failNote of github.ts and the state of a PR, in React. The buttons are ui.tsx's.
import { t, text as textOf } from '../src/i18n'
import type { Pending } from './pending'
import { Btn } from './ui'

export const failed = (p: Pending, key: string) => (p.busy(key) ? undefined : p.error(key))
export function FailNote({ p, of, retry }: { p: Pending; of: string; retry?: () => void }) {
  const e = failed(p, of)
  return e ? <span className="hint fail-note" role="alert">{textOf(e)}{retry && <>{' '}<Btn className="link inline" onClick={retry}>{t('action.retry')}</Btn></>}</span> : null
}
export const StateChip = ({ pr }: { pr: { state: string; isDraft?: boolean } }) =>
  <span className={`gh-state ${pr.state.toLowerCase()}`}>{pr.isDraft && pr.state === 'OPEN' ? t('gh.pr.draft') : t(`gh.pr.${pr.state.toLowerCase() as 'open' | 'closed' | 'merged'}`)}</span>
