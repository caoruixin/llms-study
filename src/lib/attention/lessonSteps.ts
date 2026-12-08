// Step model of the Guided lesson: which steps exist, what each highlights, and how a URL maps to a step.
// Pure: no React, no router. The copy for each step lives in src/data/attentionLesson.ts.
import type { STAGES } from './engine'
import { LESSON_FIXTURE } from './lesson'

export const LESSON_STEP_IDS = ['tokens', 'qkv', 'score', 'mask', 'weights', 'output', 'heads'] as const
export type LessonStepId = (typeof LESSON_STEP_IDS)[number]

/** A highlightable part of `Attention(Q,K,V) = softmax(QKᵀ/√d + mask) · V` (plus the multi-head line). */
export type FormulaPart = 'inputs' | 'q' | 'k' | 'v' | 'scale' | 'mask' | 'softmax' | 'sum' | 'multihead'
export type LabStage = (typeof STAGES)[number]

export interface LessonStepModel {
  id: LessonStepId
  /** The formula parts this step is about; everything else in the strip is dimmed. */
  formula: readonly FormulaPart[]
  /** The Lab stage where the same computation happens, so the Lab's vocabulary is pre-taught. */
  labStage: LabStage
}

export interface LessonChapter {
  /** 1-based, as in the `lesson` URL param. */
  id: number
  /** False for a chapter that is announced but not written yet. */
  available: boolean
  steps: readonly LessonStepModel[]
}

export const LESSON_CHAPTERS: readonly LessonChapter[] = [
  {
    id: 1,
    available: true,
    steps: [
      { id: 'tokens', formula: ['inputs'], labStage: 'Project' },
      { id: 'qkv', formula: ['q', 'k', 'v'], labStage: 'Project' },
      { id: 'score', formula: ['q', 'k'], labStage: 'Score' },
      { id: 'mask', formula: ['mask'], labStage: 'Score' },
      { id: 'weights', formula: ['scale', 'softmax'], labStage: 'Score' },
      { id: 'output', formula: ['sum', 'v'], labStage: 'Aggregate' },
      { id: 'heads', formula: ['multihead'], labStage: 'Output' },
    ],
  },
  // Chapter 2 ("Why a KV cache") is announced at the end of chapter 1 and not written yet.
  { id: 2, available: false, steps: [] },
]

/**
 * The Lab frame "Open this in the Lab" links to: the Score stage of the Lab's last token, where every earlier
 * token is visible. Restated here (the Guide does not load the Lab engine) and pinned to it by lessonSteps.test.ts.
 */
export const LESSON_LAB_LINK = { mechanism: 'mha', frame: 45 } as const

export const LESSON_TOKEN_COUNT = LESSON_FIXTURE.tokens.length
export const LESSON_HEAD_COUNT = LESSON_FIXTURE.heads.length

/** All 1-based except `h`, matching what the page prints: chapter 1, step 3, token t5, head H0. */
export interface LessonState {
  lesson: number
  step: number
  /** Query token, 1…6. */
  q: number
  /** Head, 0…3. */
  h: number
}

export const DEFAULT_LESSON_STATE: LessonState = { lesson: 1, step: 1, q: LESSON_FIXTURE.showcaseQuery + 1, h: 0 }

export function chapterOf(lesson: number): LessonChapter {
  return LESSON_CHAPTERS.find(chapter => chapter.id === lesson && chapter.available) ?? LESSON_CHAPTERS[0]
}

type RawValue = string | number | null | undefined
/** A whole number from a URL value, or null. `3`, `'3'`, `'-1'` → a number; `'3.5'`, `'abc'`, `''` → null. */
function parseWhole(value: RawValue): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null
  if (typeof value !== 'string' || !/^-?\d{1,6}$/.test(value)) return null
  return Number(value)
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/**
 * A valid state from whatever the URL holds. A value that is not a whole number falls back to the default; a
 * whole number outside the range is pulled to the nearest valid value (step=99 → the last step). A chapter that
 * does not exist yet falls back to chapter 1.
 */
export function clampLessonState(raw: Partial<Record<keyof LessonState, RawValue>>): LessonState {
  const requested = parseWhole(raw.lesson)
  const chapter = requested === null ? LESSON_CHAPTERS[0] : chapterOf(requested)
  const pick = (value: RawValue, fallback: number, min: number, max: number) => {
    const parsed = parseWhole(value)
    return parsed === null ? fallback : clamp(parsed, min, max)
  }
  return {
    lesson: chapter.id,
    step: pick(raw.step, DEFAULT_LESSON_STATE.step, 1, chapter.steps.length),
    q: pick(raw.q, DEFAULT_LESSON_STATE.q, 1, LESSON_TOKEN_COUNT),
    h: pick(raw.h, DEFAULT_LESSON_STATE.h, 0, LESSON_HEAD_COUNT - 1),
  }
}

export function readLessonState(params: URLSearchParams): LessonState {
  return clampLessonState({ lesson: params.get('lesson'), step: params.get('step'), q: params.get('q'), h: params.get('h') })
}

/**
 * Writes a state into a copy of `params`. `lesson` and `step` are always written (`lesson` is what marks a Guide
 * URL); `q` and `h` only when they differ from the default, so the common links stay short. Other params are kept.
 */
export function writeLessonState(params: URLSearchParams, state: LessonState): URLSearchParams {
  const next = new URLSearchParams(params)
  const valid = clampLessonState(state)
  next.set('lesson', String(valid.lesson))
  next.set('step', String(valid.step))
  if (valid.q === DEFAULT_LESSON_STATE.q) next.delete('q')
  else next.set('q', String(valid.q))
  if (valid.h === DEFAULT_LESSON_STATE.h) next.delete('h')
  else next.set('h', String(valid.h))
  return next
}

/** The state one step back (-1) or forward (+1). At either end the same state object is returned. */
export function nextLessonStep(state: LessonState, direction: -1 | 1): LessonState {
  const total = chapterOf(state.lesson).steps.length
  const step = clamp(state.step + direction, 1, total)
  return step === state.step ? state : { ...state, step }
}

export interface LessonProgress {
  chapter: LessonChapter
  step: LessonStepModel
  /** 1-based position and count, for "Step 3 of 7". */
  position: number
  total: number
  isFirst: boolean
  isLast: boolean
}

export function lessonProgress(state: LessonState): LessonProgress {
  const chapter = chapterOf(state.lesson)
  const total = chapter.steps.length
  const position = clamp(state.step, 1, total)
  return { chapter, step: chapter.steps[position - 1], position, total, isFirst: position === 1, isLast: position === total }
}
