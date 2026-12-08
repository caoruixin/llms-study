import { useState } from 'react'
import { TERMS } from '../../../../data/architectureTerms'
import type { MechanismId } from '../../../../data/architectureTypes'
import { memoryLedger } from '../../../../lib/attention/engine'
import { formatBytes } from '../../../../lib/attention/format'
import MemoryLedgerView from './MemoryLedgerView'

const SERIES = ['#9e2b3a', '#6d28d9'] as const

interface Props {
  /** One or two mechanisms to plot. */
  ids: readonly MechanismId[]
  /** One line under the heading. */
  intro?: string
  /** Hide the lookup-memory calculator (a lesson chapter only needs the growth curve). */
  compact?: boolean
}

/**
 * How the per-request state grows with context length and concurrency, for the Lab's teaching configuration.
 * Self-contained (its own controls and state) so a lesson chapter can embed it as well as the Lab.
 */
export default function GrowthChart({ ids, intro, compact = false }: Props) {
  const [length, setLength] = useState(8192)
  const [batch, setBatch] = useState(1)
  const [lookup, setLookup] = useState(0)
  const [bits, setBits] = useState(16)
  const ledgers = ids.map(id => memoryLedger(id, length, batch))
  const points = [1, Math.round(length / 4), Math.round(length / 2), length].map(n => Math.max(1, n))
  const ymax = Math.max(...ledgers.map(ledger => ledger.bytes), 1)
  const px = (n: number) => (n / length) * 500
  const py = (id: MechanismId, n: number) => 150 - (memoryLedger(id, n, batch).bytes / ymax) * 140
  return (
    <section className="arch-box arch-lab-growth" data-testid="lab-growth">
      <div className="arch-lab-section-heading">
        <h3>State growth <span>上下文 × 并发</span></h3>
        <span className="arch-lab-tag">Theoretical estimate · 教学配置</span>
      </div>
      {intro && <p className="arch-lab-growth-intro">{intro}</p>}
      <p className="arch-muted">保持 4 layers、4 Q heads、d=4。这里放大长度观察增长规律，场景中的 8 个 token 与真实模型规格均不改变。</p>
      <div className="arch-lab-growth-controls">
        <label>
          <span>Context length <strong>{length.toLocaleString()}</strong></span>
          <input aria-label="Context length" type="range" min="3" max="20" value={Math.log2(length)} step="1" onChange={event => setLength(2 ** Number(event.target.value))} />
        </label>
        <label>
          Concurrent requests
          <select value={batch} onChange={event => setBatch(Number(event.target.value))}>
            {[1, 4, 16, 64, 256].map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <div className="arch-lab-growth-grid">
        <div>
          {/* Axis labels are HTML, not SVG text: the chart scales with its container and the labels must stay 12px. */}
          <div className="arch-lab-growth-plot">
            <div className="arch-lab-growth-yaxis" aria-hidden="true">
              {[1, 0.5, 0].map(fraction => <span key={fraction}>{formatBytes(ymax * fraction)}</span>)}
            </div>
            <svg viewBox="0 0 500 150" preserveAspectRatio="none" className="arch-lab-growth-chart" role="img" aria-label={`Request state versus context length: ${ids.map((id, i) => `${TERMS[id].short} ${formatBytes(ledgers[i].bytes)} at ${length.toLocaleString()} tokens`).join(', ')}`}>
              <path d="M0 0V150H500" fill="none" stroke="#cfc6b6" vectorEffect="non-scaling-stroke" />
              {[0.5, 1].map(fraction => <path key={fraction} d={`M0 ${150 - fraction * 140} H500`} stroke="#e6dfd2" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />)}
              {ids.map((id, i) => (
                <polyline key={id} points={points.map(n => `${px(n)},${py(id, n)}`).join(' ')} fill="none" stroke={SERIES[i ? 1 : 0]} strokeWidth="3" strokeDasharray={i ? '7 4' : undefined} vectorEffect="non-scaling-stroke">
                  <title>{TERMS[id].short} · {points.map(n => `L=${n}: ${formatBytes(memoryLedger(id, n, batch).bytes)}`).join(' · ')}</title>
                </polyline>
              ))}
            </svg>
            <div className="arch-lab-growth-xaxis" aria-hidden="true">
              <span>0</span>
              <span>{length.toLocaleString()} tokens</span>
            </div>
          </div>
          <div className="arch-lab-chart-legend">
            {ids.map((id, i) => (
              <span key={id} style={{ color: SERIES[i ? 1 : 0] }}>{i ? '┄ ' : '━ '}{TERMS[id].short}</span>
            ))}
          </div>
        </div>
        <div>
          {ids.map((id, i) => <MemoryLedgerView key={id} ledger={ledgers[i]} label={`${TERMS[id].short} · Request state × ${batch}`} />)}
        </div>
      </div>
      <details className="arch-lab-disclosure">
        <summary>Accounting assumptions · 展开各项公式与精度</summary>
        <p>{ledgers[0].assumptions}</p>
        {ledgers.map((ledger, i) => (
          <div key={ids[i]}>
            <strong>{TERMS[ids[i]].short}</strong>
            {ledger.parts.map(part => <p key={part.id}>{part.label} · {part.note} · {part.elements.toLocaleString()} elements</p>)}
          </div>
        ))}
        <p>此图只计所选单一机制的层栈。真实 GDN/KDA Hybrid 还含全 Attention KV；完整工作集不能按纯固定状态估计。</p>
      </details>
      {!compact && (
        <div className="arch-lab-lookup">
          <div>
            <h4>Lookup memory <span>模型查表参数，与请求状态分开</span></h4>
            <p className="arch-muted">权重存储估算；不乘 context 或并发。不包含 scale、索引与预取工作区。</p>
          </div>
          <label>
            Lookup table
            <select value={lookup} onChange={event => setLookup(Number(event.target.value))}>
              <option value="0">None</option>
              <option value="51">Qwen3.8 · N-gram 51B</option>
              <option value="196">DeepSeek-V4.1 · Engram 196B</option>
            </select>
          </label>
          <label>
            Assumed precision
            <select value={bits} onChange={event => setBits(Number(event.target.value))}>
              {[4, 8, 16].map(value => <option key={value} value={value}>{value} bit</option>)}
            </select>
          </label>
          <strong>{formatBytes((lookup * 1e9 * bits) / 8)}</strong>
        </div>
      )}
    </section>
  )
}
