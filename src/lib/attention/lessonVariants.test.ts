import { describe, expect, it } from 'vitest'
import type { MechanismId } from '../../data/architectureTypes'
import { DIM, HEADS, TOKENS, WINDOW, buildAttentionTrace, headToKV, kvHeadCount, storageRegions, topK } from './engine'
import { LESSON_FIXTURE, argmax, buildLesson, type LessonHead } from './lesson'
import { LAB_BLOCKS, blockLayout, chunked, kvGroupOf, restrictedRow, sharedKvLesson, summaryLayout, topKKeep, windowKeep } from './lessonVariants'

const lesson = buildLesson(LESSON_FIXTURE)
const N = LESSON_FIXTURE.tokens.length
const IT = LESSON_FIXTURE.tokens.indexOf('它'), CAT = LESSON_FIXTURE.tokens.indexOf('小猫')
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)
const close = (actual: readonly number[], expected: readonly number[], what: string) => {
  expect(actual.length, what).toBe(expected.length)
  actual.forEach((value, i) => expect(value, `${what}[${i}]`).toBeCloseTo(expected[i], 12))
}

// ── An independent oracle: plain loops, no softmax helper, nothing shared with the module under test ───────────
const matVec = (m: readonly (readonly number[])[], x: readonly number[]) => m.map(row => row.reduce((s, w, i) => s + w * x[i], 0))
function oracleRow(wq: number[][], wk: number[][], wv: number[][], t: number, readable: (j: number) => boolean) {
  const x = LESSON_FIXTURE.embeddings
  const q = matVec(wq, x[t])
  const scores = x.map(xj => matVec(wk, xj).reduce((s, k, i) => s + k * q[i], 0) / Math.sqrt(q.length))
  const exp = scores.map((score, j) => (j <= t && readable(j) ? Math.exp(score) : 0))
  const total = sum(exp)
  const weights = exp.map(value => value / total)
  const values = x.map(xj => matVec(wv, xj))
  const output = values[0].map((_, d) => values.reduce((s, v, j) => s + weights[j] * v[d], 0))
  return { weights, output }
}

describe('sharing K/V across heads', () => {
  it('with one K/V set per head it is chapter 1, number for number', () => {
    const shared = sharedKvLesson(LESSON_FIXTURE, 4)
    expect(shared.lesson).toEqual(lesson)
    expect(shared.groupOfHead).toEqual([0, 1, 2, 3])
    expect(shared.sourceHead).toEqual([0, 1, 2, 3])
    expect(shared.storedPerToken).toBe(32)
  })

  it('groups heads exactly as the Lab engine does', () => {
    for (const [id, groups] of [['mha', 4], ['gqa', 2], ['mqa', 1]] as [MechanismId, number][]) {
      expect(kvHeadCount(id)).toBe(groups)
      const shared = sharedKvLesson(LESSON_FIXTURE, groups)
      expect(shared.groups).toBe(groups)
      expect(shared.groupOfHead).toEqual(Array.from({ length: HEADS }, (_, h) => headToKV(h, groups)))
      for (let h = 0; h < HEADS; h++) expect(kvGroupOf(h, groups, HEADS)).toBe(headToKV(h, groups))
      // Numbers stored per token: the engine's ledger for one layer, at the lesson's dimension (d = 4 in both).
      expect(shared.storedPerToken).toBe(storageRegions(id, 1, 1).reduce((s, region) => s + region.elements, 0))
      expect(shared.storedPerToken).toBe(groups * DIM * 2)
    }
    expect(sharedKvLesson(LESSON_FIXTURE, 2).headsOfGroup).toEqual([[0, 1], [2, 3]])
    expect(sharedKvLesson(LESSON_FIXTURE, 2).sourceHead).toEqual([0, 2])
    expect(sharedKvLesson(LESSON_FIXTURE, 1).headsOfGroup).toEqual([[0, 1, 2, 3]])
    expect(() => sharedKvLesson(LESSON_FIXTURE, 3)).toThrow()
    expect(() => sharedKvLesson(LESSON_FIXTURE, 0)).toThrow()
  })

  it('matches an independent recomputation: own W_Q, the group\'s W_K and W_V, causal softmax', () => {
    for (const groups of [4, 2, 1]) {
      const shared = sharedKvLesson(LESSON_FIXTURE, groups)
      shared.lesson.heads.forEach((head, h) => {
        const source = LESSON_FIXTURE.heads[shared.sourceHead[shared.groupOfHead[h]]]
        for (let t = 0; t < N; t++) {
          const expected = oracleRow(LESSON_FIXTURE.heads[h].wq, source.wk, source.wv, t, () => true)
          close(head.rows[t].weights, expected.weights, `groups=${groups} H${h} t${t} weights`)
          close(head.rows[t].output, expected.output, `groups=${groups} H${h} t${t} output`)
          expect(sum(head.rows[t].weights)).toBeCloseTo(1, 12)
          // Future tokens stay exactly 0.
          for (let j = t + 1; j < N; j++) expect(head.rows[t].weights[j]).toBe(0)
        }
      })
    }
  })

  it('heads of one group read the same K and V, yet every head keeps a different row of weights', () => {
    for (const groups of [2, 1]) {
      const shared = sharedKvLesson(LESSON_FIXTURE, groups)
      for (const members of shared.headsOfGroup) for (const h of members) {
        expect(shared.lesson.heads[h].keys).toEqual(shared.lesson.heads[members[0]].keys)
        expect(shared.lesson.heads[h].values).toEqual(shared.lesson.heads[members[0]].values)
        // The Q is the head's own.
        expect(shared.lesson.heads[h].rows[IT].q).toEqual(lesson.heads[h].rows[IT].q)
      }
      // From the second token on (the first can only see itself) no two heads have the same weights.
      for (let t = 1; t < N; t++) {
        const rows = shared.lesson.heads.map(head => head.rows[t].weights.map(w => w.toFixed(9)).join(','))
        expect(new Set(rows).size, `groups=${groups} t${t}`).toBe(HEADS)
      }
      // A head that lends its own K/V computes exactly what it did in chapter 1.
      for (const h of shared.sourceHead) expect(shared.lesson.heads[h].rows).toEqual(lesson.heads[h].rows)
    }
  })

  it('showcase: 「它」 still looks at four different tokens when all four heads share one K/V', () => {
    for (const groups of [4, 2, 1]) expect(sharedKvLesson(LESSON_FIXTURE, groups).lesson.heads.map(head => argmax(head.rows[IT].weights)), `groups=${groups}`).toEqual([0, 1, 2, 3])
    // The peaks are softer for the heads that borrow: the toy does not retrain anything.
    const borrowed = sharedKvLesson(LESSON_FIXTURE, 2).lesson.heads[1].rows[IT].weights[1]
    expect(borrowed).toBeLessThan(lesson.heads[1].rows[IT].weights[1])
    expect(borrowed).toBeCloseTo(0.5052, 4)
  })
})

describe('a sliding window', () => {
  it('keeps the last W tokens up to the query, as the Lab engine\'s SWA reads them', () => {
    expect(windowKeep(6, 4, 3)).toEqual([false, false, true, true, true, false])
    expect(windowKeep(6, 4, 5)).toEqual([true, true, true, true, true, false])
    expect(windowKeep(6, 0, 3)).toEqual([true, false, false, false, false, false])
    expect(windowKeep(6, 5, 1)).toEqual([false, false, false, false, false, true])
    expect(() => windowKeep(6, 4, 0)).toThrow()
    expect(LAB_BLOCKS.window).toBe(WINDOW)
    const trace = buildAttentionTrace('swa')
    trace.steps.forEach((step, t) => {
      const read = step.heads[0].entries.map(entry => entry.tokens[0])
      expect(windowKeep(TOKENS.length, t, WINDOW).flatMap((kept, j) => (kept ? [j] : [])), `t${t}`).toEqual(read)
    })
  })

  it('matches an independent recomputation for every head, query token and window size', () => {
    for (const head of lesson.heads) for (let t = 0; t < N; t++) for (let window = 1; window <= N; window++) {
      const row = restrictedRow(head, t, windowKeep(N, t, window))
      const expected = oracleRow(head.fixture.wq, head.fixture.wk, head.fixture.wv, t, j => j > t - window)
      const what = `H${head.index} t${t} W=${window}`
      close(row.weights, expected.weights, `${what} weights`)
      close(row.output, expected.output, `${what} output`)
      expect(sum(row.weights), what).toBeCloseTo(1, 12)
      row.weights.forEach((weight, j) => { if (j > t || j <= t - window) expect(weight, `${what} token ${j}`).toBe(0) })
      expect(row.kept.filter(Boolean)).toHaveLength(Math.min(window, t + 1))
      expect(row.dropped).toEqual(Array.from({ length: Math.max(0, t + 1 - window) }, (_, j) => j))
      expect(row.lostWeight, what).toBeCloseTo(sum(row.dropped.map(j => head.rows[t].weights[j])), 12)
      // A window that covers everything visible changes nothing.
      if (window >= t + 1) { close(row.weights, head.rows[t].weights, `${what} = full`); expect(row.lostWeight).toBe(0) }
    }
  })

  it('showcase: 「它」 loses 「小猫」 as soon as the window is smaller than 5', () => {
    const head = lesson.heads[0]
    const at = (window: number) => restrictedRow(head, IT, windowKeep(N, IT, window))
    expect(at(5).weights[CAT]).toBeCloseTo(0.594, 3)
    expect(argmax(at(5).weights)).toBe(CAT)
    for (const window of [1, 2, 3, 4]) {
      expect(at(window).weights[CAT], `W=${window}`).toBe(0)
      expect(at(window).dropped, `W=${window}`).toContain(CAT)
      // With 「小猫」 gone, 「它」 mostly looks at itself.
      expect(argmax(at(window).weights), `W=${window}`).toBe(IT)
    }
    // The smallest window that still reaches 「小猫」 from 「它」.
    expect([1, 2, 3, 4, 5, 6].find(window => at(window).weights[CAT] > 0)).toBe(5)
    // The Lab's window, 3: most of the original weight sat outside it.
    expect(at(3).lostWeight).toBeCloseTo(0.638, 3)
    expect(at(3).weights.map(w => Number(w.toFixed(2)))).toEqual([0, 0, 0.33, 0.09, 0.57, 0])
    expect(at(3).output.map(v => Number(v.toFixed(2)))).toEqual([0.62, 0.32, 0, 0])
    expect(head.rows[IT].output.map(v => Number(v.toFixed(2)))).toEqual([0.82, 0.65, 0, 0])
  })
})

describe('top-k selection', () => {
  it('keeps the k highest visible scores, the earlier token winning a tie — the Lab engine\'s topK', () => {
    expect(topKKeep([0.1, 0.9, 0.5, 0.9, 0.2], 4, 2)).toEqual([false, true, false, true, false])
    expect(topKKeep([0.5, 0.5, 0.5, 0.9], 2, 2)).toEqual([true, true, false, false]) // the 0.9 is a future token
    expect(topKKeep([0.3, 0.1], 1, 5)).toEqual([true, true])
    expect(() => topKKeep([1], 0, 0)).toThrow()
    for (const head of lesson.heads) for (let t = 0; t < N; t++) for (let k = 1; k <= N; k++) {
      const scores = head.rows[t].scaled
      const expected = new Set(topK(scores.slice(0, t + 1), k))
      expect(topKKeep(scores, t, k), `H${head.index} t${t} k=${k}`).toEqual(scores.map((_, j) => expected.has(j)))
    }
  })

  it('matches an independent recomputation for every head, query token and k', () => {
    const check = (head: LessonHead, t: number, k: number) => {
      const keep = topKKeep(head.rows[t].scaled, t, k)
      const row = restrictedRow(head, t, keep)
      const expected = oracleRow(head.fixture.wq, head.fixture.wk, head.fixture.wv, t, j => keep[j])
      const what = `H${head.index} t${t} k=${k}`
      close(row.weights, expected.weights, `${what} weights`)
      close(row.output, expected.output, `${what} output`)
      expect(sum(row.weights), what).toBeCloseTo(1, 12)
      expect(row.weights.filter(weight => weight > 0), what).toHaveLength(Math.min(k, t + 1))
      row.weights.forEach((weight, j) => { if (!keep[j]) expect(weight, `${what} token ${j}`).toBe(0) })
      // Every kept token scores at least as high as every dropped one.
      const kept = row.kept.flatMap((isKept, j) => (isKept ? [head.rows[t].scaled[j]] : []))
      for (const j of row.dropped) expect(head.rows[t].scaled[j]).toBeLessThanOrEqual(Math.min(...kept))
      return row
    }
    for (const head of lesson.heads) for (let t = 0; t < N; t++) {
      let previous = Number.POSITIVE_INFINITY
      for (let k = 1; k <= N; k++) {
        const row = check(head, t, k)
        // Reading more never loses more.
        expect(row.lostWeight).toBeLessThanOrEqual(previous + 1e-12)
        previous = row.lostWeight
        if (k >= t + 1) close(row.weights, head.rows[t].weights, `H${head.index} t${t} k=${k} = full`)
      }
    }
  })

  it('showcase: reading only the top 2 keeps 「小猫」 and 「它」 and changes little', () => {
    const head = lesson.heads[0]
    const row = restrictedRow(head, IT, topKKeep(head.rows[IT].scaled, IT, 2))
    expect(row.kept.flatMap((kept, j) => (kept ? [LESSON_FIXTURE.tokens[j]] : []))).toEqual(['小猫', '它'])
    expect(row.weights.map(w => Number(w.toFixed(2)))).toEqual([0.74, 0, 0, 0, 0.26, 0])
    expect(row.lostWeight).toBeCloseTo(0.198, 3)
    expect(row.output.map(v => Number(v.toFixed(2)))).toEqual([0.87, 0.8, 0, 0])
    const one = restrictedRow(head, IT, topKKeep(head.rows[IT].scaled, IT, 1))
    expect(one.weights).toEqual([1, 0, 0, 0, 0, 0])
  })

  it('refuses a row with nothing to read', () => {
    expect(() => restrictedRow(lesson.heads[0], 3, [false, false, false, false, true, true])).toThrow()
  })
})

describe('block layouts (structure only)', () => {
  it('cuts tokens into complete blocks and a tail', () => {
    expect(blockLayout(6, 4)).toEqual({ blocks: [[0, 1, 2, 3]], tail: [4, 5] })
    expect(blockLayout(6, 2)).toEqual({ blocks: [[0, 1], [2, 3], [4, 5]], tail: [] })
    expect(blockLayout(3, 4)).toEqual({ blocks: [], tail: [0, 1, 2] })
    expect(blockLayout(0, 2)).toEqual({ blocks: [], tail: [] })
    expect(chunked(5, 2)).toEqual([[0, 1], [2, 3], [4]])
    expect(chunked(4, 2)).toEqual([[0, 1], [2, 3]])
    expect(() => blockLayout(4, 0)).toThrow()
  })

  it('uses the Lab engine\'s block sizes: the same candidates the Lab\'s indexers see', () => {
    const qsa = buildAttentionTrace('qsa'), msa = buildAttentionTrace('msa')
    for (let t = 0; t < TOKENS.length; t++) {
      const layout = blockLayout(t + 1, LAB_BLOCKS.qsa)
      expect(qsa.steps[t].indexes[0].candidates, `qsa t${t}`).toEqual(layout.blocks)
      expect(qsa.steps[t].indexes[0].forcedTokens, `qsa tail t${t}`).toEqual(layout.tail)
      const blocks = chunked(t + 1, LAB_BLOCKS.msa)
      expect(msa.steps[t].indexes[0].candidates, `msa t${t}`).toEqual(blocks)
      // MSA always keeps the block the current token is in.
      expect(msa.steps[t].indexes[0].forcedTokens, `msa local t${t}`).toEqual(blocks[blocks.length - 1])
    }
  })

  it('lays out summaries, the filling block and the local window as the Lab engine accounts for them', () => {
    expect(summaryLayout(5, 2, 3)).toEqual({ summaries: [[0, 1], [2, 3]], pending: [4], window: [2, 3, 4] })
    expect(summaryLayout(6, 4, 3)).toEqual({ summaries: [[0, 1, 2, 3]], pending: [4, 5], window: [3, 4, 5] })
    expect(summaryLayout(2, 4, 3)).toEqual({ summaries: [], pending: [0, 1], window: [0, 1] })
    for (const [id, ratio] of [['csa', LAB_BLOCKS.csa], ['hca', LAB_BLOCKS.hca]] as [MechanismId, number][]) {
      const trace = buildAttentionTrace(id)
      for (let length = 1; length <= 64; length++) {
        const layout = summaryLayout(length, ratio, LAB_BLOCKS.window)
        const regions = storageRegions(id, length, 1)
        const elements = (kind: string, key: string) => regions.find(region => region.kind === kind && region.id.endsWith(key))?.elements ?? 0
        expect(layout.summaries.length * DIM, `${id} L=${length} summaries`).toBe(elements('kv', 'summary'))
        expect(layout.window.length * DIM, `${id} L=${length} window`).toBe(elements('window', 'window'))
        if (length > TOKENS.length) continue
        // The trace's own entries at that token: one per completed block, plus the window tokens.
        const entries = trace.steps[length - 1].heads[0].entries
        expect(entries.filter(entry => entry.kind === 'summary')).toHaveLength(layout.summaries.length)
        expect(entries.filter(entry => entry.kind === 'window').map(entry => entry.tokens[0])).toEqual(layout.window)
      }
    }
  })
})
