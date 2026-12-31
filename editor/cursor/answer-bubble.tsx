/** @jsxImportSource ../../vendor/react */
import type { ReactElement } from '../../vendor/react/react.js'
import { t } from '../../src/i18n'
import { Icon } from '../icons'
import { apart } from '../review-root'
import { Btn } from '../ui'

export function AnswerBubble({ response, close }: { response?: ReactElement; close(): void }) {
  if (!response) return <span className="ac-question-dots" role="status" aria-label={t('ask.waitingReply')}><i /><i /><i /></span>
  const label = t('action.close')
  return <>
    <Btn className="btn sm icon ac-question-close" aria-keyshortcuts="Escape" aria-label={label} title={label} onClick={close}>
      <Icon name="close" size={12} />
    </Btn>
    {apart([response])}
  </>
}
