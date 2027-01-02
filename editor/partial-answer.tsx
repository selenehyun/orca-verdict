/** @jsxImportSource ../vendor/react */
import { useEffect, useState } from '../vendor/react/react.js'
import { t, text as textOf } from '../src/i18n'
import { isUsageLimit } from '../src/usage-limit'

// Orca's editors share the plugin's origin. The browser releases the lock when its frame goes away.
export const liveAnswerLock = (requestId: string) => `verdict:answer:${requestId}`

export function PartialAnswer({ steps, error, pendingId, retry, close }: { steps: number; error: string; pendingId?: string; retry(): void; close?(): void }) {
  const [ready, setReady] = useState<string>()
  useEffect(() => {
    if (!pendingId || !navigator.locks) return
    const stop = new AbortController()
    // A saved stopped reason is provisional while another frame still holds the writer's lock.
    void navigator.locks.request(liveAnswerLock(pendingId), { mode: 'shared', signal: stop.signal }, () => setReady(pendingId))
      .catch(() => { if (!stop.signal.aborted) setReady(pendingId) })
    return () => stop.abort()
  }, [pendingId])
  if (pendingId && navigator.locks && ready !== pendingId) return null
  return <div className="live-error" role="alert">
    {t('answer.partial', { n: steps, error: textOf(error) })}
    {!isUsageLimit(error) && <button type="button" className="btn" onClick={retry}>{t('action.retry')}</button>}
    {close && <button type="button" className="link" onClick={close}>{t('action.close')}</button>}
  </div>
}
