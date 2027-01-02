// Go to definition and usages on the real screen, answered by the real engine (src/symbols-thread.mjs) over invented files.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { Finder, take } from '../../src/symbols-thread.mjs'
import * as seed from './symbols.js'

const finder = (files, types, disk) => new Finder({
  tree: async () => Object.keys(files), read: async (paths) => paths.map((p) => files[p]),
  grep: async (names, within) => Object.keys(files).filter((p) => /\.[cm]?[jt]sx?$/.test(p) === (within !== false) && names.some((n) => files[p].includes(n)) && (!within || (Array.isArray(within) ? within.includes(p) : p.startsWith(within + '/'))))
}, { types, disk })
const others = process.argv[6] === 'types-names' // names that are no plain declaration: a review of their own
const { base, head, review } = others ? seed.named : seed
export async function scene({ ev, cdp, mouse, click, key, sleep, MOD, OUT, mode, name, logs }) {
  const wait = async (expr) => {
    for (let i = 0; i < 60; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\nasked: ${await ev(`__asked.map((x) => x.want + ' ' + x.spot.word).join()`)}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `symbols-${name}-${stage}.png`), Buffer.from(data, 'base64'))
  }
  // The page asks; the engine here answers, its rows first. `__hold`: the end waits, as in a big repository.
  await wait('!!window.__handlers')
  if (others) {
    await cdp('Page.navigate', { url: `${await ev('location.href')}&named=1` })
    await wait("location.search.includes('named=1') && !!window.__handlers")
  }
  if (['npm-types', 'npm-reasons', 'npm-tall'].includes(process.argv[6])) {
    await wait('!!window.__replace && !!document.querySelector(".view-line")')
    const sample = JSON.stringify({ ...review, title: '지역별 세율 적용', files: review.files.map((file) => ({
      ...file, hunks: file.hunks.map((hunk) => ({
        ...hunk, lines: hunk.lines.map((line) => ({ ...line, text: line.text
          .replace("import { Mode } from './mode'", "import { z } from 'zod'")
          .replace('const mode = Mode.live', 'const email = z.string()')
          .replace('return { mode, total:', 'return { email, total:') }))
      }))
    })) })
    await ev(`window.__replace(${JSON.stringify(sample)}); true`)
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await ev(`window.__asked = []; window.__npmRequests = 0; __handlers['symbols.server'] = async () => ({state: 'ready', installed: true, version: '1.2.3'}); true`)
    const clickSel = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).click(); true`)
    const settings = async () => {
      await clickSel('[data-anchor="header.settings"]')
      await wait(`!!document.querySelector('[data-anchor="cursorSet.open"]')`)
      await clickSel('[data-anchor="cursorSet.open"]')
      await wait(`document.querySelector('[data-key="npmTypes"]')?.getAttribute('aria-disabled') === 'false'`)
    }
    const row = '[data-key="npmTypes"]'
    await settings()
    await ev(`document.querySelector('${row}').focus(); true`)
    await sleep(200)
    await capture('npm-settings')
    assert.equal(await ev(`document.querySelector('${row}').getAttribute('aria-checked')`), 'false')
    await clickSel(row)
    await wait("document.activeElement?.dataset.key === 'npmTypes.cancel'")
    await capture('npm-consent')
    if (process.argv[6] === 'npm-types') {
      await ev(`window.__saveNpm = orca.storage.set; orca.storage.set = (key, value) => key === 'npmTypes' ? Promise.reject(new Error('fixture save failed')) : __saveNpm(key, value); true`)
      await clickSel('[role="alertdialog"] .btn.primary')
      await wait(`document.querySelector('.cur-set [role="alert"]')?.textContent.includes('설정을 저장하지 못해')`)
      assert.equal(await ev(`document.querySelector('${row}').getAttribute('aria-checked')`), 'false')
      assert.equal(await ev("orca.storage.get('npmTypes').then((value) => value?.on === true)"), false)
      await ev('orca.storage.set = __saveNpm; true')
    }
    await clickSel('[role="alertdialog"] .btn.primary')
    await wait(`document.querySelector('${row}')?.getAttribute('aria-checked') === 'true'`)
    await key('Escape', 'Escape')
    await wait("!document.querySelector('.cur-set')")
    await ev(`
      __handlers['symbols.find'] = async () => ({
        state: 'type', signature: 'const email: any', docs: '이메일 입력 형식이에요.', unsure: true, cause: 'packages',
        npmOffer: (await orca.storage.get('npmTypes'))?.on === true
      });
      __handlers['symbols.npmTypes'] = ({ id }) => {
        window.__npmRequests++;
        for (const listener of __pon['symbols.npmLoading'] ?? []) listener({ id, name: 'zod' });
        return new Promise((done) => { window.__npmFinish = (failed = false, long = false) => done(failed ? null : { state: 'type', signature: 'const email: ZodString', docs: '이메일 입력 형식이에요.' + (long ? '\\n\\n유효한 이메일 주소를 확인해요.'.repeat(18) : '') }) });
      }; true`)
    const namePoint = () => wait(`(() => {
      for (const line of document.querySelectorAll('.view-line')) {
        if (!line.checkVisibility() || !line.innerText.replaceAll('\u00a0', ' ').includes('const email = z.string()')) continue
        const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        for (let part = nodes.nextNode(); part; part = nodes.nextNode()) {
          const offset = part.textContent.indexOf('email');
          if (offset < 0) continue;
          const range = document.createRange();
          range.setStart(part, offset);
          range.setEnd(part, offset + 5);
          const b = range.getBoundingClientRect();
          const x = b.x + b.width / 2, y = b.y + b.height / 2;
          if (b.width && line.contains(document.elementFromPoint(x, y))) return [x, y];
        }
      }
    })()`)
    const at = async () => mouse('mouseMoved', ...await namePoint(), 0, 0)
    const away = () => mouse('mouseMoved', 5, 5, 0, 0)
    const hover = `[...document.querySelectorAll('.monaco-hover:not(.hidden)')].find((e) => e.checkVisibility() && e.innerText.replaceAll('\u00a0',' ').includes('const email'))`
    if (process.argv[6] === 'npm-tall') {
      const signature = 'const email: {\n  id: string; total: number;\n}'
      await ev(`
        __handlers["symbols.find"] = async () => ({
          state: "type", signature: "const email: any", cause: "packages", npmOffer: true
        });
        __handlers["symbols.npmTypes"] = () => new Promise((done) => {
          window.__npmTall = () => done({ state: "type", signature: ${JSON.stringify(signature)}, cause: "npmProject", unsure: true });
        }); true`)
      await at()
      await wait(`!!window.__npmTall && ${hover}?.innerText.includes("const email: any")`)
      await ev('__npmTall(); true')
      await wait(`${hover}?.innerText.includes('total: number;')`)
      // Let Monaco finish fading in before capturing the closing brace and note.
      await sleep(200)
      await capture('npm-tall')
      await wait(`${hover}?.querySelector('[data-code]') && ${hover}?.querySelector('p:has(> .codicon-info)')`)
      const visible = await ev(`(() => {
        const box = ${hover}, view = box.querySelector(".monaco-hover-content");
        const code = view.querySelector("[data-code]"), note = view.querySelector("p:has(> .codicon-info)");
        const bottom = Math.min(view.getBoundingClientRect().bottom, box.getBoundingClientRect().bottom, innerHeight);
        return code.getBoundingClientRect().bottom <= bottom + 1 && note.getBoundingClientRect().bottom <= bottom + 1;
      })()`)
      assert.equal(visible, true, 'The closing brace and the note must both fit inside the hover')
      await away()
      await wait(`!(${hover})`)
      if (mode === 'unified') {
        // On a removed line, a type taller than the box moves it once, to right above the name.
        const tall = `const tax: {\\n${Array.from({ length: 28 }, (_, i) => `  field${i}: string;`).join('\\n')}\\n}`
        await ev(`
          window.__npmTall = undefined;
          __handlers["symbols.find"] = async () => ({ state: "type", signature: "const tax: any", npmOffer: true });
          __handlers["symbols.npmTypes"] = () => new Promise((done) => {
            window.__npmTall = () => done({ state: "type", signature: ${JSON.stringify(tall)}, unsure: true });
          }); true`)
        const [x, y, top] = await wait(`(() => {
          const line = [...document.querySelectorAll('.view-zones .view-line')].find((e) => e.checkVisibility() && e.innerText.replaceAll('\u00a0', ' ').includes('const tax = flatTax'));
          const nodes = line && document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          for (let part = nodes?.nextNode(); part; part = nodes.nextNode()) {
            const offset = part.textContent.indexOf('tax');
            if (offset < 0) continue;
            const range = document.createRange();
            range.setStart(part, offset);
            range.setEnd(part, offset + 3);
            const b = range.getBoundingClientRect();
            return [b.x + b.width / 2, b.y + b.height / 2, b.top];
          }
        })()`)
        const box = `[...document.querySelectorAll('.monaco-hover:not(.hidden)')].find((e) => e.checkVisibility() && e.innerText.replaceAll('\u00a0', ' ').includes('const tax'))`
        await mouse('mouseMoved', x, y, 0, 0)
        await wait(`!!window.__npmTall && !!(${box})`)
        await sleep(200)
        const bottoms = await ev(`new Promise((done) => {
          const seen = [];
          let remaining = 20;
          __npmTall();
          requestAnimationFrame(function frame() {
            const shown = ${box};
            if (shown?.innerText.includes('field0')) seen.push(shown.closest('.monaco-resizable-hover').getBoundingClientRect().bottom);
            --remaining ? requestAnimationFrame(frame) : done(seen);
          });
        })`)
        assert.ok(bottoms.length > 0 && bottoms.every((bottom) => Math.abs(bottom - top) <= 1), `the box left the removed name at ${top}: ${bottoms}`)
        await away()
        await wait(`!(${box})`)
      }
      await ev(`
        __handlers["symbols.find"] = async () => ({
          state: "type", signature: "const email: any", docs: "Email address.\\n\\n".repeat(60), npmOffer: true
        });
        __handlers["symbols.npmTypes"] = () => new Promise((done) => {
          window.__npmScroll = () => done({ state: "type", signature: "const email: string", unsure: true });
        }); true`)
      await at()
      await wait(`!!window.__npmScroll && ${hover}?.innerText.includes("const email: any")`)
      await sleep(200)
      const [x, y] = await ev(`(() => {
        const box = ${hover}.getBoundingClientRect();
        return [box.left + 24, box.top + 56];
      })()`)
      await mouse('mouseMoved', x, y, 0, 0)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 100 })
      await ev('__npmScroll(); true')
      assert.equal(await ev(`${hover}?.innerText.includes("const email: any")`), true)
      await wait(`${hover}?.innerText.includes("const email: string")`)
      await away()
      await wait(`!(${hover})`)
      if (await ev('innerWidth') === 320) {
        const tall = JSON.stringify({ state: 'type', signature: ['const email: {', ...Array.from({ length: 6 }, (_, i) => `  field${i}: string;`), '}'].join('\n'), cause: 'npmProject', unsure: true })
        await ev(`__handlers['symbols.find'] = async () => (${tall}); true`)
        await at()
        await wait(`${hover}?.innerText.includes('field5')`)
        // Rows differ in height by system. Monaco puts a box above with 22 px to spare but chooses that side only from 30 px: between them it used to move twice.
        const y = await ev(`${hover}.closest('.monaco-resizable-hover').getBoundingClientRect().height`) + 36
        await away()
        await wait(`!(${hover})`)
        const [, from] = await namePoint()
        await ev(`
          document.querySelector('.diff').scrollTop += ${from - y};
          __handlers['symbols.find'] = async () => ({ state: 'type', signature: 'const email: any', cause: 'packages', npmOffer: true });
          __handlers['symbols.npmTypes'] = () => new Promise((done) => {
            window.__npmFlip = () => done(${tall});
          }); true`)
        await sleep(250)
        await at()
        await wait(`!!window.__npmFlip && !!(${hover})`)
        const tops = await ev(`new Promise((done) => {
          const tops = [];
          requestAnimationFrame(function frame() {
            tops.push((${hover})?.closest('.monaco-resizable-hover').getBoundingClientRect().top ?? null);
            if (tops.length === 4) __npmFlip();
            tops.length < 20 ? requestAnimationFrame(frame) : done(tops);
          });
        })`)
        assert.ok(tops.every((top) => top !== null), `the box closed: ${tops}`)
        assert.ok(tops[0] < y && tops.at(-1) > y, `the box must move below the name: ${tops}`)
        const moved = tops.findIndex((top) => Math.abs(top - tops[0]) > 1)
        assert.ok(tops.slice(moved).every((top) => Math.abs(top - tops.at(-1)) <= 1), `the box moved twice: ${tops}`)
        await wait(`${hover}?.innerText.includes('field5')`)
      }
      return
    }
    if (process.argv[6] === 'npm-reasons') {
      const locale = process.env.LOC ?? 'ko'
      const catalog = (await import(`../../src/i18n/${locale}.ts`))[locale]
      const reasons = ['npmOwner', 'npmExcluded', 'npmNetwork', 'npmNoTypes', 'npmLimit', 'npmProject', 'npmVersion', 'npmConsent']
      for (const cause of reasons) {
        await ev(`__handlers['symbols.find'] = async () => ({ state: 'type', signature: 'const email: any', docs: '이메일 입력 형식이에요.',
          ...('${cause}' === 'npmOwner' ? {} : { unsure: true, cause: 'packages' }), npmOffer: true }); true`)
        await ev(`__handlers['symbols.npmTypes'] = async () => ({ reason: '${cause}' }); true`)
        await at()
        const text = catalog[`symbols.why.${cause}`]
        const note = catalog['symbols.typeMay'].replace('{why}', text)
        await wait(`${hover}?.innerText.includes(${JSON.stringify(text)})`)
        await capture(cause)
        const geometry = await ev(`(() => {
          const box = ${hover}, bounds = box.getBoundingClientRect();
          const notes = [...box.querySelectorAll('p')].filter((p) => p.textContent === ${JSON.stringify(note)});
          const range = document.createRange();
          if (notes[0]?.lastElementChild) range.selectNodeContents(notes[0].lastElementChild);
          const lines = [...range.getClientRects()].map(({left, right, top, bottom}) => ({left, right, top, bottom}));
          const docs = [...box.querySelectorAll('p')].find((p) => p.textContent === '이메일 입력 형식이에요.');
          const icon = notes[0]?.querySelector('.codicon-info');
          const style = icon && getComputedStyle(icon, '::before');
          const glyph = style && JSON.parse(style.content.split(' / ')[0]);
          const context = document.createElement('canvas').getContext('2d');
          if (style) context.font = style.fontSize + ' ' + style.fontFamily;
          const frame = icon?.getBoundingClientRect(), glyphWidth = parseFloat(style?.width);
          const drawnRight = frame && frame.left + Math.max(0, (frame.width - glyphWidth) / 2) + context.measureText(glyph).actualBoundingBoxRight;
          const probe = document.createElement('span');
          probe.style.color = 'var(--orca-muted-foreground)';
          box.append(probe);
          const expectedColor = getComputedStyle(probe).color;
          probe.remove();
          return {count: notes.length, lines, bounds: bounds.toJSON(), width: innerWidth,
            gap: lines[0]?.left - drawnRight, iconWidth: frame?.width,
            centered: !!frame && !!lines[0] && Math.abs((frame.top + frame.bottom - lines[0].top - lines[0].bottom) / 2) <= 1,
            glyphColor: style?.color, expectedColor,
            textColor: notes[0] && getComputedStyle(notes[0].lastElementChild).color,
            decorative: !!style && style.content.endsWith('/ ""'),
            separate: !!docs && !docs.querySelector('.codicon') && docs.compareDocumentPosition(notes[0]) & Node.DOCUMENT_POSITION_PRECEDING,
            loading: !!box.querySelector('.codicon-loading')};
        })()`)
        const {count, lines, bounds, width, loading, decorative, separate} = geometry
        assert.ok(geometry.iconWidth === 14 && geometry.centered && geometry.gap >= 4 && geometry.glyphColor === geometry.expectedColor, `${locale} ${cause}: ${JSON.stringify(geometry)}`)
        assert.equal(geometry.textColor, geometry.glyphColor)
        if (cause === 'npmProject') console.log('NOTICE PAINT', JSON.stringify({ gap: geometry.gap, glyph: geometry.glyphColor, expected: geometry.expectedColor, text: geometry.textColor }))
        assert.ok(count === 1 && decorative && separate && lines.length > 0 && lines.every((line) => Math.abs(line.left - lines[0].left) <= 1) && !loading && lines.every((line) => line.left >= -1 && line.right <= width + 1 && line.top >= bounds.top - 1), `${locale} ${cause}: ${JSON.stringify(geometry)}`)
        if (lines.at(-1).bottom > bounds.bottom + 1) {
          const x = (bounds.left + bounds.right) / 2, y = (bounds.top + bounds.bottom) / 2
          await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 200 })
          await wait(`(() => {
            const box = ${hover};
            const p = box && [...box.querySelectorAll('p')].find((part) => part.textContent === ${JSON.stringify(note)});
            return p && p.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom + 1;
          })()`)
        }
        await away()
        await wait(`!(${hover})`)
      }
      // Long documentation: what Verdict says stands right under the type, in sight without a scroll, and a later answer leaves the type where it was.
      const may = (cause) => catalog['symbols.typeMay'].replace('{why}', catalog[`symbols.why.${cause}`])
      const layout = () => ev(`(() => {
        const box = ${hover}, view = box.querySelector('.monaco-hover-content'), within = view.getBoundingClientRect();
        const notes = [...box.querySelectorAll('p:has(> .codicon)')];
        return {scrolled: view.scrollTop, long: view.scrollHeight > view.clientHeight, type: box.querySelector('[data-code]').getBoundingClientRect().top,
          seen: notes.every((p) => p.getBoundingClientRect().bottom <= Math.min(within.bottom, innerHeight) + 1),
          order: [...box.querySelectorAll('[data-code], p')].map((e) => e.matches('[data-code]') ? 'type' : notes.includes(e) ? e.textContent : 'docs').filter((x, i, all) => x !== all[i - 1])};
      })()`)
      for (const [engine, typed, long] of [['own', false, true], ['shared', false, true], ['own', true, true], ['shared', false, false], ['shared', true, false]]) {
        const docs = '이메일 입력 형식이에요.' + (long ? '\n\n유효한 이메일 주소를 확인해요.'.repeat(18) : '')
        await ev(`
          __handlers['symbols.find'] = async () => ({ state: 'type', signature: 'const email: any', docs: ${JSON.stringify(docs)},
            packagesDiffer: true, npmOffer: true, ...(${engine === 'own'} ? { unsure: true, cause: 'packages' } : {}) });
          __handlers['symbols.npmTypes'] = ({ id }) => {
            for (const listener of __pon['symbols.npmLoading'] ?? []) listener({ id, name: 'zod' });
            return new Promise((done) => { window.__npmAnswer = () => done(${typed} ? { state: 'type', signature: 'const email: ZodString', unsure: true, cause: 'npmProject', docs: ${JSON.stringify(docs)} } : { reason: 'npmProject' }) });
          }; true`)
        await at()
        await wait(`${hover}?.querySelector('.codicon-loading')`)
        const before = await layout()
        assert.deepEqual(before.order, ['type', catalog['symbols.npm.loading'].replace('{name}', 'zod'), catalog['symbols.packagesDiffer'], 'docs'], `${engine}: while it loads`)
        await ev('__npmAnswer(); true')
        await wait(`${hover} && !${hover}.querySelector('.codicon-loading')`)
        const after = await layout()
        assert.deepEqual(after.order, ['type', may('npmProject'), ...(typed ? [] : [catalog['symbols.packagesDiffer']]), 'docs'], engine)
        for (const x of [before, after]) assert.ok((x.long || !long) && x.seen && x.scrolled === 0, `${engine}: ${JSON.stringify(x)}`)
        assert.ok(Math.abs(after.type - before.type) <= 1, `${engine}: the type moved: ${JSON.stringify({ before, after })}`)
        if (engine === 'own' && !typed) await capture('npm-note-first')
        await away()
        await wait(`!(${hover})`)
      }
      // An answer before any spinner that takes a note away: the smaller box leaves the type where it was too.
      await ev(`
        __handlers['symbols.find'] = async () => ({ state: 'type', signature: 'const email: string', docs: '이메일 입력 형식이에요.', packagesDiffer: true, npmOffer: true });
        __handlers['symbols.npmTypes'] = () => new Promise((done) => { window.__npmQuick = () => done({ state: 'type', signature: 'const email: ZodString', unsure: true, docs: '이메일 입력 형식이에요.' }) }); true`)
      await at()
      await wait(`!!window.__npmQuick && !!${hover}?.querySelector('.codicon-info')`)
      const { type } = await layout()
      await ev('__npmQuick(); true')
      await wait(`${hover}?.innerText.includes('ZodString')`)
      const quick = await layout()
      assert.deepEqual(quick.order, ['type', 'docs'])
      assert.ok(Math.abs(quick.type - type) <= 1, `the type moved by ${quick.type - type}px as the box got smaller`)
      await away()
      await wait(`!(${hover})`)
      // A screen reader hears the same order.
      await ev(`__handlers['symbols.find'] = async () => ({ state: 'type', signature: 'const email: any', docs: '이메일 입력 형식이에요.', unsure: true, cause: 'packages', packagesDiffer: true }); true`)
      await click(...await namePoint())
      await away()
      for (const [k, code] of [['k', 75], ['i', 73]]) for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: MOD })
      await wait(`document.querySelector('.symbols-said').textContent === ${JSON.stringify(['const email: any', may('packages'), catalog['symbols.packagesDiffer'], '이메일 입력 형식이에요.'].join('. '))}`)
      await key('Escape', 'Escape')
      await wait(`!(${hover})`)
      await ev("window.__on['editor.typography.changed'].forEach((f) => f({ cssFontFamily: 'monospace', fontSize: 16, lineHeight: 24, fontLigatures: false, wordWrap: 'off' })); true")
      await sleep(300)
      await at()
      await wait(`${hover}?.querySelector('.codicon-info')`)
      const off = await ev(`(() => {
        const icon = ${hover}.querySelector('.codicon-info'), box = icon.getBoundingClientRect();
        const text = document.createRange(); text.selectNodeContents(icon.nextElementSibling);
        const row = text.getClientRects()[0];
        return (box.top + box.bottom - row.top - row.bottom) / 2;
      })()`)
      assert.ok(Math.abs(off) <= 1, `large text: the icon is ${off}px off its row`)
      console.log('PASS npm type reasons')
      return
    }
    const loading = async () => {
      await at()
      await wait(`${hover}?.querySelector('.codicon-loading') && (window.__npmBox = ${hover}, window.__npmTop = ${hover}.getBoundingClientRect().top, window.__npmTextX = ${hover}.querySelector('.codicon-loading').nextElementSibling.getBoundingClientRect().left, true)`)
      assert.equal(await ev(`getComputedStyle(${hover}.querySelector('.codicon-loading')).animationName`), 'none')
      assert.ok(await ev(`__npmTextX - ${hover}.querySelector('.codicon-loading').getBoundingClientRect().right >= 4`))
      assert.equal(await ev(`${hover}.innerText.includes('이메일 입력 형식이에요.')`), true)
      await ev(`window.__npmColor = getComputedStyle(${hover}.querySelector('.codicon-loading').nextElementSibling).color`)
    }
    const finishWhileSelecting = async (failed) => {
      const [x, y, end] = await ev(`(() => {
        const text = [...${hover}.querySelectorAll('p')].find((p) => p.textContent.includes('이메일 입력')).firstChild;
        const range = document.createRange();
        range.setStart(text, 0); range.setEnd(text, 4);
        const b = range.getBoundingClientRect();
        return [b.left + 1, b.top + b.height / 2, b.right];
      })()`)
      await mouse('mouseMoved', x, y, 0, 0)
      await mouse('mousePressed', x, y, 1, 1)
      await mouse('mouseMoved', end, y, 0, 1)
      const selected = await ev('getSelection()?.toString()')
      assert.ok(selected.includes('이메'), selected)
      await ev(`__npmFinish(${failed}); true`)
      await sleep(120)
      assert.equal(await ev('getSelection()?.toString()'), selected)
      assert.equal(await ev(`!!${hover}?.querySelector('.codicon-loading')`), true)
      await mouse('mouseReleased', end, y, 1, 0)
    }
    await loading()
    await finishWhileSelecting(true)
    await wait(`${hover} && !${hover}.querySelector('.codicon-loading') && ${hover}.innerText.includes('설치되어 있지 않음')`)
    assert.equal(await ev(`Math.abs(${hover}.getBoundingClientRect().top - __npmTop) <= 1`), true)
    assert.equal(await ev(`Math.abs(${hover}.querySelector('.codicon-info').nextElementSibling.getBoundingClientRect().left - __npmTextX) <= 1`), true)
    assert.equal(await ev(`getComputedStyle(${hover}.querySelector('.codicon-info').nextElementSibling).color === __npmColor`), true)
    await capture('npm-failed')
    await away()
    await wait(`!(${hover})`)
    await at()
    await wait('__npmRequests === 2')
    await away()
    await wait(`!(${hover})`)
    await ev('__npmFinish(); true')
    await sleep(250)
    assert.equal(await ev(`!!(${hover})`), false)
    await loading()
    await capture('npm-loading')
    const loadingHeight = await ev(`${hover}.getBoundingClientRect().height`)
    await finishWhileSelecting(false)
    await wait(`${hover}?.innerText.includes('ZodString')`)
    assert.equal(await ev(`${hover} === __npmBox && !${hover}.querySelector('.codicon-loading') && Math.abs(${hover}.getBoundingClientRect().top - __npmTop) <= 1`), true)
    assert.ok(await ev(`${hover}.getBoundingClientRect().height`) < loadingHeight)
    await capture('npm-ready')
    await away()
    await wait(`!(${hover})`)
    await at()
    await wait(`${hover}?.innerText.includes('ZodString')`)
    assert.equal(await ev('__npmRequests'), 3)
    await away()
    await settings()
    await clickSel(row)
    await wait(`document.querySelector('${row}')?.getAttribute('aria-checked') === 'false'`)
    await key('Escape', 'Escape')
    await at()
    await wait(`${hover}?.innerText.includes('any')`)
    await sleep(550)
    assert.equal(await ev('__npmRequests'), 3)
    await capture('npm-off')
    if (await ev('innerWidth') >= 1000) {
      await away()
      await settings()
      await clickSel(row)
      await wait(`document.querySelector('${row}')?.getAttribute('aria-checked') === 'true'`)
      await key('Escape', 'Escape')
      const width = await ev('innerWidth')
      await cdp('Emulation.setDeviceMetricsOverride', { width, height: 470, deviceScaleFactor: 1, mobile: false })
      await loading()
      const [, y] = await namePoint()
      await ev('__npmFinish(false, true); true')
      await wait(`${hover}?.innerText.includes('ZodString')`)
      const bounds = await ev(`(() => { const b = ${hover}.getBoundingClientRect(); return {top:b.top,bottom:b.bottom,first:__npmTop,scroll: ${hover}.querySelector('.monaco-hover-content').scrollHeight > ${hover}.querySelector('.monaco-hover-content').clientHeight} })()`)
      assert.ok(bounds.top >= 0 && bounds.bottom <= y && bounds.top < bounds.first && bounds.scroll, JSON.stringify(bounds))
      await capture('npm-long-low')
      const [sx, sy] = await ev(`(() => { const b = ${hover}.getBoundingClientRect(); return [b.left + 20, b.top + 25] })()`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: sx, y: sy, deltaX: 0, deltaY: 70 })
      await wait(`${hover}.querySelector('.monaco-hover-content').scrollTop > 0`)
    }
    await away()
    await settings()
    if (await ev(`document.querySelector('${row}').getAttribute('aria-checked') === 'true'`)) {
      await clickSel(row)
      await wait(`document.querySelector('${row}').getAttribute('aria-checked') === 'false'`)
    }
    await clickSel(row)
    await wait(`document.querySelector('${row}').getAttribute('aria-checked') === 'true'`)
    await key('Escape', 'Escape')
    await ev(`
      window.__sharedFind = 0; window.__sharedCheck = 0;
      __handlers['symbols.find'] = async () => { __sharedFind++; return { state: 'type', signature: 'const email: string', docs: '', npmOffer: true }; };
      __handlers['symbols.npmTypes'] = async () => { __sharedCheck++; return { confirmed: true }; }; true`)
    await at()
    await wait(`${hover}?.innerText.includes('const email: string') && __sharedCheck === 1`)
    await away()
    await wait(`!(${hover})`)
    await at()
    await wait(`${hover}?.innerText.includes('const email: string')`)
    assert.deepEqual(await ev('[__sharedFind, __sharedCheck]'), [1, 1])
    await ev("orca.settings.set('symbolServerBeta', false)")
    await wait(`!(${hover})`)
    await away()
    await at()
    await wait(`${hover}?.innerText.includes('const email: string')`)
    assert.equal(await ev('__sharedFind'), 2)
    return console.log('PASS npm types beta')
  }
  if (['server-beta', 'server-copy'].includes(process.argv[6])) {
    await ev(`window.__asked = []; window.__serverState = { state: 'off' }; window.__actions = []; window.__handlers['symbols.server'] = async ({action, agreement}) => {
      if (action !== 'status' && action !== 'open') __actions.push(action)
      if (action === 'accept') window.__agreed = agreement
      if (action === 'update') __serverState = { state: 'download', version: '1.3.0', size: 15728640, received: 5242880, enabled: true, update: true }
      if (action === 'cancel-update') __serverState = { state: 'ready', version: '1.2.3', installed: false, enabled: true, update: true }
      if (action === 'enable') __serverState = { state: 'confirm', version: '1.2.3', size: 15728640, sha256: 'a'.repeat(64) }
      if (action === 'cancel') __serverState = { state: 'off' }
      return __serverState
    }; true`)
    await ev("document.querySelector('[data-anchor=\"header.settings\"]').click(), true")
    await wait("!!document.querySelector('[data-anchor=\"cursorSet.open\"]')")
    await ev("document.querySelector('[data-anchor=\"cursorSet.open\"]').click(), true")
    const row = '[data-key="symbolServerBeta"]'
    const packageRow = '[data-key="symbolPackageBeta"]'
    const selectServer = async () => {
      await ev(`document.querySelector('${row}').parentElement.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))`)
      await wait(`document.querySelector('${row}')?.dataset.previewSetting === 'true'`)
    }
    await wait(`!!document.querySelector('${row}')`)
    assert.equal(await ev(`!!document.querySelector('${packageRow}')`), false)
    await sleep(350)
    await selectServer()
    await capture('server-off')
    if (process.argv[6] === 'server-copy') {
      const about = await ev("document.querySelector('#cur-about-serverBeta').textContent")
      await ev(`document.querySelector('${row}').click()`)
      await wait("document.activeElement?.dataset.key === 'symbolServerBeta.cancel'")
      assert.equal(await ev("document.querySelector('#cur-about-serverBeta').textContent"), about)
      assert.equal(await ev(`(() => {
        const paragraph = document.querySelector('#cur-about-serverBeta').getBoundingClientRect()
        const download = document.querySelector('#cur-server-download').getBoundingClientRect()
        const actions = document.querySelector('[role="alertdialog"] .gh-actions').getBoundingClientRect()
        const pane = document.querySelector('.cur-show').getBoundingClientRect()
        return paragraph.bottom < download.top && download.bottom < actions.top && actions.bottom <= pane.bottom
      })()`), true)
      await capture('server-confirmation')
      return
    }
    for (const [shot, state, text] of [
      ['checking', { state: 'checking' }, '서버를 확인하고'],
      ['confirmation', { state: 'confirm', version: '1.2.3', size: 15728640, sha256: 'a'.repeat(64) }, '15 MiB'],
      ['installed-confirmation', { state: 'confirm-local', version: '1.2.3', installed: true }, 'shared-tsserver 1.2.3'],
      ['progress', { state: 'download', version: '1.2.3', size: 15728640, received: 5242880 }, '33%'],
      ['downloaded', { state: 'ready', version: '1.2.3', installed: false }, '1.2.3 버전'],
      ['update', { state: 'ready', version: '1.2.3', installed: false, enabled: true, update: true }, '업데이트'],
      ['failed-update', { state: 'failed', reason: 'download', enabled: true, update: true }, '다운로드하지 못했어요'],
      ['installed', { state: 'ready', version: '1.2.3', installed: true }, '직접 설치한 1.2.3 버전 사용 중'],
      ['failed-download', { state: 'failed', reason: 'download' }, '다운로드하지 못했어요'],
      ['failed-start', { state: 'failed', reason: 'start', enabled: true }, '시작하지 못했어요'],
      ['incompatible', { state: 'incompatible', enabled: true }, '직접 설치한 shared-tsserver가 실행되지 않거나'],
      ['unusable-confirmation', { state: 'confirm', version: '1.2.3', size: 15728640, sha256: 'a'.repeat(64), unusable: true }, '직접 설치한 shared-tsserver가 실행되지 않거나'],
      ['unusable-downloaded', { state: 'ready', version: '1.2.3', installed: false, enabled: true, unusable: true }, '1.2.3 버전'],
      ['unavailable', { state: 'unavailable' }, '사용처와 정의']
    ]) {
      await ev(`document.querySelector('[data-key="cursor-set.close"]').click(), true`)
      await ev(`window.__serverState = ${JSON.stringify(state)}, document.querySelector('[data-anchor="header.settings"]').click(), true`)
      await wait("!!document.querySelector('[data-anchor=\"cursorSet.open\"]')")
      await ev(`document.querySelector('[data-anchor="cursorSet.open"]').click(), true`)
      await wait(`document.querySelector('.cur-set')?.innerText.includes(${JSON.stringify(text)})`)
      if (shot === 'unavailable') await wait(`!document.querySelector('${row}')`)
      else await selectServer()
      assert.equal(await ev(`!!document.querySelector('${packageRow}')`), state.state === 'ready' || !!state.enabled)
      if (shot === 'confirmation') {
        assert.equal(await ev(`document.querySelectorAll('.cur-show .cur-about > div:not([hidden])').length`), 1)
        assert.equal(await ev(`document.querySelector('[role="alertdialog"] button:last-child').matches('.btn.primary')`), true)
        assert.equal(await ev(`document.querySelector('#cur-about-serverBeta').nextElementSibling.matches('[role="alertdialog"]')`), true)
        assert.equal(await ev(`document.querySelector('[role="alertdialog"]').innerText.includes('a'.repeat(64))`), false)
        await ev(`document.querySelector('[role="alertdialog"] button:last-child').click()`)
        await wait(`window.__agreed?.version === '1.2.3' && window.__agreed?.sha256 === 'a'.repeat(64)`)
      } else if (shot === 'installed-confirmation') {
        await wait("document.activeElement?.dataset.key === 'symbolServerBeta.cancel'")
        await ev("window.__agreed = undefined, document.querySelector('[role=alertdialog] button.btn.primary').click()")
        await wait("window.__agreed?.version === '1.2.3' && window.__agreed?.sha256 === ''")
      } else if (shot === 'incompatible') {
        await sleep(200)
        await capture('server-incompatible')
        await ev(`document.querySelector('.cur-server > .btn').click()`)
        await wait(`document.querySelector('[role="alertdialog"] #cur-server-download')?.innerText.includes('15 MiB')`)
        await ev("document.querySelector('[data-key=\"symbolServerBeta.cancel\"]').click()")
        continue
      } else if (shot === 'unusable-confirmation') {
        assert.equal(await ev(`(() => {
          const [why, download, actions] = ['#cur-server-unusable', '#cur-server-download', '.gh-actions'].map((x) => document.querySelector('[role="alertdialog"] ' + x).getBoundingClientRect())
          return why.height > 0 && why.bottom < download.top && download.bottom < actions.top && actions.bottom <= innerHeight
        })()`), true)
      } else if (shot === 'unusable-downloaded') {
        assert.match(await ev("document.querySelector('.cur-show').innerText"), /직접 설치한 shared-tsserver가 실행되지 않거나/)
      } else if (shot === 'update' || shot === 'failed-update') {
        const line = "document.querySelector('#cur-server-status').textContent"
        const beside = `document.querySelector('.cur-server > .btn')`
        assert.equal(await ev(`${beside}.textContent`), shot === 'update' ? '업데이트' : '다시 시도')
        assert.equal(await ev(`document.querySelector('${row}').getAttribute('aria-checked')`), 'true')
        await sleep(200)
        await capture('server-' + shot)
        await ev(`__actions.length = 0, ${beside}.click()`)
        await wait(`${line}.includes('33%') && ${beside}.textContent === '취소'`)
        assert.equal(await ev(`document.querySelector('${row}').getAttribute('aria-checked')`), 'true', 'the server stays on while its update downloads')
        await sleep(200)
        await capture('server-' + shot + '-progress')
        if (shot === 'update') {
          await ev(`${beside}.click()`)
          await wait(`${line} === '1.2.3 버전' && ${beside}.textContent === '업데이트'`)
          assert.deepEqual(await ev('__actions'), ['update', 'cancel-update'])
          continue
        }
        await ev("window.__serverState = { state: 'ready', version: '1.3.0', installed: false, enabled: true }, true")
        await wait(`${line} === '1.3.0 버전' && !${beside}`)
        assert.deepEqual(await ev('__actions'), ['update'])
        await sleep(200)
        await capture('server-updated')
        continue
      } else if (shot === 'downloaded') {
        assert.equal(await ev("document.querySelector('.cur-server > .btn')"), null)
        await ev("orca.settings.set('symbolPackageBeta', true)")
        await wait(`document.querySelector('${packageRow}')?.getAttribute('aria-checked') === 'true'`)
      } else if (shot === 'failed-start') {
        assert.equal(await ev(`document.querySelector('${packageRow}')?.getAttribute('aria-checked')`), 'true')
      }
      await sleep(200)
      await capture('server-' + shot)
      if (shot === 'confirmation') {
        await wait("document.activeElement?.dataset.key === 'symbolServerBeta.cancel'")
        await key('Escape', 'Escape')
        await wait(`!document.querySelector('[role="alertdialog"]') && !!document.querySelector('${row}')`)
      }
    }
    return
  }
  const linkLeft = process.argv[6] === 'link-left'
  await ev(`(() => {
    const files = ${JSON.stringify({ a: process.argv[6] === 'package-beta' ? { ...head,
      'src/checkout.ts': head['src/checkout.ts'].replace("from './coupon'", "from 'fixture-coupon'") } : head, b: base })}
    window.__asked = []
    window.__answers = []
    window.__handlers['file.read'] = async ({ ref, path }) => ({ text: files[ref[0]][path] })
    window.__handlers['symbols.find'] = (input) => new Promise((done) => {
      // The separate type hover can cover the next name while this scene holds a definition reply.
      if (${linkLeft} && input.want === 'type') return done({ state: 'unknown' })
      __asked.push(input)
      const engine = Promise.withResolvers()
      window.__trace?.outside?.(engine.promise)
      __answers[__asked.length - 1] = async ({ answer, rows }) => {
        engine.resolve()
        if (window.__hold) await new Promise((go) => { window.__go = go })
        const send = () => { for (const batch of rows) for (const tell of __pon['symbols.live']) tell({ id: input.id, ...batch }) }
        if (window.__late) return done(answer), setTimeout(send, 100)
        send()
        if (window.__holdEnd) await new Promise((go) => { window.__go = go })
        done(answer)
      }
    })
  })()`)
  const beta = process.argv[6] === 'package-beta'
  const sharedScene = process.argv[6] === 'shared-worker'
  const workerLog = []
  const config = { 'tsconfig.json': JSON.stringify({ include: ['src/**/*.ts'] }) }
  const worker = sharedScene ? (await import('./symbol-worker.mjs')).symbolWorker({ ...base, ...config }, { ...head, ...config }, (message) => workerLog.push(message), beta, () => ev(`orca.settings.get('symbolPackageBeta')`)) : undefined
  if (worker) await ev(`__handlers['symbols.close'] = async () => { window.__symbolsClosed = true }`)
  let answered = 0
  let started = false
  const engine = { a: finder(head), b: finder(base) }
  const hovers = { a: finder(head, true), b: finder(base, true) } // a process of its own in the worker
  const serve = (async () => {
    for (;;) {
      const input = await ev(`__asked[${answered}]`)
      if (!input) { await pause(30); continue } // not the scene's wait, which moves the clock of a record (TRACE)
      const n = answered++
      if (worker) {
        const from = input.where.ref[0]
        const begin = performance.now()
        const answer = await worker.find({ ...input, where: { ...input.where, ref: from === 'a' ? worker.after : from === 'b' ? worker.before : worker.before + '...' + worker.after } })
        console.log(`worker ${input.want} ${input.spot.word} ${Math.round(performance.now() - begin)} ms`)
        await ev(`__answers[${n}](${JSON.stringify(answer)}), true`)
        continue
      }
      const f = engine[input.where.ref[0]]
      const rows = []
      const typed = input.want === 'type'
      started ||= !input.loaded && !typed
      let answer = typed ? await hovers[input.where.ref[0]].type(input.spot) : !started ? { state: 'gone' } : input.want === 'definition' ? await f.definition(input.spot) : await take(f.usages(input.spot, input.where.files), (x) => rows.push(x))
      if (beta && typed && await ev("orca.settings.get('symbolPackageBeta')") && await ev("orca.settings.get('symbolServerBeta')")) {
        const name = input.spot.word
        answer = { state: 'type', signature: name + ': number', docs: '',
          packagesDiffer: name === 'taxFor' ? true : { name: 'fixture-coupon', installed: '1.0.0', expected: '2.0.0' } }
      }
      if (beta && !typed && answer.state === 'found') Object.assign(answer, { packagesDiffer: true, more: input.want === 'usages' })
      if (rows.length) answer.sent = rows.flatMap((x) => x.rows).length
      await ev(`__answers[${n}](${JSON.stringify({ answer, rows })}), true`)
    }
  })()
  void serve.catch((e) => logs.push(`engine: ${e.stack}`))
  /** The middle of \`word\` in the first line on screen that holds \`text\`. */
  const place = (text, word) => wait(`(() => {
    for (const line of document.querySelectorAll('.view-line')) {
      if (!line.checkVisibility() || !line.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})) continue
      const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
        const i = n.textContent.replaceAll('\\u00a0', ' ').indexOf(${JSON.stringify(word)})
        if (i < 0) continue
        const r = document.createRange()
        r.setStart(n, i); r.setEnd(n, i + ${word.length})
        const b = r.getBoundingClientRect()
        const x = b.x + b.width / 2, y = b.y + b.height / 2
        // Unified view keeps the old side's own lines under the ones it shows.
        if (b.width && line.contains(document.elementFromPoint(x, y))) return [x, y]
      }
    }
  })()`)
  /** Where it is once the page has stopped moving: a peek that closes gives its room back some frames later. */
  const at = async (text, word) => {
    for (let last, same = 0; ;) {
      const now = await place(text, word)
      same = String(now) === String(last) ? same + 1 : 0
      if (same === 3) return now
      last = now
      await sleep(40)
    }
  }
  const press = (type, [x, y], modifiers = 0, buttons = type === 'mousePressed' ? 1 : 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1, modifiers })
  const follow = async (point) => { await press('mouseMoved', point, MOD); await press('mousePressed', point, MOD); await press('mouseReleased', point, MOD) }
  /** What the page asked for by itself; a pointer resting on a name asks only what is loaded. */
  const searches = () => ev(`__asked.filter((x) => !x.loaded && x.want !== 'type').length`)
  const reader = (path) => wait(`document.querySelector('.walk:not([hidden]) .trail .where')?.textContent.startsWith(${JSON.stringify(path)}) && !!document.querySelector('.walk-host .walk-line')`)
  const inDiff = () => wait(`document.querySelector('.walk')?.hidden && !document.querySelector('.diff').hidden`)
  /** The name the keyboard is on. */
  const caret = () => ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const e = editor.getEditors().find((x) => x.hasTextFocus())
    const p = e?.getPosition()
    return p ? e.getModel().getWordAtPosition(p)?.word : undefined
  })()`)
  const onName = async (word) => { for (let i = 0; i < 60; i++) { if (await caret() === word) return; await sleep(50) } assert.fail(`the keyboard is on ${await caret()}, not ${word}`) }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (await ev('innerWidth < 600')) {
    const list = `document.querySelector('header .icon-btn[aria-expanded]')`
    // Pressed once: in the wait itself, each look would be a step of its own in a record (TRACE), as many as the page is slow.
    await wait(`!!${list}`)
    if (await ev(`${list}.ariaExpanded === 'true'`)) await ev(`${list}.click()`)
    await wait(`${list}?.ariaExpanded === 'false'`)
  }
  await at(...(others ? ['console.log(', 'log'] : ['taxFor(cart.region)', 'taxFor']))
  await sleep(500)

  const peek = '.peekview-widget'
  const title = `document.querySelector('${peek} .peekview-title')?.innerText.replace(/\\s+/g, ' ')`
  const chosen = `document.querySelector('${peek} .monaco-list-row.selected')?.innerText.replaceAll('\\u00a0', ' ').trim()`
  const files = `[...document.querySelectorAll('${peek} .reference-file')].map((x) => ['.label-name', '.label-description', '.count'].map((c) => x.querySelector(c)?.textContent).join(' '))`
  const closed = () => wait(`!document.querySelector('${peek}')`)
  const back = () => (process.platform === 'darwin' ? key('-', 'Minus', 2) : key('ArrowLeft', 'ArrowLeft', 1))
  const forward = () => (process.platform === 'darwin' ? key('_', 'Minus', 10) : key('ArrowRight', 'ArrowRight', 1))
  // Pressed as the browser does, so what has the focus takes it.
  const real = async (name, windowsVirtualKeyCode, text) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode, ...(text && type === 'keyDown' ? { text } : {}) }) }
  const enter = () => real('Enter', 13, '\r')
  const down = () => real('ArrowDown', 40)
  const linked = `document.querySelector('.goto-definition-link')?.textContent`

  // The link goes with its key, wherever the keyboard, the pointer and the answer are by then; the pointer moves in none of these.
  if (linkLeft) {
    const mod = (type) => cdp('Input.dispatchKeyEvent', { type, modifiers: type === 'keyUp' ? 0 : MOD, ...(MOD === 4 ? { key: 'Meta', code: 'MetaLeft', windowsVirtualKeyCode: 91 } : { key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17 }) })
    const hold = async (point) => { await press('mouseMoved', await point()); await mod('rawKeyDown'); await press('mouseMoved', await point(), MOD) }
    const link = `[...document.querySelectorAll('.goto-definition-link')].find((x) => x.checkVisibility())?.textContent`
    const lateBox = `[...document.querySelectorAll('.monaco-hover')].find(e => e.checkVisibility() && !e.classList.contains('hidden'))`
    const definition = `${lateBox}?.innerText.includes('return rateOf(region)')`
    const left = {}
    const look = async (what) => { await sleep(400); left[what] = await ev(`${link} ?? (${definition} ? 'taxFor preview' : null)`) }
    const clear = async (point) => { await press('mouseMoved', [5, 5]); await press('mouseMoved', await point()); await wait(`!${link}`) }
    const tax = () => place('taxFor(cart.region)', 'taxFor')
    const old = () => place('flatTax(cart.total)', 'flatTax')
    await follow(await tax())
    await reader('src/billing/tax.ts:65')

    // Released while the text of the definition's file is still being read for the preview.
    const rate = () => place('return rateOf(region)', 'rateOf')
    await ev(`{ const read = __handlers['file.read']; __handlers['file.read'] = async (x) => { await new Promise((go) => { window.__read = go }); __handlers['file.read'] = read; return read(x) } }`)
    await hold(rate)
    await wait('!!window.__read')
    await mod('keyUp')
    await ev('__read()')
    await look('text read late')
    await clear(rate)
    await back()
    await inDiff()
    await clear(tax)

    // Released before the answer.
    await ev('window.__hold = true')
    await hold(tax)
    await wait('!!window.__go')
    await mod('keyUp')
    await ev('window.__hold = false, __go()')
    await look('answered late')
    await clear(tax)

    // Released in the other file, which the keyboard leaves again. The pointer moved once more before that file was there.
    await hold(tax)
    await wait(`${link} === 'taxFor'`)
    const [x, y] = await tax()
    await press('mousePressed', [x, y], MOD)
    await press('mouseReleased', [x, y], MOD)
    await press('mouseMoved', [x + 1, y], MOD)
    await reader('src/billing/tax.ts:65')
    await onName('taxFor')
    await mod('keyUp')
    await back()
    await inDiff()
    await onName('taxFor')
    await look('released in the other file')
    await capture('link-left')
    await clear(tax)

    // Let the hover finish before letting the definition add its decoration.
    for (const kind of ['type', 'definition', 'inside', 'npm-loading', 'npm-ready', 'comment']) {
      const type = kind !== 'definition'
      const npm = kind.startsWith('npm-')
      await press('mouseMoved', [5, 5])
      if (kind === 'comment') {
        await ev(`{
          window.__beforeFinding = __text
          const review = JSON.parse(__text)
          review.findings = [{ id: 'late-preview', file: 'src/checkout.ts', line: 9, severity: 'major', title: 'Check', message: 'Check it.', thread: [] }]
          __replace(JSON.stringify(review))
          document.activeElement?.blur()
        }`)
        await wait(`document.body.innerText.includes('Check it.')`)
        await key('j', 'KeyJ')
        await key('c', 'KeyC')
        await wait(`[...document.querySelectorAll('.compose.in-card textarea')].some(e => e.checkVisibility())`)
      }
      await ev(`(async () => {
        const { editor } = await import('/vendor/monaco/monaco.js')
        const code = editor.getEditors().find(e => e.getDomNode()?.closest('.editor.modified') &&
          e.getModel()?.getValue().includes('taxFor(cart.region)'))
        window.__hoverSettled = () => {
          const op = code.getContribution('editor.contrib.contentHover')._getOrCreateContentWidget()._hoverOperation
          return op._state === 0 && !!op.options
        }
        const find = __handlers['symbols.find']
        window.__lateDefinition = null
        window.__typeAnswered = false
        window.__npmLate = null
        const npmTypes = __handlers['symbols.npmTypes']
        if (${npm}) __handlers['symbols.npmTypes'] = ({ id }) => new Promise(done => {
          window.__npmLoading = () => { for (const tell of __pon['symbols.npmLoading'] ?? []) tell({ id, name: 'zod' }) }
          window.__npmLate = () => {
            __handlers['symbols.npmTypes'] = npmTypes
            done({ state: 'type', signature: 'const fixtureImproved: ZodString', unsure: true })
          }
        })
        __handlers['symbols.find'] = async (input) => {
          if (input.want === 'type') {
            window.__typeAnswered = true
            return ${type} ? {state: 'type', signature: 'const fixtureType: number', unsure: true,
              ...(${npm} ? {cause: 'packages', npmOffer: true} : {})} : {state: 'unknown'}
          }
          const reply = await find(input)
          if (input.spot.word === 'taxFor' && input.loaded) await new Promise(done => {
            window.__lateDefinition = () => { __handlers['symbols.find'] = find; done() }
          })
          return reply
        }
      })()`)
      await hold(tax)
      await wait(`!!__lateDefinition && __typeAnswered && __hoverSettled() && (${type} ? ${lateBox}?.innerText.includes('fixtureType') : !(${lateBox}))`)
      const loading = `${lateBox}?.querySelector('.codicon-loading')`
      const improved = `${lateBox}?.innerText.includes('fixtureImproved: ZodString')`
      if (npm) {
        await wait('!!__npmLate')
        await ev('__npmLoading()')
        await wait(loading)
        if (kind === 'npm-ready') {
          await ev('__npmLate()')
          await wait(improved)
        }
      }
      const [, nameY] = await tax()
      if (kind === 'inside') {
        const inType = await ev(`(() => { const r = ${lateBox}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
        await press('mouseMoved', inType, MOD)
      }
      await ev(`{
        const box = ${lateBox}
        window.__geometry = () => {
          const box = ${lateBox}, r = box?.getBoundingClientRect()
          return r && [r.x, r.y, r.width, r.height]
        }
        window.__before = __geometry()
        window.__hid = false
        window.__watch = box && new MutationObserver(() => {
          if (box !== (${lateBox})) window.__hid = true
        })
        __watch?.observe(box, { attributes: true, attributeFilter: ['class', 'style'] })
        __lateDefinition()
      }`)
      await wait(`${link} === 'taxFor'`)
      if (kind === 'inside') assert.ok(!await ev(definition), 'the definition does not appear after moving into the type hover')
      else await wait(definition)
      if (kind === 'npm-loading') {
        assert.ok(await ev(loading), 'the npm lookup stays visible when the definition arrives')
        await ev('__npmLate()')
      }
      if (npm) await wait(`${definition} && ${improved}`)
      if (kind === 'comment') assert.ok(await ev(`!!document.querySelector('.compose.in-card textarea')`), 'the finding comment stays open')
      if (kind === 'type') {
        assert.equal(await ev('__hid'), false, 'the open type hover stays visible')
        assert.match(await ev(`${lateBox}.innerText`), /fixtureType/)
        const [before, after] = await ev('[__before, __geometry()]')
        const edge = ([, y, , height]) => before[1] < nameY ? y + height : y
        assert.ok(Math.abs(edge(before) - edge(after)) <= 1, 'the hover grows from the same edge beside the name')
        console.log('LATE HOVER GEOMETRY', [before, after])
      }
      if (kind !== 'inside') await capture(`late-${kind}`)
      await ev('__watch?.disconnect()')
      await mod('keyUp')
      await clear(tax)
      if (kind === 'comment') {
        await key('Escape', 'Escape')
        await ev('__replace(__beforeFinding)')
        await wait(`!document.querySelector('.compose.in-card textarea')`)
      }
    }

    // The window left with the key held, as to Orca around this frame: its release is never heard here.
    await hold(tax)
    await wait(`${link} === 'taxFor'`)
    await capture('link-held')
    await ev(`{ const other = document.body.appendChild(document.createElement('iframe')); window.__other = other
      addEventListener('blur', (e) => e.target === window && (window.__left = e.isTrusted)); other.contentWindow.focus() }`)
    await wait(`window.__left && document.activeElement === __other`)
    await mod('keyUp')
    await look('window left')
    await clear(tax)

    // The keyboard stays there, so this frame hears neither the key nor a loss of focus: what the pointer does next tells.
    const held = async () => { await hold(tax); await wait(`${link} === 'taxFor'`) }
    if (mode === 'split' && await ev('innerWidth >= 600')) {
      await held()
      await press('mouseMoved', await old(), MOD)
      const marks = `[...document.querySelectorAll('.goto-definition-link')].filter(x => x.checkVisibility()).map(x => x.textContent)`
      await wait(`${marks}.includes('flatTax')`)
      assert.deepEqual(await ev(marks), ['flatTax'], 'only the destination editor keeps a link')
      // Where Split is narrow, its preview reaches over the other side, at least over its line numbers (the line of the definition makes it wider, if that came before the type): the link stays there, and goes once the pointer is on the code beside the preview.
      if (await ev('innerWidth <= 900')) {
        const previewPoints = `(() => {
          const r = [...document.querySelectorAll('.monaco-hover')].find((x) => x.checkVisibility() && x.innerText.includes('flatTax'))?.getBoundingClientRect()
          const code = [...document.querySelectorAll('.editor.modified .view-lines')].find((x) => x.closest('.file')?.getAttribute('aria-label') === 'src/checkout.ts')?.getBoundingClientRect()
          if (!r || !code || r.right < document.querySelector('.file[aria-label="src/checkout.ts"] .editor.modified').getBoundingClientRect().left + 20) return
          const x = r.right - 10, onCode = Math.max(x, code.left + 20), on = (x, y, where) => document.elementFromPoint(x, y)?.closest(where)
          const y = [r.bottom + 8, r.top - 8].find((y) => on(onCode, y, '.editor.modified .view-lines'))
          return y && on(x, r.top + r.height / 2, '.monaco-hover') && [[x, r.top + r.height / 2], [onCode, y]]
        })()`
        const [over] = await wait(previewPoints)
        await press('mouseMoved', over, MOD)
        await sleep(400)
        assert.deepEqual(await ev(marks), ['flatTax'], 'the link stays while the pointer is on its preview over the other side')
        const [, beside] = await wait(previewPoints)
        await press('mouseMoved', beside, MOD)
        await sleep(400)
        assert.ok(!(await ev(marks)).includes('flatTax'), 'from the preview to the other side')
      }
      await mod('keyUp')
      await clear(tax)
    }
    if (mode === 'unified') {
      await ev(`window.__go = null; window.__hold = true`)
      await hold(tax)
      await wait('!!window.__go')
      await press('mouseMoved', await old(), MOD)
      const visible = `[...document.querySelectorAll('.goto-definition-link')].filter(e => e.checkVisibility()).map(e => e.textContent)`
      const removed = `[...CSS.highlights.get('symbol-link')].map(r => r.toString())`
      await wait(`${removed}.includes('flatTax')`)
      await ev('window.__hold = false; __go()')
      await sleep(400)
      assert.deepEqual(await ev(`[${visible}, ${removed}]`), [[], ['flatTax']], 'a late Monaco link cannot join the removed-line link')
      await mod('keyUp')
      await clear(tax)
    }
    await ev(`window.__keys = 0, addEventListener('keyup', () => __keys++, true)`)
    await held()
    await mod('keyUp')
    const [keyUpX, keyUpY] = await tax()
    await press('mouseMoved', [keyUpX + 1, keyUpY])
    await look('moved on the name without the key')
    await clear(tax)
    await held()
    await mod('keyUp')
    await press('mouseMoved', [5, 5])
    await look('moved off the code without the key')
    await clear(tax)
    await held()
    await press('mouseMoved', [5, 5], MOD)
    await look('moved off the code with the key')
    await clear(tax)
    // Monaco draws the name anew under the pointer, and Chrome may then send no pointerout for it: kept from the page here.
    const leaveTo = async (point) => {
      await ev(`{
        window.__gone = false
        const stop = new AbortController()
        const there = (e) => e.isTrusted && e.clientX === ${point[0]} && e.clientY === ${point[1]}
        addEventListener('pointerout', (e) => { if (there(e)) e.stopImmediatePropagation() }, { capture: true, signal: stop.signal })
        for (const type of ['pointerleave', 'pointermove']) document.documentElement.addEventListener(type, (e) => {
          if (there(e)) { window.__gone = true; stop.abort() }
        }, { signal: stop.signal })
      }`)
      await press('mouseMoved', point, MOD)
      await wait('window.__gone')
    }
    for (const point of [[5, 5], [-5, -5]]) {
      await held()
      await leaveTo(point)
      await wait(`!${link}`)
      await clear(tax)
    }
    await ev(`{
      const request = orca.plugin.request
      orca.plugin.request = (name, input, options) => {
        if (name === 'symbols.find' && input.loaded && input.want === 'definition') window.__linkSignal = options.signal
        return request(name, input, options)
      }
    }`)
    await ev('window.__go = null; window.__hold = true')
    await hold(tax)
    await wait('!!window.__go && !!window.__linkSignal')
    await leaveTo([-5, -5])
    assert.equal(await ev('__linkSignal.aborted'), true, 'leaving the frame cancels the pending lookup')
    await ev('window.__hold = false; __go()')
    await look('answered after the pointer left the frame')
    await clear(tax)
    await ev('window.__go = null, window.__hold = true')
    await hold(tax)
    await wait('!!window.__go')
    await press('mouseMoved', [5, 5], MOD)
    await ev('window.__hold = false, __go()')
    await look('answered after the pointer left')
    await clear(tax)
    // The preview is part of the link: the pointer may go there.
    await held()
    const preview = await wait(`(() => {
      const box = ${lateBox}, r = box?.getBoundingClientRect()
      if (!r || !box.innerText.includes('return rateOf(region)')) return
      const x = r.x + r.width / 2, y = r.y + r.height / 2
      if (box.contains(document.elementFromPoint(x, y))) return [x, y]
    })()`)
    await press('mouseMoved', preview, MOD)
    await sleep(400)
    assert.equal(await ev(link), 'taxFor', 'the link stays while the pointer is on its preview')
    await press('mouseMoved', [5, 5], MOD)
    await look('left the preview')
    await mod('keyUp')
    assert.equal(await ev('__keys'), 0, 'this frame heard no key go up')
    await ev('window.focus(), __other.remove()')
    assert.deepEqual(Object.entries(left).filter(([, name]) => name), [], 'no name stays a link')

    // And the same name is one again.
    await hold(tax)
    await wait(`${link} === 'taxFor'`)
    await mod('keyUp')
    await wait(`!${link}`)
    // A file can leave the review while its link lookup is still waiting.
    await ev('window.__go = null; window.__hold = true; window.__linkSignal = null')
    await hold(tax)
    await wait('!!window.__go && !!window.__linkSignal')
    await ev(`{
      const review = JSON.parse(window.__text)
      review.files = review.files.filter((file) => file.path !== 'src/checkout.ts')
      window.__replace(JSON.stringify(review))
    }`)
    await wait(`!document.querySelector('.file[aria-label="src/checkout.ts"]')`)
    const canceled = await ev('__linkSignal.aborted')
    await ev('window.__hold = false; __go()')
    await mod('keyUp')
    assert.equal(canceled, true, 'closing the editor cancels its lookup even before the key is released')
    assert.deepEqual(logs.filter((line) => !line.startsWith('[debug] ')), [])
    return console.log(`PASS link-left ${name}`)
  }

  if (beta) {
    assert.equal(await ev("orca.settings.get('cursorLevel')"), 'off')
    await ev("orca.settings.set('symbolServerBeta', true)")
    await ev("window.__handlers['symbols.server'] = async () => ({ state: 'ready', installed: true, version: '1.2.3' }), true")
    await ev(`document.querySelector('[data-anchor="header.settings"]').click(), true`)
    await wait(`!!document.querySelector('[data-anchor="cursorSet.open"]')`)
    await ev(`document.querySelector('[data-anchor="cursorSet.open"]').click(), true`)
    const toggle = 'button[data-key="symbolPackageBeta"]'
    await wait(`document.querySelector('${toggle}')?.getAttribute('aria-checked') === 'false'`)
    await ev(`document.querySelector('${toggle}').focus(), true`)
    await wait(`!document.querySelector('#cur-about-packageBeta').parentElement.hidden`)
    await sleep(350)
    await capture('beta-settings')
    await ev(`document.querySelector('${toggle}').click(), true`)
    await wait("orca.settings.get('symbolPackageBeta')")
    await key('Escape', 'Escape')
    await sleep(250)
    const tax = await at('taxFor(cart.region)', 'taxFor')
    await press('mouseMoved', tax)
    await wait(`document.querySelector('.monaco-hover:not(.hidden)')?.innerText.includes('설치된 패키지가 이 PR과 달라')`)
    await sleep(350)
    await capture('beta-general')
    await press('mouseMoved', [5, 5])
    const packageText = 'fixture-coupon 설치 버전은 1.0.0, 이 PR의 버전은 2.0.0예요.'
    const coupon = await at('coupon.apply(cart.total)', 'coupon')
    await press('mouseMoved', coupon)
    await wait(`document.querySelector('.monaco-hover:not(.hidden)')?.innerText.includes(${JSON.stringify(packageText)})`)
    const method = await at('coupon.apply(cart.total)', 'apply')
    await press('mouseMoved', method)
    await wait(`document.querySelector('.monaco-hover:not(.hidden)')?.innerText.includes(${JSON.stringify(packageText)})`)
    await sleep(350)
    await capture('beta-package')
    await ev("orca.settings.set('symbolServerBeta', false)")
    await wait(`!document.querySelector('.monaco-hover:not(.hidden)')?.innerText.includes('fixture-coupon')`)
    await press('mouseMoved', [5, 5])
    await press('mouseMoved', await place('coupon.apply(cart.total)', 'apply'))
    await wait(`!!document.querySelector('.monaco-hover:not(.hidden)')`)
    assert.ok(!(await ev(`document.querySelector('.monaco-hover:not(.hidden)')?.innerText`)).includes(packageText))
    // The box of definitions and that of usages say it under their list.
    await press('mouseMoved', [5, 5])
    await click(...await at('taxFor(cart.region)', 'taxFor'))
    await key('F12', 'F12')
    await wait(`document.querySelector('${peek} .peek-note:not([hidden]) .symbol-package-note')?.textContent === '설치된 패키지가 이 PR과 달라 정확하지 않을 수 있어요.' && !!${chosen}`)
    await sleep(600)
    await capture('beta-definition')
    await key('Escape', 'Escape')
    await closed()
    await click(...await at('taxFor(cart.region)', 'taxFor'))
    await key('F12', 'F12', 8)
    await wait(`!!document.querySelector('${peek} .symbol-package-note + button') && !!${chosen}`)
    await sleep(600)
    await capture('beta-usages')
    await key('Escape', 'Escape')
    await closed()
    // The box of the definition behind the link holds it once, however many names were linked, and lets go of it with its editor.
    const linkNotes = `[...document.querySelectorAll('.monaco-resizable-hover .peek-note')].map((x) => x.textContent)`
    for (const [text, word, code] of [['taxFor(cart.region)', 'taxFor', 'export function taxFor'], ['checkout(cart: Cart, coupon', 'Cart', 'type Cart']]) {
      await press('mouseMoved', [5, 5], MOD)
      await press('mouseMoved', await at(text, word), MOD)
      await wait(`document.querySelector('.monaco-hover:not(.hidden)')?.innerText.replaceAll('\\u00a0', ' ').includes('${code}') && ${linkNotes}.length === 1`)
      assert.deepEqual(await ev(linkNotes), ['설치된 패키지가 이 PR과 달라 정확하지 않을 수 있어요.'])
      await sleep(350)
      await capture(`beta-link-${word}`)
      const { nodes } = await cdp('Accessibility.getFullAXTree')
      const warning = nodes.find((node) => node.role?.value === 'StaticText' && node.name?.value === '설치된 패키지가 이 PR과 달라 정확하지 않을 수 있어요.')
      assert.ok(warning, 'the link preview exposes the package warning')
      assert.equal(nodes.some((node) => node.nodeId === warning.parentId && !node.ignored && node.role?.value === 'paragraph'), false, 'the warning adds no paragraph to the accessibility tree')
    }
    if (!process.env.TRACE) {
      await ev(`(() => {
        window.__linkNote = document.querySelector('.monaco-resizable-hover .peek-note')
        const review = JSON.parse(window.__text)
        review.files = review.files.filter((f) => f.path !== 'src/checkout.ts')
        window.__replace(JSON.stringify(review))
      })()`)
      await wait(`!document.querySelector('.file[aria-label="src/checkout.ts"]')`)
      assert.equal(await ev('window.__linkNote.hasChildNodes()'), false)
    }
    return
  }
  if (worker) {
    try {
      const tax = await at('taxFor(cart.region)', 'taxFor')
      await press('mouseMoved', tax)
      const hover = await wait(`[...document.querySelectorAll('.monaco-hover:not(.hidden)')].find((x) => x.innerText.includes('taxFor(region: string): number'))?.innerText`)
      assert.match(hover, /Tax share of a region; unknown regions pay none\./)
      await sleep(350)
      await capture('worker-hover')
      await press('mouseMoved', [5, 5])
      await click(...await place('taxFor(cart.region)', 'taxFor'))
      await key('F12', 'F12')
      await reader('src/billing/tax.ts:65')
      await onName('taxFor')
      await sleep(350)
      await capture('worker-definition')
      await key('F12', 'F12', 8)
      const listings = await wait(`${files}.length === 3 && ${files}`)
      assert.deepEqual([...listings].sort(), ['checkout.ts src 1', 'report.ts src/admin 1', 'total.ts src/invoice 1'])
      await sleep(350)
      await capture('worker-usages')
      await ev(`dispatchEvent(new Event('pagehide')), true`)
      await wait('window.__symbolsClosed')
      worker.close()
      assert.deepEqual(workerLog.filter((line) => line.startsWith('symbols shared fallback:')), [])
      console.log('SYMBOLS SCREEN', JSON.stringify({ mode, hover, definition: 'src/billing/tax.ts:65', usages: listings, title: await ev(title) }))
    } finally { worker.dispose() }
    return
  }

  const progress = process.argv[6] === 'types-progress'
  const fetched = process.argv[6] === 'types-fetch'
  const lifecycle = process.argv[6] === 'types-lifecycle'
  if (process.argv[6] === 'types' || others || progress || lifecycle || fetched) {
    // Each editor has a box of its own.
    const open = `[...document.querySelectorAll('.monaco-resizable-hover')].find((x) => x.checkVisibility({ visibilityProperty: true }) && !x.querySelector('.monaco-hover.hidden'))`
    const shown = `(${open}?.innerText.replaceAll('\\u00a0', ' ') ?? '')`
    const asked = () => ev(`__asked.filter((x) => x.want === 'type').map((x) => x.where.ref[0] + ':' + x.spot.word)`)
    const rest = async (text, word) => { const point = await at(text, word); await press('mouseMoved', [point[0], point[1] + 1]); await press('mouseMoved', point); return point }
    const box = () => ev(`(({ x, y, width, height }) => ({ x, y, width, height }))(${open}.getBoundingClientRect())`)
    const beside = async ([x, y], what) => {
      const b = await box()
      assert.ok(b.x >= 0 && b.x + b.width <= await ev('innerWidth') && x >= b.x - 40 && x <= b.x + b.width + 40 && (Math.abs(b.y + b.height - y) < 20 || Math.abs(b.y - y) < 20), `${what}: the box ${JSON.stringify(b)} is at the name ${x},${y}`)
    }
    const away = async () => { await press('mouseMoved', [5, 5]); await wait(`!${shown}`) }
    if (fetched) {
      assert.deepEqual(await asked(), [], 'opening a review does not look up a type')
      await capture('fetch-open')
      await ev(`__handlers['symbols.find'] = () => new Promise((done) => { window.__missing = done })`)
      const point = await rest('taxFor(cart.region)', 'taxFor')
      await wait(`${shown}.includes('타입을 확인하고 있어요')`)
      await beside(point, 'the pending lookup')
      await sleep(250)
      await capture('fetch-pending')
      await ev("__missing({ state: 'unknown', cause: 'fetch' })")
      await wait(`${shown}.includes('리뷰할 커밋을 GitHub에서 가져오지 못함')`)
      await beside(point, 'the fetch failure')
      await sleep(250)
      await capture('fetch-unavailable')
      await away()
      await ev(`__handlers['symbols.find'] = async () => ({ state: 'unknown', limit: true, cause: 'fetchLimit' })`)
      const capped = await rest('coupon.apply(cart.total)', 'apply')
      await wait(`${shown}.includes('Orca에서 이 저장소의 로컬 클론을 여세요')`)
      await beside(capped, 'the local clone suggestion')
      await sleep(250)
      await capture('fetch-limit')
      return console.log(`PASS type fetch ${name}`)
    }
    if (lifecycle) {
      const loading = `${shown}.includes('타입을 확인하고 있어요')`
      const old = ['flatTax(cart.total)', 'flatTax']
      const head = ['taxFor(cart.region)', 'taxFor']
      const next = ['coupon.apply(cart.total)', 'apply']
      await ev(`window.__requests = []; window.__announced = []; window.__painted = [];
        __handlers['symbols.find'] = (request) => new Promise((done) => {
          __requests.push({ request, done });
          if (request.spot.word === 'apply') done({ state: 'type', signature: 'newer type', docs: '' });
        });
        const watch = (records, out) => {
          for (const { addedNodes } of records) for (const node of addedNodes)
            if (node.textContent.includes('타입을 확인하고 있어요')) out.push(node.textContent)
        };
        new MutationObserver((rs) => watch(rs, __announced)).observe(document.querySelector('.symbols-said'), { childList: true });
        new MutationObserver((rs) => watch(rs.filter((r) => r.target.closest?.('.monaco-hover, .monaco-resizable-hover')), __painted)).observe(document.body, { childList: true, subtree: true }); true`)
      const count = () => ev('__requests.length')
      const waitRequest = (n) => wait(`__requests.length === ${n}`)
      const answer = (i, signature) => ev(`__requests[${i}].done(${JSON.stringify(signature ? { state: 'type', signature, docs: '' } : { state: 'unknown' })})`)
      const leaveFrame = () => ev(`document.body.dispatchEvent(new PointerEvent('pointerout', { bubbles: true }))`)
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
      // Advance only browser timers under test. CDP delays cannot move these deadlines.
      await ev(`{
        const set = window.setTimeout, clear = window.clearTimeout, queue = new Map();
        let now = 0, id = 0;
        window.setTimeout = (fn, ms, ...args) => {
          if (!(ms >= 100 && ms <= 1000)) return set(fn, ms, ...args);
          queue.set(--id, { at: now + ms, run: () => fn(...args) });
          return id;
        };
        window.clearTimeout = (key) => key < 0 ? queue.delete(key) : clear(key);
        window.__stepHover = async (ms) => {
          const end = now + ms;
          for (;;) {
            const next = [...queue].filter(([, task]) => task.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) break;
            const [key, task] = next;
            queue.delete(key); now = task.at; task.run();
            await new Promise((done) => set(done, 0));
          }
          now = end;
        };
        window.__realHoverTime = () => { window.setTimeout = set; window.clearTimeout = clear };
      }`)
      const step = (ms) => ev(`__stepHover(${ms})`)
      for (const nameAt of mode === 'unified' ? [head, old] : [head]) {
        await ev(`{
          const row = document.querySelector('.section.files button');
          row.focus();
          window.__fileEsc = 0;
          row.addEventListener('keydown', (e) => { if (e.key === 'Escape') __fileEsc++ }, { once: true });
        }`)
        assert.ok(await ev("document.activeElement.closest('.section.files')"))
        await rest(...nameAt)
        await step(149)
        assert.equal(await count(), 0, 'the provider has not started')
        await key('Escape', 'Escape')
        assert.equal(await ev('__fileEsc'), 1, 'Esc still reaches the file list')
        await step(701)
        assert.equal(await count(), 0, 'Esc cancels the reserved hover')
        assert.equal(await ev(shown), '')
        await away()
      }
      await rest(...head)
      await step(150)
      await waitRequest(1)
      await key('Escape', 'Escape')
      await answer(0, 'cancelled type')
      await step(700)
      assert.equal(await ev(shown), '', 'Esc closes a request before it has a widget')
      await away()
      await rest(...old)
      await step(150)
      await waitRequest(2)
      await step(499)
      assert.equal(await ev(loading), false, 'no note at 499 ms')
      assert.equal(await ev('__painted.length'), 0)
      await step(1)
      assert.equal(await ev(loading), true, 'the note appears at 500 ms with no answer')
      assert.equal(await ev("getComputedStyle(document.querySelector('.monaco-hover .codicon-loading')).animationName"), 'none')
      assert.equal(await ev('__announced.length'), 1)
      await rest(...next)
      await step(650)
      await waitRequest(3)
      await wait(`${shown}.includes('newer type')`)
      assert.equal(await ev('__painted.length'), 1, 'no loading box was drawn for the fast response')
      await ev('__realHoverTime()')
      await answer(1, 'older type')
      await sleep(450)
      assert.equal(await ev(shown), 'newer type')
      await away()
      const sticky = `(async () => (await import('/vendor/monaco/monaco.js')).editor.getEditors().some((ed) => ed.getContribution('editor.contrib.contentHover')?.shouldKeepOpenOnEditorMouseMoveOrLeave))()`
      if (mode === 'unified') {
        // A quiet result releases the virtual anchor before another hover can use its widget.
        for (const [n, end] of [[4, () => answer(3)], [5, leaveFrame], [6, async () => {
          await ev(`window.__width = Object.getOwnPropertyDescriptor(window, 'innerWidth'); Object.defineProperty(window, 'innerWidth', { value: 0, configurable: true }); document.body.style.width = '1px'; true`)
        }]]) {
          await rest(...old)
          await waitRequest(n)
          await wait(loading)
          assert.equal(await ev(sticky), true)
          await end()
          await wait(`!${shown}`)
          assert.equal(await ev(sticky), false)
          if (n !== 4) await answer(n - 1, 'old type after leaving')
          if (n === 6) await ev(`if (__width) Object.defineProperty(window, 'innerWidth', __width); else delete window.innerWidth; document.body.style.width = ''; true`)
          await away()
        }
      }
      // Keep Monaco's own hover operation functional while taking away the extension's private add-on.
      await ev(`(async () => {
        const { editor } = await import('/vendor/monaco/monaco.js')
        for (const ed of editor.getEditors()) {
          const hover = ed.getContribution('editor.contrib.contentHover')
          if (!hover?._getOrCreateContentWidget) continue
          const get = hover._getOrCreateContentWidget.bind(hover)
          hover._getOrCreateContentWidget = () => new Proxy(get(), {
            get(target, key) {
              if (key === '_hoverOperation') return { options: target._hoverOperation.options }
              const value = target[key]
              return typeof value === 'function' ? value.bind(target) : value
            }
          })
        }
      })()`)
      const n = await count()
      await rest('const mode = Mode.live', 'mode')
      await waitRequest(n + 1)
      await sleep(1050)
      assert.equal(await ev(shown), '', 'no note without the private scheduler')
      await answer(n, 'plain type')
      await wait(`${shown}.includes('plain type')`)
      if (mode === 'unified') {
        await away()
        await rest(...old)
        await waitRequest(n + 2)
        assert.equal(await ev(sticky), true)
        await ev(`(async () => {
          const { editor } = await import('/vendor/monaco/monaco.js')
          editor.getEditors().find((ed) => ed.getContribution('editor.contrib.contentHover')?.shouldKeepOpenOnEditorMouseMoveOrLeave).setModel(null)
        })()`)
        assert.equal(await ev(sticky), false, 'replacing the editor model releases the virtual anchor')
        await answer(n + 1, 'stale model type')
        assert.equal(await ev(shown), '')
      }
      return console.log(`PASS type hover lifecycle ${name}`)
    }
    if (progress) {
      const loading = `${shown}.includes('타입을 확인하고 있어요')`
      await ev('window.__hold = true')
      for (const [line, word, side] of [['taxFor(cart.region)', 'taxFor', 'a:taxFor'], ['flatTax(cart.total)', 'flatTax', 'b:flatTax']]) {
        const point = await rest(line, word)
        await wait('!!window.__go')
        assert.equal((await asked()).at(-1), side)
        await wait(loading)
        assert.equal(await ev("document.querySelector('.symbols-said').textContent"), '타입을 확인하고 있어요…')
        await beside(point, 'the type hint')
        await sleep(250)
        await capture(`progress-${word}`)
        await ev('__go(); window.__go = undefined')
        await wait(`${shown}.includes(${JSON.stringify(word + '(')})`)
        await beside(point, 'the type answer')
        await away()
      }
      await rest('coupon.apply(cart.total)', 'cart')
      await wait('!!window.__go')
      await wait(loading)
      await key('Escape', 'Escape')
      assert.equal(await ev(shown), '')
      await ev('__go(); window.__go = undefined')
      await press('mouseMoved', [5, 5])
      await sleep(300)
      assert.equal(await ev(shown), '')
      await ev(`__handlers['symbols.find'] = () => new Promise((done) => { window.__noType = () => done({ state: 'unknown' }) })`)
      await rest('coupon.apply(cart.total)', 'total')
      await wait(loading)
      await ev('__noType()')
      await wait(`!${shown}`)
      await away()
      await ev(`__handlers['symbols.find'] = async () => { throw Object.assign(new Error('Request timed out'), { code: 'timeout' }) }`)
      await rest('const mode = Mode.live', 'mode')
      await wait(`${shown}.includes('파일, 메모리 또는 시간 한도에 도달함')`)
      assert.ok(!await ev(loading), 'a fast answer does not show the hint')
      await capture('progress-timeout')
      await away()
      return console.log(`PASS type progress ${name}`)
    }
    if (others) {
      // What TypeScript knows shows, on the new side, on the old one and in unchanged lines. Only below a type that comes from the package that is not installed the box says so.
      const [line, other] = ['실제 타입과 다를 수 있어요: 필요한 패키지가 설치되어 있지 않음', '설치된 패키지가 이 PR과 달라 정확하지 않을 수 있어요.']
      const says = async (text, word, said, why, stage) => {
        const name = await rest(text, word)
        await wait(`${shown}.includes(${JSON.stringify(said)})`)
        const told = await ev(shown)
        assert.deepEqual([line, other].filter((x) => told.includes(x)), why ? [why] : [], `${word}: ${told}`)
        await beside(name, word)
        if (stage) (await sleep(300), await capture(`types-names-${stage}`))
        await away()
      }
      for (const x of [
        ['console.log(', 'log', 'Console.log(...data: any[]): void', '', 'log'], ['console.log(', 'console', 'var console: Console', ''], ['console.log(', 'this', 'this: this', ''],
        ['read.getTotal()', 'getTotal', '(property) getTotal: () => number', '', 'property'], ['getTotal(), number', 'number', '(parameter) number: number', ''], ['more.note', 'note', 'any', ''],
        ['receipt = post(', 'receipt', 'const receipt: any', line, 'missing'],
        ['console.warn(', 'warn', 'Console.warn(...data: any[]): void', '', 'removed'], ['console.warn(', 'this', 'this: this', ''],
        ['constructor(', 'constructor', 'constructor Report(title: string): Report', ''], ['Partial<Cart>', 'Partial', 'type Partial<T>', ''], ['JSON.parse(', 'parse', 'JSON.parse(text: string', '']
      ]) await says(...x)
      // A word of the language says nothing, and nothing is asked for it: also a type where a variable has its name.
      const n = (await asked()).length
      const [[cart, y], [type], [number]] = [await at('print(cart: Cart', 'cart'), await at('print(cart: Cart', 'Cart'), await at('print(cart: Cart', 'number')]
      for (const point of [await at('private readonly title', 'readonly'), [number + (type - cart) * 8 / 6, y]]) {
        await press('mouseMoved', point)
        await sleep(700)
        assert.deepEqual([(await asked()).length, await ev(shown)], [n, ''])
      }
      // The package is installed, first in another version than the commit asks for: the next rest has its type, then without a line.
      const disk = mkdtempSync(join(tmpdir(), 'verdict-names-'))
      const kit = join(disk, 'node_modules/ledger-kit')
      mkdirSync(kit, { recursive: true })
      writeFileSync(join(kit, 'i.d.ts'), 'export interface Receipt { id: string; total: number }\nexport declare function post(total: number): Receipt\n')
      try {
        for (const [version, why, stage] of [['2.0.0', other, 'version'], ['1.0.0', '', 'installed']]) {
          writeFileSync(join(kit, 'package.json'), JSON.stringify({ version, types: 'i.d.ts' }))
          hovers.a = finder(head, true, disk)
          await says('receipt = post(', 'receipt', 'const receipt: Receipt', why, stage)
        }
      } finally {
        rmSync(disk, { recursive: true, force: true })
      }
      return console.log(`PASS type names ${name}`)
    }
    // A pointer that only passes asks nothing.
    await press('mouseMoved', await at('taxFor(cart.region)', 'taxFor'))
    await press('mouseMoved', [5, 5])
    await sleep(400)
    assert.deepEqual(await asked(), [])

    // Resting: the signature and the comment, kept while the pointer goes into the box.
    const tax = await rest('taxFor(cart.region)', 'taxFor')
    await wait(`${shown}.includes('taxFor(region: string): number')`)
    assert.match(await ev(shown), /Tax share of a region; unknown regions pay none\./)
    await beside(tax, 'a new line')
    await sleep(300)
    await capture('types')
    const b = await box()
    for (let i = 1; i <= 4; i++) { await press('mouseMoved', [tax[0] + 2, tax[1] + (b.y + b.height / 2 - tax[1]) * i / 4]); await sleep(20) }
    await sleep(700)
    assert.ok(await ev(shown), 'it stays under the pointer')
    await away()
    // Once more: nothing is asked again.
    await rest('taxFor(cart.region)', 'taxFor')
    await wait(shown)
    assert.deepEqual(await asked(), ['a:taxFor'])
    // The page scrolls away under it.
    await ev(`document.querySelector('.diff').scrollTop = 30, true`)
    await wait(`!${shown}`)
    await ev(`document.querySelector('.diff').scrollTop = 0, true`)
    await press('mouseMoved', [5, 5])

    // A removed line is the base commit's.
    const old = await rest('flatTax(cart.total)', 'flatTax')
    await wait(`${shown}.includes('flatTax(total: number): number')`)
    assert.match(await ev(shown), /One rate for everybody\./)
    assert.equal((await asked()).at(-1), 'b:flatTax')
    await beside(old, 'a removed line')
    await sleep(300)
    await capture('types-removed')
    const up = await box()
    for (let i = 1; i <= 4; i++) { await press('mouseMoved', [old[0] + 2, old[1] + (up.y + up.height / 2 - old[1]) * i / 4]); await sleep(20) }
    await sleep(700)
    assert.ok(await ev(shown), 'it stays under the pointer there too')
    await away()
    // The next box is at its own name again.
    await beside(await (async () => { const point = await rest('taxFor(cart.region)', 'taxFor'); await wait(shown); return point })(), 'a new line after a removed one')

    // While the agent cursor speaks there is no second box, not one that was open either, and Esc is the page's; nor during a drag.
    await ev(`document.body.append(Object.assign(document.createElement('div'), { className: 'ac-cap in', id: 'speaks' })), true`)
    assert.equal(await ev(shown), '')
    await ev(`window.__esc = 0, addEventListener('keydown', (e) => e.key === 'Escape' && __esc++), true`)
    await key('Escape', 'Escape')
    assert.equal(await ev('__esc'), 1)
    await press('mouseMoved', [5, 5])
    await rest('coupon.apply(cart.total)', 'coupon')
    await sleep(700)
    assert.equal(await ev(shown), '')
    await ev(`document.querySelector('#speaks').remove(), true`)
    await press('mouseMoved', [5, 5])
    const from = await at('coupon.apply(cart.total)', 'coupon')
    await press('mousePressed', from)
    await press('mouseMoved', [from[0] + 60, from[1]], 0, 1)
    await sleep(700)
    assert.equal(await ev(shown), '')
    await press('mouseReleased', [from[0] + 60, from[1]])
    // The selection's buttons on the line above stay in sight.
    if (await ev('innerWidth >= 600')) {
      await wait(`document.querySelector('.gh-sel')?.getBoundingClientRect().height`)
      const under = await rest('const mode = Mode.live', 'mode')
      await wait(shown)
      assert.ok((await box()).y > under[1], 'below the name')
    }

    // The caret and VSCode's keys; Esc closes the box alone.
    if (await ev('innerWidth >= 600')) {
      await click(...await at('const mode = Mode.live', 'mode'))
      await press('mouseMoved', [5, 5])
      await onName('mode')
      const chord = async (k, code) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: MOD }) }
      await chord('k', 75)
      await chord('i', 73)
      await wait(`${shown}.includes('const mode: "live"')`)
      assert.match(await ev(`document.querySelector('.symbols-said').textContent`), /const mode: "live"/)
      // Once more moves into it, and Esc back to the code.
      await chord('k', 75)
      await chord('i', 73)
      await wait(`!!document.activeElement.closest('.monaco-hover')`)
      await key('Escape', 'Escape')
      await wait(`!${shown}`)
      await onName('mode')
      // One box at a time, though each file's editor has its own.
      await chord('k', 75)
      await chord('i', 73)
      await wait(shown)
      await rest('apply(total: number)', 'apply')
      await wait(`${shown}.includes('Coupon.apply(total: number): number')`)
      assert.equal(await ev(`[...document.querySelectorAll('.monaco-resizable-hover')].filter((x) => x.checkVisibility({ visibilityProperty: true }) && !x.querySelector('.monaco-hover.hidden')).length`), 1)
      await away()
      // Text of the code never loads anything, from the comment nor from the type.
      await rest('const mode = Mode.live', 'Mode')
      await wait(`${shown}.includes('Hostile text')`)
      await sleep(300)
      assert.deepEqual(await ev(`[document.querySelectorAll('.monaco-hover img').length, performance.getEntriesByType('resource').filter((x) => x.name.includes('evil.example')).length]`), [0, 0])
      await away()

      // In the peek's code and in the whole file; Esc there leaves both open.
      const peek = '.peekview-widget'
      await click(...await at('taxFor(cart.region)', 'taxFor'))
      await onName('taxFor')
      await key('F12', 'F12', 1)
      await wait(`document.querySelector('${peek} .preview .view-lines')?.innerText.replaceAll('\\u00a0', ' ').includes('return rateOf(region)')`)
      // Monaco draws it small first; it gets its size, and the code its place, once its list is there. A pointer already resting would lose its box.
      await wait(`!!document.querySelector('${peek} .peek-note')`)
      // The code stays where it is from then on, also when Monaco measures its width again (seen on Linux in the split view's narrow room).
      await ev(`(async () => {
        const { editor } = await import('/vendor/monaco/monaco.js')
        window.__moved = []
        editor.getEditors().find((x) => x.getDomNode()?.closest('${peek}')).onDidScrollChange((e) => e.scrollTopChanged && __moved.push(e.scrollTop))
      })()`)
      await rest('return rateOf(region)', 'rateOf')
      await wait(`${shown}.includes('rateOf(region: string): number')`)
      await sleep(300)
      assert.deepEqual(await ev('__moved'), [])
      await capture('types-peek')
      await key('Escape', 'Escape')
      await wait(`!${shown}`)
      assert.ok(await ev(`!!document.querySelector('${peek}')`))
      await key('Escape', 'Escape')
      await wait(`!document.querySelector('${peek}')`)
      await follow(await at('taxFor(cart.region)', 'taxFor'))
      await reader('src/billing/tax.ts:65')
      await onName('taxFor')
      await rest('return rateOf(region)', 'rateOf')
      await wait(`${shown}.includes('rateOf(region: string): number')`)
      await key('Escape', 'Escape')
      await wait(`!${shown}`)
      assert.ok(await ev(`!document.querySelector('.walk').hidden`))
      await key('Escape', 'Escape')
      await inDiff()
    }
    // A type nobody can tell says why in one line, and nothing where that is not certain. F12 gives the same reason.
    await ev(`window.__handlers['symbols.find'] = async ({ want, spot }) => ({ state: 'unknown', ...(want === 'definition' || spot.word === 'cart' ? { cause: 'packages' } : { Cart: { cause: 'remote' }, apply: { limit: true, cause: 'limit' } }[spot.word]) }), true`)
    for (const [cause, text, word, said] of [['packages', 'checkout(cart: Cart', 'cart', '필요한 패키지가 설치되어 있지 않음'], ['remote', 'checkout(cart: Cart', 'Cart', '로컬 클론이 아닌 GitHub에서 읽은 코드라 파일 일부만 읽음'], ['limit', 'coupon.apply(cart.total)', 'apply', '파일, 메모리 또는 시간 한도에 도달함']]) {
      const name = await rest(text, word)
      await wait(`${shown}.trim() === '타입을 알 수 없어요: ${said}'`)
      await sleep(300)
      await beside(name, said)
      await capture(`types-why-${cause}`)
      await away()
    }
    // The package was installed since: neither what the box said is kept nor a silent answer after it.
    for (const answer of [{ state: 'unknown' }, { state: 'type', signature: 'const cart: Cart', docs: '' }]) {
      await ev(`__asked.length = 0, window.__find ??= __handlers['symbols.find'], __handlers['symbols.find'] = async (x) => (x.want === 'type' && x.spot.word === 'cart' ? (__asked.push(x), ${JSON.stringify(answer)}) : __find(x)), true`)
      await rest('checkout(cart: Cart', 'cart')
      await wait('__asked.length === 1')
      await sleep(300)
      assert.equal((await ev(shown)).trim(), answer.signature ?? '')
      await away()
    }
    await rest('taxFor(cart.region)', 'region')
    await sleep(900)
    assert.equal(await ev(shown), '')
    if (await ev('innerWidth >= 600')) {
      await click(...await at('coupon.apply(cart.total)', 'apply'))
      await onName('apply')
      await key('F12', 'F12')
      await wait(`document.querySelector('.monaco-editor-overlaymessage')?.innerText.trim() === 'apply의 정의를 알 수 없어요: 필요한 패키지가 설치되어 있지 않음'`)
      await capture('definition-why')
      await key('Escape', 'Escape')
    }
    // A search that cannot run here says why once, not for every name.
    await ev(`window.__failed = 0, window.__said = 0, window.__handlers['symbols.find'] = async () => { __failed++; throw new Error('no engine') },
      new MutationObserver(() => { const on = document.body.innerText.includes('no engine'); if (on && !window.__on1) __said++; window.__on1 = on }).observe(document.body, { subtree: true, childList: true, characterData: true }), true`)
    await rest('coupon.apply(cart.total)', 'cart')
    await wait('__failed === 1 && __said === 1')
    await capture('types-failed')
    await wait(`!document.body.innerText.includes('no engine')`).catch(() => wait(`!document.body.innerText.includes('no engine')`))
    await rest('coupon.apply(cart.total)', 'total')
    await wait('__failed === 2')
    await sleep(300)
    assert.equal(await ev('__said'), 1)
    return console.log(`PASS types ${name}`)
  }

  // Before the service has loaded, the modifier links the name by its look alone and starts nothing; a plain click neither.
  const tax = await at('taxFor(cart.region)', 'taxFor')
  await press('mouseMoved', tax, MOD)
  await wait(`${linked} === 'taxFor'`)
  assert.equal(await ev(`getComputedStyle(document.querySelector('.goto-definition-link')).cursor`), 'pointer')
  await press('mouseMoved', tax, 0)
  await wait(`!${linked}`)
  await click(...tax)
  await sleep(200)
  assert.equal(await searches(), 0, 'pointing and a plain click start no search')

  /** The file list: what is unfolded, the marked file and its scroll place. A jump leaves it alone, there and back. */
  const narrow = await ev('innerWidth < 600') // the list is put away there
  const list = async () => !narrow && ev(`(() => { const l = document.querySelector('.plist'); return { open: [...document.querySelectorAll('.review-order-disclosure')].map((x) => x.ariaExpanded).join(), files: l.querySelectorAll('.frow').length, on: l.querySelector('.frow.cur')?.dataset.anchor, top: l.scrollTop } })()`)
  const listed = await list()

  // One definition outside the review: straight there, near the middle, lit for a moment. Back, forward, and Esc to the start.
  const top = await ev(`document.querySelector('.diff').scrollTop`)
  await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const frames = window.__symbolLight = []
    let opened, subscription
    const stop = () => { observe.disconnect(); subscription?.dispose() }
    const check = (changes) => {
      const walk = document.querySelector('.walk:not([hidden])')
      const host = walk?.querySelector('.walk-host')
      const reader = editor.getEditors().find((e) => host?.contains(e.getDomNode()))
      const model = reader?.getModel()
      const node = reader?.getDomNode()
      if (opened) {
        if (opened.walk !== walk || opened.node !== node || opened.model !== model ||
          changes.some((change) => change.target === walk && change.attributeName === 'hidden')) return stop()
        if (!node.querySelector('.symbolHighlight') && !model.getAllDecorations().some((d) => d.options.className === 'symbolHighlight')) {
          frames.push([Math.round(performance.now()), false])
          stop()
        }
        return
      }
      if (!walk?.querySelector('.trail .where')?.textContent.startsWith('src/billing/tax.ts:65') || !(model?.getLineCount() >= 65)) return
      const text = model.getLineContent(65)
      const column = text.indexOf('taxFor') + 1
      if (!column) return
      const range = reader.getScrolledVisiblePosition({ lineNumber: 65, column: column + 2 })
      if (!range) return
      const box = node.getBoundingClientRect()
      const x = box.left + range.left, y = box.top + range.top + range.height / 2
      const line = document.elementFromPoint(x, y)?.closest('.view-line')
      if (!line || !node.contains(line) || line.textContent.replaceAll('\\u00a0', ' ') !== text) return
      if ([...node.querySelectorAll('.symbolHighlight')].some((mark) => {
        const r = mark.getBoundingClientRect()
        return mark.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && r.left <= x && x < r.right && r.top <= y && y < r.bottom
      })) {
        opened = { walk, node, model }
        frames.push([Math.round(performance.now()), true])
        subscription = model.onDidChangeDecorations(() => check([]))
      }
    }
    const observe = new MutationObserver(check)
    observe.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] })
  })()`)
  await follow(await at('taxFor(cart.region)', 'taxFor'))
  await reader('src/billing/tax.ts:65')
  await wait('window.__symbolLight.length > 0')
  await capture('reader')
  assert.deepEqual(await list(), listed, 'the file list stays as it was in the reader')
  await onName('taxFor')
  const highlight = await wait('window.__symbolLight.length === 2 && window.__symbolLight')
  assert.deepEqual(highlight.map(([, lit]) => lit), [true, false])
  console.log('Definition highlight', JSON.stringify(highlight))
  const [, y] = await at('export function taxFor', 'taxFor')
  const [from, tall] = await ev(`(({ top, height }) => [top, height])(document.querySelector('.walk-host').getBoundingClientRect())`)
  assert.ok(y > from + tall * 0.25 && y < from + tall * 0.9, `the definition is in view, at ${y} of ${from}+${tall}`)
  await follow(await at('return rateOf(region)', 'rateOf'))
  await reader('src/billing/rates.ts:3')
  await onName('rateOf')
  await back()
  await reader('src/billing/tax.ts:65')
  await onName('rateOf')
  await forward()
  await reader('src/billing/rates.ts:3')
  await onName('rateOf')
  await key('Escape', 'Escape')
  await inDiff()
  await onName('taxFor')
  assert.equal(await ev(`document.querySelector('.diff').scrollTop`), top)
  assert.deepEqual(await list(), listed, 'and after it')
  // Its scroll place too, in a list longer than its room.
  if (!narrow) {
    await ev(`document.querySelector('.plist').style.maxHeight = '120px', document.querySelector('.plist').scrollTop = 40, true`)
    await sleep(200)
    const scrolled = { ...listed, top: 40 }
    assert.deepEqual(await list(), scrolled)
    await follow(await at('taxFor(cart.region)', 'taxFor'))
    await reader('src/billing/tax.ts:65')
    await onName('taxFor')
    assert.deepEqual(await list(), scrolled, 'in the reader')
    await key('Escape', 'Escape')
    await inDiff()
    await onName('taxFor')
    assert.deepEqual(await list(), scrolled, 'back in the diff')
    await ev(`document.querySelector('.plist').style.maxHeight = '', true`)
  }

  // Loaded now: the link shows the definition's code.
  await press('mouseMoved', [5, 5], 0)
  await press('mouseMoved', await place('taxFor(cart.region)', 'taxFor'), MOD)
  await wait(`document.querySelector('.monaco-hover')?.innerText.replaceAll('\\u00a0', ' ').includes('return rateOf(region)')`)
  await sleep(400) // it fades in
  await capture('link')
  await press('mouseMoved', [5, 5], 0)

  // F12 on the definition: its usages in the peek, this review's first. The keyboard chooses, the preview follows.
  await key('F12', 'F12')
  await reader('src/billing/tax.ts:65')
  await onName('taxFor')
  await key('F12', 'F12')
  await wait(`${files}.length === 3 && ${chosen}`)
  assert.deepEqual(await ev(files), ['checkout.ts src 2', 'total.ts src/invoice 2', 'report.ts src/admin 2'])
  assert.match(await ev(title), /^checkout\.ts src .*\(6\)$/)
  const previewed = `document.querySelector('${peek} .preview .view-lines')?.innerText.replaceAll('\\u00a0', ' ')`
  if (narrow) assert.equal(await ev(`document.querySelector('${peek} .preview').checkVisibility()`), false, 'the list alone when there is no room')
  else await wait(`${previewed}.includes('taxFor(cart.region)')`)
  // Every row of the file is marked in it, not only the first one, which opened the peek.
  if (!narrow) assert.deepEqual(await ev(`[...document.querySelectorAll('${peek} .preview .reference-decoration')].map((mark) => {
    const y = mark.getBoundingClientRect().top
    return [...document.querySelectorAll('${peek} .preview .view-line')].find((line) => Math.abs(line.getBoundingClientRect().top - y) < 4)?.textContent.replaceAll('\u00a0', ' ').trim()
  }).sort()`), ['const tax = taxFor(cart.region) // 지역별 세율', "import { taxFor } from './billing/tax'"], 'the marks in the preview')
  await sleep(300)
  await capture('peek')
  // A row is its line, with the name in it marked and nothing else.
  assert.deepEqual(await ev(`(() => { const row = document.querySelector('${peek} .monaco-list-row.selected'); return [row.innerText.replaceAll('\\u00a0', ' ').trim(), [...row.querySelectorAll('.highlight')].map((x) => x.textContent)] })()`), ["import { taxFor } from './billing/tax'", ['taxFor']])
  for (let i = 0; i < 2; i++) await down()
  await enter() // opens the file's rows
  await wait(`document.querySelectorAll('${peek} .monaco-list-row').length === 7`)
  for (let i = 0; i < 2; i++) await down()
  assert.match(await ev(`document.querySelector('${peek} .monaco-list-row.focused').innerText.replaceAll('\\u00a0', ' ')`), /=> taxFor\(region\)/)
  await enter()
  await inDiff()
  await onName('taxFor')
  assert.equal(await ev(`document.activeElement.closest('.file').getAttribute('aria-label')`), 'src/invoice/total.ts')
  await back()
  await reader('src/billing/tax.ts:65')
  await wait(`${chosen}?.includes('=> taxFor(region)')`)
  await key('Escape', 'Escape') // the peek
  await closed()
  await onName('taxFor')
  await key('Escape', 'Escape') // the reader
  await inDiff()

  // The names below are past the edge of a narrow window.
  if (narrow) return console.log(`PASS symbols ${name}`)

  // A method goes to the class it belongs to, in the diff itself; back returns to the call.
  await follow(await at('coupon.apply(cart.total)', 'apply'))
  await onName('apply')
  assert.equal(await ev(`document.querySelector('.walk').hidden`), true)
  assert.equal(await ev(`document.activeElement.closest('.file').getAttribute('aria-label')`), 'src/coupon.ts')
  await back()
  await wait(`document.activeElement?.closest('.file')?.getAttribute('aria-label') === 'src/checkout.ts'`)

  // A member may be named like a word of the language.
  await ev(`document.querySelector('.file[aria-label="src/invoice/total.ts"]').scrollIntoView(), true`)
  await follow(await at('=> coupon.type', 'type'))
  await onName('type')
  assert.equal(await ev(`document.activeElement.closest('.file').getAttribute('aria-label')`), 'src/coupon.ts')
  await back()
  await wait(`document.activeElement?.closest('.file')?.getAttribute('aria-label') === 'src/invoice/total.ts'`)
  await ev(`document.querySelector('.file').scrollIntoView(), true`)

  // Several definitions: the peek, under the line in the diff. Its keys are its own: J is no review shortcut there.
  await follow(await at('Mode.live', 'Mode'))
  await wait(`${title}?.startsWith('mode.ts') && ${title}.endsWith('(2)')`)
  await wait(`${previewed}.includes('export const Mode')`)
  const tops = (side, nos) => ev(`${JSON.stringify(nos)}.map((n) => Math.round([...document.querySelectorAll('.file[aria-label="src/checkout.ts"] .${side} .line-numbers')].find((x) => x.textContent.trim() === n).getBoundingClientRect().top))`)
  await sleep(600)
  assert.deepEqual(await tops('original', ['2', '3', '7']), await tops('modified', ['4', '5', '11']), 'a line on both sides keeps its two numbers level')
  await capture('several')
  // F4 takes the peek along to the next one.
  await key('F4', 'F4')
  await reader('src/mode.ts:3')
  await wait(`${title}?.startsWith('mode.ts') && ${chosen}?.includes('const Mode')`)
  await key('Escape', 'Escape')
  await closed()
  await onName('Mode')
  await back()
  await wait(`${title}?.startsWith('mode.ts')`)
  await inDiff()
  await key('Escape', 'Escape')
  await closed()
  await onName('Mode')
  await sleep(600)
  assert.deepEqual(await tops('original', ['2', '3', '7']), await tops('modified', ['4', '5', '11']), 'the two numbers are level again after the peek')

  // Peek at one definition without leaving.
  await click(...(await at('taxFor(cart.region)', 'taxFor')))
  await key('F12', 'F12', 1)
  await wait(`${title}?.startsWith('tax.ts') && ${previewed}?.includes('export function taxFor')`)
  assert.equal(await ev(`document.querySelector('.walk').hidden`), true)
  await key('Escape', 'Escape')
  await closed()

  // A removed line is looked up on the base side. While its file is read, and when that fails, opening it says why it does not.
  await ev(`(() => {
    window.__opened = []
    window.__disk = undefined
    window.__handlers['review.openFile'] = async (input) => (__opened.push(input), input.shown && window.__disk ? { opened: false, disk: window.__disk } : { opened: true })
    window.__read = window.__handlers['file.read']
    window.__handlers['file.read'] = () => new Promise((_, fail) => { window.__fail = () => fail(new Error('no answer')) })
  })()`)
  await follow(await at('flatTax(cart.total)', 'flatTax'))
  await wait(`!!window.__fail && document.querySelector('.walk:not([hidden]) .trail .where')?.textContent.startsWith('src/billing/flat.ts')`)
  await key('o', 'KeyO')
  await wait(`document.querySelector('.msg-line').textContent === document.querySelector('.walk > .hintbar').textContent`)
  await ev('__fail(), true')
  await wait(`!!document.querySelector('.walk > .hintbar button')`)
  await key('o', 'KeyO')
  await wait(`document.querySelector('.msg-line').textContent.includes('src/billing/flat.ts')`)
  assert.deepEqual(await ev('__opened'), [], 'told first')
  await capture('unread')
  await key('o', 'KeyO')
  await wait('__opened.length')
  assert.deepEqual(await ev('__opened.map((x) => [x.path, x.shown])'), [['src/billing/flat.ts', null]])
  await ev(`window.__handlers['file.read'] = window.__read, document.querySelector('.walk > .hintbar button').click(), true`)
  await reader('src/billing/flat.ts:2')
  assert.ok((await ev(`__asked.findLast((x) => !x.loaded && x.want !== 'type').where.files`)).includes('todo.py'), 'a renamed file is searched under the name it has on that side')
  await key('Escape', 'Escape')
  await inDiff()

  // Its own usages open above the removed lines, and their old numbers stay beside them. Here the rows arrive after the answer.
  await ev('window.__late = true')
  await follow(await at('checkout(cart: Cart) {', 'cart'))
  await wait(`${title}?.endsWith('(2)') && ${previewed}?.includes('return cart.total + tax')`)
  await sleep(600)
  await capture('removed')
  await ev('window.__late = false')
  const four = await ev(`(() => { const b = [...document.querySelectorAll('.file[aria-label="src/checkout.ts"] .original .line-numbers')].find((x) => x.textContent.trim() === '4').getBoundingClientRect(); return b.top + b.height / 2 })()`)
  assert.ok(Math.abs(four - (await at('checkout(cart: Cart) {', 'cart'))[1]) < 6, 'the old number stays beside its removed line')
  await key('Escape', 'Escape')
  await closed()

  // Still searching: the progress line, and what has been searched. Cancelled, it shows nothing later.
  await ev('window.__holdEnd = true')
  await click(...(await at('taxFor(cart.region)', 'taxFor')))
  await key('F12', 'F12', 8)
  await wait(`!!document.querySelector('${peek} .monaco-progress-container.active') && ${files}.length > 0`)
  await sleep(600)
  await capture('searching')
  // Rows that arrive while F4 takes the peek along do not bring it back.
  const search = await ev(`__asked.findLast((x) => !x.loaded && x.want !== 'type').id`)
  await key('F4', 'F4')
  await wait(`${chosen}?.includes('taxFor(cart.region)')`)
  await sleep(300)
  await key('F4', 'F4')
  await ev(`(async () => { for (let n = 0; n < 6; n++) { for (const tell of __pon['symbols.live']) tell({ id: ${JSON.stringify(search)}, rows: [{ path: 'src/admin/report.ts', line: 2, col: 22 + n, name: 't', text: "export const north = taxFor('north')" }], searched: 4, files: 4, unsure: 0 }); await new Promise((go) => setTimeout(go, 60)) } return true })()`)
  await sleep(600)
  assert.deepEqual(await ev(`[...document.querySelectorAll('${peek}')].map((x) => x.closest('.file')?.getAttribute('aria-label'))`), ['src/invoice/total.ts'])
  await key('Escape', 'Escape')
  await closed()
  await back()
  await wait(`!!${chosen}`)
  await key('Escape', 'Escape')
  await closed()
  await ev('window.__holdEnd = false; window.__go?.(), true')
  await sleep(100)
  assert.equal(await ev(`!!document.querySelector('${peek}')`), false, 'a cancelled search shows nothing later')

  // The person went elsewhere while it searched: the answer does not take them away.
  await ev(`document.querySelector('.file').scrollIntoView(), window.__hold = true, true`)
  await follow(await at('taxFor(cart.region)', 'taxFor'))
  await wait(`document.documentElement.classList.contains('symbols-busy')`)
  await click(...(await ev(`(() => { const r = [...document.querySelectorAll('.plist .frow')].find((x) => /notes/.test(x.innerText)).getBoundingClientRect(); return [r.x + 70, r.y + r.height / 2] })()`)))
  await ev('window.__hold = false; window.__go?.(), true')
  await sleep(600)
  await inDiff()
  assert.match(await ev(`document.querySelector('.plist .frow.cur').innerText`), /notes/)
  await ev(`document.querySelector('.file').scrollIntoView(), true`)

  // F12 held down is one press, however long the search takes: its repeats do not end it.
  await click(...(await at('taxFor(cart.region)', 'taxFor')))
  await ev('window.__hold = true')
  for (let i = 0; i < 12; i++) {
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F12', code: 'F12', windowsVirtualKeyCode: 123, autoRepeat: i > 0 })
    await sleep(35)
  }
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F12', code: 'F12', windowsVirtualKeyCode: 123 })
  await sleep(600)
  await ev('window.__hold = false; window.__go?.(), true')
  await reader('src/billing/tax.ts:65')
  await key('Escape', 'Escape')
  await inDiff()

  // Shift+F12 held on after its list opened does not walk through the places.
  await click(...(await at('taxFor(cart.region)', 'taxFor')))
  const usagesKey = (type, autoRepeat = false) => cdp('Input.dispatchKeyEvent', { type, key: 'F12', code: 'F12', windowsVirtualKeyCode: 123, modifiers: 8, autoRepeat })
  await usagesKey('rawKeyDown')
  await wait(`${files}.length === 3 && ${chosen}`)
  const picked = await ev(chosen)
  for (let i = 0; i < 6; i++) {
    await usagesKey('rawKeyDown', true)
    await sleep(60)
  }
  await usagesKey('keyUp')
  await sleep(300)
  assert.equal(await ev(chosen), picked, 'a held key walked through the list')
  await inDiff()
  await key('Escape', 'Escape')
  await closed()

  // A name jumped to is still the one asked about when the keyboard has left the code.
  await press('mouseMoved', await at('taxFor(cart.region)', 'taxFor'), MOD)
  await wait(`${linked} === 'taxFor'`)
  await follow(await at('taxFor(cart.region)', 'taxFor'))
  await reader('src/billing/tax.ts:65')
  await onName('taxFor')
  await sleep(400) // read for a moment: Monaco measures the line of the link meanwhile, in the hidden diff, and the name is still followed below
  await ev(`document.querySelector('header button').focus(), true`)
  await key('F12', 'F12', 8)
  await wait(`${files}.length === 3`)
  await key('Escape', 'Escape')
  await closed()
  await key('Escape', 'Escape')
  await inDiff()
  await onName('taxFor') // the diff is put back where it was until then, over any scroll

  // A file outside the review opens in Orca's editor from the window too, by its button or O. Another version on disk only once that is known.
  await ev(`window.__opened = [], document.querySelector('.diff').scrollTop = 24, true`)
  await sleep(400)
  await follow(await at('taxFor(cart.region)', 'taxFor'))
  await reader('src/billing/tax.ts:65')
  await onName('taxFor')
  const open = await ev(`(() => { const b = [...document.querySelectorAll('.walk .trail button')].find((x) => x.getAttribute('aria-keyshortcuts') === 'O'); const h = document.querySelector('.file-head .btn[aria-keyshortcuts="O"]'); return [b.textContent === h.textContent, b.className === h.className, b.ariaLabel.endsWith('src/billing/tax.ts')] })()`)
  assert.deepEqual(open, [true, true, true], 'the button of the file headers')
  const opened = (n) => wait(`__opened.length === ${n} && __opened`)
  await key('o', 'KeyO')
  assert.equal((await opened(1))[0].path, 'src/billing/tax.ts', 'the file in the window, not the one in the diff')
  await ev(`window.__disk = 'differs', true`)
  const byButton = async () => click(...(await ev(`(() => { const r = document.querySelector('.walk .trail [aria-keyshortcuts="O"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)))
  await byButton()
  assert.ok((await opened(2))[1].shown, 'the text on screen is compared with the disk')
  await wait(`document.querySelector('.msg-line')?.textContent.includes('src/billing/tax.ts')`)
  await capture('other-version')
  await byButton()
  assert.equal((await opened(3))[2].shown, undefined, 'asked again, knowing it')
  await reader('src/billing/tax.ts:65')
  if (process.env.PERSIST) {
    // Orca drops this frame for the editor's tab: coming back, the diff is where the window was opened from, also when the list was scrolled meanwhile.
    await ev(`document.querySelector('.plist').style.maxHeight = '120px', document.querySelector('.plist').scrollTop = 40, true`)
    await sleep(600)
    await cdp('Page.reload')
    await wait(`performance.now() > 1500 && !!window.__handlers && !document.querySelector('.diff').hidden && !document.querySelector('.diff').style.opacity && !!document.querySelector('.view-line')`)
    assert.equal(await ev(`document.querySelector('.diff').scrollTop`), 24)
    return console.log(`PASS symbols ${name}, back from the editor`)
  }
  // Told in one window, the next one tells again.
  await byButton()
  await opened(4)
  await key('Escape', 'Escape')
  await inDiff()
  await follow(await at('taxFor(cart.region)', 'taxFor'))
  await reader('src/billing/tax.ts:65')
  await onName('taxFor')
  await byButton()
  assert.ok((await opened(5))[4].shown, 'compared again')
  await key('Escape', 'Escape')
  await inDiff()

  // Nothing to go to: said at the name, gone with the next key.
  const said = `document.querySelector('.monaco-editor-overlaymessage:not(.fadeOut)')?.innerText`
  await follow(await at('coupon.apply(cart.total)', 'total'))
  await inDiff().catch(() => {})
  await key('Escape', 'Escape')
  const before = await searches()
  await ev(`document.querySelector('.file[aria-label="notes.py"]').scrollIntoView(), true`)
  await sleep(300)
  await follow(await at('print(total)', 'total'))
  await wait(`${said}?.includes('notes.py')`)
  assert.equal(await searches(), before)
  await sleep(200)
  await capture('not-found')
  await key('ArrowRight', 'ArrowRight')
  await wait(`!${said}`)
  console.log(`PASS symbols ${name}`)
}
