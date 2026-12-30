/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'
import { Radios, Row } from './cursor/settings'
import { DEFAULT_FILE_VIEWS, FILE_VIEWS, type DefaultFileView, type FileView } from './file-views'

export type { FileView } from './file-views'
export type FileViewChoice = { view: FileView; choose(view: FileView, all?: boolean): void }

export function FileViewSwitch({ path, view, choose }: FileViewChoice & { path: string }) {
  return <Radios className="segmented file-view" label={t('file.view')} values={FILE_VIEWS}
    chosen={() => view} choose={choose} item={(value) => ({
      className: 'seg', children: t(`file.view.${value}`), ...{ 'data-anchor': `file-view:${value}:${path}` },
      'aria-keyshortcuts': 'Shift+Enter Shift+Space',
      title: t('file.view.all', { view: t(`file.view.${value}`) }),
      onMouseDown: (e) => {
        if (e.shiftKey && e.button === 0) {
          e.preventDefault()
          e.currentTarget.focus({ preventScroll: true })
        }
      },
      onClickCapture: (e) => {
        if (!e.shiftKey) return
        e.stopPropagation()
        choose(value, true)
      },
      onKeyDown: (e) => {
        if (!e.shiftKey || (e.key !== 'Enter' && e.key !== ' ')) return
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) choose(value, true)
      },
    })} />
}

export function DefaultFileViewRow({ view, choose }: { view: DefaultFileView; choose(view: DefaultFileView): void }) {
  const label = t('file.view.default')
  return <Row label={label}>
    <Radios className="segmented" label={label} about="ed-about-fileView" values={DEFAULT_FILE_VIEWS}
      chosen={() => view} choose={choose} item={(value) => ({
        className: 'seg', 'data-anchor': `settings.fileView.${value}`, children: t(`file.view.${value}`),
      })} />
  </Row>
}
