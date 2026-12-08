// Stepping through the Lab's 48 frames (8 tokens × 6 stages). Pure: no React, no engine import beyond constants.
//
// A stage can be EMPTY for a mechanism — dense attention has no Route step, for example (see captions.ts). Stepping
// and auto-play skip a stage only when it is empty for EVERY panel on screen, so compare mode keeps one shared
// clock: GQA next to DSA still stops at Route, because DSA has work to do there. A deep link to an empty frame
// still opens that frame; skipping only applies to moving on from wherever the playhead is.
import type { MechanismId } from '../../data/architectureTypes'
import { LAST_FRAME, PHASES, TOKENS } from './engine'
import { stageIsEmpty } from './captions'

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

/** The frame of token `t` (0-based) at `stage` (0-based), clamped to the trace. */
export function frameOf(t: number, stage: number): number {
  return clamp(Math.trunc(t), 0, TOKENS.length - 1) * PHASES + clamp(Math.trunc(stage), 0, PHASES - 1)
}
export const tokenOf = (frame: number): number => Math.floor(frame / PHASES)
export const stageOf = (frame: number): number => frame % PHASES

/** True when every panel shown has nothing to do at this frame's stage. */
export function frameIsSkipped(ids: readonly MechanismId[], frame: number): boolean {
  return ids.length > 0 && ids.every(id => stageIsEmpty(id, stageOf(frame)))
}

/**
 * The next frame in direction `dir` (+1 / −1), skipping frames that are empty for every panel shown.
 * Returns `frame` itself when there is nowhere to go (either end of the trace).
 */
export function nextFrame(ids: readonly MechanismId[], frame: number, dir: 1 | -1): number {
  for (let candidate = frame + dir; candidate >= 0 && candidate <= LAST_FRAME; candidate += dir) {
    if (!frameIsSkipped(ids, candidate)) return candidate
  }
  return frame
}

// ── URL reconciliation ──────────────────────────────────────────────────────────────────────────────────────────
// The Lab keeps its playhead locally and writes it to the URL a moment later. So when the URL changes, the Lab has
// to know whether that is its own write coming back (keep the local playhead) or someone else's navigation — a
// link, a pasted hash, Back / Forward — in which case the URL wins and any write still pending must be dropped.
//
// "Changed" means the Lab's OWN state changed: mechanism, compare, trace, frame, view, head, head2. Comparing only
// the frame is not enough — a link to the same frame number with another mechanism or comparison is a different
// state, and a pending write of the old playhead must not land on it. Params the Lab does not own (`mode`, `from`,
// `tab`) are ignored, so the tab adding `mode=lab` is not mistaken for a navigation.
//
// "Own" is decided by a token, not by guessing from the URL: every write the Lab makes carries a unique token in
// the history entry's state and remembers it as pending. A URL whose entry carries a pending token is that write
// arriving. Anything else — no token, or a token that already arrived once (Back to an entry the Lab wrote
// earlier) — is external.

/** The params that make up the Lab's state, in a fixed order. */
export const LAB_STATE_KEYS = ['mechanism', 'compare', 'trace', 'frame', 'view', 'head', 'head2'] as const

/** The Lab's state as the URL spells it. Two URLs with the same signature show the same Lab. */
export function labUrlSignature(params: URLSearchParams): string {
  return LAB_STATE_KEYS.map(key => `${key}=${params.get(key) ?? ''}`).join('&')
}

export type UrlChange = 'none' | 'own' | 'external'

/**
 * What a URL means for the playhead.
 *   · `none`     — the Lab's state in the URL is what was last seen: nothing to do.
 *   · `own`      — the Lab's own write arrived: keep the local playhead.
 *   · `external` — a navigation: adopt the URL's frame, stop Auto, drop any pending write.
 */
export function classifyUrlChange(observed: string, incoming: string, token: string | null | undefined, pending: ReadonlySet<string>): UrlChange {
  if (incoming === observed) return 'none'
  return typeof token === 'string' && pending.has(token) ? 'own' : 'external'
}

/** The write token of a history entry's state, if the Lab wrote that entry. */
export function writeTokenOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null
  const token = (state as { labWrite?: unknown }).labWrite
  return typeof token === 'string' ? token : null
}

/**
 * True when the playhead should be written back to the URL: the URL does not already say this frame in the current
 * trace version. (A legacy link is rewritten once, to its migrated frame.)
 */
export function needsWriteBack(frame: number, routeFrame: number, trace: string | null, traceVersion: string): boolean {
  return frame !== routeFrame || trace !== traceVersion
}

/**
 * True when a write scheduled earlier may still fire: the Lab's state in the URL is the one the write was
 * scheduled against. A write must never land on a URL that has since become a different Lab state.
 */
export function writeStillValid(scheduledSignature: string, currentSignature: string, scheduledHash: string, currentHash: string): boolean {
  return scheduledSignature === currentSignature && scheduledHash === currentHash
}
