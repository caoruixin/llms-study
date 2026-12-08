import { TERMS } from '../../../../data/architectureTerms'
import type { MechanismId } from '../../../../data/architectureTypes'
import { MECHANISM_GROUPS } from '../../../../data/attentionCaptions'
import type { LabPlayback, LabView } from './useLabPlayback'

/** Where "Start with plain attention" lands: MHA at t8 · Score, the frame the Guide's own Lab link opens. */
export const START_MECHANISM: MechanismId = 'mha'
export const START_FRAME = 45

const VIEWS: readonly { id: LabView; label: string; chinese: string }[] = [
  { id: '2d', label: '2D diagram', chinese: '2D 图解' },
  { id: '3d', label: '3D scene', chinese: '3D 场景' },
]

function MechanismOptions({ exclude }: { exclude?: MechanismId }) {
  return (
    <>
      {MECHANISM_GROUPS.map(group => {
        const members = group.members.filter(member => member !== exclude)
        if (!members.length) return null
        return (
          <optgroup key={group.id} label={`${group.label} · ${group.chinese}`}>
            {members.map(member => <option key={member} value={member}>{TERMS[member].short} · {TERMS[member].chinese}</option>)}
          </optgroup>
        )
      })}
    </>
  )
}

/** Which mechanism(s) to show and with which renderer. Mechanisms are listed simplest first, grouped by the problem they solve. */
export default function LabToolbar({ lab }: { lab: LabPlayback }) {
  return (
    <div className="arch-box arch-lab-toolbar" data-testid="lab-toolbar">
      <div className="arch-lab-selectors">
        <label>
          Mechanism · 看哪种注意力
          <select aria-label="Primary mechanism" value={lab.id} onChange={event => lab.setMechanism(event.target.value as MechanismId)}>
            <MechanismOptions />
          </select>
        </label>
        <label>
          Compare with · 并排对比
          <select aria-label="Compare mechanism" value={lab.compare ?? ''} onChange={event => lab.setCompare(event.target.value as MechanismId | '')}>
            <option value="">Single mechanism · 只看一种</option>
            <MechanismOptions exclude={lab.id} />
          </select>
        </label>
        <div className="arch-lab-view" role="group" aria-label="Diagram renderer" data-testid="lab-view">
          {VIEWS.map(view => (
            <button key={view.id} type="button" data-view={view.id} aria-pressed={lab.view === view.id} disabled={view.id === '3d' && lab.webglFailed} onClick={() => lab.setView(view.id)}>
              {view.label} <span>· {view.chinese}</span>
            </button>
          ))}
        </div>
        {lab.view === '3d' && <button type="button" className="arch-lab-button" onClick={lab.resetCamera}>Reset camera</button>}
      </div>
      {lab.webglFailed && <p className="arch-lab-notice" role="status" data-testid="lab-webgl-notice">3D unavailable (WebGL) · 这台设备现在用不了 WebGL，已改用 2D 图解，内容完全相同。</p>}
      {lab.id !== START_MECHANISM && (
        <p className="arch-lab-start">
          <button type="button" className="arch-lab-button" data-testid="lab-start-mha" onClick={() => lab.open(START_MECHANISM, START_FRAME)}>
            Start with plain attention (MHA) <span>· 先看最基础的多头注意力</span>
          </button>
          <span>列表从最简单的机制排到最复杂的；其它机制都可以看成在 MHA 上改了一处。</span>
        </p>
      )}
    </div>
  )
}
