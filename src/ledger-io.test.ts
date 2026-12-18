import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { excludeReviews } from './ledger-io'

const git = (cwd: string, ...args: string[]) =>
  new Promise<string>((resolve, reject) => execFile('git', ['-C', cwd, ...args], (e, out) => (e ? reject(e) : resolve(out))))
const repo = async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'verdict-exclude-')))
  await git(root, 'init', '-q')
  return root
}
const exclude = (root: string) => readFile(join(root, '.git', 'info', 'exclude'), 'utf8')

test('excludeReviews: creates info/ and the exclude file when absent', async () => {
  const root = await repo()
  await rm(join(root, '.git', 'info'), { recursive: true, force: true })
  await excludeReviews(root)
  assert.equal(await exclude(root), '.orca/reviews/\n')
})

test('excludeReviews: keeps other content, adds a trailing newline, and does not add twice', async () => {
  const root = await repo()
  await writeFile(join(root, '.git', 'info', 'exclude'), '# mine\n*.log')
  await excludeReviews(root)
  assert.equal(await exclude(root), '# mine\n*.log\n.orca/reviews/\n')
  const other = await repo()
  await writeFile(join(other, '.git', 'info', 'exclude'), '/.orca/reviews\n')
  await excludeReviews(other)
  assert.equal(await exclude(other), '/.orca/reviews\n')
})

test('excludeReviews: a linked worktree writes the shared exclude; a plain folder is skipped', async () => {
  const root = await repo()
  await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init')
  const wt = join(await realpath(await mkdtemp(join(tmpdir(), 'verdict-wt-'))), 'wt')
  await git(root, 'worktree', 'add', '-q', wt)
  await excludeReviews(wt)
  assert.ok((await exclude(root)).split('\n').includes('.orca/reviews/'))
  await writeFile(join(wt, 'x.orcareview'), '{}')
  await mkdir(join(wt, '.orca', 'reviews'), { recursive: true })
  await writeFile(join(wt, '.orca', 'reviews', 'a.orcareview'), '{}')
  assert.equal((await git(wt, 'status', '--porcelain')).trim(), '?? x.orcareview')
  const plain = await realpath(await mkdtemp(join(tmpdir(), 'verdict-plain-')))
  await excludeReviews(plain, () => assert.fail('a plain folder logs nothing'))
})
