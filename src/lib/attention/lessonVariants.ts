// Toy recomputations for chapter 3 of the Guided lesson, on the SAME fixture sentence as chapter 1.
// Pure: no React, no Lab engine — only lesson.ts. Three ideas can be recomputed honestly with a few lines:
//
//   · sharing K/V across heads  — heads of one group read the same K and V; each head keeps its own Q;
//   · a sliding window          — tokens older than W are masked out and the rest renormalised;
//   · top-k selection           — only the k highest-scoring visible tokens are read, the rest renormalised.
//
// Everything else of chapter 3 (latent, summaries, state) shows structure and storage accounting only.
// TEACHING VALUES: these are the chapter-1 numbers pushed through a changed rule. They are not what a model
// trained with that rule would produce, and the lesson says so next to every one of them.
import { buildLesson, softmax, type Lesson, type LessonFixture, type LessonHead } from './lesson'

// ── Sharing K/V ────────────────────────────────────────────────────────────────────────────────────────────────

/** The K/V group a head reads from when `heads` heads share `groups` K/V sets. The Lab engine's `headToKV`. */
export function kvGroupOf(head: number, groups: number, heads: number): number {
  return Math.floor((head * groups) / heads)
}

export interface SharedKvLesson {
  /** Number of K/V sets: 4 (one per head, plain MHA), 2 (GQA-like) or 1 (MQA-like). */
  groups: number
  /** For each head, the group it reads. */
  groupOfHead: number[]
  /** For each group, the heads that read it. */
  headsOfGroup: number[][]
  /** For each group, the head whose W_K / W_V the toy borrows for that group: the group's first head. */
  sourceHead: number[]
  /** The lesson recomputed with the shared projections. `lesson.heads[h].keys` are the group's keys. */
  lesson: Lesson
  /** Numbers stored per token for K and V together: groups × d × 2. */
  storedPerToken: number
}

/**
 * The lesson with K/V shared across heads. Rule of the toy: the heads are split into `groups` equal groups in order
 * (H0·H1 | H2·H3 for two groups), and every head of a group uses the W_K and W_V of the group's FIRST head. Each
 * head keeps its own W_Q. A real model trains its shared K/V projections for sharing; this toy only borrows them.
 */
export function sharedKvLesson(fixture: LessonFixture, groups: number): SharedKvLesson {
  const heads = fixture.heads.length
  if (!Number.isInteger(groups) || groups < 1 || heads % groups !== 0) throw new Error(`Cannot split ${heads} heads into ${groups} equal groups`)
  const groupOfHead = fixture.heads.map((_, h) => kvGroupOf(h, groups, heads))
  const headsOfGroup = Array.from({ length: groups }, (_, g) => groupOfHead.flatMap((group, h) => (group === g ? [h] : [])))
  const sourceHead = headsOfGroup.map(members => members[0])
  const shared: LessonFixture = {
    ...fixture,
    heads: fixture.heads.map((head, h) => ({ ...head, wk: fixture.heads[sourceHead[groupOfHead[h]]].wk, wv: fixture.heads[sourceHead[groupOfHead[h]]].wv })),
  }
  return { groups, groupOfHead, headsOfGroup, sourceHead, lesson: buildLesson(shared), storedPerToken: groups * fixture.dimensions.length * 2 }
}

// ── Reading only part of the visible history ───────────────────────────────────────────────────────────────────

/** A sliding window of `window` tokens ending at the query token `t` (0-based): keeps t−window+1 … t. */
export function windowKeep(length: number, t: number, window: number): boolean[] {
  if (!Number.isInteger(window) || window < 1) throw new Error('Window must be a positive integer')
  return Array.from({ length }, (_, j) => j <= t && j > t - window)
}

/**
 * Top-k selection among the tokens visible to the query at `t`: keeps the `k` highest scores, the earlier token
 * winning a tie (the Lab engine's `topK` order). `k` larger than the number of visible tokens keeps them all.
 */
export function topKKeep(scores: readonly number[], t: number, k: number): boolean[] {
  if (!Number.isInteger(k) || k < 1) throw new Error('k must be a positive integer')
  const chosen = new Set(
    scores
      .map((score, j) => ({ score, j }))
      .filter(item => item.j <= t)
      .sort((a, b) => b.score - a.score || a.j - b.j)
      .slice(0, k)
      .map(item => item.j),
  )
  return scores.map((_, j) => chosen.has(j))
}

export interface RestrictedRow {
  /** Which tokens are read. Future tokens are never read. */
  kept: boolean[]
  /** softmax over the kept tokens only: every other token is exactly 0 and the row sums to 1. */
  weights: number[]
  /** Σ weights[j] × v_j. */
  output: number[]
  /** The weight the unrestricted row gave to tokens that are now unreadable. */
  lostWeight: number
  /** Tokens (0-based) that were visible but are no longer read. */
  dropped: number[]
}

/**
 * One head's row for the query at `t`, reading only the tokens in `keep`: the dropped tokens' scores become −∞
 * (exactly what the causal mask does to future tokens) and softmax renormalises over what is left.
 */
export function restrictedRow(head: LessonHead, t: number, keep: readonly boolean[]): RestrictedRow {
  const row = head.rows[t]
  const kept = row.scaled.map((_, j) => j <= t && Boolean(keep[j]))
  if (!kept.some(Boolean)) throw new Error('At least one visible token must be kept')
  const weights = softmax(row.scaled.map((score, j) => (kept[j] ? score : -Infinity)))
  const output = head.values[0].map((_, dim) => head.values.reduce((sum, v, j) => sum + weights[j] * v[dim], 0))
  const dropped = kept.flatMap((isKept, j) => (!isKept && j <= t ? [j] : []))
  return { kept, weights, output, lostWeight: dropped.reduce((sum, j) => sum + row.weights[j], 0), dropped }
}

// ── Structure only: how tokens are grouped into blocks ─────────────────────────────────────────────────────────

export interface BlockLayout {
  /** Complete blocks, each a list of 0-based token positions. */
  blocks: number[][]
  /** Tokens after the last complete block. */
  tail: number[]
}

/** The first `length` tokens cut into blocks of `size`; what does not fill a block is the tail. */
export function blockLayout(length: number, size: number): BlockLayout {
  if (!Number.isInteger(size) || size < 1 || !Number.isInteger(length) || length < 0) throw new Error('Block layout needs a non-negative length and a positive block size')
  const complete = Math.floor(length / size)
  return {
    blocks: Array.from({ length: complete }, (_, b) => Array.from({ length: size }, (_, i) => b * size + i)),
    tail: Array.from({ length: length % size }, (_, i) => complete * size + i),
  }
}

/** The first `length` tokens cut into chunks of `size`; the last chunk may be shorter (a block that is still filling). */
export function chunked(length: number, size: number): number[][] {
  const { blocks, tail } = blockLayout(length, size)
  return tail.length ? [...blocks, tail] : blocks
}

/**
 * Block sizes of the Lab's teaching fixture, restated here (this module does not load the Lab engine) and pinned
 * to the engine by lessonVariants.test.ts: tokens per summary for CSA / HCA, tokens per selection block for
 * QSA / MSA, and the local window.
 */
export const LAB_BLOCKS = { csa: 2, hca: 4, qsa: 4, msa: 2, window: 3 } as const

export interface SummaryLayout {
  /** One summary entry per completed block of `ratio` tokens. */
  summaries: number[][]
  /** Tokens of the block that is still filling: kept raw until the block completes. */
  pending: number[]
  /** The local window: the last `window` tokens, kept as they are. */
  window: number[]
}

/**
 * What a compress-into-summaries cache holds after `length` tokens: the storage accounting of the Lab engine's
 * `storageRegions` for CSA / HCA (lessonVariants.test.ts pins the counts to it), drawn on the lesson's sentence.
 */
export function summaryLayout(length: number, ratio: number, window: number): SummaryLayout {
  const { blocks, tail } = blockLayout(length, ratio)
  const start = Math.max(0, length - window)
  return { summaries: blocks, pending: tail, window: Array.from({ length: length - start }, (_, i) => start + i) }
}
