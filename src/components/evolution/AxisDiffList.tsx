import { useMemo } from 'react'
import { specificImplication } from '../../data/architectureModels'
import { ARCHITECTURE_AXES, type ArchitectureModel } from '../../data/architectureTypes'
import { FIRST_SEEN_UNRELIABLE, diffModel, termFirstSeen, type AxisDiff, type AxisStatus, type BaselineKind } from '../../lib/evolution/axisDiff'
import { Term } from '../architecture/Term'
import { CLASSIC_NAME, STATUS_META, baselineName } from './shared'

const FIRST_SEEN = termFirstSeen()
const axisMeta = (id: string) => ARCHITECTURE_AXES.find(a => a.id === id)!

function StatusChip({ status }: { status: AxisStatus }) {
  const meta = STATUS_META[status]
  return (
    <span className="arch-evo-status" data-status={status}>
      <b aria-hidden="true">{meta.glyph}</b> {meta.label} <span>{meta.chinese}</span>
    </span>
  )
}

function AxisTerms({ model, row }: { model: ArchitectureModel; row: AxisDiff }) {
  const { change } = row
  if (!change.terms.length) return null
  return (
    <div className="arch-evo-axis-terms">
      {change.terms.map(term => {
        const introduced = row.introducedTerms.includes(term)
        const earliest = introduced && !FIRST_SEEN_UNRELIABLE.has(term) && FIRST_SEEN[term]?.modelIds.includes(model.id)
        return (
          <span key={term} className="arch-evo-tag" data-introduced={introduced || undefined}>
            {introduced && <b aria-label="introduced">＋</b>}
            <Term id={term} full />
            {change.classified?.includes(term) && <small title="本目录的分类：依据见说明，不是厂商对该模型的用语"> · classified</small>}
            {earliest && <small title="Earliest entry in this catalog that lists this term"> · 目录内最早</small>}
          </span>
        )
      })}
    </div>
  )
}

/** One axis, fully written out: what the baseline had, what this model has, why it reads that way. */
function ExpandedAxis({ model, row, baseline }: { model: ArchitectureModel; row: AxisDiff; baseline: string }) {
  const meta = axisMeta(row.axis)
  const { change } = row
  const implication = specificImplication(change)
  const sources = change.sourceIds.flatMap(id => model.sources.find(s => s.id === id) ?? [])
  return (
    <li className="arch-evo-axis" data-testid="evo-axis" data-axis={row.axis} data-status={row.status}>
      <div className="arch-evo-axis-head">
        <StatusChip status={row.status} />
        <span className="arch-evo-axis-name">
          {meta.english} <span>{meta.chinese}</span>
        </span>
      </div>
      <p className="arch-evo-axis-was">
        {baseline} · {row.baseline.disclosed ? row.baseline.label : 'Not disclosed · 未披露'}
        {row.removedTerms.length > 0 && (
          <span className="arch-evo-axis-dropped">
            {' '}
            · no longer listed 不再列出：
            {row.removedTerms.map((term, i) => (
              <span key={term}>
                {i > 0 && '、'}−<Term id={term} />
              </span>
            ))}
          </span>
        )}
      </p>
      <h5>{change.label}</h5>
      {row.delta && <p className="arch-evo-axis-delta">{row.delta.note}</p>}
      <p>{change.explanation}</p>
      {implication && <p className="arch-evo-axis-implication">Reading note · {implication}</p>}
      <AxisTerms model={model} row={row} />
      <p className="arch-evo-helper">How to read · {meta.readingHint}</p>
      {sources.length > 0 && (
        <p className="arch-evo-axis-sources">
          Source ·{' '}
          {sources.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ' · '}
              <a href={s.url} title={s.locator} target="_blank" rel="noreferrer">
                {s.title} ↗
              </a>
            </span>
          ))}
        </p>
      )}
    </li>
  )
}

/** A same / undisclosed axis in the collapsed group: one compact line. */
function CompactAxis({ row }: { row: AxisDiff }) {
  const meta = axisMeta(row.axis)
  return (
    <li className="arch-evo-axis is-compact" data-testid="evo-axis" data-axis={row.axis} data-status={row.status}>
      <StatusChip status={row.status} />
      <span className="arch-evo-axis-name">
        {meta.english} <span>{meta.chinese}</span>
      </span>
      <span className="arch-evo-axis-value">{row.change.disclosed ? row.change.label : '官方资料未披露这一项'}</span>
    </li>
  )
}

/**
 * The eight axes as a diff against the chosen baseline. Changed axes are written out; unchanged and undisclosed ones
 * collapse into one counted row — most of the stack does not change from one model to the next.
 */
export default function AxisDiffList({ model, baselineKind, onBaselineChange }: { model: ArchitectureModel; baselineKind: BaselineKind; onBaselineChange: (kind: BaselineKind) => void }) {
  const rows = useMemo(() => diffModel(model, baselineKind), [model, baselineKind])
  const baseline = baselineName(model, baselineKind)
  const hasPredecessor = baselineName(model, 'predecessor') !== CLASSIC_NAME
  const expanded = rows.filter(r => r.status === 'new' || r.status === 'changed' || r.status === 'no-baseline')
  const same = rows.filter(r => r.status === 'same')
  const undisclosed = rows.filter(r => r.status === 'undisclosed')
  const rest = [...same, ...undisclosed]
  const sameText = baselineKind === 'predecessor' ? '沿用上一代' : '与经典基线相同'

  return (
    <section className="arch-evo-section" aria-label="Architecture changes" data-testid="evo-axis-diff" data-baseline={baselineKind}>
      <div className="arch-evo-diff-head">
        <h4 className="arch-evo-h4">
          What changed vs {baseline} <span>八个维度，逐项对照</span>
        </h4>
        <label className="arch-evo-baseline">
          Baseline
          <select aria-label="Architecture baseline" value={baselineKind} onChange={e => onBaselineChange(e.target.value as BaselineKind)}>
            {hasPredecessor && <option value="predecessor">{baselineName(model, 'predecessor')}</option>}
            <option value="classic">{CLASSIC_NAME}</option>
          </select>
        </label>
      </div>
      <p className="arch-evo-helper">
        Baseline 是比较的参照物：默认是目录里的上一代{hasPredecessor ? '' : '（这个模型没有上一代条目，所以对照 2017 年的经典 Transformer）'}，也可以换成经典 Transformer 看它累计改了多少。
        状态按机制标签判断：<b>＋ New</b> 新增机制，<b>~ Changed</b> 有变化，<b>= Same</b> 机制相同（规模数字可能不同），<b>? Not disclosed</b> 官方没说，<b>◦ No baseline</b> 基线没有可比项。
      </p>
      {expanded.length === 0 && (
        <p className="arch-evo-note" data-testid="evo-no-change">
          No architecture change · 相对 {baseline}，八个维度里没有结构上的变化。
        </p>
      )}
      <ol className="arch-evo-axes is-expanded">
        {expanded.map(row => (
          <ExpandedAxis key={row.axis} model={model} row={row} baseline={baseline} />
        ))}
      </ol>
      {rest.length > 0 && (
        <details className="arch-evo-axis-rest" data-testid="evo-axis-rest">
          <summary>
            {same.length > 0 && (
              <>
                <b data-testid="evo-axis-same-count">
                  {same.length} {same.length === 1 ? 'axis' : 'axes'} unchanged from {baseline}
                </b>{' '}
                · {sameText}
              </>
            )}
            {undisclosed.length > 0 && (
              <span>
                {same.length > 0 && ' · '}
                {undisclosed.length} not disclosed · {undisclosed.length} 项未披露
              </span>
            )}
          </summary>
          <ul className="arch-evo-axes">
            {rest.map(row => (
              <CompactAxis key={row.axis} row={row} />
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
