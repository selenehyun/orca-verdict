/** @jsxImportSource ../../vendor/react */
import type { RefObject } from '../../vendor/react/react.js'
import { keyOf, t } from '../../src/i18n'

export function StartCard({ title, rows, pick }: {
  title: string
  rows: { name: string; title: string; reason?: string }[]
  pick(index: number): void
}) {
  return <>
    <h3>{title}</h3>
    <ol>{rows.map((row, i) => <li key={i}>
      <button type="button" title={row.title} onClick={() => pick(i)}>
        <kbd>{i + 1}</kbd><b>{row.name}</b>
        {row.reason && <span>{` — ${row.reason}`}</span>}
      </button>
    </li>)}</ol>
    <p>{t('start.keys', { n: rows.length })}</p>
  </>
}

export function AskOffer({ button, hidden, ask }: {
  button: RefObject<HTMLButtonElement | null>
  hidden: boolean
  ask(): void
}) {
  const key = hidden ? undefined : keyOf('ask')
  return <button /* own-control: the floating offer is measured beside the selected text */ type="button" className="ac-ask" ref={button} hidden={hidden}
    title={hidden ? undefined : t('select.askTitle')}
    onMouseDown={(e) => e.preventDefault()} onClick={ask}>
    {!hidden && t('select.ask')}{key && <kbd>{key}</kbd>}
  </button>
}

export function RemarkDetail({ head, basis, reason, keys }: { head: string; basis: string; reason: string; keys: string }) {
  return <>
    <div className="ac-det-head">{head}</div>
    <button /* own-control: the quoted code is the press area */ className="ac-basis">{basis}</button>
    <div className="ac-det-why">{reason}</div>
    <div className="ac-det-keys">{keys}</div>
  </>
}
