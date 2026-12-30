/** @jsxImportSource ../vendor/react */
import { Button } from '../vendor/orca-ui/orca-ui.js'
import { t } from '../src/i18n'
import { FoldArrow } from './icons'

export function FileFoldToggle({ anyFolded, toggle }: { anyFolded: boolean; toggle(): void }) {
  return <Button type="button" variant="outline-strong" size="xs" data-anchor="file-fold-all" aria-expanded={!anyFolded} onClick={toggle}>
    <FoldArrow />{t(anyFolded ? 'file.expandAll' : 'file.collapseAll')}
  </Button>
}
