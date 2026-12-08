import { useState, type ComponentType, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ARCHITECTURE_MODELS, getArchitectureModel } from '../../../data/architectureModels'
import { TERMS } from '../../../data/architectureTerms'
import type { MechanismId } from '../../../data/architectureTypes'
import { FAMILY_COPY, FAMILY_LABELS, LATENT_PATH, OVERVIEW_COPY, RECAP_COPY } from '../../../data/attentionFamilies'
import { LESSON_STEP_HEADINGS } from '../../../data/attentionLesson'
import { ATTENTION_THEORY } from '../../../data/attentionTheory'
import { evolutionLink, evolutionReturnLink } from '../../../lib/architectureUrl'
import { BASELINE_MECHANISM, FAMILY_BASES, FAMILY_LAB_STAGE, LESSON_FAMILIES, familyLabFrame, familyStep, familyTableRows, getFamily, isFamilyId, type FamilyId, type LessonFamily } from '../../../lib/attention/families'
import { modelsUsing } from '../../../lib/attention/familyModels'
import { allMechanismStats, decayOf, sortStats, statsOf, type MechanismStats, type StatsSort } from '../../../lib/attention/familyStats'
import { formatBytes } from '../../../lib/attention/format'
import { argmax, formatNumber, formatTrimmed, formatVector, type Lesson } from '../../../lib/attention/lesson'
import { LESSON_LAB_LINK, atStep, lessonPath, type LessonState } from '../../../lib/attention/lessonSteps'
import { LAB_BLOCKS, blockLayout, chunked, restrictedRow, sharedKvLesson, summaryLayout, topKKeep, windowKeep } from '../../../lib/attention/lessonVariants'
import { labHref } from '../../../lib/attention/routeState'
import { Term } from '../Term'
import LessonFormula, { RoleLegend } from './LessonFormula'
import { FigureTable, RichText, RowHead, TokenHeader, TryIt, quote, useEagerNumber, type ChapterPartProps } from './lessonFigures'
import './lesson3.css'

// Chapter 3 of the Guided lesson — "How attention evolved": an overview, one step per family of mechanisms, a recap.
// Each family is drawn as a small before / after diff against the chapter-1 picture (cache rows × token columns →
// weights), on the same sentence. Where the lesson can honestly recompute numbers (sharing K/V, a window, top-k)
// it does, through src/lib/attention/lessonVariants.ts; for the other three families only structure and storage
// accounting are shown. The storage table reads the Lab engine through familyStats.ts, which is why this chapter
// is its own lazy chunk.

const short = (id: MechanismId) => TERMS[id].short
const HEAD_CORNER = (
  <>
    <span className="arch-attn-dim-en">head</span>
    <span className="arch-attn-dim-zh">头</span>
  </>
)
const TOKEN_CORNER = (
  <>
    <span className="arch-attn-dim-en">token</span>
    <span className="arch-attn-dim-zh">词</span>
  </>
)

// ── The cache drawn as a grid: one row per stored K/V set, one column per token ────────────────────────────────

type GridState = 'kv' | 'future' | 'ghost' | 'unread' | 'latent' | 'summary' | 'pending' | 'pick' | 'skip' | 'none'
interface GridCell {
  state: GridState
  /** Columns the cell covers (a summary covers its whole block). */
  span?: number
  text?: string
}
interface GridRow {
  label: string
  sub?: string
  cells: GridCell[]
}

function CacheGrid({ testId, title, rows, tokens, summary }: { testId: string; title: ReactNode; rows: GridRow[]; tokens: readonly string[]; summary: string }) {
  return (
    <div className="arch-attn-grid" data-testid={testId} data-rows={rows.length} role="img" aria-label={summary}>
      <p className="arch-attn-triangle-title">{title}</p>
      <div className="arch-attn-grid-row is-head" aria-hidden="true">
        <span />
        {tokens.map((token, j) => (
          <span key={j}>{token}</span>
        ))}
      </div>
      {rows.map((row, r) => (
        <div key={r} className="arch-attn-grid-row" data-testid="attn-grid-row" data-stored={row.cells.filter(cell => !['future', 'none', 'ghost', 'pick', 'skip'].includes(cell.state)).length}>
          <span className="arch-attn-grid-label">
            <b>{row.label}</b>
            {row.sub && <small>{row.sub}</small>}
          </span>
          {row.cells.map((cell, i) => (
            <i key={i} data-state={cell.state} style={cell.span && cell.span > 1 ? { gridColumn: `span ${cell.span}` } : undefined}>
              {cell.text ?? ''}
            </i>
          ))}
        </div>
      ))}
    </div>
  )
}

/** One cell per token: `seen` for the tokens up to the current one, hatched "not yet" after it. */
function perToken(count: number, t: number, seen: (j: number) => GridCell): GridCell[] {
  return Array.from({ length: count }, (_, j) => (j > t ? { state: 'future' as const } : seen(j)))
}
const KV: GridCell = { state: 'kv', text: 'K·V' }

/** The chapter-1 cache: one row of K/V per head. */
function baselineRows(lesson: Lesson, t: number): GridRow[] {
  const n = lesson.fixture.tokens.length
  return lesson.heads.map(head => ({ label: `H${head.index}`, sub: head.fixture.chinese, cells: perToken(n, t, () => KV) }))
}

function BeforeGrid({ lesson, t }: { lesson: Lesson; t: number }) {
  const heads = lesson.heads.length
  return (
    <CacheGrid
      testId="attn-grid-before"
      title={<>{FAMILY_LABELS.before} (MHA) · {FAMILY_LABELS.beforeChinese}：每个 head 一行</>}
      rows={baselineRows(lesson, t)}
      tokens={lesson.fixture.tokens}
      summary={`Before, as in chapter 1: ${heads} cache rows, one per head, ${t + 1} tokens stored in each.`}
    />
  )
}

/** A header-only table: the six token buttons, for the families whose picture has no table of numbers. */
function ContextPicker({ lesson, t, onQuery }: { lesson: Lesson; t: number; onQuery: (t: number) => void }) {
  return (
    <FigureTable testId="attn-fig-context" label="Current token: the cache holds every token up to it">
      <thead>
        <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture current="Now" corner={TOKEN_CORNER} />
      </thead>
    </FigureTable>
  )
}

function Tag({ recomputed }: { recomputed: boolean }) {
  return (
    <p className="arch-attn-tags">
      <span className="arch-attn-tag" data-testid="attn-numbers-tag" data-kind={recomputed ? 'recomputed' : 'structure'}>
        {recomputed ? FAMILY_LABELS.recomputed : FAMILY_LABELS.structureOnly}
      </span>
    </p>
  )
}

function MechanismChoices({ family, current, onMechanism, label }: { family: LessonFamily; current: MechanismId; onMechanism: (id: MechanismId) => void; label: (id: MechanismId) => ReactNode }) {
  return (
    <div className="arch-attn-choices" role="group" aria-label="Mechanism">
      {family.mechanisms.map(id => (
        <button key={id} type="button" className="arch-attn-choice" data-testid="attn-mechanism" data-mechanism={id} aria-pressed={id === current} onClick={() => onMechanism(id)}>
          {label(id)}
        </button>
      ))}
    </div>
  )
}

/** One row of weights; tokens that are not read show a marker instead of a number. */
function WeightRow({ label, sub, weights, t, name, kept, peak = true }: { label: ReactNode; sub?: ReactNode; weights: readonly number[]; t: number; name: string; kept?: readonly boolean[]; peak?: boolean }) {
  const best = argmax(weights)
  return (
    <>
      <RowHead role="weight" label={label} sub={sub} />
      {weights.map((weight, j) => {
        if (j > t) return <td key={j} className="arch-attn-cell is-masked is-compact" data-role="mask" data-value={0} data-name={`${name}:${j + 1}`}>0</td>
        if (kept && !kept[j]) return <td key={j} className="arch-attn-cell is-dropped" data-role="mask" data-value={0} data-name={`${name}:${j + 1}`}>×</td>
        return (
          <td key={j} className="arch-attn-cell" data-role="weight" data-value={weight} data-mark={peak && j === best ? 'peak' : undefined} data-name={`${name}:${j + 1}`} style={{ '--attn-heat': weight } as CSSProperties}>
            {formatNumber(weight, 2)}
          </td>
        )
      })}
    </>
  )
}

// ── A · Share K/V across heads ────────────────────────────────────────────────────────────────────────────────

const GROUPS_OF: Partial<Record<MechanismId, number>> = { mha: 4, gqa: 2, mqa: 1 }
/** The heads of one K/V group as a label: `H0`, `H0·H1`, and a range (`H0–H3`) once there are more than two. */
const headsLabel = (members: readonly number[]) => (members.length > 2 ? `H${members[0]}–H${members[members.length - 1]}` : members.map(h => `H${h}`).join('·'))

function ShareFigure({ lesson, t, onQuery, family, m, onMechanism }: FamilyFigureProps) {
  const groups = GROUPS_OF[m] ?? 2
  const { tokens } = lesson.fixture
  const shared = sharedKvLesson(lesson.fixture, groups)
  const baseline = sharedKvLesson(lesson.fixture, lesson.heads.length)
  const rows: GridRow[] = shared.headsOfGroup.map((members, g) => ({ label: groups === lesson.heads.length ? `H${members[0]}` : `g${g}`, sub: headsLabel(members), cells: perToken(tokens.length, t, () => KV) }))
  const peaks = shared.lesson.heads.map(head => argmax(head.rows[t].weights))
  const distinct = new Set(shared.lesson.heads.map(head => head.rows[t].weights.map(w => w.toFixed(6)).join(','))).size
  return (
    <>
      <div className="arch-attn-diffpair">
        <BeforeGrid lesson={lesson} t={t} />
        <CacheGrid
          testId="attn-grid-after"
          title={<>{FAMILY_LABELS.after} · {short(m)}：{groups} 行缓存，仍然 {lesson.heads.length} 行权重</>}
          rows={rows}
          tokens={tokens}
          summary={`After, ${short(m)}: ${groups} cache rows shared by ${lesson.heads.length} heads.`}
        />
      </div>
      <Tag recomputed />
      <FigureTable testId="attn-fig-share" label={`Weights of ${tokens[t]} in all four heads when ${groups} K/V sets are shared`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={HEAD_CORNER} />
        </thead>
        <tbody>
          {shared.lesson.heads.map(head => (
            <tr key={head.index} data-testid="attn-share-row" data-head={head.index} data-group={shared.groupOfHead[head.index]} data-peak={peaks[head.index] + 1}>
              <WeightRow label={`H${head.index} → g${shared.groupOfHead[head.index]}`} sub={head.fixture.chinese} weights={head.rows[t].weights} t={t} name={`sw:${head.index}`} />
            </tr>
          ))}
        </tbody>
      </FigureTable>
      <p className="arch-attn-note">{FAMILY_COPY.share.numbersNote}</p>
      <TryIt instruction={FAMILY_COPY.share.tryIt}>
        <MechanismChoices family={{ ...family, mechanisms: ['mha', 'gqa', 'mqa'] }} current={m} onMechanism={onMechanism} label={id => <>{GROUPS_OF[id]} K/V<span>{short(id)}</span></>} />
        <p className="arch-attn-result" data-testid="attn-share-summary" data-groups={groups} data-stored={shared.storedPerToken} data-baseline={baseline.storedPerToken} data-distinct={distinct}>
          <b>
            K/V numbers per token: {baseline.storedPerToken} → {shared.storedPerToken} ｜ cache rows: {baseline.groups} → {groups} ｜ weight rows: {lesson.heads.length}
          </b>
          <span>
            {quote(tokens[t])} 在四个 head 里最关注的词：{peaks.map((peak, h) => `H${h} ${quote(tokens[peak])}`).join('、')}。{distinct === lesson.heads.length ? '四行权重各不相同：K/V 是共用的，Q 不是。' : `有 ${distinct} 种不同的权重行。`}
          </span>
        </p>
      </TryIt>
    </>
  )
}

// ── B · Store something smaller ───────────────────────────────────────────────────────────────────────────────

function LatentFigure({ lesson, t, onQuery, m }: FamilyFigureProps) {
  const [stage, setStage] = useState<(typeof LATENT_PATH)[number]['id']>('store')
  const { tokens } = lesson.fixture
  const before = statsOf(BASELINE_MECHANISM), after = statsOf(m)
  const active = LATENT_PATH.find(item => item.id === stage)!
  return (
    <>
      <ContextPicker lesson={lesson} t={t} onQuery={onQuery} />
      <div className="arch-attn-diffpair">
        <BeforeGrid lesson={lesson} t={t} />
        <CacheGrid
          testId="attn-grid-after"
          title={<>{FAMILY_LABELS.after} · {short(m)}：1 行，每格只存一个短向量 c 和位置 key</>}
          rows={[{ label: 'c + kᴿ', sub: 'all heads', cells: perToken(tokens.length, t, () => ({ state: 'latent', text: 'c' })) }]}
          tokens={tokens}
          summary={`After, ${short(m)}: one cache row; each token stores a short latent vector and a position key.`}
        />
      </div>
      <Tag recomputed={false} />
      <p className="arch-attn-result" data-testid="attn-latent-count" data-before={before.growth.elementsPerToken} data-after={after.growth.elementsPerToken}>
        <b>
          Numbers stored per token (Lab fixture): {before.growth.elementsPerToken} → {after.growth.elementsPerToken}
        </b>
        <span>
          实验室的教学配置里，MHA 每个 token 存 {before.growth.elementsPerToken} 个数（4 个 head × K 和 V 各 4 个）；{short(m)} 只存 {after.growth.elementsPerToken} 个（latent 2 个 + 位置 key 2 个）。
        </span>
      </p>
      <p className="arch-attn-note">{FAMILY_COPY.latent.numbersNote}</p>
      <TryIt instruction={FAMILY_COPY.latent.tryIt}>
        <div className="arch-attn-choices" role="group" aria-label="Read path">
          {LATENT_PATH.map((item, index) => (
            <button key={item.id} type="button" className="arch-attn-choice" data-testid="attn-latent-stage" data-stage={item.id} aria-pressed={item.id === stage} onClick={() => setStage(item.id)}>
              {index + 1} · {item.label}<span>{item.chinese}</span>
            </button>
          ))}
        </div>
        <div className="arch-attn-worked" data-testid="attn-latent-panel" data-stage={stage}>
          <ol className="arch-attn-path" aria-hidden="true">
            <li data-active={stage === 'store' || undefined}>x → <b data-role="k">c</b>, <b data-role="k">kᴿ</b></li>
            <li data-active={stage === 'score' || undefined}><b data-role="q">q</b> ⊕ Uₖ · <b data-role="k">c</b> → <b data-role="weight">weights</b></li>
            <li data-active={stage === 'aggregate' || undefined}>Σ <b data-role="weight">w</b>·<b data-role="k">c</b> → Uᵥ → <b data-role="output">output</b></li>
          </ol>
          <p className="arch-attn-note">
            <b>{active.label} · {active.chinese}：</b>
            {active.line}
          </p>
        </div>
      </TryIt>
    </>
  )
}

// ── C · Keep only a window ────────────────────────────────────────────────────────────────────────────────────

function WindowFigure({ lesson, t, onQuery, m, number: urlNumber, onNumber, range }: FamilyFigureProps) {
  const [number, setNumber] = useEagerNumber(urlNumber, onNumber)
  const { tokens } = lesson.fixture
  const head = lesson.heads[0]
  const full = head.rows[t]
  const keep = windowKeep(tokens.length, t, number)
  const row = restrictedRow(head, t, keep)
  const peak = argmax(full.weights)
  const read = tokens.filter((_, j) => row.kept[j])
  return (
    <>
      <div className="arch-attn-diffpair">
        <BeforeGrid lesson={lesson} t={t} />
        <CacheGrid
          testId="attn-grid-after"
          title={<>{FAMILY_LABELS.after} · {short(m)}：只留最近 {number} 列，更早的被删掉</>}
          rows={lesson.heads.map(item => ({ label: `H${item.index}`, sub: item.fixture.chinese, cells: perToken(tokens.length, t, j => (keep[j] ? KV : { state: 'ghost', text: '×' })) }))}
          tokens={tokens}
          summary={`After, ${short(m)} with a window of ${number}: ${read.length} columns kept, ${row.dropped.length} evicted.`}
        />
      </div>
      <Tag recomputed />
      <FigureTable testId="attn-fig-window" label={`Weights of ${tokens[t]} in head 0, with and without a window of ${number}`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={TOKEN_CORNER} />
        </thead>
        <tbody>
          <tr>
            <WeightRow label="full" sub="第 1 章" weights={full.weights} t={t} name="wf" />
          </tr>
          <tr>
            <WeightRow label={`W = ${number}`} sub="只看窗口" weights={row.weights} t={t} name="ww" kept={row.kept} />
          </tr>
        </tbody>
      </FigureTable>
      <p className="arch-attn-legendline">
        × = 在窗口外，已经从缓存里删掉 · <i className="arch-attn-swatch" data-role="mask" aria-hidden="true" /> 还没出现
      </p>
      <p className="arch-attn-note">{FAMILY_COPY.window.numbersNote}</p>
      <TryIt instruction={FAMILY_COPY.window.tryIt}>
        <div className="arch-attn-controls">
          <label className="arch-attn-control">
            <span>
              Window size W · 窗口大小 <strong data-testid="attn-window-value">{number}</strong>
            </span>
            <input type="range" aria-label="Window size W" data-testid="attn-window-size" min={range.min} max={range.max} step={1} value={number} onChange={event => setNumber(Number(event.target.value))} />
          </label>
        </div>
        <p className="arch-attn-result" data-testid="attn-window-summary" data-window={number} data-lost={row.lostWeight} data-dropped={row.dropped.map(j => j + 1).join(' ')} data-peak-lost={row.dropped.includes(peak) ? 'true' : 'false'}>
          <b>
            W = {number} · {quote(tokens[t])} reads {read.map(quote).join(' ')}
          </b>
          <span>
            {row.dropped.length === 0
              ? '窗口盖住了全部看得见的词，结果和第 1 章一样。'
              : `窗口外的 ${row.dropped.map(j => quote(tokens[j])).join(' ')} 读不到了，原来分给它们的 ${formatNumber(row.lostWeight, 2)} 权重（按未取整的权重相加）被重新分给窗口里的词。${
                  row.dropped.includes(peak) ? `原来权重最高的 ${quote(tokens[peak])}（${formatNumber(full.weights[peak], 2)}）就在窗口外：这一层再也读不到它。` : `原来权重最高的 ${quote(tokens[peak])} 还在窗口里。`
                }`}
          </span>
        </p>
        <p className="arch-attn-note" data-testid="attn-window-output">
          H0 <b data-role="output">output</b>：{formatVector(full.output, 2)} → <b data-role="output">{formatVector(row.output, 2)}</b>
        </p>
      </TryIt>
    </>
  )
}

// ── D · Read only what matters ────────────────────────────────────────────────────────────────────────────────

function SparseFigure({ lesson, t, onQuery, family, m, onMechanism, number: urlNumber, onNumber, range }: FamilyFigureProps) {
  const [number, setNumber] = useEagerNumber(urlNumber, onNumber)
  const { tokens } = lesson.fixture
  const head = lesson.heads[0]
  const full = head.rows[t]
  const k = Math.min(number, t + 1)
  const keep = topKKeep(full.scaled, t, k)
  const row = restrictedRow(head, t, keep)
  const selected = tokens.flatMap((_, j) => (row.kept[j] ? [j] : []))
  const visible = t + 1
  const unit: GridCell[] =
    m === 'dsa'
      ? perToken(tokens.length, t, j => ({ state: 'pick', text: `t${j + 1}` }))
      : m === 'qsa'
        ? [
            ...blockLayout(visible, LAB_BLOCKS.qsa).blocks.map((block, b): GridCell => ({ state: 'pick', span: block.length, text: `block ${b + 1}` })),
            ...blockLayout(visible, LAB_BLOCKS.qsa).tail.map((): GridCell => ({ state: 'kv', text: 'tail' })),
            ...Array.from({ length: tokens.length - visible }, (): GridCell => ({ state: 'future' })),
          ]
        : [
            ...chunked(visible, LAB_BLOCKS.msa).map((block, b, all): GridCell => (b === all.length - 1 ? { state: 'kv', span: block.length, text: 'Local' } : { state: 'pick', span: block.length, text: `block ${b + 1}` })),
            ...Array.from({ length: tokens.length - visible }, (): GridCell => ({ state: 'future' })),
          ]
  const unitNote: Record<string, string> = {
    dsa: '逐 token 挑：每个 token 是一个候选。',
    qsa: `按 ${LAB_BLOCKS.qsa} 个 token 一块来挑（实验室的教学尺寸）；还没凑满一块的尾部（tail）不参与挑选，直接保留。`,
    msa: `按 ${LAB_BLOCKS.msa} 个 token 一块来挑（实验室的教学尺寸）；当前所在的 Local Block 一定保留。`,
  }
  return (
    <>
      <div className="arch-attn-diffpair">
        <BeforeGrid lesson={lesson} t={t} />
        <CacheGrid
          testId="attn-grid-after"
          title={<>{FAMILY_LABELS.after}：缓存一格没少，多了一行索引；只读打 ✓ 的列</>}
          rows={[
            { label: 'Indexer', sub: '很小的 K', cells: perToken(tokens.length, t, j => (keep[j] ? { state: 'pick', text: '✓' } : { state: 'skip', text: '·' })) },
            ...lesson.heads.map(item => ({ label: `H${item.index}`, sub: item.fixture.chinese, cells: perToken(tokens.length, t, j => (keep[j] ? KV : { state: 'unread' as const, text: 'K·V' })) })),
          ]}
          tokens={tokens}
          summary={`After: every token is still stored, plus an indexer row; only the ${k} selected columns are read.`}
        />
      </div>
      <Tag recomputed />
      <FigureTable testId="attn-fig-sparse" label={`Weights of ${tokens[t]} in head 0 when only the top ${k} tokens are read`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={TOKEN_CORNER} />
        </thead>
        <tbody>
          <tr>
            <RowHead role="weight" label="index score" sub="用 H0 的分数" />
            {tokens.map((_, j) =>
              j > t ? (
                <td key={j} className="arch-attn-cell is-masked is-compact" data-role="mask" data-name={`is:${j + 1}`}>·</td>
              ) : (
                <td key={j} className="arch-attn-cell" data-role="weight" data-value={full.scaled[j]} data-mark={keep[j] ? 'selected' : undefined} data-name={`is:${j + 1}`}>
                  {formatTrimmed(full.scaled[j], 1, 3)}
                </td>
              ),
            )}
          </tr>
          <tr>
            <WeightRow label="full" sub="第 1 章" weights={full.weights} t={t} name="sf" />
          </tr>
          <tr>
            <WeightRow label={`top-${k}`} sub="只读选中的" weights={row.weights} t={t} name="sk" kept={row.kept} />
          </tr>
        </tbody>
      </FigureTable>
      <p className="arch-attn-legendline">
        × = 没被选中：还在缓存里，这一步不读 · <i className="arch-attn-swatch" data-role="mask" aria-hidden="true" /> 还没出现
      </p>
      <p className="arch-attn-note">{FAMILY_COPY.sparse.numbersNote}</p>
      <TryIt instruction={FAMILY_COPY.sparse.tryIt}>
        <div className="arch-attn-controls">
          <label className="arch-attn-control">
            <span>
              Top-k · 读几个 <strong data-testid="attn-topk-value">{k}</strong>
              {k < number && <em>（现在只看得见 {visible} 个 token）</em>}
            </span>
            <input type="range" aria-label="Top-k" data-testid="attn-topk" min={range.min} max={range.max} step={1} value={number} onChange={event => setNumber(Number(event.target.value))} />
          </label>
        </div>
        <p className="arch-attn-result" data-testid="attn-sparse-summary" data-k={k} data-lost={row.lostWeight} data-selected={selected.map(j => j + 1).join(' ')}>
          <b>
            top-{k} of {visible} · {quote(tokens[t])} reads {selected.map(j => quote(tokens[j])).join(' ')}
          </b>
          <span>
            {row.dropped.length === 0
              ? '看得见的 token 全都被选中，结果和第 1 章一样。'
              : `没被选中的 ${row.dropped.map(j => quote(tokens[j])).join(' ')} 这一步不读，它们原来一共拿 ${formatNumber(row.lostWeight, 2)} 的权重（按未取整的权重相加）。${row.lostWeight < 0.25 ? '丢掉的权重不到四分之一；输出还是变了（见下一行），变多少要看被丢掉的词带着什么内容——前提是索引器挑对了。' : '读得越少，丢掉的越多：k 太小时结果会明显变样。'}`}
          </span>
        </p>
        <p className="arch-attn-note" data-testid="attn-sparse-output">
          H0 <b data-role="output">output</b>：{formatVector(full.output, 2)} → <b data-role="output">{formatVector(row.output, 2)}</b>
        </p>
        <MechanismChoices family={family} current={m} onMechanism={onMechanism} label={id => <>{short(id)}<span>{id === 'dsa' ? 'per token' : 'per block'}</span></>} />
        <CacheGrid
          testId="attn-grid-unit"
          title={<>Selection unit · {short(m)} 按什么粒度挑</>}
          rows={[{ label: short(m), sub: 'candidates', cells: unit }]}
          tokens={tokens}
          summary={`${short(m)} selection unit over the ${visible} visible tokens.`}
        />
        <p className="arch-attn-note" data-testid="attn-sparse-unit" data-mechanism={m}>
          {unitNote[m]}
        </p>
      </TryIt>
    </>
  )
}

// ── E · Compress and share history ────────────────────────────────────────────────────────────────────────────

const LAYERS = ['L1', 'L2', 'L3', 'L4'] as const
const LAYER_MODE = ['Full', 'Reindex', 'Reuse', 'Reuse'] as const

function SummariesFigure({ lesson, t, onQuery, family, m, onMechanism }: FamilyFigureProps) {
  const { tokens } = lesson.fixture
  const n = tokens.length
  const length = t + 1
  const layered = m === 'csa2'
  const ratio = m === 'hca' ? LAB_BLOCKS.hca : LAB_BLOCKS.csa
  const layout = summaryLayout(length, ratio, LAB_BLOCKS.window)
  const inWindow = (j: number) => layout.window.includes(j)
  const windowCells = perToken(n, t, j => (inWindow(j) ? KV : { state: 'none' }))
  const after: GridRow[] = layered
    ? [
        { label: 'Global KV', sub: 'L1–L4 共用', cells: perToken(n, t, () => KV) },
        ...LAYERS.map((layer, i) => ({ label: `${layer} window`, sub: LAYER_MODE[i], cells: windowCells })),
      ]
    : [
        {
          label: 'Summaries',
          sub: `${ratio} tokens → 1`,
          cells: [
            ...layout.summaries.map((block, b): GridCell => ({ state: 'summary', span: block.length, text: `C${b + 1}` })),
            ...layout.pending.map((): GridCell => ({ state: 'pending', text: '…' })),
            ...Array.from({ length: n - length }, (): GridCell => ({ state: 'future' })),
          ],
        },
        { label: 'Window', sub: `last ${LAB_BLOCKS.window}`, cells: windowCells },
      ]
  const before: GridRow[] = layered ? LAYERS.map(layer => ({ label: layer, sub: 'own cache', cells: perToken(n, t, () => KV) })) : baselineRows(lesson, t)
  return (
    <>
      <ContextPicker lesson={lesson} t={t} onQuery={onQuery} />
      <div className="arch-attn-diffpair">
        <CacheGrid
          testId="attn-grid-before"
          title={layered ? <>Before · 每一层各存一份自己的缓存</> : <>{FAMILY_LABELS.before} (MHA) · {FAMILY_LABELS.beforeChinese}：每个 token 一格</>}
          rows={before}
          tokens={tokens}
          summary={layered ? 'Before: each of four layers keeps its own cache of every token.' : `Before, as in chapter 1: ${length} tokens stored in every row.`}
        />
        <CacheGrid
          testId="attn-grid-after"
          title={layered ? <>{FAMILY_LABELS.after} · {short(m)}：一份 Global KV 四层共用，每层只留自己的小窗口</> : <>{FAMILY_LABELS.after} · {short(m)}：每 {ratio} 个 token 并成一条摘要{m === 'csa' ? '（相邻两块重叠着压）' : ''}，最近 {LAB_BLOCKS.window} 个另外原样保留</>}
          rows={after}
          tokens={tokens}
          summary={layered ? `After, ${short(m)}: one Global KV shared by four layers, plus a small window per layer.` : `After, ${short(m)}: ${layout.summaries.length} summaries, ${layout.pending.length} tokens waiting for their block, and a window of ${layout.window.length}.`}
        />
      </div>
      <Tag recomputed={false} />
      {layered ? (
        <p className="arch-attn-result" data-testid="attn-layers-count" data-layers={LAYERS.length} data-window={layout.window.length}>
          <b>
            1 Global KV for {LAYERS.length} layers ｜ {LAYERS.map((layer, i) => `${layer} ${LAYER_MODE[i]}`).join(' · ')}
          </b>
          <span>Full 层对全部历史做索引并留下候选池；Reindex 层只在候选池里重新索引；Reuse 层直接沿用最近一次选出的 Top-K。每一层仍有自己的 Q 和自己的小窗口。</span>
        </p>
      ) : (
        <p className="arch-attn-result" data-testid="attn-summary-count" data-ratio={ratio} data-summaries={layout.summaries.length} data-pending={layout.pending.length} data-window={layout.window.length}>
          <b>
            After t{length}: {layout.summaries.length} {layout.summaries.length === 1 ? 'summary' : 'summaries'} ｜ {layout.pending.length} waiting ｜ window of {layout.window.length}
          </b>
          <span>
            {layout.summaries.length
              ? `已有的摘要：${layout.summaries.map((block, b) => `C${b + 1} ← ${block.map(j => tokens[j]).join('·')}${m === 'csa' && b > 0 ? `（连同前一块 ${layout.summaries[b - 1].map(j => tokens[j]).join('·')} 一起压，有重叠）` : ''}`).join('；')}。`
              : '还没有凑满一块，暂时没有摘要。'}
            {layout.pending.length ? `${layout.pending.map(j => quote(tokens[j])).join(' ')} 还在等这一块凑满。` : ''}
            局部窗口里另外原样保留 {layout.window.map(j => quote(tokens[j])).join(' ')}。
            {layout.summaries.length === 0
              ? ''
              : m === 'csa'
                ? '读的时候，索引器还要在更早的摘要里挑 1 条（挑哪一条要用另一组数算，这里不画）。'
                : Math.floor((length - 1) / ratio) === 0
                  ? '这一步还没有能读的摘要：这一块刚凑满，里面有当前 token 自己；从下一个 token 开始才读得到它。'
                  : '读的时候，当前 token 所在那一块之前的摘要全部读。'}
            {m === 'hca' ? `实验室里局部窗口（${LAB_BLOCKS.window}）比 HCA 的一块（${ratio}）短，所以偶尔会有一个 token 既不在窗口里、也还没进到能读的摘要里。` : ''}
          </span>
        </p>
      )}
      <p className="arch-attn-note">{FAMILY_COPY.summaries.numbersNote}</p>
      <TryIt instruction={FAMILY_COPY.summaries.tryIt}>
        <MechanismChoices family={family} current={m} onMechanism={onMechanism} label={id => <>{short(id)}<span>{id === 'csa2' ? 'across layers' : `${id === 'hca' ? LAB_BLOCKS.hca : LAB_BLOCKS.csa} tokens → 1`}</span></>} />
      </TryIt>
    </>
  )
}

// ── F · Replace the cache with a state ────────────────────────────────────────────────────────────────────────

function StateFigure({ lesson, t, onQuery, family, m, onMechanism }: FamilyFigureProps) {
  const d = lesson.d, heads = lesson.heads.length
  const alpha = decayOf(m) ?? []
  const cacheNumbers = (t + 1) * heads * d * 2
  const stateNumbers = heads * d * d
  const uniform = new Set(alpha).size === 1
  return (
    <>
      <ContextPicker lesson={lesson} t={t} onQuery={onQuery} />
      <div className="arch-attn-diffpair">
        <BeforeGrid lesson={lesson} t={t} />
        <div className="arch-attn-grid" data-testid="attn-grid-after" data-rows={heads} role="img" aria-label={`After, ${short(m)}: ${heads} state matrices of ${d} by ${d}, one per head, the same size at every token.`}>
          <p className="arch-attn-triangle-title">
            {FAMILY_LABELS.after} · {short(m)}：每个 head 一个 {d} × {d} 的状态，读到第几个 token 都一样大
          </p>
          <div className="arch-attn-states">
            {lesson.heads.map(head => (
              <div key={head.index} className="arch-attn-state" data-testid="attn-state" data-head={head.index}>
                <div className="arch-attn-state-cells">
                  {Array.from({ length: d * d }, (_, i) => (
                    <i key={i} style={{ '--attn-keep': alpha[i % d] ?? 1 } as CSSProperties} />
                  ))}
                </div>
                <span>
                  S · H{head.index}
                </span>
              </div>
            ))}
          </div>
          <p className="arch-attn-note" data-testid="attn-state-decay" data-alpha={alpha.join(' ')}>
            α（实验室的教学数值）：{uniform ? `每一列都是 ${alpha[0]}` : alpha.join(' · ')}。颜色越深的列，旧内容留得越多。
          </p>
        </div>
      </div>
      <Tag recomputed={false} />
      <p className="arch-attn-result" data-testid="attn-state-count" data-token={t + 1} data-cache={cacheNumbers} data-state={stateNumbers}>
        <b>
          At t{t + 1}: cache {t + 1} × {heads} × {d * 2} = {cacheNumbers} numbers ｜ state {heads} × {d} × {d} = {stateNumbers} numbers
        </b>
        <span>
          缓存每来一个 token 多 {heads * d * 2} 个数；状态始终是 {stateNumbers} 个数。{cacheNumbers < stateNumbers ? '句子很短时状态并不占便宜——' : cacheNumbers === stateNumbers ? '到这里两者一样大——' : ''}它的好处是不随上下文变长。
        </span>
      </p>
      <p className="arch-attn-note">{FAMILY_COPY.state.numbersNote}</p>
      <TryIt instruction={FAMILY_COPY.state.tryIt}>
        <MechanismChoices family={family} current={m} onMechanism={onMechanism} label={id => <>{short(id)}<span>{id === 'gdn' ? 'one α' : 'α per channel'}</span></>} />
      </TryIt>
    </>
  )
}

// ── Same / Changes / Saves / Costs, the mechanisms of the family, and the storage table ───────────────────────

function DiffBlock({ family, current, from, back }: { family: LessonFamily; current: MechanismId; from: string | null; back: string | null }) {
  const copy = FAMILY_COPY[family.id]
  const lines = [
    { kind: 'same', label: FAMILY_LABELS.same, chinese: FAMILY_LABELS.sameChinese, text: copy.same },
    { kind: 'changes', label: FAMILY_LABELS.changes, chinese: FAMILY_LABELS.changesChinese, text: copy.changes },
    { kind: 'saves', label: FAMILY_LABELS.saves, chinese: FAMILY_LABELS.savesChinese, text: copy.saves },
    { kind: 'costs', label: FAMILY_LABELS.costs, chinese: FAMILY_LABELS.costsChinese, text: copy.costs },
  ] as const
  return (
    <div className="arch-attn-diff" data-testid="attn-diff" data-family={family.id}>
      <dl>
        {lines.map(line => (
          <div key={line.kind} data-testid="attn-diff-line" data-kind={line.kind}>
            <dt>
              {line.label} <span>{line.chinese}</span>
            </dt>
            <dd>{line.text}</dd>
          </div>
        ))}
      </dl>
      <h4>
        {FAMILY_LABELS.mechanisms} <span>{FAMILY_LABELS.mechanismsChinese}</span>
      </h4>
      <ul className="arch-attn-mechs">
        {family.mechanisms.map(id => {
          const users = modelsUsing(id, ARCHITECTURE_MODELS)
          return (
            <li key={id} data-testid="attn-mech" data-mechanism={id} data-current={id === current ? 'true' : undefined}>
              <p className="arch-attn-mech-line">
                <Term id={id} full />
                <span>{copy.mechanisms[id]}</span>
              </p>
              <div className="arch-attn-mech-links">
                <Link className="arch-attn-button" data-testid="attn-open-lab" data-mechanism={id} to={labHref(id, { frame: familyLabFrame(id), from: from ?? undefined, back: back ?? undefined })} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
                  {FAMILY_LABELS.openLab} <span>{FAMILY_LABELS.openLabChinese} →</span>
                </Link>
                <span className="arch-attn-note">{FAMILY_LAB_STAGE[id].why}</span>
              </div>
              <p className="arch-attn-usedby" data-testid="attn-used-by" data-mechanism={id} data-count={users.length}>
                <b>
                  {FAMILY_LABELS.usedBy} · {FAMILY_LABELS.usedByChinese}
                </b>
                {users.map(user => (
                  <Link key={user.id} className="arch-attn-pill" data-testid="attn-used-by-model" data-model-id={user.id} data-classified={user.classified ? 'true' : undefined} to={evolutionLink({ model: user.id })} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
                    {user.name}
                    {user.classified && <em title={FAMILY_LABELS.classifiedNote}>{FAMILY_LABELS.classified}</em>}
                  </Link>
                ))}
                {users.length === 0 && <span>{FAMILY_LABELS.usedByNone}</span>}
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** `32 numbers`, `1 number`, `16.5 numbers on average` (a block mechanism stores one entry per several tokens). */
const numbers = (value: number) => `${value} ${value === 1 ? 'number' : 'numbers'}${Number.isInteger(value) ? '' : ' on average'}`

function growthText(row: MechanismStats): string {
  const { growth, stored, layers } = row
  if (growth.kind === 'fixed-state') return `Fixed state, no per-token growth · 固定状态，不随 token 增加（共 ${formatBytes(stored.bytes)}）`
  if (growth.kind === 'window') return `Nothing more once the window is full · 窗口满了以后不再增加（窗口里共 ${formatBytes(stored.bytes)}）`
  const base = `${formatBytes(growth.bytesPerToken)} · ${numbers(growth.elementsPerToken)}`
  return layers > 1 ? `${base} for all ${layers} layers · ${layers} 层合计（每层 ${formatBytes(growth.bytesPerTokenPerLayer)}）` : base
}
function readsText(row: MechanismStats): string {
  const { reads, tokens } = row
  if (reads.kind === 'state') return 'No cache entries · 不读缓存，每个 head 读自己的状态'
  if (reads.kind === 'structure') return 'Structure only · 只画结构，不计算'
  const size = reads.min === reads.max ? String(reads.max) : `${reads.min}–${reads.max}`
  return reads.summaries > 0 ? `${size} entries: ${reads.summaries} summary + ${reads.max - reads.summaries} window tokens` : `${size} of ${tokens} tokens`
}
const GROWS: Record<MechanismStats['growth']['kind'], string> = {
  'per-token': 'Yes · 会',
  window: 'No · 不会（最多一个窗口）',
  'fixed-state': 'No · 不会',
}

interface StatsTableProps {
  testId: string
  rows: readonly MechanismStats[]
  current?: MechanismId
  showFamily?: boolean
  /** On a family step: rows that are not members of the family are marked as the base a member is built on. */
  family?: LessonFamily
  /** When given, the table sits behind a disclosure with this open state (the 13-row table of the overview). */
  disclosure?: { open: boolean; onToggle: (open: boolean) => void }
  /** A family-specific note between the table and the general note. */
  children?: ReactNode
}

function StatsTable({ testId, rows, current, showFamily = false, family, disclosure, children }: StatsTableProps) {
  const basedOn = (id: MechanismId) => (family ? family.mechanisms.filter(member => FAMILY_BASES[member] === id) : [])
  const body = (
    <>
      <div className="arch-attn-scroll">
        <table className="arch-attn-matrix is-wide is-stats" aria-label="What each mechanism stores per token and reads per step, on the Lab's teaching fixture">
          <thead>
            <tr>
              <th scope="col">Mechanism</th>
              {showFamily && <th scope="col">Family</th>}
              <th scope="col">Stored per new token · 每来一个 token 多存</th>
              <th scope="col">Read per step · 一个 head 每步读</th>
              <th scope="col">Grows with context? · 随上下文变长吗</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const members = basedOn(row.id)
              return (
                <tr
                  key={row.id}
                  data-testid="attn-stats-row"
                  data-mechanism={row.id}
                  data-family={row.family}
                  data-base-of={members.length ? members.join(' ') : undefined}
                  data-growth-kind={row.growth.kind}
                  data-bytes-per-token={row.growth.bytesPerToken}
                  data-elements-per-token={row.growth.elementsPerToken}
                  data-stored-bytes={row.stored.bytes}
                  data-stored-elements={row.stored.elements}
                  data-reads={row.reads.kind === 'entries' ? row.reads.perHead.join(' ') : row.reads.kind}
                  data-current={row.id === current ? 'true' : undefined}
                >
                  <th scope="row">
                    {short(row.id)}
                    {row.id === BASELINE_MECHANISM && <small> baseline</small>}
                    {members.length > 0 && (
                      <small>
                        {' '}
                        {FAMILY_LABELS.baseOf} {members.map(short).join(' · ')}
                      </small>
                    )}
                  </th>
                  {showFamily && (
                    <td data-label="Family">
                      {getFamily(row.family).letter} · {LESSON_STEP_HEADINGS[row.family].rail}
                    </td>
                  )}
                  {/* `data-label` repeats the column heading on a phone, where each row is laid out as a small card. */}
                  <td data-label="Stored per new token">{growthText(row)}</td>
                  <td data-label="Read per step">{readsText(row)}</td>
                  <td data-label="Grows with context?">{GROWS[row.growth.kind]}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {children}
      <p className="arch-attn-note" data-testid="attn-stats-note">
        {FAMILY_LABELS.statsNote}
        {rows.some(row => row.layers > 1) && ` ${FAMILY_LABELS.statsLayerNote}`}
      </p>
    </>
  )
  return (
    <div className="arch-attn-stats" data-testid={testId}>
      <h4>
        {FAMILY_LABELS.stats} <span>{FAMILY_LABELS.statsChinese}</span>
      </h4>
      {disclosure ? (
        <details className="arch-attn-details" data-testid="attn-stats-disclosure" open={disclosure.open} onToggle={event => disclosure.onToggle(event.currentTarget.open)}>
          <summary>
            {FAMILY_LABELS.statsToggle} · {FAMILY_LABELS.statsToggleChinese}
          </summary>
          {body}
        </details>
      ) : (
        body
      )}
    </div>
  )
}

/**
 * What a family's table needs said next to it so that the copy and the numbers are true at once.
 * Sparse: reading sparsely saves no storage — the rows are smaller than MHA because of the cache each mechanism is
 * built on, and every one of them stores an Indexer K on top of that base. Window: the Lab's SWA keeps 2 K/V sets,
 * while the picture above keeps chapter 1's four rows. Every number is read from familyStats.
 */
function FamilyTableNote({ family }: { family: LessonFamily }) {
  if (family.id === 'sparse') {
    return (
      <div className="arch-attn-basenote" data-testid="attn-base-note">
        <p className="arch-attn-note">{FAMILY_LABELS.baseNote}</p>
        <ul className="arch-attn-sums">
          {family.mechanisms.map(id => {
            const base = FAMILY_BASES[id]
            if (!base) return null
            const own = statsOf(id).growth, under = statsOf(base).growth
            const extra = own.bytesPerToken - under.bytesPerToken
            return (
              <li key={id} data-testid="attn-base-line" data-mechanism={id} data-base={base} data-own-bytes={own.bytesPerToken} data-base-bytes={under.bytesPerToken} data-index-bytes={extra}>
                <b>{short(id)}</b> {formatBytes(own.bytesPerToken)} = {short(base)} {formatBytes(under.bytesPerToken)} + {FAMILY_LABELS.baseNoteIndex} {Number.isInteger(own.elementsPerToken) ? '' : '平均 '}
                {formatBytes(extra)}
              </li>
            )
          })}
        </ul>
      </div>
    )
  }
  if (family.id === 'window') {
    const swa = statsOf('swa')
    const perSet = swa.stored.elements / (LAB_BLOCKS.window * swa.kvSets)
    return (
      <p className="arch-attn-note" data-testid="attn-window-table-note" data-kv-sets={swa.kvSets} data-numbers-per-set={perSet}>
        实验室的 SWA 用 {swa.kvSets} 组 K/V：窗口里 {LAB_BLOCKS.window} 个 token × {swa.kvSets} 组 × {perSet} 个数 × {swa.stored.bytes / swa.stored.elements} B = {formatBytes(swa.stored.bytes)}。上面的图为了和第 1 章对照，画成每个 head 一行（{statsOf(BASELINE_MECHANISM).kvSets} 行）。
      </p>
    )
  }
  return null
}

/**
 * "← Back to <model>": shown when the reader came from a catalog model (`from`). It returns to the evolution tab in
 * the state they left — the active storyline beat, the compare selection, the view — which the link that brought
 * them here carried in `back`; a link with only `from` opens that model's dossier.
 */
function BackLink({ from, back }: { from: string | null; back: string | null }) {
  const model = getArchitectureModel(from)
  if (!model) return null
  const to = evolutionReturnLink(back, model.id)
  // Name the model only when the return trip opens its dossier; from a storyline beat or a list row it lands on the
  // tab as the reader left it, with no dossier open.
  const opensDossier = new URLSearchParams(to.slice(to.indexOf('?') + 1)).get('model') === model.id
  return (
    <Link className="arch-attn-button is-back" data-testid="attn-back-model" data-model-id={model.id} data-opens-dossier={opensDossier} to={to} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
      ← {FAMILY_LABELS.back} {opensDossier ? model.name : FAMILY_LABELS.backToTab}
    </Link>
  )
}

// ── Overview and recap ────────────────────────────────────────────────────────────────────────────────────────

const SORTS: readonly { id: StatsSort; label: string; chinese: string }[] = [
  { id: 'family', label: 'By family', chinese: '按族' },
  { id: 'growth', label: 'By storage per token', chinese: '按每个 token 多存多少' },
  { id: 'reads', label: 'By reads per step', chinese: '按每步读多少' },
]

/** The 13-row table starts open where there is room for it and closed on a phone. */
const startsOpen = () => typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 701px)').matches

function OverviewFigure({ lesson, state, onQuery, from, back }: Pick<ChapterPartProps, 'lesson' | 'state' | 'onQuery' | 'from' | 'back'>) {
  const [sort, setSort] = useState<StatsSort>('family')
  const [tableOpen, setTableOpen] = useState(startsOpen)
  const t = state.q - 1
  const { tokens } = lesson.fixture
  return (
    <>
      {/* The framing first: six families, each a link to its step. The chapter-1 picture they all change follows. */}
      <div className="arch-attn-family-map" data-testid="attn-family-map">
        <p className="arch-attn-triangle-title">
          {FAMILY_LABELS.map} · {FAMILY_LABELS.mapChinese}
        </p>
        <ol>
          {LESSON_FAMILIES.map(family => {
            const heading = LESSON_STEP_HEADINGS[family.id], copy = FAMILY_COPY[family.id]
            return (
              <li key={family.id}>
                <Link className="arch-attn-family-card" data-testid="attn-family-card" data-family={family.id} to={lessonPath(atStep(state, 3, familyStep(family.id)), from, back)}>
                  <b>{family.letter}</b>
                  <strong>{heading.title}</strong>
                  <span>{heading.chinese}</span>
                  <em>
                    {copy.change} · {copy.changeChinese}
                  </em>
                  <small>{family.mechanisms.map(short).join(' · ')} →</small>
                </Link>
              </li>
            )
          })}
        </ol>
      </div>

      <BeforeGrid lesson={lesson} t={t} />
      <FigureTable testId="attn-fig-baseline" label={`The chapter-1 picture: weights of ${tokens[t]} in all four heads`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture corner={HEAD_CORNER} />
        </thead>
        <tbody>
          {lesson.heads.map(head => (
            <tr key={head.index} data-testid="attn-baseline-row" data-head={head.index}>
              <WeightRow label={`H${head.index}`} sub={head.fixture.chinese} weights={head.rows[t].weights} t={t} name={`bw:${head.index}`} />
            </tr>
          ))}
        </tbody>
      </FigureTable>
      <p className="arch-attn-legendline">这就是六族都在改的那张图（第 1 章）：上面是缓存，每个 head 一行、每个 token 一格 K·V；下面是 {quote(tokens[t])} 读它们得到的四行权重。</p>

      <TryIt instruction={OVERVIEW_COPY.tryIt}>
        <div className="arch-attn-choices" role="group" aria-label="Order of the table">
          {SORTS.map(item => (
            <button
              key={item.id}
              type="button"
              className="arch-attn-choice"
              data-testid="attn-stats-sort"
              data-sort={item.id}
              aria-pressed={item.id === sort}
              onClick={() => {
                setSort(item.id)
                // Choosing an order is asking to see the table.
                setTableOpen(true)
              }}
            >
              {item.label}<span>{item.chinese}</span>
            </button>
          ))}
        </div>
      </TryIt>
      <StatsTable testId="attn-stats-all" rows={sortStats(allMechanismStats(), sort)} showFamily disclosure={{ open: tableOpen, onToggle: setTableOpen }} />
    </>
  )
}

function RecapFigure({ state, from, back }: { state: LessonState; from: string | null; back: string | null }) {
  return (
    <>
      <div className="arch-attn-closing" data-testid="attn-closing">
        <h4>
          What you now know <span>你现在知道了</span>
        </h4>
        <ol className="arch-attn-recap is-families" data-testid="attn-recap">
          {LESSON_FAMILIES.map(family => (
            <li key={family.id}>
              <Link className="arch-attn-link" data-testid="attn-recap-family" data-family={family.id} to={lessonPath(atStep(state, 3, familyStep(family.id)), from, back)}>
                {family.letter} · {LESSON_STEP_HEADINGS[family.id].title}
              </Link>
              <span>{FAMILY_COPY[family.id].recap}</span>
            </li>
          ))}
        </ol>
      </div>
      <TryIt instruction={RECAP_COPY.tryIt}>
        <div className="arch-attn-onward">
          <Link className="arch-attn-button is-primary" data-testid="attn-recap-lab" to={labHref(BASELINE_MECHANISM, { compare: 'gqa', frame: LESSON_LAB_LINK.frame })} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
            {FAMILY_LABELS.recapLab} <span>{FAMILY_LABELS.recapLabChinese} →</span>
          </Link>
          <Link className="arch-attn-button" data-testid="attn-recap-storyline" to={evolutionLink({ beat: 'baseline' })} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
            {FAMILY_LABELS.recapStoryline} <span>{FAMILY_LABELS.recapStorylineChinese} →</span>
          </Link>
          <Link className="arch-attn-button" data-testid="attn-recap-chapter1" to={lessonPath(atStep(state, 1, 1), from, back)}>
            {FAMILY_LABELS.recapChapter1} <span>{FAMILY_LABELS.recapChapter1Chinese}</span>
          </Link>
        </div>
      </TryIt>
    </>
  )
}

// ── The chapter ───────────────────────────────────────────────────────────────────────────────────────────────

interface FamilyFigureProps {
  lesson: Lesson
  t: number
  onQuery: (t: number) => void
  family: LessonFamily
  m: MechanismId
  onMechanism: (id: MechanismId) => void
  /** The step's own number (window size, top-k) and its range; 0 where the family has none. */
  number: number
  onNumber: (n: number) => void
  range: { min: number; max: number }
}

const FAMILY_FIGURES: Record<FamilyId, ComponentType<FamilyFigureProps>> = {
  share: ShareFigure,
  latent: LatentFigure,
  window: WindowFigure,
  sparse: SparseFigure,
  summaries: SummariesFigure,
  state: StateFigure,
}

function Shapes({ shapes, realSize }: { shapes: readonly string[]; realSize: string }) {
  return (
    <dl className="arch-attn-shapes" data-testid="attn-shapes">
      <div>
        <dt>Shapes · 形状</dt>
        <dd>
          {shapes.map(shape => (
            <code key={shape}>{shape}</code>
          ))}
        </dd>
      </div>
      <div>
        <dt>Real models · 真实模型</dt>
        <dd>{realSize}</dd>
      </div>
    </dl>
  )
}

export default function EvolutionChapter(props: ChapterPartProps) {
  const { part, lesson, state, step, onQuery, onNumber, onMechanism, from, back } = props
  const id = step.id
  if (id !== 'overview' && id !== 'recap' && !isFamilyId(id)) return null
  const family = isFamilyId(id) ? getFamily(id) : null
  const copy = family ? FAMILY_COPY[family.id] : id === 'overview' ? OVERVIEW_COPY : RECAP_COPY
  const m = state.m ?? family?.defaultMechanism ?? BASELINE_MECHANISM

  if (part === 'explain') {
    return (
      <p>
        <RichText text={copy.explanation} />
      </p>
    )
  }
  if (part === 'formula') {
    const recurrent = family?.id === 'state'
    return (
      <>
        <LessonFormula focus={step.formula} emptyNote={recurrent ? '这一族不用这条公式' : FAMILY_LABELS.formulaNoteAll} />
        {family && (
          <p className="arch-attn-instance" data-testid="attn-formula-instance">
            <b>What changes in the formula · 公式里变了哪里</b>
            <span>{FAMILY_COPY[family.id].formulaNote}</span>
          </p>
        )}
        {recurrent && (
          <div className="arch-attn-theory" data-testid="attn-theory-equation" data-mechanism={m}>
            <b>{short(m)} · state update · 状态的更新式</b>
            <pre>{ATTENTION_THEORY[m].equation}</pre>
          </div>
        )}
        <Shapes shapes={copy.shapes} realSize={copy.realSize} />
        <RoleLegend />
      </>
    )
  }
  if (id === 'overview') return <OverviewFigure lesson={lesson} state={state} onQuery={onQuery} from={from} back={back} />
  if (id === 'recap' || !family) return <RecapFigure state={state} from={from} back={back} />
  const Figure = FAMILY_FIGURES[family.id]
  return (
    <>
      <BackLink from={from} back={back} />
      <Figure
        lesson={lesson}
        t={state.q - 1}
        onQuery={onQuery}
        family={family}
        m={m}
        onMechanism={onMechanism}
        number={state.n ?? step.number?.default ?? 0}
        onNumber={onNumber}
        range={{ min: step.number?.min ?? 0, max: step.number?.max ?? 0 }}
      />
      <DiffBlock family={family} current={m} from={from} back={back} />
      <StatsTable testId="attn-family-stats" rows={familyTableRows(family.id).map(statsOf)} current={m} family={family}>
        <FamilyTableNote family={family} />
      </StatsTable>
    </>
  )
}
