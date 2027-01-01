import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function commentFeedback({ ev, cdp, key, click, sleep, out }) {
  const wait = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(40)
    }
    assert.fail(`Missing ${expr}`)
  }
  const press = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const shot = async (state) => writeFileSync(join(out, `comment-feedback-${process.env.W}-${state}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const thread = '.diff #ght-PRRT_kwDOWX9GK87F8EWF'
  const file = '[data-anchor="comment-file:src/cart.ts"]'
  const reason = 'Seeded refusal: ' + 'AReallyLongUnbrokenGitHubReason'.repeat(5)
  const refused = '\u2063i18n:gh.err.graphql' + JSON.stringify({ detail: reason })
  const url = await ev('location.href')
  const top = () => ev("document.querySelector('main.diff').getBoundingClientRect().top")
  const noBanner = `![...document.querySelectorAll('.gh-banner')].some(e => e.checkVisibility() && (e.textContent.includes('GitHub') || e.textContent.includes('Seeded refusal')))`
  const scenario = process.env.CASE
  const cases = scenario ? [scenario] : ['file', 'finding', 'line', 'reply', 'edit', 'closed', 'away', 'account']
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  for (const [i, kind] of cases.entries()) {
    if (i) {
      await cdp('Page.navigate', { url: 'about:blank' })
      await cdp('Page.navigate', { url })
    }
    await wait(`!!document.querySelector('${file}') && document.querySelector('.gh-viewed input:not(:disabled)') && !!document.querySelector('main.diff .view-line')`)
    if (kind === 'finding') {
      await press('button.row[data-anchor^="row."]')
      await wait("!!document.querySelector('.card')")
      await ev("document.querySelector('button.row[data-anchor^=\"row.\"]').focus()")
      await key('c', 'KeyC')
    } else if (kind === 'line') {
      await ev("document.querySelector('main.diff').scrollTop = 0")
      const button = "!!document.querySelector('.gh-sel button:not([aria-keyshortcuts])')"
      // Look the words up again for each try: the page can still be scrolling when it opens.
      for (let i = 0; i < 20 && !(await ev(button)); i++) {
        const words = await ev(`[...document.querySelectorAll('.editor.modified .view-line span span')].filter(e => /[a-z]{4}/.test(e.textContent)).map(e => [e,e.getBoundingClientRect()]).filter(([e,r]) => r.width > 20 && r.top > 0 && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) === e).map(([,r]) => [r.x+r.width/2,r.y+r.height/2])`)
        if (words.length) await click(...words[i % words.length], 2)
        for (let n = 0; n < 15 && !(await ev(button)); n++) await sleep(40)
      }
      await wait("!!document.querySelector('.gh-sel button:not([aria-keyshortcuts])')")
      await press('.gh-sel button:not([aria-keyshortcuts])')
    } else if (kind === 'reply') {
      const reply = `${thread} .gh-reply textarea`
      await wait(`!!document.querySelector('${reply}')`)
      await ev(`document.querySelector('${reply}').scrollIntoView({ block: 'center' }); document.querySelector('${reply}').focus()`)
    } else if (kind === 'edit') {
      const edit = `${thread} [data-anchor^="edit."]`
      await wait(`!!document.querySelector('${edit}')`)
      await ev(`document.querySelector('${edit}').scrollIntoView({ block: 'center' })`)
      await press(edit)
    } else {
      await press(file)
    }
    const box = kind === 'reply' ? `${thread} .gh-reply textarea` : kind === 'edit' ? `${thread} .gh-edit textarea` : '.gh-compose[data-destination=github] textarea'
    await wait(`document.activeElement.matches('${box}')`)
    await ev("document.activeElement.closest('.gh-compose, .gh-edit, .gh-foot').scrollIntoView({ block: 'center' }); document.activeElement.select()")
    const draft = 'Seeded draft'
    await cdp('Input.insertText', { text: draft })
    assert.equal(await ev(`document.querySelector('${box}').value`), draft, kind)
    await ev(`window.__handlers['gh.mutate'] = () => new Promise((_, reject) => {
      window.__refuseComment = () => reject(new Error(${JSON.stringify(refused)}))
      window.__refuseAccount = () => reject(new Error(${JSON.stringify('\u2063i18n:gh.err.account{"detail":"other"}')}))
    })`)
    const start = await top()
    const height = () => ev(`document.querySelector('${box}').closest('.gh-compose, .gh-edit, .gh-foot').getBoundingClientRect().height`)
    const tall = await height()
    if (kind === 'file') await shot('draft')
    await ev(`document.querySelector('${box}').closest('.gh-compose, .gh-edit, .gh-foot').querySelector('button.primary').click()`)
    await wait('!!window.__refuseComment')
    if (kind === 'file') await shot('sending')
    if (kind === 'closed') {
      await press('.gh-compose .composer-close')
      await wait("!document.querySelector('.gh-compose textarea')")
    } else if (!process.env.SHOT_ONLY) {
      const status = '.comment-feedback[data-sending]'
      await wait(`document.querySelector('${status}')?.checkVisibility()`)
      assert.equal(await top(), start, `${kind}: the top of the diff does not move`)
      assert.equal(await height(), tall, `${kind}: the box keeps its height while it sends`)
      assert.ok(await ev(`document.querySelector('${status}').clientWidth > 90 || [...document.querySelector('${box}').closest('.gh-compose, .gh-edit, .gh-foot').querySelectorAll('button[aria-busy] .spin')].some(e => e.checkVisibility())`), `${kind}: sending shows in the box`)
      assert.equal(await ev(noBanner), true)
      assert.ok(await ev(`document.querySelector('.question-status [data-kind=comment-send]')?.textContent.includes(document.querySelector('${status}').textContent.trim())`), 'the sending notice is announced')
    }
    if (kind === 'away') {
      await ev("dispatchEvent(new WheelEvent('wheel')); document.querySelector('main.diff').scrollTop = 1e6")
      await wait(`document.querySelector('${box}').getBoundingClientRect().bottom < document.querySelector('main.diff').getBoundingClientRect().top`)
    } else if (kind === 'account') {
      await ev(`(() => {
        for (const name of ['gh.load', 'gh.reload']) {
          const read = window.__handlers[name]
          window.__handlers[name] = async (...args) => { const got = await read(...args); return { ...got, pr: { ...got.pr, viewer: 'other' } } }
        }
        window.__refuseComment = window.__refuseAccount
      })()`)
    }
    // In one step: the page's own late scroll can take the box out of view between two.
    await ev(`${['closed', 'away', 'account'].includes(kind) ? '' : `document.querySelector('${box}').closest('.gh-compose, .gh-edit, .gh-foot').scrollIntoView({ block: 'center' });`} window.__refuseComment()`)
    if (kind === 'account') {
      await wait(`!document.querySelector('${box}') && document.querySelector('.gh-banner.err[role=alert]')?.textContent.includes('other')`)
      continue
    }
    const error = ['closed', 'away'].includes(kind) || process.env.SHOT_ONLY === 'base' ? '.gh-banner.err[role=alert]' : '.comment-feedback[role=alert]'
    await wait(`document.querySelector('${error}')?.textContent.includes('Seeded refusal')`)
    if (kind === 'file') await shot('failed')
    if (['closed', 'away'].includes(kind) || process.env.SHOT_ONLY) continue
    assert.equal(await ev(noBanner), true)
    const state = await ev(`(() => {
      const alert = document.querySelector('${error}')
      const range = document.createRange()
      range.selectNodeContents(alert)
      return {
        reason: alert.textContent.includes(${JSON.stringify(reason)}),
        fits: [...range.getClientRects()].every(r => r.right <= alert.getBoundingClientRect().right + 1),
        draft: document.querySelector('${box}').value
      }
    })()`)
    assert.deepEqual(state, { reason: true, fits: true, draft }, `${kind}: the full reason wraps and the draft remains`)
  }
}
