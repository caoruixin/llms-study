import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MechanismId } from '../../../../data/architectureTypes'
import { LINE, PAD, estimateWidth, layoutScene, type LayoutEdge, type LayoutNode } from '../../../../lib/attention/layout2d'
import type { SceneFrame } from '../../../../lib/attention/sceneGraph'
import { HEAD_HUES } from './labColors'

interface Props {
  mechanism: MechanismId
  graph: SceneFrame
  /** The focused Query Head, or null for "all heads". */
  focus: number | null
  /** Selected scene node / storage object id. */
  selection: string
  onSelect: (id: string) => void
  onToken: (token: number) => void
  onHead: (head: number) => void
}

const NEUTRAL = '#6b6455'
const ROLE_STROKE: Record<NonNullable<LayoutNode['role']>, string> = { input: '#5f5b52', memory: '#8a7a5c', operator: '#6b6455', output: '#166534' }

/** A small arrowhead at the end of a polyline, pointing along its last segment. */
function arrowHead(points: LayoutEdge['points'], size: number): string {
  const [x2, y2] = points[points.length - 1], [x1, y1] = points[points.length - 2]
  const length = Math.hypot(x2 - x1, y2 - y1) || 1
  const ux = (x2 - x1) / length, uy = (y2 - y1) / length
  const bx = x2 - ux * size, by = y2 - uy * size
  return `M${x2} ${y2} L${bx - uy * size * 0.5} ${by + ux * size * 0.5} L${bx + uy * size * 0.5} ${by - ux * size * 0.5} Z`
}

/** Red for positive, teal for negative, deeper for larger magnitude — the same scale MatrixView uses. */
const heat = (value: number) => (value < 0 ? `rgba(20,125,128,${Math.min(0.75, 0.1 + Math.abs(value) * 0.45)})` : `rgba(158,43,58,${Math.min(0.75, 0.06 + Math.abs(value) * 0.45)})`)

/**
 * The default renderer of a Lab frame: an SVG drawn 1:1 in CSS pixels from `layoutScene`. Nothing here animates.
 * Boxes are selectable by pointer; the keyboard route to the same selection is the panel's "Inspect" select, so the
 * ~50 boxes are not tab stops. `role="img"` with a per-step summary; the "Operation paths" list is the full text
 * equivalent.
 */
function SceneDiagram2D({ mechanism, graph, focus, selection, onSelect, onToken, onHead }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<LayoutNode | null>(null)
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  useLayoutEffect(() => {
    const element = wrap.current!
    const measure = () => setWidth(Math.floor(element.clientWidth))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const layout = useMemo(() => (width > 0 ? layoutScene(graph, { width, focus }) : null), [graph, width, focus])
  const activeHeads = [...new Set(graph.edges.flatMap(edge => (edge.head === undefined ? [] : [edge.head])))].sort().join(',')
  const pattern = (kind: string) => `url(#${uid}-${kind})`
  const dim = (head: number | undefined) => focus !== null && head !== undefined && head !== focus

  const renderNode = (node: LayoutNode) => {
    const hue = node.head !== undefined ? HEAD_HUES[node.head] : ROLE_STROKE[node.role ?? 'operator']
    const selected = node.nodeId !== undefined && node.nodeId === selection && node.shape !== 'weight'
    const textX = node.x + node.textWidth / 2
    const lines = [node.label, node.sub ?? ''].filter(Boolean)
    const fill = node.state === 'pending' || node.state === 'ghost' || node.state === 'skipped' ? 'none'
      : node.shape === 'cell' || node.shape === 'thin' ? pattern(node.store ?? 'kv')
      : node.state === 'active' ? `color-mix(in srgb, ${hue} 14%, #fff)` : '#fffdf8'
    const interactive = node.nodeId !== undefined
    return (
      <g
        key={node.id}
        className={`arch-lab-node is-${node.shape} is-${node.state}${selected ? ' is-selected' : ''}${interactive ? ' is-interactive' : ''}`}
        data-node-id={node.nodeId}
        data-layout-id={node.id}
        data-state={node.state}
        data-mark={node.mark}
        opacity={dim(node.head) ? 0.4 : 1}
        onClick={interactive ? () => { onSelect(node.nodeId!) } : undefined}
        onPointerEnter={() => setHover(node)}
        onPointerLeave={() => setHover(current => (current?.id === node.id ? null : current))}
      >
        <rect x={node.x} y={node.y} width={node.w} height={node.h} rx={node.shape === 'chip' ? 6 : 3} fill={fill} stroke={node.state === 'pending' ? '#cdc5b4' : node.state === 'ghost' || node.state === 'skipped' ? '#a39a88' : hue} strokeWidth={node.state === 'active' ? 2 : 1} strokeDasharray={node.state === 'ghost' ? '4 3' : node.state === 'skipped' ? '2 3' : undefined} />
        {node.state === 'ghost' && <path d={`M${node.x + node.textWidth / 2 - 6} ${node.y + node.h / 2 + 6} l12 -12`} stroke="#a39a88" strokeWidth="1.5" />}
        {node.shape === 'grid' && node.values && node.values.flatMap((row, r) => row.map((value, c) => {
          const cw = (node.w - 4) / row.length, ch = (node.h - 4) / node.values!.length
          return <rect key={`${r}-${c}`} x={node.x + 2 + c * cw} y={node.y + 2 + r * ch} width={cw - 1} height={ch - 1} fill={node.state === 'pending' ? 'none' : heat(value)} />
        }))}
        {node.shape === 'weight' && node.rel !== undefined && (
          <rect className="arch-lab-bar" x={node.x + 2} y={node.y + node.h - 6} width={Math.max(1.5, (node.textWidth - 4) * node.rel)} height={4} rx={1} fill={hue} />
        )}
        {lines.map((line, index) => (
          <text key={index} x={textX} y={node.y + (node.shape === 'weight' && node.rel !== undefined ? node.h / 2 - 3 : node.h / 2) + (index - (lines.length - 1) / 2) * LINE} className={index ? 'is-sub' : undefined} fill={node.state === 'pending' || node.state === 'skipped' || node.state === 'ghost' ? '#7a7468' : node.head !== undefined && node.shape === 'chip' ? hue : '#211f1a'}>
            {line}
          </text>
        ))}
        {selected && <rect className="arch-lab-ring" x={node.x - 2} y={node.y - 2} width={node.w + 4} height={node.h + 4} rx={7} />}
      </g>
    )
  }

  const renderEdge = (edge: LayoutEdge) => {
    const stroke = edge.head === undefined ? NEUTRAL : HEAD_HUES[edge.head]
    const opacity = edge.opacity * (dim(edge.head) ? 0.3 : 1)
    const d = edge.points.map(([x, y], index) => `${index ? 'L' : 'M'}${x} ${y}`).join(' ')
    return (
      <g key={edge.id} className={`arch-lab-edge is-${edge.kind}`} data-edge-kind={edge.kind} data-edge-head={edge.head} data-feedback={edge.feedback || undefined} opacity={opacity}>
        <path d={d} fill="none" stroke={stroke} strokeWidth={edge.strokeWidth} strokeDasharray={edge.dashed ? '5 4' : undefined} strokeLinejoin="round" />
        <path d={arrowHead(edge.points, edge.kind === 'strand' ? 5 : 6)} fill={stroke} />
        <title>{edge.operation}{edge.weight === undefined || graph.stage < 3 ? '' : ` · weight ${edge.weight.toFixed(3)}`}</title>
      </g>
    )
  }

  const tip = hover && layout ? { left: Math.max(4, Math.min(layout.width - 244, hover.x + hover.w / 2 - 120)), top: hover.y + hover.h + 6 } : null
  return (
    <div className="arch-lab-diagram" ref={wrap} data-testid={`diagram-${mechanism}`} data-renderer="2d">
      {layout && (
        <svg
          width={layout.width}
          height={layout.height}
          role="img"
          aria-label={layout.summary}
          data-testid={`scene-${mechanism}`}
          data-stage={graph.stage}
          data-variant={layout.variant}
          data-node-count={graph.nodes.length}
          data-edge-count={graph.edges.length}
          data-drawn-edges={layout.edges.length}
          data-active-heads={activeHeads}
          data-strand-head={layout.strandHead ?? 'all'}
        >
          <defs>
            <pattern id={`${uid}-hatch`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#f8f6f0" /><rect width="4" height="8" fill="#e4dfd3" /></pattern>
            <pattern id={`${uid}-kv`} width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#efe7d6" /></pattern>
            <pattern id={`${uid}-window`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#f7f1e2" /><rect width="2" height="6" fill="#cbbb96" /></pattern>
            <pattern id={`${uid}-index`} width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#f7f1e2" /><circle cx="2.5" cy="2.5" r="1.1" fill="#a8946a" /></pattern>
            <pattern id={`${uid}-compressor`} width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#f7f1e2" /><rect width="5" height="1.6" fill="#b9a781" /></pattern>
            <pattern id={`${uid}-state`} width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#f7f1e2" /><path d="M0 0H6M0 0V6" stroke="#b9a781" strokeWidth="1.4" /></pattern>
            <pattern id={`${uid}-topk`} width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#f7f1e2" /><rect width="1.6" height="5" fill="#b9a781" /></pattern>
            <pattern id={`${uid}-candidate`} width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#f7f1e2" /><path d="M0 0L6 6M6 0L0 6" stroke="#b9a781" strokeWidth="1" /></pattern>
          </defs>
          <g aria-hidden="true">
            {layout.regions.filter(region => region.kind === 'current').map(region => <rect key={region.id} className="arch-lab-current" x={region.x} y={region.y} width={region.w} height={region.h} rx={4} />)}
            {layout.headers.filter(header => header.token !== undefined).map(header => (
              <rect key={`hit-${header.id}`} className="arch-lab-colhit" data-token={header.token} x={header.x} y={header.y} width={header.w} height={(layout.regions.find(region => region.kind === 'current')?.h ?? header.h) - header.y} onClick={() => onToken(header.token!)}>
                <title>{`Go to token ${header.title ?? `t${header.token! + 1}`}`}</title>
              </rect>
            ))}
            {layout.regions.filter(region => region.kind === 'masked').map(region => (
              <g key={region.id} className="arch-lab-masked" data-region={region.id}>
                <rect x={region.x} y={region.y} width={region.w} height={region.h} fill={pattern('hatch')} stroke="#d5cdbb" strokeDasharray="3 3" />
                {region.label && <><rect x={region.x + 2} y={region.y + 2} width={Math.min(region.w - 4, estimateWidth(region.label) + 10)} height={LINE + 2} fill="#fffdf8" opacity="0.9" rx="3" /><text x={region.x + PAD + 3} y={region.y + 2 + (LINE + 2) / 2} textAnchor="start">{region.label}</text></>}
              </g>
            ))}
            {layout.headers.map(header => {
              const lines = [header.label, header.sub ?? ''].filter(Boolean)
              const start = header.axis === 'band' || header.axis === 'note'
              return (
                <g key={header.id} className={`arch-lab-header is-${header.axis}${header.state ? ` is-${header.state}` : ''}${header.head !== undefined ? ' is-interactive' : ''}`} data-header={header.id} opacity={dim(header.head) ? 0.4 : 1} onClick={header.head !== undefined ? () => onHead(header.head!) : header.token !== undefined ? () => onToken(header.token!) : undefined}>
                  {header.head !== undefined && <rect x={header.x} y={header.y} width={header.w} height={header.h} rx={6} fill={focus === header.head ? `color-mix(in srgb, ${HEAD_HUES[header.head]} 16%, #fff)` : '#fffdf8'} stroke={HEAD_HUES[header.head]} strokeWidth={focus === header.head ? 2 : 1} />}
                  {lines.map((line, index) => (
                    <text key={index} x={start ? header.x + 1 : header.x + header.w / 2} y={header.y + header.h / 2 + (index - (lines.length - 1) / 2) * LINE} textAnchor={start ? 'start' : 'middle'} className={index ? 'is-sub' : undefined} fill={header.head !== undefined ? HEAD_HUES[header.head] : undefined}>
                      {line}
                    </text>
                  ))}
                </g>
              )
            })}
            {layout.nodes.map(renderNode)}
            {layout.edges.map(renderEdge)}
          </g>
        </svg>
      )}
      {tip && hover && (
        <div className="arch-lab-tip" role="presentation" style={{ left: tip.left, top: tip.top }}>
          <strong>{hover.title}</strong>
          <span>{hover.detail}</span>
        </div>
      )}
      {layout && layout.hiddenStrands > 0 && (
        <p className="arch-lab-diagram-hint" data-testid="lab-strand-hint">
          <b>Showing H{layout.strandHead} only · 只画了 H{layout.strandHead} 的连线。</b> Pick a head to see its connections · 点一个 Head 看它的连线（其它 Head 的权重仍在各自那一行里）。
        </p>
      )}
    </div>
  )
}

export default memo(SceneDiagram2D)
