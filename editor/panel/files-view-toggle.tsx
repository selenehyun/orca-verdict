/** @jsxImportSource ../../vendor/react */
import { Button, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../vendor/orca-ui/orca-ui.js'
import { t } from '../../src/i18n'
import { Icon } from '../icons'

export function FilesViewToggle({ tree, toggle }: { tree: boolean; toggle: () => void }) {
  const label = t(tree ? 'files.viewAsList' : 'files.viewAsTree')
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost-muted" size="icon-xs" aria-label={label} data-anchor="files.viewToggle" onClick={toggle}>
            <Icon name={tree ? 'listRows' : 'listTree'} size={14} className="size-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
