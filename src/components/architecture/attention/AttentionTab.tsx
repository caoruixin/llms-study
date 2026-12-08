import { lazy, Suspense, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LESSON_MODE_COPY } from '../../../data/attentionLesson'
import { ATTENTION_MODES, GUIDE_PARAMS, LAB_PARAMS, hasOtherModeParams, resolveAttentionRoute, switchMode, withoutOtherMode, type AttentionMode } from '../../../lib/attention/routeState'
import GuidedLesson from './GuidedLesson'
import './attention.css'

// The Lab is fetched only when the Lab is shown; three.js only when the Lab's 3D scene is asked for (`view=3d`).
const AttentionLab = lazy(() => import('./lab/AttentionLab'))

const OWN_PARAMS: Record<AttentionMode, readonly string[]> = { guide: GUIDE_PARAMS, lab: LAB_PARAMS }

/** The params a mode owns, copied out of a URL (for the in-page memory of each mode's last state). */
function ownParams(params: URLSearchParams, mode: AttentionMode): URLSearchParams {
  const own = new URLSearchParams()
  for (const key of OWN_PARAMS[mode]) {
    const value = params.get(key)
    if (value) own.set(key, value)
  }
  return own
}

/**
 * The Attention tab: a Guide | Lab switch, then the Guided lesson or the Lab.
 * Which one a URL shows is decided by `resolveAttentionRoute`; this component only keeps the URL honest:
 *   · in the Lab the URL always carries `mode=lab`, because the Lab rewrites `trace` / `frame` on its own and a
 *     Lab back at frame 0 would otherwise read as the bare tab (and bounce to the Guide on the next render);
 *   · in the Guide, Lab params left over from a bookmark are dropped.
 * Both are `replace` writes. Switching modes pushes one history entry, so Back returns to the lesson step.
 */
export default function AttentionTab() {
  const [params, setParams] = useSearchParams()
  const route = resolveAttentionRoute(params)
  const mode = route.mode
  const stale = hasOtherModeParams(params, mode)
  const unnamedLab = mode === 'lab' && !route.explicit

  useEffect(() => {
    if (unnamedLab) setParams(current => switchMode(current, 'lab'), { replace: true })
    else if (stale) setParams(current => withoutOtherMode(current, mode), { replace: true })
  }, [unnamedLab, stale, mode, setParams])

  // Each mode's last params, so the switch restores the lesson step (or the Lab's mechanism and frame).
  const memory = useRef<Partial<Record<AttentionMode, URLSearchParams>>>({})
  useEffect(() => {
    memory.current[mode] = ownParams(params, mode)
  }, [params, mode])

  const open = (next: AttentionMode) => {
    if (next === mode) return
    memory.current[mode] = ownParams(params, mode)
    setParams(switchMode(params, next, memory.current[next]))
  }

  return (
    <div className="arch-attn" data-testid="attn-root" data-mode={mode}>
      <div className="arch-attn-modes" role="group" aria-label="Guide or Lab" data-testid="attn-mode-switch">
        {ATTENTION_MODES.map(item => (
          <button key={item} type="button" className="arch-attn-mode" data-testid={`attn-mode-${item}`} aria-pressed={mode === item} onClick={() => open(item)}>
            <strong>
              {LESSON_MODE_COPY[item].label} <span>· {LESSON_MODE_COPY[item].chinese}</span>
            </strong>
            <small>{LESSON_MODE_COPY[item].line}</small>
          </button>
        ))}
      </div>
      {mode === 'guide' ? (
        <GuidedLesson />
      ) : (
        <Suspense fallback={<div className="arch-box">Loading Attention laboratory…</div>}>
          <AttentionLab />
        </Suspense>
      )}
    </div>
  )
}
