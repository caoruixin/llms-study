import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS } from '../../data/architectureModels'
import { VENDORS } from '../../data/architectureVendors'
import { headlineBadges } from './axisDiff'
import { compareReleased, daysBetween, formatReleased, parseReleased, quarterBounds } from './releaseDate'
import { COMPACT_BELOW, MAP_METRICS, OTHER_LANE, assignLanes, buildTimeScale, edgePath, estimateTextWidth, labelWidth, layoutTimeline, neighborNode, type TimelineLayout } from './timelineLayout'

const WIDTHS = [358, 720, 1100, 1440]
const labelOf = (m: (typeof ARCHITECTURE_MODELS)[number]) => ({ name: m.mapLabel ?? m.name, chips: headlineBadges(m).map(b => b.sign + b.text) })
const layoutAt = (width: number) => layoutTimeline(ARCHITECTURE_MODELS, { width, labelOf })
const node = (layout: TimelineLayout, id: string) => layout.nodes.find(n => n.id === id)!
const model = (id: string) => ARCHITECTURE_MODELS.find(m => m.id === id)!

describe('release dates', () => {
  it('parses day and month precision; a month sits mid-month and renders as the month only', () => {
    expect(parseReleased('2026-09-10')).toMatchObject({ year: 2026, month: 9, day: 10, precision: 'day', quarter: 2026 * 4 + 2 })
    expect(parseReleased('2026-08')).toMatchObject({ year: 2026, month: 8, day: null, precision: 'month' })
    expect(parseReleased('2026-08').t).toBe(parseReleased('2026-08-15').t)
    expect(formatReleased('2026-08')).toBe('Aug 2026')
    expect(formatReleased('2026-08-31')).toBe('2026-08-31')
    expect(() => parseReleased('2026')).toThrow()
    expect(() => parseReleased('Aug 2026')).toThrow()
  })
  it('never orders two releases inside a month unless both state the day', () => {
    expect(compareReleased('2026-08', '2026-08')).toBe(0)
    expect(compareReleased('2026-08', '2026-08-31')).toBe(0)
    expect(compareReleased('2026-08-31', '2026-08')).toBe(0)
    expect(compareReleased('2026-08-10', '2026-08-31')).toBeLessThan(0)
    expect(compareReleased('2026-07-27', '2026-08')).toBeLessThan(0)
    expect(compareReleased('2026-12', '2025-12-31')).toBeGreaterThan(0)
  })
  it('knows quarter bounds and day distances', () => {
    const q = quarterBounds(2026 * 4 + 3)
    expect(q).toMatchObject({ year: 2026, q: 4 })
    expect(q.end - q.start).toBe(92)
    expect(daysBetween('2026-10-17', '2026-12-07')).toBe(51)
    expect(daysBetween('2026-08', '2026-12-07')).toBe(114)
  })
})

describe('text width estimate', () => {
  it('counts CJK as about 1em and Latin as about 0.55em', () => {
    expect(estimateTextWidth('仅更新', 12)).toBe(36)
    expect(estimateTextWidth('aaaa', 10)).toBe(23)
    expect(estimateTextWidth('', 12)).toBe(0)
    expect(estimateTextWidth('GLM-5.3', 12.5, true)).toBeGreaterThan(estimateTextWidth('GLM-5.3', 12.5))
    expect(estimateTextWidth('Qwen3.8-Flash-Next', 12.5, true)).toBeGreaterThan(estimateTextWidth('GLM-5', 12.5, true) * 2)
    expect(labelWidth({ name: 'V3', chips: ['+DSA'] })).toBeGreaterThan(labelWidth({ name: 'V3', chips: [] }))
    expect(labelWidth({ name: 'V3', chips: [], flag: 'New' })).toBeGreaterThan(labelWidth({ name: 'V3', chips: [] }))
  })
})

describe('lanes', () => {
  it('gives a lane to every vendor with two or more entries, in VENDORS order, and one shared lane to the rest', () => {
    const lanes = assignLanes(ARCHITECTURE_MODELS)
    const vendorLanes = lanes.filter(l => l.vendorId)
    expect(vendorLanes.map(l => l.id)).toEqual(VENDORS.map(v => v.id).filter(id => ARCHITECTURE_MODELS.filter(m => m.vendorId === id).length >= 2))
    expect(vendorLanes.map(l => l.id)).toEqual(['deepseek', 'qwen', 'moonshot', 'zai', 'minimax', 'google', 'mistral', 'nvidia'])
    expect(lanes[lanes.length - 1]).toMatchObject({ id: OTHER_LANE, vendorId: null, title: 'Other vendors', sub: '其他厂商' })
    expect(lanes[lanes.length - 1].models.map(m => m.id)).toEqual(['llama3-70b'])
    expect(lanes.flatMap(l => l.models.map(m => m.id)).sort()).toEqual(ARCHITECTURE_MODELS.map(m => m.id).sort())
    for (const lane of lanes) for (let i = 1; i < lane.models.length; i++) expect(lane.models[i - 1].released <= lane.models[i].released || compareReleased(lane.models[i - 1].released, lane.models[i].released) <= 0).toBe(true)
  })
})

describe('time scale', () => {
  const scale = buildTimeScale(ARCHITECTURE_MODELS, { available: 900, start: 80 })
  it('covers every quarter from the first to the last release and marks the empty ones', () => {
    expect(scale.quarters[0]).toMatchObject({ year: 2024, q: 2 })
    expect(scale.quarters[scale.quarters.length - 1]).toMatchObject({ year: 2026, q: 4 })
    expect(scale.quarters).toHaveLength(11)
    expect(scale.quarters.filter(b => b.empty).map(b => `${b.year}Q${b.q}`)).toEqual(['2024Q3', '2025Q1', '2025Q4'])
    for (const band of scale.quarters) expect(band.width).toBeGreaterThanOrEqual(MAP_METRICS.full.minQuarter)
    for (const band of scale.quarters.filter(b => b.empty)) expect(band.width).toBe(MAP_METRICS.full.minQuarter)
    for (let i = 1; i < scale.quarters.length; i++) expect(scale.quarters[i].x).toBeCloseTo(scale.quarters[i - 1].x + scale.quarters[i - 1].width, 6)
  })
  it('gives a busier quarter more room, within the clamp', () => {
    const width = (label: string) => scale.quarters.find(b => `${b.year}Q${b.q}` === label)!.width
    expect(scale.quarters.find(b => b.year === 2026 && b.q === 2)!.maxLaneCount).toBe(3) // three Gemma 4 entries
    expect(width('2026Q2')).toBeGreaterThan(width('2026Q3'))
    expect(width('2026Q3')).toBeGreaterThan(width('2026Q1'))
    expect(width('2026Q1')).toBeCloseTo(width('2024Q2'), 6)
  })
  it('stretches to the available width but never shrinks below the natural width in the full density', () => {
    expect(scale.end - scale.start).toBeCloseTo(900, 6)
    const narrow = buildTimeScale(ARCHITECTURE_MODELS, { available: 100 })
    const natural = narrow.end - narrow.start
    expect(natural).toBeGreaterThan(700)
    expect(buildTimeScale(ARCHITECTURE_MODELS, { available: natural - 50 }).end).toBeCloseTo(narrow.end, 6)
    const shrunk = buildTimeScale(ARCHITECTURE_MODELS, { available: 250, density: 'dots', shrink: true })
    expect(shrunk.end - shrunk.start).toBeCloseTo(250, 6)
  })
  it('maps time to x strictly monotonically, including across quarter boundaries', () => {
    const days = ['2024-04-18', '2024-06-30', '2024-07-01', '2024-12', '2025-09-29', '2025-10-01', '2026-03-31', '2026-04-01', '2026-08', '2026-08-31', '2026-09-10', '2026-12']
    const xs = days.map(d => scale.x(parseReleased(d)))
    for (let i = 1; i < xs.length; i++) expect(xs[i], `${days[i - 1]} → ${days[i]}`).toBeGreaterThan(xs[i - 1])
  })
  it('is safe on an empty catalog', () => {
    expect(buildTimeScale([], { available: 500 }).quarters).toEqual([])
    expect(layoutTimeline([], { width: 900 }).nodes).toEqual([])
  })
})

describe.each(WIDTHS)('layout at container width %i', width => {
  const layout = layoutAt(width)
  const full = layout.density === 'full'

  it('places every model once, in a lane that exists', () => {
    expect(layout.nodes.map(n => n.id).sort()).toEqual(ARCHITECTURE_MODELS.map(m => m.id).sort())
    for (const n of layout.nodes) {
      const lane = layout.lanes.find(l => l.id === n.laneId)!
      expect(lane.modelIds).toContain(n.id)
      expect(n.y).toBeGreaterThan(lane.y)
      expect(n.y).toBeLessThan(lane.y + lane.height)
      expect(n.x).toBeGreaterThanOrEqual(0)
      expect(n.x).toBeLessThanOrEqual(layout.width)
    }
    expect(layout.density).toBe(width < COMPACT_BELOW ? 'dots' : 'full')
  })

  it('keeps x strictly monotonic in time and gives equal dates the same x', () => {
    for (const a of layout.nodes) for (const b of layout.nodes) {
      const ta = parseReleased(a.released).t, tb = parseReleased(b.released).t
      if (ta < tb) expect(a.x, `${a.id} < ${b.id}`).toBeLessThan(b.x)
      if (a.released === b.released) expect(a.x).toBe(b.x)
    }
    // Month precision: both GLM-5.3 entries are "2026-08" and must not look ordered.
    expect(node(layout, 'glm-53').x).toBe(node(layout, 'glm-53-flash').x)
    expect(node(layout, 'glm-53').precision).toBe('month')
    expect(node(layout, 'glm-53').dateLabel).toBe('Aug 2026')
    expect(node(layout, 'deepseek-v41-flash').dateLabel).toBe('2026-09-10')
  })

  it('separates dots that would touch by moving one to another sub-track', () => {
    const dot = MAP_METRICS[layout.density].dot
    for (const lane of layout.lanes) {
      const own = layout.nodes.filter(n => n.laneId === lane.id)
      for (const a of own) for (const b of own) if (a.id < b.id && a.subTrack === b.subTrack) expect(Math.abs(a.x - b.x), `${a.id} / ${b.id}`).toBeGreaterThanOrEqual(dot)
      expect(Math.max(...own.map(n => n.subTrack)) + 1).toBe(lane.subTracks)
    }
    expect(node(layout, 'glm-53').subTrack).not.toBe(node(layout, 'glm-53-flash').subTrack)
    expect(node(layout, 'gemma4-31b').subTrack).not.toBe(node(layout, 'gemma4-26b').subTrack)
  })

  it('stacks lanes in VENDORS order without overlap, below the axis row', () => {
    expect(layout.lanes.map(l => l.id)).toEqual(['deepseek', 'qwen', 'moonshot', 'zai', 'minimax', 'google', 'mistral', 'nvidia', OTHER_LANE])
    expect(layout.lanes[0].y).toBe(layout.axisHeight)
    for (let i = 1; i < layout.lanes.length; i++) expect(layout.lanes[i].y).toBe(layout.lanes[i - 1].y + layout.lanes[i - 1].height)
    const last = layout.lanes[layout.lanes.length - 1]
    expect(layout.height).toBe(last.y + last.height)
  })

  it('never overlaps two label boxes and keeps them inside the timeline and their lane', () => {
    const labelled = layout.nodes.filter(n => n.label)
    expect(labelled.length).toBe(full ? 30 : 0)
    for (const n of labelled) {
      const box = n.label!, lane = layout.lanes.find(l => l.id === n.laneId)!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(layout.width)
      expect(box.y).toBeGreaterThanOrEqual(lane.y)
      expect(box.y + box.height).toBeLessThanOrEqual(lane.y + lane.height)
      expect(box.width).toBeGreaterThanOrEqual(labelWidth(n.text) - 0.5)
      // The label never covers a dot of its own lane's track zone.
      const trackTop = lane.trackY - MAP_METRICS.full.trackZone / 2
      const trackBottom = trackTop + MAP_METRICS.full.trackZone + (lane.subTracks - 1) * MAP_METRICS.full.subTrackGap
      expect(box.side === 'above' ? box.y + box.height <= trackTop : box.y >= trackBottom).toBe(true)
    }
    for (const a of labelled) for (const b of labelled) {
      if (a.id >= b.id) continue
      const p = a.label!, q = b.label!
      const overlapX = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x)
      const overlapY = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y)
      expect(overlapX > 0 && overlapY > 0, `${a.id} overlaps ${b.id}`).toBe(false)
    }
  })

  it('draws one edge per predecessor link with both endpoints on the map', () => {
    const linked = ARCHITECTURE_MODELS.filter(m => m.predecessorId)
    expect(layout.edges).toHaveLength(linked.length)
    for (const edge of layout.edges) {
      const from = node(layout, edge.from), to = node(layout, edge.to)
      expect(from).toBeDefined(); expect(to).toBeDefined()
      expect(model(edge.to).predecessorId).toBe(edge.from)
      expect(edge.kind).toBe(model(edge.to).predecessorKind)
      expect([edge.x1, edge.y1, edge.x2, edge.y2]).toEqual([from.x, from.y, to.x, to.y])
      expect(from.laneId).toBe(to.laneId)
      expect(edge.x1).toBeLessThanOrEqual(edge.x2)
      expect(edgePath(edge)).toMatch(edge.bend ? /^M[\d.]+,[\d.]+ Q/ : /^M[\d.]+,[\d.]+ L/)
    }
    // V4 → V4.1-Flash passes the Vision-Exp node and bends; V3 → V3.2-Exp is direct.
    expect(layout.edges.find(e => e.to === 'deepseek-v41-flash')!.bend).not.toBe(0)
    expect(layout.edges.find(e => e.to === 'deepseek-v32')!.bend).toBe(0)
    expect(layout.edges.filter(e => e.kind !== 'successor').map(e => e.to).sort()).toEqual(['deepseek-v4-flash-vision-exp', 'deepseek-v41-flash-1017', 'glm-53', 'glm-53-flash', 'qwen38-27b', 'qwen38-flash-next', 'qwen4-35b-a3b'])
  })

  it('fits the container, or reports the width it scrolls to', () => {
    expect(layout.scrollWidth).toBeCloseTo(layout.headerWidth + layout.width, 6)
    expect(layout.fits).toBe(layout.scrollWidth <= width + 0.5)
    if (!full) expect(layout.fits).toBe(true) // the compact density always fits: it scales the quarters down
    if (width >= 1100) expect(layout.fits).toBe(true)
    if (width === 720) { expect(layout.fits).toBe(false); expect(layout.scrollWidth).toBeGreaterThan(width) }
    const lastBand = layout.quarters[layout.quarters.length - 1]
    expect(lastBand.x + lastBand.width).toBeLessThanOrEqual(layout.width)
  })

  it('labels years and (when there is room) quarters', () => {
    expect(layout.ticks.filter(t => t.kind === 'year').map(t => t.label)).toEqual(['2024', '2025', '2026'])
    expect(layout.ticks.some(t => t.kind === 'quarter')).toBe(full)
    expect(layout.origin === null).toBe(!full)
    for (const t of layout.ticks) { expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x).toBeLessThanOrEqual(layout.width) }
  })
})

describe('keyboard neighbours', () => {
  const layout = layoutAt(1440)
  it('moves along a lane with ←/→ and stops at its ends', () => {
    expect(neighborNode(layout, 'deepseek-v3', 'ArrowRight')).toBe('deepseek-v32')
    expect(neighborNode(layout, 'deepseek-v32', 'ArrowLeft')).toBe('deepseek-v3')
    expect(neighborNode(layout, 'deepseek-v3', 'ArrowLeft')).toBeNull()
    expect(neighborNode(layout, 'deepseek-v41-flash-1017', 'ArrowRight')).toBeNull()
    // Two entries at the same x are still both reachable.
    const pair = [neighborNode(layout, 'glm-52', 'ArrowRight'), neighborNode(layout, neighborNode(layout, 'glm-52', 'ArrowRight')!, 'ArrowRight')]
    expect(pair.sort()).toEqual(['glm-53', 'glm-53-flash'])
  })
  it('jumps to the lane ends with Home / End', () => {
    expect(neighborNode(layout, 'deepseek-v4-pro', 'Home')).toBe('deepseek-v3')
    expect(neighborNode(layout, 'deepseek-v4-pro', 'End')).toBe('deepseek-v41-flash-1017')
    expect(neighborNode(layout, 'deepseek-v3', 'Home')).toBeNull()
  })
  it('moves to the nearest-in-time node of the adjacent lane with ↑/↓', () => {
    expect(neighborNode(layout, 'deepseek-v3', 'ArrowUp')).toBeNull()
    expect(neighborNode(layout, 'deepseek-v3', 'ArrowDown')).toBe('qwen3-235b')
    expect(neighborNode(layout, 'qwen4-35b-a3b', 'ArrowDown')).toBe('kimi-k31-pro')
    expect(neighborNode(layout, 'kimi-k31-pro', 'ArrowUp')).toBe('qwen4-35b-a3b')
    expect(neighborNode(layout, 'llama3-70b', 'ArrowDown')).toBeNull()
    expect(neighborNode(layout, 'llama3-70b', 'ArrowUp')).toBe('nemotron-3-super')
    expect(neighborNode(layout, 'nope', 'ArrowRight')).toBeNull()
  })
  it('reaches every node from any other with the arrow keys', () => {
    const seen = new Set(['deepseek-v3'])
    const queue = ['deepseek-v3']
    while (queue.length) {
      const id = queue.shift()!
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const) {
        const next = neighborNode(layout, id, key)
        if (next && !seen.has(next)) { seen.add(next); queue.push(next) }
      }
    }
    expect(seen.size).toBe(30)
  })
})
