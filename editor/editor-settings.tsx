/** @jsxImportSource ../vendor/react */
// The window with how the diff shows the code: formatting changes, by kind, moved code, and what helps to read. The sample beside it follows each choice.
import { FOLDED, foldSpans, type FormKind, formSpans, KINDS, spacedParts, spanKinds } from '../src/form-spans'
import type { Hunk } from '../src/format'
import { agoTime } from '../src/gh-model'
import { actionOf, ariaKey, locale, t } from '../src/i18n'
import { Fragment, type ReactNode, useState } from '../vendor/react/react.js'
import { type FORMS, MARKS } from './cursor/index'
import { Kbd, moveRadio, Radios, Row } from './cursor/settings'
import { DefaultFileViewRow } from './file-view-switch'
import type { DefaultFileView } from './file-views'
import { RowText, why } from './forms'
import { SettingsPreviewMark } from './settings-preview-mark'
import { openWindow, Window } from './window'

type Shape = (typeof FORMS)[number]
type Mark = (typeof MARKS)[number]
/** How changed lines show that a person may not want to read. */
export const MODES = ['off', 'fold', 'hide'] as const
type Mode = (typeof MODES)[number]
type Host = {
  view(): { forms: Shape; hide: boolean; kindsOff: ReadonlySet<FormKind>; moves: Mode; focus: boolean; notes: boolean; marks: Mark; fileView: DefaultFileView }
  setForms(next: { forms?: Shape; hide?: boolean; kindsOff?: ReadonlySet<FormKind>; moves?: Mode }): void
  setDefaultFileView(view: DefaultFileView): void
  toggleFocus(): void
  toggleNotes(): void
  setMarks(next: Mark): void
}
const SIGNS: { [K in FormKind]?: string } = { commas: 'a,', semicolons: 'a;', quotes: `'a' "a"`, parens: '(a)' }
/** The row's look from before the changes were left as they are, until this tab closes. */
let shape: Exclude<Shape, 'off'> = 'lines'

export function openEditorSettings(host: Host) {
  openWindow({
    draw: () => <Settings key={locale()} host={host} />,
    key: (e) => {
      if (moveRadio(e)) return true
      const action = actionOf(e)
      if (action !== 'focusView' && action !== 'marks') return false
      e.preventDefault()
      if (e.repeat) return true
      if (action === 'focusView') host.toggleFocus()
      else host.setMarks(MARKS[(MARKS.indexOf(host.view().marks) + 1) % MARKS.length])
      return true
    }
  })
  document.querySelector<HTMLElement>('.ed-set [role=radio][aria-checked=true]')?.focus()
}

/** Lines that start with - or + changed. The second part is far enough from the first: beside a real change nothing folds. */
const hunk = (first: number, text: string): Hunk => {
  let [oldNo, newNo] = [first, first]
  return { header: '', lines: text.split('\n').map((line) => {
    const code = line.slice(1)
    return line[0] === '-' ? { type: 'del', oldNo: oldNo++, text: code } : line[0] === '+' ? { type: 'add', newNo: newNo++, text: code } : { type: 'ctx', oldNo: oldNo++, newNo: newNo++, text: code }
  }) }
}
const SAMPLE = { path: 'total.ts', hunks: [hunk(1, ` function total(rows, tax) {
-  const sum = add(rows, tax)
+  const sum = add(
+    rows,
+    tax,
+  )
   if (!sum) {
-  log(tax)
+    log(tax)
   }
-  const unit = 'eur'
+  const unit = "eur";
   check(sum, unit)
-  const part = (sum)/2
+  const part = sum / 2
   show(part)`), hunk(40, `-  return sum
+  return sum * rate
 }`)] }

function Code({ line, dim, children }: { line: Hunk['lines'][number]; dim?: boolean; children?: ReactNode }) {
  return <div className={`row ${line.type} ${dim ? 'dim' : ''}`}><span className="sign">{line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' '}</span><code className="code">{children ?? line.text}</code></div>
}
function Forms({ mode, off }: { mode: Mode; off: ReadonlySet<FormKind> }) {
  const hide = mode === 'hide'
  const spans = mode === 'off' ? [] : formSpans(SAMPLE, hide).flatMap((x) => (spanKinds(x)?.every((kind) => !off.has(kind)) ? [x] : spacedParts(x, off, hide)))
  let row = 0
  return foldSpans(SAMPLE, spans, hide).hunks!.map(({ lines }, i) => (
    <div key={i} className="rows">
      {lines.map((line, j) => {
        if (!line.text.startsWith(FOLDED)) return <Code key={j} line={line} />
        const span = spans[row++]
        const { old, new: now, text } = span
        const [first, ...more] = text[1].split('\n')
        const plus = now[1] - now[0] + 1
        const what = why(spanKinds(span)!)
        return (
          <div key={j} className="row form-row ed-fold">
            <RowText del={old[1] - old[0] + 1} plus={plus} {...(shape === 'code' ? { text: t('forms.many', { n: plus, why: what }), code: <code className={more.length ? 'more' : ''}>{first}</code> } : { text: what })} />
          </div>
        )
      })}
    </div>
  ))
}
const [ABOVE, MOVED, BELOW] = [" import { RATES } from './rates'", `-export function label(id) {
-  const short = id.slice(-6)
-  return RATES.code + short
-}`, ` export function total(cart) {
-  return sum(cart)
+  return sum(cart) - discount(cart)
 }`].map((text) => hunk(1, text).lines)
function Moves({ mode }: { mode: Mode }) {
  const code = (lines: Hunk['lines']) => lines.map((line, i) => <Code key={i} line={line} />)
  return (
    <div className="rows">
      {code(ABOVE)}
      {mode === 'hide' ? <div className="ed-cut" /> : <div className="ed-moved-title"><b>label</b><span>{t('moved.toFile')}</span></div>}
      {mode === 'off' && MOVED.map((line, i) => <div key={i} className="row ed-moved"><span className="sign">−</span><code className="code">{line.text}</code></div>)}
      {code(BELOW)}
    </div>
  )
}
const READ = hunk(1, ` function total(rows, tax) {
   const sum = add(rows, tax)
   check(sum)
-  return sum
+  return sum * rate
 }`).lines
function Reading({ of, view }: { of: 'focus' | 'notes' | 'marks'; view: ReturnType<Host['view']> }) {
  const focus = of === 'focus' && view.focus
  return (
    <div className="rows">
      {READ.map((line, i) => {
        if (of === 'notes' && view.notes && i === 1) return <Code key={i} line={line}>{line.text}<span className="line-note">{`Ada, ${agoTime(new Date(Date.now() - 2 * 864e5).toISOString())} · Add the tax (#12)`}</span></Code>
        if (of === 'marks' && view.marks !== 'off' && i === 1) return <Code key={i} line={line}><i className="selection-mark-point" />{view.marks === 'dot' ? line.text : <>{line.text.slice(0, 14)}<span className="selection-mark-ink">{line.text.slice(14)}</span></>}</Code>
        return <Code key={i} line={line} dim={focus && line.type === 'ctx'} />
      })}
    </div>
  )
}

type Part = 'forms' | 'moves' | 'fileView' | 'focus' | 'notes' | 'marks'
function Settings({ host }: { host: Host }) {
  const [at, setAt] = useState<Part>('forms')
  const view = host.view()
  if (view.forms !== 'off') shape = view.forms
  const mode = view.hide ? 'hide' : view.forms === 'off' ? 'off' : 'fold'
  const setMode = (next: typeof mode) => host.setForms({ hide: next === 'hide', ...(next === 'off' ? { forms: 'off' } : next === 'fold' ? { forms: shape } : {}) })
  const setKind = (kind: FormKind, on: boolean) => host.setForms({ kindsOff: new Set(KINDS.filter((x) => (x === kind ? !on : view.kindsOff.has(x)))) })
  const part = (of: Part, children: ReactNode) => <div className="ed-part" data-preview-setting={of === at || undefined} onFocus={() => setAt(of)} onPointerMove={() => setAt(of)}>{children}</div>
  const about: [string, string, string][] = [
    ...MODES.map((x): [string, string, string] => [`forms.${x}`, t(`editorSet.forms.${x}`), t(`editorSet.forms.${x}.about`)]),
    ...MODES.map((x): [string, string, string] => [`moves.${x}`, t(`editorSet.moves.${x}`), t(`editorSet.moves.${x}.about`)]),
    ['fileView', t('file.view.default'), t('file.view.defaultHelp')],
    ['focus', t('focus.label'), t('focus.title')],
    ['notes', t('history.note'), t('history.noteHelp')],
    ['marks', t('selectionMarks.title'), t('selectionMarks.about')]
  ]
  const shown = at === 'forms' ? `forms.${mode}` : at === 'moves' ? `moves.${view.moves}` : at
  return (
    <Window id="editor-set" title={t('editorSet.title')} help={t('editorSet.help')}>
      <div className="cur-set ed-set">
        <div className="cur-list">
          <SettingsPreviewMark />
          <section aria-labelledby="ed-changed">
            <h3 id="ed-changed">{t('editorSet.changed')}</h3>
            {part('forms', <>
              <Row label={t('forms.label')}>
                <Radios className="segmented" label={t('forms.label')} about={`ed-about-forms.${mode}`} values={MODES} chosen={() => mode} choose={setMode} item={(m) => ({ className: 'seg', 'data-anchor': `settings.forms.${m}`, children: t(`forms.mode.${m}`) })} />
              </Row>
              {mode === 'fold' && <Row label={t('forms.shape')}>
                <Radios className="segmented" label={t('forms.shape')} values={['lines', 'code']} chosen={() => shape} choose={(forms) => host.setForms({ forms })} item={(m) => ({ className: 'seg', 'data-anchor': `settings.forms.${m}`, children: t(`forms.${m}`) })} />
              </Row>}
              {mode !== 'off' && <div role="group" aria-labelledby="ed-kinds">
                <small id="ed-kinds">{t(`forms.which.${mode}`)}</small>
                <div className="ed-kinds">
                  {KINDS.map((kind) => <Fragment key={kind}><label><input type="checkbox" data-key={`form.${kind}`} aria-describedby={kind === 'indent' ? 'ed-indent' : undefined} checked={!view.kindsOff.has(kind)} onChange={(e) => setKind(kind, e.target.checked)} /><span>{t(`forms.kind.${kind}`)}</span>{SIGNS[kind] && <code aria-hidden="true">{SIGNS[kind]}</code>}</label>{kind === 'indent' && <small id="ed-indent">{t('forms.indentNote')}</small>}</Fragment>)}
                </div>
              </div>}
            </>)}
            {part('moves', <Row label={t('moved.label')}>
              <Radios className="segmented" label={t('moved.label')} about={`ed-about-moves.${view.moves}`} values={MODES} chosen={() => host.view().moves} choose={(moves) => host.setForms({ moves })} item={(m) => ({ className: 'seg', 'data-anchor': `settings.moves.${m}`, children: t(m === 'off' ? 'moved.mode.off' : `forms.mode.${m}`) })} />
            </Row>)}
          </section>
          <section aria-labelledby="ed-reading">
            <h3 id="ed-reading">{t('editorSet.reading')}</h3>
            {part('fileView', <DefaultFileViewRow view={view.fileView} choose={host.setDefaultFileView} />)}
            {part('focus', <button type="button" className="ac-row" role="switch" data-anchor="settings.focus" aria-label={t('focus.label')} aria-describedby="ed-about-focus" aria-keyshortcuts={ariaKey('focusView')} aria-checked={view.focus} onClick={() => host.toggleFocus()}>
              <span>{t('focus.label')}<Kbd a="focusView" /></span><i />
            </button>)}
            {part('notes', <button type="button" className="ac-row" role="switch" data-anchor="settings.notes" aria-label={t('history.note')} aria-describedby="ed-about-notes" aria-checked={view.notes} onClick={() => host.toggleNotes()}>
              <span>{t('history.note')}</span><i />
            </button>)}
            {part('marks', <Row label={t('selectionMarks.title')} a="marks">
              <Radios className="segmented" label={t('selectionMarks.title')} about="ed-about-marks" keys={ariaKey('marks')} values={MARKS} chosen={() => host.view().marks} choose={host.setMarks} item={(m) => ({ className: 'seg', 'data-anchor': `settings.marks.${m}`, children: t(`selectionMarks.${m}`) })} />
            </Row>)}
          </section>
        </div>
        <div className="cur-show">
          {at !== 'fileView' && <div className="cur-stage ed-stage lh-diff" aria-hidden="true" data-of={shown}>{at === 'forms' ? <Forms mode={mode} off={view.kindsOff} /> : at === 'moves' ? <Moves mode={view.moves} /> : <Reading of={at} view={view} />}</div>}
          <div className="cur-about">
            {about.map(([of, name, text]) => <div key={of} hidden={of !== shown}><b>{name}</b><p id={`ed-about-${of}`}>{text}</p></div>)}
          </div>
        </div>
      </div>
    </Window>
  )
}
