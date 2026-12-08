import { useEffect, useRef, useSyncExternalStore } from 'react'
import { stageNames } from '../../../../lib/attention/captions'
import { LAST_FRAME, PHASES, PROMPT_TOKENS, TOKENS } from '../../../../lib/attention/engine'
import { LAB_SHORTCUT_KEYS } from '../../../../lib/attention/shortcuts'
import { SPEEDS, type LabPlayback, type ProgressStore } from './useLabPlayback'

function PhaseProgress({ store, active }: { store: ProgressStore; active: boolean }) {
  const value = useSyncExternalStore(store.subscribe, store.get, () => 0)
  return (
    <div className="arch-lab-progress" aria-hidden="true" data-testid="lab-progress" data-active={active || undefined}>
      <span style={{ width: `${value * 100}%` }} />
    </div>
  )
}

interface Props {
  lab: LabPlayback
  helpOpen: boolean
  onHelp: (open: boolean) => void
}

/**
 * Step-paced by default: "Step ▸" moves one stage and stops. Auto is an explicit toggle. Every shortcut is listed
 * in the visible hint row.
 */
export default function PlaybackBar({ lab, helpOpen, onHelp }: Props) {
  const { frame, t, stage } = lab
  const names = [...new Set(lab.ids.map(id => stageNames(id)[stage]))].join(' / ')
  const helpButton = useRef<HTMLButtonElement>(null)
  const helpPanel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!helpOpen) return
    helpPanel.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      onHelp(false)
      helpButton.current?.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [helpOpen, onHelp])
  return (
    <div className="arch-box arch-lab-playback" data-testid="lab-playback" data-auto={lab.auto || undefined}>
      <div className="arch-lab-controls" role="group" aria-label="Playback">
        <button type="button" className="arch-lab-button" aria-label="Previous token" disabled={t === 0} onClick={() => lab.stepToken(-1)}>⏮ <span>Token</span></button>
        <button type="button" className="arch-lab-button" aria-label="Previous step" disabled={!lab.canPrev} onClick={() => lab.step(-1)}>◂ <span>Prev</span></button>
        <button type="button" className="arch-lab-button is-primary" aria-label="Next step" data-testid="lab-step-button" disabled={!lab.canNext} onClick={() => lab.step(1)}>Step ▸</button>
        <button type="button" className="arch-lab-button" aria-label="Next token" disabled={t === TOKENS.length - 1} onClick={() => lab.stepToken(1)}><span>Token</span> ⏭</button>
        <output className="arch-lab-readout" data-testid="lab-readout" aria-live="polite">
          <b>t{t + 1} 「{TOKENS[t]}」</b> · {names} · <span data-testid="trace-position">{frame + 1} / {LAST_FRAME + 1}</span>
        </output>
        <button type="button" className="arch-lab-button arch-lab-auto" aria-pressed={lab.auto} aria-label={lab.auto ? 'Pause auto play' : 'Start auto play'} data-testid="lab-auto" onClick={lab.toggleAuto}>
          {lab.auto ? 'Ⅱ Pause' : '▶ Auto'} <span>· 自动播放</span>
        </button>
        <label className="arch-lab-speed">
          Speed
          <select aria-label="Playback speed" value={lab.speed} onChange={event => lab.setSpeed(Number(event.target.value))}>
            {SPEEDS.map(value => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
      </div>
      <label className="arch-lab-slider">
        <span>Step · 第几步</span>
        <input aria-label="Trace position" type="range" min="0" max={LAST_FRAME} value={frame} onChange={event => lab.seek(Number(event.target.value))} />
      </label>
      <PhaseProgress store={lab.progress} active={lab.auto && !lab.reducedMotion} />
      <div className="arch-lab-phase-row">
        <div role="group" aria-label="Prefill or decode">
          <button type="button" aria-pressed={t < PROMPT_TOKENS} onClick={() => lab.seek(0)}>Prefill · t1–t{PROMPT_TOKENS}</button>
          <button type="button" aria-pressed={t >= PROMPT_TOKENS} onClick={() => lab.seek(PROMPT_TOKENS * PHASES)}>Decode · t{PROMPT_TOKENS + 1}–t{TOKENS.length}</button>
        </div>
        <p className="arch-lab-hints" data-testid="lab-hints">
          {LAB_SHORTCUT_KEYS.map(item => (
            <span key={item.label}>
              {item.keys.map((key, index) => (key === '…' ? <i key={index}>…</i> : <kbd key={index}>{key}</kbd>))} {item.label}
            </span>
          ))}
          <button ref={helpButton} type="button" className="arch-lab-help-button" aria-expanded={helpOpen} aria-controls="arch-lab-help" data-testid="lab-help-button" onClick={() => onHelp(!helpOpen)}>
            Shortcuts <span>· 快捷键说明</span>
          </button>
        </p>
      </div>
      {helpOpen && (
        <div id="arch-lab-help" ref={helpPanel} className="arch-lab-help" role="dialog" aria-label="Keyboard shortcuts" tabIndex={-1} data-testid="lab-help">
          <div className="arch-lab-help-head">
            <strong>Keyboard shortcuts · 快捷键</strong>
            <button type="button" className="arch-lab-button" aria-label="Close shortcuts" onClick={() => { onHelp(false); helpButton.current?.focus({ preventScroll: true }) }}>Close · 关闭</button>
          </div>
          <dl>
            {LAB_SHORTCUT_KEYS.map(item => (
              <div key={item.label}>
                <dt>{item.keys.map((key, index) => (key === '…' ? <i key={index}>…</i> : <kbd key={index}>{key}</kbd>))}</dt>
                <dd><b>{item.label}</b> · {item.chinese}</dd>
              </div>
            ))}
          </dl>
          <p>在输入框、下拉框、滑块和页面标签栏里，按键归那个控件自己用；Step 会跳过对当前机制为空的阶段。</p>
        </div>
      )}
      <p className="arch-lab-disclaimer">Teaching fixture · 教学用的小数值（4 个 Head、4 维、8 个 token），不是真实模型的权重或速度。{lab.auto && lab.reducedMotion && ' 已开启「减弱动态效果」：自动播放时每个阶段直接切换，没有过渡动画。'}</p>
    </div>
  )
}
