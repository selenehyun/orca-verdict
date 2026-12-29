import { constants } from 'node:fs'
import { lstat, open, readlink, realpath } from 'node:fs/promises'
import { isAbsolute, join, posix, relative } from 'node:path'

const ROOT = '/r/'
const packagePath = (path) => path.split('/').includes('node_modules')
const safePath = (path) => !/[\\:\0]/.test(path) && path.split('/').every((part) => part && part !== '.' && part !== '..' && part.toLowerCase() !== '.git')
const MAX_CONFIG_BYTES = 256 * 1024

const LOCKFILES = ['pnpm-lock.yaml', 'yarn.lock', 'package-lock.json', 'npm-shrinkwrap.json', 'bun.lock', 'bun.lockb']

async function configStat(path) {
  try {
    return await lstat(path, { bigint: true })
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error
  }
}

function stamp(info, name = '') {
  if (info?.isDirectory() && !LOCKFILES.includes(posix.basename(name))) return `directory/${info.dev}/${info.ino}`
  return info && [info.dev, info.ino, info.mode, info.size, info.mtimeNs, info.ctimeNs].join('/')
}

async function installedConfig(root, checkout, path, tree, source, stat, signal) {
  for (let linkCount = 0; linkCount < 24; linkCount++) {
    signal?.throwIfAborted()
    if (!safePath(path)) throw new Error('Invalid package config path')
    if (!packagePath(path)) {
      if (!tree.has(path)) return
      const [text] = await source.read([path], signal)
      return { path, text }
    }
    let file = root
    let info
    const parts = path.split('/')
    for (const [index, part] of parts.entries()) {
      file = join(file, part)
      info = await stat(file)
      if (!info) return
      if (!info.isSymbolicLink()) continue
      const target = await readlink(file)
      if (target.replace(/^(?:\.\.?\/)+/, '').split('/').includes('..'))
        throw new Error('Ambiguous package config link')
      const rel = isAbsolute(target)
        ? relative(target.startsWith(checkout + '/') ? checkout : root, target)
        : posix.join(posix.dirname(parts.slice(0, index + 1).join('/')), target)
      path = posix.join(rel, ...parts.slice(index + 1))
      break
    }
    if (info.isSymbolicLink()) continue
    if (info.isDirectory()) return
    if (!path.endsWith('.json') || !info.isFile() || info.size > MAX_CONFIG_BYTES) throw new Error('Unreadable package config')
    const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const opened = await fd.stat({ bigint: true })
      if (stamp(opened) !== stamp(info) || await realpath(file) !== file)
        throw new Error('Package config changed while opening')
      const bytes = Buffer.alloc(Number(info.size) + 1)
      const { bytesRead } = await fd.read(bytes, 0, bytes.length, 0)
      if (BigInt(bytesRead) !== info.size) throw new Error('Package config changed while reading')
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, bytesRead))
      return { path, text }
    } finally {
      await fd.close()
    }
  }
  throw new Error('Too many package config links')
}

// Choose the closest containing config, trying its direct references before looking higher.
export function projectConfig(ts, file, has, parse) {
  let nearest
  for (let dir = posix.dirname(file); dir === '/r' || dir.startsWith('/r/'); dir = posix.dirname(dir)) {
    const name = ['tsconfig.json', 'jsconfig.json'].map((n) => `${dir}/${n}`).find(has)
    const config = name && parse(name)
    if (!config) continue
    if (config.fileNames.includes(file)) return { name, config, includes: true }
    for (const reference of config.projectReferences ?? []) {
      const at = ts.resolveProjectReferencePath(reference)
      const child = has(at) && parse(at)
      if (child && child.fileNames.includes(file)) return { name: at, config: child, includes: true }
    }
    nearest ??= { name, config, includes: false }
  }
  return nearest
}

export async function committedProject(ts, source, tree, path, signal) {
  const file = ROOT + path
  const inTree = (name) => name.startsWith(ROOT) && !packagePath(name.slice(ROOT.length)) && tree.has(name.slice(ROOT.length))
  const texts = new Map()
  // Config parsing is synchronous. Retry once the requested files have been read.
  const missing = new Set()
  const installed = new Map()
  let root
  const observed = new Map()
  const stat = (name) => {
    if (!observed.has(name)) observed.set(name, configStat(name))
    return observed.get(name)
  }
  const fileExists = (name) => {
    if (inTree(name)) return true
    if (!source.disk || !name.startsWith(ROOT)) return false
    const path = name.slice(ROOT.length)
    if (!safePath(path) || !packagePath(path)) return false
    if (!installed.has(name)) missing.add(name)
    return installed.get(name)?.text != null
  }
  const host = {
    useCaseSensitiveFileNames: true,
    getCurrentDirectory: () => '/r',
    onUnRecoverableConfigFileDiagnostic() {},
    fileExists,
    realpath(name) {
      const resolved = installed.get(name)
      return resolved ? ROOT + resolved.path : name
    },
    readFile(name) {
      if (inTree(name)) {
        if (!texts.has(name)) missing.add(name)
        return texts.get(name)
      }
      if (fileExists(name)) return installed.get(name).text
    },
    readDirectory(root, extensions, excludes, includes, depth) {
      return ts.matchFiles(root, extensions, excludes, includes, true, '/r', depth, (dir) => {
        const relative = dir === '/r' ? path : file.startsWith(dir + '/') ? file.slice(dir.length + 1) : ''
        const slash = relative.indexOf('/')
        return { files: relative && slash < 0 ? [relative] : [], directories: slash >= 0 ? [relative.slice(0, slash)] : [] }
      }, (name) => name)
    }
  }
  for (let round = 0; round < 8; round++) {
    const selected = projectConfig(ts, file, inTree, (name) => ts.getParsedCommandLineOfConfigFile(name, {}, host))
    if (!missing.size) {
      if (!selected) return undefined
      if (!selected.includes || selected.config.errors.length) return null
      const config = selected.name.slice(3)
      if (!observed.size) return { config }
      const entries = await Promise.all([...observed].sort(([a], [b]) => a.localeCompare(b)).map(async ([name, info]) => [name, stamp(await info, name)]))
      return {
        config,
        installation: JSON.stringify(entries),
        async unchanged() {
          if (await realpath(source.disk) !== root) return false
          return (await Promise.all(entries.map(async ([name, before]) => stamp(await configStat(name), name) === before))).every(Boolean)
        }
      }
    }
    const paths = [...missing]
    missing.clear()
    const committed = paths.filter(inTree)
    if (committed.length) {
      const values = await source.read(committed.map((name) => name.slice(ROOT.length)), signal)
      committed.forEach((name, i) => texts.set(name, values[i] ?? undefined))
    }
    const candidates = paths.filter((name) => !inTree(name))
    if (!candidates.length) continue
    if (installed.size + candidates.length > 128) return null
    try {
      if (!root) {
        root = await realpath(source.disk)
        await Promise.all([stat(root), ...LOCKFILES.map((name) => stat(join(root, name)))])
      }
      for (const name of candidates) {
        const loaded = await installedConfig(root, source.disk, name.slice(ROOT.length), tree, source, stat, signal)
        if (loaded?.text != null && name.endsWith('/package.json')) {
          // The server checks every value, including values overwritten by duplicate keys.
          if (/(?<!\\)(?:\\\\)*\\u[dD][89a-fA-F][0-9a-fA-F]{2}/.test(loaded.text)) return null
          const config = JSON.parse(loaded.text)
          if (!config || typeof config !== 'object' || Array.isArray(config) ||
              /"(?:typesVersions|types@[^"]*)":/.test(JSON.stringify(config))) return null
        }
        installed.set(name, loaded)
      }
    } catch {
      signal?.throwIfAborted()
      return null
    }
  }
  return null
}
