// Only the Node APIs this plugin's worker, MCP server and tests use: the plugin ships no @types/node.
declare const Buffer: { from(bytes: Uint8Array): { toString(encoding: 'latin1' | 'base64'): string } }
declare module 'node:child_process' {
  export function execFile(file: string, args: string[], callback: (error: Error | null, stdout: string, stderr: string) => void): unknown
  export function execFile(
    file: string,
    args: string[],
    options: { maxBuffer?: number; cwd?: string; timeout?: number; env?: Record<string, string | undefined>; signal?: AbortSignal; encoding?: 'buffer' },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): { stdin: { end(chunk?: string): void; on(event: 'error', fn: (error: Error) => void): void } | null; stdout: { on(event: 'data', fn: (chunk: string) => void): void } | null; stderr: { on(event: 'data', fn: (chunk: string) => void): void } | null }
  export function spawn(
    command: string,
    args: string[],
    options?: { cwd?: string; env?: Record<string, string | undefined>; stdio?: unknown; detached?: boolean }
  ): {
    stdin: { write(chunk: string): boolean; end(): void; on(event: 'error', fn: (error: Error) => void): void }
    stdout: { setEncoding(encoding: 'utf8'): void; destroy(): void; on(event: 'data', fn: (chunk: { toString(): string }) => void): void }
    stderr: { setEncoding(encoding: 'utf8'): void; destroy(): void; on(event: 'data', fn: (chunk: { toString(): string }) => void): void }
    on(event: 'exit' | 'close', fn: (code: number | null, signal?: string | null) => void): void
    once(event: 'close', fn: () => void): void
    once(event: 'error', fn: (error: Error) => void): void
    on(event: 'spawn', fn: () => void): void
    on(event: 'error', fn: (error: Error) => void): void
    kill: (signal?: 'SIGTERM' | 'SIGKILL') => boolean
    unref(): void
    pid?: number
    /** Both null until Node has seen it end. */
    exitCode: number | null
    signalCode: string | null
    /** By number, as `stdio` asked for them. */
    stdio: ({ setEncoding(encoding: 'utf8'): void; write(chunk: string): boolean; on(event: 'data', fn: (chunk: { toString(): string }) => void): void; on(event: 'error', fn: (error: Error) => void): void } | null)[]
  }
  export type ChildProcess = {
    spawnargs: string[]
    pid?: number
    channel?: { unref?(): void }
    /** None when it could not start. */
    send?(message: unknown): boolean
    kill(signal: 'SIGKILL' | 'SIGABRT'): boolean
    unref(): void
    on(event: 'message', fn: (message: any) => void): void
    on(event: 'error', fn: (error: Error) => void): void
    on(event: 'exit', fn: (code: number | null, signal: string | null) => void): void
  }
  export function fork(file: string, args: string[], options?: { execPath: string; execArgv: string[]; env: Record<string, string>; serialization: 'json'; stdio: string[] }): ChildProcess
}
declare module 'node:fs/promises' {
  type Stats = { mode: number; mtimeMs: number; birthtimeMs: number; size: number; nlink: number; dev: number; ino: number; uid: number; gid: number; isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean; isSocket(): boolean }
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function readFile(path: string): Promise<Uint8Array>
  export function writeFile(path: string, data: string | Uint8Array, options?: { flag?: string; mode?: number }): Promise<void>
  export function appendFile(path: string, data: string): Promise<void>
  export function truncate(path: string, size: number): Promise<void>
  export function rename(from: string, to: string): Promise<void>
  export function mkdir(path: string, options?: { recursive?: boolean; mode?: number }): Promise<unknown>
  export function mkdtemp(prefix: string): Promise<string>
  export function open(path: string, flags: string | number): Promise<{ readonly fd: number; stat(): Promise<Stats>; read(into: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>; close(): Promise<void> }>
  export function readdir(path: string): Promise<string[]>
  export function readdir(path: string, options: { withFileTypes: true }): Promise<{ name: string; isFile(): boolean; isDirectory(): boolean }[]>
  export function stat(path: string): Promise<Stats>
  export function access(path: string, mode?: number): Promise<void>
  export function lstat(path: string): Promise<Stats>
  export function realpath(path: string): Promise<string>
  export function rm(path: string, options?: { recursive?: boolean; force?: boolean; maxRetries?: number }): Promise<void>
  export function rmdir(path: string): Promise<void>
  export function symlink(target: string, path: string): Promise<void>
  export function chmod(path: string, mode: number): Promise<void>
  export function utimes(path: string, atime: Date, mtime: Date): Promise<void>
}
declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string
  export function readdirSync(path: string): string[]
  export function statSync(path: string): { isDirectory(): boolean; isFile(): boolean }
  export function accessSync(path: string, mode: number): void
  export function readlinkSync(path: string): string
  export const realpathSync: { (path: string): string; native(path: string): string }
  export const constants: { R_OK: number; X_OK: number; O_RDONLY: number; O_NONBLOCK: number }
  export function mkdtempSync(prefix: string): string
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function renameSync(from: string, to: string): void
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
  export const posix: { join: typeof join; dirname: typeof dirname; relative: typeof relative }
}
declare module 'node:http' {
  type Gone = (request: { url: string; headers: Record<string, string | undefined> }, socket: import('node:net').Socket, head: Uint8Array) => void
  export function createServer(answer: (q: { url: string }, r: { writeHead(status: number, headers?: Record<string, string>): { end(data?: Uint8Array): void } }) => void): {
    listen(port: number, host: string, ready: () => void): void
    on(event: 'connect' | 'upgrade', fn: Gone): void
    address(): { port: number }
    close(): void
    closeAllConnections(): void
  }
}
declare module 'node:https' {
  type Asked = { on(event: 'error', fn: (e: Error) => void): Asked; end(): void }
  export function request(o: { host: string; port: number | string; path: string; agent: false; signal: AbortSignal; servername?: string; headers: Record<string, string> }, answer: (r: { statusCode?: number; headers: Record<string, string | string[] | undefined> } & AsyncIterable<Uint8Array>) => void): Asked
}
declare module 'node:net' {
  export function isIP(text: string): 0 | 4 | 6
  export type Socket = {
    write(chunk: string | Uint8Array): boolean
    end(chunk?: string): void
    destroy(): void
    pipe(to: Socket): Socket
    setEncoding(encoding: 'utf8'): Socket
    on(event: 'data', fn: (chunk: string) => void): Socket
    on(event: 'close', fn: () => void): Socket
    on(event: 'error', fn: (error: Error & { code?: string }) => void): Socket
  }
  export function connect(to: { host: string; port: number } | { path: string }, ready: () => void): Socket
  export class BlockList {
    addSubnet(net: string, bits: number, family: 'ipv4' | 'ipv6'): void
    addAddress(address: string, family: 'ipv4' | 'ipv6'): void
    check(address: string, family: 'ipv4' | 'ipv6'): boolean
  }
}
declare module 'node:dns/promises' {
  export function lookup(name: string, o: { order: 'ipv4first' }): Promise<{ address: string; family: number }>
  export function lookup(name: string, o: { all: true }): Promise<{ address: string; family: number }[]>
}
declare module 'node:os' {
  export function tmpdir(): string
  export function homedir(): string
  export function totalmem(): number
  export function networkInterfaces(): Record<string, { address: string; family: string; cidr?: string | null }[]>
}
declare module 'node:crypto' {
  export function randomUUID(): string
  export function createHash(algorithm: 'sha256' | 'sha512'): { update(data: string | Uint8Array): { digest(encoding: 'hex' | 'base64'): string } }
}
declare module 'node:zlib' {
  export function gunzip(data: Uint8Array, options: { maxOutputLength: number }, callback: (error: Error | null, out: Uint8Array) => void): void
  export function gzipSync(data: Uint8Array): Uint8Array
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
  export function test(name: string, options: { skip?: string | false }, fn: () => unknown): Promise<void>
  export const mock: {
    timers: { enable(o: { apis: ('setTimeout' | 'Date')[] }): void; tick(ms: number): void; reset(): void }
    method(of: object, name: string, instead: (...args: never[]) => unknown): { mock: { restore(): void } }
  }
}
declare module 'node:module' {
  export function createRequire(filename: string | URL): (id: string) => unknown
  export function syncBuiltinESMExports(): void
}
declare module 'node:v8' {
  const v8: { getHeapStatistics(): { used_heap_size: number; heap_size_limit: number } }
  export default v8
}
declare function setImmediate(fn: (value?: unknown) => void): unknown
declare var process: {
  arch: string
  kill(pid: number, signal?: 'SIGTERM' | 'SIGKILL' | 0): true
  getgid?(): number
  getegid?(): number
  getuid?(): number
  geteuid?(): number
  uptime(): number
  pid: number
  cwd(): string
  argv: string[]
  execPath: string
  versions: { bun?: string }
  execArgv: string[]
  platform: string
  env: Record<string, string | undefined>
  stdin: unknown
  stdout: { write(chunk: string): boolean }
  stderr: { write(chunk: string): boolean }
  exitCode?: number
  getActiveResourcesInfo(): string[]
}
