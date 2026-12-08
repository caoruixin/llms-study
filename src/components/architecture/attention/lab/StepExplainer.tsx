import { memo } from 'react'
import { TERMS } from '../../../../data/architectureTerms'
import type { MechanismId } from '../../../../data/architectureTypes'
import { captionFor } from '../../../../lib/attention/captions'
import { isCompressed, isRecurrent, type AttentionTrace } from '../../../../lib/attention/engine'
import { fmt } from '../../../../lib/attention/format'
import type { SceneFrame } from '../../../../lib/attention/sceneGraph'
import { Concept } from '../../Term'
import LabFormula from './LabFormula'
import { HEAD_HUES } from './labColors'

interface Props {
  id: MechanismId
  trace: AttentionTrace
  graph: SceneFrame
  /** The head the user focused, or null. */
  focus: number | null
}

const vector = (values: readonly number[]) => `[${values.map(fmt).join(', ')}]`

/**
 * "This step · 这一步": what THIS mechanism does at this stage, the formula with this stage's clauses lit, the
 * shown head's scores and weights for the current token, and three plain-language read counts.
 */
function StepExplainer({ id, trace, graph, focus }: Props) {
  const caption = captionFor(id, graph.stage)
  const step = trace.steps[graph.t]
  const recurrent = isRecurrent(id), compressed = isCompressed(id)
  const shown = focus ?? 0
  const head = step.heads[shown]
  const scored = graph.stage >= 3
  const readHeads = step.heads.map(item => item.entries.filter(entry => entry.selected).length)
  const groupReads = [...new Set(step.heads.map(item => item.kvHead))].map(group => ({
    group,
    count: new Set(step.heads.filter(item => item.kvHead === group).flatMap(item => item.entries.filter(entry => entry.selected).map(entry => entry.storageId))).size,
  }))
  return (
    <section className="arch-lab-step" data-testid="lab-this-step" data-stage={graph.stage} data-empty={caption.empty || undefined} aria-label="This step">
      <h4>
        This step <span>· 这一步</span>
        <em>t{graph.t + 1} 「{step.token}」 · {caption.title}</em>
      </h4>
      {caption.empty && <p className="arch-lab-empty" data-testid="lab-empty-note">{caption.emptyNote}</p>}
      <p className="arch-lab-caption" data-testid="lab-caption">{caption.text}</p>
      {caption.hint && <p className="arch-lab-look"><b>In the diagram · 看图：</b>{caption.hint}</p>}
      <LabFormula id={id} stage={graph.stage} structural={step.structural} />

      {!step.structural && head && (
        <div className="arch-lab-scores" data-testid="lab-scores" data-head={shown}>
          <p className="arch-lab-scores-title">
            <b style={{ color: HEAD_HUES[shown] }}>H{shown}</b>
            {recurrent ? ' · state update for this token · 这个 Head 的状态更新' : ' · scores and weights for this token · 这个 Head 对当前 token 的打分与权重'}
            {focus === null && <span> — showing H0 because no head is focused · 没有选 Head，默认显示 H0；在图例里点 H1–H3 可切换。</span>}
          </p>
          {recurrent && head.recurrent ? (
            <dl className="arch-lab-kv">
              <div><dt>α · decay</dt><dd>{vector(head.recurrent.alpha)}</dd></div>
              <div><dt>β · write strength</dt><dd>{head.recurrent.beta}</dd></div>
              <div><dt>prediction S̄k</dt><dd>{scored ? vector(head.recurrent.prediction) : 'Pending · Predict 阶段才算'}</dd></div>
              <div><dt>residual r = v − S̄k</dt><dd>{scored ? vector(head.recurrent.residual) : 'Pending · Predict 阶段才算'}</dd></div>
              <div><dt>output O = S q</dt><dd>{graph.stage >= 5 ? vector(head.output) : 'Pending · Read 阶段才算'}</dd></div>
            </dl>
          ) : (
            <div className="arch-table-scroll">
              <table className="arch-lab-score-table">
                <thead>
                  <tr>
                    <th scope="row">Entry</th>
                    {head.entries.map(entry => <th key={entry.id} scope="col">{entry.kind === 'summary' ? `C${entry.storageId.slice('summary:b'.length)}` : `t${entry.tokens[0] + 1}`}</th>)}
                    {compressed && <th scope="col">Sink</th>}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row"><Concept id="dot-product">score</Concept></th>
                    {head.entries.map(entry => <td key={entry.id}>{!scored ? '—' : !entry.selected ? '×' : entry.score === null ? '−∞' : entry.score.toFixed(3)}</td>)}
                    {compressed && <td>{scored && head.sinkLogit !== undefined ? head.sinkLogit.toFixed(3) : '—'}</td>}
                  </tr>
                  <tr>
                    <th scope="row"><Concept id="attention-weight">weight</Concept></th>
                    {head.entries.map(entry => (
                      <td key={entry.id} data-weight={scored && entry.selected ? entry.weight : undefined}>
                        {!scored ? '—' : !entry.selected ? '×' : entry.weight.toFixed(3)}
                      </td>
                    ))}
                    {compressed && <td>{scored ? head.sinkWeight.toFixed(3) : '—'}</td>}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {!recurrent && !scored && <p className="arch-muted">Score 阶段之后才有数值；× 表示这一步不读该条目。</p>}
        </div>
      )}

      <div className="arch-lab-stats">
        <div title="Indexer candidates / selection owner">
          <span>Candidates the indexer looked at · 索引器看了多少候选</span>
          <strong>{graph.stage >= 2 ? step.indexes.map(index => `${index.group === null ? 'All heads' : `g${index.group}`}: ${index.candidates.length}`).join(' · ') || (step.structural ? 'See layer modes' : 'No indexer · 没有索引器') : 'Pending'}</strong>
        </div>
        <div title="Main reads / Head · total">
          <span>Reads this step · 这一步读了多少</span>
          <strong>{graph.stage >= 3 ? (step.structural ? 'Structure only' : recurrent ? '4 independent States' : `${readHeads.join(' / ')} · Σ ${readHeads.reduce((a, b) => a + b, 0)}`) : 'Pending'}</strong>
        </div>
        <div title={recurrent ? 'Independent State objects' : 'Unique entries / KV Group'}>
          <span>{recurrent ? 'State matrices · 状态矩阵个数' : 'Different cache entries read · 读到的不同缓存条目'}</span>
          <strong>{recurrent ? step.heads.length : graph.stage >= 3 ? groupReads.map(item => `g${item.group}: ${item.count}`).join(' · ') || '—' : 'Pending'}</strong>
        </div>
      </div>
      <p className="arch-lab-step-foot">
        {TERMS[id].short} · {graph.title} · {step.structural ? 'Structure only · 这里只画关系，不计算也不显示任何数值；「Pending」表示这个阶段还没轮到。' : 'Reads are per Head (H0 / H1 / H2 / H3) · 「Pending」表示这个阶段还没算到。'}
      </p>
    </section>
  )
}

export default memo(StepExplainer)
