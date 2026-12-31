/** @jsxImportSource ../../vendor/react */
import { AnswerBubble } from './answer-bubble'
import { cursorCss } from './renderer'

export default { title: 'Review/Answer bubble', component: AnswerBubble }

export const Answer = {
  render() {
    return <><style>{cursorCss}</style><section className="ac-selection ac-question">
      <AnswerBubble response={<div className="answer-text">The retry uses the same key.</div>} close={() => {}} />
    </section></>
  },
}
