import { execFileSync } from 'node:child_process'
import { extname } from 'node:path'

// Inspect committed blobs, as the catalog does. See https://onorca.dev/plugins/add/.
const tree = execFileSync('git', ['ls-tree', '-rz', process.argv[2] ?? 'HEAD'], { encoding: 'utf8' })
const utf8 = new TextDecoder('utf-8', { fatal: true })
const signatures = {
  '.png': ['89504e470d0a1a0a'], '.jpg': ['ffd8ff'], '.jpeg': ['ffd8ff'],
  '.gif': ['474946383761', '474946383961'], '.webp': ['52494646'],
  '.woff': ['774f4646'], '.woff2': ['774f4632'],
}
for (const entry of tree.split('\0').filter(Boolean)) {
  const match = /^(\d+) (\w+) ([a-f0-9]+)\t([\s\S]+)$/.exec(entry)
  const [, mode, type, oid, path] = match
  const ext = extname(path).toLowerCase()
  if (type === 'blob' && mode !== '120000') {
    const bytes = execFileSync('git', ['cat-file', 'blob', oid], { maxBuffer: 50 * 1024 * 1024 })
    const header = bytes.subarray(0, 8).toString('hex')
    if (signatures[ext]?.some((signature) => header.startsWith(signature)) &&
        (ext !== '.webp' || bytes.subarray(8, 12).toString('ascii') === 'WEBP')) continue
    if (!Object.hasOwn(signatures, ext) && !/\.(ttf|otf|ttc|eot|exe|dll|dylib|so|node|a|lib|wasm|zip|tar|gz|tgz|bz2|xz|7z|rar)$/i.test(path)) {
      try {
        if (!utf8.decode(bytes).includes('\0')) continue
      } catch {
        // Invalid UTF-8 is binary.
      }
    }
  }
  console.error(`Disallowed catalog file: ${path}`)
  process.exitCode = 1
}
