// Copy for the Guided lesson of the Attention tab (chapter 1). English labels and headings, Chinese explanations.
// The step structure (ids, formula focus, Lab stage) lives in src/lib/attention/lessonSteps.ts; the numbers in
// src/lib/attention/lesson.ts. Nothing here is computed: a sentence that quotes a number is written by the UI.
import type { ConceptId } from './architectureTerms'
import type { LessonStepId } from '../lib/attention/lessonSteps'

/** Plain text, with the first mention of a basic concept marked so the UI can attach its popover. */
export type LessonText = readonly (string | { concept: ConceptId; text: string })[]
const c = (concept: ConceptId, text: string) => ({ concept, text })

export const LESSON_INTRO = {
  eyebrow: 'GUIDED LESSON · CHAPTER 1',
  title: 'How one head computes attention',
  chinese: '一个 Head 怎么算',
  lead: '用一句六个词的话，分七步看清注意力到底算了什么。每一步只讲一个概念，按你自己的节奏点 Next。',
  /** Shown once, near the top. */
  fidelityLabel: 'Teaching values, not model weights',
  fidelity: '教学数值，不是真实模型权重——数字是为了能手算而设计的，计算步骤和真实模型一样',
  sentenceLabel: 'The sentence',
  sentenceNote: '「它」指的是谁？这一课就看注意力怎么把「它」和「小猫」连起来。',
  /** Why the four numbers have names, and what the fixture leaves out. */
  aboutLabel: 'About these numbers · 关于这些数字',
  about: [
    '每个向量只有 4 个数，四个位置的名字（动物 / 主动方 / 动作 / 连接词）是为了让你读得懂而起的；真实模型的向量有几千个数，位置没有名字。',
    '向量里已经带了一点句子里的信息（比如「小猫」是主动方）。真实模型里，这类信息来自位置编码和前面几层的计算。',
    '这一课省略了位置编码、残差连接、归一化和前馈层，只看注意力本身。',
  ],
} as const

export const LESSON_YOU_ARE_HERE = {
  label: 'You are here',
  chinese: '你在这里',
  blocks: [
    { id: 'embedding', english: 'Embedding', chinese: 'token → 向量', current: false },
    { id: 'attention', english: 'Attention', chinese: '词与词互相看', current: true },
    { id: 'ffn', english: 'FFN', chinese: '逐个 token 加工', current: false },
  ],
  repeat: '× N layers · 重复 N 层',
  link: 'See the whole Transformer · 看完整结构',
} as const

/** One line per token for step 1: how to read its four numbers. Same order as the fixture's tokens. */
export const LESSON_TOKEN_NOTES: readonly string[] = [
  '是动物，而且是做动作的那一方。',
  '几乎全是「动作」。',
  '也是动物，但不是主动方。',
  '一个连接词：它引出原因。',
  '一半像动物、一半像主动方——它还不知道自己指的是谁。',
  '一种状态，这一课把它和动作放在同一个维度。',
]

export interface LessonStepCopy {
  /** English heading. */
  title: string
  /** Chinese heading. */
  chinese: string
  /** Short English label for the step rail. */
  rail: string
  /** 2–4 plain sentences, one idea. */
  explanation: LessonText
  /** Label and one-line instruction of the "Try it" interaction. */
  tryIt: string
  /** Tensor shapes at this step, as "name: size" pairs. */
  shapes: readonly string[]
  /** How the teaching size maps to a real model. */
  realSize: string
  /** What to add after "In the Lab this is the <stage> stage". */
  labNote: string
  /** One line for the closing recap. */
  recap: string
}

export const LESSON_STEP_COPY: Record<LessonStepId, LessonStepCopy> = {
  tokens: {
    title: 'Tokens become vectors',
    chinese: 'token 变成向量',
    rail: 'Tokens',
    explanation: [
      '模型不直接处理文字。句子先被切成 token，每个 token 再换成一串数字，也就是一个向量。',
      '向量记录的是「这个词是什么」：下面每一列是一个 token，每一行是向量里的一个数。',
      '注意力要做的，就是让这些向量互相交换信息。',
    ],
    tryIt: '点一个 token，让它当「提问的词」（Query token）。后面每一步都会按它重新计算。',
    shapes: ['X: 6 tokens × 4 numbers'],
    realSize: '这里每个向量 4 个数（d = 4）；真实模型的 d 是几千。',
    labNote: '这些向量是 Project 阶段的输入 x。',
    recap: '每个 token 先变成一个向量。',
  },
  qkv: {
    title: 'Three roles: Q, K, V',
    chinese: '三个角色',
    rail: 'Q · K · V',
    explanation: [
      '同一个 token 向量，分别乘上三个不同的矩阵，得到三个新向量。',
      c('query', 'Query'), ' 表示「我在找什么」，', c('key', 'Key'), ' 表示「我能被什么找到」，', c('value', 'Value'), ' 表示「我带着什么内容」。',
      '提问的词只用自己的 q；每个词都要拿出自己的 k 和 v。这三个矩阵是训练时学出来的。',
    ],
    tryIt: '选一个矩阵，看提问的词的向量是怎么一行一行乘出来的。',
    shapes: ['q: 4 numbers', 'K: 6 × 4', 'V: 6 × 4', 'W_Q, W_K, W_V: 4 × 4'],
    realSize: '真实模型里每个 head 的 q / k / v 通常是几十到一百多个数。',
    labNote: '所有 Head 的 Q / K / V 都在这一步投影出来。',
    recap: '同一个向量经过三个投影，分别表示「找什么」「凭什么被找到」「带着什么内容」。',
  },
  score: {
    title: 'Score = Q · K',
    chinese: '打分',
    rail: 'Score',
    explanation: [
      '提问的词拿自己的 q，和每个 token 的 k 做一次', c('dot-product', '点积'), '：对应位置相乘，再全部加起来。',
      '两个向量越对得上（方向一致，数值也大），分数越高。六个 token 就得到六个分数。',
    ],
    tryIt: '点一个分数，看它是哪四个乘法加出来的。',
    shapes: ['q: 4 numbers', 'K: 6 × 4', 'scores: 6 numbers'],
    realSize: '真实模型里，一个长度为 L 的输入，每个 head 要算 L × L 个分数。',
    labNote: 'Lab 的 Score 阶段把打分、缩放、掩码和 Softmax 放在一起；这里拆成三步讲。',
    recap: 'q 和每个 k 做点积，得到一排分数。',
  },
  mask: {
    title: 'Causal mask',
    chinese: '因果掩码',
    rail: 'Mask',
    explanation: [
      '生成文字的模型是一个词一个词往后写的：写到某个词时，它后面的词还没出现，所以不能读。',
      c('causal-mask', 'Causal mask'), ' 把还没出现的 token 的分数改成 −∞，它们之后拿到的权重就一定是 0。',
      '每个词只能看自己和自己前面的词。',
    ],
    tryIt: '把提问的词往前或往后挪，看被挡住的范围怎么变。',
    shapes: ['scores: 6 numbers', 'mask: 6 × 6, lower triangle visible'],
    realSize: '掩码的形状始终是 L × L 的下三角，L 是输入的 token 数。',
    labNote: 'Lab 只画出看得见的 token，被挡住的那部分不显示。',
    recap: '还没出现的 token，分数改成 −∞。',
  },
  weights: {
    title: '÷√d, then softmax → weights',
    chinese: '变成权重',
    rail: 'Weights',
    explanation: [
      '先把分数除以 √d（这里 d = 4，所以除以 2），让数值不至于太大。',
      '再做 ', c('softmax', 'softmax'), '：把一排分数变成一排 0 到 1 之间的数，加起来正好是 1。',
      '这排数就是 ', c('attention-weight', 'attention weight'), '——提问的词把注意力分给每个词多少。分数最高的词拿到最大的一份。',
    ],
    tryIt: '切换缩放方式，看同一排分数算出的权重有多集中。',
    shapes: ['scores: 6 numbers', 'weights: 6 numbers, sum = 1'],
    realSize: '真实模型里 d 是每个 head 的维度，√d 通常在 8 到 12 之间。',
    labNote: 'Lab 的 Weights 表格显示的就是这一排数。',
    recap: '除以 √d 再 softmax，分数变成加起来等于 1 的权重。',
  },
  output: {
    title: 'Weighted sum of V → output',
    chinese: '加权求和',
    rail: 'Output',
    explanation: [
      '最后按权重去取内容：每个 token 的 v 乘上它的权重，再全部加起来，就是这个 head 给提问的词算出的输出向量。',
      '权重大的词贡献得多：输出就是所有看得见的 token 的 v 按权重混在一起。默认的例子里（提问的词是「它」），输出大部分来自「小猫」的内容——「它」因此带上了「小猫」的信息；换一个提问的词，图里的数字会跟着变。',
    ],
    tryIt: '点一个 token，看它往输出里贡献了多少。',
    shapes: ['weights: 6 numbers', 'V: 6 × 4', 'output: 4 numbers'],
    realSize: '输出向量和 v 一样长：真实模型里是每个 head 几十到一百多个数。',
    labNote: '每个 Head 在这一步得到自己的 Head Output。',
    recap: '按权重把 v 加起来，就是这个 head 的输出。',
  },
  heads: {
    title: 'Four heads, then Concat → Wᴼ',
    chinese: '多个 Head',
    rail: 'Heads',
    explanation: [
      '一个 ', c('attention-head', 'attention head'), ' 只按一种方式去找。一层注意力里有多个 head 同时计算，每个 head 有自己的三个矩阵，所以看的地方不一样。',
      '四个 head 的输出接在一起（Concat），再乘一个矩阵 Wᴼ 混合成一个向量，交给后面的子层。',
    ],
    tryIt: '选一个 Head，看它在找什么、最关注哪个词。',
    shapes: ['4 heads × 4 numbers = 16', 'Wᴼ: 4 × 16', 'output: 4 numbers'],
    realSize: '真实模型一层有几十个 head，每个 head 的维度是 d ÷ head 数，Concat 之后正好回到 d 维；这里为了好读，每个 head 都用 4 维，Concat 是 16 维。',
    labNote: '所有 Head Output 在这一步 Concat，再经 Wᴼ 得到 Attention Output。',
    recap: '多个 head 各算一遍，Concat 后乘 Wᴼ 合成一个向量。',
  },
}

export const LESSON_GUESS = {
  label: 'Guess first',
  chinese: '先猜再看',
  /** `{token}` is replaced by the query token. */
  prompt: '看分数之前先猜一下：「{token}」和哪个词最对得上？',
  reveal: 'Show the scores · 直接看分数',
  right: '猜对了。',
  wrong: '最高分是另一个词。',
} as const

export const LESSON_NAV = {
  prev: 'Prev',
  next: 'Next',
  hint: '← → to move between steps',
  hintChinese: '键盘左右键也可以换步',
  railLabel: 'Lesson steps',
} as const

export const LESSON_CLOSING = {
  recapLabel: 'What you now know',
  recapChinese: '你现在知道了',
  labLink: 'Open this in the Lab',
  labLinkChinese: '在实验室里看完整轨迹',
  labNote: 'Lab 用的是另一句话（8 个 token）和另一组数字，计算步骤和这里一样。那里多出的 Prepare Memory 和 Route 两个阶段，讲的是缓存和稀疏选择。',
  nextLabel: 'Next: why a KV cache',
  nextChinese: '下一章：为什么需要 KV Cache',
  nextStatus: 'coming soon',
} as const

export const LESSON_MODE_COPY = {
  guide: { label: 'Guide', chinese: '导览', line: 'Step by step, one idea at a time · 一步一个概念' },
  lab: { label: 'Lab', chinese: '实验室', line: 'All 13 mechanisms, every tensor · 13 种机制的完整轨迹' },
} as const
