/** @jsxImportSource ../vendor/react */
import type { ReactNode } from '../vendor/react/react.js'
import { coded } from '../src/i18n'
import { PartialAnswer } from './partial-answer'
import { css } from './style'

export default {
  title: 'Review/Partial finding answer',
  component: PartialAnswer,
  decorators: [(Story: () => ReactNode) => <><style>{css}</style><Story /></>],
  argTypes: { retry: { action: 'retry' } },
}

export const Reopened = { args: { steps: 1, error: coded('live.stopped') } }
