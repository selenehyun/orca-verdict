// Runs code of a pull request with nothing of the person's in reach: its own folder, the system's programs, and a network only
// when it is asked for. macOS: sandbox-exec; Linux: bubblewrap. Without one of them nothing runs.
// Its end is the end of the one process group started here (endsGroup): no other process is ever looked for or signalled. On
// Linux the kernel ends all it started with it. On macOS the group is asked to end first (SIGTERM), so that turbo ends its tasks; a process that left the group and does not end by that stays, still in the sandbox.
import { spawn } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { randomUUID } from 'node:crypto'
import { existsSync, readlinkSync } from 'node:fs'
import { createServer } from 'node:http'
import { BlockList, connect, type Socket } from 'node:net'
import { networkInterfaces, totalmem } from 'node:os'
import { dirname } from 'node:path'
import { endsGroup, execProgram, findPrograms, pathOr } from './git'

const MAC = process.platform === 'darwin'
/** All its processes together, in GB. */
export const MOST_GB = Math.max(4, Math.floor(totalmem() / 1024 ** 3 / 4))
/** Processor time of one process, for one on macOS that outlives its run: no build comes near it. A program that catches the signal for it goes on. */
const MOST_CPU_S = 3600
export type Ended = { code: number | null; out: string }
export type Jail = {
  /** The only folder it may write to, by its real path; its home and temporary folders are in it. */
  work: string
  /** More files and folders it may read: Node's. */
  reads: string[]
  /** Folders with programs, first on its PATH. */
  bins: string[]
  checkouts?: string[]
  signal: AbortSignal
}

const q = (path: string) => {
  if (/["\\\n]/.test(path)) throw new Error(`a folder name the sandbox cannot take: ${path}`)
  return `"${path}"`
}
const above = (path: string): string[] => (dirname(path) === path ? [path] : [path, ...above(dirname(path))])
/** Everything is refused but what is listed: so no keychain, no `open`, no Apple events, no socket of Docker or an SSH agent. `process-info*` is
 *  not in `default`: without its line the environment of every other process, tokens in it too, can be read. The network is `door`, a port of this computer, and nothing else. `/System` holds a second name of the whole disk, `/System/Volumes/Data`. A program signals only
 *  what runs in this sandbox: turbo must reach its tasks, which it gives groups of their own. The code can so end the shell that keeps its group (KEEP): then the run has failed, its group is signalled once, and what it was starting at that moment can stay. Another run is another sandbox, also with the same folders. */
export function macProfile({ work, reads }: Pick<Jail, 'work' | 'reads'>, door?: number) {
  const system = ['/usr', '/bin', '/System', '/Library/Apple', '/Library/Developer', '/private/var/db/timezone', '/private/var/db/dyld', '/private/var/select', '/private/etc/ssl']
  const files = ['/', '/private/etc/hosts', '/private/etc/resolv.conf', '/private/etc/passwd', '/private/etc/protocols', '/private/etc/services', '/private/etc/localtime', '/dev/urandom', '/dev/random', '/dev/zero', '/dev/null', '/dev/dtracehelper']
  const under = [...system, ...reads, work].map((p) => `(subpath ${q(p)})`).join(' ')
  const names = [...new Set([...reads, work].flatMap(above)), '/etc', '/tmp', '/var', '/private', '/private/etc', '/private/tmp', '/private/var', '/dev', '/Library'].map((p) => `(literal ${q(p)})`).join(' ')
  return `(version 1)
(deny default)
(allow process-fork)
(allow process-exec ${under})
(allow signal (target same-sandbox))
(deny process-info*)
(allow process-info* (target same-sandbox))
(allow sysctl-read ${['hw.', 'machdep.cpu.', 'kern.os', 'vm.loadavg', 'sysctl.name2oid'].map((n) => `(sysctl-name-prefix "${n}")`).join(' ')} ${['kern.argmax', 'kern.boottime', 'kern.hostname', 'kern.maxfilesperproc', 'kern.ngroups', 'kern.secure_kernel', 'kern.usrstack64', 'kern.version', 'kern.willshutdown'].map((n) => `(sysctl-name "${n}")`).join(' ')})
(allow file-read* ${under} ${files.map((p) => `(literal ${q(p)})`).join(' ')} (subpath "/dev/fd"))
(deny file-read-data (subpath "/usr/local/etc") (subpath "/usr/local/var"))
(deny file-read* (subpath "/System/Volumes/Data"))
(allow file-read-metadata ${names})
(allow file-write* (subpath ${q(work)}))
(deny file-write-flags file-write-setugid)
(allow file-write-data (literal "/dev/null") (subpath "/dev/fd"))
(allow file-ioctl (literal "/dev/null"))
(allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo") (global-name "com.apple.system.notification_center"))
(allow network* (local unix-socket (subpath ${q(work)})) (remote unix-socket (subpath ${q(work)})))
${door ? `(allow network-outbound (remote tcp "localhost:${door}"))` : ''}
`
}
function linuxArgs({ work, reads }: Pick<Jail, 'work' | 'reads'>, net: boolean, cwd: string) {
  const seen = ['/usr', '/bin', '/sbin', '/lib', '/lib64', '/lib32', '/etc/ssl', '/etc/pki', '/etc/ca-certificates', '/etc/alternatives', '/etc/hosts', '/etc/resolv.conf', '/etc/nsswitch.conf', '/etc/passwd', '/etc/localtime', '/etc/ld.so.cache', ...(net ? ['/run/systemd/resolve/stub-resolv.conf'] : [])]
  // Global settings, npm's among them: a token can be in them. macOS hides them by its profile.
  const hidden = ['/usr/etc', '/usr/local/etc'].filter((p) => existsSync(p))
  // A link stays one: npm finds the rest of itself from where its own leads.
  const link = (p: string) => {
    try {
      return readlinkSync(p)
    } catch {
      return undefined
    }
  }
  return ['--unshare-all', ...(net ? ['--share-net'] : []), '--die-with-parent', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
    ...seen.flatMap((p) => ['--ro-bind-try', p, p]), ...hidden.flatMap((p) => ['--tmpfs', p]), ...reads.filter((p) => !seen.some((s) => p.startsWith(`${s}/`))).flatMap((p) => (link(p) ? ['--symlink', link(p)!, p] : ['--ro-bind-try', p, p])), '--bind', work, work, '--chdir', cwd]
}
const wrap = (jail: Pick<Jail, 'work' | 'reads' | 'checkouts'>, net: boolean, cwd: string, door?: number): string[] | undefined => {
  if (MAC) return existsSync('/usr/bin/sandbox-exec') ? ['/usr/bin/sandbox-exec', '-p', macProfile(jail, door)] : undefined
  const bwrap = process.platform === 'linux' ? findPrograms('bwrap', pathOr(process.env.PATH), ['/usr/bin'], [jail.work, ...jail.checkouts ?? []])[0] : undefined
  return bwrap ? [bwrap, ...linuxArgs(jail, net, cwd)] : undefined
}
/** How long a stopped run on macOS has to end what it started outside its group, before the group is ended. */
const TERM_MS = 2000
/** The first program in the jail on macOS: it says how the command ended and stays, so the number of the group is ours until we end it.
 *  It lives through our SIGTERM by a handler, which the command does not inherit as it would an ignored signal; the signal may cut its first `read` short. */
const KEEP = `trap : TERM; ulimit -t ${MOST_CPU_S}; exec 4<&0 </dev/null
"$@" 3>&- 4<&-; echo $? >&3
read x <&4 || read x <&4`
const run = (file: string, args: string[], avoid?: string[]) => new Promise<string | undefined>((done) => execProgram(file, args, { timeout: 10_000, maxBuffer: 16 * 1024 * 1024, avoid }, (e, out) => done(e ? undefined : String(out))))
let works: { file: string; result: Promise<boolean> } | undefined
/** Whether this computer can hold such code in: the sandbox is there and starts. */
export const canJail = async (checkouts: string[] = []) => {
  const [file, ...args] = wrap({ work: '/usr/share', reads: [], checkouts }, false, '/usr/share') ?? []
  if (!file) return false
  const probe = works?.file === file ? works : works = { file, result: run(file, [...args, '/usr/bin/true'], checkouts).then((out) => out !== undefined) }
  const can = await probe.result
  if (!can && works === probe) works = undefined // it may be installed by the next time
  return can
}

/** The network of an install on macOS, where a process can outlive its run: this door in our own process, which shuts with the step.
 *  It leads to port 443 of other computers. A name is looked up once and the address found is the one connected to, unless it is this
 *  computer's or link-local. It asks for a word of its own: a process that stayed from another run may have the same port. (On Linux nothing outlives the run, and the network is the computer's own.) */
async function openDoor() {
  const refused = new BlockList()
  for (const [net, bits, family] of [['0.0.0.0', 8, 'ipv4'], ['127.0.0.0', 8, 'ipv4'], ['169.254.0.0', 16, 'ipv4'], ['::', 96, 'ipv6'], ['fe80::', 10, 'ipv6']] as const) refused.addSubnet(net, bits, family)
  for (const { address, family } of Object.values(networkInterfaces()).flat()) refused.addAddress(address, family === 'IPv6' ? 'ipv6' : 'ipv4')
  const word = `verdict:${randomUUID()}`
  const open = new Set<Socket>()
  // The other one is ended, not destroyed: what it has not passed on yet, the end of a package, still goes out.
  const keep = (s: Socket, other?: Socket) => s.on('error', () => s.destroy()).on('close', () => (open.delete(s), other?.end())) && open.add(s)
  const server = createServer((_, r) => r.writeHead(403).end())
  server.on('connect', (q, near, head) => {
    keep(near)
    const no = () => near.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    const name = /^\[?([^\]]+)\]?:443$/.exec(q.url)?.[1]
    if (!name || q.headers['proxy-authorization'] !== `Basic ${btoa(word)}`) return void no()
    lookup(name, { order: 'ipv4first' }).then(({ address, family }) => {
      if (refused.check(address, family === 6 ? 'ipv6' : 'ipv4')) return void no()
      if (!open.has(near)) return
      const far = connect({ host: address, port: 443 }, () => {
        near.write('HTTP/1.1 200 Connection established\r\n\r\n')
        far.write(head)
        far.pipe(near).pipe(far)
      })
      keep(far, near)
      near.on('close', () => far.destroy())
    }, no)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address()
  return { port, proxy: `http://${word}@127.0.0.1:${port}`, shut: () => (server.close(), [...open].forEach((s) => s.destroy())) }
}

/** When a process began, beside its number: a number alone can be another's by now. Undefined when it is gone. */
export const began = async (pid: number, avoid?: string[]) => (await run('ps', ['-o', 'lstart=', '-p', String(pid)], avoid))?.trim() || undefined
/** Every process: its number, its parent's, its group's, its memory in kB. Only read: the one thing this can lead to is the end of our own group. */
const processes = async (avoid?: string[]) => ((await run('ps', ['-axo', 'pid=,ppid=,pgid=,rss='], avoid)) ?? '').split('\n').map((l) => l.trim().split(/\s+/).map(Number))
/** The memory of the group `leader` leads and of all that descends from it.
 *  shortcut: a process that left the group and whose parent has ended is not counted; a control group on Linux would. */
export function memoryOf(leader: number, rows: number[][]) {
  const ours = new Set([leader, ...rows.flatMap(([pid, , group]) => (group === leader ? [pid!] : []))])
  for (let n = 0; n !== ours.size;) {
    n = ours.size
    for (const [pid, parent] of rows) if (ours.has(parent!)) ours.add(pid!)
  }
  return rows.reduce((kb, [pid, , , size]) => (ours.has(pid!) ? kb + size! : kb), 0)
}

/** Runs one program in the jail. Rejects when `signal` ends it, or with `memory`. Its group is ended by then. */
export async function jailed(jail: Jail, command: string[], o: { cwd: string; net?: boolean; env?: Record<string, string> }): Promise<Ended> {
  const door = MAC && o.net ? await openDoor() : undefined
  try {
    return await inside(jail, command, o, door)
  } finally {
    door?.shut()
  }
}
async function inside(jail: Jail, command: string[], o: Parameters<typeof jailed>[2], door?: { port: number; proxy: string }): Promise<Ended> {
  const { work, signal } = jail
  signal.throwIfAborted()
  const [file, ...args] = wrap(jail, !!o.net, o.cwd, door?.port) ?? []
  if (!file) throw new Error('no sandbox')
  const env = {
    PATH: [...jail.bins, '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'), HOME: `${work}/home`, TMPDIR: `${work}/tmp`, LANG: 'en_US.UTF-8', CI: '1', NO_COLOR: '1',
    STORYBOOK_DISABLE_TELEMETRY: '1', COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', YARN_ENABLE_TELEMETRY: '0', NX_DAEMON: 'false',
    TURBO_ENV_MODE: 'loose', // or its tasks lose TMPDIR, the one temporary folder they may write to
    ...(door ? { HTTPS_PROXY: door.proxy, https_proxy: door.proxy, YARN_HTTPS_PROXY: door.proxy, NODE_USE_ENV_PROXY: '1' } : {}), ...o.env
  }
  const child = spawn(file, [...args, ...(MAC ? ['/bin/sh', '-c', KEEP, 'sh'] : []), ...command], { cwd: o.cwd, env, detached: true, stdio: [MAC ? 'pipe' : 'ignore', 'pipe', 'pipe', ...(MAC ? ['pipe'] : [])] })
  endsGroup(child)
  let out = ''
  for (const s of [child.stdout, child.stderr]) (s.setEncoding('utf8'), s.on('data', (x) => (out = (out + x.toString()).slice(-20_000))))
  child.stdin?.on('error', () => {}) // it went: told by its exit
  const gone = new Promise<number | null>((done, fail) => (child.on('exit', done), child.on('error', fail)))
  const closed = new Promise<void>((done) => child.on('close', () => done()))
  // What is left in the group, at once and never again: later the number could be another's.
  child.on('exit', () => (child.kill('SIGKILL'), (child.kill = () => false)))
  const ended = !MAC ? gone : new Promise<number | null>((done, fail) => {
    gone.then(() => fail(new Error('the sandbox ended early')), fail)
    const said = child.stdio[3]!
    said.setEncoding('utf8')
    said.on('data', (x) => done(parseInt(x.toString())))
  })
  // The number is surely our group's while Node has not seen its first process end; after that only the line above acts.
  const signalled = (name: 'SIGTERM' | 'SIGKILL') => child.exitCode === null && child.signalCode === null && Number.isSafeInteger(child.pid) && child.pid! > 1 && child.kill(name)
  let stop: (e: Error) => void = () => {}
  const stopped = new Promise<never>((_, fail) => (stop = fail))
  const abort = () => stop(signal.reason as Error)
  signal.addEventListener('abort', abort, { once: true })
  let over = false
  void (async () => {
    for (; !over; await new Promise((r) => setTimeout(r, 1000))) if (memoryOf(child.pid!, await processes(jail.checkouts)) > MOST_GB * 1024 ** 2) stop(new Error('memory'))
  })()
  let code: number | null
  try {
    code = await Promise.race([ended, stopped])
  } catch (e) {
    // turbo ends its tasks when it is asked to; ended itself, it leaves them. The list says only when to wait no longer: our shell is alone in the group.
    if (MAC && signalled('SIGTERM')) {
      let late = false
      const emptied = async () => {
        while (!late && (await processes(jail.checkouts)).filter(([, , group]) => group === child.pid).length > 1) await new Promise((r) => setTimeout(r, 100))
      }
      await Promise.race([emptied(), new Promise((r) => setTimeout(r, TERM_MS))])
      late = true
    }
    throw e
  } finally {
    over = true
    signal.removeEventListener('abort', abort)
    signalled('SIGKILL')
    await gone.catch(() => null)
    // The rest of what it said; a process that left the group can hold the pipes open.
    await Promise.race([closed, new Promise((r) => setTimeout(r, 500))])
    for (const s of [child.stdout, child.stderr]) s.destroy()
  }
  return { code, out }
}
