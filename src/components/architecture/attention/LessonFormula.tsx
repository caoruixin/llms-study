import type { FormulaPart } from '../../../lib/attention/lessonSteps'

// The same idea as src/components/kda/Formula.tsx — a formula written as a list of nodes, each with a colour role,
// where the terms the current step is about stay lit and the rest are dimmed — generalised to "parts" so one node
// can belong to several steps. No math library: the attention formula needs only sub/superscripts.

/** Colour roles shared by every figure of the lesson and by this strip. */
export type LessonRole = 'q' | 'k' | 'v' | 'weight' | 'output' | 'mask'

export const ROLE_LEGEND: readonly { role: LessonRole; label: string; chinese: string }[] = [
  { role: 'q', label: 'Q', chinese: '找什么' },
  { role: 'k', label: 'K', chinese: '凭什么被找到' },
  { role: 'v', label: 'V', chinese: '带着什么内容' },
  { role: 'weight', label: 'score / weight', chinese: '分数与权重' },
  { role: 'output', label: 'output', chinese: '输出' },
  { role: 'mask', label: 'masked', chinese: '被挡住' },
]

interface FormulaNode {
  text: string
  sup?: string
  sub?: string
  role?: LessonRole
  /** The steps' formula parts this node lights up for. A node with no parts is plain punctuation. */
  parts?: readonly FormulaPart[]
  /** Upright text (function names, words); symbols are italic. */
  upright?: boolean
}

const ATTENTION_LINE: readonly FormulaNode[] = [
  { text: 'Attention', upright: true, parts: ['inputs'] },
  { text: '(', upright: true, parts: ['inputs'] },
  { text: 'Q', role: 'q', parts: ['inputs'] },
  { text: ',', upright: true, parts: ['inputs'] },
  { text: 'K', role: 'k', parts: ['inputs'] },
  { text: ',', upright: true, parts: ['inputs'] },
  { text: 'V', role: 'v', parts: ['inputs'] },
  { text: ')', upright: true, parts: ['inputs'] },
  { text: '=', upright: true },
  { text: 'softmax', role: 'weight', upright: true, parts: ['softmax'] },
  { text: '(', upright: true, parts: ['softmax'] },
  { text: 'Q', role: 'q', parts: ['q'] },
  { text: 'K', sup: 'T', role: 'k', parts: ['k'] },
  { text: '/', upright: true, parts: ['scale'] },
  { text: '√d', role: 'weight', parts: ['scale'] },
  { text: '+', upright: true, parts: ['mask'] },
  { text: 'mask', role: 'mask', upright: true, parts: ['mask'] },
  { text: ')', upright: true, parts: ['softmax'] },
  { text: '·', upright: true, parts: ['sum'] },
  { text: 'V', role: 'v', parts: ['v', 'sum'] },
]

const MULTIHEAD_LINE: readonly FormulaNode[] = [
  { text: 'MultiHead', role: 'output', upright: true, parts: ['multihead'] },
  { text: '=', upright: true, parts: ['multihead'] },
  { text: 'W', sup: 'O', role: 'output', parts: ['multihead'] },
  { text: '·', upright: true, parts: ['multihead'] },
  { text: 'Concat', upright: true, parts: ['multihead'] },
  { text: '(', upright: true, parts: ['multihead'] },
  { text: 'head', sub: '0', upright: true, parts: ['multihead'] },
  { text: ',', upright: true, parts: ['multihead'] },
  { text: '…', upright: true, parts: ['multihead'] },
  { text: ',', upright: true, parts: ['multihead'] },
  { text: 'head', sub: '3', upright: true, parts: ['multihead'] },
  { text: ')', upright: true, parts: ['multihead'] },
]

const SPOKEN_ATTENTION = 'Attention of Q, K and V equals softmax of Q times K transposed, divided by the square root of d, plus the mask; then times V.'
const SPOKEN_MULTIHEAD = 'Multi-head output equals W O times the concatenation of head 0 to head 3; each head is one Attention with its own projections.'

function Line({ nodes, focus, spoken, testId }: { nodes: readonly FormulaNode[]; focus: readonly FormulaPart[]; spoken: string; testId: string }) {
  return (
    <div className="arch-attn-formula-line" role="math" aria-label={spoken} data-testid={testId}>
      {nodes.map((node, index) => {
        const lit = node.parts?.some(part => focus.includes(part)) ?? false
        return (
          <span
            key={index}
            aria-hidden="true"
            className={node.upright ? 'arch-attn-sym is-upright' : 'arch-attn-sym'}
            data-role={node.role}
            data-lit={lit ? 'true' : 'false'}
          >
            {node.text}
            {node.sup && <sup>{node.sup}</sup>}
            {node.sub && <sub>{node.sub}</sub>}
          </span>
        )
      })}
    </div>
  )
}

/** The names of the lit terms, in formula order, for the caption under the strip. */
export function litTerms(focus: readonly FormulaPart[]): string[] {
  const names: string[] = []
  for (const node of [...ATTENTION_LINE, ...MULTIHEAD_LINE]) {
    if (!node.role || !node.parts?.some(part => focus.includes(part))) continue
    const name = node.sup ? `${node.text}${node.sup === 'T' ? 'ᵀ' : 'ᴼ'}` : node.text
    if (!names.includes(name)) names.push(name)
  }
  return names
}

interface Props {
  /** The formula parts of the current step. */
  focus: readonly FormulaPart[]
  /** Shown instead of the list of lit terms when a step lights nothing (it is about something outside the formula). */
  emptyNote?: string
}

/** The whole attention formula, with this step's terms lit and the rest dimmed. */
export default function LessonFormula({ focus, emptyNote }: Props) {
  const lit = litTerms(focus)
  return (
    <div className="arch-attn-formula-strip" data-testid="attn-formula-strip" data-focus={focus.join(' ')}>
      <Line nodes={ATTENTION_LINE} focus={focus} spoken={SPOKEN_ATTENTION} testId="attn-formula-attention" />
      <Line nodes={MULTIHEAD_LINE} focus={focus} spoken={SPOKEN_MULTIHEAD} testId="attn-formula-multihead" />
      <p className="arch-attn-formula-caption" data-testid="attn-formula-lit">
        <b>This step · 这一步：</b>
        {lit.length ? lit.join(' · ') : emptyNote ?? '—'}
      </p>
    </div>
  )
}

export function RoleLegend() {
  return (
    <ul className="arch-attn-legend" aria-label="Colour roles" data-testid="attn-legend">
      {ROLE_LEGEND.map(item => (
        <li key={item.role}>
          <i className="arch-attn-swatch" data-role={item.role} aria-hidden="true" />
          <b>{item.label}</b> {item.chinese}
        </li>
      ))}
    </ul>
  )
}
