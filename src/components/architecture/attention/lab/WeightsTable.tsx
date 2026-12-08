import { TOKENS, isCompressed, isRecurrent, type AttentionTrace } from '../../../../lib/attention/engine'
import type { SceneFrame } from '../../../../lib/attention/sceneGraph'
import { HEAD_HUES } from './labColors'

interface Props {
  trace: AttentionTrace
  graph: SceneFrame
  onSelectHead: (head: number) => void
}

/** Every head's weight on every token for the current step. Empty until the Score stage. */
export default function WeightsTable({ trace, graph, onSelectHead }: Props) {
  if (graph.structural) return <p className="arch-note">Structure only · 不生成虚构的 Attention Weights。</p>
  if (isRecurrent(trace.mechanism)) return <p className="arch-note">No token Softmax · State 数值不是历史 token 概率。</p>
  const step = trace.steps[graph.t], compressed = isCompressed(trace.mechanism)
  return (
    <div className="arch-lab-weights">
      <strong>{compressed ? 'Summary coverage attribution · not token probabilities' : 'Attention Weights · all Heads'}</strong>
      <div className="arch-table-scroll">
        <table>
          <thead>
            <tr>
              <th>Head / KV</th>
              {TOKENS.map((_, j) => <th key={j}>t{j + 1}</th>)}
              {compressed && <th>Sink</th>}
            </tr>
          </thead>
          <tbody>
            {step.heads.map(head => (
              <tr key={head.head}>
                <th>
                  <button type="button" className="arch-lab-head-pick" onClick={() => onSelectHead(head.head)} style={{ color: HEAD_HUES[head.head] }}>
                    H{head.head} / g{head.kvHead}
                  </button>
                </th>
                {head.tokenWeights.map((weight, j) => (
                  <td key={j} style={{ background: graph.stage >= 3 && j <= graph.t ? `rgba(158,43,58,${0.03 + weight * 0.65})` : undefined }}>
                    {graph.stage < 3 || j > graph.t ? '—' : weight.toFixed(3)}
                  </td>
                ))}
                {compressed && <td>{graph.stage >= 3 ? head.sinkWeight.toFixed(3) : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {compressed && <p className="arch-muted">按平均 compression channel weights 展示来源覆盖；窗口与重叠摘要可包含同一 token，不是原始 token-level Attention Weights。</p>}
    </div>
  )
}
