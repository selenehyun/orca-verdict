import { assert, test } from 'orca/testing'
import { accentPalette, asColor, COLORS, contrast, paletteOf, paletteVars, PALETTES } from './palette'

test('every cursor colour keeps its words readable: ink on fill, deep on white, fill on the dark theme, all ≥ 4.5:1', () => {
  assert.ok(COLORS.length >= 6)
  for (const [name, p] of Object.entries(PALETTES)) {
    assert.ok(contrast(p.ink, p.fill) >= 4.5, `${name} ink on fill ${contrast(p.ink, p.fill).toFixed(2)}`)
    assert.ok(contrast(p.deep, '#ffffff') >= 4.5, `${name} deep on white ${contrast(p.deep, '#ffffff').toFixed(2)}`)
    assert.ok(contrast(p.fill, '#1e1e1e') >= 4.5, `${name} fill on dark ${contrast(p.fill, '#1e1e1e').toFixed(2)}`)
  }
})

test('the theme accent becomes a readable palette; no accent falls back to purple; unknown values are purple', () => {
  for (const accent of ['#3b82f6', '#7c6fd6', '#111827', '#fde047', 'rgb(16, 185, 129)']) {
    const p = accentPalette(accent)!
    assert.ok(contrast(p.ink, p.fill) >= 4.5, `${accent}: ink ${contrast(p.ink, p.fill).toFixed(2)}`)
    assert.ok(contrast(p.deep, '#ffffff') >= 4.5, `${accent}: deep ${contrast(p.deep, '#ffffff').toFixed(2)}`)
    assert.ok(contrast(p.fill, '#1e1e1e') >= 4.5, `${accent}: fill ${contrast(p.fill, '#1e1e1e').toFixed(2)}`)
  }
  assert.deepEqual(paletteOf('accent'), PALETTES.purple)
  assert.deepEqual(paletteOf('accent', 'not a colour'), PALETTES.purple)
  assert.equal(asColor('chartreuse'), 'purple')
  assert.deepEqual(paletteVars(PALETTES.purple), { '--agent': '167, 139, 250', '--agent-ink': '27, 20, 51', '--agent-deep': '109, 40, 217' })
})
