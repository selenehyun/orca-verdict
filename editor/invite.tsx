/** @jsxImportSource ../vendor/react */
// How a REVIEW.md draft stands (skills.ts): the last row of the Review skills menu, and for a repository without one also the box
// above the files of the left list. Each has its own `id`, as both can show at once.
import { t } from '../src/i18n'
import { FailNote } from './controls'
import { Radios } from './cursor/settings'
import { Icon } from './icons'
import { draft, draftState, invited, putAway, type RowId, seenDraft } from './skills'
import { Btn, BusyBtn } from './ui'

export const invite = () => invited() && <DraftRow id="invite-md" />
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
        {s.now && <p className="skills-now">{s.now}</p>}
      </>}
      <div className="skills-foot">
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
