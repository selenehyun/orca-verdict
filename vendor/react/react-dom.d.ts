// Hand-written: only the parts of react-dom 19.3.1 this plugin uses.
import type { Key, ReactNode, ReactPortal } from './react'
export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: Key | null): ReactPortal
export function flushSync<R>(fn: () => R): R
export type Root = { render(children: ReactNode): void; unmount(): void }
export function createRoot(container: Element | DocumentFragment, options?: { onUncaughtError?(error: unknown): void }): Root
