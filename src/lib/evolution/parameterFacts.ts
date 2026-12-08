// Parameter accounting for the dossier: only the cells a source states, never a derived number. Pure.
import type { ArchitectureModel } from '../../data/architectureTypes'

export type ParameterKey = 'total' | 'active' | 'prefillActive' | 'decodeActive' | 'lookup' | 'predictionHead'

export interface ParameterCell {
  key: ParameterKey
  /** English label. */
  label: string
  valueB: number
  display: string
  /** One-line Chinese explanation of what this accounting means. */
  explain: string
}

export interface ParameterRatio {
  key: ParameterKey
  label: string
  partB: number
  totalB: number
  /** part / total, 0–1. */
  ratio: number
  display: string
}

export interface ParameterFacts {
  cells: ParameterCell[]
  /** Active / total bars — only where both numbers are disclosed for the same model. */
  ratios: ParameterRatio[]
  dense: boolean
  note?: string
  variants: string[]
}

/** "671B", "1.6T", "6.5B" — billions, switching to trillions from 1000B. */
export function formatParamsB(valueB: number): string {
  return valueB >= 1000 ? `${Number((valueB / 1000).toFixed(3))}T` : `${valueB}B`
}

const percent = (ratio: number) => `${ratio >= 0.1 ? Math.round(ratio * 100) : Number((ratio * 100).toFixed(1))}%`

const EXPLAIN: Record<ParameterKey, string> = {
  total: '主干的全部权重：决定要存多少、要多大的显存或内存。',
  active: '每个 token 实际参与计算的参数：决定每个 token 的计算量。',
  prefillActive: '读入提示词（Prefill）阶段每个 token 激活的参数。',
  decodeActive: '逐个生成 token（Decode）阶段每个 token 激活的参数。',
  lookup: '按 token 查表得到的参数（N-gram / Engram）：是模型权重，不随请求增长，可以放在主机内存。',
  predictionHead: '额外的多 token 预测头：用来起草后续 token，不属于主干。',
}
const LABEL: Record<ParameterKey, string> = {
  total: 'Total',
  active: 'Active per token',
  prefillActive: 'Prefill active',
  decodeActive: 'Decode active',
  lookup: 'Lookup memory',
  predictionHead: 'Prediction head',
}

export function parameterFacts(model: ArchitectureModel): ParameterFacts {
  const p = model.parameters
  const values: [ParameterKey, number | null | undefined][] = [
    ['total', p.backboneB],
    ['active', p.activeB],
    ['prefillActive', p.prefillActiveB],
    ['decodeActive', p.decodeActiveB],
    ['lookup', p.lookupB],
    ['predictionHead', p.predictionHeadB],
  ]
  const dense = typeof p.backboneB === 'number' && p.backboneB === p.activeB
  const cells: ParameterCell[] = values.flatMap(([key, valueB]) =>
    typeof valueB === 'number'
      ? [{ key, label: LABEL[key], valueB, display: formatParamsB(valueB), explain: key === 'active' && dense ? 'Dense 模型：全部参数都参与每个 token 的计算。' : EXPLAIN[key] }]
      : [],
  )
  const total = p.backboneB
  const ratios: ParameterRatio[] = typeof total === 'number' && total > 0
    ? (['active', 'prefillActive', 'decodeActive'] as const).flatMap(key => {
        const part = cells.find(c => c.key === key)?.valueB
        if (part === undefined) return []
        const ratio = part / total
        return [{ key, label: LABEL[key], partB: part, totalB: total, ratio, display: `${formatParamsB(part)} of ${formatParamsB(total)} · ${percent(ratio)}` }]
      })
    : []
  return { cells, ratios, dense, note: p.note, variants: model.variants ?? [] }
}
