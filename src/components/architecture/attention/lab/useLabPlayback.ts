import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { isMechanism } from '../../../../data/architectureTerms'
import type { MechanismId } from '../../../../data/architectureTypes'
import { LAST_FRAME, PHASES, TRACE_VERSION, frameFromUrl } from '../../../../lib/attention/engine'
import { classifyUrlChange, frameOf, labUrlSignature, needsWriteBack, nextFrame, stageOf, tokenOf, writeStillValid, writeTokenOf } from '../../../../lib/attention/playback'

/** One stage takes this long at 1× when Auto is on. */
export const STAGE_MS = 3000
export const SPEEDS = [0.5, 1, 2] as const
export type LabView = '2d' | '3d'

/**
 * The within-stage progress of Auto (0…1). It changes ~30 times a second while Auto runs, so it is a tiny store
 * rather than React state: only the progress bar and the 3D scene subscribe, and the panels do not re-render.
 */
export interface ProgressStore {
  get: () => number
  set: (value: number) => void
  subscribe: (listener: () => void) => () => void
}
function createProgressStore(): ProgressStore {
  let value = 0
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: next => {
      if (next === value) return
      value = next
      listeners.forEach(listener => listener())
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

const clampFrame = (frame: number) => Math.max(0, Math.min(LAST_FRAME, frame))

export interface LabPlayback {
  id: MechanismId
  compare: MechanismId | undefined
  /** The panels on screen: the primary mechanism, then the compared one. */
  ids: readonly MechanismId[]
  frame: number
  t: number
  stage: number
  auto: boolean
  speed: number
  reducedMotion: boolean
  /** What the URL asks for. */
  requestedView: LabView
  /** What is shown: 3D only when requested and WebGL works. */
  view: LabView
  webglFailed: boolean
  cameraReset: number
  progress: ProgressStore
  /** Head focus of panel 0 / panel 1 (`head` / `head2`), or null for "all heads". */
  focusOf: (panel: number) => number | null
  canPrev: boolean
  canNext: boolean
  /** Sets one Lab param and saves the current frame with it. An empty value removes the param. */
  update: (key: string, value: string) => void
  /** Jumps to a frame and stops Auto. */
  seek: (frame: number) => void
  /** One stage back / forward, skipping stages that are empty for every panel shown. */
  step: (dir: 1 | -1) => void
  /** Same stage of the previous / next token. */
  stepToken: (dir: 1 | -1) => void
  /** Stage 0…5 of the current token. */
  goToStage: (stage: number) => void
  /** Same stage of token `t`. */
  goToToken: (t: number) => void
  toggleAuto: () => void
  setSpeed: (speed: number) => void
  setMechanism: (id: MechanismId) => void
  setCompare: (id: MechanismId | '') => void
  setView: (view: LabView) => void
  setFocus: (panel: number, head: number | null) => void
  /** Opens a mechanism at a frame in one URL write (the "Start with plain attention" affordance). */
  open: (id: MechanismId, frame: number) => void
  resetCamera: () => void
  reportWebglFailure: () => void
}

let writeCounter = 0
/** A token no other write, page load or tab will produce. */
const newWriteToken = () => `lab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${++writeCounter}`

/**
 * The Lab's playhead, its URL, and Auto.
 *
 * URL reconciliation (the rules live in lib/attention/playback.ts, with tests):
 *   · The playhead is local state so scrubbing is immediate. 400 ms after it stops changing it is written to the
 *     URL once (`replace`), because WebKit limits how often history may be written.
 *   · When the Lab's state in the URL changes — mechanism, compare, trace, frame, view, head or head2, not just the
 *     frame — it is either the Lab's own write arriving, or an external navigation (Back / Forward, a link, a
 *     pasted hash). Every own write carries a unique token in the history entry's state; a URL without a pending
 *     token is external. An external navigation wins: the playhead moves to the URL's frame DURING that render,
 *     Auto stops, and a write still pending is dropped (its timer is cleared, and it re-checks the URL before
 *     firing in any case).
 *
 * History of this code:
 *   · "Last URL seen" used to be a ref mutated during render; React StrictMode's second render then saw "nothing
 *     changed" and dropped the sync (dev only). It is React state now, updated by a render-phase `setState`, and
 *     the pending-token set is only mutated after commit, so a render is pure.
 *   · It used to compare only `trace:frame`. A link to the same frame number with another mechanism or comparison
 *     was therefore not seen as a navigation, the local playhead stayed, and the pending write then overwrote the
 *     link (QA-P0-01). It compares the whole Lab state now.
 */
export function useLabPlayback(): LabPlayback {
  const [params, setParams] = useSearchParams()
  const raw = params.get('mechanism'), rawCompare = params.get('compare')
  const id: MechanismId = isMechanism(raw) ? raw : 'gqa'
  const compare = isMechanism(rawCompare) && rawCompare !== id ? rawCompare : undefined
  const ids = useMemo<readonly MechanismId[]>(() => (compare ? [id, compare] : [id]), [id, compare])

  const routeFrame = frameFromUrl(params.get('frame'), params.get('trace'), id)
  const signature = labUrlSignature(params)
  const token = writeTokenOf(useLocation().state)
  const [auto, setAuto] = useState(false)
  const [sync, setSync] = useState({ observed: signature, playhead: routeFrame })
  /** Tokens of the Lab's own URL writes that have not arrived yet. Mutated only outside render. */
  const pendingWrites = useRef(new Set<string>())
  const change = classifyUrlChange(sync.observed, signature, token, pendingWrites.current)
  const frame = change === 'external' ? routeFrame : sync.playhead
  // Reconcile before committing effects from the old playhead: an external navigation wins and stops Auto.
  if (change !== 'none') setSync({ observed: signature, playhead: frame })
  if (change === 'external' && auto) setAuto(false)
  const observedSignature = useRef(signature)
  useLayoutEffect(() => {
    // After commit: an own write has now been seen once; an external navigation invalidates every pending write.
    if (token !== null && pendingWrites.current.has(token)) pendingWrites.current.delete(token)
    else if (signature !== observedSignature.current) pendingWrites.current.clear()
    observedSignature.current = signature
  }, [signature, token])

  const [speed, setSpeed] = useState(1)
  const [cameraReset, setCameraReset] = useState(0)
  const [webglFailed, setWebglFailed] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const progress = useRef<ProgressStore>()
  if (!progress.current) progress.current = createProgressStore()
  const clock = useRef({ frame, progress: 0 })

  const requestedView: LabView = params.get('view') === '3d' ? '3d' : '2d'
  const view: LabView = requestedView === '3d' && !webglFailed ? '3d' : '2d'

  // The latest values, for callbacks that must stay referentially stable (the panels are memoised).
  const latest = useRef({ frame, ids, auto })
  latest.current = { frame, ids, auto }

  /**
   * One URL write by the Lab. `build` edits a copy of the current params; the write is remembered as the Lab's own
   * only if it changes the Lab's state (a no-op write never arrives as a change, and must not linger as pending).
   */
  const writeUrl = useCallback((build: (next: URLSearchParams) => void) => {
    const writeToken = newWriteToken()
    setParams(current => {
      const next = new URLSearchParams(current)
      build(next)
      if (labUrlSignature(next) !== observedSignature.current) pendingWrites.current.add(writeToken)
      return next
    }, { replace: true, state: { labWrite: writeToken } })
  }, [setParams])
  const setFrame = useCallback((value: number) => setSync(current => ({ ...current, playhead: clampFrame(value) })), [])

  const update = useCallback((key: string, value: string) => {
    writeUrl(next => {
      if (value) next.set(key, value)
      else next.delete(key)
      next.set('trace', TRACE_VERSION)
      next.set('frame', String(latest.current.frame))
    })
  }, [writeUrl])

  useEffect(() => {
    if (!needsWriteBack(frame, routeFrame, params.get('trace'), TRACE_VERSION)) return
    // Coalesce scrubbing/rapid stepping; WebKit limits history writes per time window.
    // The scene clock stays immediate. A navigation in the meantime clears this timer (the effect re-runs with the
    // adopted frame and has nothing to write); the check below is the second line of defence.
    const scheduledHash = window.location.hash, scheduledSignature = signature
    const timer = window.setTimeout(() => {
      if (!writeStillValid(scheduledSignature, observedSignature.current, scheduledHash, window.location.hash)) return
      writeUrl(next => {
        next.set('trace', TRACE_VERSION)
        next.set('frame', String(frame))
      })
    }, 400)
    return () => window.clearTimeout(timer)
  }, [frame, routeFrame, params, signature, writeUrl])

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const listener = () => setReducedMotion(media.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [])
  useEffect(() => {
    const pause = () => { if (document.hidden) setAuto(false) }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])

  // Auto: one stage every STAGE_MS / speed. Off by default and never started by the page itself.
  useEffect(() => {
    const store = progress.current!
    if (clock.current.frame !== frame) { clock.current = { frame, progress: 0 }; store.set(0) }
    if (!auto) return
    const advance = () => {
      const next = nextFrame(ids, frame, 1)
      if (next === frame) setAuto(false)
      else setFrame(next)
    }
    if (reducedMotion) {
      // No animated progress: the state changes in one instant step when the time is up.
      const timer = window.setTimeout(advance, (STAGE_MS / speed) * (1 - clock.current.progress))
      return () => window.clearTimeout(timer)
    }
    let raf = 0, previous = performance.now(), lastPaint = 0
    const tick = (now: number) => {
      clock.current.progress = Math.min(1, clock.current.progress + ((now - previous) * speed) / STAGE_MS)
      previous = now
      if (now - lastPaint >= 30 || clock.current.progress === 1) { store.set(clock.current.progress); lastPaint = now }
      if (clock.current.progress >= 1) { advance(); return }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [auto, frame, speed, ids, reducedMotion, setFrame])

  const seek = useCallback((value: number) => { setAuto(false); setFrame(value) }, [setFrame])
  const step = useCallback((dir: 1 | -1) => seek(nextFrame(latest.current.ids, latest.current.frame, dir)), [seek])
  const stepToken = useCallback((dir: 1 | -1) => {
    const now = latest.current.frame, target = tokenOf(now) + dir
    if (target >= 0 && target * PHASES <= LAST_FRAME) seek(frameOf(target, stageOf(now)))
  }, [seek])
  const goToStage = useCallback((stage: number) => seek(frameOf(tokenOf(latest.current.frame), stage)), [seek])
  const goToToken = useCallback((token: number) => seek(frameOf(token, stageOf(latest.current.frame))), [seek])
  const toggleAuto = useCallback(() => {
    const now = latest.current
    // Starting at the end replays from the beginning.
    if (!now.auto && nextFrame(now.ids, now.frame, 1) === now.frame) {
      clock.current = { frame: 0, progress: 0 }
      progress.current!.set(0)
      setFrame(0)
    }
    setAuto(value => !value)
  }, [setFrame])

  const setMechanism = useCallback((next: MechanismId) => { setAuto(false); update('mechanism', next) }, [update])
  const setCompare = useCallback((next: MechanismId | '') => update('compare', next), [update])
  const setView = useCallback((next: LabView) => update('view', next === '3d' ? '3d' : ''), [update])
  const setFocus = useCallback((panel: number, head: number | null) => update(panel ? 'head2' : 'head', head === null ? '' : String(head)), [update])
  const open = useCallback((next: MechanismId, target: number) => {
    const value = clampFrame(target)
    setAuto(false)
    setFrame(value)
    writeUrl(result => {
      result.set('mechanism', next)
      result.set('trace', TRACE_VERSION)
      result.set('frame', String(value))
    })
  }, [writeUrl, setFrame])
  const resetCamera = useCallback(() => setCameraReset(value => value + 1), [])
  const reportWebglFailure = useCallback(() => setWebglFailed(true), [])

  const head = params.get('head'), head2 = params.get('head2')
  const focusOf = useCallback((panel: number) => {
    const value = panel ? head2 : head
    return value !== null && /^[0-3]$/.test(value) ? Number(value) : null
  }, [head, head2])

  return {
    id, compare, ids, frame, t: tokenOf(frame), stage: stageOf(frame), auto, speed, reducedMotion, requestedView, view, webglFailed, cameraReset,
    progress: progress.current, focusOf,
    canPrev: nextFrame(ids, frame, -1) !== frame, canNext: nextFrame(ids, frame, 1) !== frame,
    update, seek, step, stepToken, goToStage, goToToken, toggleAuto, setSpeed, setMechanism, setCompare, setView, setFocus, open, resetCamera, reportWebglFailure,
  }
}
