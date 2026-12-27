/** @jsxImportSource ../vendor/react */
// The small parts the zones in React share: btn, busyBtn and failNote of github.ts, in React.
import type { ComponentProps, MouseEvent } from '../vendor/react/react.js'
import { t, text as textOf } from '../src/i18n'
import type { Pending } from './pending'

/** Its press is not a click elsewhere, which closes the open popovers. */
export const Btn = ({ onClick, ...rest }: Omit<ComponentProps<'button'>, 'onClick'> & { onClick: (e: MouseEvent<HTMLButtonElement>) => void }) =>
  <button type="button" {...rest} onClick={(e) => { e.stopPropagation(); onClick(e) }} />
export const BusyBtn = ({ busy, disabled, children, ...rest }: ComponentProps<typeof Btn> & { busy: boolean }) =>
  <Btn {...rest} disabled={busy || disabled} aria-busy={busy || undefined}>{busy && <><span className="spin" aria-hidden="true" />{' '}</>}{children}</Btn>
export const failed = (p: Pending, key: string) => (p.busy(key) ? undefined : p.error(key))
export function FailNote({ p, of, retry }: { p: Pending; of: string; retry?: () => void }) {
  const e = failed(p, of)
  return e ? <span className="hint fail-note" role="alert">{textOf(e)}{retry && <>{' '}<Btn className="link" onClick={retry}>{t('action.retry')}</Btn></>}</span> : null
}
export const StateChip = ({ pr }: { pr: { state: string; isDraft?: boolean } }) =>
  <span className={`gh-state ${pr.state.toLowerCase()}`}>{pr.isDraft && pr.state === 'OPEN' ? t('gh.pr.draft') : t(`gh.pr.${pr.state.toLowerCase() as 'open' | 'closed' | 'merged'}`)}</span>
