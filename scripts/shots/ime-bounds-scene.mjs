import assert from 'node:assert/strict'

export async function scene({ ev, cdp, logs }) {
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    while (!document.querySelector('.diff .editor.modified .view-line')) await frame()
    const writes = new Map()
    const controls = new WeakMap()
    const update = EditContext.prototype.updateSelectionBounds
    const updateControl = EditContext.prototype.updateControlBounds
    EditContext.prototype.updateControlBounds = function (rect) {
      controls.set(this, rect)
      return updateControl.call(this, rect)
    }
    EditContext.prototype.updateSelectionBounds = function (rect) {
      const seen = writes.get(this) ?? []
      if (!writes.has(this)) writes.set(this, seen)
      seen.push(rect)
      return update.call(this, rect)
    }
    window.unfocusedBounds = async () => {
      document.activeElement.blur()
      const diff = document.querySelector('.diff')
      diff.scrollTop = diff.clientHeight
      const views = editor.getEditors().filter((view) => diff.contains(view.getDomNode()))
      for (const view of views) view.render(true)
      await frame()
      return [diff.scrollTop > 0, views.length >= 2, writes.size, views.some((view) => controls.has(view.getDomNode().querySelector('.native-edit-context')?.editContext))]
    }
    window.makeImeEditor = () => {
      const host = document.createElement('div')
      host.style.cssText = 'position: fixed; inset: 80px auto auto 80px; width: 240px; height: 160px; z-index: 100'
      document.body.append(host)
      const view = editor.create(host, {
        value: Array.from({ length: 50 }, (_, i) => 'row marker' + (i + 1)).join('\\n'),
        language: 'plaintext', minimap: { enabled: false }, lineHeight: 20,
        fontLigatures: false, scrollBeyondLastLine: false
      })
      const input = host.querySelector('.native-edit-context')
      const context = input.editContext
      const matchesCaret = (line, column) => {
        const row = [...host.querySelectorAll('.view-line')].find((el) => el.textContent.endsWith('marker' + line))
        const chars = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        let node = chars.nextNode()
        for (let left = column - 1; node; node = chars.nextNode()) {
          if (left > node.length) { left -= node.length; continue }
          const range = new Range()
          range.setStart(node, left)
          range.collapse(true)
          const caret = range.getBoundingClientRect()
          const rowTop = row.getBoundingClientRect().top
          return [writes.get(context)?.at(-1), controls.get(context)].every((bounds) =>
            bounds && Math.abs(caret.left - bounds.left) < 1 && Math.abs(rowTop - bounds.top) < 1 && bounds.height === 20)
        }
        return false
      }
      window.focusIme = async (line, scrollTop) => {
        input.blur()
        await frame()
        view.setScrollTop(scrollTop)
        view.setPosition({ lineNumber: line, column: 5 })
        writes.delete(context)
        controls.delete(context)
        view.focus()
        return [writes.get(context)?.length ?? 0, matchesCaret(line, 5)]
      }
      window.composedIme = async (text) => {
        await frame()
        return [view.getModel().getLineContent(20), matchesCaret(20, 5 + text.length), document.activeElement === input]
      }
    }
  })()`)
  assert.deepEqual(await ev('unfocusedBounds()'), [true, true, 0, false], 'unfocused Split editors skip bounds writes when redrawn')
  await ev('makeImeEditor()')
  assert.deepEqual(await ev('focusIme(1, 0)'), [1, true], 'focus publishes the caret bounds synchronously, once')
  assert.deepEqual(await ev('focusIme(20, 360)'), [1, true], 'same-turn focus after scrolling publishes the visible caret')
  for (const text of ['ㅎ', '하', '한']) {
    await cdp('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 })
    assert.deepEqual(await ev(`composedIme(${JSON.stringify(text)})`), [`row ${text}marker20`, true, true], 'bounds follow the caret during Korean composition')
  }
  await cdp('Input.insertText', { text: '한' })
  assert.deepEqual(await ev('composedIme("한")'), ['row 한marker20', true, true], 'committing the composition keeps the caret in place')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS ime-bounds')
}
