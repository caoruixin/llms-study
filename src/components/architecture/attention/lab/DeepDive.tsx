import { memo } from 'react'
import { TERMS } from '../../../../data/architectureTerms'
import { ATTENTION_THEORY, THEORY_VERIFIED } from '../../../../data/attentionTheory'
import { isCompressed, isLatent, type AttentionTrace } from '../../../../lib/attention/engine'
import { fmt, formatBytes } from '../../../../lib/attention/format'
import type { SceneFrame } from '../../../../lib/attention/sceneGraph'
import MatrixView from './MatrixView'
import MemoryLedgerView from './MemoryLedgerView'
import WeightsTable from './WeightsTable'

interface Props {
  trace: AttentionTrace
  graph: SceneFrame
  selection: string
  /** The head whose tensors are shown (the focused head, or H0). */
  head: number
  inspectorOpen: boolean
  onInspectorToggle: (open: boolean) => void
  onSelectHead: (head: number) => void
}

/**
 * "Go deeper · 深入": everything a reviewer needs and a first-time reader can skip. Every disclosure is collapsed
 * by default; the tensor inspector opens when the reader picks an object.
 */
function DeepDive({ trace, graph, selection, head, inspectorOpen, onInspectorToggle, onSelectHead }: Props) {
  const id = trace.mechanism
  const step = trace.steps[graph.t], h = step.heads[head], node = graph.nodes.find(candidate => candidate.id === selection), theory = ATTENTION_THEORY[id]
  const objects = step.stageStorage[graph.stage]
  const object = objects.find(candidate => candidate.id === selection)
  const outputStage = h?.recurrent ? 5 : 4
  return (
    <section className="arch-lab-deep" data-testid="lab-deep" aria-label="Go deeper">
      <h4>Go deeper <span>· 深入（默认收起，按需展开）</span></h4>

      <details>
        <summary>Memory ledger · 这一步占了多少内存</summary>
        <MemoryLedgerView ledger={step.stageMemory[graph.stage]} label={`${step.structural ? '4 structural layers' : '1 computed layer'} · ${graph.stage === 0 ? `Before t${graph.t + 1}` : `t${graph.t + 1} · ${graph.title}`}`} />
      </details>

      <details className="arch-lab-inspector" open={inspectorOpen} onToggle={event => onInspectorToggle(event.currentTarget.open)}>
        <summary>Tensor inspector · 选中对象的数值 <span>{node ? node.label.replace(/\n/g, ' ') : object?.label ?? 'Select a node'}</span></summary>
        {node ? (
          <>
            <p>{node.detail}</p>
            {!node.available ? <p className="arch-note">Pending · 此阶段尚未计算该结果。</p> : node.values ? <MatrixView values={node.values} label={node.label.replace(/\n/g, ' ')} /> : <p className="arch-muted">{graph.structural ? 'Structure only · 不提供虚构的计算向量。' : '选择对象查看存储值与维度。'}</p>}
          </>
        ) : object?.values ? <MatrixView values={object.values} label={object.label} /> : <p className="arch-muted">点击图中的 Query、缓存、算子或输出，或用上面的 Inspect 下拉框选择。</p>}
        {object && <p className="arch-muted">Object ID: {object.id} · {object.elements} elements · {formatBytes(object.elements * object.bytesPerElement)} · References: {object.refs.join(', ') || 'Indexer / working state'}</p>}
        <p className="arch-muted">当前阶段 {graph.title} · h = Query Head，g = KV Head，t/j = Token Position。</p>
      </details>

      <details className="arch-lab-operations">
        <summary>Operation paths · {graph.edges.length} 条当前操作路径</summary>
        <ul>
          {graph.edges.map(edge => (
            <li key={edge.id} data-edge-from={edge.from} data-edge-to={edge.to} data-edge-head={edge.head}>
              <code>{edge.from} → {edge.to}</code>
              <span>{edge.operation}{edge.weight === undefined || graph.stage < 3 ? '' : ` · weight ${fmt(edge.weight)}`}</span>
            </li>
          ))}
          {graph.edges.length === 0 && <li><span>No operation at this stage · 这个阶段没有操作。</span></li>}
        </ul>
      </details>

      {step.indexes.length > 0 && (
        <details>
          <summary>Sparse Indexer · selection ownership</summary>
          {graph.stage < 2 ? <p>Pending · Route 阶段开始索引。</p> : step.indexes.map(index => (
            <div key={index.id} className="arch-lab-index">
              <strong>{index.scope === 'all-heads' ? 'Shared by all Main Heads' : `Shared by KV Group ${index.group}`}</strong>
              <p>{index.rule}</p>
              <MatrixView values={index.queries} label="Indexer Q Heads" />
              <MatrixView values={index.keys} label="Indexer K (MSA: token keys; others: candidates)" />
              <p>Indexer Head weights: [{index.queryWeights.join(', ')}]</p>
              <div className="arch-table-scroll">
                <table>
                  <thead><tr><th>Candidate</th><th>Score</th><th>Selected</th></tr></thead>
                  <tbody>
                    {index.candidates.map((tokens, i) => (
                      <tr key={i}>
                        <td>{id === 'csa' ? `Summary C${tokens[0]}` : tokens.map(j => `t${j + 1}`).join(', ')}</td>
                        <td>{fmt(index.scores[i])}</td>
                        <td>{index.selectedCandidates.includes(i) ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>Forced local / tail: {index.forcedTokens.length ? index.forcedTokens.map(j => `t${j + 1}`).join(', ') : '—'}</p>
            </div>
          ))}
        </details>
      )}

      <details>
        <summary>All heads · weights on every token</summary>
        <WeightsTable trace={trace} graph={graph} onSelectHead={onSelectHead} />
      </details>

      {h && (
        <details>
          <summary>Head {head} · intermediate tensors</summary>
          <MatrixView values={[h.q]} label="Q" />
          {graph.stage >= 1 && (
            <div className="arch-lab-grid-2">
              <MatrixView values={[h.k]} label="Current K" />
              <MatrixView values={[h.v]} label="Current V" />
            </div>
          )}
          {h.recurrent ? (
            <>
              <MatrixView values={graph.stage < 2 ? h.recurrent.before : graph.stage < 4 ? h.recurrent.decayed : h.recurrent.after} label={graph.stage < 2 ? 'State before' : graph.stage < 4 ? 'Decayed State' : 'Updated State'} />
              <p>α = [{h.recurrent.alpha.join(', ')}] · β = {h.recurrent.beta}</p>
              {graph.stage >= 3 && (
                <>
                  <MatrixView values={[h.recurrent.prediction]} label="Prediction = S̄ k" />
                  <MatrixView values={[h.recurrent.residual]} label="Residual = v − prediction" />
                </>
              )}
              {graph.stage >= 4 && <MatrixView values={h.recurrent.write} label="ΔS" />}
            </>
          ) : graph.stage >= 3 ? (
            <>
              {h.absorbedQuery && <MatrixView values={[h.absorbedQuery]} label="Absorbed content Query Uₖᵀ q" />}
              <div className="arch-table-scroll">
                <table>
                  <thead><tr><th>Entry</th><th>Positions</th><th>Score</th><th>Weight</th></tr></thead>
                  <tbody>
                    {h.entries.map(entry => (
                      <tr key={entry.id}>
                        <td>{entry.label}</td>
                        <td>{entry.tokens.map(j => j + 1).join(', ')}</td>
                        <td>{entry.score === null ? 'Masked' : fmt(entry.score)}</td>
                        <td>{fmt(entry.weight)}</td>
                      </tr>
                    ))}
                    {h.sinkLogit !== undefined && <tr><td>Attention Sink</td><td>No token / zero Value</td><td>{fmt(h.sinkLogit)}</td><td>{fmt(h.sinkWeight)}</td></tr>}
                  </tbody>
                </table>
              </div>
              {isLatent(id) && (
                <details>
                  <summary>Explicit K/V reconstruction · 数学等价检查</summary>
                  {h.entries.filter(entry => entry.selected).map(entry => (
                    <div key={entry.id}>
                      <strong>{entry.label}</strong>
                      <MatrixView values={[entry.key]} label="Reconstructed K · not cached" />
                      <MatrixView values={[entry.value]} label="Reconstructed V · not cached" />
                    </div>
                  ))}
                </details>
              )}
              {isCompressed(id) && (
                <details>
                  <summary>Compression lineage · 重叠与逐 channel 权重</summary>
                  {h.entries.filter(entry => entry.compression).map(entry => (
                    <div key={entry.id}>
                      <strong>{entry.label}</strong>
                      <p>Sources: {entry.compression!.sourceTokens.map((j, i) => `t${j + 1}/${entry.compression!.sourceBranches[i]}`).join(', ')}</p>
                      <MatrixView values={entry.compression!.sourceValues} label="Source values" />
                      <MatrixView values={entry.compression!.weights} label="Per-channel compression weights" />
                      <MatrixView values={[entry.compression!.pooled]} label="Weighted summary before RMSNorm / RoPE" />
                    </div>
                  ))}
                </details>
              )}
            </>
          ) : <p className="arch-muted">Score 阶段后显示权重。</p>}
          {graph.stage >= outputStage && (
            <>
              {h.latentOutput && <MatrixView values={[h.latentOutput]} label="Weighted latent" />}
              <MatrixView values={[h.rawOutput]} label="Core Head Output" />
              {isCompressed(id) && <MatrixView values={[h.output]} label="Head Output after inverse RoPE" />}
            </>
          )}
        </details>
      )}

      {step.merge && (
        <details>
          <summary>All Head Outputs → Attention Output</summary>
          <div className="arch-lab-head-outputs">
            {step.heads.map(item => (
              <button key={item.head} type="button" onClick={() => onSelectHead(item.head)} data-head={item.head}>
                <strong>Head Output O[{item.head}]</strong>
                <span>{graph.stage >= (item.recurrent ? 5 : 4) ? item.output.map(fmt).join(', ') : 'Pending'}</span>
              </button>
            ))}
          </div>
          {graph.stage < 5 ? <p>Pending · Output 阶段才进行合并。</p> : (
            <>
              {step.heads.map(item => <MatrixView key={item.head} values={[item.output]} label={`O[${item.head}]`} />)}
              <MatrixView values={[step.merge.concat]} label="Concat O[0…3]" />
              {step.merge.groups?.map((values, i) => <MatrixView key={i} values={[values]} label={`Group ${i} intermediate`} />)}
              <MatrixView values={step.merge.matrix} label="Wᴼ · column-vector convention" />
              <MatrixView values={[step.merge.output]} label="Attention Output" />
            </>
          )}
        </details>
      )}

      <details>
        <summary>Storage objects · 按对象去重</summary>
        <p className="arch-muted">{graph.stage === 0 ? 'Before Prepare Memory' : 'Current memory'} · References 不重复计数。</p>
        <div className="arch-table-scroll">
          <table>
            <thead><tr><th>ID</th><th>Elements</th><th>References</th></tr></thead>
            <tbody>
              {objects.map(item => <tr key={item.id}><td>{item.id}</td><td>{item.elements} × {item.bytesPerElement} B</td><td>{item.refs.join(', ') || '—'}</td></tr>)}
            </tbody>
          </table>
        </div>
      </details>

      <details className="arch-lab-equations">
        <summary>Equations &amp; fixed projection matrices</summary>
        <pre>{theory.equation}</pre>
        {h && (
          <>
            <p className="arch-muted">Column vectors：matrix shape = [output, input]。下方为本轨迹实际使用的固定系数，包含当前 Head 与共享参数。</p>
            {trace.parameters.filter(parameter => parameter.head === undefined || parameter.head === head).map(parameter => <MatrixView key={parameter.label} values={parameter.matrix} label={parameter.label} />)}
          </>
        )}
      </details>

      <details className="arch-lab-theory">
        <summary>Theory alignment · verified {THEORY_VERIFIED}</summary>
        <p><b>Implemented：</b>{theory.implemented}</p>
        <p><b>Not simulated：</b>{theory.omitted}</p>
        <a href={theory.source} target="_blank" rel="noreferrer">Official source · {theory.locator} ↗</a>
      </details>

      <details>
        <summary>Reading notes · 给复核者的说明</summary>
        <p>{graph.note}</p>
        <p>Prefill 可批量计算 Q/K/V，这里逐行观察 causal computation；Decode 每次追加一个 token。所有 Heads 在每个阶段一起计算；阶段顺序表达数据依赖，不代表实际 Kernel 排程或吞吐。</p>
        <p>焦点（Head focus）只改变强调，不跳过计算：每个阶段 {TERMS[id].short} 的全部 Head 都参与。</p>
        {!step.structural && <p>Dashed · Key score（打分读取）　Solid · Weighted Value / latent read（加权聚合）；连线颜色标识 Query Head。</p>}
      </details>
    </section>
  )
}

export default memo(DeepDive)
