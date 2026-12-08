// Copy for chapter 2 of the Guided lesson ("Why a KV cache"). English labels, Chinese explanations.
// Loaded with the chapter's lazy chunk; the step headings are in attentionLesson.ts. Nothing here is computed:
// every number on screen comes from src/lib/attention/lesson.ts or cacheCost.ts.
// Rules checked by src/lib/attention/lessonChapters.test.ts: 2–4 sentences per explanation, known concepts only,
// no ranking words, and no mechanism acronym (the mechanisms are introduced in chapter 3).
import type { FamilyId } from '../lib/attention/families'
import type { CacheStepId } from '../lib/attention/lessonSteps'
import type { ConceptId } from './architectureTerms'
import type { LessonText } from './attentionLesson'

const c = (concept: ConceptId, text: string) => ({ concept, text })

/** The body of a step: what LESSON_STEP_COPY holds for chapter 1, minus the heading. */
export interface LessonStepBody {
  /** 2–4 plain sentences, one idea. */
  explanation: LessonText
  /** One-line instruction of the "Try it" interaction. */
  tryIt: string
  /** Shapes or counts at this step. */
  shapes: readonly string[]
  /** How the teaching size maps to a real model, or what the picture leaves out. */
  realSize: string
  /** One line for the chapter's closing recap. */
  recap: string
}

export const CACHE_STEP_COPY: Record<CacheStepId, LessonStepBody> = {
  generate: {
    explanation: [
      '模型一次只往后写一个 token。每多一个 token，它就要做一次第 1 章那样的注意力计算。',
      '新来的 token 只出一个 Q，去和它自己以及前面每个 token 的 K 打分，再按权重取它们的 V。',
      '所以算到第 n 个 token 时，这 n 个 token 的 K 和 V 都得在手边。',
    ],
    tryIt: '把「当前 token」从 t1 挪到 t6，看每一步要用到哪些 token 的 K 和 V。',
    shapes: ['q: 1 × 4 (the new token only)', 'K needed: t × 4', 'V needed: t × 4'],
    realSize: '真实模型的每一层、每个 head 都是这样：新 token 一个 Q，对上它和它之前所有 token 的 K、V。',
    recap: '每来一个新 token，它的 Q 要用到前面所有 token 的 K 和 V。',
  },
  recompute: {
    explanation: [
      '前面那些 token 的 K 和 V 每一步都要用。不存的话，每一步都得把它们重算一遍：第 1 步算 1 个 token，第 2 步算 2 个，越往后越多。',
      c('kv-cache', 'KV Cache'), ' 的做法是：每个 token 的 K/V 只在它出现时算一次，存起来，之后直接读。',
      '能这样做，是因为在每一层都是因果注意力的解码器里，一个 token 在每一层的向量只由它自己和更早的 token 算出，后面再来多少新词，它的 K 和 V 都不会变。',
    ],
    tryIt: '切换「不缓存 / 缓存」，再挪动当前 token，数一数每一步要算几个 token 的 K/V。',
    shapes: ['no cache: 1 + 2 + … + n = n(n+1)/2', 'with cache: n'],
    realSize: '这里数的是一层里「为多少个 token 算 K/V」。真实模型有很多层：没有缓存时，整段前缀要在每一层都重算一遍（不只是 K/V：前缀在每一层的整套计算，包括 FFN，都要重来）。',
    recap: 'K 和 V 算一次就存起来；在每一层都是因果注意力的解码器里，旧 token 的 K/V 不会再变。',
  },
  prefill: {
    explanation: [
      '一次请求分两段。',
      c('prefill', 'Prefill'), '：已有的提示词一次送进去，各个位置可以并行计算——掩码三角形里属于提示词的那几行一次填满，它们的 K/V 也一次写进缓存。',
      c('decode', 'Decode'), '：之后每生成一个 token 只多算一行——先把新 token 的 K/V 追加进缓存，再用它的 Q 去读缓存里全部的 K/V（包括它自己的）。',
    ],
    tryIt: '挪动提示词和生成部分的分界，看哪几行是一次填满的、哪几行是一行一行加上去的。',
    shapes: ['prefill: p rows at once, p K/V entries', 'decode: 1 row and 1 K/V entry per token'],
    realSize: '提示词越长，Prefill 一次要算的行越多；Decode 不管前面有多长，每一步都只算一行。',
    recap: 'Prefill 一次填满提示词的那几行，Decode 每个 token 加一行。',
  },
  cost: {
    explanation: [
      '缓存不是白来的。每个 token 在每一层、每个 head 都要存一个 K 和一个 V，所以一个 token 占的数是：层数 × head 数 × 每个 head 的维度 × 2。',
      '上下文每多一个 token 就多这么一份，缓存随上下文一条条变长；同时服务多个请求时，每个请求各有一份，还要再乘并发数。',
    ],
    tryIt: '拖动上下文长度、选一个并发数，读出缓存的大小。',
    shapes: ['per token: layers × heads × head_dim × 2', 'total: × context × concurrency × bytes'],
    realSize: '示例配置是为了好算而取的整数，不是照某个模型的配置写的；这里只算 K/V，不算模型权重和计算时的临时数据。',
    recap: '缓存大小 = 上下文长度 × 层数 × head 数 × 每个 head 的维度 × 2 × 每个数的字节数，再乘并发数。',
  },
  levers: {
    explanation: [
      '缓存的大小是几个数相乘：留下多少个 token、多少层、每层几份 K/V、每份多大。想让它变小，就得动其中一个。',
      '下一章的六族机制，各自动的就是这里的一处；其中有一族不动存储，只减少每一步要读多少。',
    ],
    tryIt: '点式子里的一项，看哪一族机制在改它。',
    shapes: ['storage = tokens kept × layers × KV heads × (2 × head_dim) × bytes', 'work per new token ∝ entries read × heads'],
    realSize: '「存多少」和「每一步读多少」是两件事：前者占内存，后者占计算。',
    recap: '想让缓存变小，可以动 token 数、层数、K/V 的份数或每份的大小；想让每一步变快，可以少读。',
  },
}

// ── The cost formula and its levers (step 5) ───────────────────────────────────────────────────────────────────

export type CostLeverId = 'tokens' | 'layers' | 'kvheads' | 'entry' | 'bytes' | 'reads'

export interface CostLever {
  id: CostLeverId
  /** The factor as written in the formula. */
  symbol: string
  chinese: string
  /** `storage`: a factor of the cache size. `compute`: a factor of the work per new token. */
  kind: 'storage' | 'compute'
  /** The chapter-3 families that change this factor; empty when no attention mechanism does. */
  families: readonly FamilyId[]
  /** What changing it means, in one or two plain sentences. */
  line: string
}

export const COST_LEVERS: readonly CostLever[] = [
  {
    id: 'tokens',
    symbol: 'tokens kept',
    chinese: '留下的 token 数',
    kind: 'storage',
    families: ['window', 'summaries', 'state'],
    line: '三种做法：只留最近的一段窗口；把一块 token 压成一条摘要；或者不再逐 token 存，只留一个固定大小的状态。',
  },
  {
    id: 'layers',
    symbol: 'layers',
    chinese: '层数',
    kind: 'storage',
    families: ['summaries', 'state', 'window'],
    line: '层数本身不变，但可以让多层共用同一份缓存，不必每层各存一份（「压缩并共享历史」这一族里有这种做法）；或者让一部分层的缓存不再随上下文增长（状态层只存一个固定大小的状态，窗口层只留最近 W 个 token 的 K/V），只剩少数层的缓存在增长。',
  },
  {
    id: 'kvheads',
    symbol: 'KV heads',
    chinese: 'K/V 的份数',
    kind: 'storage',
    families: ['share', 'latent'],
    line: '让几个 head 合用一份 K/V：份数从「head 数」降到「组数」，每个 head 的 Q 仍然各算各的。存 latent 的做法也是所有 head 共用一条，不再乘 head 数。',
  },
  {
    id: 'entry',
    symbol: '2 × head_dim',
    chinese: '每份的大小',
    kind: 'storage',
    families: ['latent'],
    line: '不存完整的 K 和 V，每个 token 只存一个短得多的 latent 向量。',
  },
  {
    id: 'bytes',
    symbol: 'bytes per number',
    chinese: '每个数占几个字节',
    kind: 'storage',
    families: [],
    line: '用更低的精度存每个数（例如从 16 位降到 8 位）。这是数值格式的事，不是注意力机制，这一课不展开。',
  },
  {
    id: 'reads',
    symbol: 'entries read',
    chinese: '每一步读多少条',
    kind: 'compute',
    families: ['sparse'],
    line: '缓存照存，还要多存一份小索引；主 Attention 每一步只读选中的一小部分。省的是计算，不是存储——和不做稀疏读取时相比，缓存一点也没有变小。',
  },
]

export const CACHE_CLOSING = {
  recapLabel: 'What you now know',
  recapChinese: '你现在知道了',
  nextLabel: 'Next: how attention evolved',
  nextChinese: '下一章：注意力怎么演进',
} as const

export const CACHE_LABELS = {
  estimate: 'Theoretical estimate · 理论估算',
  example: 'Example configuration · 示例配置：为了好算取的整数，不是照某个模型的配置写的',
  exampleNote: '40 层 × 64 个 head × 每个 head 64 维，每个数按 FP16（2 字节）存。数字是为了好算而取的。',
  lessonNote: '这一课的句子：6 个 token × 1 层 × 4 个 head × 4 维 × 2',
  cacheValid: 'Why it is safe to remember · 为什么可以存',
  cacheValidNote: '在每一层都是因果注意力的解码器里，每个 token 只依赖它自己和更早的 token。新 token 来了，旧 token 的 K 和 V 一个数都不会变：',
  cacheValidScope: '这一课只有一层：K = W_K·x 本来就只和这个 token 自己有关。层数多了以后，正是每一层的因果掩码保证了这一点。',
} as const
