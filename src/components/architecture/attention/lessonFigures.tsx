import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { LESSON_CLOSING, LESSON_GUESS, LESSON_STEP_COPY, LESSON_TOKEN_NOTES, type LessonText } from '../../../data/attentionLesson'
import { argmax, dotTerms, formatNumber, formatOperand, formatTrimmed, formatVector, projectTerms, type Lesson, type LessonHead } from '../../../lib/attention/lesson'
import type { MechanismId } from '../../../data/architectureTypes'
import { LESSON_STEP_IDS, type LessonState, type LessonStepId, type LessonStepModel } from '../../../lib/attention/lessonSteps'
import { Concept } from '../Term'
import type { LessonRole } from './LessonFormula'

// The seven figures of chapter 1. Each one is built from the lesson's numbers (never from copy), and each ends
// with its "Try it" block. Layout: a table whose columns are the six tokens, so every step lines up the same way
// and every number is real text. The header tokens are buttons in every step: click one to make it the query.
// The shared pieces (table, token header, cells, Try it) are exported for chapters 2 and 3 (lessonFigures2 / 3).

export interface FigureProps {
  lesson: Lesson
  /** 0-based position of the query token. */
  t: number
  onQuery: (t: number) => void
}

/** The three lazily loaded parts of a step of chapters 2 and 3; the frame (GuidedLesson) places them. */
export type ChapterPart = 'explain' | 'formula' | 'figure'
export interface ChapterPartProps {
  part: ChapterPart
  lesson: Lesson
  state: LessonState
  step: LessonStepModel
  onQuery: (t: number) => void
  /** Sets the step's own number (`n`): prompt length, window size, top-k. */
  onNumber: (n: number) => void
  /** Selects a mechanism inside a family step (`m`). */
  onMechanism: (id: MechanismId) => void
  /** The `from` of the URL (a catalog model id the reader came from), or null. */
  from: string | null
  /** The `back` of the URL (the evolution tab's state to return to), or null. Passed along by links inside the lesson. */
  back: string | null
}

export type CellRole = LessonRole | 'x'
export const quote = (token: string) => `「${token}」`

/** Lesson copy with its marked concepts turned into popover buttons. */
export function RichText({ text }: { text: LessonText }) {
  return (
    <>
      {text.map((part, index) => (typeof part === 'string' ? <span key={index}>{part}</span> : <Concept key={index} id={part.concept}>{part.text}</Concept>))}
    </>
  )
}

// ── Shared pieces ──────────────────────────────────────────────────────────────────────────────────────────────

export function FigureTable({ testId, label, children, variant }: { testId: string; label: string; children: ReactNode; variant?: 'score' | 'heads' | 'steps' }) {
  return (
    <table className={variant ? `arch-attn-table is-${variant}` : 'arch-attn-table'} data-testid={testId} aria-label={label}>
      {children}
    </table>
  )
}

/** The header row: one button per token. Clicking a token makes it the query in every step. */
export function TokenHeader({ lesson, t, onQuery, corner, extra, maskFuture = false, current = 'Query' }: FigureProps & { corner: ReactNode; extra?: ReactNode; maskFuture?: boolean; current?: string }) {
  return (
    <tr>
      <th scope="col" className="arch-attn-corner">{corner}</th>
      {extra}
      {lesson.fixture.tokens.map((token, j) => (
        <th key={j} scope="col" className="arch-attn-token-cell">
          <button
            type="button"
            className="arch-attn-token"
            data-testid="attn-token"
            data-token={j + 1}
            data-future={maskFuture && j > t ? 'true' : undefined}
            aria-pressed={j === t}
            aria-label={`t${j + 1} ${token}${j === t ? ` · ${current.toLowerCase()} token` : ` · make this the ${current.toLowerCase()} token`}`}
            onClick={() => onQuery(j)}
          >
            <small>t{j + 1}</small>
            <span>{token}</span>
            <em>{j === t ? current : ' '}</em>
          </button>
        </th>
      ))}
    </tr>
  )
}

function DimHead({ lesson, d }: { lesson: Lesson; d: number }) {
  const dim = lesson.fixture.dimensions[d]
  return (
    <th scope="row" className="arch-attn-dim">
      <span className="arch-attn-dim-en">{dim.english}</span>
      <span className="arch-attn-dim-zh">{dim.chinese}</span>
    </th>
  )
}

export function RowHead({ role, label, sub }: { role?: CellRole; label: ReactNode; sub?: ReactNode }) {
  return (
    <th scope="row" className="arch-attn-rowhead" data-role={role}>
      <span className="arch-attn-dim-en">{label}</span>
      {sub && <span className="arch-attn-dim-zh">{sub}</span>}
    </th>
  )
}

/** A number in a tinted cell. The tint follows |value|; the sign is in the text, never in the colour. */
export function Cell({ value, role, text, max = 1, mark, name }: { value: number; role: CellRole; text?: string; max?: number; mark?: 'query' | 'selected' | 'peak'; name?: string }) {
  const heat = Number.isFinite(value) ? Math.min(1, Math.abs(value) / max) : 0
  return (
    <td className="arch-attn-cell" data-role={role} data-value={value} data-mark={mark} data-name={name} style={{ '--attn-heat': heat } as CSSProperties}>
      {text ?? formatNumber(value)}
    </td>
  )
}

/**
 * A number that lives in the URL but must follow the hand at once. The URL is committed inside a router transition,
 * so a control bound straight to it reads a stale value when keys arrive faster than the commits (a held arrow key
 * on a slider skipped values). The control shows `local`; a URL value that differs from it is adopted immediately
 * when the reader is not in the middle of a burst, and re-checked once the burst is over otherwise.
 */
export function useEagerNumber(value: number, commit: (next: number) => void): [number, (next: number) => void] {
  const [local, setLocal] = useState(value)
  const latest = useRef(value)
  latest.current = value
  const quietUntil = useRef(0)
  useEffect(() => {
    if (value === local) return
    const wait = quietUntil.current - performance.now()
    if (wait <= 0) { setLocal(value); return }
    const id = setTimeout(() => setLocal(latest.current), wait)
    return () => clearTimeout(id)
  }, [value, local])
  const set = (next: number) => {
    quietUntil.current = performance.now() + 300
    setLocal(next)
    commit(next)
  }
  return [local, set]
}

/**
 * A button that steps a value and reaches the end of its range. It is marked `aria-disabled` rather than `disabled`:
 * a button that disables itself while it has focus drops keyboard focus to <body>, and the next arrow key would then
 * move the lesson. At the end of the range it stays focusable and does nothing.
 */
export function StepperButton({ atEnd, onStep, testId, children }: { atEnd: boolean; onStep: () => void; testId: string; children: ReactNode }) {
  return (
    <button type="button" className="arch-attn-button" data-testid={testId} aria-disabled={atEnd ? 'true' : undefined} onClick={() => { if (!atEnd) onStep() }}>
      {children}
    </button>
  )
}

/** Earlier / Later: moves the current token one position. Used by the mask step of chapter 1 and by chapter 2. */
export function TokenStepper({ t, last, onQuery, prefix }: { t: number; last: number; onQuery: (t: number) => void; prefix: string }) {
  const [position, setPosition] = useEagerNumber(t, onQuery)
  return (
    <div className="arch-attn-choices">
      <StepperButton testId={`${prefix}-earlier`} atEnd={position <= 0} onStep={() => setPosition(position - 1)}>
        ← Earlier · 往前
      </StepperButton>
      <StepperButton testId={`${prefix}-later`} atEnd={position >= last} onStep={() => setPosition(position + 1)}>
        Later · 往后 →
      </StepperButton>
    </div>
  )
}

export function TryIt({ instruction, children }: { instruction: string; children?: ReactNode }) {
  return (
    <div className="arch-attn-try" data-testid="attn-try">
      <p className="arch-attn-try-head">
        <strong>Try it · 试一试</strong>
        <span>{instruction}</span>
      </p>
      {children}
    </div>
  )
}

function HeadLine({ head }: { head: LessonHead }) {
  return (
    <p className="arch-attn-headline" data-testid="attn-this-head">
      <b>This head · H{head.index}</b> {head.fixture.intent} · {head.fixture.chinese}
      <span>——{head.fixture.seeks}</span>
    </p>
  )
}

// ── ① Tokens become vectors ────────────────────────────────────────────────────────────────────────────────────

export function StepTokens({ lesson, t, onQuery }: FigureProps) {
  const { tokens, embeddings, dimensions } = lesson.fixture
  return (
    <>
      <FigureTable testId="attn-fig-tokens" label="Token vectors: six tokens, four named numbers each">
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} corner={<><span className="arch-attn-dim-en">token</span><span className="arch-attn-dim-zh">词</span></>} />
        </thead>
        <tbody>
          {dimensions.map((dim, d) => (
            <tr key={dim.id}>
              <DimHead lesson={lesson} d={d} />
              {tokens.map((_, j) => (
                <Cell key={j} value={embeddings[j][d]} role="x" mark={j === t ? 'query' : undefined} name={`x:${j + 1}:${d}`} />
              ))}
            </tr>
          ))}
        </tbody>
      </FigureTable>
      <TryIt instruction={LESSON_STEP_COPY.tokens.tryIt}>
        <p className="arch-attn-result" data-testid="attn-token-note" data-token={t + 1}>
          <b>
            Query token · t{t + 1} {quote(tokens[t])} = <code>{formatVector(embeddings[t])}</code>
          </b>
          <span>{LESSON_TOKEN_NOTES[t]}</span>
        </p>
      </TryIt>
    </>
  )
}

// ── ② Three roles: Q, K, V ─────────────────────────────────────────────────────────────────────────────────────

const PROJECTIONS = [
  { id: 'q', matrix: 'wq', sub: 'Q', role: 'q', meaning: '我在找什么' },
  { id: 'k', matrix: 'wk', sub: 'K', role: 'k', meaning: '我能被什么找到' },
  { id: 'v', matrix: 'wv', sub: 'V', role: 'v', meaning: '我带着什么内容' },
] as const
/** W with a subscript: W_Q, W_K, W_V. */
const W = ({ sub }: { sub: string }) => (
  <>
    W<sub>{sub}</sub>
  </>
)
type ProjectionId = (typeof PROJECTIONS)[number]['id']

export function StepQkv({ lesson, t, onQuery }: FigureProps) {
  const [open, setOpen] = useState<ProjectionId | null>(null)
  const head = lesson.heads[0]
  const { tokens, embeddings, dimensions } = lesson.fixture
  const x = embeddings[t]
  const vectors = { q: head.rows[t].q, k: head.keys[t], v: head.values[t] }
  const projection = PROJECTIONS.find(p => p.id === open)
  const rows = projection ? projectTerms(head.fixture[projection.matrix], x) : []

  return (
    <>
      <HeadLine head={head} />
      <table className="arch-attn-table is-roles" data-testid="attn-fig-roles" aria-label={`One token, three projections: ${tokens[t]}`}>
        <thead>
          <tr>
            <th scope="col" className="arch-attn-corner">
              <span className="arch-attn-dim-en">t{t + 1}</span>
              <span className="arch-attn-dim-zh">{quote(tokens[t])}</span>
            </th>
            <th scope="col" className="arch-attn-role-head" data-role="x">
              <b>x</b>
              <span>token 向量</span>
            </th>
            {PROJECTIONS.map(p => (
              <th key={p.id} scope="col" className="arch-attn-role-head" data-role={p.role}>
                <b>{p.id}</b>
                <span>{p.meaning}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dimensions.map((dim, d) => (
            <tr key={dim.id}>
              <DimHead lesson={lesson} d={d} />
              <Cell value={x[d]} role="x" name={`x:${d}`} />
              {PROJECTIONS.map(p => (
                <Cell key={p.id} value={vectors[p.id][d]} role={p.role} max={2} name={`${p.id}:${d}`} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="arch-attn-reading">
        三个向量来自同一个 x：
        {PROJECTIONS.map(p => (
          <b key={p.id} data-role={p.role}>
            {p.id} = <W sub={p.sub} /> · x{p.id === 'v' ? '' : '，'}
          </b>
        ))}
        。下面是每个 token 自己的 k 和 v。
      </p>
      <FigureTable testId="attn-fig-kv" label="Key and Value of every token">
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} corner={<><span className="arch-attn-dim-en">token</span><span className="arch-attn-dim-zh">词</span></>} />
        </thead>
        <tbody>
          <tr className="arch-attn-group-row" data-role="k">
            <th scope="rowgroup" colSpan={tokens.length + 1}>
              <b>K</b> what I can be found by · 我能被什么找到
            </th>
          </tr>
          {dimensions.map((dim, d) => (
            <tr key={`k-${dim.id}`}>
              <DimHead lesson={lesson} d={d} />
              {tokens.map((_, j) => (
                <Cell key={j} value={head.keys[j][d]} role="k" max={2} mark={j === t ? 'query' : undefined} name={`k:${j + 1}:${d}`} />
              ))}
            </tr>
          ))}
          <tr className="arch-attn-group-row" data-role="v">
            <th scope="rowgroup" colSpan={tokens.length + 1}>
              <b>V</b> what I carry · 我带着什么内容
            </th>
          </tr>
          {dimensions.map((dim, d) => (
            <tr key={`v-${dim.id}`}>
              <DimHead lesson={lesson} d={d} />
              {tokens.map((_, j) => (
                <Cell key={j} value={head.values[j][d]} role="v" max={2} mark={j === t ? 'query' : undefined} name={`v:${j + 1}:${d}`} />
              ))}
            </tr>
          ))}
        </tbody>
      </FigureTable>
      <TryIt instruction={LESSON_STEP_COPY.qkv.tryIt}>
        <div className="arch-attn-choices" role="group" aria-label="Projection matrix">
          {PROJECTIONS.map(p => (
            <button key={p.id} type="button" className="arch-attn-choice" data-testid="attn-projection-toggle" data-matrix={p.id} data-role={p.role} aria-pressed={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
              <W sub={p.sub} />
              <span>→ {p.id}</span>
            </button>
          ))}
        </div>
        {projection && (
          <div className="arch-attn-worked" data-testid="attn-projection" data-matrix={projection.id}>
            <div className="arch-attn-scroll">
              <table className="arch-attn-matrix" aria-label={`W ${projection.sub}: 4 by 4`}>
                <thead>
                  <tr>
                    <th scope="col"><W sub={projection.sub} /></th>
                    {dimensions.map(dim => (
                      <th key={dim.id} scope="col">{dim.chinese}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {head.fixture[projection.matrix].map((row, r) => (
                    <tr key={r}>
                      <th scope="row">{dimensions[r].chinese}</th>
                      {row.map((value, col) => (
                        <td key={col} data-zero={value === 0 || undefined}>{formatTrimmed(value, 0, 1)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="arch-attn-sums">
              {rows.map((row, r) => (
                <li key={r} data-testid="attn-projection-row" data-value={row.sum}>
                  <b data-role={projection.role}>{projection.id}[{dimensions[r].chinese}]</b> ={' '}
                  {row.terms.map((term, i) => (
                    <span key={i}>
                      {i > 0 && ' + '}
                      {formatOperand(term.a, 0, 1)}×{formatOperand(term.b)}
                    </span>
                  ))}{' '}
                  = <b data-role={projection.role}>{formatNumber(row.sum)}</b>
                </li>
              ))}
            </ul>
            <p className="arch-attn-note">每一行：矩阵的一行，乘上 {quote(tokens[t])} 的向量 x = {formatVector(x)}，再加起来。</p>
          </div>
        )}
      </TryIt>
    </>
  )
}

// ── ③ Score = Q · K ───────────────────────────────────────────────────────────────────────────────────────────

export interface GuessState {
  revealed: boolean
  /** The token the learner guessed (0-based), if any. */
  guess: number | null
}

export function StepScore({ lesson, t, onQuery, guess, onGuess }: FigureProps & { guess: GuessState; onGuess: (next: GuessState) => void }) {
  const head = lesson.heads[0]
  const row = head.rows[t]
  const { tokens, dimensions } = lesson.fixture
  const top = argmax(row.raw)
  const [picked, setPicked] = useState<number | null>(null)
  const selected = picked ?? top
  const sum = dotTerms(row.q, head.keys[selected])

  return (
    <>
      <HeadLine head={head} />
      <p className="arch-attn-reading">
        左边一列是 {quote(tokens[t])} 的 <b data-role="q">q</b>，右边六列是每个 token 的 <b data-role="k">k</b>。同一行的两个数相乘，四行加起来，就是那个 token 的分数。
      </p>
      <FigureTable testId="attn-fig-score" label={`Scores: q of ${tokens[t]} against the key of every token`} variant="score">
        <thead>
          <TokenHeader
            lesson={lesson}
            t={t}
            onQuery={onQuery}
            corner={<><span className="arch-attn-dim-en">dim</span><span className="arch-attn-dim-zh">维度</span></>}
            extra={
              <th scope="col" className="arch-attn-role-head is-narrow" data-role="q">
                <b>q</b>
                <span>{tokens[t]}</span>
              </th>
            }
          />
        </thead>
        <tbody>
          {dimensions.map((dim, d) => (
            <tr key={dim.id}>
              <DimHead lesson={lesson} d={d} />
              <Cell value={row.q[d]} role="q" max={2} name={`q:${d}`} />
              {tokens.map((_, j) => (
                <Cell key={j} value={head.keys[j][d]} role="k" max={2} mark={guess.revealed && j === selected ? 'selected' : undefined} name={`k:${j + 1}:${d}`} />
              ))}
            </tr>
          ))}
          <tr className="arch-attn-score-row">
            <RowHead role="weight" label="score" sub="分数" />
            <td className="arch-attn-op">q · k</td>
            {tokens.map((token, j) => (
              <td key={j} className="arch-attn-cell is-button" data-role="weight" data-value={guess.revealed ? row.raw[j] : undefined} style={{ '--attn-heat': guess.revealed ? Math.min(1, Math.abs(row.raw[j]) / 5) : 0 } as CSSProperties}>
                <button
                  type="button"
                  className="arch-attn-cell-button"
                  data-testid="attn-score"
                  data-token={j + 1}
                  aria-pressed={guess.revealed ? j === selected : undefined}
                  aria-label={guess.revealed ? `score of ${token}: ${formatTrimmed(row.raw[j])}. Show the arithmetic` : `Guess ${token}`}
                  onClick={() => {
                    if (!guess.revealed) onGuess({ revealed: true, guess: j })
                    setPicked(j)
                  }}
                >
                  {guess.revealed ? formatTrimmed(row.raw[j]) : '?'}
                </button>
              </td>
            ))}
          </tr>
        </tbody>
      </FigureTable>

      {!guess.revealed ? (
        <div className="arch-attn-guess" data-testid="attn-guess">
          <p>
            <strong>{LESSON_GUESS.label} · {LESSON_GUESS.chinese}</strong>
            <span>{LESSON_GUESS.prompt.replace('{token}', tokens[t])} 点上面一个「?」来猜。</span>
          </p>
          <button type="button" className="arch-attn-button" data-testid="attn-reveal" onClick={() => onGuess({ revealed: true, guess: null })}>
            {LESSON_GUESS.reveal}
          </button>
        </div>
      ) : (
        <TryIt instruction={LESSON_STEP_COPY.score.tryIt}>
          {guess.guess !== null && (
            <p className="arch-attn-note" data-testid="attn-guess-result" data-correct={guess.guess === top}>
              你猜的是 {quote(tokens[guess.guess])}：{guess.guess === top ? LESSON_GUESS.right : LESSON_GUESS.wrong}
            </p>
          )}
          <div className="arch-attn-worked" data-testid="attn-arithmetic" data-token={selected + 1} data-sum={sum.sum}>
            <p className="arch-attn-equation">
              <b data-role="q">q</b> · <b data-role="k">k({tokens[selected]})</b> ={' '}
              {sum.terms.map((term, i) => (
                <span key={i} data-testid="attn-term" data-product={term.product}>
                  {i > 0 && ' + '}
                  <i data-role="q">{formatOperand(term.a)}</i>×<i data-role="k">{formatOperand(term.b)}</i>
                </span>
              ))}{' '}
              = <b data-role="weight">{formatTrimmed(sum.sum)}</b>
            </p>
            <ul className="arch-attn-sums is-terms">
              {sum.terms.map((term, i) => (
                <li key={i}>
                  <span>{dimensions[i].english} · {dimensions[i].chinese}</span>
                  <span>
                    <i data-role="q">{formatOperand(term.a)}</i> × <i data-role="k">{formatOperand(term.b)}</i> = {formatTrimmed(term.product)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="arch-attn-note" data-testid="attn-score-top">
              最高分：{quote(tokens[top])} {formatTrimmed(row.raw[top])}。{quote(tokens[t])} 的 q 和它的 k 最对得上。
            </p>
          </div>
        </TryIt>
      )}
    </>
  )
}

// ── ④ Causal mask ──────────────────────────────────────────────────────────────────────────────────────────────

export function MaskedCell({ name }: { name?: string }) {
  return (
    <td className="arch-attn-cell is-masked" data-role="mask" data-value="-Infinity" data-name={name}>
      −∞<small>not yet seen<br />还没出现</small>
    </td>
  )
}

export function StepMask({ lesson, t, onQuery }: FigureProps) {
  const head = lesson.heads[0]
  const row = head.rows[t]
  const { tokens } = lesson.fixture
  const last = tokens.length - 1
  const blocked = tokens.slice(t + 1)

  return (
    <>
      <HeadLine head={head} />
      <FigureTable testId="attn-fig-mask" label={`Causal mask for ${tokens[t]}: ${t + 1} visible, ${blocked.length} blocked`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={<><span className="arch-attn-dim-en">token</span><span className="arch-attn-dim-zh">词</span></>} />
        </thead>
        <tbody>
          <tr>
            <RowHead role="weight" label="score" sub="分数" />
            {tokens.map((_, j) => (
              <Cell key={j} value={row.raw[j]} role="weight" max={5} text={formatTrimmed(row.raw[j])} name={`raw:${j + 1}`} />
            ))}
          </tr>
          <tr>
            <RowHead role="mask" label="+ mask" sub="加掩码" />
            {tokens.map((_, j) =>
              j > t ? <MaskedCell key={j} name={`masked:${j + 1}`} /> : <Cell key={j} value={row.raw[j]} role="weight" max={5} text={formatTrimmed(row.raw[j])} name={`masked:${j + 1}`} />,
            )}
          </tr>
        </tbody>
      </FigureTable>
      <p className="arch-attn-legendline">
        <i className="arch-attn-swatch" data-role="mask" aria-hidden="true" /> not yet seen · 还没出现 → −∞
      </p>

      <div className="arch-attn-triangle" data-testid="attn-mask-triangle" role="img" aria-label={`Mask for all six query positions: each token sees itself and the tokens before it. Current row: ${tokens[t]}.`}>
        <p className="arch-attn-triangle-title">All six query positions · 六个位置各自能看到谁</p>
        {tokens.map((token, r) => (
          <div key={r} className="arch-attn-triangle-row" data-testid="attn-triangle-row" data-current={r === t ? 'true' : undefined} data-visible={r + 1}>
            <span className="arch-attn-triangle-label">
              t{r + 1} {token}
            </span>
            {tokens.map((_, j) => (
              <i key={j} data-state={j > r ? 'blocked' : 'visible'} />
            ))}
            <span className="arch-attn-triangle-now">{r === t ? '◀ Query' : ''}</span>
          </div>
        ))}
      </div>

      <TryIt instruction={LESSON_STEP_COPY.mask.tryIt}>
        <TokenStepper t={t} last={last} onQuery={onQuery} prefix="attn-mask" />
        <p className="arch-attn-result" data-testid="attn-mask-summary" data-visible={t + 1} data-blocked={blocked.length}>
          <b>
            {quote(tokens[t])} sees {t + 1} of {tokens.length}
          </b>
          <span>
            {blocked.length ? `被挡住的 ${blocked.length} 个：${blocked.map(quote).join(' ')}。它们的分数变成 −∞。` : '它是最后一个词，前面的都已经出现，没有被挡住的。'}
          </span>
        </p>
      </TryIt>
    </>
  )
}

// ── ⑤ ÷√d, then softmax → weights ─────────────────────────────────────────────────────────────────────────────

/** Arcs from the query token to each token it can see; the stroke width is the weight. */
function LooksAt({ lesson, t, weights }: { lesson: Lesson; t: number; weights: readonly number[] }) {
  const { tokens } = lesson.fixture
  const n = tokens.length
  const center = (j: number) => 50 + 100 * j
  const summary = tokens.slice(0, t + 1).map((token, j) => `${token} ${formatNumber(weights[j], 2)}`).join(', ')
  return (
    <svg className="arch-attn-arcs" viewBox={`0 0 ${n * 100} 96`} preserveAspectRatio="none" role="img" aria-label={`${tokens[t]} looks at: ${summary}. Line thickness is the weight.`} data-testid="attn-arcs">
      {tokens.map((_, j) => {
        if (j > t) return null
        const width = 1 + 13 * weights[j]
        if (j === t) {
          return <path key={j} className="arch-attn-arc" data-token={j + 1} data-weight={weights[j]} d={`M ${center(j) - 16} 94 C ${center(j) - 30} 58, ${center(j) + 30} 58, ${center(j) + 16} 94`} style={{ strokeWidth: width }} />
        }
        // A farther token gets a taller arc, so arcs never run on top of each other.
        const lift = Math.min(176, 46 + 26 * (t - j))
        return <path key={j} className="arch-attn-arc" data-token={j + 1} data-weight={weights[j]} d={`M ${center(t)} 94 Q ${(center(t) + center(j)) / 2} ${94 - lift}, ${center(j)} 94`} style={{ strokeWidth: width }} />
      })}
    </svg>
  )
}

type Sharpness = 'scaled' | 'unscaled'

export function StepWeights({ lesson, t, onQuery }: FigureProps) {
  const [sharpness, setSharpness] = useState<Sharpness>('scaled')
  const head = lesson.heads[0]
  const row = head.rows[t]
  const { tokens } = lesson.fixture
  const scaled = sharpness === 'scaled'
  const weights = scaled ? row.weights : row.unscaledWeights
  const top = argmax(weights)
  const visible = weights.slice(0, t + 1)
  const total = visible.reduce((a, b) => a + b, 0)

  return (
    <>
      <HeadLine head={head} />
      <FigureTable testId="attn-fig-weights" label={`Attention weights of ${tokens[t]}`}>
        <thead>
          <tr className="arch-attn-arcs-row">
            <th scope="row" className="arch-attn-rowhead">
              <span className="arch-attn-dim-en">looks at</span>
              <span className="arch-attn-dim-zh">在看谁</span>
            </th>
            <td colSpan={tokens.length}>
              <LooksAt lesson={lesson} t={t} weights={weights} />
            </td>
          </tr>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={<><span className="arch-attn-dim-en">token</span><span className="arch-attn-dim-zh">词</span></>} />
        </thead>
        <tbody>
          <tr>
            <RowHead role="weight" label="score" sub="分数" />
            {tokens.map((_, j) => (
              <Cell key={j} value={row.raw[j]} role="weight" max={5} text={formatTrimmed(row.raw[j])} name={`raw:${j + 1}`} />
            ))}
          </tr>
          <tr data-skipped={scaled ? undefined : 'true'}>
            <RowHead role="weight" label="÷ √d" sub={scaled ? '除以 2' : '跳过'} />
            {tokens.map((_, j) => (
              <Cell key={j} value={scaled ? row.scaled[j] : row.raw[j]} role="weight" max={scaled ? 2.5 : 5} text={formatTrimmed(scaled ? row.scaled[j] : row.raw[j], 1, 3)} name={`scaled:${j + 1}`} />
            ))}
          </tr>
          <tr>
            <RowHead role="mask" label="+ mask" sub="加掩码" />
            {tokens.map((_, j) =>
              j > t ? (
                <MaskedCell key={j} name={`masked:${j + 1}`} />
              ) : (
                <Cell key={j} value={scaled ? row.scaled[j] : row.raw[j]} role="weight" max={scaled ? 2.5 : 5} text={formatTrimmed(scaled ? row.scaled[j] : row.raw[j], 1, 3)} name={`masked:${j + 1}`} />
              ),
            )}
          </tr>
          <tr className="arch-attn-bar-row">
            <RowHead role="weight" label="weight" sub="权重" />
            {tokens.map((_, j) => (
              <td key={j} className="arch-attn-cell is-bar" data-role="weight" data-testid="attn-weight" data-token={j + 1} data-value={weights[j]} data-mark={j === top ? 'peak' : undefined} data-masked={j > t ? 'true' : undefined}>
                <span className="arch-attn-bar" aria-hidden="true">
                  <i style={{ height: `${Math.round(weights[j] * 100)}%` }} />
                </span>
                <b>{formatNumber(weights[j], 2)}</b>
              </td>
            ))}
          </tr>
        </tbody>
      </FigureTable>
      <p className="arch-attn-reading" data-testid="attn-weight-sum" data-sum={total}>
        {visible.map(w => formatNumber(w, 2)).join(' + ')} = <b data-role="weight">{formatNumber(total, 2)}</b>
        <span>　加起来是 1（每个数显示时四舍五入到两位）。最大的一份给了 {quote(tokens[top])}。</span>
      </p>

      <TryIt instruction={LESSON_STEP_COPY.weights.tryIt}>
        <div className="arch-attn-choices" role="group" aria-label="Score scaling">
          <button type="button" className="arch-attn-choice" data-testid="attn-sharpness" data-mode="scaled" aria-pressed={scaled} onClick={() => setSharpness('scaled')}>
            ÷ √d<span>standard · 标准</span>
          </button>
          <button type="button" className="arch-attn-choice" data-testid="attn-sharpness" data-mode="unscaled" aria-pressed={!scaled} onClick={() => setSharpness('unscaled')}>
            No scaling<span>不缩放</span>
          </button>
        </div>
        <p className="arch-attn-result" data-testid="attn-sharpness-result" data-mode={sharpness} data-scaled-peak={Math.max(...row.weights)} data-unscaled-peak={Math.max(...row.unscaledWeights)}>
          <b>
            Peak · 最大权重：÷√d {formatNumber(Math.max(...row.weights), 2)} ｜ no scaling {formatNumber(Math.max(...row.unscaledWeights), 2)}
          </b>
          <span>分数相同，不缩放时差距被放大，权重更集中在最高的那个词上；除以 √d 之后分布更平缓。</span>
        </p>
      </TryIt>
    </>
  )
}

// ── ⑥ Weighted sum of V → output ──────────────────────────────────────────────────────────────────────────────

export function StepOutput({ lesson, t, onQuery }: FigureProps) {
  const head = lesson.heads[0]
  const row = head.rows[t]
  const { tokens, dimensions } = lesson.fixture
  const top = argmax(row.weights)
  const [picked, setPicked] = useState<number | null>(null)
  const selected = picked !== null && picked <= t ? picked : top
  const scale = Math.max(1, ...row.output)
  const main = argmax(row.output)
  const share = row.output[main] > 0 ? row.contributions[selected][main] / row.output[main] : 0

  return (
    <>
      <HeadLine head={head} />
      <FigureTable testId="attn-fig-output" label={`Weights and values that make the output of ${tokens[t]}`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={<><span className="arch-attn-dim-en">token</span><span className="arch-attn-dim-zh">词</span></>} />
        </thead>
        <tbody>
          <tr className="arch-attn-score-row">
            <RowHead role="weight" label="weight" sub="权重" />
            {tokens.map((token, j) => (
              <td key={j} className="arch-attn-cell is-button" data-role="weight" data-value={row.weights[j]} style={{ '--attn-heat': row.weights[j] } as CSSProperties}>
                <button
                  type="button"
                  className="arch-attn-cell-button"
                  data-testid="attn-contribution-pick"
                  data-token={j + 1}
                  disabled={j > t}
                  aria-pressed={j === selected}
                  aria-label={`${token}: weight ${formatNumber(row.weights[j], 2)}. Show its contribution`}
                  onClick={() => setPicked(j)}
                >
                  {formatNumber(row.weights[j], 2)}
                </button>
              </td>
            ))}
          </tr>
          <tr className="arch-attn-group-row" data-role="v">
            <th scope="rowgroup" colSpan={tokens.length + 1}>
              <b>V</b> × weight, then add · 每个词的 v 乘上权重，再加起来
            </th>
          </tr>
          {dimensions.map((dim, d) => (
            <tr key={dim.id}>
              <DimHead lesson={lesson} d={d} />
              {tokens.map((_, j) => (
                <Cell key={j} value={head.values[j][d]} role="v" mark={j === selected ? 'selected' : undefined} name={`v:${j + 1}:${d}`} />
              ))}
            </tr>
          ))}
        </tbody>
      </FigureTable>

      <div className="arch-attn-stacks" data-testid="attn-stacks" role="img" aria-label={`Output of ${tokens[t]}: ${formatVector(row.output, 2)}. Each bar is split by which token the content came from.`}>
        <p className="arch-attn-triangle-title">
          <b data-role="output">output</b> = Σ weight × v · 输出向量，按来源拆开
        </p>
        {dimensions.map((dim, d) => (
          <div key={dim.id} className="arch-attn-stack-row">
            <span className="arch-attn-stack-label">
              <span className="arch-attn-dim-en">{dim.english}</span>
              <span className="arch-attn-dim-zh">{dim.chinese}</span>
            </span>
            <span className="arch-attn-stack">
              {tokens.map((token, j) => {
                const part = row.contributions[j][d]
                if (j > t || part <= 0) return null
                const width = (part / scale) * 100
                return (
                  <i key={j} data-token={j + 1} data-value={part} data-selected={j === selected ? 'true' : undefined} style={{ width: `${width}%` }} title={`${token}: ${formatNumber(part, 2)}`}>
                    {width >= 16 ? token : ''}
                  </i>
                )
              })}
            </span>
            <b className="arch-attn-stack-total" data-testid="attn-output" data-dim={d} data-value={row.output[d]}>
              {formatNumber(row.output[d], 2)}
            </b>
          </div>
        ))}
      </div>

      <TryIt instruction={LESSON_STEP_COPY.output.tryIt}>
        <div className="arch-attn-worked" data-testid="attn-contribution" data-token={selected + 1} data-weight={row.weights[selected]}>
          <p className="arch-attn-equation">
            <b data-role="weight">{formatNumber(row.weights[selected], 2)}</b> × <b data-role="v">v({tokens[selected]})</b> = <b data-role="weight">{formatNumber(row.weights[selected], 2)}</b> × <i data-role="v">{formatVector(head.values[selected])}</i> ={' '}
            <b data-role="output">{formatVector(row.contributions[selected], 2)}</b>
          </p>
          <p className="arch-attn-note" data-testid="attn-contribution-share" data-share={share}>
            输出里「{dimensions[main].chinese}」这个数是 {formatNumber(row.output[main], 2)}，其中 {formatNumber(row.contributions[selected][main], 2)} 来自 {quote(tokens[selected])}（约 {Math.round(share * 100)}%）。
          </p>
        </div>
      </TryIt>
    </>
  )
}

// ── ⑦ Four heads, then Concat → Wᴼ ────────────────────────────────────────────────────────────────────────────

export function StepHeads({ lesson, t, onQuery, h, onHead, labLink, nextChapter }: FigureProps & { h: number; onHead: (h: number) => void; labLink: ReactNode; nextChapter: ReactNode }) {
  const { tokens, dimensions, wo } = lesson.fixture
  const head = lesson.heads[h]
  const row = head.rows[t]
  const merge = lesson.merges[t]
  const peak = argmax(row.weights)
  const d = lesson.d

  return (
    <>
      <FigureTable testId="attn-fig-heads" label={`Weights of ${tokens[t]} in all four heads`} variant="heads">
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={<><span className="arch-attn-dim-en">head</span><span className="arch-attn-dim-zh">头</span></>} />
        </thead>
        <tbody>
          {lesson.heads.map(item => {
            const weights = item.rows[t].weights
            const best = argmax(weights)
            return (
              <tr key={item.index} className="arch-attn-head-row" data-testid="attn-head-row" data-head={item.index} data-peak={best + 1} data-current={item.index === h ? 'true' : undefined}>
                <th scope="row" className="arch-attn-head-cell">
                  <button type="button" className="arch-attn-head-button" data-testid="attn-head" data-head={item.index} aria-pressed={item.index === h} onClick={() => onHead(item.index)}>
                    <b>H{item.index}</b>
                    <span>{item.fixture.intent}</span>
                    <span className="arch-attn-dim-zh">{item.fixture.chinese}</span>
                  </button>
                </th>
                {tokens.map((_, j) =>
                  j > t ? (
                    <td key={j} className="arch-attn-cell is-masked is-compact" data-role="mask" data-value={0} data-name={`w:${item.index}:${j + 1}`}>
                      0
                    </td>
                  ) : (
                    <td key={j} className="arch-attn-cell" data-role="weight" data-value={weights[j]} data-mark={j === best ? 'peak' : undefined} data-name={`w:${item.index}:${j + 1}`} style={{ '--attn-heat': weights[j] } as CSSProperties}>
                      {j === best && <span className="arch-attn-peak" aria-hidden="true">▲</span>}
                      {formatNumber(weights[j], 2)}
                    </td>
                  ),
                )}
              </tr>
            )
          })}
        </tbody>
      </FigureTable>
      <p className="arch-attn-legendline">▲ = 这个 head 最关注的词 · <i className="arch-attn-swatch" data-role="mask" aria-hidden="true" /> 还没出现，权重是 0</p>

      <TryIt instruction={LESSON_STEP_COPY.heads.tryIt}>
        <div className="arch-attn-worked" data-testid="attn-head-detail" data-head={h} data-peak={peak + 1}>
          <p className="arch-attn-equation">
            <b>H{h} · {head.fixture.intent} · {head.fixture.chinese}</b>
          </p>
          <ul className="arch-attn-sums is-terms">
            <li>
              <span>Looking for · 在找</span>
              <span>{head.fixture.seeks}</span>
            </li>
            <li>
              <span>
                <b data-role="q">q</b> of {quote(tokens[t])}
              </span>
              <span>
                <i data-role="q">{formatVector(row.q)}</i>
              </span>
            </li>
            <li>
              <span>Top weight · 最关注</span>
              <span>
                {quote(tokens[peak])} <b data-role="weight">{formatNumber(row.weights[peak], 2)}</b>
              </span>
            </li>
            <li>
              <span>
                Head <b data-role="output">output</b> · 输出
              </span>
              <span>
                <i data-role="output" data-testid="attn-head-output">{formatVector(row.output, 2)}</i>
              </span>
            </li>
          </ul>
        </div>
      </TryIt>

      <div className="arch-attn-merge" data-testid="attn-merge">
        <p className="arch-attn-triangle-title">
          Concat → Wᴼ · 四个输出接在一起，再混合成一个向量
        </p>
        <table className="arch-attn-table is-concat" data-testid="attn-fig-concat" aria-label="The four head outputs, 16 numbers, and the final output vector">
          <thead>
            <tr>
              <th scope="col" className="arch-attn-corner">
                <span className="arch-attn-dim-en">Concat</span>
                <span className="arch-attn-dim-zh">16 个数</span>
              </th>
              {dimensions.map(dim => (
                <th key={dim.id} scope="col" className="arch-attn-dim is-col">
                  <span className="arch-attn-dim-en">{dim.english}</span>
                  <span className="arch-attn-dim-zh">{dim.chinese}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lesson.heads.map(item => (
              <tr key={item.index} data-current={item.index === h ? 'true' : undefined}>
                <RowHead label={`H${item.index} output`} sub={item.fixture.chinese} />
                {dimensions.map((_, dim) => (
                  <Cell key={dim} value={merge.concat[item.index * d + dim]} role="output" text={formatNumber(merge.concat[item.index * d + dim], 2)} name={`concat:${item.index * d + dim}`} />
                ))}
              </tr>
            ))}
            <tr className="arch-attn-final-row">
              <RowHead role="output" label={<>Wᴼ · Concat</>} sub="最终输出" />
              {dimensions.map((_, dim) => (
                <td key={dim} className="arch-attn-cell is-final" data-role="output" data-testid="attn-final" data-dim={dim} data-value={merge.output[dim]}>
                  {formatNumber(merge.output[dim], 2)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <ul className="arch-attn-sums" data-testid="attn-wo-rows">
          {wo.map((weights, r) => {
            const terms = weights.map((w, i) => ({ w, i })).filter(term => term.w !== 0)
            return (
              <li key={r}>
                <b data-role="output">{dimensions[r].chinese}</b> ={' '}
                {terms.map((term, i) => (
                  <span key={term.i}>
                    {i > 0 && ' + '}
                    {formatTrimmed(term.w, 0, 1)} × H{Math.floor(term.i / d)}.{dimensions[term.i % d].chinese} ({formatNumber(merge.concat[term.i], 2)})
                  </span>
                ))}{' '}
                = <b data-role="output">{formatNumber(merge.output[r], 2)}</b>
              </li>
            )
          })}
        </ul>
        <details className="arch-attn-details">
          <summary>
            Show Wᴼ · 看完整的 4 × 16 矩阵
          </summary>
          <div className="arch-attn-scroll">
            <table className="arch-attn-matrix" data-testid="attn-wo-matrix" aria-label="W O: 4 by 16">
              <thead>
                <tr>
                  <th scope="col">Wᴼ</th>
                  {lesson.heads.map(item => (
                    <th key={item.index} scope="colgroup" colSpan={d}>H{item.index}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {wo.map((weights, r) => (
                  <tr key={r}>
                    <th scope="row">{dimensions[r].chinese}</th>
                    {weights.map((w, i) => (
                      <td key={i} data-zero={w === 0 || undefined} data-group-start={i % d === 0 || undefined}>{formatTrimmed(w, 0, 1)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <div className="arch-attn-closing" data-testid="attn-closing">
        <h4>
          {LESSON_CLOSING.recapLabel} <span>{LESSON_CLOSING.recapChinese}</span>
        </h4>
        <ol className="arch-attn-recap" data-testid="attn-recap">
          {LESSON_STEP_IDS.map((id: LessonStepId) => (
            <li key={id}>
              <b>{LESSON_STEP_COPY[id].title}</b>
              <span>{LESSON_STEP_COPY[id].recap}</span>
            </li>
          ))}
        </ol>
        <div className="arch-attn-onward">
          {labLink}
          {nextChapter}
        </div>
        <p className="arch-attn-note">{LESSON_CLOSING.labNote}</p>
      </div>
    </>
  )
}
