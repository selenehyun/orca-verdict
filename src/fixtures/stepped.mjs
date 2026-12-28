// Another process for saving.test.ts: it calls one function of a module, and before each rename it says where to and waits for a word.
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'

const { module, name, args } = JSON.parse(process.argv[2])
const { rename } = fs
let free = false
fs.rename = async (from, to) => {
  if (!free) {
    const word = new Promise((said) => process.once('message', said))
    process.send({ to })
    free = (await word) === 'run'
  }
  return rename(from, to)
}
syncBuiltinESMExports()
const end = await (await import(module))[name](...args).then(() => ({ saved: true }), (e) => ({ error: e.message }))
process.send(end, () => process.disconnect())
