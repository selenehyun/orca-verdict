/** @jsxImportSource ../vendor/react */
import { useState } from '../vendor/react/react.js'
import { GuideCard } from './guide-card'
import { css, featureGuideCss } from './style'

export default { title: 'Review/Guide card', component: GuideCard }

export const ReviewOrderMap = {
  render() {
    const [open, setOpen] = useState(true)
    return <><style>{css + featureGuideCss}</style>{open && <GuideCard rect={{ left: 24, top: 12, bottom: 40, width: 104 }} close={() => setOpen(false)} />}</>
  }
}
