/** @jsxImportSource ../vendor/react */
// The moving picture in the cursor's settings window (cursor-settings.tsx): it runs the clock of what cursor-scenes.tsx draws.
import { useEffect, useState } from '../vendor/react/react.js'
import type { Feature } from '../src/cursor/cue'
import { H, SCENES, W } from './cursor-scenes'

const MS = 5000

/** Give it `key={of}`: another feature starts from its beginning. */
export function Preview({ of }: { of: Feature | 'newCode' }) {
  const { still, draw } = SCENES[of]
  const [t, setT] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? still : 0))
  useEffect(() => {
    if (t === still) return // reduced motion
    const began = performance.now()
    let frame = requestAnimationFrame(function next(now) {
      setT((Math.max(0, now - began) % MS) / MS)
      frame = requestAnimationFrame(next)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <svg className="cur-stage" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" data-of={of}>{draw(t)}</svg>
}
