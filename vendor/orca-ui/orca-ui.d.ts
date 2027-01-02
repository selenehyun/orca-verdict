// Hand-written: only what this plugin uses of the components in src/. The variants and sizes are button.tsx's.
import type { ComponentProps, Context, FocusEvent, ReactNode } from '../react/react'
type Side = 'top' | 'right' | 'bottom' | 'left'
type Align = 'start' | 'center' | 'end'

export function Button(props: ComponentProps<'button'> & {
  variant?: 'default' | 'outline-strong' | 'ghost-muted' | 'ghost-muted-disclosure'
  /** 24px, 28px. */
  size?: 'xs' | 'icon-xs' | 'toolbar'
  [data: `data-${string}`]: unknown
}): ReactNode
export function Input(props: ComponentProps<'input'> & {
  /** 28px. */
  density?: 'compact'
  [data: `data-${string}`]: unknown
}): ReactNode
export function Popover(props: { open: boolean; onOpenChange(open: boolean): void; children: ReactNode }): ReactNode
export function PopoverTrigger(props: { asChild: true; children: ReactNode }): ReactNode
export function PopoverContent(props: ComponentProps<'div'> & {
  portalContainer?: HTMLElement | null
  side?: Side; align?: Align; sideOffset?: number; collisionPadding?: number
  onOpenAutoFocus?(event: Event): void; onCloseAutoFocus?(event: Event): void
  onEscapeKeyDown?(event: KeyboardEvent): void; onInteractOutside?(event: Event): void
}): ReactNode
/** One `keys` entry is one cap. */
export function ShortcutKeyCombo(props: { keys: string[]; size?: 'compact'; onFill?: boolean; className?: string }): ReactNode
/** Around every Tooltip of a root. */
export function TooltipProvider(props: { children: ReactNode }): ReactNode
export function Tooltip(props: { open?: boolean; children: ReactNode }): ReactNode
export function TooltipTrigger(props: { asChild: true; onFocus?(event: FocusEvent): void; children: ReactNode }): ReactNode
export function TooltipContent(props: { side?: Side; sideOffset?: number; style?: Record<string, string>; portalContainer?: HTMLElement | null; onEscapeKeyDown?(event: KeyboardEvent): void; className?: string; children: ReactNode }): ReactNode
export const orcaCss: string

export function Select(props: { value?: string; onValueChange(value: string): void; children: ReactNode }): ReactNode
export function SelectContent(props: { position?: 'popper'; className?: string; children: ReactNode }): ReactNode
export function SelectItem(props: { value: string; children: ReactNode }): ReactNode
export function SelectTrigger(props: ComponentProps<'button'> & { size?: 'xs' }): ReactNode
export function SelectValue(): ReactNode
export function Slider(props: ComponentProps<'div'> & {
  min?: number; max?: number; step?: number; value: number[]
  thumbLabels: string[]; thumbValueLabels: string[]
  onValueChange(value: number[]): void; onValueCommit(value: number[]): void
}): ReactNode

export const PortalContainerContext: Context<HTMLElement | null | undefined>
export function Dialog(props: { open: boolean; children: ReactNode }): ReactNode
export function DialogContent(props: ComponentProps<'div'> & {
  showCloseButton?: boolean; overlayClassName?: string; surface?: 'opaque-panel'
  onOpenAutoFocus?(event: Event): void; onEscapeKeyDown?(event: KeyboardEvent): void; children: ReactNode
}): ReactNode
