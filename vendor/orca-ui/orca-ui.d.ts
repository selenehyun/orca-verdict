// Hand-written: only what this plugin uses of the components in src/. The variants and sizes are button.tsx's.
import type { ComponentProps, FocusEvent, ReactNode } from '../react/react'
type Side = 'top' | 'right' | 'bottom' | 'left'
type Align = 'start' | 'center' | 'end'

export function Button(props: ComponentProps<'button'> & {
  variant?: 'default' | 'outline-strong' | 'ghost' | 'ghost-muted' | 'ghost-muted-disclosure'
  /** 24px, 28px. */
  size?: 'xs' | 'toolbar'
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
export function Tooltip(props: { children: ReactNode }): ReactNode
export function TooltipTrigger(props: { asChild: true; onFocus?(event: FocusEvent): void; children: ReactNode }): ReactNode
export function TooltipContent(props: { onEscapeKeyDown?(event: KeyboardEvent): void; side?: Side; align?: Align; sideOffset?: number; collisionPadding?: number; className?: string; children: ReactNode }): ReactNode
export const orcaCss: string
