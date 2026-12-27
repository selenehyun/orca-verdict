/** @jsxImportSource ../vendor/react */
// A note of the review on a line: a card without a decision.
import type { Note } from '../src/format'
import { t } from '../src/i18n'

export const noteCard = (n: Note, i: number) => (
  <div key={`note:${i}`} className="note" role="note">
    <b>{t('note.label')}</b>{n.text}{n.exportToPr ? t('note.export') : ''}{n.unconfirmed && <span className="unverified-why">{t('check.unconfirmed')}</span>}
  </div>
)
