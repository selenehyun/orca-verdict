/** @jsxImportSource ../vendor/react */
import { Button, Dialog, DialogContent, Input, PortalContainerContext, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider } from '../vendor/orca-ui/orca-ui.js'
import { useEffect, useRef, useState, type ReactNode } from '../vendor/react/react.js'
import { t, text } from '../src/i18n'
import { type PrChoice } from '../src/gh-model'
import { STATUS_PREFIX } from '../src/build.mjs'

export function LaunchButton({ primary, small, className, onClick, ...props }: Parameters<typeof Button>[0] & { primary?: boolean; small?: boolean }) {
  return <Button type="button" variant={primary ? 'default' : 'outline-strong'} size={small ? 'xs' : 'toolbar'} className={['btn', primary && 'primary', small && 'sm', className].filter(Boolean).join(' ')} {...props} onClick={(e) => { e.stopPropagation(); onClick?.(e) }} />
}

export function ReviewLoadError({ errors, retry }: { errors: string[]; retry?: () => void }) {
  return <div className="error" role="alert">
    <h1>{t('error.cantShow')}</h1>
    {!retry && <p>{t('error.fixInSource')}</p>}
    <ul>{errors.map((error, i) => <li key={i}>{error}</li>)}</ul>
    {retry && <LaunchButton onClick={retry}>{t('action.retry')}</LaunchButton>}
  </div>
}

export function Launcher({ container, welcome, field, preview, note, projects, remote, local, status, alert, options, candidates, choose, github, agent, keys, picker, docs }: {
  container: HTMLElement
  welcome?: string
  field: Parameters<typeof Input>[0]
  preview: string
  note: string
  projects: { items: { id: string; name: string }[]; hidden: boolean; picked: string; choose(id: string): void }
  remote: ReactNode
  local: ReactNode
  status: string
  alert: boolean
  options: string
  candidates: PrChoice[]
  choose(pr: PrChoice): void
  github: ReactNode
  agent: ReactNode
  keys: ReactNode
  picker: ReactNode
  docs(): void
}) {
  const fieldNode = <Input {...field} type="text" className="gh-url" spellCheck={false} autoComplete="off" />
  const previewNode = <p className="gh-preview">{preview}</p>
  const statusNode = <p className="gh-hint" role={alert ? 'alert' : 'status'} aria-live="polite">{status}</p>
  if (welcome) return <main className="gh welcome">
    <h1>{t('welcome.title')}</h1><p>{t('welcome.desc')}</p>
    <div className="welcome-cards">
      <section className="welcome-card" aria-labelledby="welcome-pr">
        <h2 id="welcome-pr">{t('welcome.github')}</h2><p>{t('welcome.ghDesc')}</p>
        <div className="welcome-actions">{fieldNode}{remote}</div>{previewNode}{statusNode}{github}
      </section>
      {agent}
    </div>
    {keys}
    <footer><span>{t('welcome.reopen', { command: `${STATUS_PREFIX}Verdict: get started` })}</span><a href="https://github.com/selenehyun/orca-verdict#readme" onClick={(e) => { e.preventDefault(); docs() }}>{t('welcome.docs')}</a></footer>
    {picker}
  </main>
  return <PortalContainerContext value={container}><Dialog open><DialogContent
    className="gh gh-submit gh-open" surface="opaque-panel" overlayClassName="gh-open-scrim" showCloseButton={false}
    aria-modal="true" aria-labelledby="gh-open-title" aria-describedby={undefined}
    onOpenAutoFocus={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}
  >
    <h1 id="gh-open-title">{t('gh.openTitle')}</h1>
    <div className="gh-choices" role="group" aria-label={t('gh.changePr')} hidden={!candidates.length}>
      {!!candidates.length && <p>{text(options)}</p>}
      {candidates.map((pr) => <LaunchButton key={`${pr.owner}/${pr.repo}#${pr.number}`} small className="gh-choice" title={pr.title} onClick={() => choose(pr)}>
        <b>{pr.owner}/{pr.repo}#{pr.number}</b><span className="gh-choice-title">{pr.title}</span><span className={`gh-state ${pr.state.toLowerCase()}`}>{pr.isDraft && pr.state === 'OPEN' ? t('gh.pr.draft') : t(`gh.pr.${pr.state.toLowerCase() as 'open' | 'closed' | 'merged'}`)}</span>
      </LaunchButton>)}
    </div>
    <p className="gh-hint">{t('gh.openDesc')}</p>
    {fieldNode}{previewNode}
    <p className="gh-hint">{note}</p>
    <label className="gh-pick-row" hidden={projects.hidden}>{t('gh.local.project')}
      <Select value={projects.picked || undefined} onValueChange={projects.choose}>
        <SelectTrigger size="xs" className="gh-pick" aria-label={t('gh.local.project')} onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
          e.preventDefault()
          const at = projects.items.findIndex(({ id }) => id === projects.picked)
          const next = projects.items[at + (e.key === 'ArrowDown' ? 1 : -1)]
          if (next) projects.choose(next.id)
        }}><SelectValue /></SelectTrigger>
        <SelectContent position="popper" className="gh-project-list">
          {projects.items.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
        </SelectContent>
      </Select>
    </label>
    <div className="gh-row gh-actions">{remote}{local}</div>{statusNode}
  </DialogContent></Dialog></PortalContainerContext>
}

export function WelcomeKeys({ keys }: { keys: [string | undefined, string][] }) {
  return <div className="welcome-keys"><strong>{t('welcome.keys')}</strong>{keys.map(([key, label]) => key && <span key={label}><kbd>{key}</kbd>{' '}{label}</span>)}</div>
}

export function WelcomeAgent({ start, toggle, status, retry, blocked }: { start: ReactNode; toggle: ReactNode; status: string; retry: ReactNode; blocked: boolean }) {
  return <section className="welcome-card" aria-labelledby="welcome-agent">
    <h2 id="welcome-agent">{t('welcome.agent')}</h2><p>{t('welcome.agentDesc')}</p>
    <div className="agent-picker-control btn-group">{start}{toggle}</div>
    <div className={`welcome-state${blocked ? ' blocked' : ''}`}><p role="status">{status}</p>{retry}</div>
  </section>
}

export function WelcomeGitHub({ checking, error, retry }: { checking: boolean; error: string; retry(): void }) {
  const blocked = !checking && !!error
  return <div className={`welcome-state${blocked ? ' blocked' : ''}`}><p role="status">{
    checking ? t('welcome.checking') : blocked ? error.split(/(gh auth login|brew install gh)/).map((part, i) => i % 2 ? <code key={i}>{part}</code> : part)
      : <><span className="codicon codicon-check" aria-hidden="true" />{' '}{t('welcome.ghReady')}</>
  }</p><LaunchButton hidden={!blocked} id="welcome-pr-recheck" aria-labelledby="welcome-pr-recheck welcome-pr" onClick={retry}>{t('welcome.recheck')}</LaunchButton></div>
}

export function AgentDisclosure() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
}

export function PickerView({ problem, next, search, announcement, rail, rows, effort }: {
  problem: string
  next: boolean
  search(): void
  announcement: string
  rail: ReactNode
  rows: ReactNode
  effort?: ReactNode
}) {
  return <>
    <Input type="search" placeholder={t('agent.searchChoice')} aria-label={t('agent.searchChoice')} onInput={search} />
    <span className="agent-picker-announcement" role="status">{announcement}</span>
    <div className="agent-picker-content">
      {problem && <p id="agent-problem">{problem}</p>}
      {next && <p>{t('agent.choiceNext')}</p>}
      <div className="agent-picker-grid"><div className="agent-picker-rail">{rail}</div><div className="agent-picker-rows">{rows}</div></div>
      {effort}
    </div>
  </>
}

export function PickerLoading({ label }: { label: string }) {
  return <p className="agent-picker-loading" aria-hidden="true"><span className="spin" aria-hidden="true" />{label}</p>
}

export function PickerRow({ label, id, active, action, level }: { label: string; id: string; active: boolean; action(): void; level: string }) {
  return <Button type="button" size="toolbar" variant="ghost-muted" className="agent-picker-row" aria-pressed={active} data-pick={id} onClick={(e) => { e.stopPropagation(); action() }}>
    <span>{label}{level && <span className="agent-chip-effort">{' '}{level}</span>}</span>{active && <span aria-hidden="true">✓</span>}
  </Button>
}

export function Effort({ levels, index, save }: { levels: { value: string; label: string }[]; index: number; save(value: string): void }) {
  const [at, setAt] = useState(index)
  const adjusting = useRef(false)
  const stepKey = (key: string) => /^(Arrow(Left|Right|Up|Down)|Home|End|PageUp|PageDown)$/.test(key)
  const commit = (value: number) => {
    adjusting.current = false
    const level = levels[value]
    if (level) save(level.value)
  }
  useEffect(() => setAt(index), [index])
  const label = levels[at]?.label ?? levels[index]!.label
  return <div className="agent-picker-effort"><span>{label}</span><div className="agent-picker-scale"><Slider
    min={0} max={levels.length - 1} step={1} value={[at]}
    thumbLabels={[t('agent.effort')]} thumbValueLabels={[label]}
    onValueChange={([value]) => { if (value !== undefined) setAt(value) }}
    onValueCommit={([value]) => { if (!adjusting.current && value !== undefined) commit(value) }}
    onKeyDownCapture={(e) => { if (stepKey(e.key)) adjusting.current = true }}
    onKeyUp={(e) => { if (adjusting.current && stepKey(e.key)) commit(at) }}
    onBlur={() => { if (adjusting.current) commit(at) }}
  /><div className="agent-picker-stops" aria-hidden="true">{levels.map(({ value }) => <i key={value} />)}</div></div></div>
}
