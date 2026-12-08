import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { LESSON_STEP_HEADINGS } from '../../../data/attentionLesson'
import { CACHE_CLOSING, CACHE_LABELS, CACHE_STEP_COPY, COST_LEVERS, type CostLeverId } from '../../../data/attentionLesson2'
import { CONCURRENCY_CHOICES, CONTEXT_EXPONENTS, EXAMPLE_CACHE_CONFIG, LESSON_CACHE_CONFIG, RECOMPUTE_LENGTHS, kvBytesPerToken, kvCacheBytes, kvCellState, kvElementsPerToken, projectionCounts, triangular } from '../../../lib/attention/cacheCost'
import { familyStep, getFamily } from '../../../lib/attention/families'
import { formatBytes } from '../../../lib/attention/format'
import { formatNumber, formatVector } from '../../../lib/attention/lesson'
import { CACHE_STEP_IDS, atStep, isCacheStep, lessonPath, type CacheStepId } from '../../../lib/attention/lessonSteps'
import { Concept } from '../Term'
import LessonFormula, { RoleLegend } from './LessonFormula'
import { FigureTable, RichText, RowHead, StepperButton, TokenHeader, TokenStepper, TryIt, quote, useEagerNumber, type ChapterPartProps, type FigureProps } from './lessonFigures'
import './lesson2.css'

// Chapter 2 of the Guided lesson — "Why a KV cache". Same sentence and numbers as chapter 1 (the `lesson` prop);
// the counting comes from src/lib/attention/cacheCost.ts. Loaded as its own lazy chunk; the default export renders
// one of a step's three parts (explanation, formula, figure) so the frame in GuidedLesson can place them.

const count = (value: number) => value.toLocaleString('en-US')
const TOKEN_CORNER = (
  <>
    <span className="arch-attn-dim-en">token</span>
    <span className="arch-attn-dim-zh">词</span>
  </>
)

// ── ① Generation is one token at a time ───────────────────────────────────────────────────────────────────────

function StepGenerate({ lesson, t, onQuery }: FigureProps) {
  const { tokens } = lesson.fixture
  const weights = lesson.heads[0].rows[t].weights
  const future = tokens.length - 1 - t
  const need = (role: 'k' | 'v', sub: string) => (
    <tr>
      <RowHead role={role} label={role.toUpperCase()} sub={sub} />
      {tokens.map((_, j) =>
        j > t ? (
          <td key={j} className="arch-attn-cell is-masked is-compact" data-role="mask" data-need="" data-name={`need-${role}:${j + 1}`}>·</td>
        ) : (
          <td key={j} className="arch-attn-cell is-need" data-role={role} data-need={role} data-name={`need-${role}:${j + 1}`}>{role}</td>
        ),
      )}
    </tr>
  )
  return (
    <>
      <p className="arch-attn-written" data-testid="attn-written" data-count={t + 1}>
        <b>Written so far · 已经写出</b>
        {tokens.map((token, j) => (
          <span key={j} data-state={j < t ? 'done' : j === t ? 'current' : 'future'}>{j <= t ? token : '…'}</span>
        ))}
      </p>
      <FigureTable testId="attn-fig-generate" label={`What the new token ${tokens[t]} needs: its own Q, and the K and V of ${t + 1} tokens`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} maskFuture current="Now" corner={TOKEN_CORNER} />
        </thead>
        <tbody>
          <tr>
            <RowHead role="q" label="Q" sub="只有新 token 出" />
            {tokens.map((_, j) =>
              j === t ? (
                <td key={j} className="arch-attn-cell is-need" data-role="q" data-mark="query" data-need="q" data-name={`need-q:${j + 1}`}>q</td>
              ) : (
                <td key={j} className="arch-attn-cell is-idle" data-need="" data-name={`need-q:${j + 1}`}>—</td>
              ),
            )}
          </tr>
          {need('k', '都要用到')}
          {need('v', '都要用到')}
          <tr>
            <RowHead role="weight" label="weight" sub="H0 的权重" />
            {tokens.map((_, j) =>
              j > t ? (
                <td key={j} className="arch-attn-cell is-masked is-compact" data-role="mask" data-value={0} data-name={`gw:${j + 1}`}>0</td>
              ) : (
                <td key={j} className="arch-attn-cell" data-role="weight" data-value={weights[j]} data-name={`gw:${j + 1}`} style={{ '--attn-heat': weights[j] } as CSSProperties}>{formatNumber(weights[j], 2)}</td>
              ),
            )}
          </tr>
        </tbody>
      </FigureTable>
      <p className="arch-attn-legendline">
        Q 一行只有一格：只有新 token 提问。K、V 两行里有字的格子，都是这一步要用到的。最后一行是第 1 章算过的权重。
      </p>
      <TryIt instruction={CACHE_STEP_COPY.generate.tryIt}>
        <TokenStepper t={t} last={tokens.length - 1} onQuery={onQuery} prefix="attn-gen" />
        <p className="arch-attn-result" data-testid="attn-gen-summary" data-current={t + 1} data-needed={t + 1}>
          <b>
            t{t + 1} {quote(tokens[t])} · 1 Q → needs {t + 1} K and {t + 1} V
          </b>
          <span>
            要用到的 token：{tokens.slice(0, t + 1).map(quote).join(' ')}。{future ? `后面 ${future} 个还没写出来，不参与。` : '整句都写完了，六个 token 的 K 和 V 全都要用。'}
          </span>
        </p>
      </TryIt>
    </>
  )
}

// ── ② Recomputing vs. remembering ─────────────────────────────────────────────────────────────────────────────

function StepRecompute({ lesson, t, onQuery }: FigureProps) {
  const [cached, setCached] = useState(false)
  const { tokens } = lesson.fixture
  const n = tokens.length
  const done = t + 1
  const totals = projectionCounts(done)
  const key = lesson.heads[0].keys[0], value = lesson.heads[0].values[0]
  return (
    <>
      <FigureTable testId="attn-fig-recompute" variant="steps" label={`K/V computed at each generation step, ${cached ? 'with' : 'without'} a cache`}>
        <thead>
          <TokenHeader lesson={lesson} t={t} onQuery={onQuery} current="Now" corner={<><span className="arch-attn-dim-en">step</span><span className="arch-attn-dim-zh">第几步</span></>} />
        </thead>
        <tbody>
          {tokens.map((token, r) => {
            const computed = tokens.filter((_, j) => kvCellState(r, j, cached) === 'computed').length
            return (
              <tr key={r} data-testid="attn-recompute-row" data-step={r + 1} data-computed={computed} data-pending={r > t ? 'true' : undefined} data-current={r === t ? 'true' : undefined}>
                <RowHead label={`t${r + 1} ${token}`} sub={`算 ${computed} 个`} />
                {tokens.map((_, j) => {
                  const cell = kvCellState(r, j, cached)
                  return (
                    <td key={j} className="arch-attn-kv" data-state={cell} data-name={`kv:${r + 1}:${j + 1}`}>
                      {cell === 'computed' ? 'K·V' : cell === 'reused' ? '✓' : ''}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </FigureTable>
      <p className="arch-attn-legendline">
        <i className="arch-attn-kv-swatch" data-state="computed" aria-hidden="true" /> K·V = 这一步新算的　<i className="arch-attn-kv-swatch" data-state="reused" aria-hidden="true" /> ✓ = 从缓存里读的，不用算。每一行是生成的一步；灰色的行还没走到。
      </p>
      <TryIt instruction={CACHE_STEP_COPY.recompute.tryIt}>
        <div className="arch-attn-choices" role="group" aria-label="Cache mode">
          <button type="button" className="arch-attn-choice" data-testid="attn-cache-mode" data-mode="none" aria-pressed={!cached} onClick={() => setCached(false)}>
            No cache<span>每一步都重算</span>
          </button>
          <button type="button" className="arch-attn-choice" data-testid="attn-cache-mode" data-mode="cache" aria-pressed={cached} onClick={() => setCached(true)}>
            With cache<span>算一次，存起来</span>
          </button>
        </div>
        <TokenStepper t={t} last={n - 1} onQuery={onQuery} prefix="attn-recompute" />
        <p className="arch-attn-result" data-testid="attn-recompute-total" data-mode={cached ? 'cache' : 'none'} data-steps={done} data-without={totals.without} data-with={totals.with}>
          <b>
            Up to t{done}: no cache {totals.withoutPerStep.join(' + ')} = {totals.without} ｜ with cache {totals.with}
          </b>
          <span>
            写到 {quote(tokens[t])} 为止：不缓存要算 {totals.without} 次「一个 token 的 K/V」，缓存只要 {totals.with} 次。整句 {n} 个 token 是 {triangular(n)} 对 {n}。
          </span>
        </p>
      </TryIt>

      <div className="arch-attn-scroll">
        <table className="arch-attn-matrix is-wide" data-testid="attn-recompute-table" aria-label="K/V computations for longer sequences, without and with a cache">
          <thead>
            <tr>
              <th scope="col">tokens n</th>
              <th scope="col">no cache · n(n+1)/2</th>
              <th scope="col">with cache · n</th>
              <th scope="col">ratio</th>
            </tr>
          </thead>
          <tbody>
            {RECOMPUTE_LENGTHS.map(length => {
              const row = { without: triangular(length), with: length }
              return (
                <tr key={length} data-n={length} data-without={row.without} data-with={row.with}>
                  <th scope="row">{count(length)}</th>
                  <td>{count(row.without)}</td>
                  <td>{count(row.with)}</td>
                  <td>× {count((length + 1) / 2)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="arch-attn-worked" data-testid="attn-cache-valid" data-key={JSON.stringify(key)}>
        <p className="arch-attn-equation">
          <b>{CACHE_LABELS.cacheValid}</b>
        </p>
        <p className="arch-attn-note">{CACHE_LABELS.cacheValidNote}</p>
        <ul className="arch-attn-sums is-terms">
          <li>
            <span>
              <b data-role="k">k</b>({tokens[0]}) · 第 1 步
            </span>
            <span>
              <i data-role="k">{formatVector(key)}</i>
            </span>
          </li>
          <li>
            <span>
              <b data-role="k">k</b>({tokens[0]}) · 第 {done} 步
            </span>
            <span>
              <i data-role="k">{formatVector(key)}</i> · 没有变
            </span>
          </li>
          <li>
            <span>
              <b data-role="v">v</b>({tokens[0]}) · 每一步
            </span>
            <span>
              <i data-role="v">{formatVector(value)}</i>
            </span>
          </li>
        </ul>
        <p className="arch-attn-note">{CACHE_LABELS.cacheValidScope}</p>
      </div>
    </>
  )
}

// ── ③ Prefill and decode ──────────────────────────────────────────────────────────────────────────────────────

function StepPrefill({ lesson, value, min, max, onNumber }: { lesson: ChapterPartProps['lesson']; value: number; min: number; max: number; onNumber: (n: number) => void }) {
  const [prompt, setPrompt] = useEagerNumber(value, onNumber)
  const { tokens } = lesson.fixture
  const n = tokens.length
  const decode = n - prompt
  return (
    <>
      <div className="arch-attn-triangle is-phases" data-testid="attn-prefill-triangle" role="img" aria-label={`Mask triangle: the first ${prompt} rows are filled in one prefill pass, the remaining ${decode} rows are added one per decoded token.`}>
        <p className="arch-attn-triangle-title">Mask triangle · 掩码三角形：前 {prompt} 行一次填满，后面一行一行加</p>
        {tokens.map((token, r) => (
          <div key={r} className="arch-attn-triangle-row" data-testid="attn-prefill-row" data-phase={r < prompt ? 'prefill' : 'decode'} data-visible={r + 1}>
            <span className="arch-attn-triangle-label">
              t{r + 1} {token}
            </span>
            {tokens.map((_, j) => (
              <i key={j} data-state={j > r ? 'blocked' : 'visible'} />
            ))}
            <span className="arch-attn-triangle-now">{r < prompt ? 'Prefill' : `Decode ${r - prompt + 1}`}</span>
          </div>
        ))}
      </div>
      <p className="arch-attn-legendline">
        <i className="arch-attn-phase-swatch" data-phase="prefill" aria-hidden="true" /> Prefill：这几行在同一次计算里填满　<i className="arch-attn-phase-swatch" data-phase="decode" aria-hidden="true" /> Decode：每生成一个 token 加一行
      </p>
      <div className="arch-attn-cache-strip" data-testid="attn-prefill-cache" role="img" aria-label={`KV cache: ${prompt} entries written by prefill, then one more per decode step`}>
        <span className="arch-attn-triangle-title">KV cache · 缓存里的条目</span>
        <span className="arch-attn-cache-entries">
          {tokens.map((token, j) => (
            <span key={j} data-phase={j < prompt ? 'prefill' : 'decode'}>
              {token}
              <small>{j < prompt ? 'prefill' : `+${j - prompt + 1}`}</small>
            </span>
          ))}
        </span>
      </div>
      <TryIt instruction={CACHE_STEP_COPY.prefill.tryIt}>
        <div className="arch-attn-choices">
          <StepperButton testId="attn-prefill-shorter" atEnd={prompt <= min} onStep={() => setPrompt(prompt - 1)}>
            ← Shorter prompt · 提示词短一点
          </StepperButton>
          <StepperButton testId="attn-prefill-longer" atEnd={prompt >= max} onStep={() => setPrompt(prompt + 1)}>
            Longer prompt · 提示词长一点 →
          </StepperButton>
        </div>
        <p className="arch-attn-result" data-testid="attn-prefill-summary" data-prompt={prompt} data-decode={decode} data-prefill-scores={triangular(prompt)}>
          <b>
            Prefill: {prompt} tokens in one pass ｜ Decode: {decode} steps, one row each
          </b>
          <span>
            提示词是 {tokens.slice(0, prompt).map(quote).join(' ')}：Prefill 一次算完 {prompt} 行（{triangular(prompt)} 个分数），写入 {prompt} 条 K/V。之后生成 {tokens.slice(prompt).map(quote).join(' ')}：每一步算 1 行、追加 1 条。
          </span>
        </p>
      </TryIt>
    </>
  )
}

// ── ④ What the cache costs ────────────────────────────────────────────────────────────────────────────────────

function StepCost() {
  const [exponent, setExponent] = useState<number>(CONTEXT_EXPONENTS.default)
  const [concurrency, setConcurrency] = useState<number>(1)
  const config = EXAMPLE_CACHE_CONFIG
  const context = 2 ** exponent
  const perToken = kvBytesPerToken(config)
  const bytes = kvCacheBytes(config, context, concurrency)
  const columns = [context / 2, context, context * 2]
  const lessonElements = kvElementsPerToken(LESSON_CACHE_CONFIG) * 6
  return (
    <>
      <div className="arch-attn-worked" data-testid="attn-cost-example" data-elements={kvElementsPerToken(config)} data-bytes-per-token={perToken}>
        <p className="arch-attn-tags">
          <span className="arch-attn-tag">{CACHE_LABELS.estimate}</span>
          <span className="arch-attn-tag">{CACHE_LABELS.example}</span>
        </p>
        <p className="arch-attn-equation">
          <span>{config.layers} layers</span> × <span>{config.kvHeads} heads</span> × <span>{config.headDim} dims</span> × <span>2 (K and V)</span> = <b data-role="k">{count(kvElementsPerToken(config))}</b> numbers per token
        </p>
        <p className="arch-attn-equation">
          × <span>{config.bytesPerElement} bytes (FP16)</span> = <b data-role="k">{formatBytes(perToken)}</b> per token
        </p>
        <p className="arch-attn-note">{CACHE_LABELS.exampleNote}</p>
      </div>

      <div className="arch-attn-scroll">
        <table className="arch-attn-matrix is-wide" data-testid="attn-cost-grid" aria-label="Cache size by context length and concurrent requests, for the example configuration">
          <thead>
            <tr>
              <th scope="col">requests ↓ · context →</th>
              {columns.map(length => (
                <th key={length} scope="col" data-current={length === context ? 'true' : undefined}>{count(length)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CONCURRENCY_CHOICES.map(requests => (
              <tr key={requests}>
                <th scope="row" data-current={requests === concurrency ? 'true' : undefined}>× {requests}</th>
                {columns.map(length => {
                  const cell = kvCacheBytes(config, length, requests)
                  return (
                    <td key={length} data-testid="attn-cost-cell" data-context={length} data-concurrency={requests} data-bytes={cell} data-current={length === context && requests === concurrency ? 'true' : undefined}>
                      {formatBytes(cell)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="arch-attn-legendline">横着读：上下文翻倍，缓存翻倍。竖着读：请求数乘几，缓存就乘几。</p>

      <TryIt instruction={CACHE_STEP_COPY.cost.tryIt}>
        <div className="arch-attn-controls">
          <label className="arch-attn-control">
            <span>
              Context length · 上下文长度 <strong data-testid="attn-cost-context">{count(context)}</strong> tokens
            </span>
            <input type="range" aria-label="Context length" data-testid="attn-cost-slider" min={CONTEXT_EXPONENTS.min} max={CONTEXT_EXPONENTS.max} step={1} value={exponent} onChange={event => setExponent(Number(event.target.value))} />
          </label>
          <label className="arch-attn-control">
            <span>Concurrent requests · 并发请求数</span>
            <select aria-label="Concurrent requests" data-testid="attn-cost-concurrency" value={concurrency} onChange={event => setConcurrency(Number(event.target.value))}>
              {CONCURRENCY_CHOICES.map(requests => (
                <option key={requests} value={requests}>{requests}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="arch-attn-result" data-testid="attn-cost-result" data-context={context} data-concurrency={concurrency} data-bytes={bytes}>
          <b>
            {count(context)} tokens × {formatBytes(perToken)} × {concurrency} {concurrency === 1 ? 'request' : 'requests'} = {formatBytes(bytes)}
          </b>
          <span>这是按示例配置算出的理论值，只含 K 和 V。</span>
        </p>
        <p className="arch-attn-note" data-testid="attn-cost-lesson" data-elements={lessonElements} data-bytes={kvCacheBytes(LESSON_CACHE_CONFIG, 6)}>
          {CACHE_LABELS.lessonNote} = {lessonElements} 个数（按 FP16 是 {formatBytes(kvCacheBytes(LESSON_CACHE_CONFIG, 6))}）。
        </p>
      </TryIt>
    </>
  )
}

// ── ⑤ So what would you change? ───────────────────────────────────────────────────────────────────────────────

function LeverButton({ id, selected, onSelect }: { id: CostLeverId; selected: CostLeverId; onSelect: (id: CostLeverId) => void }) {
  const lever = COST_LEVERS.find(item => item.id === id)!
  return (
    <button type="button" className="arch-attn-lever" data-testid="attn-lever" data-lever={id} data-kind={lever.kind} aria-pressed={id === selected} onClick={() => onSelect(id)}>
      <b>{lever.symbol}</b>
      <span>{lever.chinese}</span>
    </button>
  )
}

function StepLevers({ state, from, back }: Pick<ChapterPartProps, 'state' | 'from' | 'back'>) {
  const [selected, setSelected] = useState<CostLeverId>('kvheads')
  const lever = COST_LEVERS.find(item => item.id === selected)!
  const button = (id: CostLeverId) => <LeverButton id={id} selected={selected} onSelect={setSelected} />
  return (
    <>
      <div className="arch-attn-levers" data-testid="attn-levers">
        <div className="arch-attn-lever-line" data-kind="storage" role="group" aria-label="Storage: cache size as a product of factors">
          <span className="arch-attn-lever-lhs">
            <b>Storage · 存多少</b>cache size =
          </span>
          {button('tokens')}
          <i aria-hidden="true">×</i>
          {button('layers')}
          <i aria-hidden="true">×</i>
          {button('kvheads')}
          <i aria-hidden="true">×</i>
          {button('entry')}
          <i aria-hidden="true">×</i>
          {button('bytes')}
        </div>
        <div className="arch-attn-lever-line" data-kind="compute" role="group" aria-label="Compute: work per new token">
          <span className="arch-attn-lever-lhs">
            <b>Compute · 每一步读多少</b>work per new token ∝
          </span>
          {button('reads')}
          <i aria-hidden="true">×</i>
          <span className="arch-attn-lever-fixed">heads</span>
        </div>
      </div>
      <TryIt instruction={CACHE_STEP_COPY.levers.tryIt}>
        <div className="arch-attn-worked" data-testid="attn-lever-panel" data-lever={lever.id} data-kind={lever.kind} data-families={lever.families.join(' ')}>
          <p className="arch-attn-equation">
            <b>
              {lever.symbol} · {lever.chinese}
            </b>{' '}
            <span className="arch-attn-tag">{lever.kind === 'storage' ? 'Storage · 占内存' : 'Compute · 占计算，不占内存'}</span>
          </p>
          <p className="arch-attn-note">
            {lever.line}
            {lever.id === 'bytes' && (
              <>
                {' '}
                <Concept id="low-bit">FP8 / low-bit formats</Concept>
              </>
            )}
          </p>
          <div className="arch-attn-onward">
            {lever.families.map(id => {
              const family = getFamily(id), heading = LESSON_STEP_HEADINGS[id]
              return (
                <Link key={id} className="arch-attn-button" data-testid="attn-lever-family" data-family={id} to={lessonPath(atStep(state, 3, familyStep(id)), from, back)}>
                  {family.letter} · {heading.title} <span>{heading.chinese} →</span>
                </Link>
              )
            })}
            {lever.families.length === 0 && <span className="arch-attn-note">No family in chapter 3 changes this · 第 3 章没有改这一项的机制</span>}
          </div>
        </div>
      </TryIt>
      <div className="arch-attn-closing" data-testid="attn-closing">
        <h4>
          {CACHE_CLOSING.recapLabel} <span>{CACHE_CLOSING.recapChinese}</span>
        </h4>
        <ol className="arch-attn-recap" data-testid="attn-recap">
          {CACHE_STEP_IDS.map((id: CacheStepId) => (
            <li key={id}>
              <b>{LESSON_STEP_HEADINGS[id].title}</b>
              <span>{CACHE_STEP_COPY[id].recap}</span>
            </li>
          ))}
        </ol>
        <div className="arch-attn-onward">
          <Link className="arch-attn-button is-primary" data-testid="attn-next-chapter" to={lessonPath(atStep(state, 3, 1), from, back)}>
            {CACHE_CLOSING.nextLabel} <span>{CACHE_CLOSING.nextChinese} →</span>
          </Link>
        </div>
      </div>
    </>
  )
}

// ── Formula block ─────────────────────────────────────────────────────────────────────────────────────────────

/** The cache-size formula in the lesson's formula style. `levers` names the factors as the buttons of step 5 do. */
function CostFormula({ levers = false }: { levers?: boolean }) {
  const sym = (text: string, role?: 'k' | 'v' | 'weight') => (
    <span className="arch-attn-sym is-upright" data-role={role} data-lit="true">{text}</span>
  )
  const op = (text: string) => <span className="arch-attn-sym is-upright" data-lit="false">{text}</span>
  return (
    <div className="arch-attn-formula-strip" data-testid="attn-cost-formula">
      <div className="arch-attn-formula-line is-words" role="math" aria-label="Cache size equals tokens times layers times K V heads times head dimension times two, times bytes per number, times concurrent requests.">
        {sym('cache')}{op('=')}{sym(levers ? 'tokens kept' : 'tokens')}{op('×')}{sym('layers')}{op('×')}{sym(levers ? 'KV heads' : 'heads')}{op('×')}{sym('head_dim')}{op('×')}{sym('2', 'k')}{op('×')}{sym('bytes')}{op('×')}{sym('requests')}
      </div>
      <p className="arch-attn-formula-caption">
        <b>This step · 这一步：</b>
        {levers ? '式子里的每一项都是一个可以动的地方；另有一条「每一步读多少」的式子，管的是计算。' : '2 = 一个 K 加一个 V；每个 token、每一层、每个 head 各存一份。'}
      </p>
    </div>
  )
}

function instance(id: CacheStepId, props: ChapterPartProps): string {
  const { lesson, state } = props
  const { tokens } = lesson.fixture
  const t = state.q - 1
  switch (id) {
    case 'generate':
      return `新 token ${tokens[t]}：1 个 q，要用 ${t + 1} 个 k 和 ${t + 1} 个 v`
    case 'recompute':
      return `写到 t${t + 1}：不缓存算 ${triangular(t + 1)} 次，缓存算 ${t + 1} 次`
    case 'prefill': {
      const prompt = state.n ?? 0
      return `Prefill 一次算 ${prompt} 行；Decode ${tokens.length - prompt} 步，每步 1 行`
    }
    case 'cost':
      return `${EXAMPLE_CACHE_CONFIG.layers} × ${EXAMPLE_CACHE_CONFIG.kvHeads} × ${EXAMPLE_CACHE_CONFIG.headDim} × 2 = ${count(kvElementsPerToken(EXAMPLE_CACHE_CONFIG))} numbers per token`
    case 'levers':
      return '存多少 = token 数 × 层数 × K/V 份数 × 每份大小 × 每个数的字节数'
  }
}

export default function CacheChapter(props: ChapterPartProps) {
  const { part, lesson, state, step, onQuery, onNumber, from } = props
  const id = step.id
  if (!isCacheStep(id)) return null
  const copy = CACHE_STEP_COPY[id]
  const t = state.q - 1

  if (part === 'explain') {
    return (
      <p>
        <RichText text={copy.explanation} />
      </p>
    )
  }
  if (part === 'formula') {
    return (
      <>
        {id === 'cost' || id === 'levers' ? <CostFormula levers={id === 'levers'} /> : <LessonFormula focus={step.formula} />}
        <p className="arch-attn-instance" data-testid="attn-formula-instance">
          <b>With this step's numbers · 代入这一步的数</b>
          <code>{instance(id, props)}</code>
        </p>
        <dl className="arch-attn-shapes" data-testid="attn-shapes">
          <div>
            <dt>Counts · 数量</dt>
            <dd>
              {copy.shapes.map(shape => (
                <code key={shape}>{shape}</code>
              ))}
            </dd>
          </div>
          <div>
            <dt>Real models · 真实模型</dt>
            <dd>{copy.realSize}</dd>
          </div>
        </dl>
        <RoleLegend />
      </>
    )
  }
  switch (id) {
    case 'generate':
      return <StepGenerate lesson={lesson} t={t} onQuery={onQuery} />
    case 'recompute':
      return <StepRecompute lesson={lesson} t={t} onQuery={onQuery} />
    case 'prefill':
      return <StepPrefill lesson={lesson} value={state.n ?? step.number!.default} min={step.number!.min} max={step.number!.max} onNumber={onNumber} />
    case 'cost':
      return <StepCost />
    case 'levers':
      return <StepLevers state={state} from={from} back={props.back} />
  }
}
