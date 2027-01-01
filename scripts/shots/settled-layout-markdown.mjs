import assert from 'node:assert/strict'

export async function run({ ev, mouse, query, wait, press, frames, shot, sample, stable }) {
  const path = 'docs/packing.md'
  const section = `.file[aria-label="${path}"]`
  const track = query(section + ' .track')
  const heading = query(section + ' .md-preview h2')
  const image = query(section + ' .md-preview img')
  const shown = el => `${el}?.checkVisibility({visibilityProperty:true,opacityProperty:true})`
  const setup = () => {
    const handlers = window.__handlers
    const read = handlers['file.read'], picture = handlers['file.picture']
    handlers['file.read'] = async input => {
      const answer = await read(input)
      if (input.path === 'docs/packing.md') answer.text = '# Packing guide\n\n![Label](./label.png)\n\n## Before you seal the box\n\n' + answer.text
      return answer
    }
    handlers['file.picture'] = async input => {
      await new Promise(done => { window.__releaseLayoutPicture = done })
      return picture(input)
    }
    return true
  }
  await wait(`!!window.__gh && !!${track}?.querySelector('.view-line')`)
  assert.equal(await ev(`(${setup})()`), true)
  const pick = view => press(`[data-anchor="file-view:${view}:${path}"]`)
  await pick('preview')
  await wait('!!window.__releaseLayoutPicture')
  assert.equal(await ev(`!!(${shown(track)}) && !(${shown(heading)})`), true, 'the code stays until the first visible picture can be drawn')
  await ev('window.__releaseLayoutPicture(); window.__releaseLayoutPicture = undefined')
  await wait(shown(image))
  await pick('code')

  // Once the wait ends, the reader may be on either side of the late picture.
  for (const [side, text] of [['below', heading], ['above', query(section + ' .md-preview h1')]]) {
    await pick('preview')
    await wait(shown(heading))
    await frames(15)
    const [x, y] = await ev(`(() => { const r = ${text}.getBoundingClientRect(); return [r.x + 8, r.y + r.height / 2] })()`)
    await mouse('mouseMoved', x, y, 1, 0)
    await sample(`${text} && [${text}.getBoundingClientRect().top]`)
    await frames(4)
    await shot(`markdown-${side}-before`)
    await ev('window.__releaseLayoutPicture()')
    await wait(shown(image))
    await frames(5)
    await shot(`markdown-${side}-after`)
    await stable(`the Markdown heading ${side} the picture stays under a resting pointer after the wait ends`)
    assert.equal(await ev(`${text}.contains(document.elementFromPoint(${x},${y}))`), true)
    await pick('code')
  }
}
