import type { FamilyId, VendorId } from './architectureVendors'
export type MechanismId = 'mha' | 'mqa' | 'gqa' | 'mla' | 'dsa' | 'qsa' | 'msa' | 'swa' | 'csa' | 'hca' | 'gdn' | 'kda' | 'csa2'
export type TermId = MechanismId | 'ced' | 'rope' | 'moe' | 'mtp' | 'dspark' | 'engram' | 'ngram' | 'gr' | 'mhc' | 'attnres' | 'ssm' | 'kv-sharing' | 'state' | 'indexer'
export interface ArchitectureTerm {
  id: TermId
  short: string
  english: string
  chinese: string
  explanation: string
  sourceUrl: string
}
export type AxisId = 'topology' | 'input' | 'position' | 'attention' | 'residual' | 'ffn' | 'decoding' | 'training'
export interface SourceRef {
  id: string
  title: string
  url: string
  locator: string
  verifiedOn: string
}
export interface ArchitectureChange {
  axis: AxisId
  label: string
  terms: TermId[]
  explanation: string
  implication: string
  sourceIds: string[]
  disclosed: boolean
  /**
   * Authored override of the term-set diff against this model's DEFAULT baseline (its predecessor, or the Classic
   * Transformer when it has none). Joined from `architectureStories.ts`; see `src/lib/evolution/axisDiff.ts`.
   */
  delta?: AxisDelta
  /**
   * Terms on this axis that are OUR taxonomy mapping (from config fields, head counts or identity with a predecessor),
   * not a name the vendor uses for this model. When set, `explanation` must say so in one plain sentence
   * (「本目录的分类」) and name the basis. Vendor-stated terms are simply not listed here.
   */
  classified?: TermId[]
}
/** Status of one axis against a baseline, as authored by a reviewer when the term sets alone would mislead. */
export interface AxisDelta {
  status: 'new' | 'changed' | 'same'
  /** Short English badge for a change that has no TermId of its own (for example "IndexShare", "Vision"). */
  badge?: string
  /** Replaces the term-set result when given (use `[]` to say "nothing was introduced / dropped"). */
  introduced?: TermId[]
  removed?: TermId[]
  /** One plain Chinese sentence saying what the entry states, shown next to the status. */
  note: string
}
/**
 * How `predecessorId` relates to the model. `predecessorId` is a comparison baseline, not always true lineage:
 * `successor` = next generation of the same line (solid edge); `variant` = another size / modality of the same
 * architecture; `new-base` = a newly designed base compared against the older model; `refresh` = same architecture,
 * new weights. The last three draw dashed.
 */
export type PredecessorKind = 'successor' | 'variant' | 'new-base' | 'refresh'
/** Learner-facing narrative for one model. Authored in `architectureStories.ts`, strictly from the entry's own facts. */
export interface ModelStory {
  what: string
  why: string
  caveat?: string
  /** Overrides the computed "+TERM" badges (max 2). */
  headline?: TermId[]
}
export interface BenchmarkEvidence {
  id: string
  metric: string
  value: number
  unit: string
  baseline: string
  baselineValue?: number
  kind: 'model' | 'ablation' | 'runtime' | 'architecture'
  conditions: string
  sourceId: string
  locator: string
}
export interface ArchitectureParameters {
  backboneB: number | null
  activeB: number | null
  prefillActiveB?: number
  decodeActiveB?: number
  lookupB?: number
  predictionHeadB?: number
  note?: string
}
export interface ArchitectureModel {
  id: string
  legacyModelId?: string
  family: FamilyId
  name: string
  vendorId: VendorId // derived from `family` through FAMILIES; never authored per entry
  vendor: string // vendor display name, derived from `vendorId`
  released: string // YYYY-MM or YYYY-MM-DD; never invent the day
  verifiedOn: string
  weightsUrl: string
  weightsRevision?: string
  releaseNote?: string
  license: string
  parameters: ArchitectureParameters
  context: string
  predecessorId?: string
  mechanisms: MechanismId[]
  summary: string
  changes: ArchitectureChange[]
  evidence: BenchmarkEvidence[]
  sources: SourceRef[]
  topology: { label: string; detail: string; term?: TermId }[]
  variants?: string[]
  // Presentation fields joined from `architectureStories.ts` (never authored inside the entry itself).
  story?: ModelStory
  mapLabel?: string // short one-line name for the evolution map
  predecessorKind?: PredecessorKind // only meaningful together with `predecessorId`; defaults to 'successor'
}
// `readingHint` is the generic "how to read this axis" sentence, shown once per axis as helper text. It replaces the
// identical per-model sentences the authoring helpers emit (see GENERIC_IMPLICATIONS in architectureModels.ts).
export const ARCHITECTURE_AXES: { id: AxisId; english: string; chinese: string; readingHint: string }[] = [
  { id: 'topology', english: 'Architecture', chinese: '整体拓扑与层编排', readingHint: 'Prefill 与 Decode 走的是同一个主干，只是计算的组织方式不同。' },
  { id: 'input', english: 'Embedding & Memory', chinese: '输入与附加记忆', readingHint: 'Embedding 和查表记忆是模型参数；KV Cache 是每个请求的运行时状态，两者分开记账。' },
  { id: 'position', english: 'Position Encoding', chinese: '位置编码', readingHint: '位置信息只作用在指定的层和维度上；能用多长的上下文，以各 checkpoint 的配置为准。' },
  { id: 'attention', english: 'Attention & State', chinese: '注意力与序列状态', readingHint: '分三件事看：缓存里存多少、每一步主 Attention 读多少、另外还有哪些状态。' },
  { id: 'residual', english: 'Residual & Normalization', chinese: '纵向信息传递', readingHint: '这一项讲信息沿层深度怎么传，和沿 token 时间轴的 Attention 是两个方向。' },
  { id: 'ffn', english: 'FFN & Experts', chinese: '前馈与专家结构', readingHint: 'Active parameters 对应每个 token 的计算量；全部权重仍然要存储。' },
  { id: 'decoding', english: 'Prediction & Decoding', chinese: '预测与解码', readingHint: '训练时的预测目标和推理时的 draft / verify 加速是两回事，是否启用取决于 Runtime。' },
  { id: 'training', english: 'Training & Precision', chinese: '训练与精度', readingHint: '训练配方和精度影响的是整个模型的结果，评测提升不能只归因于某一个结构模块。' },
]
/** An official open-weight release that exists but does not meet the three-source-backed-axes rule for a profile. */
export interface UnprofiledRelease {
  name: string
  family: FamilyId
  released: string // YYYY-MM or YYYY-MM-DD
  weightsUrl: string
  reason: string
  verifiedOn: string
}
