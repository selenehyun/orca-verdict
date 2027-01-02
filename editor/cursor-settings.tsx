/** @jsxImportSource ../vendor/react */
// The window with a switch for each thing the agent cursor does, and a moving picture of the one the pointer or the keyboard is on.
import { clearNpmTypeAnswers } from './symbols'
import { AI_FEATURES, type Feature } from '../src/cursor/cue'
import type { Level } from '../src/cursor/screen'
import { asUse, OUTCOMES, USE_KEY, USE_SETTING, useOf, type Use } from '../src/cursor/use'
import { NEW_CODE_SETTING } from '../src/new-code'
import { NPM_TYPES_CONSENT, NPM_TYPES_KEY, npmTypesEnabled } from '../src/npm-types-setting'
import { locale, t } from '../src/i18n'
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from '../vendor/react/react.js'
import { flushSync } from '../vendor/react/react-dom.js'
import { Preview } from './cursor-preview'
import { SettingsPreviewMark } from './settings-preview-mark'
import type { SharedServerAction, SharedServerStatus } from '../src/shared-server-release'
import { paced, stored, tab } from './pending'
import { isEsc, openWindow, Window } from './window'

export type CursorSettings = { level(): Level; off(): ReadonlySet<Feature>; set(f: Feature, on: boolean): void; /** The last change was not saved, and is undone. */ unsaved(): boolean; /** What this tab counted and has not sent yet. */ sendUse(): Promise<unknown> }

const GROUPS: ['asked' | 'first', Feature[]][] = [['asked', ['drag', 'names', 'answers']], ['first', ['evidence', 'summary', 'next']]]
const all = GROUPS.flatMap(([, features]) => features)
let lastServer: SharedServerStatus | undefined

export function openCursorSettings(settings: CursorSettings) {
  openWindow({
    draw: () => <Features key={locale()} settings={settings} />,
    key: (event) => {
      const cancel = document.querySelector<HTMLButtonElement>('[data-key="symbolServerBeta.cancel"], [data-key="npmTypes.cancel"]:not([disabled])')
      if (!cancel || !isEsc(event)) return false
      event.preventDefault()
      if (!event.repeat) cancel.click()
      return true
    }
  })
  document.querySelector<HTMLElement>('.cur-set [role=switch]')?.focus()
}

/** The usage record: read when the window opens, and again when it or its switch changes. None until it is read. */
function useRecord(sendUse: CursorSettings['sendUse']) {
  const [record, setRecord] = useState<{ on: boolean; use: Use }>()
  const [unsaved, setUnsaved] = useState(false)
  useEffect(() => {
    let closed = false
    let again = 0
    const read = async () => {
      clearTimeout(again)
      try {
        const [on, use] = await Promise.all([orca.settings.get(USE_SETTING), orca.storage.get(USE_KEY)])
        if (!closed) setRecord({ on: on !== false, use: asUse(use) })
      } catch (e) {
        // Orca can refuse a read (its message limit).
        if (!closed) again = window.setTimeout(read, (e as { retryAfterMs?: number }).retryAfterMs ?? 1000)
      }
    }
    const changes = [
      orca.storage.onDidChange(({ key }) => void (key === USE_KEY && read())),
      orca.settings.onDidChange(({ key }) => void (key === USE_SETTING && read()))
    ]
    void read()
    void sendUse()
    return () => {
      closed = true
      clearTimeout(again)
      for (const c of changes) c.dispose()
    }
  }, [])
  const keep = (on: boolean) => {
    setUnsaved(false)
    void orca.settings.set(USE_SETTING, on).catch((e: unknown) => {
      console.warn('usage record switch not saved', e)
      setUnsaved(true)
    })
  }
  return { record, keep, unsaved }
}

function Numbers({ use, of }: { use: Use; of: Feature }) {
  const { counts, rest, told } = useOf(use, of, new Date())
  const [, followed, , , ms] = counts
  const seconds = (ms / followed / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 })
  return (
    <>
      <dl>{told.map((o) => <div key={o} data-of={o}><dt>{t(`cursorSet.use.${o}`)}</dt><dd>{counts[OUTCOMES.indexOf(o)]}</dd></div>)}</dl>
      <p className="gh-hint">{followed > 0 && t('cursorSet.use.took', { seconds })} {rest > 0 && t('cursorSet.use.rest', { n: rest })}</p>
    </>
  )
}

function Features({ settings }: { settings: CursorSettings }) {
  const [selected, setAt] = useState<Feature | 'packageBeta' | 'serverBeta' | 'npmBeta' | 'newCode'>('drag')
  const [npm, setNpm] = useState<unknown>()
  const [npmAsk, askNpm] = useState(false)
  const [npmBusy, setNpmBusy] = useState(false)
  const [npmFailed, setNpmFailed] = useState(false)
  const npmOn = npmTypesEnabled(npm)
  useEffect(() => {
    let live = true
    const read = () => void stored(NPM_TYPES_KEY).then((value) => { if (live) setNpm(value ?? null) }, () => {})
    const change = orca.storage.onDidChange(({ key }) => { if (key === NPM_TYPES_KEY) read() })
    read()
    return () => { live = false; change.dispose() }
  }, [])
  useEffect(() => {
    if (npmAsk) document.querySelector<HTMLButtonElement>('[data-key="npmTypes.cancel"]')?.focus()
  }, [npmAsk])
  const keepNpm = async (on: boolean) => {
    setNpmBusy(true)
    setNpmFailed(false)
    const value = { on, consent: NPM_TYPES_CONSENT }
    try {
      await orca.storage.set(NPM_TYPES_KEY, value)
      setNpm(value)
      if (!on) clearNpmTypeAnswers()
      askNpm(false)
      document.querySelector<HTMLButtonElement>('[data-key="npmTypes"]')?.focus()
    } catch { setNpmFailed(true) }
    finally { setNpmBusy(false) }
  }
  const [packageBeta, setPackageBeta] = useState<boolean>()
  useEffect(() => {
    const read = () => void paced(() => orca.settings.get('symbolPackageBeta')).then((value) => setPackageBeta(value === true), () => {})
    const change = orca.settings.onDidChange(({ key }) => { if (key === 'symbolPackageBeta') read() })
    read()
    return () => change.dispose()
  }, [])
  const [newCode, setNewCode] = useState<boolean>()
  const [newCodeUnsaved, setNewCodeUnsaved] = useState(false)
  useEffect(() => {
    const read = () => void orca.settings.get(NEW_CODE_SETTING).then((value) => setNewCode(value === true), () => {})
    const change = orca.settings.onDidChange(({ key }) => { if (key === NEW_CODE_SETTING) read() })
    read()
    return () => change.dispose()
  }, [])
  const keepNewCode = (on: boolean) => {
    setNewCodeUnsaved(false)
    void orca.settings.set(NEW_CODE_SETTING, on).then(() => setNewCode(on), () => setNewCodeUnsaved(true))
  }
  const [server, setServer] = useState(lastServer)
  const [ready, show] = useState(!!lastServer)
  const list = useRef<HTMLDivElement>(null)
  const request = useRef(0)
  function keepServer(next: SharedServerStatus) {
    // An answer without a state is no server: it must not keep the list from showing.
    if (!['confirm', 'confirm-local', 'checking', 'download'].includes(next?.state)) lastServer = next
    setServer(next)
  }
  const serverAction = (action: SharedServerAction) => {
    const id = action === 'status' ? request.current : ++request.current
    if (action === 'enable' || action === 'accept') setServer({ state: 'checking' })
    if (action === 'update') setServer({ state: 'checking', enabled: true, update: true })
    const done = (next: SharedServerStatus) => { if (id === request.current) keepServer(next) }
    void tab('symbols.server', { action, ...(action === 'accept' && (server?.state === 'confirm' || server?.state === 'confirm-local') ? { agreement: { version: server.version, sha256: server.state === 'confirm' ? server.sha256 : '' } } : {}) }).then(done, () => done({ state: 'failed', reason: 'start' }))
  }
  useEffect(() => {
    const id = ++request.current
    const timer = window.setTimeout(() => show(true), 180)
    const done = (next: SharedServerStatus) => {
      if (id !== request.current) return
      clearTimeout(timer)
      const rows = list.current
      if (!rows) {
        keepServer(next)
        show(true)
        return
      }
      // The list is on the page already: the window keeps its size, and the list scrolls so that the switch in use stays where it is.
      const row = rows.querySelector('button:hover') ?? rows.querySelector('button:focus')
      const dialog = rows.closest<HTMLElement>('.keys-win')!
      const top = () => (row?.isConnected ? row.getBoundingClientRect().top : 0)
      const was = top(), { height } = getComputedStyle(dialog)
      const room = rows.getBoundingClientRect().bottom - rows.lastElementChild!.getBoundingClientRect().bottom
      flushSync(() => keepServer(next))
      if (!row?.isConnected || top() === was && getComputedStyle(dialog).height === height) return
      dialog.style.height = height
      rows.style.paddingBottom = `${room}px` // a list that did not fill its box has no scroll without it
      const scroller = getComputedStyle(rows).overflowY === 'visible' ? rows.parentElement! : rows
      scroller.scrollTop += top() - was
    }
    void tab('symbols.server', { action: 'open' }).then(done, () => done({ state: 'failed', reason: 'start' }))
    return () => { clearTimeout(timer); request.current++ }
  }, [])
  useLayoutEffect(() => {
    const dialog = list.current?.closest('.keys-win')
    if (ready && (document.activeElement === dialog || !dialog?.contains(document.activeElement)))
      list.current?.querySelector<HTMLButtonElement>('[role=switch]')?.focus()
  }, [ready])
  useEffect(() => {
    if (server?.state === 'confirm' || server?.state === 'confirm-local') document.querySelector<HTMLButtonElement>('[data-key="symbolServerBeta.cancel"]')?.focus()
  }, [server?.state])
  const available = !!server && server.state !== 'unavailable'
  const on = available && (server.enabled ?? server.state === 'ready')
  const busy = server?.state === 'checking' || server?.state === 'download'
  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => serverAction('status'), 1000)
    return () => clearInterval(timer)
  }, [busy])
  let at = selected
  if (server?.state === 'confirm' || server?.state === 'confirm-local' || selected === 'packageBeta' && !on) at = 'serverBeta'
  if (npmAsk) at = 'npmBeta'
  if (at === 'serverBeta' && !available) at = 'names'
  const serverLine = server?.state === 'ready'
    ? t(server.installed ? 'symbols.server.installed' : 'symbols.server.downloaded', { version: server.version })
    : server?.state === 'download'
      ? t('symbols.server.progress', { percent: Math.floor(100 * server.received / server.size) })
      : server?.state === 'failed'
        ? t(`symbols.server.failed.${server.reason}`)
        : server?.state === 'checking' || server?.state === 'incompatible'
          ? t(`symbols.server.${server.state}`)
          : ''
  const off = settings.off()
  const { record, keep, unsaved } = useRecord(settings.sendUse)
  return (
    <Window id="cursor-set" title={t('cursorSet.title')} help={t('cursorSet.help')}>
      <div className="cur-set" hidden={!ready}>
        <div ref={ready ? list : undefined} className="cur-list">
          <SettingsPreviewMark />
          {GROUPS.map(([group, features]) => (
            <section key={group} aria-labelledby={`cur-${group}`}>
              <h3 id={`cur-${group}`}>{t(`cursorSet.${group}`)}</h3>
              {/* At the key's release: its press ends at the frame (window.tsx). */}
              {features.map((f) => (
                <Fragment key={f}>
                  <button type="button" role="switch" className="ac-row" data-key={`cursor.${f}`} data-preview-setting={f === at || undefined} aria-checked={!off.has(f)} aria-describedby={`cur-about-${f}`}
                    onFocus={() => setAt(f)} onKeyUp={() => setAt(f)} onPointerMove={() => setAt(f)} onClick={() => settings.set(f, off.has(f))}>
                    <span>{t(`cursorSet.${f}`)}{AI_FEATURES.includes(f) && <> <span className="gh-badge">{t('cursorSet.ai')}</span></>}</span>
                    <i />
                  </button>
                  {f === 'names' && available && (
                    <div className="cur-server" onPointerMove={() => setAt('serverBeta')}>
                      <button type="button" role="switch" className="ac-row" data-key="symbolServerBeta"
                        data-preview-setting={at === 'serverBeta' || undefined} aria-checked={on} disabled={busy}
                        aria-describedby={serverLine ? 'cur-about-serverBeta cur-server-status' : 'cur-about-serverBeta'} onFocus={() => setAt('serverBeta')}
                        onClick={() => { setAt('serverBeta'); serverAction(on ? 'off' : 'enable') }}>
                        <span>{t('symbols.server.beta')}</span><i />
                      </button>
                      {serverLine && <p id="cur-server-status" className="gh-hint cur-server-status" role="status">{serverLine}</p>}
                      {(server.state === 'failed' || on && server.state === 'incompatible') &&
                        <button type="button" className="btn sm" onClick={() => serverAction(server.update ? 'update' : 'enable')}>{t('action.retry')}</button>}
                      {server.state === 'ready' && server.update &&
                        <button type="button" className="btn sm" data-key="symbolServerBeta.update" onClick={() => serverAction('update')}>{t('symbols.server.update')}</button>}
                      {busy && <button type="button" className="btn sm" onClick={() => serverAction(server.update ? 'cancel-update' : 'off')}>{t('action.cancel')}</button>}
                    </div>
                  )}
                  {f === 'names' && on && (
                    <button type="button" role="switch" className="ac-row" data-key="symbolPackageBeta"
                      data-preview-setting={at === 'packageBeta' || undefined} disabled={packageBeta === undefined} aria-checked={packageBeta ?? false}
                      aria-describedby="cur-about-packageBeta" onFocus={() => setAt('packageBeta')} onKeyUp={() => setAt('packageBeta')}
                      onPointerMove={() => setAt('packageBeta')} onClick={() => void orca.settings.set('symbolPackageBeta', !packageBeta).then(() => setPackageBeta(!packageBeta), () => {})}>
                      <span>{t('symbols.packageBeta')}</span><i />
                    </button>
                  )}
                  {f === 'names' && (
                    <button type="button" role="switch" className="ac-row" data-key="npmTypes"
                      data-preview-setting={at === 'npmBeta' || undefined} aria-checked={npmOn} aria-disabled={npm === undefined || npmBusy || npmAsk}
                      aria-describedby="cur-about-npmBeta" onFocus={() => setAt('npmBeta')} onPointerMove={() => setAt('npmBeta')}
                      onClick={() => {
                        if (npm === undefined || npmBusy || npmAsk) return
                        setAt('npmBeta')
                        if (!npmOn && !npmTypesEnabled({ ...(npm as object), on: true })) askNpm(true)
                        else void keepNpm(!npmOn)
                      }}>
                      <span>{t('symbols.npm.beta')}</span><i />
                    </button>
                  )}
                </Fragment>
              ))}
              {group === 'first' && (
                <button type="button" role="switch" className="ac-row" data-key={NEW_CODE_SETTING} data-preview-setting={at === 'newCode' || undefined}
                  disabled={newCode === undefined} aria-checked={newCode ?? false} aria-describedby="cur-about-newCode"
                  onFocus={() => setAt('newCode')} onKeyUp={() => setAt('newCode')} onPointerMove={() => setAt('newCode')} onClick={() => keepNewCode(!newCode)}>
                  <span>{t('cursorSet.newCode')} <span className="gh-badge">{t('cursorSet.ai')}</span></span><i />
                </button>
              )}
            </section>
          ))}
          <p className={settings.unsaved() || newCodeUnsaved ? 'gh-hint bad' : 'gh-hint'} role="status">{t(settings.unsaved() || newCodeUnsaved ? 'cursorSet.notSaved' : settings.level() === 'off' ? 'cursorSet.guideOff' : 'cursorSet.often')}</p>
        </div>
        <div className="cur-show">
          <Preview key={at} of={at === 'packageBeta' || at === 'serverBeta' || at === 'npmBeta' ? 'names' : at} />
          {/* They all share one place, as tall as the longest: the list under it never moves. */}
          <div className="cur-about">
            {all.map((f) => <div key={f} hidden={f !== at}><b id={`cur-name-${f}`}>{t(`cursorSet.${f}`)}</b><p id={`cur-about-${f}`}>{t(`cursorSet.${f}.about`)}</p></div>)}
            <div hidden={at !== 'newCode'}><b id="cur-name-newCode">{t('cursorSet.newCode')}</b><p id="cur-about-newCode">{t('cursorSet.newCode.about')}</p></div>
            <div hidden={at !== 'serverBeta'}>
              <b id="cur-name-serverBeta">{t('symbols.server.beta')}</b>
              <p className="cur-server-about" id="cur-about-serverBeta">{t('symbols.server.about')}</p>
              {(server?.state === 'confirm' || server?.state === 'confirm-local')
                ? <section role="alertdialog" aria-labelledby="cur-name-serverBeta" aria-describedby={`cur-about-serverBeta ${server.unusable ? 'cur-server-unusable ' : ''}cur-server-download`}>
                  {server.unusable && <p id="cur-server-unusable">{t('symbols.server.incompatible')}</p>}
                  <p id="cur-server-download">{server.state === 'confirm' ? t('symbols.server.confirm', { version: server.version, size: (server.size / 1024 ** 2).toLocaleString(locale(), { maximumFractionDigits: 1 }) }) : 'shared-tsserver ' + server.version}</p>
                  <div className="gh-row gh-actions">
                    <button type="button" className="btn" data-key="symbolServerBeta.cancel" onClick={() => serverAction('cancel')}>{t('action.cancel')}</button>
                    <button type="button" className="btn primary" onClick={() => serverAction('accept')}>{t(server.state === 'confirm' ? 'symbols.server.get' : 'symbols.server.enable')}</button>
                  </div>
                </section>
                : <p>{on && server.unusable && t('symbols.server.incompatible') + ' '}{on ? t('symbols.server.aboutOff') : t('symbols.server.install')}</p>}
            </div>
            <div hidden={at !== 'npmBeta'}>
              <b id="cur-name-npmBeta">{t(npmAsk ? 'symbols.npm.ask' : 'symbols.npm.beta')}</b>
              <p className="cur-server-about" id="cur-about-npmBeta">{t('symbols.npm.about')}</p>
              {at === 'npmBeta' && <section role={npmAsk ? 'alertdialog' : undefined} style={{ visibility: npmAsk ? undefined : 'hidden' }}
                aria-labelledby="cur-name-npmBeta" aria-describedby="cur-about-npmBeta cur-npm-consent">
                <p id="cur-npm-consent">{t('symbols.npm.consent')}</p>
                <div className="gh-row gh-actions">
                  <button type="button" className="btn" data-key="npmTypes.cancel" disabled={!npmAsk || npmBusy} onClick={() => {
                    askNpm(false)
                    document.querySelector<HTMLButtonElement>('[data-key="npmTypes"]')?.focus()
                  }}>{t('action.cancel')}</button>
                  <button type="button" className="btn primary" disabled={!npmAsk || npmBusy} onClick={() => void keepNpm(true)}>{t('symbols.npm.enable')}</button>
                </div>
              </section>}
              {npmFailed && <p role="alert" className="gh-hint bad">{t('cursorSet.notSaved')}</p>}
            </div>
            <div hidden={at !== 'packageBeta'}><b id="cur-name-packageBeta">{t('symbols.packageBeta')}</b><p id="cur-about-packageBeta">{t('symbols.packageBeta.about')}</p></div>
          </div>
        </div>
        <section className="cur-use" style={{ visibility: at === 'packageBeta' || at === 'serverBeta' || at === 'npmBeta' || at === 'newCode' ? 'hidden' : undefined }} aria-labelledby={`cur-use cur-name-${at}`}>
          <h3 id="cur-use">{t('cursorSet.use')}</h3>
          <div className="cur-about">{all.map((f) => <div key={f} hidden={f !== at}><Numbers use={record?.use ?? asUse(null)} of={f} /></div>)}</div>
        </section>
      </div>
      <div className="cur-keep" hidden={!ready}>
        <button type="button" role="switch" className="ac-row" data-key="cursor.use" disabled={!record} aria-checked={record?.on ?? true} aria-labelledby="cur-keep" aria-describedby="cur-keep-about" onClick={() => keep(!record?.on)}>
          <span><span id="cur-keep">{t('cursorSet.use.keep')}</span><small id="cur-keep-about">{t('cursorSet.use.keep.about')}</small></span>
          <i />
        </button>
        <p className="gh-hint bad" role="status">{unsaved && t('cursorSet.notSaved')}</p>
      </div>
    </Window>
  )
}
