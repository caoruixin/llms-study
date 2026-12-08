import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { TERMS } from '../../../../data/architectureTerms'
import type { MechanismId } from '../../../../data/architectureTypes'
import { FIDELITY_COPY } from '../../../../data/attentionCaptions'
import { emptyStageNote, stageIsEmpty, stageNames } from '../../../../lib/attention/captions'
import { TOKENS, buildAttentionTrace } from '../../../../lib/attention/engine'
import { TOKEN_SHORT } from '../../../../lib/attention/layout2d'
import { frameOf } from '../../../../lib/attention/playback'
import { buildSceneFrame } from '../../../../lib/attention/sceneGraph'
import { Term } from '../../Term'
import DeepDive from './DeepDive'
import Legend from './Legend'
import Scene3D from './Scene3D'
import SceneDiagram2D from './SceneDiagram2D'
import StepExplainer from './StepExplainer'
import type { LabView, ProgressStore } from './useLabPlayback'

interface Props {
  /** 0 for the primary panel, 1 for the compared one. */
  panel: number
  id: MechanismId
  frame: number
  focus: number | null
  view: LabView
  /** False under reduced motion: the 3D scene is static. */
  animate: boolean
  cameraReset: number
  progress: ProgressStore
  onFocus: (panel: number, head: number | null) => void
  onFrame: (frame: number) => void
  onUnavailable: () => void
}

/**
 * One mechanism: header → stage and token navigation → diagram with legend → This step → Go deeper.
 * Memoised: Auto's progress ticks do not reach it.
 */
function LabPanel({ panel, id, frame, focus, view, animate, cameraReset, progress, onFocus, onFrame, onUnavailable }: Props) {
  const trace = useMemo(() => buildAttentionTrace(id), [id])
  const graph = useMemo(() => buildSceneFrame(trace, frame), [trace, frame])
  const step = trace.steps[graph.t]
  const [selection, setSelection] = useState('input')
  const [inspectorOpen, setInspectorOpen] = useState(false)
  useEffect(() => { setSelection('input'); setInspectorOpen(false) }, [id])

  const structural = graph.structural
  const setHead = useCallback((head: number | null) => onFocus(panel, head), [onFocus, panel])
  // Picking an object is an explicit request to look at it: the inspector opens.
  const select = useCallback((key: string) => {
    setSelection(key)
    setInspectorOpen(true)
    const node = graph.nodes.find(candidate => candidate.id === key)
    if (node?.head !== undefined && !structural) onFocus(panel, node.head)
  }, [graph, structural, onFocus, panel])
  const selectHead = useCallback((head: number) => { onFocus(panel, head); setSelection(`head-${head}`) }, [onFocus, panel])
  const goToToken = useCallback((token: number) => onFrame(frameOf(token, graph.stage)), [onFrame, graph.stage])

  const stages = stageNames(id)
  const fidelity = FIDELITY_COPY[trace.fidelity]
  const storage = step.stageStorage[graph.stage]
  const options = [...graph.nodes.map(node => node.id), ...storage.map(object => object.id)]
  const selected = graph.nodes.find(node => node.id === selection)
  const selectedObject = storage.find(object => object.id === selection)

  return (
    <article className="arch-lab-panel" data-mechanism={id} data-testid={`lab-panel-${id}`}>
      <header className="arch-lab-panel-head">
        <div>
          <h3><Term id={id} full /></h3>
          <span className="arch-lab-panel-chinese">{TERMS[id].chinese}</span>
        </div>
        <p className={`arch-lab-fidelity is-${trace.fidelity}`} data-testid="lab-fidelity">
          <b>{fidelity.label}</b>
          <span>{fidelity.chinese}</span>
        </p>
      </header>
      <p className="arch-lab-intuition">{TERMS[id].explanation}</p>

      <nav className="arch-lab-nav" aria-label={`${TERMS[id].short} token and stage`}>
        <span className="arch-lab-nav-label">Stage · 这个 token 的第几步</span>
        <ol className="arch-lab-stages" data-testid="lab-stages">
          {stages.map((name, index) => {
            const empty = stageIsEmpty(id, index)
            return (
              <li key={name}>
                <button type="button" className={graph.stage === index ? 'is-current' : undefined} data-stage={index} data-empty={empty || undefined} aria-current={graph.stage === index ? 'step' : undefined} title={empty ? emptyStageNote(id) : undefined} onClick={() => onFrame(frameOf(graph.t, index))}>
                  <small>{index + 1}</small>
                  <span>{name}</span>
                  {empty && <em>empty · 空</em>}
                </button>
              </li>
            )
          })}
        </ol>
        <span className="arch-lab-nav-label">Token · 现在处理到哪个 token（虚线框 = 还没出现）</span>
        <div className="arch-lab-tokens" role="group" aria-label="Tokens" data-testid="lab-tokens">
          {TOKENS.map((token, index) => (
            <button key={index} type="button" className={index === graph.t ? 'is-current' : index > graph.t ? 'is-future' : undefined} aria-pressed={index === graph.t} aria-label={`t${index + 1} ${token}`} title={token} data-short={TOKEN_SHORT[token] ? '' : undefined} onClick={() => goToToken(index)}>
              <small>t{index + 1}</small>
              <span className="arch-lab-token-full">{token}</span>
              {/* A narrow strip shows the authored short form instead of cutting the word (lab.css, container query). */}
              {TOKEN_SHORT[token] && <span className="arch-lab-token-short" aria-hidden="true">{TOKEN_SHORT[token]}</span>}
            </button>
          ))}
        </div>
      </nav>

      {view === '3d' ? (
        <>
          <Scene3D graph={graph} progress={progress} selection={selection} focus={focus} onSelect={select} cameraReset={cameraReset} onUnavailable={onUnavailable} mechanism={id} animate={animate} />
          <p className="arch-lab-diagram-hint">3D scene · 拖动旋转、滚轮缩放；{animate ? '自动播放时粒子沿连线移动。' : '已按系统的「减弱动态效果」设置为静态画面。'}连线越实权重越大（相对该 Head 的最大值）。</p>
        </>
      ) : (
        <SceneDiagram2D mechanism={id} graph={graph} focus={focus} selection={selection} onSelect={select} onToken={goToToken} onHead={selectHead} />
      )}

      <div className="arch-lab-under">
        <div className="arch-lab-tools">
          {!structural && (
            <label>
              Focus head · 重点看哪个 Head
              <select aria-label={`Inspect ${TERMS[id].short} Q Head`} value={focus ?? 'all'} onChange={event => { const head = event.target.value === 'all' ? null : Number(event.target.value); onFocus(panel, head); setSelection(head === null ? 'input' : `head-${head}`) }}>
                <option value="all">All Heads · 同步总览</option>
                {step.heads.map(head => <option key={head.head} value={head.head}>H{head.head} → {head.recurrent ? `State ${head.head}` : `KV g${head.kvHead}`}</option>)}
              </select>
            </label>
          )}
          <label>
            Inspect · 查看哪个对象
            <select aria-label={`Inspect ${TERMS[id].short} tensor`} title="Tensor / storage object" value={options.includes(selection) ? selection : ''} onChange={event => select(event.target.value)}>
              <option value="">Select…</option>
              {graph.nodes.map(node => <option key={node.id} value={node.id}>{node.label.replace(/\n/g, ' ')}</option>)}
              {storage.filter(object => !graph.nodes.some(node => node.id === object.id)).map(object => <option key={object.id} value={object.id}>{object.id}</option>)}
            </select>
          </label>
        </div>
        <p className="arch-lab-selected" data-testid="lab-selected" aria-live="polite">
          <b>Selected · 已选：</b>
          {selected ? `${selected.label.replace(/\n/g, ' ')} — ${selected.detail}` : selectedObject ? `${selectedObject.id} — ${selectedObject.elements} stored elements` : '点图里的任意方块，或用 Inspect 下拉框。'}
        </p>
        {view === '2d' && <Legend id={id} focus={focus} onFocus={setHead} />}
      </div>

      <StepExplainer id={id} trace={trace} graph={graph} focus={focus} />
      <DeepDive trace={trace} graph={graph} selection={selection} head={focus ?? 0} inspectorOpen={inspectorOpen} onInspectorToggle={setInspectorOpen} onSelectHead={selectHead} />
    </article>
  )
}

export default memo(LabPanel)
