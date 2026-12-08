// The six families of chapter 3 of the Guided lesson ("How attention evolved"): the 13 Lab mechanisms grouped by
// the problem each one solves. Pure and light: no React, no router, and — like routeState.ts — no import of the Lab
// engine, because the evolution tab and the reference table import this module to build their "Explain" links.
//
// The grouping is the Lab's own caption grouping (src/data/attentionCaptions.ts `CAPTION_FAMILY`): one lesson family
// per caption family, with the same members. families.test.ts pins that, and that every mechanism belongs to exactly
// one family. The copy for each family lives in src/data/attentionFamilies.ts.
import type { MechanismId } from '../../data/architectureTypes'
import type { CaptionFamily } from '../../data/attentionCaptions'
import { guideHref } from './routeState'

export const FAMILY_IDS = ['share', 'latent', 'window', 'sparse', 'summaries', 'state'] as const
export type FamilyId = (typeof FAMILY_IDS)[number]

/** Chapter of the Guided lesson that holds the family steps (the `lesson` URL param). */
export const FAMILY_CHAPTER = 3

export interface LessonFamily {
  id: FamilyId
  /** A … F, as printed on the family map. */
  letter: string
  /** The Lab caption family with the same members. */
  captionFamily: CaptionFamily
  /** Members in teaching order. The share family starts with the chapter-1 baseline, MHA. */
  mechanisms: readonly MechanismId[]
  /** The mechanism a family step shows when the URL names none. */
  defaultMechanism: MechanismId
  /** Whether the lesson recomputes real numbers for this family, or shows structure and storage accounting only. */
  numbers: 'recomputed' | 'structure'
}

export const LESSON_FAMILIES: readonly LessonFamily[] = [
  { id: 'share', letter: 'A', captionFamily: 'dense', mechanisms: ['mha', 'mqa', 'gqa'], defaultMechanism: 'gqa', numbers: 'recomputed' },
  { id: 'latent', letter: 'B', captionFamily: 'latent', mechanisms: ['mla'], defaultMechanism: 'mla', numbers: 'structure' },
  { id: 'window', letter: 'C', captionFamily: 'windowed', mechanisms: ['swa'], defaultMechanism: 'swa', numbers: 'recomputed' },
  { id: 'sparse', letter: 'D', captionFamily: 'sparse', mechanisms: ['dsa', 'qsa', 'msa'], defaultMechanism: 'dsa', numbers: 'recomputed' },
  { id: 'summaries', letter: 'E', captionFamily: 'compressed', mechanisms: ['csa', 'hca', 'csa2'], defaultMechanism: 'csa', numbers: 'structure' },
  { id: 'state', letter: 'F', captionFamily: 'recurrent', mechanisms: ['gdn', 'kda'], defaultMechanism: 'gdn', numbers: 'structure' },
]

/** The baseline every family is compared with: plain multi-head attention, the picture of chapter 1. */
export const BASELINE_MECHANISM: MechanismId = 'mha'

export function getFamily(id: FamilyId): LessonFamily {
  return LESSON_FAMILIES.find(family => family.id === id)!
}

export function isFamilyId(value: string | null | undefined): value is FamilyId {
  return FAMILY_IDS.includes(value as FamilyId)
}

/** The family a mechanism belongs to. Every one of the 13 mechanisms has exactly one. */
export function familyOf(mechanism: MechanismId): LessonFamily {
  const family = LESSON_FAMILIES.find(item => item.mechanisms.includes(mechanism))
  if (!family) throw new Error(`No lesson family for mechanism ${mechanism}`)
  return family
}

/**
 * 1-based step of a family inside chapter 3: step 1 is the overview, the families follow in `FAMILY_IDS` order, and
 * a recap closes the chapter. lessonSteps.ts builds the chapter from the same list; lessonSteps.test.ts pins both.
 */
export function familyStep(id: FamilyId): number {
  return FAMILY_IDS.indexOf(id) + 2
}

/**
 * Router path of the Guide step that explains a mechanism: its family step, with the mechanism selected.
 * `from` is the catalog model the link belongs to; `back` is the evolution tab's state to return to.
 */
export function familyHref(mechanism: MechanismId, options: { from?: string; back?: string } = {}): string {
  return guideHref({ lesson: FAMILY_CHAPTER, step: familyStep(familyOf(mechanism).id), m: mechanism, from: options.from, back: options.back })
}

/**
 * The cache a sparse-read mechanism is built on, as the Lab engine implements it: DSA reads an MLA-style latent
 * cache, QSA and MSA a GQA-style grouped K/V cache. Their per-token storage is "the base's, plus an Indexer K" —
 * which is why they store less than plain MHA although sparse reading itself saves no storage. The same pairs as
 * the Lab captions' `CAPTION_BASES`; families.test.ts pins both that and the engine's accounting.
 */
export const FAMILY_BASES: Partial<Record<MechanismId, MechanismId>> = { dsa: 'mla', qsa: 'gqa', msa: 'gqa' }

/**
 * Rows of a family's storage table: the MHA baseline, then each mechanism of the family — preceded, the first time
 * it is needed, by the mechanism it is built on (so the base and what is added on top of it sit next to each other).
 */
export function familyTableRows(id: FamilyId): MechanismId[] {
  const rows: MechanismId[] = [BASELINE_MECHANISM]
  for (const mechanism of getFamily(id).mechanisms) {
    const base = FAMILY_BASES[mechanism]
    if (base && !rows.includes(base)) rows.push(base)
    if (!rows.includes(mechanism)) rows.push(mechanism)
  }
  return rows
}

/**
 * The mechanism a storyline beat's "Explain" link opens: the one the beat introduces. A beat's Lab hand-off is
 * "the earlier mechanism, compared with the new one" (`mechanism` + `compare`), so the new one is `compare` when
 * there is one. Null for a beat with no Lab hand-off. families.test.ts pins the family each beat lands on.
 */
export function explainTarget(lab: { mechanism: MechanismId; compare?: MechanismId } | undefined): MechanismId | null {
  return lab ? lab.compare ?? lab.mechanism : null
}

/**
 * The Lab frame each "Open in the Lab" link lands on: the last token (t8, so the whole sentence is in the cache) at
 * the stage where that mechanism's own idea is on screen. Frame = token × 6 + stage. Never an empty stage
 * (`EMPTY_STAGES`), which families.test.ts checks against the Lab's caption data and the engine's stage count.
 */
export const FAMILY_LAB_STAGE: Record<MechanismId, { stage: number; why: string }> = {
  mha: { stage: 3, why: 'Score：4 行缓存、4 行权重' },
  mqa: { stage: 3, why: 'Score：1 行缓存、4 行权重' },
  gqa: { stage: 3, why: 'Score：2 行缓存、4 行权重' },
  mla: { stage: 3, why: 'Score：直接对 latent 打分' },
  swa: { stage: 1, why: 'Prepare Memory：窗口外的一列被淘汰' },
  dsa: { stage: 2, why: 'Route：索引器挑出 Top-K' },
  qsa: { stage: 2, why: 'Route：索引器按块挑选' },
  msa: { stage: 2, why: 'Route：每个 KV 组各挑各的块' },
  csa: { stage: 1, why: 'Prepare Memory：凑满一块，压成摘要' },
  hca: { stage: 1, why: 'Prepare Memory：凑满一块，压成摘要' },
  csa2: { stage: 2, why: 'Route：Full / Reindex / Reuse 三种层' },
  gdn: { stage: 4, why: 'Write：把没记住的部分写进状态' },
  kda: { stage: 4, why: 'Write：把没记住的部分写进状态' },
}

/** Restated from engine.ts (`TOKENS.length`, `PHASES`); pinned to it by families.test.ts. */
const LAB_TOKENS = 8
const LAB_PHASES = 6

export function familyLabFrame(mechanism: MechanismId): number {
  return (LAB_TOKENS - 1) * LAB_PHASES + FAMILY_LAB_STAGE[mechanism].stage
}
