// Only the Node APIs this plugin's worker, MCP server and tests use: the plugin ships no @types/node.
declare const Buffer: { from(bytes: Uint8Array): { toString(encoding: 'latin1'): string } }
declare module 'node:child_process' {
  export function execFile(file: string, args: string[], callback: (error: Error | null, stdout: string, stderr: string) => void): unknown
  export function execFile(
    file: string,
    args: string[],
    options: { maxBuffer?: number; cwd?: string; timeout?: number; env?: Record<string, string | undefined>; signal?: AbortSignal; encoding?: 'buffer' },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): { stdin: { end(chunk?: string): void; on(event: 'error', fn: (error: Error) => void): void } | null; stdout: { on(event: 'data', fn: (chunk: string) => void): void } | null }
  export function spawn(
    command: string,
    args: string[],
    options?: { cwd?: string; env?: Record<string, string | undefined>; stdio?: unknown; detached?: boolean }
  ): {
    stdin: { write(chunk: string): boolean; end(): void; on(event: 'error', fn: (error: Error) => void): void }
    stdout: { setEncoding(encoding: 'utf8'): void; destroy(): void; on(event: 'data', fn: (chunk: { toString(): string }) => void): void }
    stderr: { setEncoding(encoding: 'utf8'): void; destroy(): void; on(event: 'data', fn: (chunk: { toString(): string }) => void): void }
    on(event: 'exit' | 'close', fn: (code: number | null) => void): void
    on(event: 'spawn', fn: () => void): void
    on(event: 'error', fn: (error: Error) => void): void
    kill: (signal?: 'SIGKILL') => boolean
    pid?: number
  }
  export type ChildProcess = {
    spawnargs: string[]
    pid?: number
    channel?: { unref(): void }
    /** None when it could not start. */
    send?(message: unknown): boolean
    kill(signal: 'SIGKILL' | 'SIGABRT'): boolean
    unref(): void
    on(event: 'message', fn: (message: any) => void): void
    on(event: 'error', fn: (error: Error) => void): void
    on(event: 'exit', fn: (code: number | null, signal: string | null) => void): void
  }
  export function fork(file: string, args: string[], options: { execArgv: string[]; env: Record<string, string>; serialization: 'advanced'; stdio: string[] }): ChildProcess
}
declare module 'node:fs/promises' {
  type Stats = { mode: number; mtimeMs: number; size: number; dev: number; ino: number; isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean }
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function writeFile(path: string, data: string, options?: { flag?: string; mode?: number }): Promise<void>
  export function appendFile(path: string, data: string): Promise<void>
  export function rename(from: string, to: string): Promise<void>
  export function mkdir(path: string, options?: { recursive?: boolean; mode?: number }): Promise<unknown>
  export function mkdtemp(prefix: string): Promise<string>
  export function readdir(path: string): Promise<string[]>
  export function readdir(path: string, options: { withFileTypes: true }): Promise<{ name: string; isFile(): boolean; isDirectory(): boolean }[]>
  export function stat(path: string): Promise<Stats>
  export function access(path: string, mode?: number): Promise<void>
  export function lstat(path: string): Promise<Stats>
  export function realpath(path: string): Promise<string>
  export function rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>
  export function symlink(target: string, path: string): Promise<void>
  export function chmod(path: string, mode: number): Promise<void>
  export function utimes(path: string, atime: Date, mtime: Date): Promise<void>
}
declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string
  export function readdirSync(path: string): string[]
  export function statSync(path: string): { isDirectory(): boolean; isFile(): boolean }
  export function accessSync(path: string, mode: number): void
  export const realpathSync: { (path: string): string; native(path: string): string }
  export const constants: { R_OK: number; X_OK: number }
  export function mkdtempSync(prefix: string): string
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function existsSync(path: string): boolean
  export function writeFileSync(path: string, data: string): void
  export function rmSync(path: string, options?: { force?: boolean }): void
}
declare module 'node:path' {
  export function join(...parts: string[]): string
  export function resolve(...parts: string[]): string
  export function relative(from: string, to: string): string
  export function dirname(p: string): string
  export function basename(p: string): string
  export function isAbsolute(p: string): boolean
  export const sep: string
}
declare module 'node:os' {
  export function tmpdir(): string
  export function homedir(): string
}
declare module 'node:crypto' {
  export function randomUUID(): string
  export function createHash(algorithm: 'sha256'): { update(data: string): { digest(encoding: 'hex'): string } }
}
declare module 'node:readline' {
  export function createInterface(options: { input: unknown }): {
    on(event: 'line', fn: (line: string) => void): void
    on(event: 'close', fn: () => void): void
  }
}
declare module 'node:url' {
  export function fileURLToPath(url: URL | string): string
}
declare module 'node:util' {
  // shortcut: untyped result, enough for the one test that wraps execFile.
  export function promisify(fn: Function): (...args: any[]) => Promise<any>
}
declare module 'node:diagnostics_channel' {
  export function subscribe(name: 'child_process', fn: (message: { process: import('node:child_process').ChildProcess }) => void): void
  export function unsubscribe(name: 'child_process', fn: (message: { process: import('node:child_process').ChildProcess }) => void): void
}
declare module 'node:test' {
  export const mock: { timers: { enable(o: { apis: ('setTimeout' | 'Date')[] }): void; tick(ms: number): void; reset(): void } }
}
declare function setImmediate(fn: (value?: unknown) => void): unknown
declare var process: {
  kill(pid: number, signal?: 'SIGTERM' | 'SIGKILL' | 0): true
  pid: number
  cwd(): string
  argv: string[]
  execPath: string
  platform: string
  env: Record<string, string | undefined>
  stdin: unknown
  stdout: { write(chunk: string): boolean }
  stderr: { write(chunk: string): boolean }
  exitCode?: number
  getActiveResourcesInfo(): string[]
}
