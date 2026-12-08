import type { MechanismId } from '../../../../data/architectureTypes'
import { isCompressed, isRecurrent } from '../../../../lib/attention/engine'
import { HEAD_HUES, STORAGE_LABELS, type StorageKind } from './labColors'

interface Props {
  id: MechanismId
  focus: number | null
  onFocus: (head: number | null) => void
}

const STORES: Record<MechanismId, readonly StorageKind[]> = {
  mha: ['kv'], mqa: ['kv'], gqa: ['kv'], mla: ['kv'], swa: ['window'],
  dsa: ['kv', 'index'], qsa: ['kv', 'index'], msa: ['kv', 'index'],
  csa: ['kv', 'window', 'index', 'compressor'], hca: ['kv', 'window', 'compressor'],
  gdn: ['state'], kda: ['state'], csa2: ['window'],
}
const SPARSE: readonly MechanismId[] = ['dsa', 'qsa', 'msa', 'csa', 'hca']
const WINDOWED: readonly MechanismId[] = ['swa', 'csa', 'hca']

/**
 * What the diagram's visual channels mean. Only the entries that apply to the mechanism are listed.
 * The head chips double as the head focus control.
 */
export default function Legend({ id, focus, onFocus }: Props) {
  const structural = id === 'csa2', recurrent = isRecurrent(id), attention = !structural && !recurrent
  return (
    <div className="arch-lab-legend" data-testid="lab-legend">
      {!structural && (
        <div className="arch-lab-legend-heads" role="group" aria-label="Focus a Query Head">
          <span>Colour = Query Head · 颜色 = 哪个 Head</span>
          <div>
            <button type="button" className="arch-lab-head-chip" aria-pressed={focus === null} onClick={() => onFocus(null)}>All · 全部</button>
            {HEAD_HUES.map((hue, head) => (
              <button key={head} type="button" className="arch-lab-head-chip" data-head={head} aria-pressed={focus === head} style={{ '--hue': hue } as React.CSSProperties} onClick={() => onFocus(focus === head ? null : head)}>
                <i aria-hidden="true" />H{head}
              </button>
            ))}
          </div>
        </div>
      )}
      <ul>
        {attention && <li><i className="arch-lab-key is-row" aria-hidden="true" /><span><b>Cache row = KV group</b> · 一行就是一组 K/V，行首写着哪些 Head 共用它（H0·H1 share · 共享）。组靠位置区分，不靠颜色。</span></li>}
        {!structural && STORES[id].map(kind => (
          <li key={kind}><i className={`arch-lab-key arch-lab-pat arch-lab-pat-${kind}`} aria-hidden="true" /><span><b>{STORAGE_LABELS[kind].label}</b> · {STORAGE_LABELS[kind].chinese}（填充图案 = 存储类型）</span></li>
        ))}
        {attention && <li><i className="arch-lab-key is-weight" aria-hidden="true" /><span><b>Thickness and bar = weight</b>, relative to the largest in the row · 相对本行最大值；格里的数字是真实权重。{isCompressed(id) && '这两种机制还有一份 Sink 权重，不画在图里。'}</span></li>}
        {attention && <li><i className="arch-lab-key is-dashed" aria-hidden="true" /><span><b>Dashed = scoring K, solid = reading V</b> · 虚线是打分，实线是读取内容。</span></li>}
        <li><i className="arch-lab-key is-pending" aria-hidden="true" /><span>{structural ? <><b>Muted outline = not reached yet</b> · 灰框表示这个阶段还没轮到它。</> : <><b>Muted outline = not computed yet</b> · 灰框表示这个阶段还没算到。</>}</span></li>
        {attention && <li><i className="arch-lab-key is-hatch" aria-hidden="true" /><span><b>Hatched = not yet seen</b> · 未到达 (mask = −∞)：还没出现的 token。</span></li>}
        {WINDOWED.includes(id) && <li><i className="arch-lab-key is-ghost" aria-hidden="true" /><span><b>Dashed, struck-through box = evicted</b> · 已滑出窗口，缓存里没有了。</span></li>}
        {SPARSE.includes(id) && <li><i className="arch-lab-key is-mark" aria-hidden="true">✓ ×</i><span><b>✓ selected · × skipped</b> · 选中才会被读；× 仍在缓存里，只是这一步不读。</span></li>}
        {recurrent && <li><i className="arch-lab-key is-loop" aria-hidden="true">↑</i><span><b>The one upward line = write-back</b> · 唯一向上的线：把 ΔS 写回状态。State 格子红色为正、青色为负，越深数值越大。</span></li>}
        {structural && <li><i className="arch-lab-key is-row" aria-hidden="true" /><span><b>Row = decoder layer, top row = shared memory</b> · 每行一层；最上面一排只存一份，各层引用它。Structure only：图里没有任何数值。</span></li>}
      </ul>
    </div>
  )
}
