// Layout of the evolution map: one lane per vendor, time on the x-axis. Pure — no DOM, no React.
//
// Coordinates are in CSS pixels inside the TIMELINE AREA (the sticky lane-header column is not part of it):
// x grows with time, y grows downwards from the top of the axis row.
import type { ArchitectureModel, PredecessorKind } from '../../data/architectureTypes'
import { VENDORS, type VendorId } from '../../data/architectureVendors'
import { formatReleased, parseReleased, quarterBounds, type ReleasedDate } from './releaseDate'

export { parseReleased } from './releaseDate'

export type MapDensity = 'full' | 'dots'
/** Below this container width the map switches to the compact "dots" density. */
export const COMPACT_BELOW = 720
export const OTHER_LANE = 'other'

// ── Text width estimate ────────────────────────────────────────────────────────────────────────────────────────
// Labels are positioned before they are rendered, so their width is estimated: CJK ≈ 1em, Latin ≈ 0.55em, with
// wider capitals and narrower punctuation. The estimate errs slightly wide; the rendered label gets this width.
const NARROW = new Set([' ', '.', ',', ':', ';', "'", '|', 'i', 'l', 'I', 'j', 't', 'f', 'r', '-', '·', '(', ')', '/', '1'])
const WIDE = new Set(['M', 'W', 'm', 'w', '+', '~', '='])

export function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  let em = 0
  for (const ch of text) {
    const code = ch.codePointAt(0)!
    if (code >= 0x2e80) em += 1 // CJK, fullwidth forms, CJK punctuation
    else if (NARROW.has(ch)) em += 0.34
    else if (WIDE.has(ch)) em += 0.82
    else if (ch >= 'A' && ch <= 'Z') em += 0.68
    else em += 0.56
  }
  return Math.ceil(em * fontSize * (bold ? 1.06 : 1))
}

// ── Geometry constants (shared with evolution.css through inline styles) ─────────────────────────────────────
export const MAP_METRICS = {
  full: { headerWidth: 124, axisHeight: 42, originWidth: 72, rightPad: 20, minQuarter: 28, maxQuarter: 190, base: 52, perNode: 32, dot: 12, lanePad: 6, trackZone: 24, subTrackGap: 13 },
  dots: { headerWidth: 104, axisHeight: 26, originWidth: 0, rightPad: 10, minQuarter: 8, maxQuarter: 190, base: 54, perNode: 34, dot: 10, lanePad: 0, trackZone: 44, subTrackGap: 12 },
  label: { height: 26, pitch: 29, gap: 6, padX: 7, nameSize: 12.5, chipSize: 12, chipPadX: 5, chipGap: 4, flagSize: 12 },
} as const

export interface NodeLabelText {
  name: string
  /** Badge texts, already carrying their sign ("+DSA", "~IndexShare"), or a neutral note. */
  chips: string[]
  /** Small marker before the name ("New"). */
  flag?: string
}

export function labelWidth(text: NodeLabelText): number {
  const m = MAP_METRICS.label
  let width = m.padX * 2 + 2 /* border */ + estimateTextWidth(text.name, m.nameSize, true)
  if (text.flag) width += estimateTextWidth(text.flag, m.flagSize, true) + m.chipPadX * 2 + m.chipGap
  for (const chip of text.chips) width += estimateTextWidth(chip, m.chipSize) + m.chipPadX * 2 + m.chipGap
  return width
}

// ── Result types ───────────────────────────────────────────────────────────────────────────────────────────────
export interface QuarterBand {
  index: number
  year: number
  q: number // 1–4
  x: number
  width: number
  /** No release in this quarter: collapsed to the minimum width and drawn hatched. */
  empty: boolean
  /** Largest number of nodes any single lane has in this quarter. */
  maxLaneCount: number
}

export interface TimeScale {
  quarters: QuarterBand[]
  /** Left edge of the first quarter (the origin marker sits before it). */
  start: number
  /** Right edge of the last quarter. */
  end: number
  x(date: ReleasedDate): number
}

export interface TimelineLane {
  id: string // a VendorId, or OTHER_LANE
  vendorId: VendorId | null
  title: string
  sub: string
  y: number
  height: number
  /** y of the first sub-track line. */
  trackY: number
  subTracks: number
  modelIds: string[] // oldest first
}

export interface TimelineLabel {
  x: number
  y: number
  width: number
  height: number
  side: 'above' | 'below'
  level: number // 1 = nearest to the track
}

export interface TimelineNode {
  id: string
  laneId: string
  x: number
  y: number
  subTrack: number
  released: string
  precision: 'day' | 'month'
  /** Month precision renders as the month only. */
  dateLabel: string
  text: NodeLabelText
  label: TimelineLabel | null // null in the "dots" density
}

export interface TimelineEdge {
  from: string
  to: string
  kind: PredecessorKind
  x1: number
  y1: number
  x2: number
  y2: number
  /** Vertical bulge of the curve; non-zero when the edge passes other nodes of the lane. */
  bend: number
}

export interface TimelineTick {
  x: number
  label: string
  kind: 'year' | 'quarter'
}

export interface TimelineLayout {
  density: MapDensity
  headerWidth: number
  axisHeight: number
  /** Width and height of the timeline area. */
  width: number
  height: number
  /** Header column + timeline area. */
  scrollWidth: number
  /** True when the whole map fits the given container width (no horizontal scroll inside the map box). */
  fits: boolean
  origin: { x: number; width: number } | null
  quarters: QuarterBand[]
  ticks: TimelineTick[]
  lanes: TimelineLane[]
  nodes: TimelineNode[]
  edges: TimelineEdge[]
}

export interface LayoutOptions {
  /** Width available to the whole map, lane-header column included. */
  width: number
  density?: MapDensity
  labelOf?: (model: ArchitectureModel) => NodeLabelText
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
const defaultLabel = (m: ArchitectureModel): NodeLabelText => ({ name: m.mapLabel ?? m.name, chips: [] })

/** Lanes in the curated `VENDORS` order: one per vendor with at least two entries, then a shared lane for the rest. */
export function assignLanes(models: readonly ArchitectureModel[]): { id: string; vendorId: VendorId | null; title: string; sub: string; models: ArchitectureModel[] }[] {
  const byTime = (a: ArchitectureModel, b: ArchitectureModel) => parseReleased(a.released).t - parseReleased(b.released).t || a.id.localeCompare(b.id)
  const lanes: ReturnType<typeof assignLanes> = []
  const rest: ArchitectureModel[] = []
  for (const vendor of VENDORS) {
    const own = models.filter(m => m.vendorId === vendor.id)
    if (own.length >= 2) lanes.push({ id: vendor.id, vendorId: vendor.id, title: vendor.name, sub: vendor.chinese, models: [...own].sort(byTime) })
    else rest.push(...own)
  }
  if (rest.length) lanes.push({ id: OTHER_LANE, vendorId: null, title: 'Other vendors', sub: '其他厂商', models: rest.sort(byTime) })
  return lanes
}

/**
 * Piecewise-linear time scale by calendar quarter. A quarter's width grows with the busiest lane in it
 * (clamp(base + perNode × maxLaneCount, min, max)), so a crowded year is not crushed; an empty quarter collapses to
 * the minimum. `available` is the width the quarters may use: in the full density they stretch to fill it and never
 * shrink below their natural width; with `shrink` they are scaled to fit it exactly.
 */
export function buildTimeScale(
  models: readonly ArchitectureModel[],
  options: { available: number; start?: number; density?: MapDensity; shrink?: boolean } = { available: 0 },
): TimeScale {
  const metrics = MAP_METRICS[options.density ?? 'full']
  const start = options.start ?? 0
  const dates = models.map(m => parseReleased(m.released))
  if (!dates.length) return { quarters: [], start, end: start, x: () => start }
  const first = Math.min(...dates.map(d => d.quarter))
  const last = Math.max(...dates.map(d => d.quarter))
  const lanes = assignLanes(models)

  const raw: { index: number; maxLaneCount: number; natural: number }[] = []
  for (let index = first; index <= last; index++) {
    const maxLaneCount = Math.max(0, ...lanes.map(lane => lane.models.filter(m => parseReleased(m.released).quarter === index).length))
    const natural = maxLaneCount === 0 ? metrics.minQuarter : clamp(metrics.base + metrics.perNode * maxLaneCount, metrics.minQuarter, metrics.maxQuarter)
    raw.push({ index, maxLaneCount, natural })
  }
  const emptyTotal = raw.filter(r => r.maxLaneCount === 0).reduce((sum, r) => sum + r.natural, 0)
  const busyTotal = raw.filter(r => r.maxLaneCount > 0).reduce((sum, r) => sum + r.natural, 0)
  const room = options.available - emptyTotal
  const factor = busyTotal === 0 ? 1 : options.shrink ? Math.max(room, busyTotal * 0.1) / busyTotal : Math.max(1, room / busyTotal)

  const quarters: QuarterBand[] = []
  let x = start
  for (const r of raw) {
    const { year, q } = quarterBounds(r.index)
    const width = r.maxLaneCount === 0 ? r.natural : r.natural * factor
    quarters.push({ index: r.index, year, q, x, width, empty: r.maxLaneCount === 0, maxLaneCount: r.maxLaneCount })
    x += width
  }
  const position = (date: ReleasedDate) => {
    const band = quarters.find(b => b.index === date.quarter) ?? (date.quarter < first ? quarters[0] : quarters[quarters.length - 1])
    const { start: from, end: to } = quarterBounds(band.index)
    const inset = Math.min(6, band.width * 0.12)
    const fraction = clamp((date.t - from) / (to - from), 0, 1)
    return band.x + inset + fraction * (band.width - inset * 2)
  }
  return { quarters, start, end: x, x: position }
}

type Anchor = 'center' | 'left' | 'right'
const ANCHORS: Anchor[] = ['center', 'left', 'right']
/** How far a label that extends to one side still reaches past its dot, so the two stay visually attached. */
const ANCHOR_OVERHANG = 14

/**
 * Places one lane's labels. Each label sits over its dot — centred, or extending to the left / right of it — and is
 * put greedily into the first row where it does not collide (rows alternate above / below the track). Lanes are
 * small, so every combination of anchors is tried and the one needing the fewest rows wins; ties prefer centred
 * labels, then the earlier combination, so the result is deterministic.
 */
function placeLabels(items: { x: number; width: number }[], laneWidth: number): { left: number; boxWidth: number; row: number }[] {
  const gap = MAP_METRICS.label.gap
  const leftFor = (item: { x: number; width: number }, anchor: Anchor) => {
    const wanted = anchor === 'center' ? item.x - item.width / 2 : anchor === 'left' ? item.x + ANCHOR_OVERHANG - item.width : item.x - ANCHOR_OVERHANG
    return clamp(wanted, 2, Math.max(2, laneWidth - item.width - 2))
  }
  const attempt = (anchors: Anchor[]) => {
    const rows: { x: number; width: number }[][] = []
    const boxes = items.map((item, i) => {
      const left = leftFor(item, anchors[i])
      let row = 0
      while ((rows[row] ?? []).some(other => left < other.x + other.width + gap && other.x < left + item.width + gap)) row += 1
      ;(rows[row] ??= []).push({ x: left, width: item.width })
      return { left, boxWidth: item.width, row }
    })
    const above = Math.max(1, ...boxes.map(b => (b.row % 2 === 0 ? b.row / 2 + 1 : 0)))
    const below = Math.max(0, ...boxes.map(b => (b.row % 2 === 1 ? (b.row + 1) / 2 : 0)))
    const cost = (above + below) * 10_000 + anchors.filter(a => a !== 'center').length * 100 + boxes.reduce((sum, b) => sum + b.row, 0)
    return { boxes, cost }
  }
  // Exhaustive for the lane sizes this catalog has; beyond that only the plain centred placement is used.
  if (items.length > 8) return attempt(items.map(() => 'center')).boxes
  let best = attempt(items.map(() => 'center'))
  const total = ANCHORS.length ** items.length
  for (let code = 1; code < total; code++) {
    const anchors = items.map((_, i) => ANCHORS[Math.floor(code / ANCHORS.length ** i) % ANCHORS.length])
    const candidate = attempt(anchors)
    if (candidate.cost < best.cost) best = candidate
  }
  return best.boxes
}

export function layoutTimeline(models: readonly ArchitectureModel[], options: LayoutOptions): TimelineLayout {
  const density: MapDensity = options.density ?? (options.width < COMPACT_BELOW ? 'dots' : 'full')
  const metrics = MAP_METRICS[density]
  const label = MAP_METRICS.label
  const labelOf = options.labelOf ?? defaultLabel
  const full = density === 'full'

  const available = Math.max(0, options.width - metrics.headerWidth)
  const leftPad = full ? metrics.originWidth : 6
  const scale = buildTimeScale(models, { available: available - leftPad - metrics.rightPad, start: leftPad, density, shrink: !full })
  const width = Math.max(full ? 0 : available, scale.end + metrics.rightPad)

  const lanes: TimelineLane[] = []
  const nodes: TimelineNode[] = []
  let y = metrics.axisHeight

  for (const lane of assignLanes(models)) {
    // 1. Dots at their true x; a dot closer than the dot size to the previous one moves to the next sub-track.
    const lastX: number[] = []
    const placed = lane.models.map(model => {
      const date = parseReleased(model.released)
      const x = scale.x(date)
      let subTrack = lastX.findIndex(previous => x - previous >= metrics.dot + 2)
      if (subTrack === -1) subTrack = lastX.length
      lastX[subTrack] = x
      return { model, date, x, subTrack }
    })
    const subTracks = Math.max(1, lastX.length)

    // 2. Labels, greedily into staggered rows: above the track, below it, further above, further below, …
    const texts = placed.map(node => labelOf(node.model))
    const boxes = full ? placeLabels(placed.map((node, i) => ({ x: node.x, width: Math.min(labelWidth(texts[i]), Math.max(60, width - 4)) })), width) : placed.map(() => null)
    const above = full ? Math.max(1, ...boxes.map(b => (b && b.row % 2 === 0 ? b.row / 2 + 1 : 0))) : 0
    const below = full ? Math.max(0, ...boxes.map(b => (b && b.row % 2 === 1 ? (b.row + 1) / 2 : 0))) : 0

    const trackZone = metrics.trackZone + (subTracks - 1) * metrics.subTrackGap
    const trackTop = y + metrics.lanePad + above * label.pitch
    const firstTrack = full ? trackTop + metrics.trackZone / 2 : y + trackZone / 2 - ((subTracks - 1) * metrics.subTrackGap) / 2
    const height = metrics.lanePad * 2 + above * label.pitch + trackZone + below * label.pitch

    placed.forEach((node, i) => {
      const box = boxes[i]
      const text = texts[i]
      const inset = (label.pitch - label.height) / 2
      const placedLabel: TimelineLabel | null = box
        ? box.row % 2 === 0
          ? { x: box.left, y: trackTop - (box.row / 2 + 1) * label.pitch + inset, width: box.boxWidth, height: label.height, side: 'above', level: box.row / 2 + 1 }
          : { x: box.left, y: trackTop + trackZone + ((box.row - 1) / 2) * label.pitch + inset, width: box.boxWidth, height: label.height, side: 'below', level: (box.row + 1) / 2 }
        : null
      nodes.push({
        id: node.model.id,
        laneId: lane.id,
        x: node.x,
        y: firstTrack + node.subTrack * metrics.subTrackGap,
        subTrack: node.subTrack,
        released: node.model.released,
        precision: node.date.precision,
        dateLabel: formatReleased(node.model.released),
        text,
        label: placedLabel,
      })
    })
    lanes.push({ id: lane.id, vendorId: lane.vendorId, title: lane.title, sub: lane.sub, y, height, trackY: firstTrack, subTracks, modelIds: lane.models.map(m => m.id) })
    y += height
  }

  // 3. Edges follow `predecessorId`. An edge that passes other nodes of its lane bulges away from the track.
  const edges: TimelineEdge[] = []
  for (const model of models) {
    const to = nodes.find(n => n.id === model.id)
    const from = model.predecessorId ? nodes.find(n => n.id === model.predecessorId) : undefined
    if (!to || !from) continue
    const lo = Math.min(from.x, to.x)
    const hi = Math.max(from.x, to.x)
    const passes = nodes.some(n => n.laneId === to.laneId && n.id !== from.id && n.id !== to.id && n.x > lo + 0.5 && n.x < hi - 0.5)
    edges.push({ from: from.id, to: to.id, kind: model.predecessorKind ?? 'successor', x1: from.x, y1: from.y, x2: to.x, y2: to.y, bend: passes ? -(metrics.trackZone / 2 - 3) : 0 })
  }

  // 4. Axis ticks: a year label where a year starts (or at the first quarter), a quarter label on every busy quarter.
  const ticks: TimelineTick[] = []
  scale.quarters.forEach((band, i) => {
    if (i === 0 || band.q === 1) ticks.push({ x: band.x, label: String(band.year), kind: 'year' })
    if (full && !band.empty) ticks.push({ x: band.x + band.width / 2, label: `Q${band.q}`, kind: 'quarter' })
  })

  const scrollWidth = metrics.headerWidth + width
  return {
    density,
    headerWidth: metrics.headerWidth,
    axisHeight: metrics.axisHeight,
    width,
    height: y,
    scrollWidth,
    fits: scrollWidth <= options.width + 0.5,
    origin: full ? { x: 0, width: metrics.originWidth } : null,
    quarters: scale.quarters,
    ticks,
    lanes,
    nodes,
    edges,
  }
}

export type NeighborKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'

/**
 * Keyboard neighbour of a node: ←/→ along its lane, ↑/↓ to the node nearest in time in the adjacent lane,
 * Home/End to the lane's first / last node. Returns null at an edge (or for an unknown id).
 */
export function neighborNode(layout: TimelineLayout, id: string, key: NeighborKey): string | null {
  const node = layout.nodes.find(n => n.id === id)
  if (!node) return null
  const inLane = (laneId: string) => layout.nodes.filter(n => n.laneId === laneId).sort((a, b) => a.x - b.x || a.subTrack - b.subTrack)
  const own = inLane(node.laneId)
  const index = own.findIndex(n => n.id === id)
  if (key === 'ArrowLeft') return own[index - 1]?.id ?? null
  if (key === 'ArrowRight') return own[index + 1]?.id ?? null
  if (key === 'Home') return own[0].id === id ? null : own[0].id
  if (key === 'End') return own[own.length - 1].id === id ? null : own[own.length - 1].id
  const laneIndex = layout.lanes.findIndex(l => l.id === node.laneId)
  const target = layout.lanes[laneIndex + (key === 'ArrowDown' ? 1 : -1)]
  if (!target) return null
  const candidates = inLane(target.id)
  if (!candidates.length) return null
  return candidates.reduce((best, n) => (Math.abs(n.x - node.x) < Math.abs(best.x - node.x) ? n : best)).id
}

/** SVG path of an edge (a straight segment, or a quadratic curve when it bends around other nodes). */
export function edgePath(edge: TimelineEdge): string {
  if (!edge.bend) return `M${edge.x1.toFixed(1)},${edge.y1.toFixed(1)} L${edge.x2.toFixed(1)},${edge.y2.toFixed(1)}`
  const cx = (edge.x1 + edge.x2) / 2
  const cy = Math.min(edge.y1, edge.y2) + edge.bend * 2
  return `M${edge.x1.toFixed(1)},${edge.y1.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${edge.x2.toFixed(1)},${edge.y2.toFixed(1)}`
}
