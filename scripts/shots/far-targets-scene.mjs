import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, sleep, OUT }) {
  const baseline = process.env.FAR_BASELINE
  const row = (n) => `[data-anchor="row.move-${n}"]`
  const diff = "document.querySelector('.diff')"
  const wait = async (condition) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(condition)) return
      await sleep(40)
    }
    assert.fail(condition)
  }
  const press = (where) => ev(`document.querySelector(${JSON.stringify(where)}).click(); true`)
  /** `first`: pressed just before, in the same moment. */
  const pressGlide = async (where, first) => {
    const landed = await ev(`new Promise(done => {
      const pane = ${diff};
      ${first ? `document.querySelector(${JSON.stringify(first)}).click();` : ''}
      document.querySelector(${JSON.stringify(where)}).click();
      let began = false;
      const until = performance.now() + 5000;
      const observe = () => {
        if (pane.style.overflowAnchor === 'none') began = true;
        else if (began) return done(true);
        if (performance.now() >= until) return done(false);
        requestAnimationFrame(observe);
      };
      observe();
    })`)
    assert.ok(landed, where)
  }
  const top = () => ev(`${diff}.scrollTop`)
  const start = async (y) => {
    const actual = await ev(`(() => { const pane = ${diff}; pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); return pane.scrollTop = ${y} })()`)
    await sleep(220)
    assert.equal(await top(), actual)
  }
  const shot = async (stage) => {
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `far-${process.env.THEME ?? 'dark'}-${process.env.LOC ?? 'ko'}-${stage}.png`), Buffer.from(data, 'base64'))
  }
  await wait(`document.querySelector('${row(0)}')?.ariaCurrent === 'true' && !!document.querySelector('#card-move-0')`)
  await sleep(1700)
  if (!baseline) {
    const first = '[data-anchor="row.first-far"]'
    await start(0)
    await shot('first-start')
    const trace = await ev(`(async () => {
      const pane = ${diff};
      const scroll = pane.scrollTo;
      const corrections = [];
      pane.scrollTo = function(options) {
        if (options.behavior === 'auto') corrections.push(new Error().stack);
        return scroll.call(this, options);
      };
      try {
        document.querySelector('${first}').click();
        const began = pane.style.overflowAnchor === 'none';
        while (pane.style.overflowAnchor === 'none') await new Promise(requestAnimationFrame);
        return { began, corrections, top: pane.scrollTop, marked: !!document.querySelector('.file[aria-label="src/widget-12.tsx"] .shown-line') };
      } finally {
        delete pane.scrollTo;
      }
    })()`)
    assert.ok(trace.began && trace.marked && !trace.corrections.length && trace.top > 1200, JSON.stringify(trace))
    await shot('first-landed')
    await press(row(0))
    await wait(`document.querySelector('${row(0)}')?.ariaCurrent === 'true' && ${diff}.style.overflowAnchor === ''`)
    await wait(`!document.querySelector('.shown-line')`)
  }
  await press(row(0))
  await sleep(650)
  const end = await top()
  assert.ok(end > 1200, end)
  const travel = async (kind, from) => {
    await start(from)
    await shot(kind + '-start')
    await ev(`(() => {
      const pane = ${diff};
      const row = document.querySelector('${row(0)}');
      window.__far = [];
      row.addEventListener('click', () => {
        const since = performance.now();
        const capture = () => {
          const time = performance.now() - since;
          window.__far.push([time, pane.scrollTop, !!pane.querySelector('.shown-line')]);
          if (time < 1550) requestAnimationFrame(capture);
        };
        requestAnimationFrame(capture);
      }, { capture:true, once:true });
      return true;
    })()`)
    if (!baseline && kind === 'far') await pressGlide(row(0))
    else await press(row(0))
    await sleep(1600)
    const frames = await ev('window.__far')
    const landing = frames.find(([, y]) => Math.abs(y - end) <= 2)
    assert.ok(landing, JSON.stringify(frames.slice(-6)))
    assert.equal(frames.some(([, , marked]) => marked), !baseline && kind === 'far')
    if (!baseline && kind === 'far') {
      const moved = frames.find(([, y]) => Math.abs(y - from) > 2)
      assert.ok(Math.abs(moved[1] - end) < await ev(`${diff}.clientHeight`), JSON.stringify(moved))
    }
    console.log(kind, JSON.stringify({ from, end, ms: Math.round(landing[0]) }))
    await shot(kind + '-landed')
  }
  await travel('near', end - 160)
  await travel('far', 0)
  if (baseline) return

  await sleep(1700)
  await start(0)
  await ev(`new Promise((done) => {
    const pane = ${diff};
    document.querySelector('${row(0)}').click();
    const observe = () => {
      if (pane.style.overflowAnchor !== 'none') return done(false);
      if (!pane.scrollTop) return requestAnimationFrame(observe);
      pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -160 }));
      done(true);
    };
    requestAnimationFrame(observe);
  })`).then(hit => assert.ok(hit, 'the wheel reaches an active glide'))
  await wait(`${diff}.style.overflowAnchor === ''`)
  await sleep(500)
  assert.ok(await top() < end - 80, 'the wheel ends the glide before it lands')

  await start(0)
  assert.ok(await ev(`(() => {
    const pane = ${diff};
    document.querySelector('${row(0)}').click();
    if (pane.style.overflowAnchor !== 'none' || pane.scrollTop !== 0) return false;
    pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -160 }));
    return pane.style.overflowAnchor === 'none';
  })()`), 'the first wheel reaches a glide that has not begun and leaves it running')
  await wait(`${diff}.style.overflowAnchor === '' && Math.abs(${diff}.scrollTop - ${end}) <= 2`)

  await start(0)
  assert.ok(await ev(`(() => {
    document.querySelector('${row(0)}').click();
    if (${diff}.style.overflowAnchor !== 'none') return false;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true }));
    return true;
  })()`), 'B reaches an active glide')
  await wait(`document.body.classList.contains('list-collapsed') && ${diff}.style.overflowAnchor === ''`)
  await wait(`document.querySelector('#card-move-0')?.getBoundingClientRect().top < ${diff}.getBoundingClientRect().bottom`)
  await key('b', 'KeyB')
  await wait(`!document.body.classList.contains('list-collapsed')`)

  await start(0)
  await ev(`document.querySelector('${row(0)}').click(); document.documentElement.style.display = 'none'; true`)
  await ev(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
  assert.equal(await ev(`${diff}.style.overflowAnchor`), 'none')
  await ev(`document.documentElement.style.display = ''; true`)
  await wait(`${diff}.style.overflowAnchor === '' && Math.abs(${diff}.scrollTop - ${end}) <= 2`)

  await start(0)
  assert.ok(await ev(`(() => {
    document.querySelector('${row(0)}').click();
    if (${diff}.style.overflowAnchor !== 'none') return false;
    for (let i = 0; i < 3; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', bubbles: true }));
    return true;
  })()`), 'J reaches an active glide')
  await wait(`document.querySelector('${row(3)}')?.ariaCurrent === 'true'`)
  assert.equal(await ev(`${diff}.style.overflowAnchor`), '')
  await sleep(600)

  // Reduced motion uses the same direct scroll branch as before.
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await start(0)
  await press(row(0))
  await wait(`${diff}.scrollTop > 1200`)
  assert.equal(await ev(`${diff}.style.overflowAnchor`), '')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await sleep(500)

  const linkedLine = '#list-panel a[href$="#L175"]'
  await press('#tab-conversation')
  await wait(`!!document.querySelector('${linkedLine}')`)
  await start(0)
  await pressGlide(linkedLine)
  await wait(`!!document.querySelector('.file[aria-label="src/widget-24.tsx"] .shown-line')`)
  await shot('line-landed')

  await wait(`!document.querySelector('.shown-line')`)
  await start(0)
  await pressGlide('#list-panel a[href$="L157"]')
  assert.ok(await top() > 1200, 'the removed line still has a destination')
  assert.equal(await ev("!!document.querySelector('.shown-line')"), false, 'a removed row in Unified must not mark its anchor')
  await shot('deleted-landed')

  const otherLine = '#list-panel a[href$="#L120"]'
  const thread = '[data-anchor="ghrow.seed-thread"]'
  await start(0)
  assert.ok(await ev(`new Promise(done => {
    const pane = ${diff};
    document.querySelector('${otherLine}').click();
    const until = performance.now() + 5000;
    const observe = () => {
      if (pane.style.overflowAnchor === 'none') {
        document.querySelector('${thread}').click();
        return done(true);
      }
      if (performance.now() >= until) return done(false);
      requestAnimationFrame(observe);
    };
    observe();
  })`), 'the thread is chosen as soon as the cited line starts to glide')
  const withinDiff = (where) => `(() => {
    const el = document.querySelector(${JSON.stringify(where)});
    if (!el) return false;
    const box = el.getBoundingClientRect(), pane = ${diff}.getBoundingClientRect();
    return box.height > 0 && box.top >= pane.top - 1 && box.bottom <= pane.bottom + 1;
  })()`
  await wait(`${diff}.style.overflowAnchor === ''`)
  assert.ok(await ev(withinDiff('#ght-seed-thread .gh-th-head')), 'the thread wins over the earlier jump to a different file')

  await press('#tab-files')
  const fileRow = '[data-anchor="file.src/widget-01.tsx"] .fname'
  for (let i = 0; i < 10 && !await ev(`!!document.querySelector('${fileRow}')`); i++) {
    await press('.review-order-disclosure[aria-expanded="false"]')
  }
  await wait(`!!document.querySelector('${fileRow}')`)
  await pressGlide(fileRow)
  const fileHead = '.file[aria-label="src/widget-01.tsx"] .file-head'
  assert.equal(await ev(`(() => {
    const head = document.querySelector('${fileHead}'), mark = head.getAnimations()[0]
    if (!mark) return false
    const read = () => getComputedStyle(head).backgroundColor
    mark.pause()
    const colors = [0, 0.975, 1].map(fraction => {
      mark.currentTime = mark.effect.getTiming().duration * fraction
      return read()
    })
    mark.currentTime = 0
    mark.play()
    return new Set(colors).size === 3
  })()`), true, 'the title highlight has a colour between its hold and its end')
  await shot('file-landed')

  const farFile = '[data-anchor="file.src/widget-24.tsx"] .fname'
  const fileTop = await top()
  await start(fileTop + 160)
  assert.deepEqual(await ev(`(() => {
    const pane = ${diff};
    document.querySelector('${farFile}').click();
    const began = pane.style.overflowAnchor === 'none';
    document.querySelector('${fileRow}').click();
    return [began, pane.style.overflowAnchor];
  })()`), [true, ''], 'the nearby file cancels the preceding far file before taking over')
  await wait(`Math.abs(${diff}.scrollTop - ${fileTop}) <= 2 && ${withinDiff(fileHead)}`)

  // A box shows itself a moment after it opens: it must not end the move to a far file that began since.
  await pressGlide(farFile, '[data-anchor="ask-file:src/widget-01.tsx"]')
  await sleep(300)
  assert.ok(await ev(`!!document.querySelector('.file[aria-label="src/widget-01.tsx"] .gh-compose')`), 'the box is open')
  assert.ok(await ev(withinDiff('.file[aria-label="src/widget-24.tsx"] .file-head')), 'the file chosen after the box wins')
  await shot('file-after-box')

  // Nor may it take back a scroll of the person's own.
  const own = await ev(`(() => {
    const pane = ${diff};
    document.querySelector('[data-anchor="ask-file:src/widget-24.tsx"]').click();
    pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -160 }));
    return pane.scrollTop = 0;
  })()`)
  await sleep(400)
  assert.ok(await ev(`!!document.querySelector('.file[aria-label="src/widget-24.tsx"] .gh-compose')`), 'the second box is open')
  assert.equal(await top(), own, 'the place the person scrolled to stays')

  // What moves nothing leaves the box to come: a caret key and a space in it, and Focus view with no finding to go to.
  assert.ok(await ev(`(() => {
    document.querySelector('[data-anchor="ask-file:src/widget-01.tsx"]').click();
    const box = document.querySelector('.file[aria-label="src/widget-01.tsx"] .gh-compose textarea');
    for (const key of ['ArrowUp', ' ']) box?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    return !!box;
  })()`), 'the box takes the keys')
  await sleep(400)
  assert.ok(await ev(withinDiff('.gh-compose')), 'the box is shown after keys in it')

  // Nor does input that is no new scroll of the diff: a tap, and the press that opened the box (it takes up room above the screen).
  const tap = `head.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }))`
  for (const [n, what, input] of [
    ['24', 'a tap', `ask.click(); ${tap}`],
    ['01', 'the Space that opened it', `ask.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); ask.click()`],
    ['01', 'the tap that opened it', `${tap}; ask.click()`]
  ]) {
    await ev(`(() => {
      const ask = document.querySelector('[data-anchor="ask-file:src/widget-${n}.tsx"]'), head = ask.closest('.file-head');
      ask.focus({ preventScroll: true });
      ask.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      ${input};
      return true;
    })()`)
    await sleep(400)
    assert.ok(await ev(withinDiff('.gh-compose')), 'the box is shown after ' + what)
  }
  await start(0)
  for (const n of ['24', '01']) {
    const focused = await ev(`${diff}.classList.contains('focus')`)
    await ev(`(() => {
      const ask = document.querySelector('[data-anchor="ask-file:src/widget-${n}.tsx"]');
      ask.focus({ preventScroll: true });
      ask.click();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); // leaves the box, so F is no text
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
      return true;
    })()`)
    await wait(`${diff}.classList.contains('focus') !== ${focused}`)
    await sleep(400)
    assert.ok(await ev(withinDiff('.gh-compose')), 'the box is shown after Focus view with nowhere to go')
  }

  const failures = []
  const last = '.file[aria-label="src/widget-24.tsx"] .gh-compose'
  const askLast = `document.querySelector('[data-anchor="ask-file:src/widget-24.tsx"]')`
  const openLast = `${askLast}.focus({ preventScroll: true }); ${askLast}.click()`
  await start(1200)
  const layout = await ev(`(async () => {
    const pane = ${diff}, above = document.createElement('div'), inner = document.createElement('div');
    above.style.height = '160px';
    inner.style.cssText = 'height: 32px; overflow: auto';
    const content = document.createElement('div');
    content.style.height = '120px';
    inner.append(content);
    above.append(inner);
    const [first, , , file] = pane.querySelectorAll('.file');
    first.append(above);
    pane.scrollTop += file.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    await new Promise(requestAnimationFrame);
    ${openLast};
    const y = file.getBoundingClientRect().top;
    const old = pane.scrollTop;
    inner.scrollTop = 60;
    inner.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -120 }));
    inner.scrollTop = 20;
    await new Promise(done => setTimeout(done, 30));
    above.remove();
    pane.scrollTop = old - 160;
    return [old - pane.scrollTop, Math.round(file.getBoundingClientRect().top - y)];
  })()`)
  assert.deepEqual(layout, [160, 0], 'the height correction leaves the code at the same offset')
  await sleep(400)
  if (!await ev(withinDiff(last))) failures.push('an inner wheel followed by an anchored height change')

  for (const [name, before, after] of [
    ['the first move after release', 0, `
      for (const type of ['pointerdown', 'pointerup']) pane.dispatchEvent(new PointerEvent(type, { bubbles: true }));
    `],
    ['a smaller new wheel on the same target', 120, 'wheel(100, first.timeStamp + 80)'],
    ['another equal wheel notch', 100, 'wheel(100, first.timeStamp + 80)'],
    ['a decaying wheel after a box opens', 120, 'wheel(60, first.timeStamp + 80)']
  ]) {
    await ev(`document.querySelector('${last} .composer-close')?.click()`)
    await wait(`!document.querySelector('${last}')`)
    await start(1200)
    const moved = await ev(`(async () => {
      const pane = ${diff};
      const wheel = (deltaY, at) => {
        const e = new WheelEvent('wheel', { bubbles: true, deltaY });
        if (at !== undefined) Object.defineProperty(e, 'timeStamp', { value: at });
        pane.dispatchEvent(e);
        return e;
      };
      const first = ${before} && wheel(${before});
      if (first) {
        const scrolled = new Promise(done => pane.addEventListener('scroll', done, { once: true }));
        pane.scrollTop += 100;
        await scrolled;
      }
      ${openLast};
      const from = pane.scrollTop;
      ${after};
      pane.scrollTop += 100;
      return [from, pane.scrollTop];
    })()`)
    assert.equal(moved[1] - moved[0], 100, name)
    await sleep(400)
    assert.ok(await ev(`!!document.querySelector('${last}')`), name)
    if (Math.abs(await top() - moved[1]) > 3 || await ev(withinDiff(last))) failures.push(name + ': scroll')
    if (await ev(`document.activeElement.matches('${last} textarea')`)) failures.push(name + ': focus')
  }
  const field = `document.querySelector('${last} textarea')`
  const closeLast = async () => {
    await ev(`document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      document.querySelector('${last} .composer-close')?.click()`)
    await wait(`!${field}`)
  }
  await closeLast()
  await start(end)
  const correction = await ev(`(() => {
    const pane = ${diff}, zone = document.querySelector('#card-move-0').closest('.zone-inner');
    pane.scrollTop += zone.getBoundingClientRect().bottom - pane.getBoundingClientRect().top + 120;
    ${openLast};
    const live = document.querySelector('#card-move-0').closest('.zone-inner');
    const top = pane.scrollTop;
    live.style.paddingBottom = (parseFloat(getComputedStyle(live).paddingBottom) + 64) + 'px';
    const resize = new Event('finding-card-resize');
    let first;
    Object.defineProperty(resize, 'detail', { get() {
      pane.scrollTop = top + 20;
      first = pane.scrollTop - top;
      return 'above';
    } });
    live.dispatchEvent(resize);
    return [first, pane.scrollTop - top];
  })()`)
  assert.equal(correction[0], 20, 'the first layout adjustment was applied inside the resize')
  await sleep(400)
  if (correction[1] !== 64) failures.push('the card correction reaches 64px: ' + correction.join(', '))
  if (!await ev(withinDiff(last))) failures.push('the box opens after the card correction')

  const nearLast = async () => {
    await closeLast()
    await start(0)
    await pressGlide(farFile)
  }
  await nearLast()
  const small = await ev(`(() => {
    const pane = ${diff};
    ${openLast};
    pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 4 }));
    return pane.scrollTop += 4;
  })()`)
  await sleep(400)
  assert.ok(await ev(`(() => {
    const box = ${field}.getBoundingClientRect(), pane = ${diff}.getBoundingClientRect();
    return box.bottom > pane.top && box.top < pane.bottom;
  })()`), 'the small wheel leaves the textarea on screen')
  if (await top() !== small || await ev(`document.activeElement === ${field}`)) failures.push('a small wheel with the box still in view')

  await closeLast()
  await start(0)
  await ev(`(() => {
    const controls = document.createElement('div');
    controls.id = 'other-fields';
    controls.style.cssText = 'position:fixed;top:200px;left:500px';
    controls.innerHTML = '<input tabindex="2">';
    document.body.append(controls);
    ${openLast};
    ${field}.tabIndex = 1;
  })()`)
  await wait(`document.activeElement === ${field}`)
  await key('Tab', 'Tab')
  await wait(`document.activeElement === document.querySelector('#other-fields input')`)
  const other = await top()
  await sleep(400)
  if (await top() !== other || !await ev(`document.activeElement === document.querySelector('#other-fields input')`)) failures.push('Tab kept the other input and its place')
  await ev(`document.querySelector('#other-fields').remove()`)

  await closeLast()
  const clamped = await ev(`(async () => {
    const pane = ${diff}, tail = document.createElement('div');
    tail.style.height = '1000px';
    pane.append(tail);
    pane.scrollTop = pane.scrollHeight;
    await new Promise(requestAnimationFrame);
    document.querySelector('[data-anchor="ask-file:src/widget-01.tsx"]').click();
    const before = pane.scrollTop;
    tail.remove();
    return before - pane.scrollTop;
  })()`)
  assert.ok(clamped >= 500, 'the browser clamps the bottom after only layout changes')
  await sleep(400)
  if (!await ev(withinDiff('.file[aria-label="src/widget-01.tsx"] .gh-compose'))) failures.push('a bottom clamp kept the show request')

  await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.querySelector('.gh-compose .composer-close').click()`)
  await wait(`!document.querySelector('.gh-compose')`)
  await key('s', 'KeyS')
  await wait(`!!document.querySelector('.monaco-diff-editor.side-by-side')`)
  await nearLast()
  const after = await ev(`(async () => {
    ${openLast};
    const pane = ${diff}, box = ${field}.closest('.gh-compose');
    box.style.display = 'none';
    await new Promise(done => setTimeout(done, 190));
    pane.scrollTop -= 100;
    await new Promise(done => setTimeout(done, 50));
    box.style.display = '';
    return pane.scrollTop;
  })()`)
  await sleep(200)
  if (await ev(`document.activeElement === ${field}`) || await top() !== after) failures.push('a late Split box after the reader left')

  const latePath = 'src/waiting.tsx'
  const lateField = `document.querySelector('.file[aria-label="${latePath}"] .gh-compose textarea')`
  const bundle = `performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/.shots/main.js').name`
  await closeLast()
  await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js');
    const create = editor.createDiffEditor;
    editor.createDiffEditor = (host, ...args) => {
      const diff = create(host, ...args);
      if (host.closest('.file')?.ariaLabel === '${latePath}') {
        const ready = diff.onDidUpdateDiff;
        diff.onDidUpdateDiff = fn => ready(() => setTimeout(fn, 6900));
      }
      return diff;
    };
    const review = JSON.parse(__text);
    review.files.push({ ...review.files.find(f => f.path === 'src/widget-24.tsx'), path: '${latePath}' });
    __replace(JSON.stringify(review));
  })()`)
  await wait(`!!document.querySelector('.file[aria-label="${latePath}"]')`)
  const held = await ev(`(async () => {
    const main = await import(${bundle});
    main.hub.compose('${latePath}', { side: 'RIGHT', line: 169 }, undefined, undefined, 'ask');
    main.holdDiff();
    return !!main.restore?.anchor;
  })()`)
  assert.equal(held, true, 'a real restore waits for the Split diff')
  await sleep(6200)
  assert.ok(await ev(`(async () => !!(await import(${bundle})).restore?.anchor)()`), 'restoration outlasts the old reveal deadline')
  await sleep(1500)
  assert.ok(await ev(`!!${lateField}?.getBoundingClientRect().height`), 'the Split textarea has height once laid out')
  if (!await ev(withinDiff(`.file[aria-label="${latePath}"] .gh-compose`))) failures.push('the box is visible after the long restore')
  if (!await ev(`document.activeElement === ${lateField}`)) failures.push('the box takes focus after the long restore')
  const picture = '#ght-seed-thread [data-anchor^="pic."]'
  const firstBox = '.file[aria-label="src/widget-01.tsx"] .gh-compose'
  await press(`.file[aria-label="${latePath}"] .gh-compose .composer-close`)
  await wait(`!${lateField}`)
  await ev(`(() => {
    __handlers['gh.picture'] = () => new Promise(done => { __gh.finishPicture = done });
    __gh.threads().find(t => t.id === 'seed-thread').comments[0].body += ${JSON.stringify('\n\n![Widget](https://github.com/user-attachments/assets/aaaaaaaa-1111-4111-8111-111111111111)')};
    document.querySelector('[data-anchor="btn.ghRefresh"]').click();
  })()`)
  await start(0)
  await press('#tab-conversation')
  await pressGlide(thread)
  await wait(`!!__gh.finishPicture && !!document.querySelector('${picture}')`)
  const cardHeight = () => ev(`document.querySelector('${picture}').closest('.zone-inner').offsetHeight`)
  const beforePicture = await cardHeight()
  await ev(`(async () => {
    const main = await import(${bundle});
    document.querySelector('[data-anchor="ask-file:src/widget-01.tsx"]').focus({ preventScroll: true });
    main.hub.compose('src/widget-01.tsx', undefined, undefined, undefined, 'ask');
    const pane = ${diff}, link = document.querySelector('${picture}'), replace = link.replaceChildren.bind(link);
    link.replaceChildren = (...children) => {
      replace(...children);
      pane.scrollTop -= 20;
    };
    __gh.finishPicture({ data: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"/>') });
  })()`)
  await wait(`!!document.querySelector('${picture} img')`)
  assert.ok(await cardHeight() > beforePicture, 'the late attachment grew its card')
  await sleep(400)
  if (!await ev(withinDiff(firstBox))) failures.push('late picture layout keeps the box request')
  for (const away of [5000, 31_000]) {
    await closeLast()
    await start(1200)
    const place = await ev(`(async () => {
      const now = Date.now, pane = ${diff};
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      ${openLast};
      const top = pane.scrollTop, focused = document.activeElement;
      await new Promise(done => setTimeout(done, 200));
      Date.now = () => now() + ${away};
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      try {
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        return { moved: pane.scrollTop !== top, kept: document.activeElement === focused, focused: document.activeElement === ${field} };
      } finally { Date.now = now }
    })()`)
    assert.ok(await ev(`!!${field}`), 'the requested box is open')
    if (away < 30_000) {
      if (!place.focused || !await ev(withinDiff(last))) failures.push('a short absence still reveals and focuses the box')
    } else if (place.moved || !place.kept) failures.push('an old box request cannot move the page or keyboard on return')
  }
  assert.deepEqual(failures, [], 'the view follows the reading place, regardless of input')
  console.log('PASS far-targets')
}
