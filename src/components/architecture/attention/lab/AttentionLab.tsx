import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { TOKENS } from '../../../../lib/attention/engine'
import { resolveShortcut } from '../../../../lib/attention/shortcuts'
import GrowthChart from './GrowthChart'
import LabPanel from './LabPanel'
import LabToolbar from './LabToolbar'
import PlaybackBar from './PlaybackBar'
import { useLabPlayback } from './useLabPlayback'
import '../../architecture.css'
import './lab.css'

/**
 * The Attention Lab: the same computation the Guide walks through, for 13 mechanisms, with their caches and memory.
 * Composition only — state lives in useLabPlayback, the picture in SceneDiagram2D (default) or TraceScene (`view=3d`).
 */
export default function AttentionLab() {
  const lab = useLabPlayback()
  const [helpOpen, setHelpOpen] = useState(false)

  // Tab-wide shortcuts, one listener, decided by the same pure resolver the Guide uses (shortcuts.ts).
  const latest = useRef(lab)
  latest.current = lab
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const now = latest.current
      const action = resolveShortcut(
        { key: event.key, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, defaultPrevented: event.defaultPrevented, isComposing: event.isComposing, target: event.target instanceof Element ? event.target : null },
        { mode: 'lab', active: true, canPrev: now.canPrev, canNext: now.canNext, canPrevToken: now.t > 0, canNextToken: now.t < TOKENS.length - 1 },
      )
      if (!action) return
      event.preventDefault()
      if (action === 'prev') now.step(-1)
      else if (action === 'next') now.step(1)
      else if (action === 'prev-token') now.stepToken(-1)
      else if (action === 'next-token') now.stepToken(1)
      else if (action === 'toggle-auto') now.toggleAuto()
      else if (action === 'help') setHelpOpen(open => !open)
      else now.goToStage(Number(action.slice('stage-'.length)) - 1)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const { setFocus, seek, reportWebglFailure } = lab
  const onFocus = useCallback((panel: number, head: number | null) => setFocus(panel, head), [setFocus])

  return (
    <section className="architecture-lab arch-lab-root" aria-label="Attention laboratory" data-testid="attn-lab" data-view={lab.view} data-frame={lab.frame} data-auto={lab.auto || undefined}>
      <header className="arch-lab-hero">
        <div>
          <span className="arch-lab-eyebrow">ATTENTION LAB · 13 MECHANISMS · TRACE V2</span>
          <h2>同一句话，换一种注意力：看它存了什么、读了什么。</h2>
          <p>Guide 里你看过一个 Head 怎么算。这里把同一套计算放进 13 种注意力机制：一步一步看每种机制往缓存里存什么、每个 Head 读了哪些 token、输出怎么合成，以及内存怎么随上下文增长。</p>
        </div>
        <Link className="arch-lab-deep-link" to="/kda">KDA derivation <span>深入 Delta Rule →</span></Link>
      </header>
      <LabToolbar lab={lab} />
      <PlaybackBar lab={lab} helpOpen={helpOpen} onHelp={setHelpOpen} />
      <div className={`arch-lab-panels${lab.compare ? ' is-comparing' : ''}`}>
        {lab.ids.map((mechanism, index) => (
          <LabPanel key={index} panel={index} id={mechanism} frame={lab.frame} focus={lab.focusOf(index)} view={lab.view} animate={!lab.reducedMotion} cameraReset={lab.cameraReset} progress={lab.progress} onFocus={onFocus} onFrame={seek} onUnavailable={reportWebglFailure} />
        ))}
      </div>
      <GrowthChart ids={lab.ids} intro="上面看的是 8 个 token 的一小段。把上下文拉长到几千、几万个 token，每种机制要为一个请求存多少状态？缓存类机制随长度增长，状态类机制保持不变。" />
    </section>
  )
}
