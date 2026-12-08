// Numbers for the Guided lesson of the Attention tab (chapter 1: how one head computes attention).
// Pure: no React, no DOM, no imports. Independent of the Lab's trace in engine.ts — the Lab never computes scores
// for future tokens (the lesson's mask step needs them) and its fixtures are pinned by tests. The two helpers the
// lesson needs (`project`, `softmax`) are written out below instead of imported, so the Guide's chunk does not
// carry the whole Lab engine; lesson.test.ts checks them against the engine's `project`, `softmax` and `attend`
// and against an independent oracle.
//
// TEACHING VALUES, NOT MODEL WEIGHTS. Every fixture number has at most one decimal and every projection matrix is
// integer-valued, so q / k / v stay one-decimal and each score is a sum of four two-decimal products that can be
// checked by hand. What is real: projection, dot product, ÷√d, causal mask, softmax, weighted sum of V, Concat, Wᴼ.
// What is left out: position encoding, biases, residual, normalization, FFN.

/** y = W x with column vectors: `matrix` has shape [output, input]. The Lab engine's convention. */
export function project(x: readonly number[], matrix: readonly (readonly number[])[]): number[] {
  return matrix.map(row => row.reduce((sum, weight, j) => sum + weight * x[j], 0))
}

/** Numerically stable softmax; a score of −∞ gets exactly 0. The same formula as the Lab engine's `softmax`. */
export function softmax(scores: readonly number[]): number[] {
  if (!scores.length) return []
  const max = Math.max(...scores)
  const exp = scores.map(score => Math.exp(score - max))
  const sum = exp.reduce((a, b) => a + b, 0)
  return exp.map(value => value / sum)
}

export interface LessonDimension {
  id: string
  english: string
  chinese: string
}

export interface LessonHeadFixture {
  /** English intent shown as the head's label. */
  intent: string
  /** The same intent in Chinese. */
  chinese: string
  /** What this head's query asks for, in plain Chinese. */
  seeks: string
  /** Projections, shape [output, input]; column-vector convention y = W x. */
  wq: number[][]
  wk: number[][]
  wv: number[][]
  /** 0-based token the showcase query is designed to attend to most in this head. */
  peak: number
}

export interface LessonFixture {
  tokens: string[]
  /** A literal English gloss of the sentence. */
  gloss: string
  /** Named feature dimensions of the token vectors (length d). */
  dimensions: LessonDimension[]
  /** One d-dimensional vector per token. */
  embeddings: number[][]
  heads: LessonHeadFixture[]
  /** Output projection Wᴼ, shape [d, heads × d]. */
  wo: number[][]
  /** 0-based index of the default query token. */
  showcaseQuery: number
}

const I4 = (a: number, b: number, c: number, d: number): number[][] => [[a, 0, 0, 0], [0, b, 0, 0], [0, 0, c, 0], [0, 0, 0, d]]

// 「小猫 追 老鼠 因为 它 饿」. Dimensions: animal / doer / action / link.
// The four heads are built so that the query 「它」 peaks on a different token in each: 小猫, 追, 老鼠, 因为.
export const LESSON_FIXTURE: LessonFixture = {
  tokens: ['小猫', '追', '老鼠', '因为', '它', '饿'],
  gloss: 'kitten · chases · mouse · because · it · hungry',
  dimensions: [
    { id: 'animal', english: 'animal', chinese: '动物' },
    { id: 'doer', english: 'doer', chinese: '主动方' },
    { id: 'action', english: 'action', chinese: '动作' },
    { id: 'link', english: 'link', chinese: '连接词' },
  ],
  embeddings: [
    [1.0, 0.9, 0.0, 0.0], // 小猫: an animal, and the one acting
    [0.0, 0.1, 1.0, 0.0], // 追: an action
    [1.0, 0.1, 0.0, 0.0], // 老鼠: an animal, not the one acting
    [0.0, 0.0, 0.1, 1.0], // 因为: a linking word
    [0.5, 0.5, 0.0, 0.0], // 它: vaguely an animal, vaguely a doer — it does not know who yet
    [0.1, 0.0, 0.8, 0.0], // 饿: a state, kept in the action dimension
  ],
  heads: [
    {
      intent: 'Who is it?',
      chinese: '指代',
      seeks: '找「是动物、而且是主动方」的词',
      wq: [[2, 0, 1, 1], [2, 2, 2, 2], [-1, -1, 0, 0], [-1, -1, 0, 0]],
      wk: I4(1, 2, 1, 1),
      wv: I4(1, 1, 0, 0),
      peak: 0,
    },
    {
      intent: 'What happened?',
      chinese: '动作',
      seeks: '找表示动作的词',
      wq: [[-1, -1, 0, 0], [0, 0, 0, 0], [2, 2, 1, 2], [-1, -1, 0, 0]],
      wk: I4(1, 1, 2, 1),
      wv: I4(0, 0, 1, 0),
      peak: 1,
    },
    {
      intent: 'Who else?',
      chinese: '另一方',
      seeks: '找「是动物、但不是主动方」的词',
      wq: [[3, 3, 2, 1], [-3, -3, -2, -1], [-1, -1, 0, 0], [-1, -1, 0, 0]],
      wk: I4(1, 1, 1, 1),
      wv: I4(1, 0, 0, 0),
      peak: 2,
    },
    {
      intent: 'Linking word',
      chinese: '连接词',
      seeks: '找连接前后两半句的词',
      wq: [[-1, -1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [2, 2, 2, 1]],
      wk: I4(1, 1, 1, 2),
      wv: I4(0, 0, 0, 1),
      peak: 3,
    },
  ],
  wo: [
    [1, 0, 0, 0, /**/ 0, 0, 0, 0, /**/ 0.5, 0, 0, 0, /**/ 0, 0, 0, 0],
    [0, 1, 0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0],
    [0, 0, 0, 0, /**/ 0, 0, 1, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0],
    [0, 0, 0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 1],
  ],
  showcaseQuery: 4,
}

/** Removes binary floating-point noise from a value that is an exact short decimal by construction. */
const tidy = (value: number): number => Math.round(value * 1e9) / 1e9

export interface ProductTerm {
  a: number
  b: number
  product: number
}
export interface ProductSum {
  terms: ProductTerm[]
  sum: number
}

/** The per-dimension products of a dot product, for the "show me the arithmetic" interaction. */
export function dotTerms(q: readonly number[], k: readonly number[]): ProductSum {
  if (q.length !== k.length) throw new Error('Dot product needs two vectors of the same length')
  const terms = q.map((a, i) => ({ a, b: k[i], product: tidy(a * k[i]) }))
  return { terms, sum: tidy(terms.reduce((s, term) => s + term.product, 0)) }
}

/** One worked row per output dimension of y = W x: `a` is the matrix entry, `b` the input component. */
export function projectTerms(matrix: readonly (readonly number[])[], x: readonly number[]): ProductSum[] {
  return matrix.map(row => dotTerms(row, x))
}

/** Softmax over the tokens the query at position `t` may see (0…t); future positions get exactly 0. */
export function causalWeights(scores: readonly number[], t: number): number[] {
  return softmax(scores.map((score, j) => (j <= t ? score : -Infinity)))
}

export interface LessonRow {
  /** 0-based position of the query token. */
  t: number
  /** q = W_Q x_t. */
  q: number[]
  /** q · k_j for EVERY token, including future ones. */
  raw: number[]
  /** raw ÷ √d. */
  scaled: number[]
  /** scaled, with future tokens (j > t) set to −∞. */
  masked: number[]
  /** softmax(masked): future tokens are exactly 0 and the row sums to 1. */
  weights: number[]
  /** softmax of the UNSCALED masked scores — the "what if we did not divide by √d" comparison. */
  unscaledWeights: number[]
  /** weights[j] × v_j per token. */
  contributions: number[][]
  /** Σ_j contributions[j]: this head's output for the query token. */
  output: number[]
}

export interface LessonHead {
  index: number
  fixture: LessonHeadFixture
  /** k_j = W_K x_j and v_j = W_V x_j for every token. */
  keys: number[][]
  values: number[][]
  /** One row per query position. */
  rows: LessonRow[]
}

export interface LessonMerge {
  /** The four head outputs side by side (heads × d numbers). */
  concat: number[]
  /** Wᴼ · concat. */
  output: number[]
}

export interface Lesson {
  fixture: LessonFixture
  /** Vector size d. */
  d: number
  /** √d, the score divisor. */
  scale: number
  heads: LessonHead[]
  /** One merge per query position. */
  merges: LessonMerge[]
}

export function buildLesson(fixture: LessonFixture): Lesson {
  const d = fixture.dimensions.length
  const scale = Math.sqrt(d)
  const positions = fixture.tokens.map((_, t) => t)

  const heads = fixture.heads.map((head, index): LessonHead => {
    const keys = fixture.embeddings.map(x => project(x, head.wk).map(tidy))
    const values = fixture.embeddings.map(x => project(x, head.wv).map(tidy))
    const rows = positions.map((t): LessonRow => {
      const q = project(fixture.embeddings[t], head.wq).map(tidy)
      const raw = keys.map(k => dotTerms(q, k).sum)
      const scaled = raw.map(score => tidy(score / scale))
      const masked = scaled.map((score, j) => (j <= t ? score : -Infinity))
      const weights = softmax(masked)
      const contributions = values.map((v, j) => v.map(x => weights[j] * x))
      const output = values[0].map((_, dim) => contributions.reduce((sum, c) => sum + c[dim], 0))
      return { t, q, raw, scaled, masked, weights, unscaledWeights: causalWeights(raw, t), contributions, output }
    })
    return { index, fixture: head, keys, values, rows }
  })

  const merges = positions.map((t): LessonMerge => {
    const concat = heads.flatMap(head => head.rows[t].output)
    return { concat, output: project(concat, fixture.wo) }
  })

  return { fixture, d, scale, heads, merges }
}

/** Index of the largest value; the earliest wins a tie. */
export function argmax(values: readonly number[]): number {
  let best = 0
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i
  return best
}

/** Display form: fixed decimals, a real minus sign, −∞ for masked scores. */
export function formatNumber(value: number, digits = 1): string {
  if (value === -Infinity) return '−∞'
  if (value === Infinity) return '∞'
  const text = Math.abs(value).toFixed(digits)
  return value < 0 && Number(text) !== 0 ? `−${text}` : text
}

/** The fewest decimals (between `min` and `max`) that show an exact short decimal in full: 4.6 → `4.6`, 4.24 → `4.24`. */
export function formatTrimmed(value: number, min = 1, max = 2): string {
  if (!Number.isFinite(value)) return formatNumber(value)
  for (let digits = min; digits < max; digits++) {
    const scaled = value * 10 ** digits
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9) return formatNumber(value, digits)
  }
  return formatNumber(value, max)
}

/** A number as it appears inside a written-out sum: negatives in parentheses, `(−1.0)`. */
export function formatOperand(value: number, min = 1, max = 2): string {
  const text = formatTrimmed(value, min, max)
  return text.startsWith('−') ? `(${text})` : text
}

/** `[1.0, 2.0, −1.0]` */
export function formatVector(values: readonly number[], digits = 1): string {
  return `[${values.map(value => formatNumber(value, digits)).join(', ')}]`
}
