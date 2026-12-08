// Rows of the comparison sheet: parameters, the eight axes, licence. Pure.
import { parameterLabel } from '../../data/architectureModels'
import { ARCHITECTURE_AXES, type ArchitectureModel, type AxisId, type TermId } from '../../data/architectureTypes'
import { parameterFacts } from './parameterFacts'
import { formatReleased } from './releaseDate'

export interface CompareCell {
  modelId: string
  /** Headline of the cell (axis label, parameter one-liner, licence). */
  text: string
  detail?: string
  terms: TermId[]
  classified: TermId[]
  disclosed: boolean
  /** True when this cell's content is not what most of the row says (every cell, when all of them differ). */
  differs: boolean
}

export interface CompareRow {
  id: AxisId | 'parameters' | 'context' | 'released' | 'license'
  label: string
  sub: string
  axis?: AxisId
  cells: CompareCell[]
  /** True when the models do not all say the same thing on this row. */
  differs: boolean
}

type Draft = Omit<CompareCell, 'differs'> & { signature: string }

function finish(id: CompareRow['id'], label: string, sub: string, drafts: Draft[], axis?: AxisId): CompareRow {
  const counts = new Map<string, number>()
  for (const d of drafts) counts.set(d.signature, (counts.get(d.signature) ?? 0) + 1)
  const differs = counts.size > 1
  const majority = Math.max(...counts.values())
  // With a clear majority only the odd cells are marked; when no two cells agree, all of them are.
  const cells = drafts.map(({ signature, ...cell }) => ({ ...cell, differs: differs && (majority === 1 || counts.get(signature)! < majority) }))
  return { id, label, sub, axis, cells, differs }
}

export function compareRows(models: readonly ArchitectureModel[]): CompareRow[] {
  const plain = (m: ArchitectureModel, text: string, detail?: string): Draft => ({ modelId: m.id, text, detail, terms: [], classified: [], disclosed: true, signature: text })
  const rows: CompareRow[] = [
    finish('released', 'Released', '发布时间', models.map(m => plain(m, formatReleased(m.released), m.vendor))),
    finish('parameters', 'Parameters', '参数口径', models.map(m => {
      const facts = parameterFacts(m)
      const extras = facts.cells.filter(c => c.key === 'lookup' || c.key === 'predictionHead').map(c => `${c.label} ${c.display}`).join(' · ')
      return plain(m, parameterLabel(m), extras || undefined)
    })),
    finish('context', 'Context', '上下文窗口', models.map(m => plain(m, m.context))),
  ]
  for (const axis of ARCHITECTURE_AXES) {
    rows.push(finish(axis.id, axis.english, axis.chinese, models.map(m => {
      const c = m.changes.find(change => change.axis === axis.id)!
      return {
        modelId: m.id,
        text: c.disclosed ? c.label : 'Not disclosed',
        detail: c.disclosed ? c.explanation : undefined,
        terms: c.disclosed ? c.terms : [],
        classified: c.classified ?? [],
        disclosed: c.disclosed,
        signature: c.disclosed ? `${[...c.terms].sort().join(',')}|${c.label}` : 'undisclosed',
      }
    }), axis.id))
  }
  rows.push(finish('license', 'License', '权重许可证', models.map(m => plain(m, m.license, `Verified ${m.verifiedOn}`))))
  return rows
}
