import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import type { ArchitectureModel } from '../../data/architectureTypes'
import { MAX_COMPARE } from '../../lib/architectureUrl'
import type { BeatRole } from '../../lib/evolution/storyline'
import { MAP_METRICS, edgePath, layoutTimeline, neighborNode, type NeighborKey, type NodeLabelText, type TimelineLayout, type TimelineNode } from '../../lib/evolution/timelineLayout'
import { NEW_WITHIN_DAYS, diffOneLiner, isRecent, nodeChips, useElementWidth } from './shared'

interface Props {
  models: ArchitectureModel[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Roles of the active beat's models, or null when no beat is active. */
  beatRoles: Map<string, BeatRole> | null
  compareIds: string[]
  onToggleCompare: (id: string) => void
  onViewDossier: () => void
  /** Compact density only: jump to a lane's vendor group in the list below. */
  onJumpToLane: (laneId: string) => void
  /** Decided once by the page (container narrower than 720px), so the map and the views around it always agree. */
  compact: boolean
}

const NAV_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']

function labelText(model: ArchitectureModel): NodeLabelText {
  const { badges, neutral } = nodeChips(model)
  return {
    name: model.mapLabel ?? model.name,
    chips: neutral ? [neutral] : badges.map(b => b.sign + b.text),
    flag: isRecent(model) ? 'New' : undefined,
  }
}

function Legend({ compact }: { compact: boolean }) {
  return (
    <ul className="arch-evo-legend" data-testid="evo-map-legend" aria-label="Map legend">
      <li>
        <svg width="34" height="12" aria-hidden="true">
          <line x1="1" y1="6" x2="33" y2="6" className="arch-evo-edge" />
        </svg>
        successor · 直接后继
      </li>
      <li>
        <svg width="34" height="12" aria-hidden="true">
          <line x1="1" y1="6" x2="33" y2="6" className="arch-evo-edge is-dashed" />
        </svg>
        variant / new base / refresh · 变体、新基座或同架构更新
      </li>
      {!compact && (
        <>
          <li>
            <span className="arch-evo-chip" data-sign="+">
              +TERM
            </span>
            相对上一代新增的机制
          </li>
          <li>
            <span className="arch-evo-chip" data-sign="~">
              ~Change
            </span>
            有变化但没有新机制名
          </li>
          <li>
            <span className="arch-evo-chip" data-sign="=">
              仅更新
            </span>
            架构未变
          </li>
          <li>
            <span className="arch-evo-node-flag">New</span>
            {NEW_WITHIN_DAYS} 天内发布
          </li>
        </>
      )}
      <li>
        <svg width="22" height="12" aria-hidden="true">
          <rect x="0" y="0" width="22" height="12" fill="url(#arch-evo-hatch)" stroke="#d9d2c2" />
        </svg>
        没有发布的季度（已压缩）
      </li>
    </ul>
  )
}

/** Axis, lane backgrounds, hatched empty quarters, tracks, edges, leaders and dots. Decorative: the buttons carry the semantics. */
function MapSvg({ layout, stateOf, onPick }: { layout: TimelineLayout; stateOf: (id: string) => string; onPick?: (id: string) => void }) {
  const full = layout.density === 'full'
  const dot = MAP_METRICS[layout.density].dot / 2
  const bodyTop = layout.axisHeight
  return (
    <svg className="arch-evo-svg" width={layout.width} height={layout.height} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="arch-evo-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#f6f3ea" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#d9d2c2" strokeWidth="2" />
        </pattern>
      </defs>
      {layout.lanes.map((lane, i) => (
        <rect key={lane.id} x={0} y={lane.y} width={layout.width} height={lane.height} className={i % 2 ? 'arch-evo-lane-bg is-alt' : 'arch-evo-lane-bg'} />
      ))}
      {layout.quarters.map(band => (
        <g key={band.index}>
          {band.empty && <rect x={band.x} y={bodyTop} width={band.width} height={layout.height - bodyTop} fill="url(#arch-evo-hatch)" data-empty-quarter={`${band.year}Q${band.q}`} />}
          <line x1={band.x} y1={band.q === 1 ? 4 : bodyTop - 6} x2={band.x} y2={layout.height} className={band.q === 1 ? 'arch-evo-grid is-year' : 'arch-evo-grid'} />
        </g>
      ))}
      {layout.origin && (
        <g className="arch-evo-break">
          <line x1={layout.origin.width - 12} y1={bodyTop - 9} x2={layout.origin.width - 6} y2={bodyTop + 3} />
          <line x1={layout.origin.width - 7} y1={bodyTop - 9} x2={layout.origin.width - 1} y2={bodyTop + 3} />
        </g>
      )}
      <line x1={0} y1={bodyTop} x2={layout.width} y2={bodyTop} className="arch-evo-axis-line" />
      {layout.ticks.map(tick => (
        <text key={tick.kind + tick.label + tick.x} x={tick.kind === 'year' ? tick.x + 5 : tick.x} y={tick.kind === 'year' ? 15 : bodyTop - 8} className={`arch-evo-tick is-${tick.kind}`} textAnchor={tick.kind === 'year' ? 'start' : 'middle'}>
          {tick.label}
        </text>
      ))}
      {layout.lanes.map(lane => (
        <line key={lane.id} x1={0} y1={lane.trackY} x2={layout.width} y2={lane.trackY} className="arch-evo-track" />
      ))}
      {layout.edges.map(edge => (
        <path key={edge.to} d={edgePath(edge)} className={`arch-evo-edge${edge.kind === 'successor' ? '' : ' is-dashed'}`} data-edge-to={edge.to} data-edge-kind={edge.kind} data-state={stateOf(edge.to) === 'selected' || stateOf(edge.from) === 'selected' ? 'selected' : undefined} />
      ))}
      {full &&
        layout.nodes.map(node =>
          node.label ? (
            <line key={node.id} x1={node.x} x2={node.x} y1={node.label.side === 'above' ? node.label.y + node.label.height : node.label.y} y2={node.label.side === 'above' ? node.y - dot : node.y + dot} className="arch-evo-leader" data-state={stateOf(node.id)} />
          ) : null,
        )}
      {layout.nodes.map(node => (
        <circle key={node.id} cx={node.x} cy={node.y} r={dot} className="arch-evo-dot" data-state={stateOf(node.id)} data-dot-for={node.id} onClick={onPick ? () => onPick(node.id) : undefined} />
      ))}
    </svg>
  )
}

/**
 * The evolution map: vendor lanes over a quarter-based time axis. SVG draws the picture; every model is an HTML
 * button on top of it (focusable, touchable, wrappable). Below 720px it switches to a compact "dots" density whose
 * lane rows are buttons into the grouped list.
 */
export default function EvolutionMap({ models, selectedId, onSelect, beatRoles, compareIds, onToggleCompare, onViewDossier, onJumpToLane, compact }: Props) {
  const [boxRef, boxWidth] = useElementWidth<HTMLDivElement>()
  const layout = useMemo(() => layoutTimeline(models, { width: boxWidth, density: compact ? 'dots' : 'full', labelOf: labelText }), [models, boxWidth, compact])
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const byId = useMemo(() => new Map(models.map(m => [m.id, m])), [models])

  const stateOf = (id: string) => {
    if (id === selectedId) return 'selected'
    if (!beatRoles) return 'idle'
    return beatRoles.get(id) ?? 'dim'
  }
  // Roving tabindex: exactly one node is in the tab order.
  const tabStop = (focusId && byId.has(focusId) ? focusId : null) ?? selectedId ?? layout.nodes.find(n => n.laneId === layout.lanes[0]?.id)?.id ?? null

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, node: TimelineNode) => {
    if (event.key === 'Escape') {
      if (selectedId) { event.preventDefault(); onSelect(null) }
      return
    }
    if (!NAV_KEYS.includes(event.key)) return
    event.preventDefault()
    const next = neighborNode(layout, node.id, event.key as NeighborKey)
    if (!next) return
    setFocusId(next)
    const button = buttons.current.get(next)
    button?.focus()
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const shownId = previewId ?? selectedId
  const shown = shownId ? byId.get(shownId) : undefined
  const selected = selectedId ? byId.get(selectedId) : undefined
  const picked = selected ? compareIds.includes(selected.id) : false

  return (
    <section className="arch-evo-map arch-box" aria-label="Evolution map" data-testid="evo-map" data-density={layout.density} data-fits={layout.fits}>
      <div className="arch-evo-map-head">
        <h3 className="arch-evo-h3">
          Evolution map <span>每条横线是一家厂商，从左到右是时间；连线指向目录里用来对照的上一代</span>
        </h3>
        <Legend compact={compact} />
      </div>

      <div className="arch-evo-map-scroll" ref={boxRef} data-testid="evo-map-scroll">
        {compact ? (
          <div className="arch-evo-map-inner is-compact" style={{ width: layout.scrollWidth, height: layout.height }}>
            {layout.lanes.map(lane => (
              <button
                key={lane.id}
                type="button"
                className="arch-evo-lane-button"
                data-testid="evo-lane"
                data-lane-id={lane.id}
                style={{ top: lane.y, height: lane.height }}
                aria-label={`${lane.title} · ${lane.sub}, ${lane.modelIds.length} model${lane.modelIds.length === 1 ? '' : 's'} — jump to the list`}
                onClick={() => onJumpToLane(lane.id)}
              >
                <span className="arch-evo-lane-title" style={{ width: layout.headerWidth }}>
                  <strong>{lane.title}</strong>
                  <small>{lane.modelIds.length} · ↓</small>
                </span>
              </button>
            ))}
            <div className="arch-evo-plot" style={{ left: layout.headerWidth, width: layout.width, height: layout.height }}>
              <MapSvg layout={layout} stateOf={stateOf} />
            </div>
          </div>
        ) : (
          <div className="arch-evo-map-inner" style={{ width: layout.scrollWidth, height: layout.height }}>
            <div className="arch-evo-lane-heads" style={{ width: layout.headerWidth }}>
              <div className="arch-evo-lane-corner" style={{ height: layout.axisHeight }}>
                Vendor · 厂商
              </div>
              {layout.lanes.map(lane => (
                <div key={lane.id} className="arch-evo-lane-head" style={{ height: lane.height }} data-lane-id={lane.id}>
                  <strong>{lane.title}</strong>
                  <span>{lane.sub}</span>
                </div>
              ))}
            </div>
            <div className="arch-evo-plot" style={{ width: layout.width, height: layout.height }}>
              <MapSvg layout={layout} stateOf={stateOf} onPick={id => onSelect(id === selectedId ? null : id)} />
              {layout.origin && (
                <Link className="arch-evo-origin" data-testid="evo-origin" to="/architecture?tab=transformer" style={{ width: layout.origin.width - 16 }} title="Classic Transformer (2017) · 打开「经典 Transformer」">
                  <strong>2017 ↗</strong>
                  Classic
                </Link>
              )}
              {layout.nodes.map(node => {
                const model = byId.get(node.id)!
                const box = node.label!
                const line = diffOneLiner(model)
                return (
                  <button
                    key={node.id}
                    type="button"
                    ref={element => {
                      if (element) buttons.current.set(node.id, element)
                      else buttons.current.delete(node.id)
                    }}
                    className="arch-evo-node"
                    data-testid="evo-node"
                    data-model-id={node.id}
                    data-lane-id={node.laneId}
                    data-state={stateOf(node.id)}
                    data-side={box.side}
                    style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
                    tabIndex={node.id === tabStop ? 0 : -1}
                    aria-pressed={node.id === selectedId}
                    aria-label={`${model.name}, ${node.dateLabel}, ${line.spoken}`}
                    onClick={() => onSelect(node.id === selectedId ? null : node.id)}
                    onKeyDown={event => onKeyDown(event, node)}
                    onFocus={() => { setFocusId(node.id); setPreviewId(node.id) }}
                    onBlur={() => setPreviewId(current => (current === node.id ? null : current))}
                    onMouseEnter={() => setPreviewId(node.id)}
                    onMouseLeave={() => setPreviewId(current => (current === node.id ? null : current))}
                  >
                    {node.text.flag && <span className="arch-evo-node-flag">{node.text.flag}</span>}
                    <span className="arch-evo-node-name">{node.text.name}</span>
                    {nodeChips(model).badges.map(b => (
                      <span key={b.sign + b.text} className="arch-evo-chip" data-sign={b.sign}>
                        {b.sign}
                        {b.text}
                      </span>
                    ))}
                    {nodeChips(model).neutral && (
                      <span className="arch-evo-chip" data-sign="=">
                        {nodeChips(model).neutral}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {compact ? (
        <p className="arch-evo-map-foot is-compact arch-evo-helper" data-testid="evo-map-footer">
          每个圆点是一个模型。点一行，跳到下面该厂商的模型列表；在列表里点一个模型，就地展开它的档案。
        </p>
      ) : (
        <div className="arch-evo-map-foot" data-testid="evo-map-footer" data-selected={selectedId ?? ''}>
          {shown ? (
            <p className="arch-evo-foot-line" data-testid="evo-map-line">
              <span className="arch-evo-foot-mode">{shown.id === selectedId ? 'Selected' : 'Preview'}</span> <strong>{shown.name}</strong>
              <span> · {layout.nodes.find(n => n.id === shown.id)?.dateLabel} · </span>
              <span>{diffOneLiner(shown).text}</span>
            </p>
          ) : (
            <p className="arch-evo-foot-line" data-testid="evo-map-line">
              Select a model · 点一个节点，看它相对上一代改了什么。方向键在节点间移动，Enter 选中，Esc 取消。
            </p>
          )}
          {selected && (
            <span className="arch-evo-foot-actions">
              <button type="button" className="arch-evo-button is-primary" data-testid="evo-view-dossier" onClick={onViewDossier}>
                View dossier ↓
              </button>
              <button type="button" className="arch-evo-button" data-testid="evo-footer-compare" aria-pressed={picked} disabled={!picked && compareIds.length >= MAX_COMPARE} onClick={() => onToggleCompare(selected.id)}>
                {picked ? '✓ In compare' : '+ Add to compare'}
              </button>
            </span>
          )}
        </div>
      )}
    </section>
  )
}
