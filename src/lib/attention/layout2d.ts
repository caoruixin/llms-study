// 2D layout of one Lab frame. Pure: no React, no DOM, no measuring — text width is ESTIMATED (see estimateWidth),
// so the same function runs in the unit tests and in the browser and the tests can prove "no label overflows".
//
// It does not reuse the 3D scene's positions (those put queries between the cache and the scores, which is what
// makes lines cross). It reads the semantic hints on each scene node (role, token columns, head, KV group) and
// places everything on a grid in CSS pixels, 1 unit = 1px, so 12px text is 12px on screen.
//
// Three variants:
//   · attention  — one shared token-column grid, data flowing top → bottom:
//                  tokens → input → Cache rows → Route → Score/weight rows → Head outputs → Concat → Wᴼ → output.
//                  Labels live on the axes (column headers, gutter row chips), not on every cell.
//                  A cache→weight "strand" is a vertical line inside its token column, in a lane reserved at the
//                  right of every cell; two strands never share an x, so they cannot cross.
//   · recurrent  — one column per head: K/V → Decay → State → Predict → Write → Q → Output; the write-back into the
//                  State is the only upward edge and is drawn as a loop on the right of the column.
//   · structural — CSA2: shared memory in a row above a layer × role grid. No numbers.
import { TOKENS, isCompressed, isLatent } from './engine'
import type { SceneFrame, SceneHead, TraceEdge, TraceNode } from './sceneGraph'
import type { MechanismId } from '../../data/architectureTypes'
import type { StorageObject } from './engine'
import { formatWeight } from './format'

// ── Text metrics ────────────────────────────────────────────────────────────────────────────────────────────────
export const FONT = 12
/** Height of one line of 12px text. */
export const LINE = 14
/** Horizontal padding between a box edge and its text. */
export const PAD = 2
/** Axis headers are plain text without a border, so they need less. */
export const HEADER_PAD = 1

/**
 * Estimated rendered width of `text` in a proportional UI font: CJK (and arrows / math operators, which fonts draw
 * wide) ≈ 1em, Latin ≈ 0.55em, other marks (Greek, modifier letters, middle dots) ≈ 0.6em. Deliberately a little
 * generous, so a label that "fits" here fits on screen.
 */
export function estimateWidth(text: string, fontSize = FONT): number {
  let em = 0
  for (const char of text) {
    const code = char.codePointAt(0)!
    if (code < 0x80) em += 0.55
    else if (code >= 0x1d400 && code <= 0x1d7ff) em += 0.6
    else if (code >= 0x2e80 || (code >= 0x2190 && code <= 0x22ff)) em += 1
    else em += 0.6
  }
  return em * fontSize
}

/** The first candidate that fits `width`; otherwise the last one cut short with "…"; otherwise nothing. */
export function fitLabel(candidates: readonly string[], width: number, fontSize = FONT): string {
  for (const candidate of candidates) if (estimateWidth(candidate, fontSize) <= width) return candidate
  const chars = [...(candidates[candidates.length - 1] ?? '')]
  while (chars.length > 1 && estimateWidth(`${chars.join('')}…`, fontSize) > width) chars.pop()
  const cut = `${chars.join('')}…`
  return chars.length > 0 && estimateWidth(cut, fontSize) <= width ? cut : ''
}

/**
 * Authored short forms of the Lab's tokens, for columns too narrow for the full word. A token is never cut with
 * "…": `Att…` says nothing. The full token stays in the tooltip and in the accessible name.
 */
export const TOKEN_SHORT: Readonly<Record<string, string>> = { Attention: 'Attn' }

/** The token as a column header of `width`: the full token, else its authored short form, else nothing. */
export function tokenLabel(token: string, width: number, fontSize = FONT): string {
  return fitWhole([token, ...(TOKEN_SHORT[token] ? [TOKEN_SHORT[token]] : [])], width, fontSize)
}

/** The first candidate that fits `width` whole, or nothing: for notes that must not be cut mid-word. */
export function fitWhole(candidates: readonly string[], width: number, fontSize = FONT): string {
  return candidates.find(candidate => estimateWidth(candidate, fontSize) <= width) ?? ''
}

// ── Output types ────────────────────────────────────────────────────────────────────────────────────────────────
export type LayoutVariant = 'attention' | 'recurrent' | 'structural'
/** active: this stage works on it · ready: computed · pending: not computed yet · skipped: not selected · ghost: evicted. */
export type NodeState = 'active' | 'ready' | 'pending' | 'skipped' | 'ghost'
export type NodeShape = 'chip' | 'cell' | 'thin' | 'grid' | 'weight'
export interface Box { x: number; y: number; w: number; h: number }

export interface LayoutNode extends Box {
  /** Unique within the layout. Equals the scene node id when the box stands for one scene node. */
  id: string
  /** What a click selects: a scene node id or a storage object id. Absent when the box is not selectable. */
  nodeId?: string
  band: string
  shape: NodeShape
  /** Drawn text (12px). Empty when the meaning is on the axis. */
  label: string
  /** Second drawn line. */
  sub?: string
  /** Tooltip heading and body. */
  title: string
  detail: string
  state: NodeState
  /** Query head (hue). */
  head?: number
  /** Storage type (fill pattern). */
  store?: StorageObject['kind']
  /** Colour role when it is not a head's: the final output, a K/V projection… */
  role?: 'input' | 'memory' | 'operator' | 'output'
  /** Weight cells: the attention weight, and weight ÷ the largest weight in the row. */
  weight?: number
  rel?: number
  /** Weight cells: the row they belong to. */
  row?: string
  /** Sparse selection marker — drawn as a glyph, not only as a colour. */
  mark?: 'selected' | 'skipped'
  /** Where text may be drawn: the right part of a cell is the strand lane. */
  textWidth: number
  /** State heat grid. */
  values?: readonly (readonly number[])[]
}

export interface LayoutEdge {
  id: string
  /** Layout node ids. */
  from: string
  to: string
  /** Polyline. */
  points: [number, number][]
  kind: 'strand' | 'flow'
  operation: string
  head?: number
  weight?: number
  rel?: number
  row?: string
  strokeWidth: number
  opacity: number
  dashed: boolean
  /** The single kind of edge that goes up: a write-back into earlier state. */
  feedback: boolean
}

export interface LayoutBand { id: string; label: string; y: number; h: number }
export interface LayoutHeader extends Box {
  id: string
  axis: 'column' | 'row' | 'band' | 'note'
  label: string
  sub?: string
  token?: number
  head?: number
  state?: 'current' | 'past' | 'future'
  band?: string
  /** Padding the label was fitted with, when it is not HEADER_PAD. */
  pad?: number
  /** Full text for the tooltip when the drawn label is a short form. */
  title?: string
}
export interface LayoutRegion extends Box { id: string; kind: 'masked' | 'current'; label: string }

export interface Layout2D {
  variant: LayoutVariant
  width: number
  height: number
  nodes: LayoutNode[]
  edges: LayoutEdge[]
  bands: LayoutBand[]
  headers: LayoutHeader[]
  regions: LayoutRegion[]
  /** True when every head's strands are drawn (the frame has few enough paths). */
  allHeads: boolean
  /** The one head whose strands are drawn when `allHeads` is false. */
  strandHead: number | null
  /** Strands of other heads that were left out. */
  hiddenStrands: number
  /** One-sentence text equivalent of the picture, for `role="img"`. */
  summary: string
}

export interface LayoutOptions {
  /** Available width in CSS pixels. */
  width: number
  /** The focused Query Head, or null for "all heads". */
  focus: number | null
}

/** Draw every head's strands only up to this many operation paths in the frame. */
export const EDGE_BUDGET = 12
export const MIN_WIDTH = 300
const COLS = TOKENS.length

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const r2 = (value: number) => Math.round(value * 100) / 100
const flat = (text: string) => text.replace(/\n/g, ' ')
const stateOf = (node: TraceNode): NodeState => (!node.available ? 'pending' : node.active ? 'active' : 'ready')
const midY = (box: Box) => box.y + box.h / 2
const midX = (box: Box) => box.x + box.w / 2

/** Stroke width and opacity for a weight relative to the row maximum: both grow with the weight. */
export function weightStroke(rel: number, maxExtra = 6): { strokeWidth: number; opacity: number } {
  const share = clamp(rel, 0, 1)
  return { strokeWidth: r2(1 + Math.max(0, Math.min(6, maxExtra)) * share), opacity: r2(0.3 + 0.7 * share) }
}

interface Builder {
  nodes: LayoutNode[]
  edges: LayoutEdge[]
  headers: LayoutHeader[]
  bands: LayoutBand[]
  regions: LayoutRegion[]
  placed: Map<string, LayoutNode>
}
const builder = (): Builder => ({ nodes: [], edges: [], headers: [], bands: [], regions: [], placed: new Map() })

function addNode(b: Builder, node: LayoutNode): LayoutNode {
  const rounded = { ...node, x: r2(node.x), y: r2(node.y), w: r2(node.w), h: r2(node.h), textWidth: r2(node.textWidth) }
  b.nodes.push(rounded)
  b.placed.set(rounded.id, rounded)
  return rounded
}

/** A box for one scene node. `labels` are tried longest first. */
function sceneBox(b: Builder, scene: TraceNode, box: Box, band: string, shape: NodeShape, labels: readonly string[], subs: readonly string[] = [], extra: Partial<LayoutNode> = {}): LayoutNode {
  const textWidth = (extra.textWidth ?? box.w) - 2 * PAD
  const sub = subs.length && box.h >= 2 * LINE ? fitLabel(subs, textWidth) : ''
  return addNode(b, {
    id: scene.id, nodeId: scene.id, band, shape, ...box,
    label: fitLabel(labels, textWidth), sub: sub || undefined,
    title: flat(scene.label), detail: scene.detail, state: stateOf(scene), head: scene.head,
    store: scene.storage?.kind, textWidth: extra.textWidth ?? box.w, ...extra,
  })
}

function addHeader(b: Builder, header: Omit<LayoutHeader, 'label' | 'sub'> & { labels: readonly string[]; subs?: readonly string[] }): LayoutHeader {
  const { labels, subs, ...rest } = header
  const inner = rest.w - 2 * (rest.pad ?? HEADER_PAD)
  const sub = subs?.length && rest.h >= 2 * LINE ? fitLabel(subs, inner) : ''
  const result: LayoutHeader = { ...rest, x: r2(rest.x), y: r2(rest.y), w: r2(rest.w), h: r2(rest.h), label: fitLabel(labels, inner), sub: sub || undefined }
  b.headers.push(result)
  return result
}

function addEdge(b: Builder, edge: TraceEdge | { id: string; operation: string; head?: number }, from: string, to: string, points: [number, number][], style: Partial<LayoutEdge> = {}): void {
  b.edges.push({
    id: `${edge.id}`, from, to, points: points.map(([x, y]) => [r2(x), r2(y)] as [number, number]),
    kind: 'flow', operation: edge.operation, head: edge.head, strokeWidth: 1.5, opacity: 0.85, dashed: false, feedback: false, ...style,
  })
}

const finish = (b: Builder, variant: LayoutVariant, width: number, height: number, rest: Pick<Layout2D, 'allHeads' | 'strandHead' | 'hiddenStrands' | 'summary'>): Layout2D => ({
  variant, width, height: Math.ceil(height), nodes: b.nodes, edges: b.edges, bands: b.bands, headers: b.headers, regions: b.regions, ...rest,
})

// ── Attention variant ───────────────────────────────────────────────────────────────────────────────────────────
/** Mechanisms whose cache keeps only a window: they get a row that shows what was just evicted. */
const WINDOWED: Partial<Record<MechanismId, true>> = { swa: true, csa: true, hca: true }
/** Thin rows under the cache for index keys and compression buffers. Fixed per mechanism so the picture does not jump. */
const AUX_ROWS: Partial<Record<MechanismId, readonly ('index' | 'compressor')[]>> = { dsa: ['index'], qsa: ['index'], msa: ['index'], csa: ['index', 'compressor'], hca: ['compressor'] }

const headList = (heads: number[]): string => (heads.length === 4 ? 'H0–H3' : heads.map(h => `H${h}`).join('·'))

function layoutAttention(frame: SceneFrame, options: LayoutOptions): Layout2D {
  const b = builder()
  const W = Math.max(MIN_WIDTH, Math.floor(options.width))
  const { t, stage, mechanism: id } = frame
  const compressed = isCompressed(id), latent = isLatent(id)
  const byId = new Map(frame.nodes.map(node => [node.id, node]))
  const withRole = (role: TraceNode['role']) => frame.nodes.filter(node => node.role === role)

  // Columns: a gutter for row headers, then eight token columns. The left edge of the gutter is the "bus": the
  // lanes that carry x[t] and per-head results down past the rows.
  const G = clamp(Math.round(W * 0.14), 56, 148)
  const B = G <= 64 ? 10 : 16
  const colW = (W - G) / COLS
  const colX = (j: number) => G + j * colW
  const spanBox = (cols: [number, number]) => ({ x: colX(cols[0]) + 1, w: (cols[1] - cols[0] + 1) * colW - 2 })
  // The strand lane takes about a quarter of a cell, but on a narrow phone it gives way so that a two-decimal
  // weight (".12", ~20px + padding) still fits in the text zone; it never drops below 7px.
  const laneZone = Math.max(7, Math.min(clamp(colW * 0.26, 9, 30), colW - 2 - (estimateWidth('.00') + 2 * PAD + 0.4)))
  const chip = { x: B + 1, w: G - B - 3 }
  const chipRight = chip.x + chip.w
  const busLane = (index: number, count: number) => 1 + ((index + 0.5) * (B - 2)) / count
  const compactNumbers = colW - 2 - laneZone - 2 * PAD < estimateWidth('0.000')

  const ROW = 30, THIN = 18, GAP = 8
  let y = 0

  // Token header (column axis).
  const HEADER = 36
  for (let j = 0; j < COLS; j++) {
    // A token header is plain text centred in its column, so it may use the whole column width. The token is shown
    // in full or as its authored short form, never cut with an ellipsis.
    const shown = tokenLabel(TOKENS[j], colW)
    addHeader(b, { id: `token:${j}`, axis: 'column', x: colX(j), y, w: colW, h: HEADER, pad: 0, labels: [`t${j + 1}`], subs: shown ? [shown] : [], title: `t${j + 1} 「${TOKENS[j]}」`, token: j, state: j === t ? 'current' : j < t ? 'past' : 'future', band: 'tokens' })
  }
  b.bands.push({ id: 'tokens', label: 'Tokens', y, h: HEADER })
  y += HEADER + 6

  // Input: x[t] under its own column.
  const input = byId.get('input')!
  const inputW = Math.max(colW - 2, 52)
  const inputBox = sceneBox(b, input, { x: clamp(colX(t) + colW / 2 - inputW / 2, G + 1, W - 1 - inputW), y, w: inputW, h: 26 }, 'project', 'chip', [`x[t${t + 1}] · ${TOKENS[t]}`, `x[t${t + 1}]`, 'x'], [], { role: 'input' })
  b.bands.push({ id: 'project', label: 'Input', y, h: 26 })
  y += 26 + GAP

  // ── Cache band ──
  const cacheTop = y
  addHeader(b, { id: 'band:cache', axis: 'band', x: chip.x, y, w: chip.w, h: LINE, labels: ['Cache · 缓存', 'Cache'], band: 'cache' })
  y += LINE + 2
  const cacheRowsTop = y
  const projections = withRole('kv-project').sort((a, c) => (a.kvGroup ?? 0) - (c.kvGroup ?? 0))
  const cacheNodes = withRole('cache')
  interface CacheRow { key: string; y: number; windowed: boolean }
  const cacheRows: CacheRow[] = []
  const rowOfCache = (node: TraceNode) => (compressed ? (node.storage?.kind === 'window' || node.role === 'evicted' ? 'window' : 'summary') : `g${node.kvGroup ?? 0}`)
  const cellLane = (box: Box, slot: number, slots: number) => box.x + box.w - laneZone + ((slot + 0.5) * laneZone) / slots

  const sharing = (group: number) => {
    const heads = frame.heads.filter(head => head.kvGroup === group).map(head => head.head)
    const list = headList(heads)
    return heads.length > 1 ? [`${list} share · 共享`, `${list} share`, list] : [`${list} only · 独用`, `${list} only`, list]
  }
  const pushCacheRow = (key: string, windowed: boolean, header: () => void) => {
    cacheRows.push({ key, y, windowed })
    header()
    for (const node of cacheNodes.filter(candidate => rowOfCache(candidate) === key)) {
      const box = { ...spanBox(node.cols!), y, h: ROW }
      const label = node.id.startsWith('summary') ? [`C${node.id.slice('summary:b'.length)}`] : latent ? ['c·kᴿ', 'c'] : compressed ? ['KV'] : ['K|V', 'KV']
      sceneBox(b, node, box, 'cache', 'cell', label, [], { textWidth: box.w - laneZone, role: 'memory' })
    }
    y += ROW + 2
  }
  if (compressed) {
    const compress = withRole('compress')[0]
    pushCacheRow('summary', false, () => {
      const box = { ...chip, y, h: ROW }
      if (compress) sceneBox(b, compress, box, 'cache', 'chip', ['Summaries C', 'Summary', 'Sum C', 'C'], ['compress · 压缩', '压缩'], { role: 'operator' })
      else addHeader(b, { id: 'row:summary', axis: 'row', ...box, labels: ['Summaries C', 'Summary', 'Sum C', 'C'], subs: ['compressed · 压缩', '压缩'], band: 'cache' })
    })
    pushCacheRow('window', true, () => sceneBox(b, projections[0], { ...chip, y, h: ROW }, 'cache', 'chip', ['Window K = V', 'Window', 'Win'], ['last 3 · 最近 3 个', 'last 3', 'W = 3'], { role: 'operator' }))
  } else {
    for (const projection of projections) {
      const g = projection.kvGroup ?? 0
      const windowed = id === 'swa'
      pushCacheRow(`g${g}`, windowed, () => sceneBox(b, projection, { ...chip, y, h: ROW }, 'cache', 'chip', latent ? ['latent c + kᴿ', 'c + kᴿ', 'c·kᴿ'] : [`W_K · W_V g${g}`, `K·V g${g}`, `KV g${g}`, `g${g}`], sharing(g), { role: 'operator' }))
    }
  }
  // Evicted copies (this stage) and older, already evicted columns of a windowed row.
  const evictedNodes = withRole('evicted')
  for (const node of evictedNodes) {
    const row = cacheRows.find(candidate => candidate.key === rowOfCache(node))!
    sceneBox(b, node, { ...spanBox(node.cols!), y: row.y, h: ROW }, 'cache', 'cell', [], [], { state: 'ghost', textWidth: colW - 2 - laneZone, role: 'memory', store: 'window' })
  }
  const lastWritten = stage >= 1 ? t : t - 1
  for (const row of cacheRows.filter(candidate => candidate.windowed)) {
    const taken = new Set<number>()
    for (const node of [...cacheNodes, ...evictedNodes].filter(candidate => rowOfCache(candidate) === row.key)) for (let j = node.cols![0]; j <= node.cols![1]; j++) taken.add(j)
    for (let j = 0; j <= lastWritten; j++) {
      if (taken.has(j)) continue
      addNode(b, { id: `ghost:${row.key}:${j}`, band: 'cache', shape: 'cell', ...spanBox([j, j]), y: row.y, h: ROW, label: '', title: `t${j + 1} · evicted`, detail: 'Outside the window: no longer in the cache, so it cannot be read. · 已滑出窗口，缓存里没有它了。', state: 'ghost', store: 'window', role: 'memory', textWidth: colW - 2 - laneZone })
    }
  }
  const cacheRowsBottom = y - 2
  if (WINDOWED[id]) {
    const eviction = withRole('evict')[0]
    addHeader(b, { id: 'row:evict', axis: 'row', ...chip, y, h: THIN, labels: ['Evicted · 淘汰', 'Evicted', 'Evict'], band: 'cache' })
    if (eviction) sceneBox(b, eviction, { ...spanBox(eviction.cols!), y, h: THIN }, 'cache', 'chip', ['evicted', 'evict', '×'], [], { role: 'operator' })
    y += THIN + 2
  }
  const auxKinds = AUX_ROWS[id] ?? []
  if (auxKinds.length) {
    const aux = withRole('aux')[0]
    const box = { ...chip, y, h: auxKinds.length * THIN + (auxKinds.length - 1) * 2 }
    const names = { index: ['Indexer K', 'Idx K'], compressor: ['Buffer', 'Buf'] }
    const labels = names[auxKinds[0]]
    const subs = auxKinds[1] ? names[auxKinds[1]] : []
    if (aux) sceneBox(b, aux, box, 'cache', 'chip', labels, subs, { role: 'memory' })
    else addHeader(b, { id: 'row:aux', axis: 'row', ...box, labels, subs, band: 'cache' })
    auxKinds.forEach((kind, index) => {
      for (const part of aux?.parts?.filter(candidate => candidate.kind === kind) ?? []) {
        const span = spanBox(part.cols)
        addNode(b, { id: part.id, nodeId: part.id, band: 'cache', shape: 'thin', x: span.x, w: span.w - laneZone, y: y + index * (THIN + 2) + 2, h: THIN - 4, label: '', title: part.id, detail: kind === 'index' ? 'Indexer key: stored apart from the main cache. · 索引用的 key，和主缓存分开存。' : 'Raw input kept until its block is compressed. · 等待压缩的原始输入。', state: aux!.active ? 'active' : 'ready', store: kind, role: 'memory', textWidth: span.w - laneZone })
      }
    })
    y += box.h + 2
  }
  const cacheBottom = y - 2
  b.bands.push({ id: 'cache', label: 'Cache', y: cacheTop, h: cacheBottom - cacheTop })
  y = cacheBottom + GAP

  // ── Route band: one row per selection owner. The upper row serves the lower heads, so the lines nest. ──
  const selections = withRole('select').sort((a, c) => (c.kvGroup ?? -1) - (a.kvGroup ?? -1))
  const selectRows = new Map<string, number>()
  let railTop = 0
  if (selections.length) {
    const routeTop = y
    addHeader(b, { id: 'band:route', axis: 'band', x: chip.x, y, w: Math.min(chip.w, G - 8 - chip.x), h: LINE, labels: ['Route · 选择', 'Route'], band: 'route' })
    y += LINE + 2
    railTop = y + 2
    const RROW = 46
    const queryW = clamp((W - G) / 5 - 6, 40, 90)
    let slot = 0
    selections.forEach((selection, index) => {
      selectRows.set(selection.id, index)
      const group = selection.kvGroup
      sceneBox(b, selection, { ...chip, y: y + 6, h: 36 }, 'route', 'chip', ['Top-K'], group === undefined ? ['all heads · 全部', 'all heads', 'all H'] : [`for KV g${group}`, `g${group}`], { role: 'operator' })
      for (const query of withRole('index-query').filter(candidate => candidate.id.startsWith(`${selection.id}:q`))) {
        const n = query.id.slice(`${selection.id}:q`.length)
        sceneBox(b, query, { x: G + 6 + slot * (queryW + 6), y: y + 6, w: queryW, h: 22 }, 'route', 'chip', [`Indexer Q ${n}`, flat(query.label), `Qᴵ${n}`], [], { role: 'operator' })
        slot++
      }
      y += RROW
    })
    b.bands.push({ id: 'route', label: 'Route', y: routeTop, h: y - routeTop })
    y += GAP
  }

  // ── Score band: one row per Query Head; the Q chip is the row header. ──
  const scoreTop = y
  addHeader(b, { id: 'band:score', axis: 'band', x: chip.x, y, w: chip.w, h: LINE, labels: ['Score → weights', 'Weights', 'Score'], band: 'score' })
  y += LINE + 2
  const scoreRowsTop = y
  const LINE_ROW = 26
  const rowH = compressed ? 2 * LINE_ROW + 2 : ROW
  const multiGroup = !compressed && !latent && new Set(frame.heads.map(head => head.kvGroup)).size > 1
  const weightId = (head: number, storageId: string) => `w:h${head}:${storageId}`
  const queryRows = new Map<number, LayoutNode>()
  for (const head of frame.heads) {
    const query = byId.get(`head-${head.head}`)!
    queryRows.set(head.head, sceneBox(b, query, { ...chip, y, h: rowH }, 'score', 'chip', [`Q[t${t + 1},h${head.head}]`, `Q h${head.head}`, `h${head.head}`], multiGroup ? [`reads KV g${head.kvGroup}`, `→ g${head.kvGroup}`] : [], {}))
    const selected = head.entries.filter(entry => entry.selected)
    const rowMax = Math.max(0, ...selected.map(entry => entry.weight))
    const scoreNode = byId.get(`score:h${head.head}`)!
    for (const entry of head.entries) {
      const span = spanBox(entry.cols)
      const box = { ...span, y: compressed && entry.kind !== 'summary' ? y + LINE_ROW + 2 : y, h: compressed ? LINE_ROW : ROW }
      const scored = stage >= 3 && entry.selected
      const routed = stage >= (head.indexId ? 2 : 3)
      const rel = scored && rowMax > 0 ? entry.weight / rowMax : undefined
      const what = entry.kind === 'summary' ? `summary C${entry.storageId.slice('summary:b'.length)}` : `t${entry.cols[0] + 1}`
      addNode(b, {
        id: weightId(head.head, entry.storageId), nodeId: scoreNode.id, band: 'score', shape: 'weight', ...box,
        label: scored ? fitWhole([formatWeight(entry.weight, compactNumbers), formatWeight(entry.weight, true), entry.weight.toFixed(1).replace(/^0/, '')], box.w - laneZone - 2 * PAD) : routed ? (entry.selected ? (head.indexId ? '✓' : '') : '×') : '',
        title: `H${head.head} → ${what}`,
        detail: !entry.selected && routed ? 'Not selected: this head does not read it at this step. · 没被选中，这一步不读。' : scored ? `weight ${formatWeight(entry.weight)}${entry.score === null ? '' : ` · score ${formatWeight(entry.score)}`}` : 'Not computed yet at this stage. · 这个阶段还没有算。',
        state: !entry.selected && routed ? 'skipped' : scored ? (stage === 3 ? 'active' : 'ready') : 'pending',
        head: head.head, weight: scored ? entry.weight : undefined, rel, row: `h${head.head}`,
        mark: routed && head.indexId ? (entry.selected ? 'selected' : 'skipped') : !entry.selected && routed ? 'skipped' : undefined,
        textWidth: box.w - laneZone,
      })
    }
    y += rowH + 2
  }
  const scoreBottom = y - 2
  b.bands.push({ id: 'score', label: 'Score → weights', y: scoreTop, h: scoreBottom - scoreTop })
  // Columns the causal mask hides: not yet seen.
  if (t < COLS - 1) {
    const x = colX(t + 1), w = W - x
    b.regions.push({ id: 'masked:cache', kind: 'masked', x: r2(x), y: cacheRowsTop, w: r2(w), h: cacheRowsBottom - cacheRowsTop, label: fitWhole(['not yet seen · 未到达 (mask = −∞)', 'not yet seen · 未到达', '未到达'], w - 2 * PAD) })
    b.regions.push({ id: 'masked:score', kind: 'masked', x: r2(x), y: scoreRowsTop, w: r2(w), h: scoreBottom - scoreRowsTop, label: fitWhole(['mask = −∞', '−∞'], w - 2 * PAD) })
  }
  b.regions.push({ id: 'current', kind: 'current', x: r2(colX(t)), y: 0, w: r2(colW), h: scoreBottom, label: '' })

  // ── Below the grid: per-head results, then the merge. A routing gap keeps the four head lines apart. ──
  const ROUTING = 18
  const gapTop = scoreBottom + 2
  y = scoreBottom + ROUTING
  const quarter = (W - G) / 4
  const headBox = (head: number, top: number) => ({ x: G + head * quarter + 3, y: top, w: quarter - 6, h: 26 })
  if (latent) {
    addHeader(b, { id: 'row:latent', axis: 'row', ...chip, y, h: 26, labels: ['Latent sum', 'Σ w·c'], band: 'latent' })
    for (const node of withRole('latent-sum')) sceneBox(b, node, headBox(node.head!, y), 'latent', 'chip', ['Σ w·c → Uᵥ', 'Σ w·c', 'Σ'], [], {})
    b.bands.push({ id: 'latent', label: 'Latent sum', y, h: 26 })
    y += 26 + GAP + 2
  }
  addHeader(b, { id: 'row:outputs', axis: 'row', ...chip, y, h: 26, labels: ['Head outputs', 'Head out', 'O[h]'], band: 'outputs' })
  for (const node of withRole('head-output')) sceneBox(b, node, headBox(node.head!, y), 'outputs', 'chip', compressed ? [`O[h${node.head}] · R⁻¹`, `O[h${node.head}]`, 'O'] : [`O[h${node.head}]`, 'O'], [], {})
  b.bands.push({ id: 'outputs', label: 'Head outputs', y, h: 26 })
  y += 26 + GAP + 2
  const concat = byId.get('concat')!, projection = byId.get('projection')!, output = byId.get('output')!
  const grouped = concat.label.includes('Group')
  sceneBox(b, concat, { x: G + 3, y, w: W - G - 6, h: 26 }, 'concat', 'chip', grouped ? ['Group projection → Concat', 'Group → Concat', 'Concat'] : ['Concat · O[0…3]', 'Concat'], [], { role: 'operator' })
  b.bands.push({ id: 'concat', label: 'Concat', y, h: 26 })
  y += 26 + GAP + 2
  const centre = G + (W - G) / 2
  const projectionW = Math.min(170, (W - G) * 0.5), outputW = Math.min(230, (W - G) * 0.66)
  sceneBox(b, projection, { x: centre - projectionW / 2, y, w: projectionW, h: 26 }, 'projection', 'chip', ['Wᴼ projection', 'Wᴼ'], [], { role: 'operator' })
  b.bands.push({ id: 'projection', label: 'Wᴼ', y, h: 26 })
  y += 26 + GAP + 2
  sceneBox(b, output, { x: centre - outputW / 2, y, w: outputW, h: 28 }, 'output', 'chip', ['Attention output', 'Attn output', 'Output'], [], { role: 'output' })
  b.bands.push({ id: 'output', label: 'Attention output', y, h: 28 })
  y += 28 + 2

  // ── Edges ──
  const allHeads = frame.edges.length <= EDGE_BUDGET
  const strandHead = allHeads ? null : options.focus ?? 0
  let hiddenStrands = 0
  const at = (key: string) => b.placed.get(key)!
  const spine = B / 2
  const stageLanes = selections.length + (selections.length > 1 ? 1 : 0)
  for (const edge of frame.edges) {
    const from = byId.get(edge.from)!, to = byId.get(edge.to)!
    const a = at(from.id), z = at(to.id)
    const pair = `${from.role}>${to.role}`
    switch (pair) {
      // x[t] down the spine to a row header.
      case 'input>kv-project': case 'input>query': case 'input>compress': case 'input>aux':
        addEdge(b, edge, a.id, z.id, [[a.x, midY(a)], [spine, midY(a)], [spine, midY(z)], [z.x, midY(z)]], { head: undefined })
        break
      // x[t] down its own column to the indexer queries.
      case 'input>index-query': {
        const x = clamp(colX(t) + colW - 1 - laneZone / 2, a.x + 1, a.x + a.w - 1)
        addEdge(b, edge, a.id, z.id, [[x, a.y + a.h], [x, railTop], [midX(z), railTop], [midX(z), z.y]], { head: undefined })
        break
      }
      // Append along the bottom of the row into the new cell.
      case 'kv-project>cache': case 'compress>cache': {
        const yy = a.y + a.h - 3
        addEdge(b, edge, a.id, z.id, [[a.x + a.w, yy], [z.x, yy]])
        break
      }
      case 'evicted>evict': {
        const groups = evictedNodes.filter(node => node.cols![0] === from.cols![0]).map(node => node.id)
        const x = cellLane(a, groups.indexOf(from.id), groups.length)
        addEdge(b, edge, a.id, z.id, [[x, a.y + a.h], [x, z.y]], { dashed: true })
        break
      }
      case 'index-query>select': {
        const rail = z.y + z.h - 4
        addEdge(b, edge, a.id, z.id, [[midX(a), a.y + a.h], [midX(a), rail], [z.x + z.w, rail]])
        break
      }
      case 'aux>select': {
        if (selectRows.get(to.id) === 0) addEdge(b, edge, a.id, z.id, [[chipRight - 3, a.y + a.h], [chipRight - 3, z.y]])
        else {
          const lane = busLane(0, stageLanes)
          addEdge(b, edge, a.id, z.id, [[a.x, midY(a)], [lane, midY(a)], [lane, z.y + 6], [z.x, z.y + 6]])
        }
        break
      }
      // One trunk per selection owner, branching into each head that uses it.
      case 'select>query': {
        const row = selectRows.get(from.id) ?? 0
        const lane = busLane(row + (selections.length > 1 ? 1 : 0), stageLanes)
        addEdge(b, edge, a.id, z.id, [[a.x, a.y + a.h - 8], [lane, a.y + a.h - 8], [lane, midY(z)], [z.x, midY(z)]], { head: undefined })
        break
      }
      // Q into its own row: the first entry cell of that row.
      case 'query>score': {
        const cells = b.nodes.filter(node => node.row === `h${edge.head}`).sort((first, second) => first.x - second.x || first.y - second.y)
        const first = cells[0]
        if (first) addEdge(b, edge, a.id, first.id, [[a.x + a.w, midY(first)], [first.x, midY(first)]])
        break
      }
      case 'cache>score': case 'cache>head-output': case 'cache>latent-sum': {
        const head = edge.head!
        if (!allHeads && head !== strandHead) { hiddenStrands++; break }
        const cell = at(weightId(head, from.id))
        const kinds = compressed ? 2 : 1
        const slots = (allHeads ? frame.heads.length : 1) * kinds
        const slot = (allHeads ? head : 0) * kinds + (compressed && from.id.startsWith('summary') ? 0 : kinds - 1)
        const x = cellLane(a, slot, slots)
        const stroke = weightStroke(cell.rel ?? 0, laneZone / slots - 1.5)
        addEdge(b, edge, a.id, cell.id, [[x, a.y + a.h], [x, cell.y]], { kind: 'strand', weight: edge.weight, rel: cell.rel, row: cell.row, dashed: edge.path === 'score', ...stroke })
        break
      }
      // Each head's row to its own result: four nested lines around the left of the rows.
      case 'score>head-output': case 'score>latent-sum': {
        const head = edge.head!
        const query = queryRows.get(head)!
        const lane = busLane(head, frame.heads.length)
        const turn = gapTop + 2 + (frame.heads.length - 1 - head) * 3.5
        addEdge(b, edge, query.id, z.id, [[query.x, midY(query)], [lane, midY(query)], [lane, turn], [midX(z), turn], [midX(z), z.y]])
        break
      }
      case 'latent-sum>head-output': case 'head-output>concat': case 'concat>projection': case 'projection>output':
        addEdge(b, edge, a.id, z.id, [[midX(a), a.y + a.h], [midX(a), z.y]])
        break
      default:
        break
    }
  }
  return finish(b, 'attention', W, y, { allHeads, strandHead, hiddenStrands, summary: summarize(frame, inputBox.title, strandHead ?? options.focus) })
}

// ── Recurrent variant ───────────────────────────────────────────────────────────────────────────────────────────
function layoutRecurrent(frame: SceneFrame, options: LayoutOptions): Layout2D {
  const b = builder()
  const W = Math.max(MIN_WIDTH, Math.floor(options.width))
  const { t } = frame
  const byId = new Map(frame.nodes.map(node => [node.id, node]))
  const heads = frame.nodes.filter(node => node.role === 'query').map(node => node.head!).sort((a, c) => a - c)
  const G = clamp(Math.round(W * 0.14), 56, 124)
  const colW = (W - G) / heads.length
  const lane = clamp(colW * 0.14, 9, 24)
  const main = (head: number) => ({ x: G + head * colW + lane + 1, w: colW - 2 * lane - 2 })
  const leftLane = (head: number) => G + head * colW + lane / 2
  const rightLane = (head: number) => G + (head + 1) * colW - lane / 2
  const gutter = { x: 2, w: G - 6 }
  const GAP = 12, CHIP = 26
  let y = 0

  for (const head of heads) addHeader(b, { id: `head:${head}`, axis: 'column', ...main(head), y, h: 24, labels: [`Head ${head}`, `H${head}`], head, band: 'heads' })
  b.bands.push({ id: 'heads', label: 'Heads', y, h: 24 })
  y += 24 + 6
  const input = sceneBox(b, byId.get('input')!, { x: G + 1, y, w: W - G - 2, h: CHIP }, 'input', 'chip', [`x[t${t + 1}] · ${TOKENS[t]}`, `x[t${t + 1}]`], [], { role: 'input' })
  b.bands.push({ id: 'input', label: 'Input', y, h: CHIP })
  y += CHIP + GAP

  const stateSide = clamp(main(0).w, 44, 76)
  const rows: { band: string; node: (head: number) => string; h: number; header: string[]; labels: string[]; shape?: NodeShape }[] = [
    { band: 'kv', node: head => `new-kv:h${head}`, h: CHIP, header: ['K / V · 当前 token', 'K / V'], labels: ['k, v', 'k·v'] },
    { band: 'gate', node: head => `gate:h${head}`, h: CHIP, header: ['Decay α · 衰减', 'Decay α', 'α'], labels: ['α · decay', 'α'] },
    { band: 'state', node: head => `state:h${head}`, h: stateSide, header: ['State S · 4×4', 'State S', 'S'], labels: [], shape: 'grid' },
    { band: 'predict', node: head => `score:h${head}`, h: CHIP, header: ['Predict → residual', 'Predict'], labels: ['r = v − S̄k', 'r'] },
    { band: 'write', node: head => `write:h${head}`, h: CHIP, header: ['Write ΔS · 写入', 'Write ΔS', 'Write'], labels: ['ΔS = β r kᵀ', 'ΔS'] },
    { band: 'query', node: head => `head-${head}`, h: CHIP, header: ['Query q · 读取', 'Query q', 'q'], labels: ['q'] },
    { band: 'outputs', node: head => `head-output:${head}`, h: CHIP, header: ['Head outputs', 'Head out', 'O[h]'], labels: ['O = S q', 'O'] },
  ]
  for (const row of rows) {
    addHeader(b, { id: `row:${row.band}`, axis: 'row', ...gutter, y, h: row.h, labels: row.header, band: row.band })
    for (const head of heads) {
      const scene = byId.get(row.node(head))!
      sceneBox(b, scene, { ...main(head), y, h: row.h }, row.band, row.shape ?? 'chip', row.labels, [], row.shape === 'grid' ? { values: scene.values, role: 'memory' } : {})
    }
    b.bands.push({ id: row.band, label: row.header[row.header.length - 1], y, h: row.h })
    y += row.h + GAP
  }
  const concat = byId.get('concat')!, projection = byId.get('projection')!, output = byId.get('output')!
  sceneBox(b, concat, { x: G + 3, y, w: W - G - 6, h: CHIP }, 'concat', 'chip', ['Concat · O[0…3]', 'Concat'], [], { role: 'operator' })
  b.bands.push({ id: 'concat', label: 'Concat', y, h: CHIP })
  y += CHIP + GAP
  const centre = G + (W - G) / 2
  const projectionW = Math.min(170, (W - G) * 0.5), outputW = Math.min(230, (W - G) * 0.66)
  sceneBox(b, projection, { x: centre - projectionW / 2, y, w: projectionW, h: CHIP }, 'projection', 'chip', ['Wᴼ projection', 'Wᴼ'], [], { role: 'operator' })
  b.bands.push({ id: 'projection', label: 'Wᴼ', y, h: CHIP })
  y += CHIP + GAP
  sceneBox(b, output, { x: centre - outputW / 2, y, w: outputW, h: 28 }, 'output', 'chip', ['Attention output', 'Attn output', 'Output'], [], { role: 'output' })
  b.bands.push({ id: 'output', label: 'Attention output', y, h: 28 })
  y += 28 + 2

  const at = (key: string) => b.placed.get(key)!
  for (const edge of frame.edges) {
    const from = byId.get(edge.from)!, to = byId.get(edge.to)!
    const a = at(from.id), z = at(to.id)
    const head = edge.head ?? to.head ?? from.head ?? 0
    const pair = `${from.role}>${to.role}`
    const down = () => addEdge(b, edge, a.id, z.id, [[midX(z.w < a.w ? z : a), a.y + a.h], [midX(z.w < a.w ? z : a), z.y]])
    const sideLeft = (fromY: number) => addEdge(b, edge, a.id, z.id, [[leftLane(head), fromY], [leftLane(head), midY(z)], [z.x, midY(z)]])
    switch (pair) {
      case 'input>kv-project': down(); break
      case 'input>query': case 'input>state': sideLeft(input.y + input.h); break
      case 'gate>state': case 'state>predict': case 'predict>write': case 'query>head-output': case 'head-output>concat': case 'concat>projection': case 'projection>output': down(); break
      case 'kv-project>predict':
        addEdge(b, edge, a.id, z.id, [[a.x, midY(a)], [leftLane(head), midY(a)], [leftLane(head), midY(z)], [z.x, midY(z)]])
        break
      case 'write>state':
        addEdge(b, edge, a.id, z.id, [[a.x + a.w, midY(a)], [rightLane(head), midY(a)], [rightLane(head), midY(z)], [z.x + z.w, midY(z)]], { feedback: true })
        break
      case 'state>head-output':
        addEdge(b, edge, a.id, z.id, [[a.x + a.w, midY(a)], [rightLane(head), midY(a)], [rightLane(head), midY(z)], [z.x + z.w, midY(z)]])
        break
      default:
        break
    }
  }
  return finish(b, 'recurrent', W, y, { allHeads: true, strandHead: null, hiddenStrands: 0, summary: summarize(frame, input.title, options.focus) })
}

// ── Structural variant (CSA2) ───────────────────────────────────────────────────────────────────────────────────
const STRUCT_COLUMNS: readonly { role: NonNullable<TraceNode['role']>; header: string[]; labels: (node: TraceNode) => string[] }[] = [
  { role: 'query', header: ['Main Q', 'Q'], labels: () => ['own Q', 'Q'] },
  { role: 'index-query', header: ['Indexer Q', 'Idx Q'], labels: () => ['own Qᴵ', 'Qᴵ'] },
  { role: 'layer-cache', header: ['Local KV', 'Local'], labels: () => ['own KV', 'KV'] },
  { role: 'select', header: ['Top-K / Reuse', 'Top-K'], labels: node => (node.label.startsWith('Reuse') ? ['Reuse ↑', 'Reuse'] : ['new Top-K', 'Top-K']) },
  { role: 'layer-output', header: ['Output', 'Out'], labels: () => ['Attn out', 'Out'] },
]

function layoutStructural(frame: SceneFrame, options: LayoutOptions): Layout2D {
  const b = builder()
  const W = Math.max(MIN_WIDTH, Math.floor(options.width))
  const byId = new Map(frame.nodes.map(node => [node.id, node]))
  const G = clamp(Math.round(W * 0.16), 58, 132)
  const colW = (W - G) / STRUCT_COLUMNS.length
  const cell = (column: number) => ({ x: G + column * colW + 5, w: colW - 10 })
  /** The gap between column `column − 1` and column `column`: a lane for lines coming down from shared memory. */
  const boundary = (column: number) => G + column * colW
  const gutter = { x: 2, w: G - 6 }
  let y = 0

  addHeader(b, { id: 'note:structure', axis: 'note', x: 2, y, w: W - 4, h: 18, labels: ['Structure only · 只画结构：谁读谁、谁复用谁，没有数值', 'Structure only · 只画结构，没有数值', 'Structure only'], band: 'note' })
  y += 18 + 4
  const encoder = sceneBox(b, byId.get('encoder')!, { x: G + 1, y, w: W - G - 2, h: 26 }, 'encoder', 'chip', ['Final Encoder states', 'Encoder states', 'Encoder'], [], { role: 'input' })
  addHeader(b, { id: 'row:encoder', axis: 'row', ...gutter, y, h: 26, labels: ['Encoder', 'CED'], band: 'encoder' })
  b.bands.push({ id: 'encoder', label: 'Encoder', y, h: 26 })
  y += 26 + 12

  // Shared memory, flowing right → left so that each object sits above the lane it feeds.
  const xa = boundary(1), xb = boundary(2), xc = boundary(4)
  const cuts = [G + 1, (xa + xb) / 2, (xb + xc) / 2, W - 1]
  const shared: [string, string[]][] = [['candidate', ['Candidate pool', 'Candidates', 'Pool']], ['global-index', ['Shared Indexer K', 'Indexer K', 'Idx K']], ['global-kv', ['Shared Global KV', 'Global KV', 'KV']]]
  addHeader(b, { id: 'row:shared', axis: 'row', ...gutter, y, h: 30, labels: ['Shared · 共享', 'Shared'], subs: ['one copy · 只存一份', '一份'], band: 'shared' })
  shared.forEach(([key, labels], index) => {
    sceneBox(b, byId.get(key)!, { x: cuts[index] + (index ? 3 : 0), y, w: cuts[index + 1] - cuts[index] - (index ? 3 : 0) - (index < 2 ? 3 : 0), h: 30 }, 'shared', 'chip', labels, [], { role: 'memory' })
  })
  b.bands.push({ id: 'shared', label: 'Shared memory', y, h: 30 })
  y += 30 + 12

  STRUCT_COLUMNS.forEach((column, index) => addHeader(b, { id: `column:${column.role}`, axis: 'column', ...cell(index), y, h: 20, labels: column.header, band: 'columns' }))
  y += 20 + 4
  const layers = [...new Set(frame.nodes.filter(node => node.layer !== undefined).map(node => node.layer!))].sort((a, c) => a - c)
  const ROW = 46, CHIP_TOP = 11, CHIP = 24
  const rowTop = new Map<number, number>()
  for (const layer of layers) {
    rowTop.set(layer, y)
    const query = frame.nodes.find(node => node.layer === layer && node.role === 'query')!
    const mode = flat(query.label).split('· ')[1] ?? ''
    addHeader(b, { id: `row:L${layer}`, axis: 'row', ...gutter, y: y + CHIP_TOP - 3, h: CHIP + 6, labels: [`Layer ${layer + 1}`, `L${layer + 1}`], subs: [mode], band: `L${layer}` })
    STRUCT_COLUMNS.forEach((column, index) => {
      const scene = frame.nodes.find(node => node.layer === layer && node.role === column.role)
      if (scene) sceneBox(b, scene, { ...cell(index), y: y + CHIP_TOP, h: CHIP }, `L${layer}`, 'chip', column.labels(scene), [], { head: undefined, role: column.role === 'layer-output' ? 'output' : column.role === 'layer-cache' ? 'memory' : 'operator', store: column.role === 'layer-cache' ? 'window' : undefined })
    })
    b.bands.push({ id: `L${layer}`, label: `Layer ${layer + 1}`, y, h: ROW })
    y += ROW
  }

  const at = (key: string) => b.placed.get(key)!
  const sharedBottom = at('global-kv').y + at('global-kv').h
  for (const edge of frame.edges) {
    const from = byId.get(edge.from)!, to = byId.get(edge.to)!
    const a = at(from.id), z = at(to.id)
    const style = { head: undefined }
    const top = (rowTop.get(to.layer ?? 0) ?? 0) + 4
    const bottom = (rowTop.get(to.layer ?? 0) ?? 0) + ROW - 5
    if (from.role === 'encoder') addEdge(b, edge, a.id, z.id, [[midX(z), encoder.y + encoder.h], [midX(z), z.y]], style)
    else if (from.role === 'shared' && to.role === 'shared') addEdge(b, edge, a.id, z.id, [[a.x, midY(a)], [z.x + z.w, midY(z)]], style)
    else if (from.id === 'global-index' && to.role === 'index-query') addEdge(b, edge, a.id, z.id, [[xb, sharedBottom], [xb, midY(z)], [z.x + z.w, midY(z)]], style)
    else if (from.id === 'candidate' && to.role === 'index-query') addEdge(b, edge, a.id, z.id, [[xa, sharedBottom], [xa, midY(z)], [z.x, midY(z)]], style)
    else if (from.id === 'global-kv' && to.role === 'select') addEdge(b, edge, a.id, z.id, [[xc, sharedBottom], [xc, midY(z)], [z.x + z.w, midY(z)]], style)
    else if (from.role === 'select' && to.role === 'select') addEdge(b, edge, a.id, z.id, [[a.x + a.w, midY(a) + 5], [xc, midY(a) + 5], [xc, midY(z)], [z.x + z.w, midY(z)]], style)
    else if (from.role === 'query') addEdge(b, edge, a.id, z.id, [[midX(a), a.y], [midX(a), top], [midX(z), top], [midX(z), z.y]], style)
    else if (from.role === 'index-query' && to.role === 'select') addEdge(b, edge, a.id, z.id, [[midX(a), a.y + a.h], [midX(a), bottom], [midX(z), bottom], [midX(z), z.y + z.h]], style)
    else addEdge(b, edge, a.id, z.id, [[a.x + a.w, midY(a)], [z.x, midY(z)]], style)
  }
  return finish(b, 'structural', W, y, { allHeads: true, strandHead: null, hiddenStrands: 0, summary: summarize(frame, '', null) })
}

// ── Text equivalent ─────────────────────────────────────────────────────────────────────────────────────────────
function strongest(head: SceneHead): string {
  const read = head.entries.filter(entry => entry.selected)
  if (!read.length) return ''
  const top = read.reduce((best, entry) => (entry.weight > best.weight ? entry : best))
  const where = top.kind === 'summary' ? `summary C${top.storageId.slice('summary:b'.length)}` : `t${top.cols[0] + 1}`
  return ` H${head.head} reads ${read.length} ${read.length === 1 ? 'entry' : 'entries'}; its largest weight is ${formatWeight(top.weight)} on ${where}.`
}

function summarize(frame: SceneFrame, input: string, head: number | null): string {
  const active = frame.nodes.filter(node => node.active).length
  const base = `${frame.mechanism.toUpperCase()} · token t${frame.t + 1}${input ? ` (${input})` : ''} · stage ${frame.stage + 1} of 6, ${frame.title}: ${frame.edges.length} operation ${frame.edges.length === 1 ? 'path' : 'paths'}, ${active} highlighted ${active === 1 ? 'object' : 'objects'}.`
  if (frame.variant !== 'attention' || frame.stage < 3 || frame.stage > 4) return base
  const shown = frame.heads.find(candidate => candidate.head === (head ?? 0))
  return shown ? base + strongest(shown) : base
}

/** Lays out one frame for a width. See the top of this file for the three variants. */
export function layoutScene(frame: SceneFrame, options: LayoutOptions): Layout2D {
  if (frame.variant === 'structural') return layoutStructural(frame, options)
  if (frame.variant === 'recurrent') return layoutRecurrent(frame, options)
  return layoutAttention(frame, options)
}
