import assert from 'node:assert/strict'

export async function run({ ev, cdp, mouse, key, query, wait, press, frames, shot, sample, stable }) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: 700, height: 500, deviceScaleFactor: 1, mobile: false })
  const card = '#card-negative-total'
  const claim = query(card + ' .claim')
  const list = '[data-anchor="header.list"]'
  const row = '[data-anchor="row.negative-total"]'
  await wait('!!window.__gh && !!' + query(row))
  await press(row)
  if (await ev(query(list) + '?.ariaExpanded === "true"')) await press(list)
  await frames(36)
  await ev('window.__handlers["explain.ask"] = ({ask}) => new Promise(done => { window.__layoutAnswer = {id:ask.requestId,done} })')
  await ev(query(card) + '.focus({preventScroll:true})')
  await key('?', 'Slash', 8)
  await wait('document.activeElement.matches(".ask-more textarea")')
  await cdp('Input.insertText', { text: 'How do the updated guards work?\n'.repeat(6) })
  await frames(12)
  await press('.ask-more .choices [data-send$=":why"]')
  await wait('!!window.__layoutAnswer?.id')
  const [x, y] = await ev('(() => { const r=' + claim + '.getBoundingClientRect(); return [r.x + 8,r.bottom - 8] })()')
  assert.equal(await ev(claim + '.contains(document.elementFromPoint(' + x + ',' + y + '))'), true, 'the reader can see the claim')
  await mouse('mouseMoved', x, y, 1, 0)
  await sample(claim + ' && [' + claim + '.getBoundingClientRect().top]')
  await frames(6)
  await shot('stream-before')
  const sentence = 'The updated guard keeps the total above zero.'
  await ev('window.__pon["explain.live"].forEach(fn => fn({requestId:window.__layoutAnswer.id,answer:' +
    JSON.stringify((sentence + ' ').repeat(12)) + '}))')
  await wait('document.querySelector(".answer-row")?.textContent.includes(' + JSON.stringify(sentence) + ')')
  await frames(8)
  await shot('stream-after')
  await stable('the streamed answer leaves the claim where it was')
  assert.equal(await ev(claim + '.contains(document.elementFromPoint(' + x + ',' + y + '))'), true)
  await ev(`window.__pon["explain.live"].forEach(fn => fn({
    requestId:window.__layoutAnswer.id,
    step:{id:"first",kind:"code",ref:"head",path:"src/cart.ts",line:5,note:"Check the guard."}
  }))`)
  await wait('!document.querySelector(".walk").hidden')
  await ev('window.__layoutAnswer.done({steps:[]})')
}
