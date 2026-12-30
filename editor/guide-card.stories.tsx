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

export const MovedCode = {
  render() {
    const [open, setOpen] = useState(true)
    return <><style>{css + featureGuideCss}</style>{open && <GuideCard
      rect={{ left: 24, top: 200, bottom: 224, width: 104 }} side="above" feature="moved"
      title="Blue lines are moved code" text="Only the lines edited during the move are red and green."
      close={() => setOpen(false)} />}</>
  }
}
