import type { MechanismId } from '../../../../data/architectureTypes'
import { ATTENTION_THEORY } from '../../../../data/attentionTheory'
import { formulaClauses, type FormulaRole } from '../../../../lib/attention/formulaFocus'

interface Props {
  id: MechanismId
  stage: number
  /** Structure-only mechanism: the strip shows relations, so the caption names no Q / score / weight roles. */
  structural?: boolean
}

const ROLE_NAMES: Record<FormulaRole, string> = { q: 'Q', k: 'K', v: 'V', weight: 'score / weights', output: 'output', mask: 'mask' }

/**
 * The mechanism's own equations (the audited text in attentionTheory.ts, unchanged), written as a strip in the
 * Guide's style: the clauses this stage computes are lit in their role colour, the rest are dimmed.
 * Which clause belongs to which stage is data (formulaFocus.ts) pinned to the equation text by a test.
 */
export default function LabFormula({ id, stage, structural = false }: Props) {
  const lines = formulaClauses(id)
  const lit = lines.flat().filter(clause => clause.stages.includes(stage))
  return (
    <div className="arch-lab-formula" data-testid="lab-formula" data-lit={lit.length}>
      <div className="arch-lab-formula-lines" role="math" aria-label={ATTENTION_THEORY[id].equation.replace(/\n/g, '; ')}>
        {lines.map((line, index) => (
          <div key={index} className="arch-lab-formula-line" aria-hidden="true">
            {line.map((clause, position) => (
              <span key={position} className="arch-lab-clause" data-lit={clause.stages.includes(stage) ? 'true' : 'false'} data-role={clause.role}>
                {clause.text}
              </span>
            ))}
          </div>
        ))}
      </div>
      <p className="arch-lab-formula-caption" data-testid="lab-formula-lit">
        {structural ? (
          <>
            <b>This step · 这一步：</b>亮起的是这一步涉及的结构关系；这里只有关系，没有可计算的式子。
          </>
        ) : lit.length ? (
          <>
            <b>This step · 这一步：</b>
            {[...new Set(lit.map(clause => ROLE_NAMES[clause.role]))].join(' · ')}
            <span> — 亮起的是这一步在算的式子，其余是这个机制的完整公式。</span>
          </>
        ) : (
          <>
            <b>This step · 这一步：</b>这一步没有对应的新式子；上面是这个机制的完整公式。
          </>
        )}
      </p>
    </div>
  )
}
