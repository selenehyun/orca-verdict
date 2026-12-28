/** @jsxImportSource ../vendor/react */
// How a REVIEW.md draft stands (skills.ts): the last row of the Review skills menu, and for a repository without one also the box
// above the files of the left list. Each has its own `id`, as both can show at once.
import { t } from '../src/i18n'
import { useEffect, useState } from '../vendor/react/react.js'
import { FailNote } from './controls'
import { Radios } from './cursor/settings'
import { elapsed } from './github'
import { Icon } from './icons'
import { draft, draftState, invited, putAway, type RowId, seenDraft } from './skills'
import { Btn, BusyBtn } from './ui'

export const invite = () => invited() && <DraftRow id="invite-md" />
// Header redraws replace their elements. Keep the spinner at the same point in its cycle.
export const LookSpin = () => <span className="spin" aria-hidden="true" style={{ animationDelay: `-${Date.now() % 1_000}ms` }} />

function LookClock({ at }: { at: number }) {
  const [time, setTime] = useState(() => elapsed(at))
  useEffect(() => {
    const tick = setInterval(() => setTime(elapsed(at)), 1_000)
    return () => clearInterval(tick)
  }, [at])
  return <span className="skills-look-clock" aria-hidden="true">{time}</span>
}

export function DraftRow({ id }: { id: RowId }) {
  const s = draftState(id)
  if (!s) return null
  const inList = id === 'invite-md'
  const title = <b id={id}>{s.title}</b>
  return (
    <div className="skills-md" role="group" aria-labelledby={id}>
      {inList ? <div className="skills-head">{title}<Btn className="icon-btn" title={t('skills.draftAway')} aria-label={t('skills.draftAway')} onClick={putAway}><Icon name="close" size={12} /></Btn></div> : title}
      {s.why && <p className="hint" id={`${id}-why`}>{s.why}</p>}
      {s.look && <>
        {s.look.lines.map((x) => <p className="hint" key={x}>{x}</p>)}
        {s.now && <p className="skills-now" data-say="">{s.now}</p>}
      </>}
      {s.progress && <>
        <ol className="skills-look-steps" role="list">
          {s.progress.steps.map(({ state, label }, i) => <li key={i} data-step={state} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="skills-look-mark" aria-hidden="true">{state === 'now' ? <LookSpin /> : state === 'done' ? '✓' : state === 'unavailable' ? '–' : '○'}</span>
            <span>{label}</span>
            {state === 'now' && <LookClock at={s.progress!.at} />}
          </li>)}
        </ol>
        <p className="hint">{t('skills.lookWait')}</p>
      </>}
      <div className={`skills-foot${s.progress ? ' skills-look-actions' : ''}`}>
        {s.fails && <FailNote p={s.presses} of={s.key} retry={s.again ? () => draft(id) : undefined} />}
        {!inList && <span className="spacer" />}
        {s.showTerminal && <Btn className="btn sm" onClick={s.showTerminal}>{t('handoff.showTerminal')}</Btn>}
        {s.ready && <BusyBtn className="btn sm" busy={s.ready.busy} onClick={() => seenDraft(s.ready!.project, true)}>{t('skills.viewDraft')}</BusyBtn>}
        {s.make && <BusyBtn className="btn sm" aria-describedby={s.why ? `${id}-why` : undefined} busy={s.busy} onClick={() => draft(id)}>{s.make}</BusyBtn>}
      </div>
      {s.look && <div className="skills-mode">
        <span>{t('skills.lookMode')}</span>
        <Radios className="segmented" label={t('skills.lookMode')} values={['auto', 'tell']} chosen={s.look.mode.chosen} choose={s.look.mode.choose} item={(v) => ({ className: 'seg', children: t(`skills.lookMode.${v}`) })} />
      </div>}
    </div>
  )
}
