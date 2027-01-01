import assert from 'node:assert/strict'

/** 300 findings in one file. */
export const seed = () => JSON.stringify({ version: 3, title: 'Many findings', summary: '', status: 'open', repo: { base: 'main', head: 'many' }, notes: [],
  files: [{ path: 'src/many.ts', hunks: [{ header: '@@ -0,0 +1,300 @@', lines: Array.from({ length: 300 }, (_, i) => ({ type: 'add', newNo: i + 1, text: `export const n${i} = ${i}` })) }] }],
  findings: Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, file: 'src/many.ts', line: i + 1, severity: 'major', title: `Check n${i}`, message: `Seeded ${i}.`, thread: [] })) })

// A closed list is not drawn: what is pressed meanwhile counts at once, and the list is up to date in the draw that opens it.
export async function scene({ ev, key, sleep, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const closed = "document.body.classList.contains('list-collapsed')"
  const list = "document.querySelector('.panel').innerText"
  const decided = "JSON.parse(window.__ackBuffer()).findings.filter((f) => f.decision).map((f) => f.id).join()"
  const B = "document.querySelector('[data-anchor=\"header.list\"]').click()"
  await until("!!document.querySelector('.card .card-foot') && !!document.querySelector('.diff .view-line')")
  if (await ev(closed)) await ev(B)
  await until("document.querySelectorAll('.panel .row').length === 300")
  await sleep(1500) // the place of an earlier visit is settled
  await ev(B)
  await until(`${closed} && getComputedStyle(document.querySelector('.panel')).visibility === 'hidden'`)
  await ev(`(() => { window.draws = 0; new MutationObserver(() => window.draws++).observe(document.querySelector('.panel'), { childList: true, subtree: true }) })()`)

  await ev(`document.querySelector('[data-anchor="btn.ask"]').click()`)
  await until("!!document.querySelector('.compose textarea')")
  await ev("document.querySelector('.compose textarea').focus()")
  await key('Escape', 'Escape')
  await until("!document.querySelector('.compose textarea')")
  const draws = await ev('window.draws')

  // Decisions and undo go by the review, not by the closed list.
  const at = "document.querySelector('article.card').id"
  await key('a', 'KeyA')
  await until(`${decided} === 'n0'`)
  await until(`${at} === 'card-n1'`)
  await key('a', 'KeyA')
  await until(`${decided} === 'n0,n1' && ${at} === 'card-n2'`)
  await key('u', 'KeyU') // back to it first
  await until(`${at} === 'card-n1'`)
  await key('u', 'KeyU')
  await until(`${decided} === 'n0'`)
  const current = (await ev(at)).slice(5)

  // In the very draw that opens it, before any frame, and with nothing moving in it.
  const opened = await ev(`(() => { ${B}; return { text: ${list}, rows: document.querySelectorAll('.panel .row').length, current: document.querySelector('.panel .row[aria-current="true"]')?.dataset.anchor,
    motions: document.querySelector('.panel').getAnimations({ subtree: true }).filter((a) => a.effect.target !== document.querySelector('.panel')).length } })()`)
  await sleep(600)
  await ev("window.__replace(window.__ackBuffer())") // a draw of its own
  await sleep(600)
  assert.equal(opened.text, await ev(list), 'the list is up to date as it opens')
  assert.match(opened.text, /299/, 'with the count of what is left')
  assert.equal(opened.rows, 299)
  assert.equal(opened.current, `row.${current}`)
  assert.equal(opened.motions, 0, 'nothing in it is on its way')
  assert.equal(draws, 0, 'the closed list is not drawn while a comment box opens and closes')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS closed-list')
}
