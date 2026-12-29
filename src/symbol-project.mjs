import { posix } from 'node:path'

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
  const file = '/r/' + path
  const inTree = (name) => name.startsWith('/r/') && tree.has(name.slice(3))
  const texts = new Map()
  const missing = new Set()
  const host = {
    useCaseSensitiveFileNames: true,
    getCurrentDirectory: () => '/r',
    onUnRecoverableConfigFileDiagnostic() {},
    fileExists: inTree,
    readFile(name) {
      if (inTree(name) && !texts.has(name)) missing.add(name)
      return texts.get(name)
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
      return selected.name.slice(3)
    }
    const paths = [...missing]
    missing.clear()
    const values = await source.read(paths.map((name) => name.slice(3)), signal)
    paths.forEach((name, i) => texts.set(name, values[i] ?? undefined))
  }
  return null
}
