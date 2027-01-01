/** @jsxImportSource ../../vendor/react */
import { useCallback, useState } from '../../vendor/react/react.js'
import { createPortal } from '../../vendor/react/react-dom.js'
import { CursorBox, cursorCss } from './renderer'

export default { title: 'Review/Cursor box', component: CursorBox }

function LabelBox() {
  const [words, setWords] = useState<HTMLSpanElement | null>(null)
  const mount = useCallback((view: CursorBox | null) => {
    const box = view?.box.current
    const label = view?.words.current ?? null
    if (box && label) {
      box.hidden = false
      box.className = 'ac lbl'
      Object.assign(box.style, { transform: 'translate(24px, 24px)', width: '180px', height: '30px', borderRadius: '10px', background: 'rgb(var(--agent))' })
      label.className = 'ac-txt in'
    }
    setWords(label)
  }, [])
  return <><style>{cursorCss}</style><CursorBox ref={mount} />{words && createPortal(<>Review the retry path.<small>2/3</small></>, words)}</>
}

export const Label = { render: () => <LabelBox /> }
