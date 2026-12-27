/** @jsxImportSource ../vendor/react */
// The window with a switch for each thing the agent cursor does, and a moving picture of the one the pointer or the keyboard is on.
import { AI_FEATURES, type Feature } from '../src/cursor/cue'
import type { Level } from '../src/cursor/screen'
import { locale, t } from '../src/i18n'
import { useState } from '../vendor/react/react.js'
import { Preview } from './cursor-preview'
import { openWindow, Window } from './window'

export type CursorSettings = { level(): Level; off(): ReadonlySet<Feature>; set(f: Feature, on: boolean): void; /** The last change was not saved, and is undone. */ unsaved(): boolean }

const GROUPS: ['asked' | 'first', Feature[]][] = [['asked', ['drag', 'names', 'answers']], ['first', ['evidence', 'summary', 'next']]]
const all = GROUPS.flatMap(([, features]) => features)

export function openCursorSettings(settings: CursorSettings) {
  openWindow({ draw: () => <Features key={locale()} settings={settings} /> })
  document.querySelector<HTMLElement>('.cur-set [role=switch]')?.focus()
}

function Features({ settings }: { settings: CursorSettings }) {
  const [at, setAt] = useState<Feature>('drag')
  const off = settings.off()
  return (
    <Window id="cursor-set" title={t('cursorSet.title')} help={t('cursorSet.help')}>
      <div className="cur-set">
        <div className="cur-list">
          {GROUPS.map(([group, features]) => (
            <section key={group} aria-labelledby={`cur-${group}`}>
              <h3 id={`cur-${group}`}>{t(`cursorSet.${group}`)}</h3>
              {/* At the key's release: its press ends at the frame (window.tsx). */}
              {features.map((f) => (
                <button key={f} type="button" role="switch" className="ac-row" data-key={`cursor.${f}`} data-shown={f === at || undefined} aria-checked={!off.has(f)} aria-describedby={`cur-about-${f}`}
                  onFocus={() => setAt(f)} onKeyUp={() => setAt(f)} onPointerMove={() => setAt(f)} onClick={() => settings.set(f, off.has(f))}>
                  <span>{t(`cursorSet.${f}`)}{AI_FEATURES.includes(f) && <> <span className="gh-badge">{t('cursorSet.ai')}</span></>}</span>
                  <i />
                </button>
              ))}
            </section>
          ))}
          <p className={settings.unsaved() ? 'gh-hint bad' : 'gh-hint'} role="status">{t(settings.unsaved() ? 'cursorSet.notSaved' : settings.level() === 'off' ? 'cursorSet.guideOff' : 'cursorSet.often')}</p>
        </div>
        <div className="cur-show">
          <Preview key={at} of={at} />
          {/* All six share one place, as tall as the longest: the list under it never moves. */}
          <div className="cur-about">
            {all.map((f) => <div key={f} hidden={f !== at}><b>{t(`cursorSet.${f}`)}</b><p id={`cur-about-${f}`}>{t(`cursorSet.${f}.about`)}</p></div>)}
          </div>
        </div>
      </div>
    </Window>
  )
}
