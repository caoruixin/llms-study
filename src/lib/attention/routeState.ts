// Which experience the Attention tab shows for a URL: the Guided lesson or the Lab. Pure: no React, no router.
//
// Order of the rules:
//   1. `mode=guide|lab` wins.
//   2. `lesson` present → Guide.
//   3. any of `mechanism`, `compare`, `head`, `head2`, `view` present, or a `frame` that resolves to > 0 → Lab.
//      (`view=3d` asks for the 3D scene; `view=2d` is the default renderer spelled out. Both mark a Lab link.)
//   4. otherwise → Guide. This includes the bare tab and `trace=2&frame=0`, which is only what the Lab writes back
//      for its own default state — a bookmark of it must land on the Guide.
// Every link written before the Guide existed therefore still opens the Lab in the same state.
//
// This module is imported by the page itself (not only by the lazy tab), so it deliberately does not import the
// Lab engine: the three Lab facts it needs are restated below and pinned to engine.ts by routeState.test.ts.

/** engine.ts `TRACE_VERSION`. */
export const LAB_TRACE_VERSION = '2'
/** engine.ts `LAST_FRAME`: the last frame of a Trace v2 link. */
export const LAB_LAST_FRAME = 47
/** A link without `trace=2` is a five-stage legacy link; engine.ts migrates frames 0…39 and reads the rest as 0. */
export const LAB_LAST_LEGACY_FRAME = 39

/**
 * True when the Lab would open `frame` (as `frameFromUrl` reads it) on anything but its first frame.
 * A migrated legacy frame is 0 only for frame 0, so "greater than 0" needs no stage table here.
 */
export function labFrameIsPastStart(frame: string | null, trace: string | null): boolean {
  if (frame === null) return false
  const n = Number(frame)
  if (!Number.isInteger(n) || n < 1) return false
  return n <= (trace === LAB_TRACE_VERSION ? LAB_LAST_FRAME : LAB_LAST_LEGACY_FRAME)
}

export type AttentionMode = 'guide' | 'lab'
export const ATTENTION_MODES: readonly AttentionMode[] = ['guide', 'lab']

/**
 * Params owned by the Guide: chapter (1-based), step (1-based), query token (1-based, t1…t6), head (0-based, H0…H3),
 * and — only on the steps that declare them (lessonSteps.ts) — `m`, the mechanism selected inside a chapter-3 family
 * step, and `n`, the step's own number (prompt length, window size, top-k).
 * `m` is deliberately not the Lab's `mechanism`: that one is a Lab marker, and a Guide URL must never carry it.
 */
export const GUIDE_PARAMS = ['lesson', 'step', 'q', 'h', 'm', 'n'] as const
/** Params owned by the Lab (unchanged from before the Guide existed). */
export const LAB_PARAMS = ['mechanism', 'compare', 'trace', 'frame', 'view', 'head', 'head2'] as const
/** Lab params whose presence alone says "this link is about the Lab". `trace` / `frame` are judged by the frame. */
const LAB_MARKERS = ['mechanism', 'compare', 'head', 'head2', 'view'] as const

export type AttentionRouteReason = 'mode' | 'lesson' | 'lab-param' | 'lab-frame' | 'default'
export interface AttentionRoute {
  mode: AttentionMode
  /** Which rule decided. */
  reason: AttentionRouteReason
  /** True when the URL names the mode itself (`mode=`), so later in-mode URL writes cannot change the answer. */
  explicit: boolean
}

const present = (params: URLSearchParams, key: string): boolean => {
  const value = params.get(key)
  return value !== null && value !== ''
}

export function isAttentionMode(value: string | null | undefined): value is AttentionMode {
  return value === 'guide' || value === 'lab'
}

export function resolveAttentionRoute(params: URLSearchParams): AttentionRoute {
  const requested = params.get('mode')
  if (isAttentionMode(requested)) return { mode: requested, reason: 'mode', explicit: true }
  if (present(params, 'lesson')) return { mode: 'guide', reason: 'lesson', explicit: false }
  if (LAB_MARKERS.some(key => present(params, key))) return { mode: 'lab', reason: 'lab-param', explicit: false }
  if (labFrameIsPastStart(params.get('frame'), params.get('trace'))) return { mode: 'lab', reason: 'lab-frame', explicit: false }
  return { mode: 'guide', reason: 'default', explicit: false }
}

// Canonical key order: the same order `TAB_PARAMS.attention` keeps, so a tab round trip does not reshuffle a URL.
const ORDER: readonly string[] = ['tab', 'mode', ...GUIDE_PARAMS, ...LAB_PARAMS, 'from', 'back']
function ordered(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams()
  for (const key of ORDER) {
    const value = params.get(key)
    if (value !== null && value !== '') next.set(key, value)
  }
  for (const [key, value] of params) if (!ORDER.includes(key) && !next.has(key)) next.set(key, value)
  return next
}

/**
 * Params for showing `to`. The OTHER mode's params are removed, so the Lab's `trace` / `frame` never linger in a
 * Guide URL and the lesson's `step` never lingers in a Lab URL; `from` (and anything this module does not own) is
 * kept. `mode` is written explicitly: the Lab rewrites `trace` / `frame` on its own, and without `mode=lab` a Lab
 * at its default state would be indistinguishable from the bare tab. `remembered` is the target mode's last params
 * (in-page memory); a value already in `params` wins over it. Neither input is mutated.
 */
export function switchMode(params: URLSearchParams, to: AttentionMode, remembered?: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params)
  const own = to === 'guide' ? GUIDE_PARAMS : LAB_PARAMS
  const other = to === 'guide' ? LAB_PARAMS : GUIDE_PARAMS
  for (const key of other) next.delete(key)
  for (const key of own) {
    if (present(next, key)) continue
    const value = remembered?.get(key)
    if (value) next.set(key, value)
    else next.delete(key)
  }
  next.set('tab', 'attention')
  next.set('mode', to)
  return ordered(next)
}

/** The URL with the other mode's params (and an unrecognised `mode` value) removed; no `mode` is added. */
export function withoutOtherMode(params: URLSearchParams, mode: AttentionMode): URLSearchParams {
  const next = new URLSearchParams(params)
  for (const key of mode === 'guide' ? LAB_PARAMS : GUIDE_PARAMS) next.delete(key)
  if (!isAttentionMode(next.get('mode'))) next.delete('mode')
  return ordered(next)
}

/** True when the URL carries params that belong to the other mode, or a `mode` value that names no mode. */
export function hasOtherModeParams(params: URLSearchParams, mode: AttentionMode): boolean {
  if (params.has('mode') && !isAttentionMode(params.get('mode'))) return true
  return (mode === 'guide' ? LAB_PARAMS : GUIDE_PARAMS).some(key => params.has(key))
}

export interface LabLinkOptions {
  compare?: string
  /** Trace v2 frame (0…47). */
  frame?: number
  /** `3d` opts into the three.js scene; `2d` is the default and is accepted as a no-op. */
  view?: '2d' | '3d'
  head?: number
  head2?: number
  /** Context only: the catalog model or storyline beat the link was opened from. */
  from?: string
  /** Context only: the evolution tab's state to return to (architectureUrl.ts `evolutionReturn`). */
  back?: string
}

/** Router path (inside the HashRouter) that opens the Lab, optionally on a mechanism and frame. */
export function labHref(mechanism?: string, options: LabLinkOptions = {}): string {
  const next = new URLSearchParams()
  next.set('tab', 'attention')
  next.set('mode', 'lab')
  if (mechanism) next.set('mechanism', mechanism)
  if (options.compare) next.set('compare', options.compare)
  if (options.frame !== undefined && Number.isInteger(options.frame) && options.frame >= 0) {
    next.set('trace', LAB_TRACE_VERSION)
    next.set('frame', String(options.frame))
  }
  if (options.view) next.set('view', options.view)
  if (options.head !== undefined) next.set('head', String(options.head))
  if (options.head2 !== undefined) next.set('head2', String(options.head2))
  if (options.from) next.set('from', options.from)
  if (options.back) next.set('back', options.back)
  return `/architecture?${next.toString()}`
}

export interface GuideLinkOptions {
  /** Chapter, 1-based. */
  lesson?: number
  /** Step, 1-based. */
  step?: number
  /** Query token, 1-based (t1…t6). */
  q?: number
  /** Head, 0-based (H0…H3). */
  h?: number
  /** Mechanism selected inside a chapter-3 family step. */
  m?: string
  /** The step's own number: prompt length, window size or top-k. */
  n?: number
  /** Context only: the catalog model the link was opened from. A family step shows a "Back to" link for it. */
  from?: string
  /** Context only: the evolution tab's state that "Back to" returns to (architectureUrl.ts `evolutionReturn`). */
  back?: string
}

/** Router path that opens the Guide. `lesson` is always written: it is what marks a Guide URL. */
export function guideHref(options: GuideLinkOptions = {}): string {
  const next = new URLSearchParams()
  next.set('tab', 'attention')
  next.set('lesson', String(options.lesson ?? 1))
  if (options.step !== undefined) next.set('step', String(options.step))
  if (options.q !== undefined) next.set('q', String(options.q))
  if (options.h !== undefined) next.set('h', String(options.h))
  if (options.m) next.set('m', options.m)
  if (options.n !== undefined) next.set('n', String(options.n))
  if (options.from) next.set('from', options.from)
  if (options.back) next.set('back', options.back)
  return `/architecture?${next.toString()}`
}
