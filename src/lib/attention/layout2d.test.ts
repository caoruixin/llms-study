import { describe, expect, it } from 'vitest'
import { MECHANISMS } from '../../data/architectureTerms'
import { LAST_FRAME, PHASES, TOKENS, buildAttentionTrace, isCompressed, isRecurrent } from './engine'
import { buildSceneFrame } from './sceneGraph'
import { EDGE_BUDGET, FONT, HEADER_PAD, LINE, PAD, TOKEN_SHORT, estimateWidth, fitLabel, fitWhole, layoutScene, tokenLabel, weightStroke, type Box, type Layout2D, type LayoutEdge } from './layout2d'

const WIDTHS = [358, 560, 1100] as const
const FOCUS = [null, 0, 3] as const
const EPS = 0.011

const overlap = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > EPS
const onBox = (point: [number, number], box: Box) => point[0] >= box.x - EPS && point[0] <= box.x + box.w + EPS && point[1] >= box.y - EPS && point[1] <= box.y + box.h + EPS

type Segment = [[number, number], [number, number]]
const segments = (edge: LayoutEdge): Segment[] => edge.points.slice(1).map((point, index) => [edge.points[index], point])
/** Proper intersection or collinear overlap of two axis-aligned or general segments (shared endpoints count). */
function intersects([p1, p2]: Segment, [p3, p4]: Segment): boolean {
  const cross = (a: [number, number], b: [number, number], c: [number, number]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const within = (a: [number, number], b: [number, number], c: [number, number]) => Math.min(a[0], b[0]) - EPS <= c[0] && c[0] <= Math.max(a[0], b[0]) + EPS && Math.min(a[1], b[1]) - EPS <= c[1] && c[1] <= Math.max(a[1], b[1]) + EPS
  const d1 = cross(p3, p4, p1), d2 = cross(p3, p4, p2), d3 = cross(p1, p2, p3), d4 = cross(p1, p2, p4)
  if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true
  return (Math.abs(d1) <= EPS && within(p3, p4, p1)) || (Math.abs(d2) <= EPS && within(p3, p4, p2)) || (Math.abs(d3) <= EPS && within(p1, p2, p3)) || (Math.abs(d4) <= EPS && within(p1, p2, p4))
}

describe('text metrics', () => {
  it('estimates CJK at 1em, Latin at 0.55em and other marks in between', () => {
    expect(estimateWidth('理解')).toBeCloseTo(2 * FONT)
    expect(estimateWidth('Cache')).toBeCloseTo(5 * 0.55 * FONT)
    expect(estimateWidth('α')).toBeCloseTo(0.6 * FONT)
    expect(estimateWidth('→')).toBeCloseTo(FONT)
    expect(estimateWidth('t5', 20)).toBeCloseTo(2 * 0.55 * 20)
    expect(estimateWidth('')).toBe(0)
  })
  it('picks the first label that fits, then truncates, then gives up', () => {
    expect(fitLabel(['Attention output', 'Output'], 200)).toBe('Attention output')
    expect(fitLabel(['Attention output', 'Output'], 60)).toBe('Output')
    expect(fitLabel(['Attention'], 30)).toBe('Att…')
    expect(estimateWidth(fitLabel(['Attention'], 30))).toBeLessThanOrEqual(30)
    expect(fitLabel(['Attention'], 5)).toBe('')
    expect(fitLabel([], 100)).toBe('')
    expect(fitWhole(['not yet seen', '未到达'], 40)).toBe('未到达')
    expect(fitWhole(['not yet seen', '未到达'], 30)).toBe('')
  })
  it('encodes a weight monotonically in stroke width and opacity', () => {
    expect(weightStroke(0)).toEqual({ strokeWidth: 1, opacity: 0.3 })
    expect(weightStroke(1)).toEqual({ strokeWidth: 7, opacity: 1 })
    expect(weightStroke(0.5)).toEqual({ strokeWidth: 4, opacity: 0.65 })
    expect(weightStroke(1, 2).strokeWidth).toBe(3)
    expect(weightStroke(1, -4).strokeWidth).toBe(1)
    for (let i = 1; i <= 20; i++) {
      expect(weightStroke(i / 20).strokeWidth).toBeGreaterThan(weightStroke((i - 1) / 20).strokeWidth)
      expect(weightStroke(i / 20).opacity).toBeGreaterThan(weightStroke((i - 1) / 20).opacity)
    }
  })
})

describe.each(MECHANISMS)('%s 2D layout', id => {
  const trace = buildAttentionTrace(id)
  const frames = Array.from({ length: LAST_FRAME + 1 }, (_, frame) => buildSceneFrame(trace, frame))
  // 13 mechanisms × 48 frames × 3 widths × 3 focus states. Laid out once; each test walks the same layouts.
  const layouts = WIDTHS.flatMap(width => FOCUS.flatMap(focus => frames.map((scene, frame) => ({ layout: layoutScene(scene, { width, focus }), context: `${id} frame ${frame} width ${width} focus ${focus}`, frame, focus }))))
  const each = (check: (layout: Layout2D, context: string, frame: number, focus: number | null) => void) => {
    for (const item of layouts) check(item.layout, item.context, item.frame, item.focus)
  }
  /** `expect` is too slow for the innermost loops (hundreds of thousands of boxes): fail with a message instead. */
  const must = (condition: boolean, message: () => string) => { if (!condition) throw new Error(message()) }

  it('uses the variant of its family and the requested width', () => {
    each((layout, context) => {
      expect(layout.variant, context).toBe(id === 'csa2' ? 'structural' : isRecurrent(id) ? 'recurrent' : 'attention')
      expect(WIDTHS, context).toContain(layout.width)
      expect(layout.height, context).toBeGreaterThan(100)
      expect(layout.nodes.length, context).toBeGreaterThan(0)
    })
  })

  it('keeps every box inside the canvas', () => {
    let boxes = 0
    each((layout, context) => {
      for (const box of [...layout.nodes, ...layout.headers, ...layout.regions]) {
        boxes++
        must(box.x >= -EPS && box.y >= -EPS && box.x + box.w <= layout.width + EPS && box.y + box.h <= layout.height + EPS, () => `${context}: ${box.id} is out of bounds ${JSON.stringify([box.x, box.y, box.w, box.h])} in ${layout.width}×${layout.height}`)
        must(box.w > 0 && box.h > 0, () => `${context}: ${box.id} has no size`)
      }
      for (const edge of layout.edges) for (const [x, y] of edge.points) must(x >= -EPS && x <= layout.width + EPS && y >= -EPS && y <= layout.height + EPS, () => `${context}: edge ${edge.id} leaves the canvas at ${x},${y}`)
    })
    expect(boxes).toBeGreaterThan(1000)
  })

  it('never overlaps two boxes: nodes, axis headers, or a node with a header', () => {
    each((layout, context) => {
      const boxes = [...layout.nodes, ...layout.headers]
      expect(new Set(layout.nodes.map(node => node.id)).size, `${context} unique ids`).toBe(layout.nodes.length)
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        if (overlap(boxes[i], boxes[j])) throw new Error(`${context}: ${boxes[i].id} overlaps ${boxes[j].id}`)
      }
    })
  })

  it('fits every label inside its box at 12px', () => {
    let labels = 0
    each((layout, context) => {
      for (const node of layout.nodes) {
        const lines = [node.label, node.sub ?? ''].filter(Boolean)
        labels += lines.length
        for (const line of lines) must(estimateWidth(line) <= node.textWidth - 2 * PAD + EPS, () => `${context}: ${node.id} "${line}" needs ${estimateWidth(line)}px, has ${node.textWidth - 2 * PAD}px`)
        must(lines.length * LINE <= node.h + EPS, () => `${context}: ${node.id} has ${lines.length} lines in ${node.h}px`)
        must(node.textWidth <= node.w + EPS, () => `${context}: ${node.id} text zone is wider than its box`)
      }
      for (const header of layout.headers) {
        const lines = [header.label, header.sub ?? ''].filter(Boolean)
        labels += lines.length
        for (const line of lines) must(estimateWidth(line) <= header.w - 2 * (header.pad ?? HEADER_PAD) + EPS, () => `${context}: ${header.id} "${line}" needs ${estimateWidth(line)}px, has ${header.w - 2 * (header.pad ?? HEADER_PAD)}px`)
        must(lines.length * LINE <= header.h + EPS, () => `${context}: ${header.id} has ${lines.length} lines in ${header.h}px`)
      }
      for (const region of layout.regions) if (region.label) must(estimateWidth(region.label) <= region.w - 2 * PAD + EPS, () => `${context}: ${region.id} label does not fit`)
    })
    expect(labels).toBeGreaterThan(1000)
  })

  it('names what it draws: every chip and every axis header carries text', () => {
    each((layout, context) => {
      for (const node of layout.nodes) if (node.shape === 'chip') must(node.label !== '', () => `${context}: chip ${node.id} has no label`)
      for (const header of layout.headers) must(header.label !== '', () => `${context}: header ${header.id} has no label`)
    })
  })

  it('ends every edge on a node, and only feedback edges go up a band', () => {
    let edges = 0
    each((layout, context) => {
      const nodes = new Map(layout.nodes.map(node => [node.id, node]))
      const order = new Map(layout.bands.map((band, index) => [band.id, index]))
      for (const node of layout.nodes) must(order.has(node.band), () => `${context}: ${node.id} is in an unknown band ${node.band}`)
      for (let i = 1; i < layout.bands.length; i++) must(layout.bands[i].y >= layout.bands[i - 1].y, () => `${context}: bands are out of order`)
      for (const edge of layout.edges) {
        edges++
        const from = nodes.get(edge.from), to = nodes.get(edge.to)
        must(Boolean(from && to), () => `${context}: edge ${edge.id} connects ${edge.from} → ${edge.to}, which are not both placed`)
        must(edge.points.length >= 2, () => `${context}: edge ${edge.id} has no path`)
        must(onBox(edge.points[0], from!), () => `${context}: edge ${edge.id} does not start on ${edge.from}`)
        must(onBox(edge.points[edge.points.length - 1], to!), () => `${context}: edge ${edge.id} does not end on ${edge.to}`)
        const up = order.get(to!.band)! < order.get(from!.band)!
        must(up === edge.feedback, () => `${context}: edge ${edge.id} goes ${from!.band} → ${to!.band} with feedback=${edge.feedback}`)
        // Between bands an edge only ever travels down; a detour inside one band may go round a neighbour.
        if (!edge.feedback && from!.band !== to!.band) for (const [a, b] of segments(edge)) must(b[1] >= a[1] - EPS, () => `${context}: edge ${edge.id} climbs between bands`)
      }
    })
    expect(edges).toBeGreaterThan(1000)
  })

  it('draws strands that never intersect, vertical, inside their own token column', () => {
    each((layout, context) => {
      const strands = layout.edges.filter(edge => edge.kind === 'strand')
      for (const strand of strands) {
        expect(strand.points, `${context} ${strand.id}`).toHaveLength(2)
        expect(strand.points[0][0], `${context} ${strand.id} is vertical`).toBe(strand.points[1][0])
        expect(strand.points[1][1], `${context} ${strand.id} flows down`).toBeGreaterThan(strand.points[0][1])
      }
      for (let i = 0; i < strands.length; i++) for (let j = i + 1; j < strands.length; j++) {
        if (intersects(segments(strands[i])[0], segments(strands[j])[0])) throw new Error(`${context}: strands ${strands[i].id} and ${strands[j].id} intersect`)
      }
      if (layout.variant !== 'attention') expect(strands, context).toHaveLength(0)
    })
  })

  it('encodes weight relative to the row maximum, monotonically, on strands and on weight cells', () => {
    each((layout, context) => {
      const rows = new Map<string, LayoutEdge[]>()
      for (const strand of layout.edges.filter(edge => edge.kind === 'strand')) rows.set(strand.row!, [...(rows.get(strand.row!) ?? []), strand])
      for (const [row, strands] of rows) {
        const sorted = [...strands].sort((a, b) => a.weight! - b.weight!)
        for (let i = 1; i < sorted.length; i++) {
          expect(sorted[i].strokeWidth, `${context} ${row} width`).toBeGreaterThanOrEqual(sorted[i - 1].strokeWidth)
          expect(sorted[i].opacity, `${context} ${row} opacity`).toBeGreaterThanOrEqual(sorted[i - 1].opacity)
          if (sorted[i].weight! > sorted[i - 1].weight! + 0.02) expect(sorted[i].opacity, `${context} ${row} distinguishes ${sorted[i - 1].weight} from ${sorted[i].weight}`).toBeGreaterThan(sorted[i - 1].opacity)
        }
        const top = sorted[sorted.length - 1]
        expect(top.rel, `${context} ${row} maximum`).toBeCloseTo(1)
        expect(top.opacity, context).toBe(1)
        for (const strand of strands) { expect(strand.strokeWidth, context).toBeGreaterThanOrEqual(1); expect(strand.strokeWidth, context).toBeLessThanOrEqual(7); expect(strand.opacity, context).toBeGreaterThanOrEqual(0.3) }
      }
      const cells = new Map<string, number[]>()
      for (const node of layout.nodes) if (node.shape === 'weight' && node.rel !== undefined) cells.set(node.row!, [...(cells.get(node.row!) ?? []), node.rel])
      for (const [row, rels] of cells) { expect(Math.max(...rels), `${context} ${row}`).toBeCloseTo(1); for (const rel of rels) { expect(rel).toBeGreaterThan(0); expect(rel).toBeLessThanOrEqual(1 + EPS) } }
    })
  })

  it('draws every operation path, except other heads\' strands once the frame is over the edge budget', () => {
    each((layout, context, frame, focus) => {
      const scene = frames[frame]
      const strandPaths = scene.edges.filter(edge => edge.path === 'score' || edge.path === 'aggregate')
      const over = scene.edges.length > EDGE_BUDGET
      expect(layout.allHeads, context).toBe(!over || layout.variant !== 'attention')
      if (layout.variant !== 'attention') { expect(layout.edges, context).toHaveLength(scene.edges.length); return }
      const shown = over ? strandPaths.filter(edge => edge.head === (focus ?? 0)) : strandPaths
      expect(layout.strandHead, context).toBe(over ? focus ?? 0 : null)
      expect(layout.edges.filter(edge => edge.kind === 'strand').map(edge => edge.id).sort(), context).toEqual(shown.map(edge => edge.id).sort())
      expect(layout.hiddenStrands, context).toBe(strandPaths.length - shown.length)
      expect(layout.edges.filter(edge => edge.kind === 'flow'), context).toHaveLength(scene.edges.length - strandPaths.length)
      expect(new Set(layout.edges.map(edge => edge.id)).size, context).toBe(layout.edges.length)
    })
  })

  it('places every scene node exactly once and makes it selectable', () => {
    each((layout, context, frame) => {
      const scene = frames[frame]
      const selectable = new Set(layout.nodes.map(node => node.nodeId))
      // Mask · Softmax is the row of weight cells; every other scene node is one box.
      for (const node of scene.nodes) expect(selectable.has(node.id), `${context} ${node.id}`).toBe(true)
      for (const node of scene.nodes.filter(candidate => candidate.role !== 'score')) expect(layout.nodes.filter(candidate => candidate.id === node.id), `${context} ${node.id}`).toHaveLength(1)
    })
  })

  it('is stable: the same height for every stage and every head focus of a mechanism at a width', () => {
    for (const width of WIDTHS) {
      const heights = new Set(frames.flatMap(scene => FOCUS.map(focus => layoutScene(scene, { width, focus }).height)))
      expect([...heights], `${id} width ${width}`).toHaveLength(1)
      // A chip keeps its place from frame to frame.
      const first = new Map(layoutScene(frames[0], { width, focus: null }).nodes.filter(node => node.shape === 'chip' && node.band !== 'project' && node.band !== 'cache').map(node => [node.id, node]))
      for (const scene of frames) for (const node of layoutScene(scene, { width, focus: null }).nodes) {
        const before = first.get(node.id)
        if (before && node.shape === 'chip') expect([node.x, node.y, node.w, node.h], `${id} ${node.id} frame ${scene.t * PHASES + scene.stage}`).toEqual([before.x, before.y, before.w, before.h])
      }
    }
  })

  it('writes a one-sentence text summary of each step', () => {
    each((layout, context, frame) => {
      const scene = frames[frame]
      expect(layout.summary, context).toContain(`token t${scene.t + 1}`)
      expect(layout.summary, context).toContain(scene.title)
      expect(layout.summary, context).toContain(`${scene.edges.length} operation`)
    })
  })
})

describe('narrower than the design width', () => {
  // 390px phones give the diagram ~352px; a 360px Android or a 320px phone gives less. The layout must still hold.
  it.each([300, 322, 340, 352])('at %ipx: boxes in bounds, no overlap, labels fit, weights still legible', width => {
    for (const id of MECHANISMS) {
      const trace = buildAttentionTrace(id)
      for (const frame of [0, 19, 25, 26, 43, 44, 45, 46, 47]) {
        const layout = layoutScene(buildSceneFrame(trace, frame), { width, focus: 1 })
        const boxes = [...layout.nodes, ...layout.headers]
        for (const box of boxes) if (box.x < -EPS || box.x + box.w > layout.width + EPS || box.y + box.h > layout.height + EPS) throw new Error(`${id} ${frame} ${width}: ${box.id} out of bounds`)
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (overlap(boxes[i], boxes[j])) throw new Error(`${id} ${frame} ${width}: ${boxes[i].id} overlaps ${boxes[j].id}`)
        for (const node of layout.nodes) for (const line of [node.label, node.sub ?? '']) if (estimateWidth(line) > node.textWidth - 2 * PAD + EPS) throw new Error(`${id} ${frame} ${width}: ${node.id} "${line}" does not fit`)
        for (const header of layout.headers) for (const line of [header.label, header.sub ?? '']) if (estimateWidth(line) > header.w - 2 * (header.pad ?? HEADER_PAD) + EPS) throw new Error(`${id} ${frame} ${width}: ${header.id} "${line}" does not fit`)
        for (const node of layout.nodes) if (node.weight !== undefined) expect(node.label, `${id} ${frame} ${width}: ${node.id} shows its weight`).toMatch(/^(0?\.\d{1,3}|1\.0+)$/)
        // Two decimals down to the diagram width of a 360px phone (322px); one (rounded) below that.
        if (width >= 322) for (const node of layout.nodes) if (node.weight !== undefined) expect(node.label.replace(/^0/, '').length, `${id} ${frame} ${width}: two decimals`).toBeGreaterThanOrEqual(3)
        else for (const node of layout.nodes) if (node.weight !== undefined) expect([node.weight.toFixed(1).replace(/^0/, ''), node.weight.toFixed(2).replace(/^0/, '')], `${id} ${frame} ${width}: rounded, not cut`).toContain(node.label)
      }
    }
  })
})

describe('token column headers', () => {
  // 358 / 560 / 1100 are the design widths; 572 and 470 are one panel of a 1440px and a 1100px comparison;
  // 352 is the diagram on a 390px phone and 322 on a 360px phone.
  const widths = [322, 352, 358, 470, 560, 572, 1100]
  const attention = MECHANISMS.filter(id => id !== 'csa2' && !isRecurrent(id))

  it('never cuts a token with an ellipsis: the full token, or its authored short form', () => {
    for (const id of attention) for (const width of widths) for (const frame of [0, 9, 45]) {
      const headers = layoutScene(buildSceneFrame(buildAttentionTrace(id), frame), { width, focus: null }).headers.filter(header => header.token !== undefined)
      expect(headers).toHaveLength(TOKENS.length)
      for (const header of headers) {
        const token = TOKENS[header.token!]
        expect(header.label, `${id} ${width}`).toBe(`t${header.token! + 1}`)
        expect(header.sub ?? '', `${id} ${width} ${token}`).not.toMatch(/…/)
        expect([token, TOKEN_SHORT[token]], `${id} ${width} ${token} → "${header.sub}"`).toContain(header.sub)
        expect(header.title, `${id} ${width}`).toBe(`t${header.token! + 1} 「${token}」`)
        expect(estimateWidth(header.sub!), `${id} ${width} ${token} fits its column`).toBeLessThanOrEqual(header.w + EPS)
      }
    }
  })

  it('shows "Cache" in full on every phone and "Attention" in full only where it fits', () => {
    const sub = (width: number, token: string) => layoutScene(buildSceneFrame(buildAttentionTrace('gqa'), 45), { width, focus: null }).headers.find(header => header.token === (TOKENS as readonly string[]).indexOf(token))!.sub
    for (const width of widths) expect(sub(width, 'Cache'), `Cache at ${width}`).toBe('Cache')
    expect(widths.map(width => sub(width, 'Attention'))).toEqual(['Attn', 'Attn', 'Attn', 'Attn', 'Attention', 'Attention', 'Attention'])
    for (const width of widths) for (const token of ['我', '想', '理解', '不同', '的', '机制']) expect(sub(width, token)).toBe(token)
  })

  it('tokenLabel: full, then short, then nothing — never a fragment', () => {
    expect(tokenLabel('Attention', 80)).toBe('Attention')
    expect(tokenLabel('Attention', 40)).toBe('Attn')
    expect(tokenLabel('Attention', 20)).toBe('')
    expect(tokenLabel('Cache', 33.25)).toBe('Cache')
    expect(tokenLabel('Cache', 30)).toBe('')
    expect(tokenLabel('理解', 24)).toBe('理解')
    expect(Object.keys(TOKEN_SHORT).every(token => (TOKENS as readonly string[]).includes(token))).toBe(true)
    for (const [token, short] of Object.entries(TOKEN_SHORT)) { expect(short.length).toBeLessThan(token.length); expect(short).not.toMatch(/…|\./) }
  })
})

describe('attention grid details', () => {
  const layoutOf = (id: (typeof MECHANISMS)[number], frame: number, width = 1100, focus: number | null = null) => layoutScene(buildSceneFrame(buildAttentionTrace(id), frame), { width, focus })

  it('lays the bands out top to bottom in the reading order', () => {
    expect(layoutOf('gqa', 45).bands.map(band => band.id)).toEqual(['tokens', 'project', 'cache', 'score', 'outputs', 'concat', 'projection', 'output'])
    expect(layoutOf('dsa', 45).bands.map(band => band.id)).toEqual(['tokens', 'project', 'cache', 'route', 'score', 'latent', 'outputs', 'concat', 'projection', 'output'])
    expect(layoutOf('mla', 45).bands.map(band => band.id)).toEqual(['tokens', 'project', 'cache', 'score', 'latent', 'outputs', 'concat', 'projection', 'output'])
    expect(layoutOf('kda', 45).bands.map(band => band.id)).toEqual(['heads', 'input', 'kv', 'gate', 'state', 'predict', 'write', 'query', 'outputs', 'concat', 'projection', 'output'])
    expect(layoutOf('csa2', 45).bands.map(band => band.id)).toEqual(['encoder', 'shared', 'L0', 'L1', 'L2', 'L3'])
  })

  it('gives a KV group a ROW and a bracket label that names the heads sharing it', () => {
    const gqa = layoutOf('gqa', 45)
    const rows = gqa.nodes.filter(node => node.id.startsWith('kv-project:'))
    expect(rows.map(node => node.sub)).toEqual(['H0·H1 share · 共享', 'H2·H3 share · 共享'])
    expect(rows[1].y).toBeGreaterThan(rows[0].y)
    expect(layoutOf('mha', 45).nodes.filter(node => node.id.startsWith('kv-project:')).map(node => node.sub)).toEqual(['H0 only · 独用', 'H1 only · 独用', 'H2 only · 独用', 'H3 only · 独用'])
    expect(layoutOf('mqa', 45).nodes.filter(node => node.id.startsWith('kv-project:')).map(node => node.sub)).toEqual(['H0–H3 share · 共享'])
    expect(layoutOf('gqa', 45, 358).nodes.filter(node => node.id.startsWith('kv-project:')).map(node => node.sub)).toEqual(['H0·H1', 'H2·H3'])
    // Cache cells of one token share a column; of one group, a row.
    const cell = (group: number, token: number) => gqa.nodes.find(node => node.id === `kv:g${group}:t${token}`)!
    expect(cell(0, 3).x).toBe(cell(1, 3).x)
    expect(cell(0, 3).y).toBe(cell(0, 5).y)
    expect(cell(1, 3).y).toBeGreaterThan(cell(0, 3).y)
    expect(cell(0, 5).x).toBeGreaterThan(cell(0, 3).x)
  })

  it('hatches the columns the causal mask hides and labels them', () => {
    const early = layoutOf('gqa', 2 * PHASES + 3)
    const masked = early.regions.filter(region => region.kind === 'masked')
    expect(masked).toHaveLength(2)
    expect(masked[0].label).toBe('not yet seen · 未到达 (mask = −∞)')
    const firstFuture = early.headers.find(header => header.token === 3)!
    expect(masked[0].x).toBeLessThanOrEqual(firstFuture.x)
    expect(early.headers.filter(header => header.axis === 'column').map(header => header.state)).toEqual(['past', 'past', 'current', 'future', 'future', 'future', 'future', 'future'])
    expect(layoutOf('gqa', 47).regions.filter(region => region.kind === 'masked')).toHaveLength(0)
    expect(layoutOf('gqa', 5 * PHASES + 3, 358).regions.find(region => region.kind === 'masked')!.label).toBe('未到达')
    expect(layoutOf('gqa', 6 * PHASES + 3, 358).regions.find(region => region.kind === 'masked')!.label).toBe('') // one 37px column: no room, the legend explains the hatch
    // No cell is ever placed in a hidden column.
    for (const node of early.nodes.filter(candidate => candidate.band === 'cache' && candidate.shape === 'cell' || candidate.shape === 'weight')) expect(node.x).toBeLessThan(masked[0].x)
  })

  it('marks window-evicted cells as ghosts and sparse entries as selected / skipped, by more than colour', () => {
    const swa = layoutOf('swa', 7 * PHASES + 1)
    expect(swa.nodes.filter(node => node.state === 'ghost')).toHaveLength(10) // five evicted columns × two KV groups
    expect(swa.nodes.filter(node => node.state === 'ghost' && node.nodeId).map(node => node.id).sort()).toEqual(['evicted:kv:g0:t4', 'evicted:kv:g1:t4'])
    expect(swa.nodes.find(node => node.id === 'eviction')!.y).toBeGreaterThan(swa.nodes.find(node => node.id === 'evicted:kv:g1:t4')!.y)
    const dsa = layoutOf('dsa', 7 * PHASES + 2)
    const row = dsa.nodes.filter(node => node.row === 'h0')
    expect(row).toHaveLength(8)
    expect(row.filter(node => node.mark === 'selected').map(node => node.label)).toEqual(['✓', '✓'])
    expect(row.filter(node => node.mark === 'skipped').every(node => node.label === '×' && node.state === 'skipped')).toBe(true)
    expect(layoutOf('dsa', 7 * PHASES + 1).nodes.filter(node => node.mark)).toHaveLength(0) // not before Route
    const scored = layoutOf('dsa', 7 * PHASES + 3).nodes.filter(node => node.row === 'h0' && node.weight !== undefined)
    expect(scored).toHaveLength(2)
    expect(scored.every(node => /^0\.\d{3}$/.test(node.label))).toBe(true)
    expect(layoutOf('dsa', 7 * PHASES + 3, 358).nodes.filter(node => node.row === 'h0' && node.weight !== undefined).every(node => /^\.\d{2}$/.test(node.label))).toBe(true)
    expect(layoutOf('gqa', 45).nodes.filter(node => node.mark)).toHaveLength(0)
  })

  it('spans a compressed summary over the columns of its block and keeps summary and window weights on separate lines', () => {
    const csa = layoutOf('csa', 45)
    const c0 = csa.nodes.find(node => node.id === 'summary:b0')!, c1 = csa.nodes.find(node => node.id === 'summary:b1')!
    const t1 = csa.headers.find(header => header.token === 0)!, t2 = csa.headers.find(header => header.token === 1)!
    // A cell is inset by 1px inside its column(s); a token header is the column itself.
    expect(c0.x).toBeCloseTo(t1.x + 1); expect(c0.x + c0.w).toBeCloseTo(t2.x + t2.w - 1)
    expect(c1.x).toBeGreaterThan(c0.x + c0.w)
    expect(isCompressed('csa')).toBe(true)
    const summaryWeight = csa.nodes.find(node => node.id === 'w:h0:summary:b0')!, windowWeight = csa.nodes.find(node => node.id === 'w:h0:window:t7')!
    expect(windowWeight.y).toBeGreaterThan(summaryWeight.y)
    const hca = layoutOf('hca', 45)
    const block = hca.nodes.find(node => node.id === 'summary:b0')!
    expect(block.w).toBeGreaterThan(3 * hca.headers.find(header => header.token === 0)!.w)
  })

  it('shows the focused head\'s strands, or H0\'s when nothing is focused, and all heads when the frame is small', () => {
    const none = layoutOf('gqa', 45)
    expect(none.allHeads).toBe(false); expect(none.strandHead).toBe(0)
    expect(none.edges.filter(edge => edge.kind === 'strand')).toHaveLength(8)
    expect(none.hiddenStrands).toBe(24)
    const h2 = layoutOf('gqa', 45, 1100, 2)
    expect(h2.strandHead).toBe(2)
    expect(new Set(h2.edges.filter(edge => edge.kind === 'strand').map(edge => edge.head))).toEqual(new Set([2]))
    const small = layoutOf('gqa', PHASES + 3)
    expect(small.allHeads).toBe(true)
    expect(small.edges.filter(edge => edge.kind === 'strand')).toHaveLength(8)
    expect(new Set(small.edges.filter(edge => edge.kind === 'strand').map(edge => edge.head))).toEqual(new Set([0, 1, 2, 3]))
    // Dashed while scoring, solid while aggregating.
    expect(layoutOf('gqa', 45).edges.filter(edge => edge.kind === 'strand').every(edge => edge.dashed)).toBe(true)
    expect(layoutOf('gqa', 46).edges.filter(edge => edge.kind === 'strand').every(edge => !edge.dashed)).toBe(true)
  })

  it('the recurrent write-back is the single upward edge per head; nothing else is feedback anywhere', () => {
    for (const id of ['gdn', 'kda'] as const) for (let frame = 0; frame <= LAST_FRAME; frame++) {
      const layout = layoutOf(id, frame)
      const feedback = layout.edges.filter(edge => edge.feedback)
      expect(feedback).toHaveLength(frame % PHASES === 4 ? 4 : 0)
      for (const edge of feedback) { expect(edge.from).toMatch(/^write:h\d$/); expect(edge.to).toMatch(/^state:h\d$/); expect(edge.points[edge.points.length - 1][1]).toBeLessThan(edge.points[0][1]) }
    }
    for (const id of MECHANISMS.filter(candidate => !isRecurrent(candidate))) for (const frame of [1, 20, 44, 45, 46, 47]) expect(layoutOf(id, frame).edges.filter(edge => edge.feedback)).toHaveLength(0)
    const state = layoutOf('kda', 45).nodes.find(node => node.id === 'state:h0')!
    expect(state.shape).toBe('grid'); expect(state.values).toHaveLength(4)
  })

  it('labels the structure-only diagram as such', () => {
    const csa2 = layoutOf('csa2', 44, 358)
    expect(csa2.headers.find(header => header.axis === 'note')!.label).toMatch(/^Structure only/)
    expect(csa2.nodes.every(node => node.weight === undefined && node.values === undefined)).toBe(true)
    expect(csa2.headers.filter(header => header.id.startsWith('row:L')).map(header => `${header.label} ${header.sub}`)).toEqual(['Layer 1 Full', 'Layer 2 Reindex', 'Layer 3 Reuse', 'Layer 4 Reuse'])
  })
})
