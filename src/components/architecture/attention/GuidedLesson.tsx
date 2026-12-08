import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LESSON_CLOSING, LESSON_INTRO, LESSON_NAV, LESSON_STEP_COPY, LESSON_YOU_ARE_HERE, type LessonText } from '../../../data/attentionLesson'
import { LESSON_FIXTURE, buildLesson, formatNumber, formatTrimmed, formatVector, type Lesson } from '../../../lib/attention/lesson'
import { LESSON_LAB_LINK, lessonProgress, nextLessonStep, readLessonState, writeLessonState, type LessonState, type LessonStepId } from '../../../lib/attention/lessonSteps'
import { GUIDE_PARAMS, labHref, withoutOtherMode } from '../../../lib/attention/routeState'
import { resolveShortcut } from '../../../lib/attention/shortcuts'
import { Concept } from '../Term'
import LessonFormula, { RoleLegend } from './LessonFormula'
import { StepHeads, StepMask, StepOutput, StepQkv, StepScore, StepTokens, StepWeights, type GuessState } from './lessonFigures'

/** Height reserved for the app's sticky top bar (App.tsx); matches `scroll-margin-top` of the step heading. */
const STICKY_HEADER_CLEARANCE = 64

function RichText({ text }: { text: LessonText }) {
  return (
    <>
      {text.map((part, index) => (typeof part === 'string' ? <span key={index}>{part}</span> : <Concept key={index} id={part.concept}>{part.text}</Concept>))}
    </>
  )
}

/** This step's formula with the lesson's own numbers in it. */
function instanceLine(lesson: Lesson, id: LessonStepId, t: number, h: number): string {
  const { tokens, embeddings } = lesson.fixture
  const head = lesson.heads[0]
  const row = head.rows[t]
  const token = tokens[t]
  const visible = (values: readonly number[]) => values.slice(0, t + 1)
  switch (id) {
    case 'tokens':
      return `x(${token}) = ${formatVector(embeddings[t])}`
    case 'qkv':
      return `q(${token}) = W_Q · x = ${formatVector(row.q)}`
    case 'score': {
      const top = row.raw.indexOf(Math.max(...row.raw))
      return `q(${token}) · k(${tokens[top]}) = ${formatTrimmed(row.raw[top])}`
    }
    case 'mask':
      return t === tokens.length - 1 ? `${token} 是最后一个词：没有分数被挡住` : `score(${token} → ${tokens[t + 1]}) = ${formatTrimmed(row.raw[t + 1])} → −∞`
    case 'weights':
      return `softmax([${visible(row.scaled).map(value => formatTrimmed(value, 1, 3)).join(', ')}]) = ${formatVector(visible(row.weights), 2)}`
    case 'output':
      return `output(${token}) = ${formatVector(row.output, 2)}`
    case 'heads':
      return `Wᴼ · Concat = ${formatVector(lesson.merges[t].output, 2)}（H${h} 的输出 ${formatVector(lesson.heads[h].rows[t].output, 2)}）`
  }
}

export default function GuidedLesson() {
  const [params, setParams] = useSearchParams()
  const state = useMemo(() => readLessonState(params), [params])
  const lesson = useMemo(() => buildLesson(LESSON_FIXTURE), [])
  const progress = lessonProgress(state)
  const { step, position, total, isFirst, isLast } = progress
  const copy = LESSON_STEP_COPY[step.id]
  const t = state.q - 1
  const [guess, setGuess] = useState<GuessState>({ revealed: false, guess: null })

  // The lesson's state lives in the URL. In-mode changes replace the entry, so Back leaves the lesson in one step.
  const commit = useCallback((next: LessonState) => {
    setParams(current => withoutOtherMode(writeLessonState(current, next), 'guide'), { replace: true })
  }, [setParams])

  // A URL with an out-of-range or malformed lesson param is rewritten to the state it actually shows, so the
  // address bar, a reload and a copied link all agree with the page.
  const malformed = GUIDE_PARAMS.some(key => params.has(key) && params.get(key) !== String(state[key]))
  useEffect(() => {
    if (malformed) commit(state)
  }, [malformed, commit, state])

  // After a step change the heading takes focus, so keyboard and screen-reader users land at the start of the
  // new step. The page scrolls only when that heading is off screen.
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  const goToStep = useCallback((next: LessonState) => {
    if (next.step === state.step) return
    focusHeading.current = true
    commit(next)
  }, [commit, state.step])
  useEffect(() => {
    if (!focusHeading.current) return
    focusHeading.current = false
    const heading = headingRef.current
    if (!heading) return
    heading.focus({ preventScroll: true })
    // "Off screen" includes being under the app's sticky header; the heading's scroll-margin-top clears it.
    const box = heading.getBoundingClientRect()
    if (box.top < STICKY_HEADER_CLEARANCE || box.bottom > window.innerHeight) heading.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [state.step])

  // ← / → anywhere on the tab, except where a control owns the arrow keys (see shortcuts.ts).
  const latest = useRef({ state, goToStep, isFirst, isLast })
  latest.current = { state, goToStep, isFirst, isLast }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const now = latest.current
      const action = resolveShortcut(
        { key: event.key, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, defaultPrevented: event.defaultPrevented, isComposing: event.isComposing, target: event.target instanceof Element ? event.target : null },
        { active: true, canPrev: !now.isFirst, canNext: !now.isLast },
      )
      if (!action) return
      event.preventDefault()
      now.goToStep(nextLessonStep(now.state, action === 'next' ? 1 : -1))
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const setQuery = (index: number) => commit({ ...state, q: index + 1 })
  const setHead = (index: number) => commit({ ...state, h: index })
  const figure = { lesson, t, onQuery: setQuery }
  const stepLabel = `Step ${position} of ${total}`

  return (
    <section className="arch-attn-lesson" aria-label="Guided lesson" data-testid="attn-guide" data-step={position} data-step-id={step.id} data-query={state.q} data-head={state.h}>
      <header className="arch-attn-intro">
        <div>
          <span className="arch-attn-eyebrow">{LESSON_INTRO.eyebrow}</span>
          <h2>
            {LESSON_INTRO.title} <span>{LESSON_INTRO.chinese}</span>
          </h2>
          <p>{LESSON_INTRO.lead}</p>
        </div>
        <div className="arch-attn-sentence" data-testid="attn-sentence">
          <span className="arch-attn-eyebrow">{LESSON_INTRO.sentenceLabel.toUpperCase()}</span>
          <p className="arch-attn-sentence-text" lang="zh">
            {lesson.fixture.tokens.map((token, j) => (
              <span key={j} data-query={j === t ? 'true' : undefined}>{token}</span>
            ))}
          </p>
          <p className="arch-attn-sentence-gloss">{lesson.fixture.gloss}</p>
          <p className="arch-attn-sentence-note">{LESSON_INTRO.sentenceNote}</p>
        </div>
      </header>

      <p className="arch-attn-fidelity" data-testid="attn-fidelity">
        <b>{LESSON_INTRO.fidelityLabel}</b> · {LESSON_INTRO.fidelity}
      </p>

      <div className="arch-attn-here" data-testid="attn-you-are-here">
        <span className="arch-attn-here-label">
          <b>{LESSON_YOU_ARE_HERE.label}</b> · {LESSON_YOU_ARE_HERE.chinese}
        </span>
        <ol className="arch-attn-here-flow">
          {LESSON_YOU_ARE_HERE.blocks.map(block => (
            <li key={block.id} data-current={block.current ? 'true' : undefined} aria-current={block.current ? 'true' : undefined}>
              <b>{block.english}</b>
              <span>{block.chinese}</span>
              {block.current && <em>▲ here</em>}
            </li>
          ))}
        </ol>
        <span className="arch-attn-here-repeat">{LESSON_YOU_ARE_HERE.repeat}</span>
        <Link className="arch-attn-link" to="/architecture?tab=transformer" data-testid="attn-transformer-link" onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
          {LESSON_YOU_ARE_HERE.link} →
        </Link>
      </div>

      <nav className="arch-attn-rail" aria-label={LESSON_NAV.railLabel} data-testid="attn-rail">
        <ol>
          {progress.chapter.steps.map((item, index) => {
            const current = index + 1 === position
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="arch-attn-rail-step"
                  data-testid="attn-rail-step"
                  data-step={index + 1}
                  data-done={index + 1 < position ? 'true' : undefined}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`Step ${index + 1}: ${LESSON_STEP_COPY[item.id].title}`}
                  onClick={() => goToStep({ ...state, step: index + 1 })}
                >
                  <b>{index + 1}</b>
                  <span>{LESSON_STEP_COPY[item.id].rail}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <p className="arch-attn-sr" aria-live="polite" data-testid="attn-live">
        {stepLabel}: {copy.title}
      </p>

      <article className="arch-attn-step" data-testid="attn-step" data-step={position} data-step-id={step.id}>
        <header className="arch-attn-step-head">
          <span className="arch-attn-progress" data-testid="attn-progress">{stepLabel}</span>
          <h3 ref={headingRef} tabIndex={-1} data-testid="attn-step-title">
            {copy.title} <span>{copy.chinese}</span>
          </h3>
          <p className="arch-attn-lab-stage" data-testid="attn-lab-stage" data-stage={step.labStage}>
            In the Lab this is the <b>{step.labStage}</b> stage · {copy.labNote}
          </p>
        </header>

        {/* DOM order is the reading order (explanation, formula, then the interactive picture and Prev / Next).
            On wide screens the picture sits on the left; on narrow ones the formula moves below Prev / Next. */}
        <div className="arch-attn-step-body">
          <div className="arch-attn-side">
            <section className="arch-attn-explain" aria-label="Explanation" data-testid="attn-explanation">
              <span className="arch-attn-eyebrow">IN PLAIN WORDS · 说明</span>
              <p>
                <RichText text={copy.explanation} />
              </p>
            </section>
            <section className="arch-attn-formula" aria-label="Formula" data-testid="attn-formula">
              <span className="arch-attn-eyebrow">FORMULA · 公式</span>
              <LessonFormula focus={step.formula} />
              <p className="arch-attn-instance" data-testid="attn-formula-instance">
                <b>With this step's numbers · 代入这一步的数</b>
                <code>{instanceLine(lesson, step.id, t, state.h)}</code>
              </p>
              <dl className="arch-attn-shapes" data-testid="attn-shapes">
                <div>
                  <dt>Shapes · 形状</dt>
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
            </section>
          </div>

          <div className="arch-attn-main">
            <section className="arch-attn-figure" aria-label="Picture" data-testid="attn-figure" data-step-id={step.id}>
              <span className="arch-attn-eyebrow">PICTURE · 图</span>
              {step.id === 'tokens' && <StepTokens {...figure} />}
              {step.id === 'qkv' && <StepQkv {...figure} />}
              {step.id === 'score' && <StepScore {...figure} guess={guess} onGuess={setGuess} />}
              {step.id === 'mask' && <StepMask {...figure} />}
              {step.id === 'weights' && <StepWeights {...figure} />}
              {step.id === 'output' && <StepOutput {...figure} />}
              {step.id === 'heads' && (
                <StepHeads
                  {...figure}
                  h={state.h}
                  onHead={setHead}
                  labLink={
                    <Link className="arch-attn-button is-primary" to={labHref(LESSON_LAB_LINK.mechanism, { frame: LESSON_LAB_LINK.frame })} data-testid="attn-open-lab" onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
                      {LESSON_CLOSING.labLink} <span>{LESSON_CLOSING.labLinkChinese} →</span>
                    </Link>
                  }
                  nextChapter={
                    <span className="arch-attn-button is-disabled" aria-disabled="true" data-testid="attn-next-chapter">
                      {LESSON_CLOSING.nextLabel} <span>{LESSON_CLOSING.nextChinese} ({LESSON_CLOSING.nextStatus})</span>
                    </span>
                  }
                />
              )}
            </section>

            <div className="arch-attn-nav" data-testid="attn-nav">
              <button type="button" className="arch-attn-button" data-testid="attn-prev" disabled={isFirst} onClick={() => goToStep(nextLessonStep(state, -1))}>
                ← {LESSON_NAV.prev}
              </button>
              <span className="arch-attn-nav-progress">{stepLabel}</span>
              <button type="button" className="arch-attn-button is-primary" data-testid="attn-next" disabled={isLast} onClick={() => goToStep(nextLessonStep(state, 1))}>
                {LESSON_NAV.next} →
              </button>
              <span className="arch-attn-hint" data-testid="attn-key-hint">
                <kbd>←</kbd> <kbd>→</kbd> {LESSON_NAV.hint.replace('← → ', '')} · {LESSON_NAV.hintChinese}
              </span>
            </div>
          </div>
        </div>
      </article>

      <details className="arch-attn-details arch-attn-about" data-testid="attn-about">
        <summary>{LESSON_INTRO.aboutLabel}</summary>
        <ul>
          {LESSON_INTRO.about.map(line => (
            <li key={line}>{line}</li>
          ))}
          <li>
            √d = √{lesson.d} = {formatNumber(lesson.scale, 0)}；矩阵按列向量写法 y = W·x；六个 token、四个 head、每个 head 四维。
          </li>
        </ul>
      </details>
    </section>
  )
}
