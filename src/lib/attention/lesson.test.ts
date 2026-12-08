import { describe, expect, it } from 'vitest'
import { attend, project as engineProject, softmax as engineSoftmax } from './engine'
import { LESSON_FIXTURE, argmax, buildLesson, causalWeights, dotTerms, formatNumber, formatOperand, formatTrimmed, formatVector, project, projectTerms, softmax } from './lesson'

// Independent direct oracle: deliberately does not call the lesson's or the engine's projection / attention helpers.
const mv = (w: readonly (readonly number[])[], x: readonly number[]) => w.map(row => row.reduce((s, v, j) => s + v * x[j], 0))
const dot = (x: readonly number[], y: readonly number[]) => x.reduce((s, a, j) => s + a * y[j], 0)
const close = (a: readonly number[], b: readonly number[], digits = 9) => {
  expect(a.length).toBe(b.length)
  a.forEach((x, i) => expect(x, `index ${i}`).toBeCloseTo(b[i], digits))
}
/** Plain softmax over the first `count` scores, written out without the max-subtraction trick. */
const prefixSoftmax = (scores: readonly number[], count: number) => {
  const exp = scores.slice(0, count).map(s => Math.exp(s))
  const sum = exp.reduce((a, b) => a + b, 0)
  return exp.map(e => e / sum)
}
const decimals = (value: number, places: number) => Math.abs(value * 10 ** places - Math.round(value * 10 ** places)) < 1e-9

const F = LESSON_FIXTURE
const lesson = buildLesson(F)
const N = F.tokens.length
const D = F.dimensions.length
const SHOWCASE = F.showcaseQuery

describe('lesson fixture', () => {
  it('is a six-token sentence with four named dimensions and four heads', () => {
    expect(F.tokens).toEqual(['小猫', '追', '老鼠', '因为', '它', '饿'])
    expect(F.dimensions.map(dim => dim.id)).toEqual(['animal', 'doer', 'action', 'link'])
    expect(F.embeddings).toHaveLength(N)
    expect(F.heads).toHaveLength(4)
    expect(F.tokens[SHOWCASE]).toBe('它')
    for (const x of F.embeddings) expect(x).toHaveLength(D)
    for (const head of F.heads) for (const w of [head.wq, head.wk, head.wv]) {
      expect(w).toHaveLength(D)
      for (const row of w) expect(row).toHaveLength(D)
    }
    expect(F.wo).toHaveLength(D)
    for (const row of F.wo) expect(row).toHaveLength(F.heads.length * D)
    expect(lesson.d).toBe(4)
    expect(lesson.scale).toBe(2)
  })

  it('keeps every fixture number to at most one decimal', () => {
    const all = [...F.embeddings.flat(), ...F.heads.flatMap(head => [...head.wq.flat(), ...head.wk.flat(), ...head.wv.flat()]), ...F.wo.flat()]
    expect(all.length).toBe(6 * 4 + 4 * 3 * 16 + 4 * 16)
    for (const value of all) expect(decimals(value, 1), String(value)).toBe(true)
  })

  it('keeps the projection matrices integer-valued, so q / k / v stay one-decimal and every score two-decimal', () => {
    for (const head of F.heads) for (const value of [...head.wq.flat(), ...head.wk.flat(), ...head.wv.flat()]) expect(Number.isInteger(value)).toBe(true)
    for (const head of lesson.heads) {
      for (const vector of [...head.keys, ...head.values, ...head.rows.map(row => row.q)]) for (const value of vector) expect(decimals(value, 1), String(value)).toBe(true)
      for (const row of head.rows) {
        for (const value of row.raw) expect(decimals(value, 2), String(value)).toBe(true)
        // √d = 2, so a scaled score has at most three decimals.
        for (const value of row.scaled) expect(decimals(value, 3), String(value)).toBe(true)
      }
    }
  })

  it('carries no floating-point noise in the hand-checkable numbers', () => {
    for (const head of lesson.heads) for (const row of head.rows) {
      for (const value of [...row.q, ...row.raw]) expect(String(value).length, String(value)).toBeLessThanOrEqual(5)
    }
  })

  it('uses values that stack: every V entry is non-negative', () => {
    for (const head of lesson.heads) for (const value of head.values.flat()) expect(value).toBeGreaterThanOrEqual(0)
  })

  it('gives each head its own projections', () => {
    expect(new Set(F.heads.map(head => JSON.stringify(head.wq))).size).toBe(4)
    expect(new Set(F.heads.map(head => JSON.stringify(head.wk))).size).toBe(4)
    expect(new Set(F.heads.map(head => JSON.stringify(head.wv))).size).toBe(4)
    for (const head of F.heads) {
      expect(head.wq).not.toEqual(head.wk)
      expect(head.wk).not.toEqual(head.wv)
    }
  })
})

describe('lesson arithmetic against an independent oracle', () => {
  it.each(lesson.heads.map(head => [head.index, head] as const))('head %i: projections, full score rows, mask, weights and outputs', (_index, head) => {
    const { wq, wk, wv } = head.fixture
    const keys = F.embeddings.map(x => mv(wk, x))
    const values = F.embeddings.map(x => mv(wv, x))
    head.keys.forEach((k, j) => close(k, keys[j]))
    head.values.forEach((v, j) => close(v, values[j]))
    expect(head.rows).toHaveLength(N)

    for (let t = 0; t < N; t++) {
      const row = head.rows[t]
      expect(row.t).toBe(t)
      const q = mv(wq, F.embeddings[t])
      close(row.q, q)
      // The FULL row: a score for every token, future ones included.
      const raw = keys.map(k => dot(q, k))
      expect(row.raw).toHaveLength(N)
      close(row.raw, raw)
      close(row.scaled, raw.map(s => s / Math.sqrt(D)))
      // Mask: the prefix keeps its scaled score, the future is −∞.
      row.masked.forEach((value, j) => { if (j <= t) expect(value).toBe(row.scaled[j]); else expect(value).toBe(-Infinity) })
      // Weights: softmax over the visible prefix, exactly 0 beyond it.
      const weights = prefixSoftmax(raw.map(s => s / Math.sqrt(D)), t + 1)
      close(row.weights.slice(0, t + 1), weights)
      for (let j = t + 1; j < N; j++) expect(row.weights[j]).toBe(0)
      expect(Math.abs(row.weights.reduce((a, b) => a + b, 0) - 1)).toBeLessThan(1e-9)
      close(row.unscaledWeights.slice(0, t + 1), prefixSoftmax(raw, t + 1))
      for (let j = t + 1; j < N; j++) expect(row.unscaledWeights[j]).toBe(0)
      // Output: Σ weight × v, and the per-token contributions that add up to it.
      const output = values[0].map((_, dim) => weights.reduce((s, w, j) => s + w * values[j][dim], 0))
      close(row.output, output)
      row.contributions.forEach((c, j) => close(c, values[j].map(x => (j <= t ? weights[j] : 0) * x)))
      close(row.output, values[0].map((_, dim) => row.contributions.reduce((s, c) => s + c[dim], 0)))
    }
  })

  it('each causal row equals the Lab engine\'s attention restricted to the prefix', () => {
    for (const head of lesson.heads) for (const row of head.rows) {
      const prefix = attend(row.q, head.keys.slice(0, row.t + 1), head.values.slice(0, row.t + 1))
      close(row.scaled.slice(0, row.t + 1), prefix.scores)
      close(row.weights.slice(0, row.t + 1), prefix.weights)
      close(row.output, prefix.output)
    }
  })

  it('its own project and softmax are the Lab engine\'s, number for number', () => {
    for (const head of F.heads) for (const x of F.embeddings) for (const w of [head.wq, head.wk, head.wv]) {
      close(project(x, w), engineProject([...x], w), 12)
      close(project(x, w), mv(w, x), 12)
    }
    for (const merge of lesson.merges) close(project(merge.concat, F.wo), engineProject(merge.concat, F.wo), 12)
    for (const head of lesson.heads) for (const row of head.rows) {
      expect(softmax(row.masked)).toEqual(engineSoftmax(row.masked))
      expect(softmax(row.scaled)).toEqual(engineSoftmax(row.scaled))
    }
    expect(softmax([])).toEqual([])
    close(softmax([1000, 1000]), [0.5, 0.5])
    close(softmax([0, Math.log(3)]), [0.25, 0.75])
    expect(softmax([2, -Infinity, -Infinity])).toEqual([1, 0, 0])
  })

  it('the first token can only see itself', () => {
    for (const head of lesson.heads) {
      expect(head.rows[0].weights).toEqual([1, 0, 0, 0, 0, 0])
      expect(head.rows[0].unscaledWeights).toEqual([1, 0, 0, 0, 0, 0])
      close(head.rows[0].output, head.values[0])
    }
  })

  it('concatenates the four head outputs and projects them with Wᴼ', () => {
    expect(lesson.merges).toHaveLength(N)
    for (let t = 0; t < N; t++) {
      const concat = lesson.heads.flatMap(head => head.rows[t].output)
      expect(lesson.merges[t].concat).toHaveLength(16)
      close(lesson.merges[t].concat, concat)
      close(lesson.merges[t].output, mv(F.wo, concat))
    }
    // Every head reaches the final vector: nudging one head's output changes the result by Wᴼ's column.
    for (let h = 0; h < 4; h++) expect(F.wo.some(row => row.slice(h * 4, h * 4 + 4).some(value => value !== 0)), `head ${h}`).toBe(true)
  })

  it('matches a row worked out by hand: 「它」 in head 0', () => {
    const row = lesson.heads[0].rows[SHOWCASE]
    expect(row.q).toEqual([1, 2, -1, -1])
    expect(lesson.heads[0].keys[0]).toEqual([1, 1.8, 0, 0])
    // 1.0×1.0 + 2.0×1.8 + (−1.0)×0.0 + (−1.0)×0.0 = 4.6
    expect(row.raw).toEqual([4.6, -0.6, 1.4, -1.1, 2.5, -0.7])
    expect(row.scaled).toEqual([2.3, -0.3, 0.7, -0.55, 1.25, -0.35])
    expect(row.masked).toEqual([2.3, -0.3, 0.7, -0.55, 1.25, -Infinity])
    const exp = [2.3, -0.3, 0.7, -0.55, 1.25].map(Math.exp)
    const sum = exp.reduce((a, b) => a + b, 0)
    close(row.weights, [...exp.map(e => e / sum), 0])
    expect(row.weights[0]).toBeCloseTo(0.5938, 4)
  })
})

describe('showcase: the story the lesson tells', () => {
  it('「它」 looks mostly at 「小猫」 in the default head', () => {
    const row = lesson.heads[0].rows[SHOWCASE]
    expect(argmax(row.weights)).toBe(0)
    expect(F.tokens[argmax(row.weights)]).toBe('小猫')
    expect(row.weights[0]).toBeGreaterThanOrEqual(0.5)
    // The runner-up is well behind, so the peak is unmistakable.
    expect(row.weights[0] - Math.max(...row.weights.slice(1))).toBeGreaterThan(0.3)
    // The raw score agrees before the mask, so the "guess first" answer is the same on the Score step.
    expect(argmax(row.raw)).toBe(0)
  })

  it.each([
    [0, '小猫', 'Who is it?'],
    [1, '追', 'What happened?'],
    [2, '老鼠', 'Who else?'],
    [3, '因为', 'Linking word'],
  ] as const)('head %i sends 「它」 to 「%s」 (%s)', (index, token, intent) => {
    const head = lesson.heads[index]
    const row = head.rows[SHOWCASE]
    expect(head.fixture.intent).toBe(intent)
    expect(F.tokens[head.fixture.peak]).toBe(token)
    expect(argmax(row.weights)).toBe(head.fixture.peak)
    expect(row.weights[head.fixture.peak]).toBeGreaterThanOrEqual(0.5)
  })

  it('the four heads look at four different tokens', () => {
    const peaks = lesson.heads.map(head => argmax(head.rows[SHOWCASE].weights))
    expect(peaks).toEqual([0, 1, 2, 3])
  })

  it('the output for 「它」 in head 0 is mostly 「小猫」\'s content', () => {
    const row = lesson.heads[0].rows[SHOWCASE]
    for (let dim = 0; dim < 2; dim++) {
      const share = row.contributions[0][dim] / row.output[dim]
      expect(share).toBeGreaterThan(0.6)
    }
  })

  it('dividing by √d softens the distribution: the unscaled peak is sharper', () => {
    for (const head of lesson.heads) {
      const row = head.rows[SHOWCASE]
      expect(Math.max(...row.unscaledWeights)).toBeGreaterThan(Math.max(...row.weights))
    }
  })
})

describe('lesson helpers', () => {
  it('dotTerms lists the per-dimension products and their sum', () => {
    const { terms, sum } = dotTerms([1, 2, -1, -1], [1, 1.8, 0, 0])
    expect(terms).toEqual([{ a: 1, b: 1, product: 1 }, { a: 2, b: 1.8, product: 3.6 }, { a: -1, b: 0, product: -0 }, { a: -1, b: 0, product: -0 }])
    expect(sum).toBe(4.6)
    expect(dotTerms([0.1, 0.2], [0.3, 0.3]).sum).toBe(0.09)
    expect(() => dotTerms([1], [1, 2])).toThrow()
  })

  it('dotTerms agrees with every score of the lesson', () => {
    for (const head of lesson.heads) for (const row of head.rows) head.keys.forEach((k, j) => {
      const { terms, sum } = dotTerms(row.q, k)
      expect(sum).toBe(row.raw[j])
      expect(terms.reduce((s, term) => s + term.product, 0)).toBeCloseTo(dot(row.q, k), 9)
    })
  })

  it('projectTerms works one row of y = W x at a time', () => {
    const rows = projectTerms(F.heads[0].wq, F.embeddings[SHOWCASE])
    expect(rows.map(row => row.sum)).toEqual([1, 2, -1, -1])
    // doer row: 2×0.5 + 2×0.5 + 2×0.0 + 2×0.0 = 2.0
    expect(rows[1].terms.map(term => [term.a, term.b, term.product])).toEqual([[2, 0.5, 1], [2, 0.5, 1], [2, 0, 0], [2, 0, 0]])
    for (const head of lesson.heads) for (let t = 0; t < N; t++) expect(projectTerms(head.fixture.wq, F.embeddings[t]).map(row => row.sum)).toEqual(head.rows[t].q)
  })

  it('causalWeights masks the future exactly', () => {
    const weights = causalWeights([0, Math.log(3), 5, 5], 1)
    close(weights, [0.25, 0.75, 0, 0])
    expect(weights.slice(2)).toEqual([0, 0])
    expect(causalWeights([3, 9, 9], 0)).toEqual([1, 0, 0])
  })

  it('argmax returns the earliest largest value', () => {
    expect(argmax([0.1, 0.7, 0.7, 0.2])).toBe(1)
    expect(argmax([5])).toBe(0)
  })

  it('formats numbers for display', () => {
    expect(formatNumber(1)).toBe('1.0')
    expect(formatNumber(-1.1)).toBe('−1.1')
    expect(formatNumber(-0.55, 2)).toBe('−0.55')
    expect(formatNumber(0.5938, 2)).toBe('0.59')
    expect(formatNumber(-0)).toBe('0.0')
    expect(formatNumber(-0.001, 2)).toBe('0.00')
    expect(formatNumber(-Infinity)).toBe('−∞')
    expect(formatVector([1, 2, -1, -1])).toBe('[1.0, 2.0, −1.0, −1.0]')
  })

  it('shows exact short decimals in full, with as few digits as possible', () => {
    expect(formatTrimmed(4.6)).toBe('4.6')
    expect(formatTrimmed(4.24)).toBe('4.24')
    expect(formatTrimmed(2)).toBe('2.0')
    expect(formatTrimmed(-0.11)).toBe('−0.11')
    expect(formatTrimmed(-0.055, 1, 3)).toBe('−0.055')
    expect(formatTrimmed(1.25, 1, 3)).toBe('1.25')
    expect(formatTrimmed(2, 0, 1)).toBe('2')
    expect(formatTrimmed(0.5, 0, 1)).toBe('0.5')
    expect(formatTrimmed(-1, 0, 1)).toBe('−1')
    expect(formatTrimmed(1 / 3)).toBe('0.33')
    expect(formatTrimmed(-Infinity)).toBe('−∞')
    expect(formatOperand(-1)).toBe('(−1.0)')
    expect(formatOperand(1.8)).toBe('1.8')
    expect(formatOperand(-1, 0, 1)).toBe('(−1)')
    // Every raw and scaled score of the lesson is printed without rounding.
    for (const head of lesson.heads) for (const row of head.rows) {
      for (const value of row.raw) expect(Number(formatTrimmed(value).replace('−', '-'))).toBe(value)
      for (const value of row.scaled) expect(Number(formatTrimmed(value, 1, 3).replace('−', '-'))).toBe(value)
    }
  })
})
