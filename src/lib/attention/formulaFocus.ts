// Which clause of a mechanism's equation each Lab stage computes. Pure.
//
// The equation TEXT is the audited `ATTENTION_THEORY[id].equation` and is not restated here: this module only
// says, for each line and each `; `-separated clause of that text, which stages light it and in which colour role.
// formulaFocus.test.ts pins the shape of every entry to the text, so editing an equation without updating its
// entry fails a test instead of silently mis-highlighting.
import type { MechanismId } from '../../data/architectureTypes'
import { ATTENTION_THEORY } from '../../data/attentionTheory'

/** The Guide's colour roles (LessonFormula.tsx). */
export type FormulaRole = 'q' | 'k' | 'v' | 'weight' | 'output' | 'mask'
export interface ClauseFocus { stages: readonly number[]; role: FormulaRole }
export interface FormulaClause extends ClauseFocus { text: string }

const at = (role: FormulaRole, ...stages: number[]): ClauseFocus => ({ role, stages })

const STANDARD: ClauseFocus[][] = [
  [at('q', 0), at('k', 0, 1), at('v', 0, 1)],
  [at('weight', 3)],
  [at('v', 4)],
  [at('output', 5)],
]
const RECURRENT: ClauseFocus[][] = [
  [at('mask', 2), at('weight', 3)],
  [at('weight', 3), at('v', 4)],
  [at('v', 4), at('q', 5)],
  [at('output', 5)],
]

/** One entry per line of the equation; one focus per `; `-separated clause of that line. */
export const FORMULA_FOCUS: Record<MechanismId, ClauseFocus[][]> = {
  mha: STANDARD,
  mqa: STANDARD,
  gqa: STANDARD,
  swa: STANDARD,
  mla: [
    [at('k', 0, 1), at('k', 0, 1)],
    [at('weight', 3)],
    [at('weight', 3)],
    [at('v', 4), at('output', 5)],
  ],
  dsa: [[at('weight', 2)], [at('mask', 2)], [at('output', 3, 4)]],
  qsa: [[at('k', 0, 1)], [at('k', 1)], [at('weight', 2)], [at('mask', 2)], [at('output', 3, 4)]],
  msa: [[at('weight', 2)], [at('weight', 2)], [at('mask', 2)], [at('output', 3, 4)]],
  csa: [[at('k', 1)], [at('k', 1)], [at('mask', 2)], [at('weight', 3)], [at('v', 4)], [at('output', 5)]],
  hca: [[at('k', 1)], [at('mask', 3)], [at('weight', 3)], [at('v', 4)], [at('output', 5)]],
  gdn: RECURRENT,
  kda: RECURRENT,
  // Structure only: the roles are just colours for "stored" / "selected" / "result"; none of them is a score.
  csa2: [[at('k', 1)], [at('k', 1, 2)], [at('mask', 2)], [at('mask', 2)], [at('output', 0, 3, 4, 5)]],
}

/** The clauses of a line: split on "; " (a `//` comment stays attached to the clause before it). */
export function splitClauses(line: string): string[] {
  return line.split('; ')
}

/** The mechanism's equation as lines of clauses, each with its stages and colour role. */
export function formulaClauses(id: MechanismId): FormulaClause[][] {
  const focus = FORMULA_FOCUS[id]
  return ATTENTION_THEORY[id].equation.split('\n').map((line, index) =>
    splitClauses(line).map((text, position) => ({ text, ...(focus[index]?.[position] ?? { stages: [], role: 'output' as const }) })),
  )
}

/** Stages for which no clause of the mechanism's equation lights up. */
export function unlitStages(id: MechanismId): number[] {
  const lit = new Set(FORMULA_FOCUS[id].flat().flatMap(clause => clause.stages))
  return [0, 1, 2, 3, 4, 5].filter(stage => !lit.has(stage))
}
